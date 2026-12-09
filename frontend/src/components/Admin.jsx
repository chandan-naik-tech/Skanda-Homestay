import { useCallback, useEffect, useState } from 'react';
import {
  LuArrowDown,
  LuArrowUp,
  LuCheck,
  LuExternalLink,
  LuImage,
  LuLock,
  LuLogOut,
  LuPlus,
  LuRefreshCw,
  LuSave,
  LuTrash2,
  LuUpload,
} from 'react-icons/lu';
import { Link } from '../lib/router.jsx';
import { useMeta } from '../hooks.js';
import { useSite } from '../content/SiteContext.jsx';
import { defaultContent } from '../content/defaultContent.js';

const TABS = [
  ['photos', 'Photos & Gallery'],
  ['hero', 'Brand & Hero'],
  ['about', 'About & Property'],
  ['host', 'Host & Contact'],
  ['location', 'Location & Story'],
  ['reviews', 'Customer Reviews'],
  ['enquiries', 'Enquiries'],
  ['backup', 'Backup & Reset'],
];

const CATEGORIES = ['Bedroom', 'Kitchen', 'Bathroom', 'Exterior', 'Nearby'];
const RULE_ICONS = ['family', 'pets', 'smoking', 'alcohol', 'parties', 'kitchen', 'power', 'info'];
const AMENITY_ICONS = ['bed', 'bath', 'kitchen', 'wifi', 'ac', 'fan', 'tv', 'fridge', 'washing', 'parking', 'hotwater', 'dining', 'sofa', 'home', 'shield', 'sparkles', 'heart', 'coffee', 'baby', 'key', 'plug', 'shirt', 'lamp', 'monitor', 'wind', 'palm'];

const clone = (v) => JSON.parse(JSON.stringify(v));

function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file chosen.'));
    if (file.size > 3.5 * 1024 * 1024) return reject(new Error('Please choose an image smaller than 3.5 MB.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => resolve({ dataBase64: dataUrl, width: img.naturalWidth || 0, height: img.naturalHeight || 0, mimeType: file.type || 'image/jpeg', filename: file.name });
      img.onerror = () => resolve({ dataBase64: dataUrl, width: 0, height: 0, mimeType: file.type || 'image/jpeg', filename: file.name });
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  let body = {};
  try { body = await res.json(); } catch { /* ignore */ }
  if (!res.ok || body.ok === false) {
    throw new Error(body.message || body.error || `Request failed (${res.status})`);
  }
  return body;
}

async function uploadPhotoFile(file, meta = {}) {
  const img = await readImageFile(file);
  const res = await apiJson('/api/admin/photos', {
    method: 'POST',
    body: JSON.stringify({ ...img, ...meta }),
  });
  return res.photo;
}

function TextField({ label, value, onChange, multiline = false, rows = 3, type = 'text', placeholder = '', hint = '' }) {
  return (
    <div className="field">
      <label>{label}</label>
      {multiline ? (
        <textarea rows={rows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      ) : (
        <input type={type} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      )}
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

function ImageField({ label, value, onChange, category = 'Exterior', alt = '', onNotify, allowClear = false }) {
  const [busy, setBusy] = useState(false);

  async function onPick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const photo = await uploadPhotoFile(file, { category, alt });
      onChange(photo.url, photo);
      onNotify?.(`Uploaded ${photo.filename}. Click "Save All Changes" to publish.`, 'ok');
    } catch (err) {
      onNotify?.(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="field admin-imgfield">
      <label>{label}</label>
      <div className="admin-imgfield__row">
        <div className="admin-imgfield__preview">
          {value ? <img src={value} alt={alt || label} /> : <LuImage aria-hidden="true" />}
        </div>
        <div className="admin-imgfield__controls">
          <input type="text" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="/photos/example.jpg" />
          <div className="admin-imgfield__actions">
            <label className={`btn btn--secondary btn--sm ${busy ? 'is-disabled' : ''}`}>
              <LuUpload aria-hidden="true" />{busy ? 'Uploading...' : 'Upload Image'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" hidden disabled={busy} onChange={onPick} />
            </label>
            {allowClear && value ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onChange('')}>Clear</button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Admin() {
  const { content, setOverrides, reloadReviews } = useSite();
  useMeta(`Admin Portal | ${content.brand.name}`, 'Manage photos, text, property details, and enquiries.');

  const [session, setSession] = useState({ loading: true, configured: true, authenticated: false });
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState('photos');
  const [draft, setDraft] = useState(() => clone(content));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { text, kind: 'ok' | 'err' }

  // New gallery photo upload state
  const [newCat, setNewCat] = useState('Exterior');
  const [newAlt, setNewAlt] = useState('');
  const [uploadingNew, setUploadingNew] = useState(false);

  // Enquiries state
  const [enquiries, setEnquiries] = useState([]);
  const [enqSource, setEnqSource] = useState('none');
  const [enqLoading, setEnqLoading] = useState(false);

  // Customer reviews state
  const [custReviews, setCustReviews] = useState([]);
  const [revLoading, setRevLoading] = useState(false);

  // Backup import state
  const [importText, setImportText] = useState('');

  const notify = useCallback((text, kind = 'ok') => setNotice({ text, kind }), []);

  useEffect(() => {
    if (!dirty) setDraft(clone(content));
  }, [content, dirty]);

  const checkSession = useCallback(async () => {
    try {
      const s = await apiJson('/api/admin/session');
      setSession({ loading: false, configured: s.configured, authenticated: s.authenticated });
    } catch {
      setSession({ loading: false, configured: false, authenticated: false });
    }
  }, []);

  useEffect(() => { checkSession(); }, [checkSession]);

  const loadEnquiries = useCallback(async () => {
    setEnqLoading(true);
    try {
      const res = await apiJson('/api/admin/enquiries');
      setEnquiries(res.enquiries || []);
      setEnqSource(res.source || 'none');
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setEnqLoading(false);
    }
  }, [notify]);

  const loadCustReviews = useCallback(async () => {
    setRevLoading(true);
    try {
      const res = await apiJson('/api/admin/reviews');
      setCustReviews(res.reviews || []);
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setRevLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (session.authenticated && tab === 'enquiries') loadEnquiries();
    if (session.authenticated && tab === 'reviews') loadCustReviews();
  }, [session.authenticated, tab, loadEnquiries, loadCustReviews]);

  function update(mutator) {
    setDraft((prev) => {
      const next = clone(prev);
      mutator(next);
      return next;
    });
    setDirty(true);
  }

  async function saveDraft(nextContent = draft) {
    setSaving(true);
    try {
      await apiJson('/api/admin/content', { method: 'PUT', body: JSON.stringify(nextContent) });
      setOverrides(clone(nextContent));
      setDirty(false);
      notify('All changes saved and live on the website!', 'ok');
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setSaving(false);
    }
  }

  async function login(e) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      await apiJson('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
      setPassword('');
      setSession({ loading: false, configured: true, authenticated: true });
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    setSession((s) => ({ ...s, authenticated: false }));
  }

  async function handleAddGalleryPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingNew(true);
    try {
      const photo = await uploadPhotoFile(file, { category: newCat, alt: newAlt || `${newCat} at ${draft.brand.name}`, sortOrder: (draft.gallery?.length || 0) + 1 });
      const next = clone(draft);
      next.gallery = [...(next.gallery || []), {
        id: photo.id,
        src: photo.url,
        thumb: '',
        width: photo.width || 800,
        height: photo.height || 600,
        alt: photo.alt,
        category: photo.category,
      }];
      setDraft(next);
      setNewAlt('');
      await saveDraft(next);
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setUploadingNew(false);
    }
  }

  async function handleReplaceGalleryPhoto(index, file) {
    if (!file) return;
    const item = draft.gallery[index];
    try {
      const photo = await uploadPhotoFile(file, { id: item.id, category: item.category, alt: item.alt, sortOrder: index + 1 });
      update((d) => {
        d.gallery[index].src = photo.url;
        d.gallery[index].thumb = '';
        if (photo.width) d.gallery[index].width = photo.width;
        if (photo.height) d.gallery[index].height = photo.height;
      });
      notify(`Replaced image for "${item.category}". Click "Save All Changes" to publish.`, 'ok');
    } catch (err) {
      notify(err.message, 'err');
    }
  }

  function moveGallery(index, dir) {
    const target = index + dir;
    if (target < 0 || target >= draft.gallery.length) return;
    update((d) => {
      const [item] = d.gallery.splice(index, 1);
      d.gallery.splice(target, 0, item);
    });
  }

  async function deleteGalleryPhoto(index) {
    const item = draft.gallery[index];
    if (!window.confirm(`Remove "${item.alt || item.category}" from the gallery?`)) return;
    try {
      await fetch(`/api/admin/photos?id=${encodeURIComponent(item.id)}`, { method: 'DELETE', credentials: 'same-origin' });
    } catch { /* ignore if only local */ }
    update((d) => { d.gallery.splice(index, 1); });
  }

  async function deleteEnquiryRow(id) {
    if (!window.confirm('Delete this enquiry permanently?')) return;
    try {
      await apiJson(`/api/admin/enquiries?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setEnquiries((list) => list.filter((x) => x.id !== id));
      notify('Enquiry deleted.', 'ok');
    } catch (err) {
      notify(err.message, 'err');
    }
  }

  async function deleteCustReview(id) {
    if (!window.confirm('Delete this customer review permanently?')) return;
    try {
      await apiJson(`/api/admin/reviews?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      setCustReviews((list) => list.filter((x) => String(x.id) !== String(id)));
      reloadReviews();
      notify('Customer review deleted.', 'ok');
    } catch (err) {
      notify(err.message, 'err');
    }
  }

  async function resetToDefaults() {
    if (!window.confirm('Reset ALL text, settings, and gallery edits back to the original code defaults?')) return;
    setSaving(true);
    try {
      await apiJson('/api/admin/content', { method: 'DELETE' });
      const fresh = clone(defaultContent);
      setOverrides(null);
      setDraft(fresh);
      setDirty(false);
      notify('Site reset to original defaults.', 'ok');
    } catch (err) {
      notify(err.message, 'err');
    } finally {
      setSaving(false);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'skanda-homestay-content.json';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson() {
    try {
      const parsed = JSON.parse(importText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Must be a valid JSON object.');
      setDraft(parsed);
      await saveDraft(parsed);
      setImportText('');
    } catch (err) {
      notify(err.message, 'err');
    }
  }

  if (session.loading) {
    return (
      <main id="main" className="section admin wrap" tabIndex={-1}>
        <p>Checking admin session...</p>
      </main>
    );
  }

  if (!session.authenticated) {
    return (
      <main id="main" className="section admin admin--login wrap" tabIndex={-1}>
        <div className="card admin-login">
          <div className="admin-login__icon"><LuLock aria-hidden="true" /></div>
          <h1>Admin Portal</h1>
          {!session.configured ? (
            <>
              <p className="admin-alert admin-alert--err">
                <code>ADMIN_PASSWORD</code> is not set on the server yet.
              </p>
              <p>
                Add <code>ADMIN_PASSWORD=your-password</code> to your <code>.env</code> file (or <code>backend/email-settings.txt</code> locally, and in <strong>Vercel → Project Settings → Environment Variables</strong>), then restart/redeploy.
              </p>
            </>
          ) : (
            <form onSubmit={login}>
              <p>Sign in to edit website text, upload or change photos, manage rooms/details, and view enquiries.</p>
              <div className="field">
                <label htmlFor="admin-password">Admin password</label>
                <input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              {authError ? <p className="admin-alert admin-alert--err" role="alert">{authError}</p> : null}
              <button type="submit" className="btn btn--primary btn--lg" disabled={authBusy}>
                {authBusy ? 'Signing in...' : 'Sign in to Admin'}
              </button>
            </form>
          )}
          <p className="admin-login__back"><Link to="/">&larr; Back to website</Link></p>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="section admin wrap" tabIndex={-1}>
      <header className="admin-head">
        <div>
          <h1>Admin Portal</h1>
          <p>Edit any text, image, gallery photo, property detail, or review on {draft.brand.name}.</p>
        </div>
        <div className="admin-head__actions">
          <Link to="/" className="btn btn--secondary btn--sm"><LuExternalLink aria-hidden="true" />View Site</Link>
          <button type="button" className="btn btn--primary btn--sm" disabled={saving} onClick={() => saveDraft()}>
            <LuSave aria-hidden="true" />{saving ? 'Saving...' : (dirty ? 'Save All Changes *' : 'Save All Changes')}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={logout}>
            <LuLogOut aria-hidden="true" />Sign Out
          </button>
        </div>
      </header>

      {notice ? (
        <div className={`admin-alert ${notice.kind === 'err' ? 'admin-alert--err' : 'admin-alert--ok'}`} role="status">
          <span>{notice.text}</span>
          <button type="button" className="linklike" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      ) : null}

      <nav className="admin-tabs" aria-label="Admin sections">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" className={`chip ${tab === id ? 'is-active' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {tab === 'photos' ? (
        <section className="admin-panel">
          <div className="card admin-upload">
            <h2>Add New Photo to Gallery</h2>
            <p>Upload JPG, PNG, WebP, or SVG (max 3.5 MB). Stored in Neon PostgreSQL so it works live on Vercel and locally.</p>
            <div className="grid2">
              <div className="field">
                <label>Category</label>
                <select value={newCat} onChange={(e) => setNewCat(e.target.value)}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <TextField label="Photo description (Alt text for SEO)" value={newAlt} onChange={setNewAlt} placeholder="e.g. Spacious bedroom at Skanda Homestay in Kumta" />
            </div>
            <label className={`btn btn--primary ${uploadingNew ? 'is-disabled' : ''}`}>
              <LuPlus aria-hidden="true" />{uploadingNew ? 'Uploading & saving...' : 'Choose Image to Add'}
              <input type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" hidden disabled={uploadingNew} onChange={handleAddGalleryPhoto} />
            </label>
          </div>

          <h2>Gallery Photos ({draft.gallery?.length || 0})</h2>
          <div className="admin-gallery">
            {(draft.gallery || []).map((g, i) => (
              <article key={g.id || i} className="card admin-photo">
                <div className="admin-photo__media">
                  <img src={g.src} alt={g.alt || g.category} />
                </div>
                <div className="admin-photo__body">
                  <div className="grid2">
                    <div className="field">
                      <label>Category</label>
                      <select value={g.category || 'Exterior'} onChange={(e) => update((d) => { d.gallery[i].category = e.target.value; })}>
                        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <TextField label="Image URL" value={g.src} onChange={(v) => update((d) => { d.gallery[i].src = v; })} />
                  </div>
                  <TextField label="Alt text / Caption" value={g.alt} onChange={(v) => update((d) => { d.gallery[i].alt = v; })} />
                  <div className="admin-photo__actions">
                    <label className="btn btn--secondary btn--sm">
                      <LuUpload aria-hidden="true" />Replace Image
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; handleReplaceGalleryPhoto(i, f); }} />
                    </label>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={i === 0} onClick={() => moveGallery(i, -1)} title="Move up"><LuArrowUp aria-hidden="true" /></button>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={i === draft.gallery.length - 1} onClick={() => moveGallery(i, 1)} title="Move down"><LuArrowDown aria-hidden="true" /></button>
                    <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => deleteGalleryPhoto(i)}><LuTrash2 aria-hidden="true" />Delete</button>
                  </div>
                  <div className="admin-photo__assign">
                    <span>Use as:</span>
                    <button type="button" className="linklike" onClick={() => { update((d) => { d.hero.image = g.src; }); notify('Hero photo updated. Click "Save All Changes".'); }}>Hero</button>
                    <button type="button" className="linklike" onClick={() => { update((d) => { d.about.imageA = g.src; }); notify('About Photo A updated. Click "Save All Changes".'); }}>About A</button>
                    <button type="button" className="linklike" onClick={() => { update((d) => { d.about.imageB = g.src; }); notify('About Photo B updated. Click "Save All Changes".'); }}>About B</button>
                    <button type="button" className="linklike" onClick={() => { update((d) => { d.owner.photo = g.src; }); notify('Host portrait updated. Click "Save All Changes".'); }}>Host</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {tab === 'hero' ? (
        <section className="admin-panel card">
          <h2>Brand Identity</h2>
          <div className="grid2">
            <TextField label="Homestay Name" value={draft.brand.name} onChange={(v) => update((d) => { d.brand.name = v; })} />
            <TextField label="SEO Tagline" value={draft.brand.tagline} onChange={(v) => update((d) => { d.brand.tagline = v; })} />
          </div>
          <TextField label="Brand / Meta Description" multiline rows={3} value={draft.brand.description} onChange={(v) => update((d) => { d.brand.description = v; })} />
          <ImageField label="Custom Logo Image (optional)" value={draft.brand.logoImage} allowClear category="Brand" onNotify={notify} onChange={(v) => update((d) => { d.brand.logoImage = v; })} />

          <hr className="admin-sep" />
          <h2>Hero Section (Top Banner)</h2>
          <TextField label="Main Heading (H1) Fallback" value={draft.hero.headline} onChange={(v) => update((d) => { d.hero.headline = v; })} />
          <TextField
            label="Main Heading Lines (one line per row; last line appears in blue)"
            multiline
            rows={2}
            value={(draft.hero.lines || []).join('\n')}
            onChange={(v) => update((d) => { d.hero.lines = v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); })}
          />
          <TextField label="Hero Subtext" multiline rows={3} value={draft.hero.subtext} onChange={(v) => update((d) => { d.hero.subtext = v; })} />
          <ImageField label="Hero Front Photo" value={draft.hero.image} category="Exterior" alt={draft.hero.imageAlt} onNotify={notify} onChange={(v) => update((d) => { d.hero.image = v; })} />
          <TextField label="Hero Photo Alt Text" value={draft.hero.imageAlt} onChange={(v) => update((d) => { d.hero.imageAlt = v; })} />

          <hr className="admin-sep" />
          <h2>Site Behavior</h2>
          <div className="admin-checks">
            <label><input type="checkbox" checked={!!draft.settings?.animations} onChange={(e) => update((d) => { d.settings.animations = e.target.checked; })} /> Enable launch & scroll animations</label>
            <label><input type="checkbox" checked={!!draft.settings?.showPlaceholders} onChange={(e) => update((d) => { d.settings.showPlaceholders = e.target.checked; })} /> Show dashed setup placeholders for blank fields</label>
          </div>
        </section>
      ) : null}

      {tab === 'about' ? (
        <section className="admin-panel card">
          <h2>About Section</h2>
          <TextField label="About Heading (H2)" value={draft.about.heading} onChange={(v) => update((d) => { d.about.heading = v; })} />
          <TextField label="Lead Paragraph" multiline rows={2} value={draft.property.lead} onChange={(v) => update((d) => { d.property.lead = v; })} />
          <TextField label="Closing Paragraph" multiline rows={3} value={draft.property.closing} onChange={(v) => update((d) => { d.property.closing = v; })} />
          <div className="grid2">
            <div>
              <ImageField label="About Photo A" value={draft.about.imageA} category="Bedroom" alt={draft.about.imageAAlt} onNotify={notify} onChange={(v) => update((d) => { d.about.imageA = v; })} />
              <TextField label="About Photo A Alt Text" value={draft.about.imageAAlt} onChange={(v) => update((d) => { d.about.imageAAlt = v; })} />
            </div>
            <div>
              <ImageField label="About Photo B" value={draft.about.imageB} category="Bathroom" alt={draft.about.imageBAlt} onNotify={notify} onChange={(v) => update((d) => { d.about.imageBAlt = v; })} />
              <TextField label="About Photo B Alt Text" value={draft.about.imageBAlt} onChange={(v) => update((d) => { d.about.imageBAlt = v; })} />
            </div>
          </div>

          <hr className="admin-sep" />
          <h2>Stay Facts & Pricing</h2>
          <div className="grid2">
            <TextField label="Accommodation Label" value={draft.property.accommodation} onChange={(v) => update((d) => { d.property.accommodation = v; })} />
            <TextField label="Target Visitors Label" value={draft.property.guestsLabel} onChange={(v) => update((d) => { d.property.guestsLabel = v; })} />
            <TextField label="Bedrooms" value={draft.property.bedrooms} onChange={(v) => update((d) => { d.property.bedrooms = v; })} />
            <TextField label="Living Area" value={draft.property.livingArea} onChange={(v) => update((d) => { d.property.livingArea = v; })} />
            <TextField label="Kitchen" value={draft.property.kitchen} onChange={(v) => update((d) => { d.property.kitchen = v; })} />
            <TextField label="Bathroom" value={draft.property.bathroom} onChange={(v) => update((d) => { d.property.bathroom = v; })} />
            <TextField label="Parking" value={draft.property.parking} onChange={(v) => update((d) => { d.property.parking = v; })} />
            <TextField label="Wi-Fi / Mobile Network" value={draft.property.wifi} onChange={(v) => update((d) => { d.property.wifi = v; })} />
            <TextField label="Max Guests (number, blank = unlimited)" type="number" value={draft.property.maxGuests ?? ''} onChange={(v) => update((d) => { d.property.maxGuests = v === '' ? null : Number(v); })} />
            <TextField label="Nightly Rate (blank = hidden)" type="number" value={draft.pricing.pricePerNight ?? ''} onChange={(v) => update((d) => { d.pricing.pricePerNight = v === '' ? null : Number(v); })} />
          </div>

          <hr className="admin-sep" />
          <div className="admin-rowhead">
            <h2>House Rules</h2>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.property.houseRules.push({ icon: 'info', text: '' }); })}><LuPlus aria-hidden="true" />Add Rule</button>
          </div>
          {(draft.property.houseRules || []).map((r, i) => (
            <div key={i} className="admin-listrow">
              <select value={r.icon || 'info'} onChange={(e) => update((d) => { d.property.houseRules[i].icon = e.target.value; })}>
                {RULE_ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
              </select>
              <input type="text" value={r.text} onChange={(e) => update((d) => { d.property.houseRules[i].text = e.target.value; })} placeholder="Rule text" />
              <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.property.houseRules.splice(i, 1); })}><LuTrash2 aria-hidden="true" /></button>
            </div>
          ))}

          <hr className="admin-sep" />
          <div className="admin-rowhead">
            <h2>Amenities (tick to show on site)</h2>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.amenities.push({ id: `a-${Date.now()}`, icon: 'sparkles', title: '', text: '', enabled: true }); })}><LuPlus aria-hidden="true" />Add Amenity</button>
          </div>
          {(draft.amenities || []).map((a, i) => (
            <div key={a.id || i} className="admin-listrow">
              <input type="checkbox" checked={!!a.enabled} onChange={(e) => update((d) => { d.amenities[i].enabled = e.target.checked; })} title="Show on site" />
              <select value={a.icon || 'sparkles'} onChange={(e) => update((d) => { d.amenities[i].icon = e.target.value; })}>
                {AMENITY_ICONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
              </select>
              <input type="text" value={a.title} onChange={(e) => update((d) => { d.amenities[i].title = e.target.value; })} placeholder="Amenity title" />
              <input type="text" value={a.text} onChange={(e) => update((d) => { d.amenities[i].text = e.target.value; })} placeholder="Short description (optional)" />
              <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.amenities.splice(i, 1); })}><LuTrash2 aria-hidden="true" /></button>
            </div>
          ))}
        </section>
      ) : null}

      {tab === 'host' ? (
        <section className="admin-panel card">
          <h2>Host Profile</h2>
          <ImageField label="Host Portrait Photo" value={draft.owner.photo} category="Host" alt={draft.owner.name} onNotify={notify} onChange={(v) => update((d) => { d.owner.photo = v; })} />
          <div className="grid2">
            <TextField label="Host Name" value={draft.owner.name} onChange={(v) => update((d) => { d.owner.name = v; })} />
            <TextField label="Hometown" value={draft.owner.hometown} onChange={(v) => update((d) => { d.owner.hometown = v; })} />
            <TextField label="Languages Spoken" value={draft.owner.languages} onChange={(v) => update((d) => { d.owner.languages = v; })} />
            <TextField label="Short Host Intro" value={draft.owner.intro} onChange={(v) => update((d) => { d.owner.intro = v; })} />
          </div>
          <TextField label="Hosting Philosophy Quote" value={draft.owner.philosophy} onChange={(v) => update((d) => { d.owner.philosophy = v; })} />
          <TextField label="Background" multiline rows={2} value={draft.owner.background} onChange={(v) => update((d) => { d.owner.background = v; })} />
          <TextField label="Welcome Message (separate paragraphs with blank lines)" multiline rows={5} value={draft.owner.welcome} onChange={(v) => update((d) => { d.owner.welcome = v; })} />

          <hr className="admin-sep" />
          <h2>Contact & Social Links</h2>
          <div className="grid2">
            <TextField label="Phone Number" value={draft.contact.phone} onChange={(v) => update((d) => { d.contact.phone = v; })} />
            <TextField label="WhatsApp Number" value={draft.contact.whatsapp} onChange={(v) => update((d) => { d.contact.whatsapp = v; })} />
            <TextField label="Email Address" type="email" value={draft.contact.email} onChange={(v) => update((d) => { d.contact.email = v; })} />
            <TextField label="Preferred Contact Hours" value={draft.contact.hours} onChange={(v) => update((d) => { d.contact.hours = v; })} />
            <TextField label="Instagram URL (optional)" value={draft.contact.instagram} onChange={(v) => update((d) => { d.contact.instagram = v; })} />
            <TextField label="Facebook URL (optional)" value={draft.contact.facebook} onChange={(v) => update((d) => { d.contact.facebook = v; })} />
            <TextField label="YouTube URL (optional)" value={draft.contact.youtube} onChange={(v) => update((d) => { d.contact.youtube = v; })} />
            <TextField label="Reservation Section Title" value={draft.booking?.title} onChange={(v) => update((d) => { d.booking.title = v; })} />
            <TextField label="Reservation Button Label (CTA)" value={draft.booking?.cta} onChange={(v) => update((d) => { d.booking.cta = v; })} />
          </div>
        </section>
      ) : null}

      {tab === 'location' ? (
        <section className="admin-panel card">
          <h2>Location & Map</h2>
          <div className="grid2">
            <TextField label="General Location" value={draft.location.general} onChange={(v) => update((d) => { d.location.general = v; })} />
            <TextField label="Google Maps Directions Link" value={draft.location.directionsUrl} onChange={(v) => update((d) => { d.location.directionsUrl = v; })} />
          </div>
          <TextField label="Google Maps Embed URL" value={draft.location.mapEmbedUrl} onChange={(v) => update((d) => { d.location.mapEmbedUrl = v; })} />
          <div className="grid2">
            <TextField label="Nearest Railway Station" value={draft.location.station} onChange={(v) => update((d) => { d.location.station = v; })} />
            <TextField label="Nearest Bus Stand" value={draft.location.busStand} onChange={(v) => update((d) => { d.location.busStand = v; })} />
            <TextField label="Nearest Airport" value={draft.location.airport} onChange={(v) => update((d) => { d.location.airport = v; })} />
            <TextField label="Restaurants & Shops Nearby" value={draft.location.restaurants} onChange={(v) => update((d) => { d.location.restaurants = v; })} />
          </div>

          <hr className="admin-sep" />
          <div className="admin-rowhead">
            <h2>Drive Times Card</h2>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.location.driveTimes.push({ place: '', time: '', emoji: '📍', note: '' }); })}><LuPlus aria-hidden="true" />Add Destination</button>
          </div>
          {(draft.location.driveTimes || []).map((dt, i) => (
            <div key={i} className="admin-listrow">
              <input type="text" value={dt.emoji || ''} style={{ maxWidth: 64 }} onChange={(e) => update((d) => { d.location.driveTimes[i].emoji = e.target.value; })} placeholder="🌴" />
              <input type="text" value={dt.place} onChange={(e) => update((d) => { d.location.driveTimes[i].place = e.target.value; })} placeholder="Place name" />
              <input type="text" value={dt.time} onChange={(e) => update((d) => { d.location.driveTimes[i].time = e.target.value; })} placeholder="30 minutes" />
              <input type="text" value={dt.note || ''} onChange={(e) => update((d) => { d.location.driveTimes[i].note = e.target.value; })} placeholder="Short note" />
              <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.location.driveTimes.splice(i, 1); })}><LuTrash2 aria-hidden="true" /></button>
            </div>
          ))}

          <hr className="admin-sep" />
          <div className="admin-rowhead">
            <h2>Nearby Attractions</h2>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.location.attractions.push({ name: '', distance: '', note: '' }); })}><LuPlus aria-hidden="true" />Add Attraction</button>
          </div>
          {(draft.location.attractions || []).map((a, i) => (
            <div key={i} className="admin-listrow">
              <input type="text" value={a.name} onChange={(e) => update((d) => { d.location.attractions[i].name = e.target.value; })} placeholder="Attraction name" />
              <input type="text" value={a.distance || ''} onChange={(e) => update((d) => { d.location.attractions[i].distance = e.target.value; })} placeholder="Distance (e.g. 10 km)" />
              <input type="text" value={a.note || ''} onChange={(e) => update((d) => { d.location.attractions[i].note = e.target.value; })} placeholder="Short note" />
              <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.location.attractions.splice(i, 1); })}><LuTrash2 aria-hidden="true" /></button>
            </div>
          ))}

          <hr className="admin-sep" />
          <h2>Our Story</h2>
          <div className="grid2">
            <TextField label="Story Heading" value={draft.story.heading} onChange={(v) => update((d) => { d.story.heading = v; })} />
            <TextField label="Story Subheading" value={draft.story.subheading} onChange={(v) => update((d) => { d.story.subheading = v; })} />
          </div>
          <ImageField label="Story Image" value={draft.story.image} category="Exterior" alt={draft.story.heading} onNotify={notify} onChange={(v) => update((d) => { d.story.image = v; })} />
          <TextField
            label="Story Paragraphs (one paragraph per line)"
            multiline
            rows={5}
            value={(draft.story.paragraphs || []).join('\n')}
            onChange={(v) => update((d) => { d.story.paragraphs = v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); })}
          />
          <div className="admin-rowhead">
            <h3>Story Timeline</h3>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.story.timeline.push({ title: '', text: '' }); })}><LuPlus aria-hidden="true" />Add Step</button>
          </div>
          {(draft.story.timeline || []).map((t, i) => (
            <div key={i} className="admin-listrow">
              <input type="text" value={t.title} onChange={(e) => update((d) => { d.story.timeline[i].title = e.target.value; })} placeholder="Step title" />
              <input type="text" value={t.text || ''} onChange={(e) => update((d) => { d.story.timeline[i].text = e.target.value; })} placeholder="Step description" />
              <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.story.timeline.splice(i, 1); })}><LuTrash2 aria-hidden="true" /></button>
            </div>
          ))}

          <hr className="admin-sep" />
          <div className="admin-rowhead">
            <h2>Guest Reviews ({draft.reviews?.length || 0})</h2>
            <button type="button" className="btn btn--secondary btn--sm" onClick={() => update((d) => { d.reviews.push({ id: `r-${Date.now()}`, name: '', rating: 5, stay: '', text: '' }); })}><LuPlus aria-hidden="true" />Add Review</button>
          </div>
          {(draft.reviews || []).map((r, i) => (
            <div key={r.id || i} className="card admin-subcard">
              <div className="grid2">
                <TextField label="Guest Name" value={r.name} onChange={(v) => update((d) => { d.reviews[i].name = v; })} />
                <TextField label="Stay Month / Year" value={r.stay} onChange={(v) => update((d) => { d.reviews[i].stay = v; })} placeholder="e.g. Nov 2026" />
              </div>
              <div className="grid2">
                <TextField label="Rating (1-5)" type="number" value={r.rating} onChange={(v) => update((d) => { d.reviews[i].rating = Math.max(1, Math.min(5, Number(v) || 5)); })} />
                <div className="field" style={{ alignSelf: 'end' }}>
                  <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => update((d) => { d.reviews.splice(i, 1); })}><LuTrash2 aria-hidden="true" />Remove Review</button>
                </div>
              </div>
              <TextField label="Review Text" multiline rows={2} value={r.text} onChange={(v) => update((d) => { d.reviews[i].text = v; })} />
            </div>
          ))}
        </section>
      ) : null}

      {tab === 'reviews' ? (
        <section className="admin-panel card">
          <div className="admin-rowhead">
            <h2>Customer Reviews ({custReviews.length})</h2>
            <button type="button" className="btn btn--secondary btn--sm" disabled={revLoading} onClick={loadCustReviews}>
              <LuRefreshCw aria-hidden="true" />{revLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {custReviews.length === 0 ? (
            <p>No customer reviews submitted yet.</p>
          ) : (
            <div className="admin-enquiries">
              {custReviews.map((r) => (
                <article key={r.id} className="card admin-enq">
                  <div className="admin-rowhead">
                    <strong>{r.name}{r.stay ? ` (${r.stay})` : ''}</strong>
                    <span className="admin-badge admin-badge--ok">{r.rating} / 5 ★</span>
                  </div>
                  <p>{r.text}</p>
                  <div className="admin-rowhead">
                    <small>{r.created_at ? `Submitted: ${new Date(r.created_at).toLocaleString()}` : ''}</small>
                    <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => deleteCustReview(r.id)}>
                      <LuTrash2 aria-hidden="true" />Delete Review
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === 'enquiries' ? (
        <section className="admin-panel card">
          <div className="admin-rowhead">
            <h2>Availability Enquiries ({enquiries.length})</h2>
            <button type="button" className="btn btn--secondary btn--sm" disabled={enqLoading} onClick={loadEnquiries}>
              <LuRefreshCw aria-hidden="true" />{enqLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {enqSource === 'none' ? (
            <p className="admin-alert admin-alert--err">Neon PostgreSQL (<code>DATABASE_URL</code>) is not configured yet, so enquiries are not stored in a database.</p>
          ) : enquiries.length === 0 ? (
            <p>No enquiries saved in Neon PostgreSQL yet.</p>
          ) : (
            <div className="admin-enquiries">
              {enquiries.map((q) => (
                <article key={q.id} className="card admin-enq">
                  <div className="admin-rowhead">
                    <strong>{q.name}</strong>
                    <span className={`admin-badge ${q.email_sent ? 'admin-badge--ok' : ''}`}>
                      {q.email_sent ? <><LuCheck aria-hidden="true" /> Email sent</> : 'Saved in DB'}
                    </span>
                  </div>
                  <p>
                    <strong>Dates:</strong> {String(q.check_in).slice(0, 10)} to {String(q.check_out).slice(0, 10)} &bull;{' '}
                    <strong>Guests:</strong> {q.adults} adults{q.children ? `, ${q.children} children` : ''}
                  </p>
                  <p>
                    <strong>Phone:</strong> <a href={`tel:${q.phone}`}>{q.phone}</a> &bull;{' '}
                    <strong>Email:</strong> <a href={`mailto:${q.email}`}>{q.email}</a>
                  </p>
                  {q.requirements ? <p><strong>Requests:</strong> {q.requirements}</p> : null}
                  <div className="admin-rowhead">
                    <small>Submitted: {new Date(q.created_at).toLocaleString()}</small>
                    <button type="button" className="btn btn--ghost btn--sm admin-danger" onClick={() => deleteEnquiryRow(q.id)}>
                      <LuTrash2 aria-hidden="true" />Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {tab === 'backup' ? (
        <section className="admin-panel card">
          <h2>Export / Import / Reset</h2>
          <p>Download a JSON backup of all current website text, photos, and settings, or restore from a backup.</p>
          <div className="admin-head__actions" style={{ justifyContent: 'flex-start', marginBottom: 20 }}>
            <button type="button" className="btn btn--secondary" onClick={exportJson}>Download JSON Backup</button>
            <button type="button" className="btn btn--ghost admin-danger" disabled={saving} onClick={resetToDefaults}>Reset All Edits to Code Defaults</button>
          </div>
          <TextField label="Import JSON Content" multiline rows={6} value={importText} onChange={setImportText} placeholder="Paste exported JSON here..." />
          <button type="button" className="btn btn--primary" disabled={!importText.trim() || saving} onClick={importJson}>Import & Save</button>
        </section>
      ) : null}
    </main>
  );
}

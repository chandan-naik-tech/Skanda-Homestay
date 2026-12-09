// Admin portal authentication (signed HttpOnly cookie) and full CRUD handlers for site content, photos, and enquiries.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { deleteEnquiry, deleteReview, getSiteContent, listEnquiries, listReviews, resetSiteContent, saveSiteContent } from './db.mjs';
import { deletePhotoById, listPhotos, saveUploadedPhoto, updatePhotoMeta } from './photos.mjs';

const COOKIE_NAME = 'skanda_admin';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function adminSettings(env = process.env) {
  const password = String(env.ADMIN_PASSWORD || '').trim();
  const rawSecret = String(env.ADMIN_SECRET || '').trim();
  const secret = rawSecret || (password ? createHash('sha256').update(`skanda-admin-secret:${password}`).digest('hex') : '');
  return { configured: Boolean(password), password, secret };
}

function sha256(val) {
  return createHash('sha256').update(String(val)).digest();
}

export function verifyPassword(input, expected) {
  if (!expected || typeof input !== 'string') return false;
  return timingSafeEqual(sha256(input), sha256(expected));
}

function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function signSession(exp, secret) {
  const payload = String(exp);
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret, now = Date.now()) {
  if (!token || !secret || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp <= now) return false;
  const expected = createHmac('sha256', secret).update(payload).digest('base64url');
  return timingSafeEqual(sha256(sig || ''), sha256(expected));
}

function isHttps(headers = {}) {
  const proto = String(headers['x-forwarded-proto'] || '').toLowerCase();
  return proto === 'https';
}

function sessionCookie(value, maxAgeSec, headers) {
  const parts = [`${COOKIE_NAME}=${encodeURIComponent(value)}`, 'HttpOnly', 'SameSite=Lax', 'Path=/', `Max-Age=${maxAgeSec}`];
  if (isHttps(headers)) parts.push('Secure');
  return parts.join('; ');
}

export function requireAdmin(headers = {}, env = process.env, now = Date.now()) {
  const cfg = adminSettings(env);
  if (!cfg.configured) return { ok: false, status: 503, error: 'admin-not-configured', message: 'ADMIN_PASSWORD is not configured on the server yet.' };
  const cookies = parseCookies(headers.cookie || '');
  if (!verifySessionToken(cookies[COOKIE_NAME], cfg.secret, now)) {
    return { ok: false, status: 401, error: 'unauthorized', message: 'Please sign in as admin.' };
  }
  return { ok: true };
}

export function handleAdminSession({ headers = {}, env = process.env } = {}) {
  const cfg = adminSettings(env);
  if (!cfg.configured) return { status: 200, json: { ok: true, configured: false, authenticated: false } };
  const auth = requireAdmin(headers, env);
  return { status: 200, json: { ok: true, configured: true, authenticated: auth.ok } };
}

export function handleAdminLogin(body, { headers = {}, env = process.env } = {}) {
  const cfg = adminSettings(env);
  if (!cfg.configured) {
    return { status: 503, json: { ok: false, error: 'admin-not-configured', message: 'Add ADMIN_PASSWORD in .env or Vercel Environment Variables first.' } };
  }
  const password = body && typeof body === 'object' ? body.password : '';
  if (!verifyPassword(password, cfg.password)) {
    return { status: 401, json: { ok: false, error: 'invalid-password', message: 'Incorrect admin password.' } };
  }
  const exp = Date.now() + SESSION_TTL_MS;
  const token = signSession(exp, cfg.secret);
  return {
    status: 200,
    headers: { 'Set-Cookie': sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000), headers) },
    json: { ok: true },
  };
}

export function handleAdminLogout({ headers = {} } = {}) {
  return {
    status: 200,
    headers: { 'Set-Cookie': sessionCookie('', 0, headers) },
    json: { ok: true },
  };
}

export async function handlePublicContent({ env = process.env, sqlClient, localFile } = {}) {
  try {
    const content = await getSiteContent({ env, sqlClient, localFile });
    return { status: 200, json: { ok: true, content: content || null } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'db-failed', message: err.message } };
  }
}

export async function handleAdminContent(method, body, { headers = {}, env = process.env, sqlClient, localFile } = {}) {
  const auth = requireAdmin(headers, env);
  if (!auth.ok) return { status: auth.status, json: { ok: false, error: auth.error, message: auth.message } };

  try {
    if (method === 'GET') {
      const content = await getSiteContent({ env, sqlClient, localFile });
      return { status: 200, json: { ok: true, content: content || null } };
    }
    if (method === 'PUT') {
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { status: 400, json: { ok: false, error: 'invalid', message: 'Content must be a JSON object.' } };
      }
      const saved = await saveSiteContent(body, { env, sqlClient, localFile });
      if (!saved) return { status: 503, json: { ok: false, error: 'not-configured', message: 'Database is not configured to save changes.' } };
      return { status: 200, json: { ok: true } };
    }
    if (method === 'DELETE') {
      await resetSiteContent({ env, sqlClient, localFile });
      return { status: 200, json: { ok: true } };
    }
    return { status: 405, json: { ok: false, error: 'method' } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'save-failed', message: err.message } };
  }
}

export async function handleAdminPhotos(method, body, query = {}, { headers = {}, env = process.env, sqlClient, writeLocal } = {}) {
  const auth = requireAdmin(headers, env);
  if (!auth.ok) return { status: auth.status, json: { ok: false, error: auth.error, message: auth.message } };

  try {
    if (method === 'GET') {
      const data = await listPhotos({ env, sqlClient });
      return { status: 200, json: { ok: true, ...data } };
    }
    if (method === 'POST') {
      const photo = await saveUploadedPhoto(body, { env, sqlClient, ...(writeLocal !== undefined ? { writeLocal } : {}) });
      return { status: 200, json: { ok: true, photo } };
    }
    if (method === 'PUT') {
      await updatePhotoMeta(body, { env, sqlClient });
      return { status: 200, json: { ok: true } };
    }
    if (method === 'DELETE') {
      const id = query.id || (body && body.id);
      await deletePhotoById(id, { env, sqlClient });
      return { status: 200, json: { ok: true } };
    }
    return { status: 405, json: { ok: false, error: 'method' } };
  } catch (err) {
    return { status: 400, json: { ok: false, error: 'photo-failed', message: err.message } };
  }
}

export async function handleAdminEnquiries(method, query = {}, { headers = {}, env = process.env, sqlClient } = {}) {
  const auth = requireAdmin(headers, env);
  if (!auth.ok) return { status: auth.status, json: { ok: false, error: auth.error, message: auth.message } };

  try {
    if (method === 'GET') {
      const data = await listEnquiries({ env, sqlClient });
      return { status: 200, json: { ok: true, ...data } };
    }
    if (method === 'DELETE') {
      const id = query.id;
      if (!id) return { status: 400, json: { ok: false, error: 'missing-id', message: 'Missing enquiry id.' } };
      await deleteEnquiry(id, { env, sqlClient });
      return { status: 200, json: { ok: true } };
    }
    return { status: 405, json: { ok: false, error: 'method' } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'db-failed', message: err.message } };
  }
}

export async function handleAdminReviews(method, query = {}, body = {}, { headers = {}, env = process.env, sqlClient, localFile } = {}) {
  const auth = requireAdmin(headers, env);
  if (!auth.ok) return { status: auth.status, json: { ok: false, error: auth.error, message: auth.message } };

  try {
    if (method === 'GET') {
      const data = await listReviews({ env, sqlClient, localFile });
      return { status: 200, json: { ok: true, ...data } };
    }
    if (method === 'DELETE') {
      const id = query.id || (body && body.id);
      if (!id) return { status: 400, json: { ok: false, error: 'missing-id', message: 'Missing review id.' } };
      await deleteReview(id, { env, sqlClient, localFile });
      return { status: 200, json: { ok: true } };
    }
    return { status: 405, json: { ok: false, error: 'method' } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'db-failed', message: err.message } };
  }
}

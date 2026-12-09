// Vercel serverless function: /api/admin/[action] (session, login, logout, content, photos, enquiries)
import {
  handleAdminContent,
  handleAdminEnquiries,
  handleAdminLogin,
  handleAdminLogout,
  handleAdminPhotos,
  handleAdminReviews,
  handleAdminSession,
} from '../../backend/admin.mjs';

function parseBody(body) {
  if (typeof body === 'string') {
    try { return JSON.parse(body || '{}'); } catch { return null; }
  }
  return body && typeof body === 'object' ? body : {};
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const action = Array.isArray(req.query?.action) ? req.query.action[0] : req.query?.action;
  const body = parseBody(req.body);
  if (body === null) return res.status(400).json({ ok: false, error: 'invalid' });

  let out;
  if (action === 'session') {
    out = handleAdminSession({ headers: req.headers });
  } else if (action === 'login') {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method' }); }
    out = handleAdminLogin(body, { headers: req.headers });
  } else if (action === 'logout') {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'method' }); }
    out = handleAdminLogout({ headers: req.headers });
  } else if (action === 'content') {
    out = await handleAdminContent(req.method, body, { headers: req.headers, localFile: null });
  } else if (action === 'photos') {
    out = await handleAdminPhotos(req.method, body, req.query || {}, { headers: req.headers });
  } else if (action === 'enquiries') {
    out = await handleAdminEnquiries(req.method, req.query || {}, { headers: req.headers });
  } else if (action === 'reviews') {
    out = await handleAdminReviews(req.method, req.query || {}, body, { headers: req.headers, localFile: null });
  } else {
    out = { status: 404, json: { ok: false, error: 'not-found' } };
  }

  if (out.headers) {
    for (const [k, v] of Object.entries(out.headers)) res.setHeader(k, v);
  }
  return res.status(out.status).json(out.json);
}

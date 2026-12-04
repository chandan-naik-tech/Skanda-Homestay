// Vercel serverless function: GET /api/photos/[name]
import { resolvePhoto } from '../../backend/photos.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const name = Array.isArray(req.query?.name) ? req.query.name[0] : req.query?.name;
  const resolved = await resolvePhoto(name);
  if (!resolved) return res.status(404).json({ ok: false, error: 'not-found' });
  res.setHeader('Content-Type', resolved.contentType);
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(resolved.buffer);
}

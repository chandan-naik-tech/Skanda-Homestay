// Vercel serverless function: GET /api/photos
import { listPhotos } from '../backend/photos.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'method' });
  }
  try {
    const data = await listPhotos();
    return res.status(200).json({ ok: true, ...data });
  } catch (err) {
    console.error('[photos] list failed:', err.message);
    return res.status(500).json({ ok: false, error: 'db-failed' });
  }
}

// Vercel serverless function: GET /api/content
import { handlePublicContent } from '../backend/admin.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const out = await handlePublicContent({ localFile: null });
  return res.status(out.status).json(out.json);
}

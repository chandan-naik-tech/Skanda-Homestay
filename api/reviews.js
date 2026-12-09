// Vercel serverless function: GET / POST /api/reviews
import { handleGetReviews, handlePostReview } from '../backend/reviews.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const out = await handleGetReviews({ localFile: null });
    return res.status(out.status).json(out.json);
  }
  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
    const out = await handlePostReview(body, { ip, localFile: null });
    return res.status(out.status).json(out.json);
  }
  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ ok: false, error: 'method' });
}

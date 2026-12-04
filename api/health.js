// Vercel serverless function: GET /api/health
import { mailSettings } from '../backend/enquiry.mjs';
import { dbSettings } from '../backend/db.mjs';
import { adminSettings } from '../backend/admin.mjs';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'method' });
  }
  return res.status(200).json({
    ok: true,
    emailConfigured: mailSettings().configured,
    dbConfigured: dbSettings().configured,
    adminConfigured: adminSettings().configured,
  });
}

// Public customer reviews validation and API handlers (GET /api/reviews, POST /api/reviews).
import { listReviews, saveReview } from './db.mjs';

const str = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

const hits = new Map();
function tooManyReviews(ip, { limit = 5, windowMs = 10 * 60 * 1000, now = Date.now() } = {}) {
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) { hits.set(ip, list); return true; }
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

export function checkReview(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};
  const name = str(b.name, 80);
  const stay = str(b.stay, 60);
  const text = str(b.text, 1000);
  const rating = Number(b.rating);

  if (name.length < 2) errors.name = 'Please enter your name (at least 2 characters).';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'Please select a star rating from 1 to 5.';
  if (text.length < 5) errors.text = 'Please share a few words about your stay (at least 5 characters).';

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, review: { name, rating, stay, text } };
}

export async function handleGetReviews({ env = process.env, sqlClient, localFile } = {}) {
  try {
    const data = await listReviews({ env, sqlClient, localFile });
    return { status: 200, json: { ok: true, ...data } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'db-failed', message: err.message } };
  }
}

export async function handlePostReview(body, { env = process.env, ip = 'unknown', sqlClient, localFile } = {}) {
  if (body && typeof body === 'object' && body.website) return { status: 200, json: { ok: true } };
  const checked = checkReview(body);
  if (!checked.ok) return { status: 400, json: { ok: false, error: 'invalid', errors: checked.errors } };
  if (tooManyReviews(ip)) return { status: 429, json: { ok: false, error: 'rate-limited', message: 'Too many submissions from this connection. Please try again later.' } };
  try {
    const review = await saveReview(checked.review, { env, ip, sqlClient, localFile });
    if (!review) return { status: 503, json: { ok: false, error: 'not-configured', message: 'Review storage is not configured yet.' } };
    return { status: 200, json: { ok: true, review } };
  } catch (err) {
    return { status: 500, json: { ok: false, error: 'save-failed', message: err.message } };
  }
}

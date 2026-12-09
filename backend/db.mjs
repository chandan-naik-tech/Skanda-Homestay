// Neon PostgreSQL storage for enquiries, photo catalog/uploads, and admin-editable site content.
// Uses @neondatabase/serverless over HTTPS so it works identically in Node.js and Vercel serverless functions.
import { neon } from '@neondatabase/serverless';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const LOCAL_CONTENT_FILE = join(here, 'site-content.local.json');
export const LOCAL_REVIEWS_FILE = join(here, 'reviews.local.json');

const schemaPromises = new Map();

/** Reads the Neon PostgreSQL connection string from environment variables. */
export function dbSettings(env = process.env) {
  const url = (env.DATABASE_URL || env.NEON_DATABASE_URL || env.POSTGRES_URL || '').trim();
  return {
    configured: Boolean(url),
    url,
  };
}

/** Ensures enquiries, photos, and site_content tables exist (runs once per connection string per process). */
export function ensureSchema(sql, cacheKey = 'default') {
  if (!schemaPromises.has(cacheKey)) {
    const p = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS enquiries (
          id BIGSERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          email TEXT NOT NULL,
          check_in DATE NOT NULL,
          check_out DATE NOT NULL,
          adults INTEGER NOT NULL,
          children INTEGER NOT NULL DEFAULT 0,
          requirements TEXT NOT NULL DEFAULT '',
          accepts_rules BOOLEAN NOT NULL DEFAULT TRUE,
          ip TEXT NOT NULL DEFAULT '',
          email_sent BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries (created_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS photos (
          id TEXT PRIMARY KEY,
          filename TEXT NOT NULL,
          url TEXT NOT NULL,
          thumb_url TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          width INTEGER NOT NULL DEFAULT 0,
          height INTEGER NOT NULL DEFAULT 0,
          alt TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          mime_type TEXT NOT NULL DEFAULT '',
          image_data TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS mime_type TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE photos ADD COLUMN IF NOT EXISTS image_data TEXT NOT NULL DEFAULT ''`;
      await sql`CREATE INDEX IF NOT EXISTS idx_photos_sort_order ON photos (sort_order ASC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS site_content (
          id TEXT PRIMARY KEY,
          content JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS reviews (
          id BIGSERIAL PRIMARY KEY,
          name TEXT NOT NULL,
          rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
          stay TEXT NOT NULL DEFAULT '',
          text TEXT NOT NULL,
          ip TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_reviews_created_at ON reviews (created_at DESC)`;
    })().catch((err) => {
      schemaPromises.delete(cacheKey);
      throw err;
    });
    schemaPromises.set(cacheKey, p);
  }
  return schemaPromises.get(cacheKey);
}

/** Returns a configured Neon SQL client or null when DATABASE_URL is not set. */
export function getSql(env = process.env, sqlClient) {
  if (sqlClient) return { sql: sqlClient, cacheKey: 'custom' };
  const settings = dbSettings(env);
  if (!settings.configured) return null;
  return { sql: neon(settings.url), cacheKey: settings.url };
}

/** Saves a validated enquiry into Neon PostgreSQL and returns { id, created_at }. */
export async function saveEnquiry(enquiry, { env = process.env, ip = 'unknown', emailSent = false, sqlClient } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) return null;
  const { sql, cacheKey } = client;
  await ensureSchema(sql, cacheKey);
  const rows = await sql`
    INSERT INTO enquiries (name, phone, email, check_in, check_out, adults, children, requirements, accepts_rules, ip, email_sent)
    VALUES (
      ${enquiry.name},
      ${enquiry.phone},
      ${enquiry.email},
      ${enquiry.checkIn},
      ${enquiry.checkOut},
      ${enquiry.adults},
      ${enquiry.children},
      ${enquiry.requirements},
      ${true},
      ${ip},
      ${emailSent}
    )
    RETURNING id, created_at
  `;
  return rows[0] || null;
}

/** Lists stored enquiries newest first. */
export async function listEnquiries({ env = process.env, sqlClient, limit = 200 } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) return { source: 'none', enquiries: [] };
  await ensureSchema(client.sql, client.cacheKey);
  const rows = await client.sql`
    SELECT id, name, phone, email, check_in, check_out, adults, children, requirements, email_sent, created_at
    FROM enquiries
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `;
  return { source: 'neon', enquiries: rows };
}

/** Deletes an enquiry by ID. */
export async function deleteEnquiry(id, { env = process.env, sqlClient } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) return false;
  await ensureSchema(client.sql, client.cacheKey);
  await client.sql`DELETE FROM enquiries WHERE id = ${Number(id)}`;
  return true;
}

/** Reads admin-edited site content overrides from Neon PostgreSQL (or local file fallback when unconfigured). */
export async function getSiteContent({ env = process.env, sqlClient, localFile = LOCAL_CONTENT_FILE } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    if (!localFile || !existsSync(localFile)) return null;
    try { return JSON.parse(readFileSync(localFile, 'utf8')); } catch { return null; }
  }
  await ensureSchema(client.sql, client.cacheKey);
  const rows = await client.sql`SELECT content FROM site_content WHERE id = 'main' LIMIT 1`;
  if (!rows.length) return null;
  const val = rows[0].content;
  return typeof val === 'string' ? JSON.parse(val) : val;
}

/** Saves admin-edited site content overrides to Neon PostgreSQL (or local file fallback). */
export async function saveSiteContent(content, { env = process.env, sqlClient, localFile = LOCAL_CONTENT_FILE } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    if (!localFile) return false;
    writeFileSync(localFile, JSON.stringify(content, null, 2), 'utf8');
    return true;
  }
  await ensureSchema(client.sql, client.cacheKey);
  const json = JSON.stringify(content);
  await client.sql`
    INSERT INTO site_content (id, content, updated_at)
    VALUES ('main', ${json}::jsonb, NOW())
    ON CONFLICT (id) DO UPDATE SET content = EXCLUDED.content, updated_at = NOW()
  `;
  return true;
}

/** Clears admin-edited site content overrides back to defaults. */
export async function resetSiteContent({ env = process.env, sqlClient, localFile = LOCAL_CONTENT_FILE } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    if (localFile && existsSync(localFile)) rmSync(localFile, { force: true });
    return true;
  }
  await ensureSchema(client.sql, client.cacheKey);
  await client.sql`DELETE FROM site_content WHERE id = 'main'`;
  return true;
}

function readLocalReviews(localFile) {
  if (!localFile || !existsSync(localFile)) return [];
  try {
    const parsed = JSON.parse(readFileSync(localFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/** Lists customer reviews newest first (starts empty; no demo data). */
export async function listReviews({ env = process.env, sqlClient, localFile = LOCAL_REVIEWS_FILE, limit = 200 } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    return { source: localFile ? 'local' : 'none', reviews: readLocalReviews(localFile) };
  }
  await ensureSchema(client.sql, client.cacheKey);
  const rows = await client.sql`
    SELECT id, name, rating, stay, text, created_at
    FROM reviews
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `;
  return {
    source: 'neon',
    reviews: rows.map((r) => ({
      id: r.id,
      name: r.name,
      rating: Number(r.rating),
      stay: r.stay || '',
      text: r.text,
      created_at: r.created_at,
    })),
  };
}

/** Saves a validated customer review to Neon PostgreSQL (or local file fallback). */
export async function saveReview(review, { env = process.env, ip = 'unknown', sqlClient, localFile = LOCAL_REVIEWS_FILE } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    if (!localFile) return null;
    const existing = readLocalReviews(localFile);
    const created = {
      id: Date.now(),
      name: review.name,
      rating: review.rating,
      stay: review.stay || '',
      text: review.text,
      created_at: new Date().toISOString(),
    };
    writeFileSync(localFile, JSON.stringify([created, ...existing], null, 2), 'utf8');
    return created;
  }
  await ensureSchema(client.sql, client.cacheKey);
  const rows = await client.sql`
    INSERT INTO reviews (name, rating, stay, text, ip)
    VALUES (${review.name}, ${review.rating}, ${review.stay || ''}, ${review.text}, ${ip})
    RETURNING id, name, rating, stay, text, created_at
  `;
  const r = rows[0];
  return r ? { id: r.id, name: r.name, rating: Number(r.rating), stay: r.stay || '', text: r.text, created_at: r.created_at } : null;
}

/** Deletes a customer review by ID (admin action). */
export async function deleteReview(id, { env = process.env, sqlClient, localFile = LOCAL_REVIEWS_FILE } = {}) {
  const cleanId = Number(id);
  if (!Number.isFinite(cleanId)) return false;
  const client = getSql(env, sqlClient);
  if (!client) {
    if (!localFile || !existsSync(localFile)) return false;
    const next = readLocalReviews(localFile).filter((r) => Number(r.id) !== cleanId);
    writeFileSync(localFile, JSON.stringify(next, null, 2), 'utf8');
    return true;
  }
  await ensureSchema(client.sql, client.cacheKey);
  await client.sql`DELETE FROM reviews WHERE id = ${cleanId}`;
  return true;
}

// Neon PostgreSQL storage for "Check availability" enquiries.
// Uses @neondatabase/serverless over HTTPS so it works identically in Node.js and Vercel serverless functions.
import { neon } from '@neondatabase/serverless';

const schemaPromises = new Map();

/** Reads the Neon PostgreSQL connection string from environment variables. */
export function dbSettings(env = process.env) {
  const url = (env.DATABASE_URL || env.NEON_DATABASE_URL || env.POSTGRES_URL || '').trim();
  return {
    configured: Boolean(url),
    url,
  };
}

/** Ensures the enquiries table and index exist (runs once per connection string per process). */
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
    })().catch((err) => {
      schemaPromises.delete(cacheKey);
      throw err;
    });
    schemaPromises.set(cacheKey, p);
  }
  return schemaPromises.get(cacheKey);
}

/** Saves a validated enquiry into Neon PostgreSQL and returns { id, created_at }. */
export async function saveEnquiry(enquiry, { env = process.env, ip = 'unknown', emailSent = false, sqlClient } = {}) {
  const settings = dbSettings(env);
  if (!sqlClient && !settings.configured) return null;
  const sql = sqlClient || neon(settings.url);
  await ensureSchema(sql, sqlClient ? 'custom' : settings.url);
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

/** Marks an existing enquiry row as emailed after SMTP succeeds. */
export async function markEnquiryEmailed(id, { env = process.env, sqlClient } = {}) {
  if (!id) return;
  const settings = dbSettings(env);
  if (!sqlClient && !settings.configured) return;
  const sql = sqlClient || neon(settings.url);
  await sql`UPDATE enquiries SET email_sent = TRUE WHERE id = ${id}`;
}

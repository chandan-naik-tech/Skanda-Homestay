-- Neon PostgreSQL schema for Skanda Homestay availability enquiries.
-- Automatically ensured on first database write, or run manually in the Neon SQL Editor.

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
);

CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries (created_at DESC);

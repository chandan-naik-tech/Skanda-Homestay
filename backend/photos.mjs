// Photo catalog, Neon PostgreSQL sync/uploads, and safe file serving from backend/photos or Neon DB.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureSchema, getSql } from './db.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const BACKEND_PHOTOS_DIR = join(here, 'photos');
export const FRONTEND_PHOTOS_DIR = join(here, '..', 'frontend', 'public', 'photos');

export const IMAGE_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

/** Catalog of all homestay, host, and nearby photos stored in backend/photos. */
export const PHOTO_CATALOG = [
  { id: 'g-bedroom-1', filename: 'bedroom-1.jpg', url: '/api/photos/bedroom-1.jpg', thumbUrl: '', category: 'Bedroom', width: 711, height: 504, alt: 'Clean, comfortable bedroom and rooms in Kumta at Skanda Homestay', sortOrder: 1 },
  { id: 'g-bedroom-2', filename: 'bedroom-2.jpg', url: '/api/photos/bedroom-2.jpg', thumbUrl: '', category: 'Bedroom', width: 689, height: 955, alt: 'Second bedroom with comfortable bedding for family stay in Kumta', sortOrder: 2 },
  { id: 'g-kitchen-1', filename: 'kitchen-1.jpg', url: '/api/photos/kitchen-1.jpg', thumbUrl: '', category: 'Kitchen', width: 738, height: 544, alt: 'Kitchen corner with a black granite counter, brown cabinets, a sink and a tiled wall', sortOrder: 3 },
  { id: 'g-bathroom-1', filename: 'bathroom-1.jpg', url: '/api/photos/bathroom-1.jpg', thumbUrl: '', category: 'Bathroom', width: 960, height: 1280, alt: 'Bathroom with white and blue tiles, a toilet, a wall-mounted water heater, a shower and a wooden door', sortOrder: 4 },
  { id: 'g-exterior-1', filename: 'home-front.jpg', url: '/api/photos/home-front.jpg', thumbUrl: '/api/photos/home-front-md.jpg', category: 'Exterior', width: 1600, height: 1197, alt: 'Skanda Homestay front view – best homestay in Kumta near Kumta beach with parking in Uttara Kannada', sortOrder: 5 },
  { id: 'home-front-md', filename: 'home-front-md.jpg', url: '/api/photos/home-front-md.jpg', thumbUrl: '', category: 'Exterior', width: 800, height: 599, alt: 'Skanda Homestay front view thumbnail', sortOrder: 6 },
  { id: 'owner', filename: 'owner.jpg', url: '/api/photos/owner.jpg', thumbUrl: '', category: 'Host', width: 1000, height: 1250, alt: 'Portrait of Samartha G. Naik, host of Skanda Homestay', sortOrder: 7 },
  { id: 'g-nearby-1', filename: 'gokarna-trek.jpg', url: '/api/photos/gokarna-trek.jpg', thumbUrl: '', category: 'Nearby', width: 500, height: 889, alt: 'Gokarna beach trek nearby – stay at Skanda Homestay, a convenient homestay near Gokarna', sortOrder: 8 },
  { id: 'g-nearby-2', filename: 'vannalli-beach.jpg', url: '/api/photos/vannalli-beach.jpg', thumbUrl: '', category: 'Nearby', width: 335, height: 597, alt: 'Vannalli Beach, Kumta: scenic cliff-top meadow and sea near our homestay near Kumta beach', sortOrder: 9 },
  { id: 'g-nearby-3', filename: 'murdeshwar-shiva.jpg', url: '/api/photos/murdeshwar-shiva.jpg', thumbUrl: '', category: 'Nearby', width: 387, height: 516, alt: 'Large seated Shiva statue by the sea at Murdeshwar – popular attraction during your stay in Uttara Kannada', sortOrder: 10 },
  { id: 'g-nearby-4', filename: 'gunavanteshwara-temple.jpg', url: '/api/photos/gunavanteshwara-temple.jpg', thumbUrl: '', category: 'Nearby', width: 480, height: 640, alt: 'Sri Gunavanteshwara Temple with a decorated entrance and a tall flower-decked pillar', sortOrder: 11 },
  { id: 'g-nearby-5', filename: 'idagunji-temple.jpg', url: '/api/photos/idagunji-temple.jpg', thumbUrl: '', category: 'Nearby', width: 387, height: 516, alt: 'Shri Idagunji Ganapathi Temple: the carved gateway and signboard', sortOrder: 12 },
  { id: 'g-nearby-6', filename: 'temple-gate.jpg', url: '/api/photos/temple-gate.jpg', thumbUrl: '', category: 'Nearby', width: 387, height: 516, alt: 'Colourful temple entrance gate with pillars, framed by palm trees', sortOrder: 13 },
  { id: 'g-nearby-7', filename: 'yana-caves.jpg', url: '/api/photos/yana-caves.jpg', thumbUrl: '', category: 'Nearby', width: 387, height: 516, alt: 'Yana Caves: a tall dark limestone rock formation rising above the trees', sortOrder: 14 },
  { id: 'g-nearby-8', filename: 'temple-gopura.jpg', url: '/api/photos/temple-gopura.jpg', thumbUrl: '', category: 'Nearby', width: 1200, height: 900, alt: 'A golden-yellow temple gateway tower covered in carved figures, against a blue sky', sortOrder: 15 },
  { id: 'g-nearby-9', filename: 'vishnu-teertha.jpg', url: '/api/photos/vishnu-teertha.jpg', thumbUrl: '', category: 'Nearby', width: 335, height: 597, alt: 'Vishnu Teertha, Kumta: aerial view of a temple pond and red-roofed shrine surrounded by green forest', sortOrder: 16 },
  { id: 'g-nearby-10', filename: 'mirjan-fort.jpg', url: '/api/photos/mirjan-fort.jpg', thumbUrl: '', category: 'Nearby', width: 1280, height: 720, alt: 'Mirjan Fort: a moss-covered laterite stone bastion with steps and walls, under a blue sky', sortOrder: 17 },
];

const syncedKeys = new Set();

/** Seeds the initial photo catalog into Neon PostgreSQL once per process without overwriting admin edits. */
export async function syncPhotosToDb({ env = process.env, sqlClient } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) return false;
  const { sql, cacheKey } = client;
  await ensureSchema(sql, cacheKey);
  if (sqlClient || !syncedKeys.has(cacheKey)) {
    for (const p of PHOTO_CATALOG) {
      await sql`
        INSERT INTO photos (id, filename, url, thumb_url, category, width, height, alt, sort_order)
        VALUES (${p.id}, ${p.filename}, ${p.url}, ${p.thumbUrl}, ${p.category}, ${p.width}, ${p.height}, ${p.alt}, ${p.sortOrder})
        ON CONFLICT (id) DO NOTHING
      `;
    }
    if (!sqlClient) syncedKeys.add(cacheKey);
  }
  return true;
}

/** Returns the photo catalog from Neon PostgreSQL when configured, or the built-in catalog otherwise. */
export async function listPhotos({ env = process.env, sqlClient } = {}) {
  const client = getSql(env, sqlClient);
  if (!client) {
    return { source: 'catalog', photos: PHOTO_CATALOG };
  }
  await syncPhotosToDb({ env, sqlClient });
  const rows = await client.sql`
    SELECT id, filename, url, thumb_url, category, width, height, alt, sort_order
    FROM photos
    ORDER BY sort_order ASC, created_at ASC, id ASC
  `;
  return {
    source: 'neon',
    photos: rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      url: r.url,
      thumbUrl: r.thumb_url || '',
      category: r.category,
      width: r.width,
      height: r.height,
      alt: r.alt,
      sortOrder: r.sort_order,
    })),
  };
}

/** Sanitizes a single-segment filename with an allowed image extension. */
export function safePhotoFilename(rawName, mimeType = '') {
  const base = String(rawName || '')
    .replace(/^.*[\\/]/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const ext = extname(base).toLowerCase();
  const allowedExt = IMAGE_TYPES[ext] ? ext : (MIME_TO_EXT[String(mimeType).toLowerCase()] || '');
  if (!allowedExt) return '';
  const stem = (ext ? base.slice(0, -ext.length) : base).replace(/[^a-z0-9_-]/g, '') || `photo-${Date.now()}`;
  return `${stem.slice(0, 64)}${allowedExt}`;
}

/** Saves an uploaded or replaced photo to Neon PostgreSQL (and local backend/photos when writable). */
export async function saveUploadedPhoto(input, { env = process.env, sqlClient, writeLocal = !env.VERCEL } = {}) {
  const mime = String(input?.mimeType || '').toLowerCase().trim();
  if (!MIME_TO_EXT[mime]) throw new Error('Unsupported image type. Use JPG, PNG, WebP, or SVG.');
  const rawB64 = String(input?.dataBase64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!rawB64) throw new Error('Missing image data.');
  const buf = Buffer.from(rawB64, 'base64');
  if (!buf.length || buf.length > 3.5 * 1024 * 1024) throw new Error('Image must be under 3.5 MB.');

  const filename = safePhotoFilename(input?.filename || `photo-${Date.now()}${MIME_TO_EXT[mime]}`, mime);
  if (!filename) throw new Error('Invalid image filename.');
  const id = String(input?.id || `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`).trim().slice(0, 80);
  const url = `/api/photos/${filename}`;
  const category = String(input?.category || 'Exterior').trim().slice(0, 40) || 'Exterior';
  const alt = String(input?.alt || '').trim().slice(0, 400);
  const width = Math.max(0, Math.min(10000, Math.round(Number(input?.width) || 0)));
  const height = Math.max(0, Math.min(10000, Math.round(Number(input?.height) || 0)));
  const sortOrder = Math.round(Number(input?.sortOrder) || 50);

  if (writeLocal) {
    try {
      mkdirSync(BACKEND_PHOTOS_DIR, { recursive: true });
      writeFileSync(join(BACKEND_PHOTOS_DIR, filename), buf);
    } catch { /* read-only filesystem: Neon still stores it */ }
  }

  const client = getSql(env, sqlClient);
  if (client) {
    await syncPhotosToDb({ env, sqlClient });
    await client.sql`
      INSERT INTO photos (id, filename, url, thumb_url, category, width, height, alt, sort_order, mime_type, image_data)
      VALUES (${id}, ${filename}, ${url}, '', ${category}, ${width}, ${height}, ${alt}, ${sortOrder}, ${mime}, ${buf.toString('base64')})
      ON CONFLICT (id) DO UPDATE SET
        filename = EXCLUDED.filename,
        url = EXCLUDED.url,
        thumb_url = '',
        category = EXCLUDED.category,
        width = EXCLUDED.width,
        height = EXCLUDED.height,
        alt = EXCLUDED.alt,
        sort_order = EXCLUDED.sort_order,
        mime_type = EXCLUDED.mime_type,
        image_data = EXCLUDED.image_data
    `;
  }

  return { id, filename, url, thumbUrl: '', category, width, height, alt, sortOrder };
}

/** Updates photo metadata (category, alt, sortOrder) in Neon PostgreSQL. */
export async function updatePhotoMeta(input, { env = process.env, sqlClient } = {}) {
  const id = String(input?.id || '').trim();
  if (!id) throw new Error('Missing photo id.');
  const client = getSql(env, sqlClient);
  if (!client) return { ok: true };
  await syncPhotosToDb({ env, sqlClient });
  const category = String(input?.category || 'Exterior').trim().slice(0, 40);
  const alt = String(input?.alt || '').trim().slice(0, 400);
  const sortOrder = Math.round(Number(input?.sortOrder) || 0);
  await client.sql`
    UPDATE photos
    SET category = ${category}, alt = ${alt}, sort_order = ${sortOrder}
    WHERE id = ${id}
  `;
  return { ok: true };
}

/** Deletes a photo record by ID from Neon PostgreSQL. */
export async function deletePhotoById(id, { env = process.env, sqlClient } = {}) {
  const cleanId = String(id || '').trim();
  if (!cleanId) throw new Error('Missing photo id.');
  const client = getSql(env, sqlClient);
  if (!client) return { ok: true };
  await syncPhotosToDb({ env, sqlClient });
  await client.sql`DELETE FROM photos WHERE id = ${cleanId}`;
  return { ok: true };
}

/** Safely resolves a single photo filename inside backend/photos (falling back to frontend/public/photos). */
export function resolvePhotoFile(rawName, dirs = [BACKEND_PHOTOS_DIR, FRONTEND_PHOTOS_DIR]) {
  const name = String(rawName || '').trim();
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..') || name.includes('\0')) return null;
  const ext = extname(name).toLowerCase();
  const contentType = IMAGE_TYPES[ext];
  if (!contentType) return null;
  for (const dir of dirs) {
    const file = normalize(join(dir, name));
    if (file.startsWith(normalize(dir) + sep) && existsSync(file) && statSync(file).isFile()) {
      return { path: file, contentType };
    }
  }
  return null;
}

/** Resolves a photo by checking Neon DB uploads first, then backend/photos on disk. */
export async function resolvePhoto(rawName, { env = process.env, sqlClient, dirs } = {}) {
  const name = String(rawName || '').trim();
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..') || name.includes('\0')) return null;

  const client = getSql(env, sqlClient);
  if (client) {
    try {
      await ensureSchema(client.sql, client.cacheKey);
      const rows = await client.sql`
        SELECT mime_type, image_data
        FROM photos
        WHERE filename = ${name} AND image_data <> ''
        ORDER BY created_at DESC
        LIMIT 1
      `;
      if (rows.length && rows[0].image_data) {
        return {
          buffer: Buffer.from(rows[0].image_data, 'base64'),
          contentType: rows[0].mime_type || IMAGE_TYPES[extname(name).toLowerCase()] || 'application/octet-stream',
        };
      }
    } catch { /* fall back to disk if DB query fails */ }
  }

  const file = resolvePhotoFile(name, dirs);
  if (!file) return null;
  return { buffer: readFileSync(file.path), contentType: file.contentType };
}

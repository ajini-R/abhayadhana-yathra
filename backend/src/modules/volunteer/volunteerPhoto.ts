import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import sharp from 'sharp';
import { env } from '../../config/env.js';
import { badRequest } from '../../lib/errors.js';

/**
 * Volunteer photos are PRIVATE files.
 *
 * Public photos (projects, gallery) live in UPLOAD_DIR, which Express serves to everyone.
 * Volunteer photos live in PRIVATE_UPLOAD_DIR, which is NOT served at all.
 * The only way to see one is through a route that first checks who is asking:
 *   the admin, the volunteer themself, or (later) a public page when they gave consent.
 */
const root = path.resolve(env.PRIVATE_UPLOAD_DIR);

// Kept in memory only long enough to check and resize. Maximum 5 MB, one file.
export const photoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

function safePath(key: string): string {
  const full = path.resolve(root, key);
  // Refuse any key that tries to escape the folder (for example "../../secret").
  if (!full.startsWith(root + path.sep)) throw new Error('Invalid photo key');
  return full;
}

/**
 * Check that the upload is a real photo, then save one clean WebP copy. Returns its key.
 * 600px is enough for a face; receipts use a bigger size (1600px) so the small print stays readable.
 */
export async function savePhoto(file: Buffer, maxSize = 600): Promise<string> {
  // sharp reads the real file contents, so a renamed .php or an SVG with a script is refused.
  let format: string | undefined;
  try {
    format = (await sharp(file, { limitInputPixels: 50_000_000 }).metadata()).format;
  } catch {
    throw badRequest('That file is not a valid photo.', { photo: 'Choose a JPEG, PNG or WebP photo' });
  }
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) {
    throw badRequest('Only JPEG, PNG and WebP photos are allowed.', { photo: 'Choose a JPEG, PNG or WebP photo' });
  }
  // rotate() fixes phone-photo orientation; re-encoding removes EXIF data such as GPS location.
  const data = await sharp(file, { limitInputPixels: 50_000_000 })
    .rotate()
    .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();
  const key = `${randomUUID()}.webp`;
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(safePath(key), data);
  return key;
}

export async function removePhoto(key: string | null | undefined) {
  if (key) await fs.rm(safePath(key), { force: true });
}

export function photoPath(key: string): string {
  return safePath(key);
}

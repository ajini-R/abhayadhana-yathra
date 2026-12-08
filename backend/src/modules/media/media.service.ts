import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { pool } from '../../db/pool.js';
import type { Queryable } from '../../db/pool.js';
import { badRequest } from '../../lib/errors.js';
import { cleanTranslated, pick, type Lang, type Translated } from '../../lib/i18n.js';
import { storage } from './storage.js';

export const SIZES = { thumb: 400, medium: 1000, large: 1600 } as const;

export interface MediaRow {
  id: number;
  kind: 'image' | 'video_embed';
  storage_key: string | null;
  width: number | null;
  height: number | null;
  video_provider: 'youtube' | 'facebook' | null;
  video_id: string | null;
  alt_text: Translated;
  caption: Translated;
  in_gallery: boolean;
}

export interface PublicMedia {
  id: number;
  kind: 'image' | 'video_embed';
  alt: string;
  caption: string;
  width?: number;
  height?: number;
  urls?: { thumb: string; medium: string; large: string };
  provider?: string;
  embedUrl?: string;
  watchUrl?: string;
}

export function toPublicMedia(row: MediaRow, lang: Lang): PublicMedia {
  const base = { id: row.id, kind: row.kind, alt: pick(row.alt_text, lang), caption: pick(row.caption, lang) };
  if (row.kind === 'image' && row.storage_key) {
    return {
      ...base,
      width: row.width ?? undefined,
      height: row.height ?? undefined,
      urls: {
        thumb: storage.url(`${row.storage_key}-thumb.webp`),
        medium: storage.url(`${row.storage_key}-medium.webp`),
        large: storage.url(`${row.storage_key}-large.webp`),
      },
    };
  }
  const { embedUrl, watchUrl } = videoUrls(row.video_provider!, row.video_id!);
  return { ...base, provider: row.video_provider!, embedUrl, watchUrl };
}

/** Admin view: shows every language and extra flags. */
export function toAdminMedia(row: MediaRow) {
  return { ...toPublicMedia(row, 'en'), altText: row.alt_text, captionText: row.caption, inGallery: row.in_gallery };
}

function videoUrls(provider: string, id: string) {
  if (provider === 'youtube') {
    return {
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
    };
  }
  return {
    embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(id)}&show_text=false`,
    watchUrl: id,
  };
}

/** Accept only YouTube and Facebook links. Anything else is refused. */
export function parseVideoUrl(input: string): { provider: 'youtube' | 'facebook'; videoId: string } {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw badRequest('That is not a valid web link.');
  }
  if (url.protocol !== 'https:') throw badRequest('The link must start with https://');
  const host = url.hostname.replace(/^www\.|^m\./, '');
  const ytId = /^[\w-]{11}$/;

  if (host === 'youtu.be') {
    const id = url.pathname.slice(1);
    if (ytId.test(id)) return { provider: 'youtube', videoId: id };
  }
  if (host === 'youtube.com') {
    const v = url.searchParams.get('v');
    if (v && ytId.test(v)) return { provider: 'youtube', videoId: v };
    const m = url.pathname.match(/^\/(?:embed|shorts)\/([\w-]{11})$/);
    if (m?.[1]) return { provider: 'youtube', videoId: m[1] };
  }
  if (host === 'facebook.com' || host === 'fb.watch') {
    return { provider: 'facebook', videoId: `https://${url.hostname}${url.pathname}${url.search}` };
  }
  throw badRequest('Only YouTube and Facebook video links are allowed.');
}

export async function createImage(params: {
  file: Buffer;
  alt: Translated;
  caption: Translated;
  inGallery: boolean;
  adminId: number;
}): Promise<MediaRow> {
  const alt = cleanTranslated(params.alt);
  if (Object.keys(alt).length === 0) throw badRequest('Alt text (a short description of the photo) is required.');

  // sharp reads the real file contents. It rejects anything that is not a genuine image,
  // whatever the file name or the "Content-Type" claim.
  let format: string | undefined;
  try {
    format = (await sharp(params.file, { limitInputPixels: 50_000_000 }).metadata()).format;
  } catch {
    throw badRequest('That file is not a valid image.');
  }
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) {
    throw badRequest('Only JPEG, PNG and WebP images are allowed.');
  }

  const now = new Date();
  const base = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
  let width = 0;
  let height = 0;
  for (const [name, size] of Object.entries(SIZES)) {
    // rotate() fixes phone-photo orientation; re-encoding removes EXIF data such as GPS location.
    const { data, info } = await sharp(params.file, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: size, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    await storage.put(`${base}-${name}.webp`, data);
    if (name === 'large') {
      width = info.width;
      height = info.height;
    }
  }

  const { rows } = await pool.query<MediaRow>(
    `INSERT INTO media (kind, storage_key, mime_type, width, height, size_bytes, alt_text, caption, in_gallery, uploaded_by)
     VALUES ('image', $1, 'image/webp', $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [base, width, height, params.file.length, JSON.stringify(alt), JSON.stringify(cleanTranslated(params.caption)), params.inGallery, params.adminId],
  );
  return rows[0]!;
}

export async function createVideo(params: {
  url: string;
  caption: Translated;
  inGallery: boolean;
  adminId: number;
}): Promise<MediaRow> {
  const { provider, videoId } = parseVideoUrl(params.url);
  const { rows } = await pool.query<MediaRow>(
    `INSERT INTO media (kind, video_provider, video_id, caption, in_gallery, uploaded_by)
     VALUES ('video_embed', $1, $2, $3, $4, $5) RETURNING *`,
    [provider, videoId, JSON.stringify(cleanTranslated(params.caption)), params.inGallery, params.adminId],
  );
  return rows[0]!;
}

export async function removeMedia(row: MediaRow) {
  if (row.kind === 'image' && row.storage_key) {
    await Promise.all(Object.keys(SIZES).map((n) => storage.remove(`${row.storage_key}-${n}.webp`)));
  }
}

export async function mediaByIds(ids: number[], db: Queryable = pool): Promise<Map<number, MediaRow>> {
  const map = new Map<number, MediaRow>();
  if (ids.length === 0) return map;
  const { rows } = await db.query<MediaRow>('SELECT * FROM media WHERE id = ANY($1::bigint[])', [ids]);
  for (const r of rows) map.set(r.id, r);
  return map;
}

/** All media attached to items of one type, grouped by item id (in saved order). */
export async function mediaForEntities(entityType: string, ids: number[], db: Queryable = pool) {
  const out = new Map<number, MediaRow[]>();
  if (ids.length === 0) return out;
  const { rows } = await db.query<MediaRow & { entity_id: number }>(
    `SELECT m.*, em.entity_id FROM entity_media em JOIN media m ON m.id = em.media_id
      WHERE em.entity_type = $1 AND em.entity_id = ANY($2::bigint[])
      ORDER BY em.sort_order, em.id`,
    [entityType, ids],
  );
  for (const r of rows) {
    const list = out.get(r.entity_id) ?? [];
    list.push(r);
    out.set(r.entity_id, list);
  }
  return out;
}

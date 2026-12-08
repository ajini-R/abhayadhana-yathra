import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';

/**
 * Where uploaded photos live. Today: a folder on disk (development).
 * Later we add an S3 version with the same three functions, and nothing else changes.
 */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  remove(key: string): Promise<void>;
  url(key: string): string;
}

const root = path.resolve(env.UPLOAD_DIR);

function safePath(key: string): string {
  const full = path.resolve(root, key);
  // Refuse any key that tries to escape the uploads folder (for example "../../secret").
  if (!full.startsWith(root + path.sep)) throw new Error('Invalid storage key');
  return full;
}

export const localStorage: Storage = {
  async put(key, data) {
    const full = safePath(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, data);
  },
  async remove(key) {
    await fs.rm(safePath(key), { force: true });
  },
  url(key) {
    return `${env.PUBLIC_BASE_URL}/uploads/${key}`;
  },
};

export const storage: Storage = localStorage;
export const uploadRoot = root;

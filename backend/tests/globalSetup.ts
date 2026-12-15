import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

/**
 * Starts a real, throw-away PostgreSQL 16 for the tests (no Docker needed),
 * or uses TEST_DATABASE_URL when you provide one.
 */
let stop: (() => Promise<void>) | undefined;

export default async function setup() {
  process.env.NODE_ENV = 'test';
  process.env.RATE_LIMIT_ENABLED = 'true';
  process.env.TRUST_PROXY = '1'; // lets tests pretend to be different visitors with X-Forwarded-For
  process.env.JWT_SECRET = 'test_secret_that_is_at_least_32_characters_long';
  process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'abhaya-test-uploads');
  process.env.PRIVATE_UPLOAD_DIR = path.join(os.tmpdir(), 'abhaya-test-private-uploads');

  let url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const require = createRequire(import.meta.url);
    const { default: EmbeddedPostgres } = require('embedded-postgres') as typeof import('embedded-postgres');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'abhaya-pg-'));
    const port = 54000 + Math.floor(Math.random() * 1000);
    const pg = new EmbeddedPostgres({
      databaseDir: dir,
      user: 'test',
      password: 'test',
      port,
      persistent: false,
      // Always UTF-8, so Sinhala and Tamil text can be stored. Without this, Windows
      // creates the database in a Windows code page and every si/ta save fails.
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('abhaya_test');
    url = `postgres://test:test@localhost:${port}/abhaya_test`;
    stop = async () => {
      await pg.stop();
      await fs.rm(dir, { recursive: true, force: true });
    };
  }
  process.env.DATABASE_URL = url;

  // Build the tables with the REAL migration files.
  const { runMigrations } = await import('../src/db/migrate.js');
  await runMigrations(url, 'up');
  await fs.rm(process.env.UPLOAD_DIR, { recursive: true, force: true });
  await fs.rm(process.env.PRIVATE_UPLOAD_DIR, { recursive: true, force: true });
}

export async function teardown() {
  await stop?.();
}

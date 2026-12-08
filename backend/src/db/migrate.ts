import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { env } from '../config/env.js';

// Usage:  npm run migrate        (apply all new migrations)
//         npm run migrate:down   (undo the last migration)
const direction = process.argv[2] === 'down' ? 'down' : 'up';
const here = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(databaseUrl: string, dir: 'up' | 'down' = 'up') {
  return runner({
    databaseUrl,
    dir: path.resolve(here, '../../../database/migrations'),
    direction: dir,
    migrationsTable: 'pgmigrations',
    count: dir === 'down' ? 1 : Infinity,
    log: (msg: string) => console.log(msg),
  });
}

// Run directly from the command line (not when imported by tests).
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations(env.DATABASE_URL, direction)
    .then((done) => {
      console.log(`Migrations ${direction}: ${done.length} applied.`);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

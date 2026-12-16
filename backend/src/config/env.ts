import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load the ".env" file from the project root (one folder above "backend").
// In production the variables come from the server instead, and this file is absent.
const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../../.env'), quiet: true });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  UPLOAD_DIR: z.string().default('./uploads'),
  // PRIVATE files (volunteer photos). Never served as public static files.
  PRIVATE_UPLOAD_DIR: z.string().default('./private-uploads'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4000'),
  // How many reverse proxies sit in front of the API (0 in development).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Step 11: the AI assistant (Google Gemini). Without a key the assistant is simply hidden.
  // The key is SECRET: it lives only here on the server, never in the browser or in Git.
  GEMINI_API_KEY: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(10).optional()),
  GEMINI_MODEL: z.string().default('gemini-3.1-flash-lite'),
  ASSISTANT_HOURLY_LIMIT: z.coerce.number().int().positive().default(10), // questions per visitor per hour
  ASSISTANT_DAILY_LIMIT: z.coerce.number().int().positive().default(300), // questions per day, whole site
  // Rate limits can be relaxed in automated tests.
  RATE_LIMIT_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`\nInvalid environment configuration:\n${problems}\n\nCopy .env.example to .env and fill it in.\n`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;

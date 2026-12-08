---
name: abhaya-backend
description: Use when changing the Abhayadhana Yathra API, database schema, uploads or privacy rules so security and data rules stay intact.
---

# Abhayadhana Yathra backend

Read `AGENTS.md` first.

## Rules
- New table or column means a new numbered SQL migration with Up and Down sections. Never edit an applied migration.
- Translated text is JSONB `{"en","si","ta"}` with a CHECK that `en` exists. Read it with `pick(value, lang)` which falls back to English.
- Privacy is enforced twice: by database CHECK constraints and by the API (safe-column selects, consent forced false for non-testimonials).
- Public routes never select email, phone, name or IP data. Add a test when you add a public route.
- Uploads are re-encoded with sharp to WebP (thumb 400, medium 1000, large 1600) which strips location data. Only images up to 5 MB. Videos are embeds from YouTube or Facebook only.
- Rate-limit anything public that writes. Keep the honeypot on public forms.
- Admin routes sit behind `requireAdmin` and write an audit log entry.
- Errors use `{ error: { code, message, fields? } }`. Success uses `{ data, meta? }`.

## Checks
`npm run typecheck` and `npm test` must pass. Tests start their own temporary PostgreSQL 16.

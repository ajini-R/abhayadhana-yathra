# Abhayadhana Yathra website

A website that shows the work of Abhayadhana Yathra and invites people to help.
**It takes no payments.** Visitors contact the admin directly on WhatsApp, Telegram or email.

```
frontend/   React + TypeScript + Vite + Tailwind   (what visitors see, port 5173)
backend/    Node + Express + TypeScript            (the API, port 4000)
database/   SQL migrations and starter data        (PostgreSQL 16)
docker-compose.yml                                 (runs PostgreSQL for you)
```

## What you need installed
Node.js (LTS), Git, Docker Desktop (running).

## First-time setup (about 10 minutes)

Open a terminal in this folder. On Windows, PowerShell is fine.

**1. Settings file**
```
copy .env.example .env
```
Open `.env` and change `JWT_SECRET` to a long random text (at least 32 characters). This one value signs login cookies, so keep it private. `.env` is never committed to Git.

**2. Start the database** (Docker downloads PostgreSQL 16 the first time)
```
docker compose up -d
```
Check it with `docker compose ps`. The `db` service should say "healthy".

**3. Install and prepare the backend**
```
cd backend
npm install
npm run migrate        # creates all the tables
npm run seed           # adds the empty contact and site settings
npm run seed:sample    # OPTIONAL: adds clearly marked [SAMPLE] content so pages are not empty
npm run admin:create -- brother@example.com "Brother Name"    # asks for a password
npm run dev            # API on http://localhost:4000
```
Leave this terminal running.

**4. Start the frontend** (a second terminal)
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

## Everyday use
```
docker compose up -d          # start the database
cd backend  && npm run dev    # terminal 1
cd frontend && npm run dev    # terminal 2
```
Stop the database with `docker compose stop`. Your data stays in a Docker volume. `docker compose down -v` deletes it.

## Checks
```
cd backend  && npm test && npm run typecheck
cd frontend && npm run typecheck && npm run build
```
Backend tests start their own temporary PostgreSQL 16, so they need no Docker.

## Things to know
- **Contact buttons** stay hidden until the admin saves WhatsApp, Telegram or email in settings (`PUT /api/admin/settings`). WhatsApp format: digits only with country code, e.g. `94771234567`.
- **Languages**: Sinhala, English and Tamil. The Sinhala and Tamil texts in `frontend/src/i18n/si.ts` and `ta.ts` are drafts. Please ask a native speaker to review them before launch.
- **Photos**: the site shows calm doorway placeholders until real photos are uploaded. Uploads are re-encoded and stripped of location data.
- **Not built yet**: cloud storage for photos (S3), share previews, and deployment.

## The admin area (for the brother)
Open http://localhost:5173/admin and sign in with the email and password you made with `npm run admin:create`.
- **Dashboard**: a short to-do list (new messages, drafts, missing contact details).
- **Projects, Future plans, News, Animals**: add and edit in English, Sinhala and Tamil (English is required). Save as a draft, then **Publish** when ready. Nothing is public until published.
- **Photos & videos**: upload photos (every photo needs a short description) or add YouTube/Facebook videos.
- **Feedback**: read messages. A story can be published only if the person gave permission. Suggestions and concerns are never public.
- **Impact numbers**: the big numbers on the home page. Only real numbers you add appear.
- **Site & contact**: WhatsApp, Telegram and email details (buttons stay hidden until filled in), the home headline and the About page.
- **Activity**: a record of changes. **My password**: change your password.

## Project rules for helpers
`AGENTS.md` (also loaded through `CLAUDE.md`) holds the requirements and UI rules. `.claude/skills/` has two short guides: `abhaya-ui-ux` and `abhaya-backend`.

## API in one minute
Public: `GET /api/projects, /plans, /articles, /animals, /impact, /gallery, /testimonials, /settings/public`, `POST /api/feedback`. Add `?lang=si|en|ta`.
Admin (login required): `/api/admin/*`, with login at `POST /api/admin/auth/login`.
Volunteer (approved volunteers only): `/api/volunteer/*`, with login at `POST /api/volunteer/auth/login`. Volunteer pages arrive in a later step.

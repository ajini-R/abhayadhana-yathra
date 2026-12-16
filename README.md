# Abaya Dhana Yathra website

A website that shows the work of **Abaya Dhana Yathra**, a volunteer-run community initiative in Sri Lanka that helps animals and people in need, and invites people to help.

**It takes no payments.** Visitors contact the admin directly on WhatsApp, Telegram or email.

Available in **Sinhala, English and Tamil**.

```
frontend/            React + TypeScript + Vite + Tailwind   (what visitors see, port 5173)
backend/             Node + Express + TypeScript            (the API, port 4000)
backend/Dockerfile   builds the backend into a container    (same image the server will run)
database/            SQL migrations and starter data        (PostgreSQL 16)
docker-compose.yml   runs PostgreSQL, and optionally the backend, for you
```

## Who uses the site
| Role | Account? | What they can do |
|---|---|---|
| **Visitor** | No | Browse projects, plans, news, animals and the gallery; send feedback; contact the admin |
| **Volunteer** | Yes, approved by the admin | Sign in only after approval. Volunteer pages (registration, joining projects) are coming next |
| **Admin** | Yes | Manage all content, photos, feedback, settings and accounts |

All accounts live in one `users` table with a `role` and a `status` (pending / approved / rejected).

## Tech stack
- **Frontend:** React 19, TypeScript, Vite, Tailwind 4, react-router, i18next, react-hook-form + zod
- **Backend:** Node.js, Express 5, TypeScript, Zod validation, `pg`, JWT in an HTTP-only cookie, multer + sharp for photos
- **Database:** PostgreSQL 16 with numbered SQL migrations (node-pg-migrate)
- **Containers:** Docker and Docker Compose (multi-stage backend image)
- **Tests:** Vitest + Supertest against a real temporary PostgreSQL

## Security and privacy, built in
- Passwords stored only as **bcrypt hashes**; the same error for a wrong email or a wrong password.
- Login cookie is **HTTP-only** and **SameSite**; failed logins are **rate-limited**.
- **Role checks read the database on every request**, so blocking an account works immediately.
- Rules are enforced **twice**: in the API (Zod) and in the database (CHECK constraints), e.g. an admin can never be "pending".
- Testimonials are public only with consent; names, emails, phone numbers and IPs are never public.
- Uploaded photos are re-encoded to WebP and stripped of location data.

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
npm run admin:create -- you@example.com "Your Name"    # asks for a password (hidden while typing)
npm run dev            # API on http://localhost:4000
```
Leave this terminal running. Forgot the admin password? Run `admin:create` again with the same email.

**4. Start the frontend** (a second terminal)
```
cd frontend
npm install
npm run dev
```
Open http://localhost:5173

## Everyday use
```
docker compose up -d          # start the database only
cd backend  && npm run dev    # terminal 1 (restarts by itself when you save a file)
cd frontend && npm run dev    # terminal 2
```
Stop the database with `docker compose stop`. Your data stays in a Docker volume. `docker compose down -v` deletes it.

After pulling new code, run `npm run migrate` in `backend/` to apply any new database changes.

## Run the backend in Docker (like the real server)
Day to day you develop with `npm run dev`. Use the container **once per finished step**, or before deploying, to check the app still runs the way the server will run it.

Stop `npm run dev` in the backend first (both use port 4000), then:
```
docker compose --profile app up -d --build     # build the image, start db + backend
docker compose ps                              # backend should become "healthy"
docker compose logs -f backend                 # watch the API logs (Ctrl+C to stop watching)
docker compose exec -it backend node dist/scripts/createAdmin.js you@example.com "Your Name"
docker compose stop backend                    # back to normal development (database keeps running)
```
- The frontend (`npm run dev` in `frontend/`) works with either backend: Vite forwards `/api` to port 4000.
- Migrations run automatically every time the container starts.
- Inside Docker the backend reaches the database by its service name `db`, not `localhost`.
- Uploaded photos are kept in the `uploads` volume, so rebuilding the container keeps them.
- Health check: http://localhost:4000/api/health returns `"status":"ok","database":"up"`.

## Checks
```
cd backend  && npm test && npm run typecheck
cd frontend && npm run typecheck && npm run build
```
Backend tests start their own temporary PostgreSQL 16 (always UTF-8, so Sinhala and Tamil work on Windows too), so they need no Docker.

## Things to know
- **Contact buttons** stay hidden until the admin saves WhatsApp, Telegram or email in settings (`PUT /api/admin/settings`). WhatsApp format: digits only with country code, e.g. `94771234567`.
- **Languages**: Sinhala, English and Tamil. The Sinhala and Tamil texts in `frontend/src/i18n/si.ts` and `ta.ts` are drafts. Please ask a native speaker to review them before launch.
- **Photos**: the site shows calm doorway placeholders until real photos are uploaded. Uploads are re-encoded and stripped of location data.
- **Videos**: added as YouTube or Facebook links, never uploaded as files.

## The admin area
Open http://localhost:5173/admin and sign in with the email and password you made with `npm run admin:create`.
- **Dashboard**: a short to-do list (new messages, drafts, missing contact details).
- **Projects, Future plans, News, Animals**: add and edit in English, Sinhala and Tamil (English is required). Save as a draft, then **Publish** when ready. Nothing is public until published.
- **Photos & videos**: upload photos (every photo needs a short description) or add YouTube/Facebook videos.
- **Feedback**: read messages. A story can be published only if the person gave permission. Suggestions and concerns are never public.
- **Impact numbers**: the big numbers on the home page. Only real numbers you add appear.
- **Site & contact**: WhatsApp, Telegram and email details (buttons stay hidden until filled in), the home headline and the About page.
- **Activity**: a record of changes. **My password**: change your password.

## Project status
**Done**
- Public website and admin CMS in three languages
- Roles and login: Admin, Volunteer, Visitor (roadmap Step 1)
- Backend container with Docker Compose, running locally (roadmap Step 2a)
- Volunteers: application with photo and consent, admin approval, organisation positions (roadmap Step 5)
- Projects upgrade: progress, dates, project teams and roles, project updates (roadmap Step 6)
- Feedback by author type: stories grouped by who wrote them, linked to projects, extra privacy for people we helped (roadmap Step 7)
- Donors: the admin records donations made outside the site; a public Supporters page shows only what each donor agreed to (roadmap Step 8)
- Finance dashboard: expenses with private receipts, other income and opening balance, project goals and budgets, charts, forecasts, CSV/PDF/printable reports; for the admin and the Treasurer only (roadmap Step 9)
- Real-time notifications (Socket.IO): a bell for the admin and for volunteers, live pop-ups, live badges, and public project pages that update without reloading (roadmap Step 10)
- AI assistant ("Ask us", Google Gemini): answers only from public website information, in English, Sinhala and Tamil, streamed word by word; nothing saved (roadmap Step 11)

**Next**
1. Real content, then a full UI/UX redesign based on it
2. Deployment: AWS EC2, Nginx, Cloudflare, domain `abayadhanayathra.com`

## Project rules for helpers
`AGENTS.md` (also loaded through `CLAUDE.md`) holds the requirements and UI rules. `.claude/skills/` has two short guides: `abhaya-ui-ux` and `abhaya-backend`.

## API in one minute
- **Public:** `GET /api/projects, /plans, /articles, /animals, /impact, /gallery, /testimonials, /settings/public, /health`, `POST /api/feedback`. Add `?lang=si|en|ta`.
- **Admin** (admin login required): `/api/admin/*`, login at `POST /api/admin/auth/login`.
- **Volunteer** (approved volunteers only): `/api/volunteer/*`, login at `POST /api/volunteer/auth/login`.
  - Anyone may apply: `POST /api/volunteer/register` (form with a photo). Projects: `GET /api/volunteer/projects`, `POST`/`DELETE /api/volunteer/projects/:id/join`.
- **Project teams (public):** `GET /api/projects/:slug/team`, `GET /api/projects/:slug/updates`, `GET /api/volunteer-photos/:id` (only with the volunteer's consent).
- **Donors (public):** `GET /api/donors`, `GET /api/donor-photos/:id` (only what each donor agreed to). Admin: `/api/admin/donors`, `/api/admin/donations` (the site never takes payments; the admin records gifts made directly).
- **Finance** (admin + the Treasurer only, never public): `/api/finance/*` — `summary`, `expenses` (+ `/:id/receipt`), `income`, `donations`, `categories`, `projects` (+ `/:id/budget`), `reports/transactions(.csv)`, `reports/report.pdf`. The Treasurer opens it at `/finance`, the admin at `/admin/finance`.
- **Notifications:** `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all` (signed-in people, own messages only). Live messages use Socket.IO on the same port (`/socket.io`); behind Nginx, that path needs the WebSocket `Upgrade` headers.
- **AI assistant:** `GET /api/assistant/status`, `POST /api/assistant/chat` (streams one JSON object per line). Needs `GEMINI_API_KEY` in `.env`; without it the chat is hidden. Limits: `ASSISTANT_HOURLY_LIMIT`, `ASSISTANT_DAILY_LIMIT`.
- Success responses look like `{ data, meta? }`; errors look like `{ error: { code, message, fields? } }`.

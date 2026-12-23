# FormCraft AI — AI-Powered Google Forms Automation

> Workspace: `ai-google-form-automation` · Product name: **FormCraft AI**

FormCraft AI turns a plain-language prompt into a structured form, lets you refine it in a visual editor with a live preview, saves drafts to your dashboard, and publishes the result as a **Google Form** — or as a local preview form when Google OAuth credentials are not configured yet.

It is designed to be **runnable immediately**: a fresh checkout with no external accounts uses an embedded PostgreSQL database (PGlite), a built-in rules/template AI generator, demo sign-in and a local Google Form preview. Switching to real Google Forms, PostgreSQL/Supabase, Google sign-in and an OpenAI-compatible LLM is configuration-only.

---

## Highlights

- **AI form generation** — natural-language prompt → canonical `FormDefinition` (title, description, questions), validated by strict Zod schemas. Supports an OpenAI-compatible Chat Completions provider with JSON mode, schema-repair retries, timeouts and clean error mapping. Falls back to a built-in local generator so the demo works offline.
- **8 ready-made templates** — Student Feedback, Employee Feedback, Event Registration, Customer Feedback, Quiz, College Survey, Job Application and Course Evaluation. Clicking a template prefills a proven prompt; advanced options (language, question count, sections, required %, audience, complexity, categories, question types) remain editable.
- **Visual form editor** — 7 question types (`SHORT_ANSWER`, `PARAGRAPH`, `MULTIPLE_CHOICE`, `CHECKBOX`, `DROPDOWN`, `LINEAR_SCALE`, `DATE`), required toggles, options editor, section grouping, linear-scale range and end labels, drag-and-drop and button reordering, duplicate/delete, inline validation and a live Google-Form-style preview. Responsive layout with a dedicated edit/preview switch on small screens.
- **Publishing** — real Google Forms API v1 (`forms.create` + `forms.batchUpdate`) with Google Drive cleanup if population fails, token refresh and encrypted-at-rest OAuth tokens. In demo mode, publishes to a local HTML preview that behaves like a Google Form (including native required-field validation).
- **Republish in place** — publishing a saved draft updates the existing saved record and its preview link instead of creating duplicate rows in the dashboard. (A fresh Google Form is created on each publish; see [Known limitations](#known-limitations).)
- **Dashboard** — stats, debounced search, sorting (newest, oldest, title A–Z/Z–A), direct preview/Google Form link, copy link, delete confirmation, and "Resume draft".
- **Generation history** — every AI generation is stored with its prompt, provider/model summary, questions and sections. Reopen a result in the editor, expand its questions, or reuse the prompt.
- **Security** — opaque HttpOnly session cookies with keyed token hashes, double-submit CSRF protection + Origin allowlist, Google OAuth state validation, AES-256-GCM encryption of Google tokens, Helmet security headers/CSP, strict input validation, request size limits, rate limiting, structured error responses and PII/token log redaction.
- **Draft resilience** — the in-progress editor draft is persisted per user in the browser. Explicit sign-out clears it; a session expiry keeps it on-device and restores it after signing back in.
- **Tests** — 56 backend tests (5 files) covering API, security, AI mock engine, Google payload mapping and live Google integration with mocked network, plus 62 frontend tests (8 files) covering auth, pages, editor, preview, drafts and the API client.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                            Browser (React 18 SPA)                           │
│  Vite + TypeScript + Tailwind CSS + React Router + @dnd-kit                  │
│                                                                              │
│  /login   /  Dashboard   /generate Generator   /editor Editor   /history     │
│  AuthContext · DraftContext (localStorage per user) · ToastContext           │
│  lib/api.ts: credentials:include, CSRF token, 401 event, 403 CSRF retry      │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │  /api/*  (Vite dev proxy in development,
                                    │           same origin / reverse proxy in production)
┌───────────────────────────────────▼──────────────────────────────────────────┐
│                       Backend API (Node.js + Express + TS)                   │
│                                                                              │
│  Helmet/CSP · CORS allowlist · JSON 256kb limit · rate limiters              │
│  CSRF double-submit + Origin check · optionalAuth/requireAuth                │
│                                                                              │
│  Routes:  /api/auth/*   /api/ai/generate   /api/forms/*   /api/history       │
│           /api/mock-google/forms/:id/viewform   /api/health                  │
│                                                                              │
│  Services: auth/session · oauth (Google) · google (mock | live)              │
│            AI (openai-compatible | built-in template engine)                 │
│  Repositories: users · sessions · oauth_accounts · forms · questions ·       │
│                generation history                                            │
└───────────────┬──────────────────────────┬───────────────────────────┬───────┘
                │                          │                           │
       ┌────────▼─────────┐     ┌──────────▼──────────┐     ┌──────────▼─────────┐
       │ PostgreSQL /     │     │ Google OAuth 2.0 +  │     │ OpenAI-compatible  │
       │ Supabase (pg)    │     │ Forms API v1 +      │     │ Chat Completions    │
       │ or embedded      │     │ Drive API v3        │     │ API (optional)      │
       │ PGlite (dev)     │     │ (live mode only)    │     │                     │
       └──────────────────┘     └─────────────────────┘     └────────────────────┘
```

**Request flow example (publish):** Editor validates the draft client-side with the shared Zod schema → `POST /api/forms/create-google` with CSRF header and session cookie → API validates again, verifies ownership of `formId`/`generationId` → Google integration (mock or live) creates the form → the saved form row and questions are written in one database transaction → the UI marks the draft published, points its link at the new URL and shows the success dialog.

### Repository layout

| Path | Package | Responsibility |
| --- | --- | --- |
| `shared/` | `@gfa/shared` | Shared Zod schemas & types (`FormDefinition`, generation options, API request/response contracts) and the template catalog. Built to `shared/dist` and consumed by both apps. |
| `backend/` | `@gfa/backend` | Express API: config loading/validation, SQL migrations & repositories, sessions/CSRF/auth, OAuth, AI providers, Google mock/live integrations, mock viewer, error handling, logs, tests. |
| `backend/migrations/` | — | Plain SQL migrations (`001_initial.sql`). Applied on startup or via `npm run db:migrate`. |
| `frontend/` | `@gfa/frontend` | React SPA: pages (Login, Dashboard, Generator, Editor, History, 404), reusable preview/editor components, contexts, API client, tests. Built to `frontend/dist`. |
| Docs | — | `README.md`, `SETUP.md`, `DEPLOYMENT.md`, `SECURITY.md`, `DEVELOPMENT_PLAN.md`. |

### Tech stack

- **Frontend:** React 18, React Router 6, Vite 6, TypeScript, Tailwind CSS 3.4, lucide-react icons, `@dnd-kit` drag-and-drop, Zod.
- **Backend:** Node.js ≥ 20.12, Express 4, TypeScript, Zod, `pg`, `@electric-sql/pglite`, `google-auth-library`, `pino` / `pino-http`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `tsx`, Vitest + Supertest.
- **Database:** PostgreSQL 14+ / Supabase Postgres in production; embedded PGlite (`@electric-sql/pglite`) for zero-setup local development and tests.
- **External APIs (optional):** Google OAuth 2.0, Google Forms API v1, Google Drive API v3, OpenAI-compatible Chat Completions API.

### Data model (summary)

`users` · `sessions` · `oauth_accounts` · `forms` · `form_questions` · `form_generation_history` · `schema_migrations`.
Full column definitions are in [`backend/migrations/001_initial.sql`](backend/migrations/001_initial.sql); all tables are scoped to a user via `user_id` and every query filters by the authenticated user.

### API surface (summary)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service + database + mode status (200 / 503 degraded). |
| `GET` | `/api/auth/config` | Public auth/integration flags for the frontend (`googleEnabled`, `demoEnabled`, `integrationMode`). |
| `GET` | `/api/auth/csrf` | Reads/ensures the double-submit CSRF cookie and returns its token. |
| `GET` | `/api/auth/me` | Current user or `null`. |
| `GET` | `/api/auth/google` | Starts Google OAuth 2.0 (state + safe `next` cookie). |
| `GET` | `/api/auth/google/callback` | Validates state, exchanges code, stores encrypted tokens, creates session. |
| `POST` | `/api/auth/demo-login` | Local demo account (`demo@local.test`); disabled by default in production. |
| `POST` | `/api/auth/logout` | Destroys the current session and clears the cookie. |
| `POST` | `/api/ai/generate` | Generates a form from a prompt + optional structured options, stores history. |
| `POST` | `/api/forms` | Saves a new draft. |
| `GET` | `/api/forms?search=&sort=` | Lists the user's saved forms with question counts. |
| `GET` | `/api/forms/:id` | Loads a saved form with ordered questions. |
| `PATCH` | `/api/forms/:id` | Updates title, description and/or questions. |
| `DELETE` | `/api/forms/:id` | Deletes the saved record (does not delete anything in Google Drive). |
| `POST` | `/api/forms/create-google` | Creates a mock/live Google Form; with `formId` updates that saved record in place. |
| `GET` | `/api/history?limit=` | Lists the user's AI generations. |
| `GET` | `/api/history/:id` | Loads one generation. |
| `GET` | `/api/mock-google/forms/:googleFormId/viewform` | Local HTML preview of a mock-published form (mock mode only). |

---

## Quick start (zero credentials)

**Prerequisites:** Node.js ≥ 20.12 and npm (tested on Node 24, npm 11, Windows).

```bash
npm install
npm run dev
```

Then open **http://localhost:5173** and click **Continue with demo account**.

`npm run dev` builds `@gfa/shared`, then starts the backend API on `:4000` and the Vite dev server on `:5173` (which proxies `/api` to the backend).

A `.env` file with generated local secrets and demo defaults already exists in this working copy (it is gitignored). On a fresh clone, create it first:

```bash
cp .env.example .env
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('TOKEN_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

Paste both values into `.env` and set `DEMO_AUTH_ENABLED=true`. See [SETUP.md](SETUP.md) for every variable and live-mode configuration.

### What works out of the box

| Area | Default local behavior (`auto` modes) |
| --- | --- |
| Database | Embedded PGlite at `backend/data/pglite` (resolved from the backend workspace directory). Migrations run on startup. |
| AI | Built-in template/rules generator (provider shown as `mock`). |
| Google | Demo mode: publishing creates a local mock form at `http://localhost:4000/api/mock-google/forms/mockform-…/viewform`. |
| Sign-in | "Continue with demo account" (`demo@local.test`). |
| Secrets | Real secrets from the gitignored root `.env`; tokens in the DB are still AES-256-GCM encrypted with `TOKEN_ENCRYPTION_KEY`. |

---

## Scripts

Run from the repository root:

| Command | Description |
| --- | --- |
| `npm run dev` | Build shared, then run backend (`tsx watch`) and frontend (Vite) together. |
| `npm run dev:backend` / `npm run dev:frontend` | Run one workspace in watch mode. |
| `npm run build` | Build shared → backend (`tsc`) → frontend (`tsc -b && vite build`). |
| `npm start` | Start the compiled backend (`backend/dist/server.js`). In production it also serves `frontend/dist` when present (`SERVE_FRONTEND=true`). |
| `npm run db:migrate` | Apply pending SQL migrations against the configured database. |
| `npm test` | Build shared, then run backend tests and frontend tests. |
| `npm run test:backend` / `npm run test:frontend` | Run one test suite. Frontend tests are more deterministic with `CI=1`. |
| `npm run typecheck` | Type-check shared (build), backend and frontend. |

Useful single commands after a build:

```bash
node backend/dist/server.js     # compiled API (+ SPA if present and enabled)
node backend/dist/db/migrate.js # compiled migration runner
```

> `@gfa/shared` is imported from `shared/dist`. After changing `shared/src`, run `npm run build -w @gfa/shared` (or restart `npm run dev`, which runs `predev`).

---

## Configuration at a glance

All backend configuration is environment variables read from the process environment or `.env` (loaded from the current working directory, parent, or repository root; tests use `NODE_ENV=test` and ignore `.env`). Invalid values fail fast at startup with a clear message.

Key switches:

| Variable | Local default | Production requirement |
| --- | --- | --- |
| `DATABASE_URL` | empty → PGlite | **Required** PostgreSQL/Supabase connection string (`PGSSL=true` when required). |
| `GOOGLE_INTEGRATION_MODE` | `auto` (mock without credentials) | `live` or `auto` with client ID/secret. |
| `AI_PROVIDER` | `auto` (mock without `AI_API_KEY`) | `openai` or `auto` with `AI_API_KEY`. |
| `DEMO_AUTH_ENABLED` | `true` in development | `false` unless you intentionally want demo login. |
| `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY` | Required, ≥ 32 / ≥ 24 chars | Required, random, stored in a secret manager. |
| `COOKIE_SECURE` | `false` (dev over HTTP) | `true` (HTTPS). |
| `SERVE_FRONTEND` | `false` | `true` for the single-service deployment (defaults to `true` in production when `frontend/dist` exists). |

The complete variable reference, Google Cloud setup, database setup and AI provider setup are in **[SETUP.md](SETUP.md)**.

---

## Testing & verification

```bash
npm run typecheck
npm test
npm run build
```

Current status (verified in this workspace):

- Backend: **5 test files, 56 tests passing** — health/config, auth + CSRF + logout, AI mock generation rules (English/Tamil, templates, option precedence), Google Forms payload conversion, live Google integration with mocked network (create → batchUpdate → responder URI, token refresh, Drive cleanup, OAuth scope checks, corrupt-token reconnect), ownership isolation, validation and republish-in-place transaction.
- Frontend: **8 test files, 62 tests passing** — API client (CSRF refresh/retry, 401 event, errors), draft helpers & persistence, `FormPreview`, `LoginPage` (incl. boot retry), `DashboardPage` (search/sort/delete, sign-out cleanup, session-expiry draft recovery), `GeneratorPage`, `EditorPage` (editing, validation, save, publish, republish, load saved form, error states), `HistoryPage`.
- Type-check and production build pass (frontend bundle ≈ 416 kB JS / 121 kB gzip, CSS ≈ 56 kB / 9.4 kB gzip).
- Manual browser QA covered demo login, template generation, editor controls, preview, validation, save, publish, republish, mock preview submission, dashboard search/sort/delete, history reuse/open, session-expiry draft retention, 404 routing, and desktop (1440 px) / mobile (390 px) layouts. Real Google OAuth/Forms calls were not executed against Google because no Google credentials existed in this environment.

---

## Documentation

- **[SETUP.md](SETUP.md)** — prerequisites, full environment reference, local/PostgreSQL/Supabase setup, Google Cloud OAuth + Forms/Drive API setup, AI provider setup, modes, troubleshooting.
- **[DEPLOYMENT.md](DEPLOYMENT.md)** — production build, required env, reverse proxy, single-service vs split hosting, migrations, health checks, backups, rotation, platform notes, go-live checklist.
- **[SECURITY.md](SECURITY.md)** — implemented security controls, secret handling, threat model, production hardening.
- **[DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)** — phase-by-phase implementation record (Phases 1–12 + QA + review), architecture decisions, data model, test coverage, known limitations and future improvements.

---

## Known limitations

- **Live Google is implemented but not tested against real Google in this workspace.** It is covered by unit/integration tests with intercepted HTTP calls. First live use requires the Google Cloud setup in [SETUP.md](SETUP.md).
- **Google Forms API constraints:** conditional logic/branching, quiz answer keys/scoring, file upload questions, images/videos, response collection/viewing/export and some UI-only features are not supported. Sections are exported as page breaks (`pageBreakItem`).
- **Republishing creates a new Google Form** (and a new mock preview link) and updates the saved dashboard record to point at it. The previous Google Form is left untouched in Google Drive; the previous mock link returns 404 after republishing.
- **Deleting a saved form in the dashboard only removes local data**; it never deletes the Google Form in Drive.
- **Built-in (mock) generator is a template/rules engine, not an LLM.** It is strongest for the 8 bundled templates and English; the Tamil question bank currently covers the student feedback template. Other arbitrary prompts/languages need a real AI provider.
- **Embedded PGlite is single-process and local-only.** Use PostgreSQL/Supabase for production or multiple instances. `PGLITE_DATA_DIR=memory://` is available for ephemeral runs/tests.
- **Rate limiting is in-memory per backend process**; multi-instance deployments need a shared store or edge limits.
- **Drafts are browser-local** (`localStorage`), not synced across devices. Only saved forms appear in the dashboard.
- **Google OAuth external apps in "Testing" publishing status** have refresh tokens that expire after 7 days; publish the app or use Internal/Workspace users to avoid reconnecting weekly.
- **No real-time collaboration, roles/teams, audit viewer, billing, email notifications, or response analytics.**

See [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md#known-limitations) for details and [Future improvements](DEVELOPMENT_PLAN.md#future-improvements).

---

## License / status

Private project (`"private": true` in all workspace packages). No license file is included; add one before distributing.

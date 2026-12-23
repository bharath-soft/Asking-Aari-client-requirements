# Setup Guide

This guide covers everything needed to run FormCraft AI locally in demo mode, connect a real PostgreSQL/Supabase database, configure Google Cloud OAuth + Forms + Drive, and configure an OpenAI-compatible AI provider.

- **Just want to see it run?** Follow [1. Quick local demo](#1-quick-local-demo) — no external accounts required.
- **Going live?** Complete sections [4](#4-database-setup), [5](#5-google-cloud-setup-oauth--forms--drive) and [6](#6-ai-provider-setup), then see [DEPLOYMENT.md](DEPLOYMENT.md).

---

## 1. Quick local demo

### Prerequisites

- Node.js **≥ 20.12** (tested on Node 24)
- npm (bundled with Node)
- A modern browser

### Steps

```bash
# from the repository root (D:\aari work on Windows)
npm install
npm run dev
```

Open **http://localhost:5173** and choose **Continue with demo account**.

What `npm run dev` does:

1. `predev` builds the shared package (`shared/dist`).
2. Starts the backend with `tsx watch src/server.ts` on **http://localhost:4000**.
3. Starts the frontend Vite dev server on **http://localhost:5173**, proxying `/api/*` to the backend.
4. On backend startup the embedded PGlite database is opened and SQL migrations run automatically.

A `.env` file prepared for local demo use already exists in this working copy. It is gitignored. For a fresh checkout, create it:

```bash
cp .env.example .env
node -e "console.log('SESSION_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('TOKEN_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
```

Paste both generated values into `.env` (replacing the empty `SESSION_SECRET=` and `TOKEN_ENCRYPTION_KEY=` lines) and add:

```dotenv
NODE_ENV=development
DEMO_AUTH_ENABLED=true
GOOGLE_INTEGRATION_MODE=auto
AI_PROVIDER=auto
DATABASE_URL=
```

With no Google credentials and no `AI_API_KEY`, the backend selects:

- **AI provider:** `mock` — built-in template/rules generator
- **Google integration:** `mock` — local Google Form preview (no Google calls)
- **Database:** embedded PGlite (default directory `./data/pglite` relative to the backend process)
- **Auth:** Google OAuth disabled, demo sign-in enabled

### Verify it is running

```bash
curl http://localhost:4000/api/health
```

Expected demo response (abridged):

```json
{
  "status": "ok",
  "database": "up",
  "aiProvider": "mock",
  "googleIntegrationMode": "mock",
  "googleOAuthConfigured": false,
  "demoAuthEnabled": true
}
```

If the database is unreachable the endpoint returns HTTP `503` with `"status": "degraded"` and `"database": "down"`.

### Reset local data

With the workspace scripts, the backend working directory is `backend/`, so PGlite files live in **`backend/data/pglite`**. To start over:

1. Stop the backend process.
2. Delete `backend/data` (this is only local database data).
3. Start `npm run dev` again. Migrations re-run; the demo user is recreated on the next demo sign-in.

> PGlite is an embedded, single-process database. Only one backend process may use the same `PGLITE_DATA_DIR` at a time. For multiple processes/instances or production, use PostgreSQL.

---

## 2. Environment file loading

The backend reads configuration from `process.env` plus the first `.env` file found in this order:

1. `<current working directory>/.env`
2. `<current working directory>/../.env`
3. `<repo root>/.env` (resolved from the source or compiled file location)
4. `<backend>/.env`

Real environment variables always take precedence over `.env` values. The recommended location is the **repository root `.env`**.

Notes:

- When `NODE_ENV=test`, `.env` loading is skipped and test-only defaults are used so the test suite is self-contained.
- Configuration is validated at startup. Invalid booleans/integers/ranges, missing secrets, `GOOGLE_INTEGRATION_MODE=live` without credentials, `AI_PROVIDER=openai` without `AI_API_KEY`, or `NODE_ENV=production` without `DATABASE_URL` cause the server to exit with a clear error.
- Never commit `.env`. Only `.env.example` is tracked.
- The frontend has no secrets. In development, the Vite proxy target can be overridden with the shell environment variable `VITE_PROXY_TARGET` (default `http://localhost:4000`); API calls are always made to relative `/api/...` URLs.

---

## 3. Environment variable reference

### Runtime

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production`. Production requires `DATABASE_URL`, defaults `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `DEMO_AUTH_ENABLED=false`, and enables SPA serving when `frontend/dist/index.html` exists. |
| `PORT` | `4000` | Backend HTTP port (1–65535). |
| `BACKEND_URL` | `http://localhost:${PORT}` | Public base URL of the API. Used for default OAuth redirect URI and mock Google Form preview links. |
| `FRONTEND_URL` | `http://localhost:5173` | Public base URL of the web app. Used for OAuth post-login redirects, CORS allowlist, CSRF Origin allowlist, and mock-mode redirects. |

### Security

| Variable | Default | Notes |
| --- | --- | --- |
| `SESSION_SECRET` | *(required)* | Random string ≥ 32 characters. Used as the HMAC-SHA256 key ("pepper") for hashing opaque session tokens before storage. Rotating it invalidates all existing sessions (users must sign in again). |
| `TOKEN_ENCRYPTION_KEY` | *(required)* | Random secret ≥ 24 characters (64 hex chars or base64-encoded 32 bytes are used directly as AES-256 key material; anything else is SHA-256 derived). Encrypts Google access/refresh tokens at rest with AES-256-GCM. Rotating it makes stored Google tokens unreadable — users must sign in with Google again. |
| `SESSION_TTL_HOURS` | `168` (7 days) | Session lifetime in hours (1–720). Sessions are stored hashed in the database and expired rows are purged on login, hourly, and at startup. |
| `COOKIE_SECURE` | `true` in production, else `false` | Adds the `Secure` attribute to session/CSRF/OAuth cookies. Must be `true` when serving over HTTPS. |
| `COOKIE_SAMESITE` | `lax` | `lax`, `strict`, or `none`. `none` requires `COOKIE_SECURE=true` and HTTPS. Keep the app and API on the same site. |
| `CORS_ORIGINS` | *(empty)* | Comma-separated extra browser origins allowed by CORS/CSRF checks. `FRONTEND_URL` is always allowed. |
| `TRUST_PROXY` | `true` in production, else `false` | Enables Express `trust proxy` (1 hop) so client IPs and secure cookies work behind a reverse proxy. **Only enable when traffic actually passes through a trusted proxy**, otherwise clients can spoof forwarded headers. |
| `RATE_LIMIT_DISABLED` | `true` in tests, else `false` | Disables API rate limiting. Never enable in production. |

Rate limits (per IP, per process window):

| Scope | Window | Limit |
| --- | --- | --- |
| All `/api/*` | 15 min | 600 requests |
| Auth endpoints (`/api/auth/*` Google OAuth, demo login) | 15 min | 120 requests |
| AI generation (`POST /api/ai/generate`) | 15 min | 40 requests |
| Google Form creation (`POST /api/forms/create-google`) | 15 min | 60 requests |

### Demo authentication

| Variable | Default | Notes |
| --- | --- | --- |
| `DEMO_AUTH_ENABLED` | `true` in development/test, `false` in production | Shows "Continue with demo account" and enables `POST /api/auth/demo-login`, which signs into (or creates) `demo@local.test`. This account has no Google OAuth tokens, so it cannot publish in live Google mode. Disable in production. |

### Database

| Variable | Default | Notes |
| --- | --- | --- |
| `DATABASE_URL` | *(empty)* | PostgreSQL connection string. If empty, embedded PGlite is used. **Required when `NODE_ENV=production`.** |
| `PGLITE_DATA_DIR` | `./data/pglite` | Directory for embedded PGlite when `DATABASE_URL` is empty, resolved relative to the backend process working directory. `memory://` gives an ephemeral in-memory database (used by tests). |
| `PGSSL` | `false` | When `true`, connects to PostgreSQL with TLS (`rejectUnauthorized: false`, suitable for most managed hosts that present provider certificates). Many hosts also accept `?sslmode=require` in `DATABASE_URL`. |
| `AUTO_MIGRATE` | `true` | Applies pending `backend/migrations/*.sql` files at startup. In production you may prefer running `npm run db:migrate` as a release step and setting this to `false`. |

### Google integration

| Variable | Default | Notes |
| --- | --- | --- |
| `GOOGLE_INTEGRATION_MODE` | `auto` | `auto`: live when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, otherwise mock. `live`: always call Google APIs; fails at startup without credentials. `mock`: always use local mock Google Forms (Google login still appears if credentials are set). |
| `GOOGLE_CLIENT_ID` | *(empty)* | OAuth 2.0 Web application client ID from Google Cloud. |
| `GOOGLE_CLIENT_SECRET` | *(empty)* | OAuth 2.0 client secret. Server-side only. |
| `GOOGLE_REDIRECT_URI` | `${BACKEND_URL}/api/auth/google/callback` | Must exactly match an Authorized redirect URI on the OAuth client. |

### AI provider

| Variable | Default | Notes |
| --- | --- | --- |
| `AI_PROVIDER` | `auto` | `auto`: `openai` when `AI_API_KEY` is non-empty, otherwise `mock`. `openai`: requires `AI_API_KEY` (fails at startup otherwise). `mock`: always use the built-in local generator, even if a key is set. |
| `AI_API_KEY` | *(empty)* | API key for the OpenAI-compatible provider. Server-side only. |
| `AI_BASE_URL` | `https://api.openai.com/v1` | Base URL of the Chat Completions API; the backend appends `/chat/completions`. |
| `AI_MODEL` | `gpt-4o-mini` | Model name understood by your provider. |
| `AI_TIMEOUT_MS` | `45000` | Per-request timeout (1000–120000 ms). |
| `AI_MAX_RETRIES` | `1` | Additional attempts (0–3) after the first; used for transient errors and schema-repair retries. |
| `AI_MAX_OUTPUT_TOKENS` | `4000` | `max_tokens` sent to the provider (500–16000). |
| `AI_JSON_MODE` | `true` | Sends `response_format: { "type": "json_object" }`. If the provider rejects it with HTTP 400, the backend retries without JSON mode on the next attempt. Set `false` for providers that do not support JSON mode. |

### Server / logging

| Variable | Default | Notes |
| --- | --- | --- |
| `SERVE_FRONTEND` | `true` in production when `frontend/dist/index.html` exists, else `false` | Serves the built SPA from the backend with an SPA fallback for non-`/api` GET routes. |
| `LOG_LEVEL` | `info` (`silent` in tests) | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`. Logs are structured JSON via pino. |

---

## 4. Database setup

### Option A — Embedded PGlite (default, zero setup)

Best for local development, demos and tests.

- Leave `DATABASE_URL` empty.
- Data persists in `PGLITE_DATA_DIR` (default `./data/pglite` relative to backend cwd → `backend/data/pglite` when using the root npm scripts).
- Schema is managed by the same SQL migrations as PostgreSQL — no separate dialect.
- Use an absolute path (e.g. `PGLITE_DATA_DIR=D:/formcraft-data/pglite`) if you run the backend from varying working directories.
- Use `memory://` for ephemeral data.
- Do not point multiple backend processes at the same directory.

### Option B — PostgreSQL 14+

1. Create a role and database:

   ```sql
   CREATE USER formcraft WITH PASSWORD 'use-a-strong-password';
   CREATE DATABASE formcraft OWNER formcraft;
   ```

2. Set in `.env`:

   ```dotenv
   DATABASE_URL=postgres://formcraft:use-a-strong-password@localhost:5432/formcraft
   PGSSL=false
   AUTO_MIGRATE=true
   ```

3. Start the backend (or run `npm run db:migrate`). The migration runner creates `schema_migrations` and applies `backend/migrations/001_initial.sql` in a transaction.

The schema requires only standard PostgreSQL features (UUIDs, `TIMESTAMPTZ`, `JSONB`, `ON DELETE CASCADE` checks).

### Option C — Supabase (or any managed Postgres)

1. Create a Supabase project.
2. In **Project Settings → Database**, copy a Postgres connection string (URI format).
   - Use the **direct connection** or **Session pooler** for migrations (standard `BEGIN`/`COMMIT` transactions). If your network is IPv6-only-limited, Supabase's direct host may be unreachable — use the pooler or the IPv4 add-on as appropriate for your plan.
   - A transaction pooler connection can be used for the app's runtime queries if desired, since the app does not rely on session-level state; keep the pool small (`pg` pool max 10 in production, 2 in tests).
3. Set:

   ```dotenv
   DATABASE_URL=postgres://postgres.<project-ref>:<password>@<host>:5432/postgres?sslmode=require
   PGSSL=true
   AUTO_MIGRATE=true
   ```

4. Run `npm run db:migrate` or start the backend.
5. No Supabase JS client, Supabase Auth or Row Level Security policies are used — this app talks to Supabase purely as managed PostgreSQL with its own backend authentication and per-user query scoping. (If you expose the database PostgREST API, keep RLS enabled on tables / do not expose tables publicly; the app does not need PostgREST at all.)

### Migrations

- Files live in `backend/migrations/` and are named `NNN_description.sql` (currently `001_initial.sql`).
- Applied filenames are recorded in `schema_migrations`.
- Each migration runs in a single transaction and rolls back on failure.
- `npm run db:migrate` uses the same `.env` and database selection as the server. With PGlite, stop the dev server first (single-process file lock).
- For production, prefer `AUTO_MIGRATE=false` plus an explicit `npm run db:migrate` release step.

### Tables created

| Table | Purpose |
| --- | --- |
| `users` | Google/demo profile: unique `google_id` and `email`, name, `profile_image`. |
| `sessions` | `token_hash` (HMAC-SHA256 of the opaque cookie token), `user_id`, expiry. |
| `oauth_accounts` | Encrypted Google access/refresh tokens, expiry, granted scope, token type (one row per user). |
| `forms` | Saved drafts and published records: title, description, `status` (`draft`/`created`/`failed`), Google form ID/URL, timestamps. |
| `form_questions` | Ordered questions per form: text, type, required, options JSON, section, scale JSON. |
| `form_generation_history` | AI prompt + generated form JSON per generation. |
| `schema_migrations` | Applied migration names. |

---

## 5. Google Cloud setup (OAuth + Forms + Drive)

Do this when you want **real Google sign-in and real Google Forms**. Until then the app stays in demo/mock Google mode.

### 5.1 Create a project and enable APIs

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create (or select) a project.
2. Go to **APIs & Services → Library** and enable:
   - **Google Forms API**
   - **Google Drive API** (used to clean up a partially created form if population fails)
3. No service account is required; forms are created in the signed-in user's Google account.

### 5.2 Configure the OAuth consent screen

1. Open **APIs & Services → OAuth consent screen**.
2. Choose **External** (any Google account; add test users while the app is in Testing) or **Internal** (Google Workspace organization only).
3. Fill in app name, user support email and developer contact email.
4. Add scopes used by the app:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/forms.body` — create and edit forms
   - `https://www.googleapis.com/auth/drive.file` — manage the Drive files created by this app (cleanup)
5. While the app is in **Testing** status, add the Google accounts you will sign in with under **Test users**.

> **Important for external apps in Testing mode:** Google limits refresh tokens for apps in Testing to roughly 7 days; users will need to sign in again after they expire. Publishing the app (or using Internal/Workspace users) avoids the weekly reconnect.

### 5.3 Create OAuth client credentials

1. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**.
2. Application type: **Web application**.
3. Authorized JavaScript origins:
   - Local: `http://localhost:5173`
   - Production: `https://forms.example.com` (your frontend origin)
4. Authorized redirect URIs:
   - Local: `http://localhost:4000/api/auth/google/callback`
   - Production: `https://api.example.com/api/auth/google/callback` (or `https://forms.example.com/api/auth/google/callback` in single-service hosting)
5. Copy the client ID and client secret into `.env`:

   ```dotenv
   GOOGLE_CLIENT_ID=1234567890-xxxxxxxx.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-xxxxxxxxxxxxxxxx
   GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback
   GOOGLE_INTEGRATION_MODE=auto
   ```

   The redirect URI here must be **character-for-character identical** to one configured in Google Cloud, including scheme, host, port and path.

6. Restart the backend. `/api/health` should now report `"googleIntegrationMode": "live"` and `"googleOAuthConfigured": true`, and the login page shows **Continue with Google**.

### 5.4 How the Google flow works

1. **Sign-in / connect:** `GET /api/auth/google` generates a random `state` stored in a short-lived (10 min) HttpOnly cookie and redirects to Google with scopes `openid email profile forms.body drive.file`, `access_type=offline`, `prompt=consent` and `include_granted_scopes=true`. The callback validates `state` against the cookie, exchanges the code, verifies the ID token and email verification, upserts the user, encrypts and stores the tokens, and creates a session.
2. **Publishing:** `POST /api/forms/create-google`
   - Loads the user's encrypted access token, checks that it includes the `forms.body` scope, and refreshes it via the stored refresh token if it expires within 60 seconds (or has already expired). Refreshed tokens are re-encrypted and saved.
   - `POST https://forms.googleapis.com/v1/forms` creates an empty form with the title.
   - `POST https://forms.googleapis.com/v1/forms/{id}:batchUpdate` sets the description, adds page breaks for new sections and appends questions (required flags, choice options, paragraph, linear scale, date).
   - If `batchUpdate` fails (HTTP error, network error or timeout), the backend best-effort deletes the partially created form via Drive API `DELETE /drive/v3/files/{id}` and returns a mapped error.
   - The responder URL is read from the create/batchUpdate response, or fetched with `GET /forms/{id}?fields=formId,responderUri`, falling back to `https://docs.google.com/forms/d/{id}/viewform`.
   - On success the saved form row is created (or updated in place when `formId` is sent) with status `created` and the Google Form ID/URL.
3. **Reconnect cases:** If Google reports `invalid_grant` during refresh, the stored OAuth account is deleted and the API returns HTTP 401 with code `GOOGLE_RECONNECT_REQUIRED`. The editor shows a reconnect prompt. Signing in with Google again re-authorizes and saves fresh tokens.

In live mode, use **Continue with Google** rather than demo sign-in when publishing: the demo user has no linked Google tokens.

### 5.5 Verify live Google publishing

1. Sign in with **Continue with Google** (a test user added to the OAuth consent screen).
2. Generate or open a form, save it if desired, then click **Create Google Form** / **Publish to Google Forms**.
3. Confirm the success dialog's link opens a Google Form containing the same title, description, sections and questions.
4. Check the form exists in the Google account's Drive and that the dashboard row is marked **Published**.
5. Optional failure checks:
   - Revoke app access in your Google Account (**Security → Third-party apps & services**) and try publishing again → the API returns a reconnect-required error.
   - Temporarily disable the Forms API in Google Cloud and try publishing → a permission/API error is surfaced with a readable message.

### 5.6 Production OAuth publication

- For external users, Google may require OAuth app verification for the sensitive Forms scope (and a privacy policy/authorized domain). Until verified, only added test users (or Workspace-internal users) can authorize the app.
- Add production redirect URIs and origins, and set `GOOGLE_REDIRECT_URI` to the production callback URL.
- Keep the client secret in your hosting provider's secret manager.

---

## 6. AI provider setup

### 6.1 Built-in local generator (default)

When `AI_PROVIDER=mock`, or `AI_PROVIDER=auto` with no `AI_API_KEY`, generation uses the backend's local rules/template engine (`provider: "mock"`):

- Recognizes the 8 built-in templates by prompt keywords or `options.template`.
- Applies structured options (language, question count, sections, required %, audience, complexity, categories, allowed question types).
- English question banks for all templates; Tamil bank currently covers the student feedback template (other templates fall back to English content).
- Works offline, has no per-request cost, and is deterministic-ish for demos/tests. It is not an LLM: arbitrary topics or non-English languages are best handled by a real AI provider.

The generator page shows the actual title/provider in the success toast, and each generation is stored in history with the form definition.

### 6.2 OpenAI

```dotenv
AI_PROVIDER=openai          # or auto with AI_API_KEY set
AI_API_KEY=sk-...
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini        # or another chat model available to your account
AI_JSON_MODE=true
```

- The backend calls `POST {AI_BASE_URL}/chat/completions` with a system prompt (JSON schema, content rules, prompt-injection resistance), the user's prompt, structured option constraints and `temperature: 0.4`.
- If `AI_JSON_MODE=true`, it requests `response_format: {"type":"json_object"}`. If the provider returns HTTP 400 for that field, the next attempt runs without it.
- The response is parsed (tolerating code fences/extra prose), validated strictly with the shared Zod schema (max 100 questions, 2–50 unique options for choice types, valid scales, ≤ 20 sections), normalized, and stored. Invalid output is retried with the validation issues appended to the conversation, up to `AI_MAX_RETRIES` additional attempts.

### 6.3 Other OpenAI-compatible providers

Any provider exposing an OpenAI-compatible `POST /chat/completions` endpoint can be used:

| Provider | `AI_BASE_URL` | Notes |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | Default. |
| OpenRouter | `https://openrouter.ai/api/v1` | Set `AI_MODEL` to a model your OpenRouter account can call (e.g. a vendor-prefixed model ID). |
| Groq | `https://api.groq.com/openai/v1` | Set `AI_MODEL` to an available Groq chat model. |
| Ollama (local) | `http://localhost:11434/v1` | `AI_API_KEY` must be non-empty for `AI_PROVIDER=openai`; any placeholder such as `ollama` works. Set `AI_MODEL` to a pulled model. |
| LM Studio (local) | `http://localhost:1234/v1` | Same as Ollama. |

Compatibility notes:

- The backend sends standard Chat Completions fields: `model`, `messages`, `temperature`, `max_tokens`, and optionally `response_format`. Models/providers that reject `temperature`/`max_tokens` (some reasoning models require `max_completion_tokens`) or do not support chat completions are not supported without code changes.
- If your provider does not support JSON mode, set `AI_JSON_MODE=false` (and keep `AI_MAX_RETRIES ≥ 1` for a validation repair attempt).
- The default `AI_MAX_OUTPUT_TOKENS=4000` is enough for a typical 10–20 question form; increase it (up to 16000) for large detailed forms.

### 6.4 Provider errors

| Situation | API response code | HTTP | UI guidance |
| --- | --- | --- | --- |
| Provider unreachable (network) | `AI_PROVIDER_UNREACHABLE` (retried if attempts remain) | 504 if unable to reach / retries exhausted | "Could not reach the AI provider. Please try again." |
| Timeout | `AI_TIMEOUT` | 504 | "The AI provider took too long to respond. Please try again." |
| Bad API key (401/403) | `AI_PROVIDER_AUTH_FAILED` | 502 | "The configured AI provider rejected the API credentials. Check AI_API_KEY on the server." |
| Rate limited / 5xx (after retries) | `AI_PROVIDER_ERROR` | 502 | "The AI service is busy or unavailable right now…" |
| Output still fails schema after retries | `AI_INVALID_RESPONSE` | 502 | "The AI service returned an invalid form structure. Please rephrase your request and try again." |

Generation errors are also rate-limited (40 per 15 minutes per IP) and only successful generations are written to history.

---

## 7. Mock Google mode explained

In mock mode (`GOOGLE_INTEGRATION_MODE=mock`, or `auto` without Google credentials):

- `POST /api/forms/create-google` creates a mock ID `mockform-<uuid>` and a preview URL:

  ```
  ${BACKEND_URL}/api/mock-google/forms/mockform-<uuid>/viewform
  ```

  No request is made to Google.
- The saved form row stores that mock ID/URL. The preview URL is served by this backend as a self-contained HTML page styled like a Google Form. It supports short answer, paragraph, multiple choice, checkboxes, dropdown, linear scale and date fields, required indicators and native required validation. Submitting only shows a local "Your response has been recorded" confirmation — **responses are not stored or sent anywhere**.
- The viewer is served only while the backend runs in mock mode and the form ID exists in the database. It returns a styled 404 page in live mode, for unknown IDs, and for old mock links after a republish or deletion.
- Mock preview links are tied to the database: wiping the database or running in live mode makes them 404. Publish again from the dashboard/editor to get a new link.
- In mock mode the publish button/dialog copy is adapted ("Demo Google Form created", explains it's a local preview and doesn't record responses).

Demo sign-in (`demo@local.test`) works in any mode where `DEMO_AUTH_ENABLED=true`, but only works with mock publishing; live publishing requires a Google-connected account.

---

## 8. Running tests and builds

```bash
npm run typecheck
npm test
npm run build
```

- Backend tests (`npm run test:backend`): Vitest + Supertest; use `NODE_ENV=test`, in-memory PGlite (`memory://`), test-only secrets and disabled rate limits; external Google/AI calls are intercepted. They do not need or read `.env`.
- Frontend tests (`npm run test:frontend`): Vitest + jsdom + Testing Library. For consistent non-interactive output set `CI=1` (PowerShell: `$env:CI='1'; npm run test -w @gfa/frontend`).
- `npm run build` compiles shared, then backend to `backend/dist`, then runs `tsc -b` and Vite build for `frontend/dist`.
- After any change to `shared/src`, rebuild shared (`npm run build -w @gfa/shared`) before relying on the backend, which imports `shared/dist`.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Backend exits with "SESSION_SECRET must be set…" or "TOKEN_ENCRYPTION_KEY must be set…" | `.env` missing secrets or too short | Create root `.env` from `.env.example`; generate random values (≥ 32 / ≥ 24 chars). |
| Backend exits with "DATABASE_URL is required in production" | `NODE_ENV=production` without a database URL | Set `DATABASE_URL` to PostgreSQL/Supabase. |
| Backend exits with "GOOGLE_INTEGRATION_MODE=live requires…" | `live` mode without credentials | Set `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` or use `auto`/`mock`. |
| Backend exits with "AI_PROVIDER=openai requires AI_API_KEY" | Forced OpenAI mode without a key | Set `AI_API_KEY` or use `auto`/`mock`. |
| Login page shows "We couldn't load the app configuration" | Backend not running or wrong proxy target | Start the backend (or `npm run dev`), then click **Try again**. Check `VITE_PROXY_TARGET` if the API is not on port 4000. |
| `EADDRINUSE` / port already in use | Another process (or previous dev server) is using 4000/5173 | Stop it, or choose new ports and update `PORT`, `BACKEND_URL`, `VITE_PROXY_TARGET`, OAuth redirect URI. |
| PGlite fails to open / file locked | Two backend processes use the same `PGLITE_DATA_DIR` | Stop the extra process, or switch to PostgreSQL, or use separate directories. |
| Login redirects to `?error=google_not_configured` | Google credentials are empty | Set client ID/secret and restart backend. |
| Google returns `redirect_uri_mismatch` | `GOOGLE_REDIRECT_URI` differs from Google Cloud configuration | Add the exact URL (scheme/host/port/path) to Authorized redirect URIs. |
| Login redirects with `?error=oauth_state` | OAuth flow took longer than 10 minutes, cookies were blocked, or you mixed hosts (`localhost` vs `127.0.0.1`) | Retry; use the same host consistently; allow cookies for the site. |
| Publishing says "Connect your Google account…" / `GOOGLE_NOT_CONNECTED` | You are signed in as the demo user, or your stored tokens were removed | Sign in with **Continue with Google** (demo accounts cannot publish live). |
| Publishing returns reconnect-required (`invalid_grant`, expired refresh token) | Access revoked, password changed, testing-mode 7-day refresh expiry, or `TOKEN_ENCRYPTION_KEY` rotated | Sign in with Google again, then publish. |
| Publishing returns `GOOGLE_PERMISSION_DENIED` / API not enabled | Forms API disabled or `forms.body` scope not granted | Enable Google Forms API; reconnect Google and accept all scopes. |
| Publishing returns `GOOGLE_INSUFFICIENT_SCOPE` | Stored grant lacks `forms.body` | Sign in with Google again and allow access. |
| Old mock preview link shows "Form not found" (404) | The form was republished (new mock ID) or deleted; or the backend is in live mode | Use the current link in the dashboard. |
| API returns `CSRF_INVALID` repeatedly | Mismatched CSRF cookie/header, cross-origin frontend without proxy, stale cookies, or reverse proxy stripping headers | Refresh; clear cookies for the site; serve frontend and API from the same origin through the proxy; ensure `FRONTEND_URL` matches the browser origin. |
| `429 RATE_LIMITED` | Rate limit exceeded | Wait for the window to reset. For local debugging only, `RATE_LIMIT_DISABLED=true`. Behind a proxy ensure `TRUST_PROXY=true` so client IPs are accurate. |
| AI returns `AI_PROVIDER_AUTH_FAILED` | Wrong `AI_API_KEY` or `AI_BASE_URL` pointing to another provider | Check both values and restart backend. |
| AI returns `AI_INVALID_RESPONSE` | Model produced invalid structure repeatedly or truncated output | Rephrase/simplify the prompt, raise `AI_MAX_OUTPUT_TOKENS` or `AI_MAX_RETRIES`, or try a stronger chat model. |
| Copy-link button says it couldn't copy | Browser denied clipboard access (insecure context/embedded browser) | Copy the link manually from the preview/Google Form address bar. |
| Frontend tests flaky or noisy | Interactive watch / parallel resource pressure | Run `$env:CI='1'; npm run test -w @gfa/frontend` (PowerShell), or `CI=1 npm run test -w @gfa/frontend`. |

For production-specific configuration and deployment steps see **[DEPLOYMENT.md](DEPLOYMENT.md)**. For security controls see **[SECURITY.md](SECURITY.md)**.

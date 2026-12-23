# Production Deployment Guide

This document walks through deploying FormCraft AI safely: build, configuration, database, HTTPS/reverse proxy, Google OAuth, AI provider, health checks, backups and rollback.

> **Minimum production requirements**
> - Node.js ≥ 20.12 (Node 22 LTS recommended)
> - PostgreSQL 14+ (Supabase, Neon, RDS, Render/Railway Postgres, etc.) — embedded PGlite is not a production database
> - HTTPS termination at a reverse proxy or platform load balancer
> - Google Cloud OAuth client with Forms API + Drive API enabled
> - An OpenAI-compatible AI provider API key
> - Strong, randomly generated `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` stored in a secret manager

---

## 1. Topology options

The frontend always calls **relative `/api/...` URLs**, and authentication relies on first-party cookies + CSRF headers. The simplest and most reliable setup is therefore **one public origin**.

### Option A — Single service (recommended)

Build the backend and frontend, then run the backend with `SERVE_FRONTEND=true` (default in production when `frontend/dist/index.html` exists). Express serves the SPA, static assets and API from the same origin and port.

```
Internet ──HTTPS──▶ Reverse proxy / platform LB ──HTTP──▶ Node (PORT, default 4000)
                                                           ├─ /api/*     → Express API
                                                           ├─ /assets/* → frontend/dist (hashed static files)
                                                           └─ /*         → frontend/dist/index.html (SPA fallback)
```

Production URLs:

```dotenv
BACKEND_URL=https://forms.example.com
FRONTEND_URL=https://forms.example.com
GOOGLE_REDIRECT_URI=https://forms.example.com/api/auth/google/callback
SERVE_FRONTEND=true
```

### Option B — Static frontend CDN + API service

You can host `frontend/dist` on a static host/CDN (Vercel, Netlify, S3+CloudFront, Nginx) and run the backend separately, **provided the browser still sees `/api` on the same origin**. Configure the static host/CDN to proxy `/api/*` to the backend service, and keep OAuth on the same public origin:

- Browser origin: `https://forms.example.com` (static site + `/api/*` proxy to the API origin).
- `FRONTEND_URL=https://forms.example.com`
- `BACKEND_URL=https://api.internal.example.com` or `https://forms.example.com` (used for mock preview links and as a default only)
- `GOOGLE_REDIRECT_URI=https://forms.example.com/api/auth/google/callback` (the browser-visible `/api` origin, because OAuth state cookies are host-scoped)
- Backend `SERVE_FRONTEND=false`

If the API is exposed on a **different site** (e.g. `api.example.com` while the SPA is `app.example.com`), cookies/CSRF/OAuth state require extra cross-site configuration (`COOKIE_SAMESITE=none`, `COOKIE_SECURE=true`, CORS allowlist, OAuth callback on the API host with a proxy strategy). The OAuth state/next cookies are set with `SameSite=Lax`, which browsers do not send on cross-site top-level callback navigation unless the hosts are same-site. **Avoid a cross-site split unless you have verified the full login flow end-to-end.** Same-origin proxying is strongly recommended.

---

## 2. Build

Build dev dependencies are required (`typescript`, `vite`, etc.) even when the runtime uses `NODE_ENV=production`:

```bash
npm ci --include=dev
npm run build
```

Result:

- `shared/dist/` — compiled shared schemas/types
- `backend/dist/` — compiled API (`server.js`, migration runner `db/migrate.js`)
- `frontend/dist/` — production SPA bundle (hashed assets + `index.html`)

`npm run build` runs shared → backend → frontend builds in order. Do not commit `dist/` artifacts as a deployment mechanism; build in CI or on the platform.

---

## 3. Required production environment

Set these in your hosting provider's secret/environment configuration (never commit them). Example single-service production `.env`/environment:

```dotenv
NODE_ENV=production
PORT=4000

BACKEND_URL=https://forms.example.com
FRONTEND_URL=https://forms.example.com

# Secrets — generate unique values, store in a secret manager
SESSION_SECRET=<at least 32 random chars>
TOKEN_ENCRYPTION_KEY=<64 hex chars or base64-encoded 32 bytes>
SESSION_TTL_HOURS=168
COOKIE_SECURE=true
COOKIE_SAMESITE=lax

# No demo login in production
DEMO_AUTH_ENABLED=false

# PostgreSQL / Supabase
DATABASE_URL=postgres://user:password@host:5432/dbname?sslmode=require
PGSSL=true
AUTO_MIGRATE=false

# Google (explicit live mode fails fast if credentials are missing)
GOOGLE_INTEGRATION_MODE=live
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://forms.example.com/api/auth/google/callback

# AI (explicit provider fails fast if the key is missing)
AI_PROVIDER=openai
AI_API_KEY=...
AI_BASE_URL=https://api.openai.com/v1
AI_MODEL=gpt-4o-mini
AI_TIMEOUT_MS=45000
AI_MAX_RETRIES=1
AI_MAX_OUTPUT_TOKENS=4000
AI_JSON_MODE=true

# Serving / proxy
TRUST_PROXY=true
SERVE_FRONTEND=true
CORS_ORIGINS=
LOG_LEVEL=info
RATE_LIMIT_DISABLED=false
```

Checklist:

- [ ] `SESSION_SECRET` ≥ 32 chars, unique per environment.
- [ ] `TOKEN_ENCRYPTION_KEY` ≥ 24 chars (prefer 64 hex chars), backed up securely. Losing or rotating it invalidates stored Google tokens; users must sign in with Google again.
- [ ] `DATABASE_URL` set; `PGSSL=true` if your database requires TLS (most managed providers do).
- [ ] `DEMO_AUTH_ENABLED=false`.
- [ ] `GOOGLE_INTEGRATION_MODE=live` with credentials (or `auto` — but explicit `live` catches missing credentials at boot instead of silently running mock publishing).
- [ ] `AI_PROVIDER=openai` with `AI_API_KEY` (explicit mode avoids silently falling back to the mock generator in production).
- [ ] `COOKIE_SECURE=true`; app served over HTTPS only.
- [ ] `TRUST_PROXY=true` when behind a trusted proxy/LB; `false` if clients connect directly.
- [ ] `RATE_LIMIT_DISABLED=false`.
- [ ] `SERVE_FRONTEND=true` for single-service deployment.

Startup fails with a clear error if required production values are missing; it warns in logs if `DEMO_AUTH_ENABLED=true` or Google mode is `mock` in production.

---

## 4. Database provisioning and migrations

1. Provision managed PostgreSQL (Supabase, Neon, AWS RDS/Aurora, Render Postgres, Railway, etc.).
2. Require TLS and restrict network access to the app (VPC/security groups/IP allowlist; Supabase SSL enforcement).
3. Use a dedicated database and role where possible.
4. Run migrations as a **release step** before starting the new app version:

   ```bash
   DATABASE_URL="postgres://..." PGSSL=true npm run db:migrate
   ```

   Then run with `AUTO_MIGRATE=false`.

   - Migrations live in `backend/migrations/*.sql`, are applied in filename order, each in its own transaction, and recorded in `schema_migrations`.
   - The runner does not take a distributed advisory lock, so **do not run migrations concurrently from multiple instances**. Run a single release/migration job before rolling out instances.
   - `npm run db:migrate` resolves `.env` like the server; in production pass environment variables from the platform/secret store.
   - If you prefer `AUTO_MIGRATE=true`, keep it only for single-instance/simple setups and understand that a concurrent deploy could race the migration step.

5. Connection pooling: each backend instance uses a `pg` pool with max 10 connections. Ensure your database plan/connection limit accommodates the number of instances. If using a transaction pooler (e.g. Supabase port 6543), keep pool sizes modest and use a direct/session connection for migrations.

6. Backups: enable automated backups + point-in-time recovery if supported. The database stores users, encrypted OAuth tokens, saved forms/questions and generation history.

> **Google Forms are not in your database.** A restored database may point to Google Forms that still exist in users' Google accounts (or may not, if users deleted them). Deleting rows in the database never deletes Google Forms or Drive files.

---

## 5. Reverse proxy / TLS

Run Node behind Nginx/Caddy/HAProxy or a platform LB. Requirements:

- Terminate TLS (TLS 1.2+), redirect HTTP → HTTPS.
- Forward `Host`, `X-Forwarded-For`, `X-Forwarded-Proto` (and `X-Real-IP`).
- Do not buffer/alter `/api` responses; `Set-Cookie` must pass through unchanged.
- Request body limit: backend accepts JSON up to **256 KB**; set proxy limits accordingly (e.g. `client_max_body_size 1m`).
- Timeouts: allow up to ~2–3 minutes on long AI generation/publish requests. Default backend timeouts are 45 s per AI attempt (plus retries) and 25 s per Google Forms call (plus token refresh). Set `proxy_read_timeout`/platform request timeout to at least 180 s for `/api/ai/generate` and `/api/forms/create-google` if your AI model is slow; otherwise return the backend's own JSON errors rather than a proxy 504.
- Enable HTTP/2 where convenient; WebSockets are not used.
- Add HSTS at the proxy once HTTPS is verified.

### Nginx example (single service)

```nginx
upstream formcraft_api {
    server 127.0.0.1:4000;
    keepalive 16;
}

server {
    listen 80;
    server_name forms.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name forms.example.com;

    ssl_certificate     /etc/letsencrypt/live/forms.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/forms.example.com/privkey.pem;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    client_max_body_size 1m;

    location / {
        proxy_pass http://formcraft_api;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 180s;
        proxy_send_timeout 180s;
    }
}
```

### Caddy example

```caddy
forms.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:4000
}
```

Caddy manages TLS automatically and forwards forwarded headers by default.

---

## 6. Running the process

```bash
NODE_ENV=production node backend/dist/server.js
# or from the repository root:
NODE_ENV=production npm start
```

`npm start` runs `node dist/server.js` in the backend workspace. The server:

- Listens on `PORT` (all interfaces; place it behind the proxy/security group).
- Validates and logs non-secret configuration at startup (`googleIntegrationMode`, `aiProvider`, DB kind, etc.).
- Runs migrations if `AUTO_MIGRATE=true`.
- Serves the SPA if `SERVE_FRONTEND=true` and `frontend/dist/index.html` exists.
- Handles `SIGINT`/`SIGTERM` gracefully: stops accepting connections, closes the DB pool (10 s force-exit guard).
- Cleans expired sessions at startup and hourly.
- Logs structured JSON (pino) to stdout. No secrets/tokens/authorization headers are logged (fields are redacted); request IDs are generated/echoed via `x-request-id`.

### systemd unit sketch

```ini
[Unit]
Description=FormCraft AI
After=network.target

[Service]
Type=simple
User=formcraft
WorkingDirectory=/srv/formcraft
Environment=NODE_ENV=production
EnvironmentFile=/etc/formcraft/formcraft.env
ExecStart=/usr/bin/node /srv/formcraft/backend/dist/server.js
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
```

### Platform deployments (Render, Railway, Fly.io, Heroku-like)

- Runtime: Node 20.12+ (set Node 22 LTS if available).
- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check path: `/api/health` (expects HTTP 200; returns 503 if the DB is unreachable).
- Set all production environment variables/secrets from section 3.
- Release/pre-deploy command (if the platform supports it): `npm run db:migrate` with `DATABASE_URL` and `PGSSL=true`, keeping `AUTO_MIGRATE=false`.
- Ensure only **one** instance runs migrations per release.
- Some platforms inject their own `PORT`; `PORT` is read automatically. Keep `BACKEND_URL`, `FRONTEND_URL` and `GOOGLE_REDIRECT_URI` on the public HTTPS URLs, not the internal port.

> No Dockerfile, Compose file or IaC is included in this repository. The build/start commands above are sufficient to containerize if your platform requires it: build with dev dependencies, copy `shared/dist`, `backend/dist`, `backend/migrations`, `frontend/dist`, `backend/package.json`, `package-lock.json`/`node_modules` (production dependencies), and start `node backend/dist/server.js`.

---

## 7. Google OAuth & API production setup

1. In Google Cloud Console, add the production **Authorized JavaScript origin** (`https://forms.example.com`) and **Authorized redirect URI** (`https://forms.example.com/api/auth/google/callback`) to the OAuth Web client.
2. Set `GOOGLE_REDIRECT_URI` and `BACKEND_URL`/`FRONTEND_URL` to the public HTTPS URLs.
3. Complete OAuth consent screen requirements for the sensitive Forms scope (`forms.body`) if external users outside your test list will use the app. While the app is in Testing, refresh tokens expire after about 7 days — publish the app or use Internal/Workspace users.
4. Enable **Google Forms API** and **Google Drive API** in the production project.
5. Verify from the deployed URL:
   - Sign in with Google (not demo) completes and returns to the SPA.
   - Publishing creates a real Google Form and the success dialog links to `https://docs.google.com/forms/...`.
   - Re-publishing an existing saved form updates the dashboard row and creates a new Google Form (the previous one stays in Google Drive).
   - Revoking access in the Google account then publishing shows the reconnect prompt.
6. Consider Google API quotas: each publish performs a create + batchUpdate (+ optional cleanup/responder lookup) call. The backend rate limiter for form creation is 60 per 15 minutes per IP.

## 8. AI provider production setup

- Set `AI_PROVIDER=openai` (fail fast) and `AI_API_KEY` from the provider's secret store.
- Confirm `AI_BASE_URL` and `AI_MODEL` are valid for your account and region.
- AI generation is limited to 40 requests per 15 minutes per IP by the backend; also monitor your provider's quotas/billing.
- Keep `AI_MAX_RETRIES` low (1–2) so failed generations fail quickly; raise `AI_TIMEOUT_MS` only if your proxy timeout allows it.
- Do not use the mock provider in production unless you intentionally want the offline template engine.

---

## 9. Health checks, monitoring and operations

| Item | Detail |
| --- | --- |
| Liveness/readiness | `GET /api/health` — `200 {"status":"ok","database":"up",...}`; `503 {"status":"degraded","database":"down"}`. Do not expose other config publicly. |
| Logs | JSON to stdout. Redact rules cover authorization headers, cookies, CSRF headers, set-cookie, token fields, API keys and client secrets. Correlate with `x-request-id`. |
| Metrics | None built in; derive from platform/request logs (status codes, latency, 429/5xx rates). |
| Errors | API errors are structured `{ error: { code, message, requestId, details? } }`; 5xx errors do not expose stack traces or internal details. `details` is included only outside production. |
| Rate limits | In-memory per backend process (see [SETUP.md](SETUP.md#3-environment-variable-reference)). With multiple instances, each has its own counters; add edge rate limiting (Cloudflare/WAF/API gateway) if needed. |
| Background jobs | Only the hourly expired-session cleanup timer (in-process). No queue required. |
| Scaling | Multiple stateless Node instances + shared PostgreSQL work behind a load balancer. Sticky sessions are not required (opaque cookie token is validated against the DB). Rate limits are per instance. Do not run multiple instances with PGlite. |
| Zero-downtime deploys | Apply additive migrations first (single release job), deploy new instances, wait for `/api/health`, then shift traffic and stop old instances. Keep the previous build artifact for rollback. |

---

## 10. Backups, secrets and rotation

- **Database:** automated daily backups + PITR if available; test a restore before relying on it.
- **Secrets:** store `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_SECRET`, `AI_API_KEY`, and `DATABASE_URL` in a secret manager; restrict access; never put them in `NEXT_PUBLIC`/`VITE_*` variables or the frontend build.
- **Rotate `GOOGLE_CLIENT_SECRET` / `AI_API_KEY`:** update the secret, restart instances; no user data is lost.
- **Rotate `SESSION_SECRET`:** all existing sessions become invalid immediately (users sign in again). Drafts saved in browser `localStorage` remain and are restored after re-login for the same user ID.
- **Rotate `TOKEN_ENCRYPTION_KEY`:** previously stored Google access/refresh tokens can no longer be decrypted; users must sign in with Google again to resave tokens. There is no multi-key decrypt fallback. Plan rotation with user re-authentication (or implement a re-encryption migration before changing the key).
- **Compromise response:** rotate all secrets, revoke the Google OAuth client secret and AI key, terminate sessions by rotating `SESSION_SECRET` or truncating `sessions`, review Google Cloud audit logs and AI provider usage.

---

## 11. Production go-live checklist

1. [ ] `npm run typecheck`, `npm test`, `npm run build` pass in CI.
2. [ ] Managed PostgreSQL provisioned with TLS, backups enabled; migrations applied via release step.
3. [ ] Production `.env`/secrets configured; `NODE_ENV=production`; no demo auth; explicit live Google + OpenAI modes; `COOKIE_SECURE=true`; `TRUST_PROXY=true`; `RATE_LIMIT_DISABLED=false`.
4. [ ] `frontend/dist` built; `SERVE_FRONTEND=true` (or `/api` proxy on the frontend origin).
5. [ ] HTTPS reverse proxy/LB configured; HTTP→HTTPS redirect; HSTS; timeouts ≥ 180 s for AI/publish routes.
6. [ ] Google Cloud OAuth client has production origin + redirect URI; Forms API & Drive API enabled; consent screen configured/published as needed.
7. [ ] AI provider key works from the server; model/base URL validated.
8. [ ] `/api/health` returns 200 via the public HTTPS URL.
9. [ ] Smoke test on the deployed domain: Google sign-in → generate → edit → save → publish → open Google Form → dashboard search/sort/delete → history → sign out → sign in again.
10. [ ] Session-expiry behavior verified: draft preserved in browser, restored after re-login; explicit sign-out clears the draft.
11. [ ] Logs show no secrets; error responses don't leak internals; rate limits active.
12. [ ] Backups verified; secret manager access restricted; rollback artifact retained.

---

For security architecture details see **[SECURITY.md](SECURITY.md)**. For local/Google/AI setup steps see **[SETUP.md](SETUP.md)**.

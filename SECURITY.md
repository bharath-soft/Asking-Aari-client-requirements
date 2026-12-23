# Security Guide

This document describes the security controls implemented in FormCraft AI, what they protect against, and the operational practices required to run the app safely in production.

> **Scope note:** This is an engineering overview, not a penetration test report or compliance certification. Live Google OAuth/Forms calls were verified with intercepted HTTP tests and manual mock-mode QA; they were not executed against real Google in the build environment (no Google credentials were available). Perform your own review and live testing before exposing the app to untrusted users.

---

## 1. Threat model (summary)

### Assets

- User **sessions** (HttpOnly cookie token; hashed in `sessions`).
- **Google OAuth access and refresh tokens** (`oauth_accounts`, encrypted at rest).
- Server-side secrets: `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_SECRET`, `AI_API_KEY`, `DATABASE_URL`.
- User content: prompts, generated forms, saved forms and questions, Google Form links.
- Third-party accounts: users' Google Forms/Drive (scope-limited), and the app owner's AI provider account.

### Adversaries & abuse cases considered

- Unauthenticated internet users trying to read/modify other users' forms or history.
- Malicious websites attempting CSRF, login CSRF, or cross-origin data theft via the user's browser.
- Open-redirect/phishing via post-login redirect parameters.
- XSS through AI-generated content, user-entered form text, or mock preview rendering.
- Prompt injection attempting to make the AI emit non-form output, hidden content, or instructions.
- Database read-only leak (stolen DB dump/backup) revealing tokens or session cookies.
- Replay/tampering of OAuth callbacks, CSRF tokens, cookies, or API inputs.
- Brute-force / resource-exhaustion against auth, AI generation and form creation.
- Accidental misconfiguration (demo auth on in production, missing secrets, permissive CORS, insecure cookies).

### Out of scope

- A fully compromised server, browser, database administrator, Google Cloud project, or AI provider.
- Google's or your AI provider's own security posture.
- Denial of service from volumetric network attacks (use an edge/CDN/WAF in production).

---

## 2. Authentication

### Google OAuth 2.0 (live)

- OAuth 2.0 Authorization Code flow via `google-auth-library`.
- Start endpoint `GET /api/auth/google`:
  - Generates a 256-bit random `state`, stored in an HttpOnly cookie `gfa_oauth_state` scoped to `/api/auth/google`, valid for 10 minutes.
  - Stores a sanitized post-login path in a separate HttpOnly cookie `gfa_oauth_next` (same scope/lifetime).
  - Requests `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`, and only the required scopes:
    - `openid`, `email`, `profile`
    - `https://www.googleapis.com/auth/forms.body` (create/populate forms)
    - `https://www.googleapis.com/auth/drive.file` (delete app-created files for cleanup)
- Callback `GET /api/auth/google/callback`:
  - Rejects Google errors (`access_denied` → `google_denied`).
  - Requires `code` and `state` and compares `state` to the cookie with a constant-time comparison (`crypto.timingSafeEqual` on equal-length buffers); failure redirects to the login page with `error=oauth_state`.
  - Verifies the `id_token` (including signature and audience = `GOOGLE_CLIENT_ID`) and rejects unverified email addresses.
  - Creates a fresh session after successful token exchange; OAuth cookies are cleared on every callback path.
- The client secret and tokens never reach the browser.
- **Token handling:**
  - Access and refresh tokens are encrypted at rest with **AES-256-GCM** (`v1.<iv>.<authTag>.<ciphertext>`, random 96-bit IV per encryption) using a key derived from `TOKEN_ENCRYPTION_KEY` (64 hex chars or base64-decoded 32 bytes are used directly; other strings are SHA-256 derived).
  - Access tokens are refreshed automatically when they expire (or within 60 seconds of expiry) using the stored refresh token; refreshed tokens are re-encrypted.
  - On `invalid_grant` or undecryptable stored tokens, the OAuth account row is deleted and the API returns `401 GOOGLE_RECONNECT_REQUIRED`. The UI tells the user to reconnect by signing in with Google again.
  - Publishing checks that the stored grant includes the `forms.body` scope (`GOOGLE_INSUFFICIENT_SCOPE` otherwise).
  - If Google Forms population (`batchUpdate`) fails after a form is created, the backend best-effort deletes the partial form using the Drive API (`drive.file`) and the same access token.

### Demo authentication

- `POST /api/auth/demo-login` is available only when `DEMO_AUTH_ENABLED=true` (defaults: `true` in development/test, **`false` in production**).
- It signs into a single shared local account (`demo@local.test`) with no password/Google link. Anyone who can reach a server with demo auth enabled can access that shared account and its forms/history.
- Never enable demo auth on a public production deployment. The server logs a warning if it is enabled in production.
- Demo users have no Google OAuth tokens and cannot publish to live Google Forms.

### Sessions

- Opaque **256-bit random session token** (`crypto.randomBytes(32)` base64url) stored in the HttpOnly cookie `gfa_session`:
  - `HttpOnly`, `SameSite` configurable (`Lax` default; `Strict` or `None` optional), `Secure` when `COOKIE_SECURE=true` (default in production), `Path=/`, `Max-Age` = `SESSION_TTL_HOURS` (default 7 days, range 1–720 hours).
- The database stores only `HMAC-SHA256(token, SESSION_SECRET)` — not the raw token and not a plain unsalted hash. A leaked `sessions` table alone cannot be turned into valid cookies without `SESSION_SECRET`.
- Session validity requires a matching hash **and** `expires_at > now()` (enforced in SQL). Expired sessions are removed on login, hourly, and at startup.
- **Logout** deletes only the current session row and clears the cookie; other devices remain signed in (no "sign out everywhere" feature).
- Rotating `SESSION_SECRET` invalidates every existing session.
- Sessions are not JWTs; revocation is immediate through database deletion.
- There is no session fixation: a new random token is generated by the server on each sign-in.
- Cookie signing is not relied upon; integrity comes from HMAC lookup against server-side records.

---

## 3. CSRF and cross-origin protection

- **Double-submit cookie + custom header:**
  - A random 256-bit `csrf_token` cookie (readable by JS so the SPA can send it; `SameSite` matches session config; `Secure` in production) is issued by `/api/auth/csrf` and on any `/api` request that lacks it.
  - Every state-changing request (`POST`, `PATCH`, `PUT`, `DELETE`) must include a matching `X-CSRF-Token` header. Missing, malformed (< 32 chars) or mismatched tokens are rejected with `403 CSRF_INVALID`; comparison is constant-time.
  - Safe methods (`GET`, `HEAD`, `OPTIONS`) skip the header check but all state changes (including logout, demo login, generation, form CRUD, publish) are protected.
- **Origin allowlist:** On state-changing requests with an `Origin` header, the origin must be in the allowlist (`FRONTEND_URL`, `BACKEND_URL`, and `CORS_ORIGINS`); otherwise the request is rejected with `403 ORIGIN_NOT_ALLOWED`.
- **CORS:** `cors` reflects only configured origins (`FRONTEND_URL` + `CORS_ORIGINS`) with `credentials: true`; unlisted origins receive no CORS approval.
- **OAuth CSRF:** The OAuth `state` parameter + HttpOnly cookie prevents login CSRF / callback forgery. `oauth_state` is not tied to an existing session; it protects the callback itself.
- **Client behavior:** The SPA requests a fresh CSRF token on demand, sends it on mutations, and on `403 CSRF_INVALID` refreshes the token and retries the request once (avoiding loops by not retrying non-CSRF 403s).
- **Deployment requirement:** Serve frontend and API on the same site/origin (or a same-origin `/api` proxy). Keep `COOKIE_SECURE=true` and HTTPS in production so the double-submit cookie cannot be injected or read over plaintext. CSRF protection is defense-in-depth with `SameSite=Lax`.

---

## 4. Open redirect protection

`next` parameters (login redirect after OAuth/demo sign-in) pass through `sanitizeNextPath`:

- Must be a string starting with a single `/` (rejects `//evil.example`, absolute URLs, `javascript:`).
- Rejects backslashes, control characters and anything over 500 characters.
- Invalid values fall back to `/`.
- OAuth `next` is carried in an HttpOnly cookie, not trusted from the callback query string.

---

## 5. Authorization and tenant isolation

- Every saved-form and history query is scoped by `user_id = <authenticated user>` at the SQL level (list, get, update, delete, publish, generation lookup).
- `POST /api/forms/create-google` validates, before creating any Google Form:
  1. `generationId` (if present) belongs to the user, otherwise `400 INVALID_GENERATION`.
  2. `formId` (if present) belongs to the user, otherwise `404 NOT_FOUND`.
- Missing or foreign-owned resources return generic `404 NOT_FOUND` (no existence leak).
- Publish-in-place replaces questions and updates the form row in a single database transaction; there is no window where the record points to a half-updated form.
- The **mock Google preview** route (`GET /api/mock-google/forms/:googleFormId/viewform`) is intentionally unauthenticated like a public form link, but:
  - Only exists in mock Google mode (returns 404 HTML in live mode).
  - Requires an exact `mockform-<uuid>` ID that exists in the database (128-bit random UUID; not enumerable).
  - Contains only form title/description/questions — no user identity, email, tokens, or drafts.
  - Does not accept/store responses.
  - Is removed (404) when the saved form is deleted or republished (the Google form ID changes).
- Real Google Forms are shared via Google's own responder link and access model.

---

## 6. Input validation and injection resistance

- **Shared strict Zod schemas** validate all request bodies and definitions:
  - Form title 1–200 chars, description ≤ 2000 chars, 1–100 questions, ≤ 20 distinct sections, question text 1–500 chars, section name ≤ 100 chars, options ≤ 50 per choice question (2–50 required for choice types, unique case-insensitively, each ≤ 200 chars), linear scale `min` 0/1 and `max` 2–10 greater than `min`, labels ≤ 80 chars.
  - Non-choice types must have empty `options`; choice types must not have `scale`; scale only on linear scale.
  - `.strict()` objects reject unknown properties rather than silently accepting them (for form definitions, requests, generation options, update payloads, query objects).
  - Generation options are bounded (language 2–30, question count 1–50, sections 1–10, required % 0–100, ≤ 10 categories, allowed question types subset).
  - Prompt 10–4000 characters; search ≤ 100 characters; UUID path parameters are parsed/validated; `sort` is an enum; history limit is clamped.
- **SQL:** All queries use parameterized placeholders (`$1`, `$2`, …). The only dynamic SQL is the `ORDER BY` clause selected from a fixed server-side map keyed by the validated `sort` enum. Search escapes `%`, `_`, and `\` before an `ILIKE ... ESCAPE '\'` comparison.
- **Body size:** JSON bodies are limited to **256 KB**; larger bodies return `413 PAYLOAD_TOO_LARGE`; malformed JSON returns `400 INVALID_JSON` without internals.
- **Error handling:** Unknown `/api/*` routes return a structured 404. Zod errors map to `400 VALIDATION_ERROR` with field paths/messages. Database unique violations map to `409 CONFLICT`. Unexpected errors return a generic `500 INTERNAL_ERROR` with a request ID. Stack traces/internal details are never sent; `details` on application errors is included only outside production.
- **AI output validation:** Model output is extracted and parsed as JSON, validated with the same strict schema, normalized, and re-validated on retries. Invalid output is rejected (`502 AI_INVALID_RESPONSE`), so a model cannot inject extra fields, oversized content, wrong option counts, invalid scales or scripts into stored forms.
- **Prompt injection:** The system prompt instructs the model to return only form JSON, to ignore embedded instructions to change roles, reveal instructions or output code/HTML/scripts, and to keep content to the form itself. This reduces but does not eliminate prompt-injection risk from an LLM; the strict output schema and safe rendering are the main containment controls.
- **No code execution / templating:** User content is never evaluated as code, never inserted into SQL or shell commands, and never passed to `eval`/`new Function`.

---

## 7. Output safety: XSS & content security

- **SPA:** Rendered with React (automatic HTML escaping); the codebase does not use `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or similar sinks. AI-generated and user-authored text is always rendered as text/input values.
- **Mock Google viewer:** Server-rendered HTML escapes every dynamic value (`&`, `<`, `>`, `"`, `'`) — title, description, section names, question text, options and scale labels — before templating. The only scripts are static, first-party validation/submit scripts (`preventDefault`, required checkbox-group check, success panel toggling), with no data interpolation into JS.
- **Headers (Helmet on all responses):**
  - Content-Security-Policy: `default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; form-action 'self'`.
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options`/frame-ancestors, `Referrer-Policy`, HSTS (effective over HTTPS), cross-origin policies, etc. (Helmet defaults; `crossOriginEmbedderPolicy` is disabled).
  - `x-powered-by` is disabled.
- **Mock viewer headers:** Its own stricter CSP (`default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'`), `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`.
- **API JSON:** Responses are JSON only; mock viewer HTML is only on the mock route.
- The SPA CSP allows `style-src 'unsafe-inline'` because React sets inline style attributes (e.g. progress widths); it does not allow inline or external scripts, frames, objects or arbitrary connections.

---

## 8. Rate limiting and resource protection

Per-IP, in-memory (`express-rate-limit`), 15-minute windows by default:

| Scope | Limit |
| --- | --- |
| `/api/*` general | 600 requests |
| Auth (`/api/auth/*` Google OAuth, demo login) | 120 requests |
| AI generation | 40 requests |
| Google Form creation | 60 requests |

- Exceeded limits return `429 RATE_LIMITED` with JSON and `RateLimit-*` headers.
- `TRUST_PROXY=true` (default in production) makes Express honor `X-Forwarded-For` from exactly one trusted proxy hop so per-client limits work behind a reverse proxy/load balancer. **Do not enable it when clients connect directly**, otherwise clients can spoof their IP and evade limits.
- Additional limits: JSON body 256 KB; prompt 4000 chars; max 100 questions/form; max 50 options; AI `max_tokens` bounded 500–16000; outbound requests to AI/Google use timeouts (`AI_TIMEOUT_MS`, 25 s Google Forms calls, 15 s token/Drive calls); `AI_MAX_RETRIES` capped at 3.
- Limitation: counters are per backend process and reset on restart. For multi-instance deployments use edge/WAF rate limiting or replace the store with a shared one (e.g. Redis).

---

## 9. Logging and error hygiene

- Structured JSON logs via pino (`pino-http`), no request/response bodies logged.
- Redaction paths cover `authorization`, `cookie`, `x-csrf-token`, `set-cookie`, password fields, token fields and secrets (`access_token`, `refresh_token`, `id_token`, `client_secret`, `apiKey`, `api_key`).
- Request URLs are logged with values of sensitive query parameters (`code`, `state`, `token`, `access_token`, `refresh_token`, `id_token`, `api_key`) replaced with `[REDACTED]` (relevant for the OAuth callback).
- Request IDs are generated (or a bounded incoming `x-request-id` accepted), returned as `x-request-id`, included in error bodies (`requestId`) and logs for correlation.
- Health checks `/api/health` are excluded from access logging. They expose only mode/configuration booleans (no secrets, no user data).
- 5xx application errors are logged with details server-side while clients receive generic messages.

---

## 10. Secrets and cryptography

| Secret | Use | Storage / handling |
| --- | --- | --- |
| `SESSION_SECRET` (≥ 32 chars) | HMAC-SHA256 key for hashing session tokens; required by config validation | Server env/secret manager only. Rotating invalidates all sessions. |
| `TOKEN_ENCRYPTION_KEY` (≥ 24 chars; 32-byte hex/base64 or SHA-256 derived) | AES-256-GCM key for Google access/refresh tokens | Server env/secret manager only. Rotating invalidates stored Google tokens; users reconnect. |
| `GOOGLE_CLIENT_SECRET` | OAuth code exchange and token refresh | Server env only; never sent to browser. |
| `AI_API_KEY` | Bearer token to the AI provider | Server env only; never sent to browser. |
| `DATABASE_URL` | Database credentials | Server env only; TLS (`PGSSL=true` / `sslmode=require`) for managed databases. |
| Google access/refresh tokens | Outbound Google API calls | Encrypted at rest (AES-256-GCM, random IV, auth tag); never returned by any API response. Only the OAuth callback stores them. |
| Session/CSRF tokens | Browser auth/CSRF | Session: HttpOnly cookie; only keyed hash in DB. CSRF: readable cookie + header, no PII. |
| OAuth state/next | OAuth CSRF/open-redirect protection | HttpOnly cookies scoped to `/api/auth/google`, 10-minute lifetime, cleared on callback. |

Notes:

- `PGSSL=true` enables TLS with `rejectUnauthorized: false` (works with most managed providers). If you require strict certificate verification, use a provider/connection option that supports a trusted CA and adjust the pool configuration accordingly.
- Generated example `.env` files and local secrets are gitignored; `.env.example` contains placeholders only. Anyone reusing a shared template must generate fresh secrets.
- No secrets are embedded in the frontend bundle; frontend env is limited to `VITE_PROXY_TARGET` read by the Vite dev config.

---

## 11. Privacy and data handling

- **Collected from Google (live sign-in):** Google account ID (`sub`), verified email, name, profile image URL; OAuth access/refresh tokens (encrypted).
- **Stored locally:** users, encrypted OAuth tokens, sessions, saved forms/questions, AI prompts, generated form JSON history. Form responses are **never** received or stored by this app — live responses remain in Google Forms; mock responses are not persisted.
- **Browser storage:**
  - `gfa_editor_draft_v1:<userId>` in `localStorage` — the working draft, readable by scripts on the app origin (keep the origin free of third-party scripts/XSS).
  - `gfa_generator_prompt_v1` in `sessionStorage` — prompt reuse between History/Generator.
  - Cookies: `gfa_session` (HttpOnly), `csrf_token` (JS-readable), `gfa_oauth_state` / `gfa_oauth_next` (HttpOnly, short-lived).
  - No analytics, advertising trackers or third-party frontend scripts are included.
- **Third parties:**
  - Google receives OAuth data and, on publish, the form title/description/questions in the user's account.
  - The configured AI provider receives the prompt and structured generation options (the system prompt is sent too). Do not type secrets into prompts. If the provider is a third party, review its data retention policy; use a local Ollama/LM Studio endpoint if prompts must stay on your network.
  - In mock mode, no data leaves the server to Google/AI providers.
- **Retention/deletion:** Forms and generation history remain until deleted or the database is cleared. Deleting a saved form cascades to its questions; there is no automatic history retention limit and no self-service account deletion endpoint yet. Deleting saved records does not delete Google Forms in the user's Drive.
- **Public deployment:** Publish a privacy policy and terms of service covering Google user data usage (required by Google OAuth verification for sensitive scopes), AI provider processing, retention and deletion requests.

---

## 12. Production hardening checklist

- [ ] HTTPS everywhere; `COOKIE_SECURE=true`; HTTP→HTTPS redirect; HSTS at proxy; never serve the app over plain HTTP outside localhost.
- [ ] `DEMO_AUTH_ENABLED=false`.
- [ ] `GOOGLE_INTEGRATION_MODE=live` with production OAuth credentials and redirect URI; OAuth app published/verified as needed.
- [ ] `AI_PROVIDER=openai` with server-side key; usage limits configured at the provider.
- [ ] Strong unique `SESSION_SECRET` and `TOKEN_ENCRYPTION_KEY` in a secret manager; backups of keys; documented rotation/reconnect plan.
- [ ] PostgreSQL with TLS, backups, restricted network access; `AUTO_MIGRATE=false` with a single migration release step.
- [ ] `TRUST_PROXY=true` only behind a trusted proxy; Node port not publicly exposed except through the proxy/LB.
- [ ] `RATE_LIMIT_DISABLED=false`; add edge/WAF rate limiting for multi-instance or hostile environments.
- [ ] `CORS_ORIGINS` kept empty/minimal (same-origin deployment); `FRONTEND_URL` and `BACKEND_URL` set to exact public HTTPS origins.
- [ ] Logs shipped to a restricted, access-controlled store; alert on 5xx/401/403/429 spikes; never log bodies or secrets.
- [ ] Monitor provider quotas/billing; configure Google Cloud OAuth consent screen and API restrictions.
- [ ] Run `npm audit --omit=dev` and dependency updates in CI (this workspace has not been audited against a vulnerability database as part of the build).
- [ ] Perform an independent security review/pen test before public launch, especially if you enable cross-site deployments or custom integrations.

---

## 13. Known residual risks / limitations

1. **Live Google integration not tested against Google here:** The code is covered with mocked network tests; validate OAuth consent, scopes, API quota and form creation in your own Google Cloud project before going live.
2. **In-memory rate limits:** Per-process; distributed attacks or multi-instance deployments need an edge limiter or shared store.
3. **CSRF relies on correct cookie/origin configuration:** Cross-site deployments without a same-origin `/api` proxy can break cookies/CSRF; do not weaken `COOKIE_SAMESITE`/CORS to compensate — fix the topology instead.
4. **No account-deletion / data-export self-service**, no audit log UI, no multi-factor auth beyond the user's Google account security, and no "sign out all devices" button.
5. **Demo auth is a shared account:** Leaving it enabled in production exposes that account's saved forms and generation history to anyone; treat it strictly as a local/demo feature.
6. **Prompt injection from LLMs:** Mitigated by system prompt guidance, strict schema validation and safe rendering, but an LLM can still produce valid-but-undesired form content. Users should review generated forms before publishing.
7. **OAuth app verification/testing-mode token expiry:** External apps in Testing are limited to test users and refresh tokens expire (~7 days); publish/verify the app for real users.
8. **Token/key rotation is not seamless:** Rotating `TOKEN_ENCRYPTION_KEY` requires users to reconnect Google (handled with a reconnect-required error, not a crash, but no multi-key decryption). Rotating `SESSION_SECRET` signs everyone out.
9. **Browser `localStorage` drafts:** Stored unencrypted on the device per user; a shared device/browser profile can see the last user's unsaved draft if they remain signed in (explicit logout clears it; session expiry intentionally retains it).
10. **Google Forms data lifecycle:** Deleting records in this app does not delete Google Forms in Google Drive; users manage those in Google. Drive cleanup on failed batchUpdate is best-effort only.
11. **Mock preview is unauthenticated by design:** Anyone with a mock form's URL can view its content; it is only available in mock mode and contains no private user data beyond the form itself.

---

## 14. Reporting a vulnerability

If you deploy this project, add a security contact (e.g., `security@your-domain`) and a private disclosure process here. Do not open public issues for suspected vulnerabilities. Include reproduction steps, affected endpoints/versions, and impact; rotate exposed secrets immediately if a leak is suspected.

# Development Plan & Delivery Record

This document records the phased plan used to build FormCraft AI, what was actually implemented in each phase, the key engineering decisions, verification results and remaining limitations/next steps.

**Stack delivered:** React 18 + Vite + Tailwind CSS + React Router (frontend) · Node.js + Express + TypeScript (backend) · PostgreSQL/Supabase or embedded PGlite (database) · Google OAuth 2.0 + Google Forms API v1 + Google Drive API v3 · OpenAI-compatible Chat Completions API · shared Zod schemas/types package.

**Workspace layout:** npm workspaces `@gfa/shared`, `@gfa/backend`, `@gfa/frontend` in `D:\aari work`.

---

## Phase 1 — Architecture & planning

**Goals:** define product scope, architecture, data flow, contracts, security model and integration fallbacks for a workspace without external credentials.

**Delivered:**

- Product scope: prompt → AI form definition → visual editor with live preview → save drafts → publish to Google Forms (or local preview) → dashboard + generation history.
- Monorepo architecture: `shared` holds strict Zod schemas, TypeScript types, API contracts and the template catalog so backend and frontend validate identically.
- Runtime topology: Express API on `:4000`, Vite SPA on `:5173` with `/api` proxy; production single-service serving `frontend/dist` from Express (or split static host with same-origin `/api` proxy).
- Mode strategy (`auto`):
  - Database: `DATABASE_URL` → PostgreSQL; otherwise embedded PGlite (`PGLITE_DATA_DIR`).
  - AI: `AI_API_KEY` (or `AI_PROVIDER=openai`) → OpenAI-compatible provider; otherwise built-in local template/rules engine (`mock`).
  - Google: client ID + secret (or `GOOGLE_INTEGRATION_MODE=live`) → real OAuth + Forms/Drive; otherwise local mock Google Forms with a server-rendered preview page.
  - Auth: Google OAuth when configured; local demo sign-in (`demo@local.test`) when `DEMO_AUTH_ENABLED`.
- Canonical data contracts:
  - `FormDefinition { title, description, questions[] }`
  - `Question { text, type, required, options[], section?, scale? }`
  - Question types: `SHORT_ANSWER`, `PARAGRAPH`, `MULTIPLE_CHOICE`, `CHECKBOX`, `DROPDOWN`, `LINEAR_SCALE`, `DATE`.
  - Limits: 100 questions, 50 options per choice question (minimum 2), 20 sections, title ≤ 200, description ≤ 2000, question ≤ 500, option ≤ 200, section ≤ 100, scale `min` 0/1 and `max` 2–10.
- Security architecture planned up front: opaque server sessions, Google OAuth state cookies, encrypted OAuth tokens at rest, CSRF protection, rate limits, strict validation, safe rendering, secret hygiene.
- Delivery docs planned: README, SETUP, SECURITY, DEPLOYMENT, this plan.

**Key decisions recorded:**

| Decision | Rationale |
| --- | --- |
| Embedded PGlite default for dev/tests | Zero-setup local demo/tests with real PostgreSQL SQL compatibility; same migrations as production Postgres. |
| OpenAI-compatible provider rather than a vendor-locked SDK | Works with OpenAI, OpenRouter, Groq, local Ollama/LM Studio and others via `AI_BASE_URL`. |
| Local deterministic template engine fallback | Demo remains fully usable offline; tests cover generation rules deterministically. |
| Local mock Google viewer | Lets every publish flow be exercised without Google credentials while preserving the "open a shareable form link" experience. |
| Shared Zod schemas package | Single source of truth; prevents drift between client validation and server enforcement. |
| Republish = new Google Form, saved record updated in place | avoids duplicate dashboard rows while keeping publish implementation simple and auditable; Google Forms API does not guarantee in-place structure replacement via this flow (see limitations). |
| Sections map to Google Forms page breaks | Closest structure supported by the Forms API; conditional branching is not supported by the API. |
| No conditional logic | Google Forms API has no branching support; not fabricated in UI. |

---

## Phase 2 — Project scaffold

**Delivered:**

- Root npm workspace `ai-google-form-automation` (`private: true`, `engines.node >= 20.12`) with scripts: `dev`, `dev:backend`, `dev:frontend`, `build`, `start`, `db:migrate`, `test`, `test:backend`, `test:frontend`, `typecheck`.
- TypeScript project setup shared/backend/frontend, strict compiler options, ESM backend (`type: module`).
- Vite config: port 5173 (strict), `/api` proxy to `VITE_PROXY_TARGET ?? http://localhost:4000`, build to `frontend/dist`, Vitest jsdom setup.
- Tailwind CSS 3.4 + PostCSS + custom component classes (`btn-primary`, `btn-secondary`, `btn-icon`, `card`, `chip`, inputs, etc.) and responsive layout primitives.
- Environment configuration module (`backend/src/config/env.ts`) with `.env` discovery, typed parsing, range checks and fail-fast validation. `.env.example` documents every variable; `.env` and `data/` are gitignored.
- Shared package builds to `shared/dist` (with `predev`/`prebuild`/`pretest` hooks so consumers always see fresh output).

**Key files:** `package.json`, `backend/package.json`, `frontend/package.json`, `shared/package.json`, `frontend/vite.config.ts`, `backend/src/config/env.ts`, `.env.example`, `.gitignore`.

---

## Phase 3 — Database layer

**Delivered:**

- SQL schema `backend/migrations/001_initial.sql` with tables `users`, `sessions`, `oauth_accounts`, `forms`, `form_questions`, `form_generation_history`; indexes on sessions, forms (user + created/updated), questions (form + order) and history (user + created); unique constraints on `users.google_id`, `users.email`, `forms.google_form_id`; cascading foreign keys; status/type check constraints; JSONB for options/scale/generated data.
- Database abstraction (`backend/src/db/client.ts`) with a unified `Db` interface implemented for both `pg.Pool` (PostgreSQL/Supabase, transactions checked out from the pool) and `@electric-sql/pglite` (embedded, file-backed or `memory://`), including `withTransaction`, `applyMigration`, `ping`, `close`.
- Migration runner (`backend/src/db/migrate.ts`): creates `schema_migrations`, applies pending `*.sql` files in sorted order, each in a transaction, records names, supports standalone `npm run db:migrate` and automatic startup migrations (`AUTO_MIGRATE`).
- Bootstrap (`databaseReady` promise) so app creation and tests initialize schema once.
- Repositories:
  - `user.repo.ts` — lookup by Google ID/email/id, create/update, OAuth upsert precedence (Google ID → email → create), demo user provisioning, public user mapping (never exposes row internals).
  - `session.repo.ts` — create, lookup joined to users with `expires_at > now()`, delete by hash, cleanup expired.
  - `oauth.repo.ts` — upsert/find/delete encrypted token row; preserves existing refresh token/scope when omitted.
  - `form.repo.ts` — transactional create/update/publish-in-place, ordered questions, list with counts, escaped ILIKE search, enum-driven sorting, ownership-scoped get/delete, lookup by Google Form ID for mock viewer.
  - `history.repo.ts` — create generation, list under clamped limit, ownership-scoped get.
- Mappers (`mappers.ts`) normalize PostgreSQL/PGlite row shapes (dates, JSONB) to API types.

**Testing:** backend integration tests use in-memory PGlite (`memory://`), reset tables per app creation, and exercise real repositories and migrations.

---

## Phase 4 — Authentication & Google connection

**Delivered:**

- Session management (`auth.service.ts`, `middleware/auth.ts`): 256-bit random opaque tokens in HttpOnly `gfa_session` cookie, keyed HMAC-SHA256 hash (`SESSION_SECRET`) stored in `sessions`, SQL expiry checks, logout deletion, cookie clearing, hourly/startup expired-session cleanup.
- CSRF middleware (`middleware/csrf.ts`): readable double-submit `csrf_token` cookie, `X-CSRF-Token` header requirement on mutating methods, constant-time compare, Origin allowlist check, `GET /api/auth/csrf`.
- Google OAuth routes (`auth.routes.ts`, `oauth.service.ts`):
  - `/api/auth/google` start with random state cookie + sanitized `next` cookie scoped to `/api/auth/google` (10 min), offline access, consent prompt, scopes `openid email profile forms.body drive.file`.
  - `/api/auth/google/callback` with constant-time state validation, code exchange, ID token signature/audience verification, `email_verified` enforcement, token encryption (AES-256-GCM) and upsert, session creation, safe redirect to frontend, friendly error redirects (`google_not_configured`, `google_denied`, `oauth_state`, `oauth_failed`, `google_email_unverified`).
  - Access token retrieval with scope check (`forms.body`), proactive refresh within 60 seconds of expiry using encrypted refresh token, re-encryption of refreshed tokens, deletion of OAuth account + `401 GOOGLE_RECONNECT_REQUIRED` on `invalid_grant` or undecryptable stored tokens.
- Demo auth route (`POST /api/auth/demo-login`), disabled in production by default.
- Config endpoints: `/api/auth/config` (public flags) and `/api/auth/me` (current user or null).
- Frontend: `AuthContext` boot sequence (`/api/auth/config` + `/api/auth/me`), login/logout, `retryBoot` recovery after backend outage; `ProtectedRoute` preserving deep-link `next`; `LoginPage` with Google/demo buttons, OAuth error messages, boot error state with "Try again"; logout in `Layout` drawer/sidebar.

**Tests:** security tests for session hashing/storage/logout, CSRF/Origin rejection, OAuth start/state validation; `api.test.ts` auth flows; `LoginPage.test.tsx` (9 tests including boot retry and safe `next` handling).

---

## Phase 5 — AI form generation

**Delivered:**

- Prompt design (`services/ai/prompt.ts`): system prompt specifying exact JSON schema, all field limits and question-type rules, content/ordering rules, explicit-instruction priority and prompt-injection resistance; user prompt combines free text with structured option constraints.
- OpenAI-compatible provider (`openai-provider.ts`): `POST {AI_BASE_URL}/chat/completions`, optional `response_format: json_object` with graceful fallback when a provider rejects it, timeout, retry with backoff for network/429/5xx, schema-validation feedback retries, JSON extraction tolerant of code fences/prose, strict schema validation + normalization, mapped error codes (`AI_TIMEOUT`, `AI_PROVIDER_UNREACHABLE`, `AI_PROVIDER_AUTH_FAILED`, `AI_PROVIDER_ERROR`, `AI_INVALID_RESPONSE`).
- Built-in generator (`mock-generator.ts`, `banks.ts`): deterministic-ish local rules/template engine with English question banks for all 8 templates and a Tamil bank for student feedback; keyword + option template detection; prompt instruction parsing (explicit counts, question types, sections, required %/all required, language), precedence rules, option constraints, type conversion defaults, scale synthesis and section assignment. Output normalized and validated through the shared schema.
- Service wrapper (`ai.service.ts`) picks provider by config and returns provider/model metadata.
- API route `POST /api/ai/generate`: auth, strict request validation (prompt 10–4000 chars + optional options), AI rate limit, calls provider, stores generation history, returns `{ form, generationId, provider, model }`.
- Frontend:
  - `GeneratorPage`: prompt-first layout, template cards, advanced options panel, validation, example prompt chips, errors surfaced without losing prompt, loading state, success toast, navigates to `/editor` with generated state.
  - `HistoryPage`: generation cards with prompt, provider/model info, timestamp, question count, expandable question list with required/options/section/type chips, "Open in editor" and "Reuse prompt" (prefills generator via `sessionStorage` + navigation).

**Tests:** `ai-mock.test.ts` (22 tests covering templates, language, counts, required percentage, precedence, type constraints, prompt instructions, option validation); backend API tests for generate + history isolation; `GeneratorPage.test.tsx` (6), `HistoryPage.test.tsx` (5).

---

## Phase 6 — Visual editor & live preview

**Delivered:**

- Draft model (`frontend/src/lib/draft.ts`): `EditorDraft` with `formId`, `generationId`, `title`, `description`, per-question `clientId`, type, required, options, section, scale, plus `googleFormUrl` and `status`; converters `toFormDefinition`, `draftFromFormDefinition`, `draftFromSavedForm`, `draftSignature`, `createEmptyDraft`, `createDraftQuestion`, `moveItem`, `changeQuestionType`, `collectSections`; sanitizes fields per type for API payloads.
- Draft persistence (`DraftContext`): localStorage key `gfa_editor_draft_v1:<userId>`, hydration on login, per-user isolation; explicit logout removes the user's draft (and reused prompt); direct switch between different user accounts removes the previous user's draft; **session expiry (401 `AUTH_REQUIRED`) keeps the draft on-device and restores it after sign-in**; `markSaved`, `markPublished`, `detachDeletedForm` keep the draft consistent with server state.
- Editor (`EditorPage`, `QuestionEditor`, `FormPreview`, `PublishSuccessModal`):
  - Header with back navigation, status chips (New draft / Draft saved / Published / Unsaved changes / Saved), Open preview link (mock) or Open in Google Forms link (live), Save / Publish actions.
  - Title, description and per-question editing: text, type selector, required toggle, choice options (add/edit/remove, min/max enforcement), linear-scale min/max and low/high labels, section name with existing-section suggestions (`datalist`).
  - Reorder by drag-and-drop (`@dnd-kit`) and move up/down buttons; duplicate and delete; add question.
  - Inline validation on save/publish with field-level errors, error summary banner, focus/scroll behavior, and auto-focus for newly added questions.
  - Live `FormPreview` styled like a real Google Form: title/description, required marks, section grouping and headings, all 7 question types rendered with preview controls, scale labels, snippet of first/next questions.
  - Responsive: desktop two-column edit + sticky preview at `xl`; smaller viewports get an Edit/Preview tab switch; mobile-friendly controls.
  - Loading saved form via `/editor?formId=<uuid>` with friendly missing-form state (back, retry, open existing draft, start fresh) and 404 handling; `/editor` without a form opens existing draft or creates an untitled draft with one short-answer question.
  - Publish success dialog: shows mock/live wording, form title, question/section counts, read-only shareable link, copy button, open button, republish explanation, close.

**Tests:** `draft.test.ts`, `FormPreview.test.tsx`, `EditorPage.test.tsx` (9 tests: open stored draft, add/edit checkbox options + preview, reorder/duplicate/toggle/delete/type changes, validation + save, publish + success dialog, republish with `formId`, Google auth publish error + reconnect link, load saved form from query + PATCH, missing saved form recovery).

---

## Phase 7 — Google Forms publishing (live + mock)

**Delivered:**

- Payload builder (`services/google/payload.ts`):
  - `buildCreateFormBody` — takes title (`info.title`, `documentTitle`).
  - `questionToGoogleItem` — maps all 7 types to `textQuestion` (single/paragraph), `choiceQuestion` (`RADIO`/`CHECKBOX`/`DROP_DOWN`, options, no shuffle), `scaleQuestion` (low/high/labels) and `dateQuestion`; carries `required`.
  - `buildBatchUpdateRequests` — optional `updateFormInfo` description; inserts `pageBreakItem` when question sections change; appends questions in order; safe for empty description.
  - `fallbackResponderUri` — `https://docs.google.com/forms/d/<id>/viewform`.
- Live service (`live.service.ts`): access token via OAuth service, create form, batchUpdate with description/sections/questions, responder URI from create/batchUpdate responses or a follow-up GET with `fields=formId,responderUri`, fallback URL; Drive API delete cleanup on batchUpdate failure (network or non-2xx); detailed mapping of Google HTTP 400/401/403/404/429/5xx and unreachable errors into user-safe `AppError`s with logging.
- Mock integration (`google.service.ts`, `mock-viewer.ts`, `routes/mock-google.routes.ts`): generates `mockform-<uuid>` IDs and local preview URLs; serves an accessible Google-Form-styled HTML preview with all 7 question types, section headings, required indicators, native validation, custom required checkbox-group validation, success confirmation and "Submit another response" reset; strict response headers (`Content-Security-Policy`, `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`); HTML escaping for all dynamic content; styled 404 page for unknown IDs / non-mock mode.
- Persistence & API (`forms.routes.ts`, `form.repo.ts`):
  - `POST /api/forms` create draft; `PATCH /api/forms/:id` partial update with merged validation; `GET /api/forms` list/search/sort; `GET /api/forms/:id`; `DELETE /api/forms/:id` (204).
  - `POST /api/forms/create-google`: validates form + optional `generationId` ownership + optional `formId` ownership **before** creating the Google Form; creates new row, or updates existing row in place via `updatePublishedFormForUser` transaction (replaces questions, updates title/description/status `created`/Google ID/URL/updated_at).
- Frontend API client (`lib/api.ts`): typed `api.auth`, `api.ai.generate`, `api.forms` (`list` with search/sort + abort signal, `get`, `createDraft`, `update`, `remove`, `createGoogle(form, { generationId, formId })`), `api.history`; lazy CSRF token management with retry once on `403 CSRF_INVALID`; dispatches `gfa:unauthorized` on `401 AUTH_REQUIRED`; maps non-JSON/network failures to friendly `ApiError`s.

**Tests:** `google-payload.test.ts` (7), `google-live.test.ts` (6 with mocked fetch: full payload/auth, cleanup on failure, unconnected/scope, refresh + encrypted persistence, invalid_grant cleanup, corrupt token reconnect), backend `api.test.ts` republish-in-place + ownership; `EditorPage.test.tsx` republish and publish error tests.

---

## Phase 8 — Dashboard

**Delivered:**

- `DashboardPage` (`/`): greeting, stats cards (total forms, published forms, drafts, AI generations), primary actions (Create with AI, Resume draft when an in-progress draft exists), search box (debounced, server-side query), sort selector (newest/oldest/title A–Z/title Z–A), refresh button, loading skeletons, empty states (no forms; no search matches with clear-search), error banner with retry.
- Form list: desktop table (`xl` and up) with title, status, questions count, updated date, actions (edit draft, open preview / open in Google Forms, copy link, delete); tablet/mobile cards (below `xl`, 2-column grid at medium widths when table is hidden, single column on phones). Delete confirmation dialog naming the form and question count and explaining mock vs live link implications; deletion removes the row, updates stats, shows toast, and detaches the draft if it referenced the deleted form (`detachDeletedForm`).
- Copy link with clipboard helper and friendly failure toast; external links open with `noopener noreferrer`.
- Responsive sidebar (desktop) / top bar + slide-in drawer (small screens) with nav items Dashboard, Create with AI, Form editor, Generation history, and Sign out; mobile table/cards fix ensures no cramped table in 912–1279 px viewports and titles truncate without pushing action buttons out.
- SPA routing (`/`, `/generate`, `/editor`, `/history`, `/login`, 404 NotFoundPage) with `ProtectedRoute` redirect preserving path + query via `next`.

**Tests:** `DashboardPage.test.tsx` (9 tests: stats/rows, search + clear, sort params, delete dialog/cancel/confirm + draft detach, sign-out clearing draft/prompt, session-expiry draft retention and restore after re-login, API failure handling).

---

## Phase 9 — Advanced generator, templates & options

**Delivered:**

- Template catalog in `shared/src/templates.ts`: 8 templates (`student_feedback`, `employee_feedback`, `event_registration`, `customer_feedback`, `quiz`, `college_survey`, `job_application`, `course_evaluation`) with name, description, icon name, default prompt and suggested default options.
- Generator UI (`GeneratorPage`):
  - Template grid with icons; selecting a template prefills the prompt textarea with `defaultPrompt`, highlights the template, and sets `options.template` only (does not force template option defaults in live AI mode; explicit prompt instructions remain primary).
  - Advanced options panel (collapsible, active-count badge): language (datalist with common languages; free text 2–30 chars), question count (1–50), sections (1–10), required percentage (0–100), audience (≤ 100), complexity (`simple`/`standard`/`detailed`), categories (comma-separated, ≤ 10), allowed question types (multi-select checkboxes).
  - Validation of advanced fields before submission with inline messages; options object only includes non-empty structured values; template selection included as `options.template`.
  - Reset/clear controls, helpful hint list, prompt length counter, responsive layout.
- Mock generator applies detailed prompt/option precedence rules (explicit prompt instructions win over template suggestion options; required %/all required from prompt overrides options; explicit type quotas prefer body questions; template option alone selects style without auto-injecting template defaults) — covered by `ai-mock.test.ts`.
- History page reuse flow puts the prompt back into the Generator prompt box via `sessionStorage` and consumes it on mount.

**Tests:** `ai-mock.test.ts` template/option precedence cases; `GeneratorPage.test.tsx` template prefill, advanced options submission, validation and error retention.

---

## Phase 10 — Security & hardening

**Implemented controls (details in [SECURITY.md](SECURITY.md)):**

- Opaque sessions (256-bit), HMAC-SHA256 token hashes keyed with `SESSION_SECRET` (rotating it invalidates sessions), HttpOnly/Secure/SameSite cookies, DB-enforced expiry and cleanup.
- Google OAuth state + HttpOnly `/api/auth/google` scoped cookies, constant-time comparisons, ID token verification, verified-email check, open-redirect-safe `next` handling.
- AES-256-GCM encryption for Google tokens at rest with random IV/auth tag; scope validation; automatic refresh; clean reconnect flow on revoked or undecryptable tokens.
- CSRF double-submit cookie + `X-CSRF-Token` + Origin allowlist; CORS allowlist with credentials.
- Helmet security headers + CSP; strict CSP and `no-store`/`noindex` on mock viewer; HTML escaping for all viewer content.
- Strict Zod validation across all endpoints (`.strict()`, bounded sizes, enum sorts, UUID params); parameterized SQL; escaped ILIKE; 256 KB body limit; structured error handling without stack traces.
- Rate limiters for general API, auth, AI generation and form creation; `TRUST_PROXY` documented for accurate client IPs.
- pino log redaction of auth headers/cookies/tokens/secrets; URL query redaction for sensitive OAuth parameters (`code`, `state`, tokens, API keys); request IDs.
- Production guards: required `DATABASE_URL`, production cookie/trust-proxy defaults, demo auth off by default, warnings for risky production settings, explicit live/openai modes fail fast when misconfigured.
- Frontend hardening: no `dangerouslySetInnerHTML`/HTML injection sinks, safe external links, clipboard fallback error, non-blocking storage access.

**Late hardening in final review:**

- Added `hashSessionToken` (HMAC-SHA256 with `SESSION_SECRET`) so the previously validated-only `SESSION_SECRET` actively protects session hashes; updated session create/auth/destroy and tests.
- Added `redactUrlForLog` for sensitive query values in HTTP access logs + test.
- Made undecryptable stored Google tokens behave as reconnect-required (delete OAuth row, 401 `GOOGLE_RECONNECT_REQUIRED`) instead of an internal error + test.

---

## Phase 11 — Testing & QA

### Automated tests (final status)

| Suite | Files | Tests | Coverage highlights |
| --- | --- | --- | --- |
| Backend (`npm run test:backend`) | 5 | **56** | `google-payload.test.ts` (7), `ai-mock.test.ts` (22), `google-live.test.ts` (6), `security.test.ts` (9), `api.test.ts` (12). |
| Frontend (`CI=1 npm run test -w @gfa/frontend`) | 8 | **62** | `api.test.ts` (CSRF refresh/retry, 401 event, errors), `draft.test.ts`, `FormPreview.test.tsx`, `LoginPage.test.tsx` (9), `DashboardPage.test.tsx` (9), `GeneratorPage.test.tsx` (6), `EditorPage.test.tsx` (9), `HistoryPage.test.tsx` (5). |
| Type-check | — | passes | `npm run typecheck` (shared build, backend `tsc --noEmit`, frontend `tsc -b --noEmit`). |
| Production build | — | passes | `npm run build` (backend `dist`, frontend `dist` ≈ 416 kB JS / 121 kB gzip, ≈ 56 kB CSS / 9.4 kB gzip). |

Environment caveat: in this workspace `.env` points the local servers at the demo-friendly defaults; test suites use `NODE_ENV=test` with `memory://` PGlite, test-only secrets and disabled rate limits, so they are isolated from dev data.

### Browser QA performed

- In-app browser (912 px CSS viewport) end-to-end flows: demo sign-in; Student Feedback template → prefilled prompt → generate → editor with 14/15 questions; add a checkbox question with custom options + "Facilities" section via datalist; preview shows section and options; clear-title validation blocks save/publish with field error and `aria-invalid`; fix and save → PATCH + "Changes saved." + Saved chip; publish → success dialog with mock link; new mock preview shows 4 sections, required checkbox validation ("Please choose at least one option."), success state hides form and "Submit another response" restores it; old mock link returns 404 "Form not found"; editing a saved published draft and republishing updates the saved row and issues a new link.
- Dashboard: stats, search "student" → 1 form, no-match state + clear search, title A–Z/Z–A/newest sorting params, delete dialog/cancel/confirm, stats refresh, draft detach, toast.
- History: cards with prompts, expand/collapse questions, Reuse prompt navigation + prefill, Open in editor loads into editor with generation metadata, preview and draft state.
- Auth/UX: sign-out via drawer clears stored draft and reused prompt; unauthenticated deep link `/history?foo=bar` → `/login?next=...` → returns after login; 404 page; visiting `/editor` without a draft creates a persisted "Untitled form" draft; transient backend outage on login shows boot error with working "Try again" after backend recovery; session-expiry draft retention verified by tests.
- Responsive: Playwright (system Chrome, outside the project) captures at **1440×900** and **390×844** for Login, Dashboard, Generator (incl. advanced options), History, Editor (desktop split view, mobile Edit/Preview tabs), Publish success dialog and mock viewer; verified sidebar/tablet-to-desktop layout, no horizontal overflow at any tested viewport, console/network error-free (the only 404s were intentional old-link checks and anonymous gated requests). In-app browser fixture 912 px shows 2-column cards instead of a cramped table.
- Final smoke (Playwright, fresh context): anonymous redirect → demo login → 404 page → template generation → editor reload persistence → history/reuse controls → published mock preview viewer → zero console errors/warnings, page errors, failed requests or >= 400 responses (outside intentional checks).

### Issues found during QA and fixed

- Console warnings from React Router v6 future flags → enabled `v7_startTransition` and `v7_relativeSplatPath` in `BrowserRouter`/`MemoryRouter` (tests).
- Draft persistence behavior refined: explicit logout clears drafts; transient 401 session expiry no longer wipes the draft, so it restores after re-login; account switch still clears previous user's draft.
- Login page unrecoverable boot error after backend restart → added `retryBoot` and "Try again" button in the boot-error alert.
- Dashboard table cramped between 912–1279 px → moved table to `xl`, cards to `<xl` 2-column grid, truncating title cells so actions stay visible.
- Mock viewer checkbox required groups needed custom validation (native `required` on one checkbox doesn't enforce at least one) → added `data-required-group` + inline error; also fixed success view to hide the form/header card and `noValidate` was removed to allow native validation.
- Republish previously created duplicate dashboard rows → added `formId` to create-google request and transactional in-place record update with ownership check before Google form creation; tests added.
- Editor loader effect reused stale draft state (causing repeated requests/bugs) → stabilized with a ref-based effect dependency on the query param + callbacks.
- Mock link copy in headless/in-app browser can fail due to clipboard permissions → friendly error toast instructs manual copy (unit tests cover successful copy path).
- Security review fixes: session hash pepper (`SESSION_SECRET`), log query redaction, corrupt-token reconnect handling.

Our own test-writing and refactors also uncovered and fixed reference/ordering issues before delivery (e.g., `hasDraft` declaration before use in EditorPage; React StrictMode re-render loop in editor loader tests) — all resolved with the final suites green.

---

## Phase 12 — Production readiness & documentation

**Delivered:**

- Production-safe server behavior: graceful shutdown on SIGINT/SIGTERM (10 s force guard, DB pool close), deterministic startup validation, `x-request-id` handling, static assets served with a 1-hour cache while SPA HTML responses use `Cache-Control: no-store`, SPA fallback only for non-`/api` GETs, 404 JSON for unknown API routes, `/api/health` liveness/DB check returning 503 when degraded.
- Single-service production serving via `SERVE_FRONTEND` (auto-enabled in production when `frontend/dist` exists) plus documented split-origin static hosting with same-origin `/api` proxy.
- Production configuration guidance: required `DATABASE_URL`, explicit `GOOGLE_INTEGRATION_MODE=live` / `AI_PROVIDER=openai`, `DEMO_AUTH_ENABLED=false`, secure cookies, trust proxy, secret rotation behavior, migrations release step (`AUTO_MIGRATE=false` + `npm run db:migrate`).
- Documentation set (all in repository root):
  - `README.md` — overview, features, architecture diagram, repo layout, stack, data model/API summary, quick start, scripts, config overview, testing status, limitations, doc index.
  - `SETUP.md` — quick demo, env loading, complete env var reference, rate limits, local/PostgreSQL/Supabase setup, Google Cloud OAuth/Forms/Drive setup and verification, AI provider setup (OpenAI + compatible providers + error handling), mock mode behavior, tests/builds, troubleshooting.
  - `SECURITY.md` — threat model, auth/session/CSRF/OAuth design, authorization, validation, output safety, rate limits, logging, secrets/crypto, privacy, production hardening checklist, residual risks, disclosure.
  - `DEPLOYMENT.md` — topologies, build, required production env, database/migrations, proxy/TLS examples, process management/platforms, Google/AI production steps, health/monitoring/operations, backups/rotation, go-live checklist.
  - `DEVELOPMENT_PLAN.md` — this phased record, decisions, tests, QA, limitations, future improvements.

**Not included (documented):** Dockerfile/Compose/IaC, CI pipeline config, automated browser E2E suite in the repo. Commands and deployment steps are fully specified for external CI/platform use.

---

## Architecture decisions (consolidated)

| Area | Decision |
| --- | --- |
| Contracts | Shared strict Zod schemas/types; backend re-validates everything from clients/AI. |
| Sessions | Opaque server-side session tokens (HMAC-SHA256 with `SESSION_SECRET` in DB), not JWTs; immediate logout revocation. |
| CSRF | Double-submit cookie + header + Origin allowlist; SPA auto-refreshes token and retries once. |
| Google tokens | AES-256-GCM at rest; refresh proactively; reconnect-required on revocation/decrypt failure; Drive cleanup best effort. |
| Republish | Saved row updated in place transactionally; new Google Form (or mock preview) created per publish; old link/old Google Form not updated/deleted. |
| Sections | Stored per question; UI groups by section; live export uses Google Forms page breaks between section changes (first section has no leading page break). |
| Mock mode | Local `mockform-<uuid>` IDs resolved from DB and rendered server-side with strict CSP/escaping; no response storage; 404 after republish/delete or in live mode. |
| AI fallback | Local template/rules engine in backend when no provider configured; provider/model surfaced in API response and history metadata. |
| Draft persistence | Browser localStorage per user; cleared on explicit logout/account switch, preserved on session expiry and restored after login. |
| Search/sort | Server-side; escaped ILIKE; fixed enum order map (newest/oldest/title asc/desc). |
| Frontend state | React contexts (Auth, Draft, Toast) + typed fetch wrapper; no heavy state library; relative `/api` calls. |
| Dark UI / responsive | Slate/indigo light theme with Tailwind; `xl` two-pane editor and table layout, mobile tabs/cards/drawer. |

---

## Known limitations

1. **Real Google integration not exercised against live Google in this environment.** OAuth + Forms + Drive flows are implemented and covered by mocked-network tests and live-mode documentation, but no Google credentials were available here. First live deployment must verify consent screen configuration, scopes, redirect URIs, API enablement and quotas.
2. **Google Forms API capability gaps:** no conditional logic/branching, quiz scoring/answer keys, file-upload questions, images/videos, question-level descriptions, response collection/viewing/export or form settings beyond what is emitted. Sections become page breaks between section changes (no leading page break for the first section); default linear scale 1–5 when unspecified.
3. **Republishing creates a new Google Form** (and new mock link) and points the saved dashboard record at it. The previously created Google Form remains in the user's Google Drive untouched (no in-place batchUpdate of an existing Google Form); the old mock link returns 404 after republish.
4. **Deleting a saved form in the dashboard only deletes local data** (and its questions); it does not delete the Google Form from Google Drive or revoke anything in Google.
5. **Built-in mock generator is a rules/template engine, not an LLM.** It is optimized for the 8 templates and English; Tamil question bank covers only student feedback; other languages/topics rely on the real AI provider. Its output is deterministic-ish and may repeat patterns; live LLM quality varies by provider/model.
6. **Real AI generation requires external credentials/network**; OpenAI-compatible providers that reject standard Chat Completions fields (`temperature`, `max_tokens`, `response_format`) may need code adjustments. AI output quality and factual suitability are the model's responsibility; users should review before publishing.
7. **Embedded PGlite is single-process and development/demo-only.** Production requires PostgreSQL/Supabase. PGlite data files are not encrypted by the app; managed PostgreSQL encryption/backup security is the provider's responsibility.
8. **In-memory rate limits** are per backend process; restart resets counters; multi-instance deployments need edge/shared limiting.
9. **Drafts are browser-local** and not synced across devices/browsers; clearing browser storage loses unsaved drafts; only saved forms live in the database. Session-expiry restoration depends on unchanged user ID/email mapping in the DB.
10. **Google OAuth external apps in Testing mode** are restricted to test users and refresh tokens expire (~7 days); publishing/verification is required for general external use. The app requests `forms.body` and `drive.file` scopes at sign-in.
11. **Account/data lifecycle gaps:** no self-service account deletion/data export, no history delete UI/endpoint (history grows; list default 50, API max 100), no pagination beyond that, no "sign out all devices", no team/roles/sharing, no audit log viewer, no email notifications, no billing.
12. **Google scope of cleanup:** only forms created by the app via `drive.file` are manageable; Drive cleanup after failed batchUpdate is best-effort and logged, not retried.
13. **Clipboard copy** depends on browser Clipboard API availability/permissions and secure context; failures show a manual-copy guidance toast.
14. **No container/CI/IaC files** are included; deployment docs provide commands/samples. Live-mode browser E2E wasn't possible here (no Google credentials); local mock-mode E2E and Playwright viewport checks were used.
15. **App naming:** repository/package name is `ai-google-form-automation` while the UI brand is "FormCraft AI"; mock viewer footer references "AI Google Form Automation Tool". Cosmetic only.

---

## Future improvements

1. **In-place Google Form updates:** persist Google Form IDs and apply diffs with `batchUpdate` (update/delete items, update form info) so republishing preserves the same live URL and responses; offer "Create copy" intentionally when desired.
2. **Richer Google Forms features:** quiz mode/scoring via `updateSettings`/answer keys (where API supports), images/videos, question-level descriptions, response fetching/analytics with user consent, optional Drive cleanup when deleting saved forms or disconnecting Google, form validation rules (response validation) if exposed by the API.
3. **Advanced logic:** conditional branching/section routing via Google Apps Script-bound forms or documented workaround (Forms API does not expose branching); show unsupported-state hints in the editor.
4. **AI pipeline upgrades:** streaming generation, richer option controls (tone, length constraints, difficulty), automatic question deduplication/quality checks, provider model picker with capability detection, fallback from provider to mock or a secondary provider, token-usage/cost tracking, evaluation fixtures for prompts.
5. **Collaboration & accounts:** teams/workspaces with roles, sharing, audit logs, self-service account deletion and data export (GDPR), history deletion/pinning, draft sync across devices (server-side drafts), multi-device sign-out.
6. **Scale & operations:** Redis-backed rate limiting, Dockerfile/Compose/Helm/Terraform, CI pipeline (typecheck/tests/build/audit), Playwright E2E suite in CI (mock mode) plus contract tests against a Google sandbox project, OpenTelemetry metrics/tracing, log shipping, pagination/infinite scroll, background job for cleanup.
7. **UI/UX polish:** full internationalization (UI strings + RTL), theme toggle/dark mode, template customization/save-your-own templates, drag-and-drop section builder, keyboard shortcuts/accessibility audit (WCAG AA), richer preview fidelity, unsaved-changes navigation guard.
8. **Security hardening:** KMS/envelope encryption with key versioning and seamless rotation, strict TLS certificate verification option for PostgreSQL, CSP nonces/hashes removing `style-src 'unsafe-inline'`, security.txt, automated dependency updates and SAST/DAST in CI.
9. **Auth options:** optional email magic links or Workspace SSO alongside Google, explicit "connect Google" flow for existing accounts without full re-login, re-consent prompts per missing scope.

---

## Delivery verification summary

- [x] All 12 phases implemented in `shared/`, `backend/`, `frontend/`; docs written.
- [x] `npm run typecheck` passes.
- [x] Backend tests: 56/56 passing; frontend tests: 62/62 passing.
- [x] `npm run build` passes; production bundle generated.
- [x] Local demo flows verified end-to-end in browsers at 1440, 912 and 390 px viewports with clean console/network results.
- [x] Local QA data wiped before handoff; fresh database boots cleanly with demo login.
- [ ] Real Google OAuth/Forms/Drive verification against live Google (requires your Google Cloud project credentials; steps in [SETUP.md](SETUP.md#5-google-cloud-setup-oauth--forms--drive)).
- [ ] Real LLM provider verification with your API key (steps in [SETUP.md](SETUP.md#6-ai-provider-setup)).

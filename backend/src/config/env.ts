import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function loadDotEnv(): void {
  if (process.env.NODE_ENV === "test") return;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../.env"),
    path.resolve(here, "../../../.env"),
    path.resolve(here, "../../.env"),
  ];
  for (const candidate of new Set(candidates)) {
    if (fs.existsSync(candidate)) {
      dotenv.config({ path: candidate });
      return;
    }
  }
}

loadDotEnv();

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  if (["1", "true", "yes", "on"].includes(raw.toLowerCase())) return true;
  if (["0", "false", "no", "off"].includes(raw.toLowerCase())) return false;
  throw new Error(`Environment variable ${name} must be a boolean (true/false)`);
}

function int(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Environment variable ${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}

function str(name: string, fallback = ""): string {
  const value = process.env[name];
  return value === undefined ? fallback : value.trim();
}

function stripTrailingSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

const isTest = process.env.NODE_ENV === "test";
const nodeEnv = str("NODE_ENV", "development");
const isProd = nodeEnv === "production";
const port = int("PORT", 4000, 1, 65535);
const backendUrl = stripTrailingSlash(str("BACKEND_URL", `http://localhost:${port}`));
const frontendUrl = stripTrailingSlash(str("FRONTEND_URL", "http://localhost:5173"));

let sessionSecret = str("SESSION_SECRET");
let tokenEncryptionKey = str("TOKEN_ENCRYPTION_KEY");

if (isTest) {
  // Deterministic test-only defaults so unit/integration tests can import the app without secrets.
  if (!sessionSecret) sessionSecret = "test-session-secret-not-for-production-use-only-0123456789";
  if (!tokenEncryptionKey) tokenEncryptionKey = "test-token-encryption-key-not-for-production-use-0123456789";
}

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters");
}
if (!tokenEncryptionKey || tokenEncryptionKey.length < 24) {
  throw new Error("TOKEN_ENCRYPTION_KEY must be set to a random secret of at least 24 characters");
}

const databaseUrl = str("DATABASE_URL");
if (isProd && !databaseUrl) {
  throw new Error("DATABASE_URL is required in production (PostgreSQL or Supabase connection string)");
}

const googleClientId = str("GOOGLE_CLIENT_ID");
const googleClientSecret = str("GOOGLE_CLIENT_SECRET");
const googleRedirectUri = str("GOOGLE_REDIRECT_URI", `${backendUrl}/api/auth/google/callback`);
const googleOAuthEnabled = Boolean(googleClientId && googleClientSecret);

const requestedGoogleMode = str("GOOGLE_INTEGRATION_MODE", "auto").toLowerCase();
const googleIntegrationMode: "mock" | "live" =
  requestedGoogleMode === "live"
    ? "live"
    : requestedGoogleMode === "mock"
      ? "mock"
      : googleOAuthEnabled
        ? "live"
        : "mock";

if (googleIntegrationMode === "live" && !googleOAuthEnabled) {
  throw new Error(
    "GOOGLE_INTEGRATION_MODE=live requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to be configured",
  );
}

const requestedAiProvider = str("AI_PROVIDER", "auto").toLowerCase();
const aiApiKey = str("AI_API_KEY");
const aiProvider: "openai" | "mock" =
  requestedAiProvider === "openai"
    ? "openai"
    : requestedAiProvider === "mock"
      ? "mock"
      : aiApiKey
        ? "openai"
        : "mock";

if (aiProvider === "openai" && !aiApiKey) {
  throw new Error("AI_PROVIDER=openai requires AI_API_KEY to be configured");
}

const corsOrigins = Array.from(
  new Set([
    frontendUrl,
    ...str("CORS_ORIGINS")
      .split(",")
      .map((origin) => stripTrailingSlash(origin.trim()))
      .filter(Boolean),
  ]),
);

const cookieSameSiteRaw = str("COOKIE_SAMESITE", "lax").toLowerCase();
if (!["lax", "strict", "none"].includes(cookieSameSiteRaw)) {
  throw new Error("COOKIE_SAMESITE must be one of: lax, strict, none");
}

const frontendDistDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../frontend/dist");
const serveFrontendDefault = isProd && fs.existsSync(path.join(frontendDistDir, "index.html"));

if (isProd && bool("DEMO_AUTH_ENABLED", false)) {
  // Allowed only if explicitly enabled, but warn via logger at startup.
}

export const config = {
  nodeEnv,
  isProd,
  isTest,
  port,
  backendUrl,
  frontendUrl,
  corsOrigins,
  databaseUrl,
  pgliteDataDir: str("PGLITE_DATA_DIR", isTest ? "memory://" : "./data/pglite"),
  pgSsl: bool("PGSSL", false),
  autoMigrate: bool("AUTO_MIGRATE", !isTest ? true : true),
  session: {
    cookieName: "gfa_session",
    secret: sessionSecret,
    ttlHours: int("SESSION_TTL_HOURS", 24 * 7, 1, 24 * 30),
    cookieSecure: bool("COOKIE_SECURE", isProd),
    cookieSameSite: cookieSameSiteRaw as "lax" | "strict" | "none",
  },
  tokenEncryptionKey,
  demoAuthEnabled: bool("DEMO_AUTH_ENABLED", nodeEnv === "development" || isTest),
  google: {
    clientId: googleClientId,
    clientSecret: googleClientSecret,
    redirectUri: googleRedirectUri,
    oauthEnabled: googleOAuthEnabled,
    integrationMode: googleIntegrationMode,
    scopes: [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/forms.body",
      "https://www.googleapis.com/auth/drive.file",
    ],
  },
  ai: {
    provider: aiProvider,
    requestedProvider: requestedAiProvider,
    apiKey: aiApiKey,
    baseUrl: stripTrailingSlash(str("AI_BASE_URL", "https://api.openai.com/v1")),
    model: str("AI_MODEL", "gpt-4o-mini"),
    timeoutMs: int("AI_TIMEOUT_MS", 45000, 1000, 120000),
    maxRetries: int("AI_MAX_RETRIES", 1, 0, 3),
    maxOutputTokens: int("AI_MAX_OUTPUT_TOKENS", 4000, 500, 16000),
    jsonMode: bool("AI_JSON_MODE", true),
  },
  rateLimitDisabled: bool("RATE_LIMIT_DISABLED", isTest),
  logLevel: str("LOG_LEVEL", isTest ? "silent" : "info"),
  trustProxy: bool("TRUST_PROXY", isProd),
  serveFrontend: bool("SERVE_FRONTEND", serveFrontendDefault),
  frontendDistDir,
  csrfCookieName: "csrf_token",
  csrfHeaderName: "x-csrf-token",
  oauthStateCookieName: "gfa_oauth_state",
  oauthNextCookieName: "gfa_oauth_next",
} as const;

export type AppConfig = typeof config;

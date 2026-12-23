import { OAuth2Client, type Credentials } from "google-auth-library";
import { config } from "../config/env.js";
import * as oauthRepo from "../repositories/oauth.repo.js";
import { decryptSecret, encryptSecret } from "../utils/crypto.js";
import { AppError, unauthorized } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

export const REQUIRED_GOOGLE_SCOPE = "https://www.googleapis.com/auth/forms.body";

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
  profileImage: string | null;
}

export interface GoogleTokenSet {
  accessToken: string;
  refreshToken: string | null;
  expiryDate: Date | null;
  scope: string | null;
  tokenType: string | null;
}

export function isGoogleOAuthConfigured(): boolean {
  return config.google.oauthEnabled;
}

export function createOAuthClient(): OAuth2Client {
  return new OAuth2Client({
    clientId: config.google.clientId,
    clientSecret: config.google.clientSecret,
    redirectUri: config.google.redirectUri,
  });
}

export function buildGoogleAuthUrl(state: string): string {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: "offline",
    scope: [...config.google.scopes],
    include_granted_scopes: true,
    prompt: "consent",
    state,
  });
}

function mapCredentials(credentials: Credentials): GoogleTokenSet {
  if (!credentials.access_token) {
    throw new AppError(502, "GOOGLE_OAUTH_FAILED", "Google did not return an access token. Please try again.");
  }
  return {
    accessToken: credentials.access_token,
    refreshToken: credentials.refresh_token ?? null,
    expiryDate: credentials.expiry_date ? new Date(credentials.expiry_date) : null,
    scope: credentials.scope ?? null,
    tokenType: credentials.token_type ?? null,
  };
}

export async function exchangeCodeForGoogleProfile(code: string): Promise<{ profile: GoogleProfile; tokens: GoogleTokenSet }> {
  const client = createOAuthClient();
  let credentials: Credentials;
  try {
    const tokenResponse = await client.getToken(code);
    credentials = tokenResponse.tokens;
  } catch (error) {
    logger.warn({ err: error }, "Google OAuth code exchange failed");
    throw new AppError(502, "GOOGLE_OAUTH_FAILED", "Could not complete Google sign-in. Please try again.");
  }

  const idToken = credentials.id_token;
  if (!idToken) {
    throw new AppError(502, "GOOGLE_OAUTH_FAILED", "Google did not return an identity token. Please try again.");
  }

  try {
    const ticket = await client.verifyIdToken({ idToken, audience: config.google.clientId });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) {
      throw new Error("Missing required claims in Google ID token");
    }
    if (payload.email_verified === false) {
      throw new AppError(403, "GOOGLE_EMAIL_UNVERIFIED", "Your Google email address is not verified.");
    }
    return {
      profile: {
        googleId: payload.sub,
        email: payload.email.toLowerCase(),
        name: payload.name?.trim() || payload.email.split("@")[0] || "Google User",
        profileImage: payload.picture ?? null,
      },
      tokens: mapCredentials(credentials),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.warn({ err: error }, "Google ID token verification failed");
    throw new AppError(502, "GOOGLE_OAUTH_FAILED", "Could not verify your Google account. Please try again.");
  }
}

export async function saveGoogleTokens(userId: string, tokens: GoogleTokenSet): Promise<void> {
  await oauthRepo.upsertOAuthAccount({
    userId,
    accessTokenEncrypted: encryptSecret(tokens.accessToken),
    refreshTokenEncrypted: tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
    tokenExpiresAt: tokens.expiryDate,
    scope: tokens.scope,
    tokenType: tokens.tokenType,
  });
}

interface RefreshTokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
  scope?: unknown;
  token_type?: unknown;
  error?: unknown;
}

async function refreshAccessToken(userId: string, refreshToken: string): Promise<{ accessToken: string; expiresAt: Date | null; scope: string | null; tokenType: string | null; refreshToken: string | null }> {
  const body = new URLSearchParams({
    client_id: config.google.clientId,
    client_secret: config.google.clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });

  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    logger.warn({ err: error }, "Google token refresh request failed");
    throw new AppError(502, "GOOGLE_TOKEN_REFRESH_FAILED", "Could not reach Google to refresh your connection. Please try again.");
  }

  const data = (await response.json().catch(() => ({}))) as RefreshTokenResponse;
  if (!response.ok) {
    if (data.error === "invalid_grant") {
      await oauthRepo.deleteOAuthAccount(userId);
      throw unauthorized("GOOGLE_RECONNECT_REQUIRED", "Your Google connection has expired. Please reconnect your Google account.");
    }
    logger.warn({ status: response.status, googleError: data.error }, "Google token refresh was rejected");
    throw new AppError(502, "GOOGLE_TOKEN_REFRESH_FAILED", "Could not refresh your Google connection. Please try again.");
  }

  if (typeof data.access_token !== "string" || data.access_token.length === 0) {
    throw new AppError(502, "GOOGLE_TOKEN_REFRESH_FAILED", "Google returned an invalid token response.");
  }
  const expiresAt = typeof data.expires_in === "number" ? new Date(Date.now() + data.expires_in * 1000) : null;
  return {
    accessToken: data.access_token,
    expiresAt,
    scope: typeof data.scope === "string" ? data.scope : null,
    tokenType: typeof data.token_type === "string" ? data.token_type : null,
    refreshToken: typeof data.refresh_token === "string" ? data.refresh_token : null,
  };
}

export function hasRequiredGoogleScope(scope: string | null | undefined): boolean {
  if (!scope) return true;
  return scope.split(/\s+/).includes(REQUIRED_GOOGLE_SCOPE);
}

function decryptStoredToken(encrypted: string, userId: string, kind: "access" | "refresh"): string | null {
  try {
    return decryptSecret(encrypted);
  } catch (error) {
    // A rotated TOKEN_ENCRYPTION_KEY or corrupted row cannot be recovered; ask the user to reconnect.
    logger.warn({ err: error, userId, kind }, "Stored Google token could not be decrypted");
    return null;
  }
}

/**
 * Returns a valid access token for the user's linked Google account.
 * Refreshes expired access tokens automatically and encrypts refreshed tokens at rest.
 */
export async function getValidGoogleAccessToken(userId: string): Promise<string> {
  const account = await oauthRepo.findOAuthAccount(userId);
  if (!account || !account.access_token_encrypted) {
    throw unauthorized("GOOGLE_NOT_CONNECTED", "Connect your Google account to create Google Forms.");
  }
  if (!hasRequiredGoogleScope(account.scope)) {
    throw new AppError(
      403,
      "GOOGLE_INSUFFICIENT_SCOPE",
      "Google Forms permission is missing. Please reconnect your Google account and allow access.",
    );
  }

  const accessToken = decryptStoredToken(account.access_token_encrypted, userId, "access");
  if (!accessToken) {
    await oauthRepo.deleteOAuthAccount(userId);
    throw unauthorized("GOOGLE_RECONNECT_REQUIRED", "Your Google connection has expired. Please reconnect your Google account.");
  }
  const expiresAt = account.token_expires_at ? new Date(account.token_expires_at).getTime() : 0;
  const needsRefresh = expiresAt > 0 && expiresAt <= Date.now() + 60_000;

  if (!needsRefresh) {
    return accessToken;
  }

  if (!account.refresh_token_encrypted) {
    await oauthRepo.deleteOAuthAccount(userId);
    throw unauthorized("GOOGLE_RECONNECT_REQUIRED", "Your Google connection has expired. Please reconnect your Google account.");
  }

  const refreshToken = decryptStoredToken(account.refresh_token_encrypted, userId, "refresh");
  if (!refreshToken) {
    await oauthRepo.deleteOAuthAccount(userId);
    throw unauthorized("GOOGLE_RECONNECT_REQUIRED", "Your Google connection has expired. Please reconnect your Google account.");
  }
  const refreshed = await refreshAccessToken(userId, refreshToken);
  const nextScope = refreshed.scope ? `${refreshed.scope} ${account.scope ?? ""}`.trim() : account.scope;
  await oauthRepo.upsertOAuthAccount({
    userId,
    accessTokenEncrypted: encryptSecret(refreshed.accessToken),
    refreshTokenEncrypted: refreshed.refreshToken ? encryptSecret(refreshed.refreshToken) : account.refresh_token_encrypted,
    tokenExpiresAt: refreshed.expiresAt,
    scope: nextScope || null,
    tokenType: refreshed.tokenType ?? account.token_type,
  });
  return refreshed.accessToken;
}

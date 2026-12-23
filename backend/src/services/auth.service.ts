import type { Response } from "express";
import { config } from "../config/env.js";
import * as sessionRepo from "../repositories/session.repo.js";
import * as userRepo from "../repositories/user.repo.js";
import type { UserRow } from "../repositories/mappers.js";
import { hashSessionToken, randomToken } from "../utils/crypto.js";

const SESSION_MAX_AGE_MS = config.session.ttlHours * 60 * 60 * 1000;

function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: config.session.cookieSecure,
    sameSite: config.session.cookieSameSite,
    path: "/",
  } as const;
}

export function getSessionCookieValue(cookies: Record<string, string | undefined> | undefined): string | null {
  const value = cookies?.[config.session.cookieName];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(config.session.cookieName, token, {
    ...baseCookieOptions(),
    expires: expiresAt,
    maxAge: SESSION_MAX_AGE_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(config.session.cookieName, baseCookieOptions());
}

export async function createSessionForUser(res: Response, userId: string): Promise<void> {
  const token = randomToken(32);
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_MS);
  await sessionRepo.createSession(tokenHash, userId, expiresAt);
  setSessionCookie(res, token, expiresAt);
}

export async function authenticateSessionToken(token: string): Promise<{ user: UserRow; tokenHash: string } | null> {
  const tokenHash = hashSessionToken(token);
  const user = await sessionRepo.findUserBySessionTokenHash(tokenHash);
  if (!user) return null;
  return { user, tokenHash };
}

export async function authenticateRequestCookies(
  cookies: Record<string, string | undefined> | undefined,
): Promise<{ user: UserRow; tokenHash: string } | null> {
  const token = getSessionCookieValue(cookies);
  if (!token) return null;
  return authenticateSessionToken(token);
}

export async function destroySession(cookies: Record<string, string | undefined> | undefined, res: Response): Promise<void> {
  const token = getSessionCookieValue(cookies);
  if (token) {
    await sessionRepo.deleteSession(hashSessionToken(token));
  }
  clearSessionCookie(res);
}

export async function loginDemoUser(res: Response): Promise<UserRow> {
  if (!config.demoAuthEnabled) {
    throw new Error("Demo auth is disabled");
  }
  const user = await userRepo.findOrCreateDemoUser();
  await sessionRepo.deleteExpiredSessions();
  await createSessionForUser(res, user.id);
  return user;
}

export function sanitizeNextPath(value: unknown): string {
  if (typeof value !== "string") return "/";
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 500) return "/";
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return "/";
  return trimmed;
}

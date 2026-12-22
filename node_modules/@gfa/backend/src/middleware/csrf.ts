import type { NextFunction, Request, Response } from "express";
import { config } from "../config/env.js";
import { randomToken, safeEqual } from "../utils/crypto.js";
import { forbidden } from "../utils/errors.js";

const CSRF_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function allowedOrigins(): Set<string> {
  const origins = new Set<string>(config.corsOrigins);
  for (const url of [config.frontendUrl, config.backendUrl]) {
    try {
      origins.add(new URL(url).origin);
    } catch {
      // ignore malformed configured URL (validated elsewhere)
    }
  }
  return origins;
}

function isPlausibleCsrfToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 32 && value.length <= 128;
}

/** Ensures a readable (non-HttpOnly) double-submit CSRF cookie exists. */
export function ensureCsrfCookie(req: Request, res: Response, next: NextFunction): void {
  const existing = req.cookies?.[config.csrfCookieName];
  if (isPlausibleCsrfToken(existing)) {
    next();
    return;
  }
  const token = randomToken(32);
  res.cookie(config.csrfCookieName, token, {
    httpOnly: false,
    secure: config.session.cookieSecure,
    sameSite: config.session.cookieSameSite,
    path: "/",
    maxAge: CSRF_COOKIE_MAX_AGE_MS,
  });
  if (!req.cookies) req.cookies = {};
  req.cookies[config.csrfCookieName] = token;
  next();
}

/** Double-submit CSRF validation + Origin allowlist check for state-changing API calls. */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const origin = req.get("origin");
  if (origin && !allowedOrigins().has(origin)) {
    next(forbidden("ORIGIN_NOT_ALLOWED", "This request origin is not allowed."));
    return;
  }

  const cookieToken = req.cookies?.[config.csrfCookieName];
  const headerToken = req.get(config.csrfHeaderName);
  if (!isPlausibleCsrfToken(cookieToken) || !isPlausibleCsrfToken(headerToken)) {
    next(forbidden("CSRF_INVALID", "Your session token is missing or invalid. Refresh the page and try again."));
    return;
  }
  if (!safeEqual(cookieToken, headerToken)) {
    next(forbidden("CSRF_INVALID", "Your session token is invalid. Refresh the page and try again."));
    return;
  }
  next();
}

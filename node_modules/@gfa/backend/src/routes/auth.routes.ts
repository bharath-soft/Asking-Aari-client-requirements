import { Router } from "express";
import { config } from "../config/env.js";
import { optionalAuth } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rate-limit.js";
import { toPublicUser, upsertOAuthUser } from "../repositories/user.repo.js";
import {
  createSessionForUser,
  destroySession,
  loginDemoUser,
  sanitizeNextPath,
} from "../services/auth.service.js";
import {
  buildGoogleAuthUrl,
  exchangeCodeForGoogleProfile,
  saveGoogleTokens,
} from "../services/oauth.service.js";
import { asyncHandler } from "../utils/async-handler.js";
import { randomToken, safeEqual } from "../utils/crypto.js";
import { AppError, forbidden } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

const router = Router();
const OAUTH_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;
const OAUTH_COOKIE_PATH = "/api/auth/google";

function oauthCookieOptions() {
  return {
    httpOnly: true,
    secure: config.session.cookieSecure,
    sameSite: "lax" as const,
    path: OAUTH_COOKIE_PATH,
    maxAge: OAUTH_COOKIE_MAX_AGE_MS,
  };
}

router.get("/config", (_req, res) => {
  res.json({
    googleEnabled: config.google.oauthEnabled,
    demoEnabled: config.demoAuthEnabled,
    demoAuthEnabled: config.demoAuthEnabled,
    integrationMode: config.google.integrationMode,
  });
});

router.get("/csrf", (req, res) => {
  const token = req.cookies?.[config.csrfCookieName];
  res.setHeader("Cache-Control", "no-store");
  res.json({ csrfToken: typeof token === "string" ? token : null });
});

router.get(
  "/me",
  optionalAuth,
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ user: req.auth ? req.auth.user : null });
  }),
);

router.get("/google", authLimiter, (req, res) => {
  if (!config.google.oauthEnabled) {
    res.redirect(`${config.frontendUrl}/login?error=google_not_configured`);
    return;
  }
  const state = randomToken(32);
  const next = sanitizeNextPath(req.query.next);
  res.cookie(config.oauthStateCookieName, state, oauthCookieOptions());
  res.cookie(config.oauthNextCookieName, next, oauthCookieOptions());
  res.redirect(buildGoogleAuthUrl(state));
});

router.get(
  "/google/callback",
  authLimiter,
  asyncHandler(async (req, res) => {
    const clearOAuthCookies = () => {
      res.clearCookie(config.oauthStateCookieName, { path: OAUTH_COOKIE_PATH });
      res.clearCookie(config.oauthNextCookieName, { path: OAUTH_COOKIE_PATH });
    };
    const failRedirect = (errorCode: string) => {
      clearOAuthCookies();
      res.redirect(`${config.frontendUrl}/login?error=${encodeURIComponent(errorCode)}`);
    };

    const oauthError = typeof req.query.error === "string" ? req.query.error : null;
    if (oauthError) {
      failRedirect(oauthError === "access_denied" ? "google_denied" : "oauth_failed");
      return;
    }

    const code = typeof req.query.code === "string" ? req.query.code : null;
    const state = typeof req.query.state === "string" ? req.query.state : null;
    const stateCookie = req.cookies?.[config.oauthStateCookieName];
    if (!code || !state || typeof stateCookie !== "string" || !safeEqual(state, stateCookie)) {
      failRedirect("oauth_state");
      return;
    }

    const nextPath = sanitizeNextPath(req.cookies?.[config.oauthNextCookieName]);
    clearOAuthCookies();

    try {
      const { profile, tokens } = await exchangeCodeForGoogleProfile(code);
      const user = await upsertOAuthUser(profile);
      await saveGoogleTokens(user.id, tokens);
      await createSessionForUser(res, user.id);
      res.redirect(`${config.frontendUrl}${nextPath}`);
    } catch (error) {
      if (error instanceof AppError && error.code === "GOOGLE_EMAIL_UNVERIFIED") {
        failRedirect("google_email_unverified");
        return;
      }
      logger.warn({ err: error }, "Google OAuth callback failed");
      failRedirect("oauth_failed");
    }
  }),
);

router.post(
  "/demo-login",
  authLimiter,
  asyncHandler(async (req, res) => {
    if (!config.demoAuthEnabled) {
      throw forbidden("DEMO_AUTH_DISABLED", "Demo sign-in is disabled on this server. Please continue with Google.");
    }
    const user = await loginDemoUser(res);
    res.json({ user: toPublicUser(user) });
  }),
);

router.post(
  "/logout",
  asyncHandler(async (req, res) => {
    await destroySession(req.cookies, res);
    res.json({ success: true });
  }),
);

export default router;

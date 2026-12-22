import type { NextFunction, Request, Response } from "express";
import { authenticateRequestCookies, clearSessionCookie } from "../services/auth.service.js";
import { toPublicUser } from "../repositories/user.repo.js";
import { unauthorized } from "../utils/errors.js";

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authenticated = await authenticateRequestCookies(req.cookies);
    if (!authenticated) {
      clearSessionCookie(_res);
      throw unauthorized("AUTH_REQUIRED", "Please sign in to continue.");
    }
    req.auth = {
      user: toPublicUser(authenticated.user),
      userId: authenticated.user.id,
      sessionTokenHash: authenticated.tokenHash,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authenticated = await authenticateRequestCookies(req.cookies);
    if (authenticated) {
      req.auth = {
        user: toPublicUser(authenticated.user),
        userId: authenticated.user.id,
        sessionTokenHash: authenticated.tokenHash,
      };
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function getAuth(req: Request): NonNullable<Request["auth"]> {
  if (!req.auth) throw unauthorized("AUTH_REQUIRED", "Please sign in to continue.");
  return req.auth;
}

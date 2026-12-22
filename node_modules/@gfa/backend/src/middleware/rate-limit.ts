import type { Request, RequestHandler, Response } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config/env.js";

export interface LimiterOptions {
  windowMs: number;
  limit: number;
  message: string;
}

export function createRateLimiter(options: LimiterOptions): RequestHandler {
  if (config.rateLimitDisabled) {
    return (_req: Request, _res: Response, next) => next();
  }
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req: Request, res: Response) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: options.message,
        },
      });
    },
  });
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;

export const generalApiLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 600,
  message: "Too many requests. Please wait a few minutes and try again.",
});

export const authLimiter = createRateLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: 120,
  message: "Too many sign-in attempts. Please wait a few minutes and try again.",
});

export const aiGenerationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  message: "You have generated many forms in a short time. Please wait a few minutes and try again.",
});

export const formCreationLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  message: "You have created many forms in a short time. Please wait a few minutes and try again.",
});

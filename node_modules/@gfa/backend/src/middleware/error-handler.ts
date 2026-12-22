import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { formatZodIssues } from "@gfa/shared";
import { config } from "../config/env.js";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";

interface ErrorWithMeta {
  type?: string;
  code?: string;
  status?: number;
  statusCode?: number;
}

export function apiNotFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, "NOT_FOUND", `API route not found: ${req.method} ${req.path}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId = String(req.id ?? req.get("x-request-id") ?? "unknown");

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Please check the highlighted fields and try again.",
        details: formatZodIssues(err),
        requestId,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId, code: err.code }, "Application error");
    }
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined && !config.isProd ? { details: err.details } : {}),
        requestId,
      },
    });
    return;
  }

  const meta = (typeof err === "object" && err !== null ? err : {}) as ErrorWithMeta;

  if (meta.type === "entity.parse.failed") {
    res.status(400).json({
      error: { code: "INVALID_JSON", message: "Request body contains invalid JSON.", requestId },
    });
    return;
  }

  if (meta.type === "entity.too.large") {
    res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large.", requestId },
    });
    return;
  }

  if (meta.code === "23505") {
    res.status(409).json({
      error: { code: "CONFLICT", message: "A record with these details already exists.", requestId },
    });
    return;
  }

  logger.error({ err, requestId }, "Unhandled error");
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong on our side. Please try again.",
      requestId,
    },
  });
}

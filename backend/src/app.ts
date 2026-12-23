import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { config } from "./config/env.js";
import { ensureDatabaseReady } from "./db/bootstrap.js";
import { getDb } from "./db/client.js";
import { csrfProtection, ensureCsrfCookie } from "./middleware/csrf.js";
import { apiNotFoundHandler, errorHandler } from "./middleware/error-handler.js";
import { generalApiLimiter } from "./middleware/rate-limit.js";
import aiRoutes from "./routes/ai.routes.js";
import authRoutes from "./routes/auth.routes.js";
import formsRoutes from "./routes/forms.routes.js";
import historyRoutes from "./routes/history.routes.js";
import mockGoogleRoutes from "./routes/mock-google.routes.js";
import { getAiProviderInfo } from "./services/ai/ai.service.js";
import { asyncHandler } from "./utils/async-handler.js";
import { logger } from "./utils/logger.js";

const SENSITIVE_QUERY_KEYS = new Set(["code", "state", "token", "access_token", "refresh_token", "id_token", "api_key"]);

/** Strips sensitive query values (e.g. OAuth `code`/`state`) before request URLs reach logs. */
export function redactUrlForLog(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf("?");
  if (queryIndex === -1) return rawUrl;
  const pathPart = rawUrl.slice(0, queryIndex);
  try {
    const params = new URLSearchParams(rawUrl.slice(queryIndex + 1));
    let changed = false;
    for (const key of SENSITIVE_QUERY_KEYS) {
      if (params.has(key)) {
        params.set(key, "[REDACTED]");
        changed = true;
      }
    }
    return changed ? `${pathPart}?${params.toString()}` : rawUrl;
  } catch {
    return rawUrl;
  }
}

export async function createApp(): Promise<Express> {
  await ensureDatabaseReady();

  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const header = req.headers["x-request-id"];
        const id =
          typeof header === "string" && header.length > 0 && header.length <= 100
            ? header
            : crypto.randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
      autoLogging: {
        ignore: (req) => req.url === "/api/health",
      },
      serializers: {
        req(req) {
          return { id: req.id, method: req.method, url: redactUrlForLog(req.url ?? "") };
        },
        res(res) {
          return { statusCode: res.statusCode };
        },
      },
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: "256kb" }));

  app.use("/api", generalApiLimiter);
  app.use("/api", ensureCsrfCookie, csrfProtection);

  app.get(
    "/api/health",
    asyncHandler(async (_req, res) => {
      const ai = getAiProviderInfo();
      try {
        const db = await getDb();
        await db.ping();
        res.json({
          status: "ok",
          database: "up",
          aiProvider: ai.provider,
          googleIntegrationMode: config.google.integrationMode,
          googleOAuthConfigured: config.google.oauthEnabled,
          demoAuthEnabled: config.demoAuthEnabled,
          timestamp: new Date().toISOString(),
        });
      } catch {
        res.status(503).json({
          status: "degraded",
          database: "down",
          timestamp: new Date().toISOString(),
        });
      }
    }),
  );

  app.use("/api/auth", authRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api/forms", formsRoutes);
  app.use("/api/history", historyRoutes);
  app.use("/api/mock-google", mockGoogleRoutes);
  app.use("/api", apiNotFoundHandler);

  const indexHtml = path.join(config.frontendDistDir, "index.html");
  if (config.serveFrontend && fs.existsSync(indexHtml)) {
    app.use(
      express.static(config.frontendDistDir, {
        index: false,
        maxAge: "1h",
        setHeaders(res, filePath) {
          if (filePath.endsWith("index.html")) res.setHeader("Cache-Control", "no-store");
        },
      }),
    );
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.method !== "GET") {
        next();
        return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.sendFile(indexHtml);
    });
  } else {
    app.get("/", (_req, res) => {
      res.json({
        name: "AI Google Form Automation API",
        status: "running",
        health: "/api/health",
        frontend: config.frontendUrl,
      });
    });
  }

  app.use(errorHandler);
  return app;
}

export function logStartupInfo(): void {
  const ai = getAiProviderInfo();
  logger.info(
    {
      port: config.port,
      nodeEnv: config.nodeEnv,
      frontendUrl: config.frontendUrl,
      database: config.databaseUrl ? "postgres" : `pglite (${config.pgliteDataDir})`,
      googleIntegrationMode: config.google.integrationMode,
      googleOAuthConfigured: config.google.oauthEnabled,
      demoAuthEnabled: config.demoAuthEnabled,
      aiProvider: ai.provider,
      aiModel: ai.model,
      serveFrontend: config.serveFrontend,
    },
    "Server configuration loaded",
  );
  if (config.isProd && config.demoAuthEnabled) {
    logger.warn("DEMO_AUTH_ENABLED is on in production. Disable it unless you intentionally want a demo login.");
  }
  if (config.isProd && config.google.integrationMode === "mock") {
    logger.warn("GOOGLE_INTEGRATION_MODE is mock in production. Set Google OAuth credentials for live form creation.");
  }
  if (ai.provider === "mock") {
    logger.info("AI provider is mock (local deterministic generator). Set AI_API_KEY for live AI generation.");
  }
}

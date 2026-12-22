import type { Server } from "node:http";
import { createApp, logStartupInfo } from "./app.js";
import { config } from "./config/env.js";
import { closeDatabase } from "./db/bootstrap.js";
import { deleteExpiredSessions } from "./repositories/session.repo.js";
import { logger } from "./utils/logger.js";

async function main(): Promise<void> {
  const app = await createApp();
  logStartupInfo();

  const server: Server = app.listen(config.port, () => {
    logger.info({ port: config.port }, `API server listening on http://localhost:${config.port}`);
  });

  // Clean up expired sessions at startup and hourly.
  const cleanupTimer = setInterval(() => {
    deleteExpiredSessions()
      .then((count) => {
        if (count > 0) logger.info({ count }, "Removed expired sessions");
      })
      .catch((error) => logger.warn({ err: error }, "Session cleanup failed"));
  }, 60 * 60 * 1000);
  cleanupTimer.unref();
  deleteExpiredSessions().catch(() => undefined);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down server");
    clearInterval(cleanupTimer);
    const forceTimer = setTimeout(() => {
      logger.error("Graceful shutdown timed out; forcing exit");
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close((error) => {
      clearTimeout(forceTimer);
      if (error) logger.error({ err: error }, "Error while closing HTTP server");
      closeDatabase()
        .then(() => {
          logger.info("Shutdown complete");
          process.exit(error ? 1 : 0);
        })
        .catch((dbError) => {
          logger.error({ err: dbError }, "Error while closing database");
          process.exit(1);
        });
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });
  process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception; exiting");
    shutdown("uncaughtException");
  });
}

main().catch((error) => {
  logger.fatal({ err: error }, "Failed to start server");
  process.exit(1);
});

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { closeDb, getDb, type Db } from "./client.js";
import { logger } from "../utils/logger.js";

const migrationsDir = fileURLToPath(new URL("../../migrations", import.meta.url));

export async function runMigrations(db?: Db): Promise<string[]> {
  const database = db ?? (await getDb());
  await database.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
  );
  const appliedResult = await database.query<{ name: string }>("SELECT name FROM schema_migrations");
  const applied = new Set(appliedResult.rows.map((row) => row.name));
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    logger.info({ migration: file }, "Applying database migration");
    await database.applyMigration(sql, file);
    newlyApplied.push(file);
  }
  if (newlyApplied.length === 0) {
    logger.info("Database schema is up to date");
  }
  return newlyApplied;
}

const isMain =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runMigrations()
    .then(async (applied) => {
      console.log(applied.length ? `Applied migrations: ${applied.join(", ")}` : "No pending migrations.");
      await closeDb();
    })
    .catch(async (error) => {
      console.error("Migration failed:", error);
      await closeDb().catch(() => undefined);
      process.exit(1);
    });
}

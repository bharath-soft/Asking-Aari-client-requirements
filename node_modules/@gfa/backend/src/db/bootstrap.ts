import { config } from "../config/env.js";
import { closeDb, getDb } from "./client.js";
import { runMigrations } from "./migrate.js";

let readyPromise: Promise<void> | null = null;

export async function ensureDatabaseReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const db = await getDb();
      if (config.autoMigrate) {
        await runMigrations(db);
      }
    })().catch((error) => {
      readyPromise = null;
      throw error;
    });
  }
  return readyPromise;
}

export async function resetDatabase(): Promise<void> {
  await ensureDatabaseReady();
  const db = await getDb();
  await db.exec(
    "TRUNCATE TABLE form_questions, forms, form_generation_history, oauth_accounts, sessions, users CASCADE",
  );
}

export async function closeDatabase(): Promise<void> {
  await closeDb();
  readyPromise = null;
}

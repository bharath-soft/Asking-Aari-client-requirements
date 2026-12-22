import type { FormDefinition, GenerationHistoryItem } from "@gfa/shared";
import { getDb } from "../db/client.js";
import { newId } from "../utils/crypto.js";
import { mapHistory, type HistoryRow } from "./mappers.js";

export async function createGeneration(
  userId: string,
  prompt: string,
  form: FormDefinition,
): Promise<GenerationHistoryItem> {
  const db = await getDb();
  const id = newId();
  const result = await db.query<HistoryRow>(
    `INSERT INTO form_generation_history (id, user_id, prompt, generated_form_data)
     VALUES ($1, $2, $3, $4::jsonb)
     RETURNING *`,
    [id, userId, prompt, JSON.stringify(form)],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Failed to store generation history");
  return mapHistory(row);
}

export async function listGenerationsForUser(userId: string, limit = 50): Promise<GenerationHistoryItem[]> {
  const db = await getDb();
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 100);
  const result = await db.query<HistoryRow>(
    `SELECT * FROM form_generation_history
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [userId, safeLimit],
  );
  return result.rows.map(mapHistory);
}

export async function getGenerationForUser(userId: string, id: string): Promise<GenerationHistoryItem | null> {
  const db = await getDb();
  const result = await db.query<HistoryRow>(
    "SELECT * FROM form_generation_history WHERE id = $1 AND user_id = $2",
    [id, userId],
  );
  const row = result.rows[0];
  return row ? mapHistory(row) : null;
}

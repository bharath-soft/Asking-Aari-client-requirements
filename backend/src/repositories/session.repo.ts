import { getDb } from "../db/client.js";
import type { UserRow } from "./mappers.js";

export async function createSession(tokenHash: string, userId: string, expiresAt: Date): Promise<void> {
  const db = await getDb();
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [tokenHash, userId, expiresAt],
  );
}

export async function findUserBySessionTokenHash(tokenHash: string): Promise<UserRow | null> {
  const db = await getDb();
  const result = await db.query<UserRow>(
    `SELECT u.*
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(tokenHash: string): Promise<void> {
  const db = await getDb();
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
}

export async function deleteExpiredSessions(): Promise<number> {
  const db = await getDb();
  const result = await db.query("DELETE FROM sessions WHERE expires_at <= now()", []);
  return result.rowCount;
}

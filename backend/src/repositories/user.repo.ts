import type { User } from "@gfa/shared";
import { getDb, type DbQuery } from "../db/client.js";
import { newId } from "../utils/crypto.js";
import { mapUser, type UserRow } from "./mappers.js";

export interface UpsertUserInput {
  googleId: string;
  name: string;
  email: string;
  profileImage: string | null;
}

export async function findUserById(id: string, query?: DbQuery): Promise<UserRow | null> {
  const db = query ?? (await getDb());
  const result = await db.query<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
  return result.rows[0] ?? null;
}

export async function findUserByGoogleId(googleId: string): Promise<UserRow | null> {
  const db = await getDb();
  const result = await db.query<UserRow>("SELECT * FROM users WHERE google_id = $1", [googleId]);
  return result.rows[0] ?? null;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const db = await getDb();
  const result = await db.query<UserRow>("SELECT * FROM users WHERE LOWER(email) = LOWER($1)", [email]);
  return result.rows[0] ?? null;
}

export async function createUser(input: UpsertUserInput): Promise<UserRow> {
  const db = await getDb();
  const id = newId();
  const result = await db.query<UserRow>(
    `INSERT INTO users (id, google_id, name, email, profile_image)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [id, input.googleId, input.name, input.email, input.profileImage],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Failed to create user");
  return row;
}

export async function updateUser(
  id: string,
  input: Partial<UpsertUserInput>,
): Promise<UserRow> {
  const existing = await findUserById(id);
  if (!existing) throw new Error("User not found for update");
  const db = await getDb();
  const result = await db.query<UserRow>(
    `UPDATE users
     SET google_id = $2, name = $3, email = $4, profile_image = $5, updated_at = now()
     WHERE id = $1
     RETURNING *`,
    [
      id,
      input.googleId ?? existing.google_id,
      input.name ?? existing.name,
      input.email ?? existing.email,
      input.profileImage === undefined ? existing.profile_image : input.profileImage,
    ],
  );
  const row = result.rows[0];
  if (!row) throw new Error("Failed to update user");
  return row;
}

export async function upsertOAuthUser(input: UpsertUserInput): Promise<UserRow> {
  const byGoogleId = await findUserByGoogleId(input.googleId);
  if (byGoogleId) {
    return updateUser(byGoogleId.id, input);
  }
  const byEmail = await findUserByEmail(input.email);
  if (byEmail) {
    return updateUser(byEmail.id, input);
  }
  return createUser(input);
}

export async function findOrCreateDemoUser(): Promise<UserRow> {
  const googleId = "demo-local-user";
  const existing = await findUserByGoogleId(googleId);
  if (existing) return existing;
  return createUser({
    googleId,
    name: "Demo User",
    email: "demo@local.test",
    profileImage: null,
  });
}

export function toPublicUser(row: UserRow): User {
  return mapUser(row);
}

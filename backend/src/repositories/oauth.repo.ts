import { getDb } from "../db/client.js";

export interface OAuthAccountRow {
  user_id: string;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expires_at: Date | string | null;
  scope: string | null;
  token_type: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface OAuthAccountInput {
  userId: string;
  accessTokenEncrypted: string | null;
  refreshTokenEncrypted: string | null;
  tokenExpiresAt: Date | null;
  scope: string | null;
  tokenType: string | null;
}

export async function upsertOAuthAccount(input: OAuthAccountInput): Promise<void> {
  const db = await getDb();
  await db.query(
    `INSERT INTO oauth_accounts
       (user_id, access_token_encrypted, refresh_token_encrypted, token_expires_at, scope, token_type)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET
       access_token_encrypted = EXCLUDED.access_token_encrypted,
       refresh_token_encrypted = COALESCE(EXCLUDED.refresh_token_encrypted, oauth_accounts.refresh_token_encrypted),
       token_expires_at = EXCLUDED.token_expires_at,
       scope = COALESCE(EXCLUDED.scope, oauth_accounts.scope),
       token_type = COALESCE(EXCLUDED.token_type, oauth_accounts.token_type),
       updated_at = now()`,
    [
      input.userId,
      input.accessTokenEncrypted,
      input.refreshTokenEncrypted,
      input.tokenExpiresAt,
      input.scope,
      input.tokenType,
    ],
  );
}

export async function findOAuthAccount(userId: string): Promise<OAuthAccountRow | null> {
  const db = await getDb();
  const result = await db.query<OAuthAccountRow>("SELECT * FROM oauth_accounts WHERE user_id = $1", [userId]);
  return result.rows[0] ?? null;
}

export async function deleteOAuthAccount(userId: string): Promise<void> {
  const db = await getDb();
  await db.query("DELETE FROM oauth_accounts WHERE user_id = $1", [userId]);
}

import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

export interface DbQueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface DbQuery {
  query<T>(text: string, params?: unknown[]): Promise<DbQueryResult<T>>;
}

export interface Db extends DbQuery {
  exec(sql: string): Promise<void>;
  withTransaction<T>(fn: (tx: DbQuery) => Promise<T>): Promise<T>;
  applyMigration(sql: string, name: string): Promise<void>;
  ping(): Promise<void>;
  close(): Promise<void>;
}

function createPGliteDb(client: PGlite): Db {
  const query: DbQuery["query"] = async <T>(text: string, params: unknown[] = []): Promise<DbQueryResult<T>> => {
    const result = await client.query<T>(text, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  };

  return {
    query,
    async exec(sql: string) {
      await client.exec(sql);
    },
    async withTransaction<T>(fn: (tx: DbQuery) => Promise<T>): Promise<T> {
      return client.transaction(async (tx) =>
        fn({
          query: async <R>(text: string, params: unknown[] = []): Promise<DbQueryResult<R>> => {
            const result = await tx.query<R>(text, params);
            return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
          },
        }),
      );
    },
    async applyMigration(sql: string, name: string) {
      await client.exec("BEGIN");
      try {
        await client.exec(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.exec("COMMIT");
      } catch (error) {
        await client.exec("ROLLBACK").catch(() => undefined);
        throw error;
      }
    },
    async ping() {
      await client.query("SELECT 1");
    },
    async close() {
      await client.close();
    },
  };
}

function createPgDb(pool: pg.Pool): Db {
  const query: DbQuery["query"] = async <T>(text: string, params: unknown[] = []): Promise<DbQueryResult<T>> => {
    const result = await pool.query(text, params);
    return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length };
  };

  return {
    query,
    async exec(sql: string) {
      await pool.query(sql);
    },
    async withTransaction<T>(fn: (tx: DbQuery) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({
          query: async <R>(text: string, params: unknown[] = []): Promise<DbQueryResult<R>> => {
            const response = await client.query(text, params);
            return { rows: response.rows as R[], rowCount: response.rowCount ?? response.rows.length };
          },
        });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async applyMigration(sql: string, name: string) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async ping() {
      await pool.query("SELECT 1");
    },
    async close() {
      await pool.end();
    },
  };
}

let dbPromise: Promise<Db> | null = null;

async function createDb(): Promise<Db> {
  if (config.databaseUrl) {
    const pool = new pg.Pool({
      connectionString: config.databaseUrl,
      ssl: config.pgSsl ? { rejectUnauthorized: false } : undefined,
      max: config.isTest ? 2 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 8_000,
    });
    pool.on("error", (error) => logger.error({ err: error }, "Unexpected PostgreSQL pool error"));
    const db = createPgDb(pool);
    await db.ping();
    logger.info("Connected to PostgreSQL database");
    return db;
  }

  const dataDir = config.pgliteDataDir;
  if (dataDir !== "memory://") {
    const resolved = path.resolve(process.cwd(), dataDir);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const client = new PGlite(dataDir);
  await client.waitReady;
  const db = createPGliteDb(client);
  await db.ping();
  logger.info({ dataDir }, "Connected to embedded PostgreSQL (PGlite)");
  return db;
}

export async function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = createDb().catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

export async function closeDb(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    await db.close();
  } finally {
    dbPromise = null;
  }
}

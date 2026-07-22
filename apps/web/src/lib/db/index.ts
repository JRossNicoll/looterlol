import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

let db: Db | null = null;

/**
 * Lazy database handle. Returns null when DATABASE_URL is unset so the app
 * can run in pure-chain mode (claim page and creation still work; the
 * dashboard's history and the indexer require the database).
 */
export function getDb(): Db | null {
  if (db) return db;
  const url = env().DATABASE_URL;
  if (!url) return null;
  const client = postgres(url, { max: 10, prepare: true });
  db = drizzle(client, { schema });
  return db;
}

export { schema };

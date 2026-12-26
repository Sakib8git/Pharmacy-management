import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

export type DB = BetterSQLite3Database<typeof schema>;

export interface DbHandle {
  sqlite: Database.Database;
  db: DB;
}

export function databasePath() {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATABASE_PATH || "data/pharmacy.db");
}

export function openDatabase(file = databasePath()): DbHandle {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle") });
  return { sqlite, db };
}

// Reuse a single connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __pharmacyDb?: DbHandle };

export function getDbHandle(): DbHandle {
  if (!globalForDb.__pharmacyDb) {
    globalForDb.__pharmacyDb = openDatabase();
  }
  return globalForDb.__pharmacyDb;
}

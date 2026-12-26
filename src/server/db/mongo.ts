import "server-only";
import { MongoClient, type Db } from "mongodb";

/**
 * MongoDB Atlas connection (server-side only).
 * One MongoClient is cached on globalThis so dev hot reloads don't open new pools.
 * Never log the URI: use `scrubSecrets()` on anything that may contain it.
 */

export interface MongoHandle {
  client: MongoClient;
  db: Db;
}

const globalForMongo = globalThis as unknown as { __pharmacyMongo?: Promise<MongoHandle> };

/** Removes the connection string, its password and any inline credentials from text. */
export function scrubSecrets(text: string, uri = process.env.MONGODB_URI): string {
  let out = text;
  if (uri) {
    out = out.split(uri).join("<MONGODB_URI>");
    try {
      const parsed = new URL(uri);
      const isPlaceholder = /^(<db_password>|%3Cdb_password%3E)$/i.test(parsed.password);
      if (parsed.password && !isPlaceholder) {
        out = out.split(parsed.password).join("***");
        out = out.split(decodeURIComponent(parsed.password)).join("***");
      }
    } catch {
      // Not parseable — the generic pattern below still applies.
    }
  }
  // Any credentials embedded in a mongodb URL: mongodb(+srv)://user:pass@host
  return out.replace(/(mongodb(?:\+srv)?:\/\/[^:/@\s]+):[^@\s]+@/gi, "$1:***@");
}

export function scrubError(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  const clean = new Error(scrubSecrets(message));
  clean.name = err instanceof Error ? err.name : "Error";
  return clean;
}

export function readMongoConfig(env: NodeJS.ProcessEnv = process.env): { uri: string; dbName: string } {
  const uri = env.MONGODB_URI?.trim();
  const dbName = env.MONGODB_DB?.trim();
  if (!uri) throw new Error("MONGODB_URI is not set. Add it to .env.local (see .env.example).");
  if (!dbName) throw new Error("MONGODB_DB is not set. Add MONGODB_DB=pharmacy to .env.local.");
  if (uri.includes("<db_password>") || uri.includes("%3Cdb_password%3E")) {
    throw new Error("MONGODB_URI still contains the <db_password> placeholder. Replace it with the real password (URL-encode special characters).");
  }
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) throw new Error("MONGODB_URI must start with mongodb:// or mongodb+srv://");
  return { uri, dbName };
}

export async function connectMongo(uri: string, dbName: string): Promise<MongoHandle> {
  const client = new MongoClient(uri, { appName: "nirapod-pharmacy", serverSelectionTimeoutMS: 15000 });
  try {
    await client.connect();
  } catch (err) {
    await client.close().catch(() => undefined);
    throw scrubError(err);
  }
  return { client, db: client.db(dbName) };
}

export function getMongo(): Promise<MongoHandle> {
  if (!globalForMongo.__pharmacyMongo) {
    const { uri, dbName } = readMongoConfig();
    globalForMongo.__pharmacyMongo = connectMongo(uri, dbName).catch((err) => {
      globalForMongo.__pharmacyMongo = undefined;
      throw err;
    });
  }
  return globalForMongo.__pharmacyMongo;
}

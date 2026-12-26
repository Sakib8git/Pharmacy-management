import type { Db } from "mongodb";
import { getTableName, type Table } from "drizzle-orm";
import { openDatabase, type DbHandle } from "./client";
import * as t from "./schema";
import { seedDatabase } from "./seed";
import { createLocalRepositories } from "@/server/repositories/local";

/**
 * Demo seed for MongoDB.
 *
 * `seedDatabase` runs thousands of writes in one transaction, which can exceed
 * MongoDB's 60-second transaction limit over the network. Instead we run the
 * exact same seed into a throw-away in-memory SQLite database (so the data is
 * identical to the local seed) and copy it to MongoDB with ordered bulk inserts.
 *
 * Safety: a `_meta.seed` marker is written first with status "in_progress",
 * users are inserted last (an empty `users` collection means "not set up"),
 * and the marker flips to "complete" only at the end. On failure everything
 * inserted is removed; if even that fails, the marker stays "in_progress" and
 * the app refuses to start against the half-filled database.
 */
export const META_COLLECTION = "_meta";
const BATCH_SIZE = 1000;

/** Table → collection, in insert order (users last). */
const TABLES: Table[] = [
  t.branches,
  t.settings,
  t.counters,
  t.categories,
  t.suppliers,
  t.customers,
  t.medicines,
  t.regularMedicines,
  t.batches,
  t.purchases,
  t.purchaseItems,
  t.supplierPayments,
  t.sales,
  t.saleItems,
  t.payments,
  t.stockMovements,
  t.expenses,
  t.activityLogs,
  t.users,
];

function toDocument(table: Table, row: Record<string, unknown>): Record<string, unknown> {
  if (table === t.settings) return { _id: row.branchId, data: row.data, updatedAt: row.updatedAt };
  if (table === t.counters) return { _id: row.key, value: row.value };
  const { id, ...rest } = row;
  return { _id: id, ...rest };
}

export async function getSeedStatus(db: Db): Promise<"none" | "in_progress" | "complete"> {
  const marker = await db.collection<{ _id: string; status: string }>(META_COLLECTION).findOne({ _id: "seed" });
  return (marker?.status as "in_progress" | "complete" | undefined) ?? "none";
}

/** Throws unless every application collection is empty and no seed/import marker exists. */
export async function assertMongoEmpty(db: Db) {
  for (const table of TABLES) {
    const name = getTableName(table);
    if ((await db.collection(name).estimatedDocumentCount()) > 0) {
      throw new Error(`Refusing to write: collection "${name}" is not empty.`);
    }
  }
  if ((await getSeedStatus(db)) !== "none") throw new Error("Refusing to write: a seed/import marker already exists in _meta.");
}

/**
 * Copies every table of a SQLite database into an EMPTY MongoDB database with
 * ordered bulk inserts (users last), guarded by the `_meta.seed` marker.
 * Returns the number of documents written per collection.
 */
export async function copySqliteToMongo(
  source: DbHandle,
  db: Db,
  opts: { origin: "demo" | "sqlite"; log?: (msg: string) => void },
): Promise<Record<string, number>> {
  const log = opts.log ?? (() => {});
  await assertMongoEmpty(db);
  const meta = db.collection<{ _id: string; status: string; origin?: string; startedAt?: string; finishedAt?: string }>(META_COLLECTION);
  await meta.insertOne({ _id: "seed", status: "in_progress", origin: opts.origin, startedAt: new Date().toISOString() });
  const counts: Record<string, number> = {};
  try {
    for (const table of TABLES) {
      const name = getTableName(table);
      const rows = source.db.select().from(table as typeof t.users).all() as Record<string, unknown>[];
      const docs = rows.map((r) => toDocument(table, r));
      for (let i = 0; i < docs.length; i += BATCH_SIZE) {
        await db.collection(name).insertMany(docs.slice(i, i + BATCH_SIZE) as { _id: never }[], { ordered: true });
      }
      counts[name] = docs.length;
      log(`Copied ${docs.length} ${name}`);
    }
    await meta.updateOne({ _id: "seed" }, { $set: { status: "complete", finishedAt: new Date().toISOString() } });
    return counts;
  } catch (err) {
    log("Copy failed — removing partially inserted data…");
    try {
      for (const table of [...TABLES].reverse()) await db.collection(getTableName(table)).deleteMany({});
      await meta.deleteOne({ _id: "seed" });
    } catch {
      log("Cleanup failed; the marker stays 'in_progress' so the app will not use this database.");
    }
    throw err;
  }
}

export async function seedMongo(db: Db, log: (msg: string) => void = () => {}) {
  await assertMongoEmpty(db);
  log("Generating demo data…");
  const staging = openDatabase(":memory:");
  try {
    await seedDatabase(createLocalRepositories(staging), (m) => log(`  ${m}`));
    await copySqliteToMongo(staging, db, { origin: "demo", log });
  } finally {
    staging.sqlite.close();
  }
  log("Seed complete.");
}

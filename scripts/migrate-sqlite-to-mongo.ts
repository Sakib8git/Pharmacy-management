/**
 * Copies the local SQLite database into an EMPTY MongoDB database.
 *
 *   npm run db:migrate-to-mongo -- --confirm
 *
 * - Reads a consistent snapshot of data/pharmacy.db (or DATABASE_PATH); the original file is never modified.
 * - Refuses to write if any application collection in MongoDB already has documents.
 * - Creates indexes first, so unique constraints are enforced during the copy.
 * - Verifies document counts and key totals afterwards.
 * - Never prints the connection string or password.
 * Uploaded images stay in storage/uploads (file storage is separate from the database).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import Database from "better-sqlite3";
import { databasePath, openDatabase } from "../src/server/db/client";
import { connectMongo, readMongoConfig, scrubSecrets } from "../src/server/db/mongo";
import { copySqliteToMongo } from "../src/server/db/seed-mongo";
import { ensureIndexes } from "../src/server/repositories/mongodb/indexes";

loadEnvConfig(process.cwd());

async function main() {
  const confirm = process.argv.includes("--confirm");
  const source = databasePath();
  if (!fs.existsSync(source)) throw new Error(`SQLite database not found at ${source}`);

  // 1. Consistent snapshot (safe even while `npm run dev` is using the file).
  const snapshotPath = path.join(os.tmpdir(), `pharmacy-migrate-${Date.now()}.db`);
  const original = new Database(source, { readonly: true, fileMustExist: true });
  await original.backup(snapshotPath);
  original.close();
  const snapshot = openDatabase(snapshotPath);

  const tableCounts: Record<string, number> = {};
  for (const { name } of snapshot.sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'")
    .all() as { name: string }[]) {
    tableCounts[name] = (snapshot.sqlite.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n;
  }
  console.log("Source (SQLite snapshot):");
  for (const [k, v] of Object.entries(tableCounts)) console.log(`  ${k.padEnd(18)} ${v}`);

  if (!confirm) {
    console.log("\nDry run only. Re-run with --confirm to copy this data to MongoDB.");
    snapshot.sqlite.close();
    fs.rmSync(snapshotPath, { force: true });
    return;
  }

  const { uri, dbName } = readMongoConfig();
  const { client, db } = await connectMongo(uri, dbName);
  try {
    console.log(`\nTarget: MongoDB database "${dbName}"`);
    await ensureIndexes(db);
    const counts = await copySqliteToMongo(snapshot, db, { origin: "sqlite", log: (m) => console.log(`  ${m}`) });

    // 2. Verification.
    let ok = true;
    console.log("\nVerification:");
    for (const [name, expected] of Object.entries(tableCounts)) {
      const actual = await db.collection(name).countDocuments();
      const pass = actual === expected && (counts[name] ?? expected) === expected;
      ok &&= pass;
      console.log(`  ${pass ? "OK  " : "FAIL"} ${name.padEnd(18)} sqlite=${expected} mongo=${actual}`);
    }
    const sum = async (collection: string, field: string) =>
      ((await db.collection(collection).aggregate([{ $group: { _id: null, s: { $sum: `$${field}` } } }]).toArray())[0]?.s as number) ?? 0;
    const checks: [string, string, string, string][] = [
      ["sales.total", "sales", "total", "SELECT COALESCE(SUM(total),0) AS s FROM sales"],
      ["sales.profit", "sales", "profit", "SELECT COALESCE(SUM(profit),0) AS s FROM sales"],
      ["batches.quantity", "batches", "quantity", "SELECT COALESCE(SUM(quantity),0) AS s FROM batches"],
      ["purchases.total", "purchases", "total", "SELECT COALESCE(SUM(total),0) AS s FROM purchases"],
      ["expenses.amount", "expenses", "amount", "SELECT COALESCE(SUM(amount),0) AS s FROM expenses"],
    ];
    for (const [label, collection, field, sql] of checks) {
      const expected = (snapshot.sqlite.prepare(sql).get() as { s: number }).s;
      const actual = await sum(collection, field);
      const pass = expected === actual;
      ok &&= pass;
      console.log(`  ${pass ? "OK  " : "FAIL"} ${label.padEnd(18)} sqlite=${expected} mongo=${actual}`);
    }
    console.log(ok ? "\nMigration complete. Set DB_DRIVER=mongodb in .env.local and restart the app." : "\nMigration finished with verification failures — do not switch yet.");
    if (!ok) process.exitCode = 1;
  } finally {
    await client.close();
    snapshot.sqlite.close();
    for (const s of ["", "-wal", "-shm"]) fs.rmSync(snapshotPath + s, { force: true });
  }
}

main().catch((err) => {
  console.error(`Migration failed: ${scrubSecrets(err instanceof Error ? err.message : String(err))}`);
  process.exit(1);
});

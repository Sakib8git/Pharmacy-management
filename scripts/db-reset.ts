/**
 * Deletes the local SQLite database and re-creates it with demo data.
 * Usage: npm run db:reset   (stop `npm run dev` first)
 */
import fs from "node:fs";
import { databasePath, openDatabase } from "../src/server/db/client";
import { seedDatabase } from "../src/server/db/seed";
import { createLocalRepositories } from "../src/server/repositories/local";

async function main() {
  const file = databasePath();
  for (const suffix of ["", "-wal", "-shm"]) fs.rmSync(file + suffix, { force: true });
  console.log(`Creating ${file}`);
  const handle = openDatabase(file);
  const started = Date.now();
  await seedDatabase(createLocalRepositories(handle), (m) => console.log(`  ${m}`));
  handle.sqlite.close();
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

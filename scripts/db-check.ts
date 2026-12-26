/**
 * MongoDB connectivity check.  Usage: npm run db:check
 *
 * Loads .env.local, signs in, pings, and verifies write/read and transaction
 * commit/rollback in a temporary `_connection_test` collection, which is then
 * dropped. Never prints the URI or password.
 */
import { loadEnvConfig } from "@next/env";
import { connectMongo, readMongoConfig, scrubSecrets } from "../src/server/db/mongo";

loadEnvConfig(process.cwd());

const TEST_COLLECTION = "_connection_test";
let failed = false;
const ok = (msg: string) => console.log(`OK    ${msg}`);
const fail = (msg: string, err?: unknown) => {
  failed = true;
  const detail = err instanceof Error ? err.message : err ? String(err) : "";
  console.log(`FAIL  ${msg}${detail ? ` — ${scrubSecrets(detail)}` : ""}`);
};

async function main() {
  let config: { uri: string; dbName: string };
  try {
    config = readMongoConfig();
    ok(`Configuration found (database "${config.dbName}")`);
  } catch (err) {
    fail("Configuration", err);
    return;
  }

  let handle: Awaited<ReturnType<typeof connectMongo>>;
  try {
    handle = await connectMongo(config.uri, config.dbName);
    ok("Signed in to the cluster");
  } catch (err) {
    fail("Sign in / connect", err);
    return;
  }

  const { client, db } = handle;
  let created = false;
  try {
    const ping = await db.command({ ping: 1 });
    if (ping.ok === 1) ok("Ping");
    else fail("Ping", JSON.stringify(ping));

    const hello = await db.admin().command({ hello: 1 });
    if (hello.setName) ok(`Replica set "${hello.setName}" (transactions supported)`);
    else fail("Replica set required for transactions — this deployment is standalone");

    const exists = (await db.listCollections({ name: TEST_COLLECTION }, { nameOnly: true }).toArray()).length > 0;
    if (exists) {
      fail(`Collection "${TEST_COLLECTION}" already exists — stopping without touching it`);
      return;
    }
    await db.createCollection(TEST_COLLECTION);
    created = true;
    const coll = db.collection<{ _id: string; value: string }>(TEST_COLLECTION);

    await coll.insertOne({ _id: "write-read", value: "hello" });
    const back = await coll.findOne({ _id: "write-read" });
    if (back?.value === "hello") ok("Write and read");
    else fail("Write and read", "document did not round-trip");

    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        await coll.insertOne({ _id: "tx-commit", value: "committed" }, { session });
      });
      if (await coll.findOne({ _id: "tx-commit" })) ok("Transaction commit");
      else fail("Transaction commit", "committed document not found");

      try {
        await session.withTransaction(async () => {
          await coll.insertOne({ _id: "tx-rollback", value: "should vanish" }, { session });
          throw new Error("intentional rollback");
        });
        fail("Transaction rollback", "transaction unexpectedly committed");
      } catch (err) {
        if (err instanceof Error && err.message === "intentional rollback") {
          if (await coll.findOne({ _id: "tx-rollback" })) fail("Transaction rollback", "rolled-back document is visible");
          else ok("Transaction rollback");
        } else {
          fail("Transaction rollback", err);
        }
      }
    } finally {
      await session.endSession();
    }
  } catch (err) {
    fail("Check aborted", err);
  } finally {
    if (created) {
      try {
        await db.collection(TEST_COLLECTION).drop();
        ok(`Dropped temporary collection "${TEST_COLLECTION}"`);
      } catch (err) {
        fail(`Drop "${TEST_COLLECTION}"`, err);
      }
    }
    await client.close();
  }
}

main()
  .catch((err) => fail("Unexpected error", err))
  .finally(() => {
    console.log(failed ? "\nResult: FAIL" : "\nResult: OK — MongoDB is ready (set DB_DRIVER=mongodb to use it)");
    process.exit(failed ? 1 : 0);
  });

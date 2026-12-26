import type { ClientSession, MongoClient } from "mongodb";
import type { Repositories } from "../types";
import { batchRepo, branchRepo, categoryRepo, medicineRepo, movementRepo, userRepo } from "./catalog";
import { ensureIndexes } from "./indexes";
import { activityRepo, counterRepo, expenseRepo, settingsRepo } from "./misc";
import { customerRepo, paymentRepo, purchaseRepo, regularMedicineRepo, saleRepo, supplierPaymentRepo, supplierRepo } from "./trade";
import type { MongoCtx } from "./util";

export interface MongoRepositoryOptions {
  /** Provide a connected client (tests, scripts). Defaults to the cached app client from MONGODB_URI. */
  client?: MongoClient;
  dbName?: string;
  /** Create collections + indexes before returning (default true). */
  ensureIndexes?: boolean;
}

/**
 * MongoDB implementation of the repositories (DB_DRIVER=mongodb).
 *
 * Transactions use a ClientSession with `withTransaction`. The repositories
 * passed to the callback are bound to that session, so every read and write
 * inside it is part of the transaction. Nested `transaction()` calls on
 * session-bound repositories join the outer transaction.
 *
 * Note: `withTransaction` may re-run the callback on transient errors, so
 * callbacks must not have side effects outside the database.
 */
export async function createMongoRepositories(options: MongoRepositoryOptions = {}): Promise<Repositories> {
  let client = options.client;
  let dbName = options.dbName;
  if (!client) {
    const { getMongo } = await import("@/server/db/mongo");
    const handle = await getMongo();
    client = handle.client;
    dbName = dbName ?? handle.db.databaseName;
  }
  const db = client.db(dbName);
  if (options.ensureIndexes !== false) await ensureIndexes(db);
  return build(client, { db });
}

function build(client: MongoClient, ctx: MongoCtx): Repositories {
  const repos: Repositories = {
    branches: branchRepo(ctx),
    users: userRepo(ctx),
    categories: categoryRepo(ctx),
    medicines: medicineRepo(ctx),
    batches: batchRepo(ctx),
    movements: movementRepo(ctx),
    suppliers: supplierRepo(ctx),
    purchases: purchaseRepo(ctx),
    supplierPayments: supplierPaymentRepo(ctx),
    customers: customerRepo(ctx),
    regularMedicines: regularMedicineRepo(ctx),
    sales: saleRepo(ctx),
    payments: paymentRepo(ctx),
    expenses: expenseRepo(ctx),
    activity: activityRepo(ctx),
    settings: settingsRepo(ctx),
    counters: counterRepo(ctx),

    async transaction<T>(fn: (r: Repositories) => Promise<T>): Promise<T> {
      // Already inside a transaction: join it.
      if (ctx.session) return fn(repos);

      const session: ClientSession = client.startSession();
      try {
        let result: T | undefined;
        await session.withTransaction(
          async () => {
            result = await fn(build(client, { db: ctx.db, session }));
          },
          { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" }, readPreference: "primary" },
        );
        return result as T;
      } finally {
        await session.endSession();
      }
    },
  };
  return repos;
}

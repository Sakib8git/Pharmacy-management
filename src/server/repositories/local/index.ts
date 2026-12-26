import { AsyncLocalStorage } from "node:async_hooks";
import type { DbHandle } from "@/server/db/client";
import type { Repositories } from "../types";
import { batchRepo, branchRepo, categoryRepo, medicineRepo, movementRepo, userRepo } from "./catalog";
import { activityRepo, counterRepo, expenseRepo, settingsRepo } from "./misc";
import { customerRepo, paymentRepo, purchaseRepo, regularMedicineRepo, saleRepo, supplierPaymentRepo, supplierRepo } from "./trade";

/**
 * SQLite implementation of the repositories.
 *
 * Transactions: better-sqlite3 uses a single synchronous connection, while our
 * service code is async. To keep transactions isolated we serialise them with
 * an in-process queue (one transaction at a time) and run BEGIN IMMEDIATE /
 * COMMIT / ROLLBACK around the async callback. Nested calls join the outer one.
 */
export function createLocalRepositories(handle: DbHandle): Repositories {
  const txContext = new AsyncLocalStorage<true>();
  let queue: Promise<unknown> = Promise.resolve();

  const repos: Repositories = {
    branches: branchRepo(handle),
    users: userRepo(handle),
    categories: categoryRepo(handle),
    medicines: medicineRepo(handle),
    batches: batchRepo(handle),
    movements: movementRepo(handle),
    suppliers: supplierRepo(handle),
    purchases: purchaseRepo(handle),
    supplierPayments: supplierPaymentRepo(handle),
    customers: customerRepo(handle),
    regularMedicines: regularMedicineRepo(handle),
    sales: saleRepo(handle),
    payments: paymentRepo(handle),
    expenses: expenseRepo(handle),
    activity: activityRepo(handle),
    settings: settingsRepo(handle),
    counters: counterRepo(handle),

    transaction<T>(fn: (r: Repositories) => Promise<T>): Promise<T> {
      if (txContext.getStore()) return fn(repos);

      const run = () =>
        txContext.run(true, async () => {
          handle.sqlite.exec("BEGIN IMMEDIATE");
          try {
            const result = await fn(repos);
            handle.sqlite.exec("COMMIT");
            return result;
          } catch (err) {
            if (handle.sqlite.inTransaction) handle.sqlite.exec("ROLLBACK");
            throw err;
          }
        });

      const result = queue.then(run, run);
      queue = result.catch(() => undefined);
      return result;
    },
  };
  return repos;
}

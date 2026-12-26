import type { Repositories } from "../types";

/**
 * MongoDB Atlas implementation of the repositories — in progress.
 * Selected with DB_DRIVER=mongodb (requires MONGODB_URI and MONGODB_DB).
 */
export async function createMongoRepositories(): Promise<Repositories> {
  throw new Error("The MongoDB repository adapter is not available yet. Set DB_DRIVER=local.");
}

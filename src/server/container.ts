import "server-only";
import { getDbHandle } from "@/server/db/client";
import { seedDatabase } from "@/server/db/seed";
import { createLocalRepositories } from "@/server/repositories/local";
import type { Repositories } from "@/server/repositories/types";
import { createFirebaseAuthProvider, createLocalAuthProvider, type AuthProvider } from "@/server/auth/providers";
import { createFirebaseStorageProvider } from "@/server/storage/firebase-provider";
import { createLocalStorageProvider } from "@/server/storage/local-provider";
import type { StorageProvider } from "@/server/storage/types";

/**
 * Composition root: picks implementations from environment variables.
 *   DB_DRIVER       local (default) | mongodb
 *   STORAGE_DRIVER  local (default) | firebase
 *   AUTH_DRIVER     local (default) | firebase
 */
interface Container {
  repos: Repositories;
  storage: StorageProvider;
  auth: AuthProvider;
}

const globalForContainer = globalThis as unknown as { __pharmacyContainer?: Promise<Container> };

async function build(): Promise<Container> {
  const dbDriver = process.env.DB_DRIVER ?? "local";
  let repos: Repositories;
  if (dbDriver === "local") {
    repos = createLocalRepositories(getDbHandle());
  } else if (dbDriver === "mongodb") {
    const { createMongoRepositories } = await import("@/server/repositories/mongodb");
    repos = await createMongoRepositories();
  } else {
    throw new Error(`Unknown DB_DRIVER "${dbDriver}". Use "local" or "mongodb".`);
  }

  // First run: load demo data so the app is usable immediately.
  if ((await repos.users.list()).length === 0 && process.env.SEED_ON_EMPTY !== "false") {
    console.info("[pharmacy] Empty database detected — loading demo data…");
    await seedDatabase(repos, (m) => console.info(`[seed] ${m}`));
  }

  const storage = process.env.STORAGE_DRIVER === "firebase" ? createFirebaseStorageProvider() : createLocalStorageProvider();
  const auth = process.env.AUTH_DRIVER === "firebase" ? createFirebaseAuthProvider() : createLocalAuthProvider(repos);
  return { repos, storage, auth };
}

function container(): Promise<Container> {
  if (!globalForContainer.__pharmacyContainer) {
    globalForContainer.__pharmacyContainer = build().catch((err) => {
      globalForContainer.__pharmacyContainer = undefined;
      throw err;
    });
  }
  return globalForContainer.__pharmacyContainer;
}

export async function getRepos() {
  return (await container()).repos;
}
export async function getStorage() {
  return (await container()).storage;
}
export async function getAuthProvider() {
  return (await container()).auth;
}

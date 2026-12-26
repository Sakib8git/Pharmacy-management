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

const globalForContainer = globalThis as unknown as { __pharmacyContainer?: Promise<Container>; __pharmacyContainerStamp?: number };
// Changes whenever this module (or anything it imports) is re-evaluated by a dev hot reload,
// so the cached container is rebuilt with the new repository code.
const MODULE_STAMP = Date.now();

async function build(): Promise<Container> {
  const dbDriver = process.env.DB_DRIVER ?? "local";
  let repos: Repositories;
  if (dbDriver === "local") {
    repos = createLocalRepositories(getDbHandle());
    // First run: load demo data so the app is usable immediately (opt out with SEED_ON_EMPTY=false).
    if ((await repos.users.list()).length === 0 && process.env.SEED_ON_EMPTY !== "false") {
      console.info("[pharmacy] Empty database detected — loading demo data…");
      await seedDatabase(repos, (m) => console.info(`[seed] ${m}`));
    }
  } else if (dbDriver === "mongodb") {
    const [{ createMongoRepositories }, { getMongo, scrubError }, { getSeedStatus, seedMongo }] = await Promise.all([
      import("@/server/repositories/mongodb"),
      import("@/server/db/mongo"),
      import("@/server/db/seed-mongo"),
    ]);
    try {
      repos = await createMongoRepositories();
      const { db } = await getMongo();
      if ((await getSeedStatus(db)) === "in_progress") {
        throw new Error(
          "A previous demo seed into MongoDB did not finish (_meta.seed is 'in_progress'). Empty the database's collections in Atlas, then restart.",
        );
      }
      if ((await repos.users.list()).length === 0) {
        // Demo accounts have publicly known passwords, so cloud databases are never seeded implicitly.
        if (process.env.SEED_ON_EMPTY === "true") {
          console.info("[pharmacy] Empty MongoDB database and SEED_ON_EMPTY=true — loading demo data…");
          await seedMongo(db, (m) => console.info(`[seed] ${m}`));
        } else {
          console.warn("[pharmacy] MongoDB database has no users. Run `npm run db:create-admin` to create the first admin account.");
        }
      }
    } catch (err) {
      throw scrubError(err);
    }
  } else {
    throw new Error(`Unknown DB_DRIVER "${dbDriver}". Use "local" or "mongodb".`);
  }

  const storage = process.env.STORAGE_DRIVER === "firebase" ? createFirebaseStorageProvider() : createLocalStorageProvider();
  const auth = process.env.AUTH_DRIVER === "firebase" ? createFirebaseAuthProvider(repos) : createLocalAuthProvider(repos);
  return { repos, storage, auth };
}

function container(): Promise<Container> {
  if (globalForContainer.__pharmacyContainerStamp !== MODULE_STAMP) {
    globalForContainer.__pharmacyContainer = undefined;
    globalForContainer.__pharmacyContainerStamp = MODULE_STAMP;
  }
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

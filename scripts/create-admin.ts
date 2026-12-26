/**
 * Creates the first (or an additional) admin account without any hardcoded password.
 *
 *   npm run db:create-admin -- --email you@example.com --name "Your Name"
 *
 * The password is typed at a hidden prompt (twice). In non-interactive shells,
 * set ADMIN_PASSWORD in the environment for this one command instead.
 * Works with DB_DRIVER=local and DB_DRIVER=mongodb (reads .env.local).
 * On an empty database it also creates the default branch and settings.
 */
import { loadEnvConfig } from "@next/env";
import bcrypt from "bcryptjs";
import type { Repositories } from "../src/server/repositories/types";

loadEnvConfig(process.cwd());

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (c === "\u0003") {
          stdin.setRawMode(false);
          reject(new Error("Cancelled"));
          return;
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) throw new Error("No terminal for a password prompt. Set ADMIN_PASSWORD for this command.");
  const first = await promptHidden("Password: ");
  const second = await promptHidden("Repeat password: ");
  if (first !== second) throw new Error("Passwords do not match.");
  return first;
}

async function openRepos(): Promise<{ repos: Repositories; close: () => Promise<void> }> {
  const driver = process.env.DB_DRIVER ?? "local";
  if (driver === "mongodb") {
    const { connectMongo, readMongoConfig } = await import("../src/server/db/mongo");
    const { createMongoRepositories } = await import("../src/server/repositories/mongodb");
    const { uri, dbName } = readMongoConfig();
    const { client } = await connectMongo(uri, dbName);
    return { repos: await createMongoRepositories({ client, dbName }), close: async () => {
        await client.close();
      },
    };
  }
  const { openDatabase } = await import("../src/server/db/client");
  const { createLocalRepositories } = await import("../src/server/repositories/local");
  const handle = openDatabase();
  return { repos: createLocalRepositories(handle), close: async () => {
      handle.sqlite.close();
    },
  };
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
    throw new Error('Usage: npm run db:create-admin -- --email you@example.com --name "Your Name"');
  }
  const password = await readPassword();
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error("Password must be at least 10 characters and include letters and numbers.");
  }

  const { repos, close } = await openRepos();
  try {
    if (await repos.users.findByEmailWithSecret(email)) throw new Error(`A user with email ${email} already exists.`);
    const { DEFAULT_SETTINGS } = await import("../src/server/services/settings-defaults");
    const passwordHash = await bcrypt.hash(password, 10);
    await repos.transaction(async (r) => {
      let branch = (await r.branches.list())[0];
      if (!branch) {
        branch = await r.branches.create({ name: "Main Branch", address: null, phone: null, isDefault: true });
        await r.settings.save(branch.id, DEFAULT_SETTINGS);
      } else {
        branch = await r.branches.getDefault();
      }
      const user = await r.users.create({ name, email, role: "admin", isActive: true, branchId: branch.id, passwordHash });
      await r.activity.create({
        action: "user.created",
        entityType: "user",
        entityId: user.id,
        description: `Admin account ${email} created from the command line`,
        userId: null,
        userName: "System",
      });
    });
    console.log(`Admin account created for ${email} (driver: ${process.env.DB_DRIVER ?? "local"}).`);
  } finally {
    await close();
  }
}

main().catch(async (err) => {
  const { scrubSecrets } = await import("../src/server/db/mongo").catch(() => ({ scrubSecrets: (s: string) => s }));
  console.error(scrubSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});

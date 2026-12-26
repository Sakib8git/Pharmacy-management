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
import { assertStrongPassword, arg, openRepos, readPassword } from "./lib/cli";

loadEnvConfig(process.cwd());

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) {
    throw new Error('Usage: npm run db:create-admin -- --email you@example.com --name "Your Name"');
  }
  const password = await readPassword();
  assertStrongPassword(password);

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
    if (process.env.AUTH_DRIVER === "firebase") {
      const { ensureFirebaseUser } = await import("../src/server/firebase/users");
      const res = await ensureFirebaseUser(email, password, name);
      console.log(`Firebase sign-in ${res} for ${email}.`);
    }
  } finally {
    await close();
  }
}

main().catch(async (err) => {
  const { scrubSecrets } = await import("../src/server/db/mongo").catch(() => ({ scrubSecrets: (s: string) => s }));
  console.error(scrubSecrets(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});

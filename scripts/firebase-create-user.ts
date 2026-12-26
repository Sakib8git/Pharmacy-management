/**
 * Gives an existing pharmacy user a Firebase sign-in (or resets its password).
 *
 *   npm run firebase:create-user -- --email admin@pharmacy.local
 *
 * The user must already exist in the app database (DB_DRIVER from .env.local);
 * their role is taken from there. The password is typed at a hidden prompt
 * (or FIREBASE_USER_PASSWORD for non-interactive shells) and stored only in
 * Firebase Authentication.
 */
import { loadEnvConfig } from "@next/env";
import { arg, assertStrongPassword, openRepos, readPassword } from "./lib/cli";

loadEnvConfig(process.cwd());

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run firebase:create-user -- --email user@example.com");

  const { repos, close } = await openRepos();
  let name: string;
  try {
    const user = await repos.users.findByEmailWithSecret(email);
    if (!user) throw new Error(`No pharmacy user with email ${email}. Create the user in the app first (or use npm run db:create-admin).`);
    if (!user.isActive) throw new Error(`${email} is deactivated in the app. Activate the user first.`);
    name = user.name;
    console.log(`Pharmacy user found: ${user.name} (${user.role})`);
  } finally {
    await close();
  }

  const password = await readPassword("FIREBASE_USER_PASSWORD");
  assertStrongPassword(password);
  const { ensureFirebaseUser } = await import("../src/server/firebase/users");
  const result = await ensureFirebaseUser(email, password, name);
  console.log(`Firebase sign-in ${result} for ${email}. With AUTH_DRIVER=firebase this user can now sign in.`);
}

main().catch((err) => {
  const key = process.env.FIREBASE_PRIVATE_KEY;
  const msg = err instanceof Error ? err.message : String(err);
  console.error(key ? msg.split(key).join("***") : msg);
  process.exit(1);
});

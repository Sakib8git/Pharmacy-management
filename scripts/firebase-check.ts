/**
 * Read-only Firebase connectivity check.  Usage: npm run firebase:check
 * Verifies the Admin credentials in .env.local, Authentication access and the
 * Storage bucket. Creates or changes nothing. Never prints the private key.
 */
import { loadEnvConfig } from "@next/env";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";

loadEnvConfig(process.cwd());

let failed = false;
const ok = (m: string) => console.log(`OK    ${m}`);
const fail = (m: string, err?: unknown) => {
  failed = true;
  const detail = err instanceof Error ? err.message : err ? String(err) : "";
  const key = process.env.FIREBASE_PRIVATE_KEY;
  console.log(`FAIL  ${m}${detail ? ` — ${key ? detail.split(key).join("***") : detail}` : ""}`);
};

async function main() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) return fail("FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be set in .env.local");
  if (!privateKey.includes("BEGIN PRIVATE KEY")) return fail("FIREBASE_PRIVATE_KEY does not look like a PEM private key");
  ok(`Admin credentials found (project "${projectId}")`);

  const app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });

  try {
    const res = await getAuth(app).listUsers(1);
    ok(`Authentication reachable (${res.users.length ? "users exist" : "no users yet"})`);
  } catch (err) {
    fail("Authentication", err);
  }

  const configured = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  const candidates = configured ? [configured] : [`${projectId}.firebasestorage.app`, `${projectId}.appspot.com`];
  let found = false;
  for (const name of candidates) {
    try {
      const [exists] = await getStorage(app).bucket(name).exists();
      if (exists) {
        ok(`Storage bucket "${name}" exists`);
        found = true;
        break;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!/not exist|404|notFound/i.test(msg)) fail(`Storage bucket "${name}"`, err);
    }
  }
  if (!found) console.log(`INFO  No Storage bucket found (${candidates.join(", ")}). Storage may need the Blaze plan; images can stay on local storage.`);

  for (const k of ["NEXT_PUBLIC_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN", "NEXT_PUBLIC_FIREBASE_APP_ID"]) {
    if (!process.env[k]) console.log(`INFO  ${k} is not set yet (needed for Firebase sign-in in the browser)`);
  }
}

main()
  .catch((err) => fail("Unexpected error", err))
  .finally(() => {
    console.log(failed ? "\nResult: FAIL" : "\nResult: OK");
    process.exit(failed ? 1 : 0);
  });

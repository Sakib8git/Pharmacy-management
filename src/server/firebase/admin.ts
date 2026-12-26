import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";

/**
 * Firebase Admin (server-side only). Credentials come from environment
 * variables and never reach the browser. One app instance is reused.
 */
export function readFirebaseAdminConfig(env: NodeJS.ProcessEnv = process.env) {
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error("Firebase Admin is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in .env.local.");
  }
  if (!privateKey.includes("BEGIN PRIVATE KEY")) throw new Error("FIREBASE_PRIVATE_KEY is not a valid PEM private key.");
  return { projectId, clientEmail, privateKey };
}

const APP_NAME = "mediledger-admin";

export function getFirebaseAdminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const { projectId, clientEmail, privateKey } = readFirebaseAdminConfig();
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId }, APP_NAME);
}

export function getFirebaseAdminAuth(): Auth {
  return getAuth(getFirebaseAdminApp());
}

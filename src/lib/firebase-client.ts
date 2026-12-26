"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, inMemoryPersistence, initializeAuth, type Auth } from "firebase/auth";

/**
 * Firebase client SDK (browser). Only public identifiers are used here.
 * Auth uses in-memory persistence: Firebase is used just to prove the
 * password, then the server issues our own HTTP-only session cookie, so no
 * Firebase session is left behind in the browser.
 */
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function isFirebaseClientConfigured() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

let auth: Auth | null = null;

export function getFirebaseClientAuth(): Auth {
  if (auth) return auth;
  if (!isFirebaseClientConfigured()) throw new Error("Firebase web config is missing (NEXT_PUBLIC_FIREBASE_* variables).");
  const app: FirebaseApp = getApps().length ? getApp() : initializeApp(config);
  try {
    auth = initializeAuth(app, { persistence: inMemoryPersistence });
  } catch {
    auth = getAuth(app); // already initialised (hot reload)
  }
  return auth;
}

/** Human-readable messages for Firebase Auth error codes. */
export function firebaseAuthMessage(code: string | undefined): string {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-email":
      return "Incorrect email or password.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes or reset your password.";
    case "auth/network-request-failed":
      return "Could not reach Firebase. Check your internet connection.";
    case "auth/missing-email":
      return "Enter your email address first.";
    default:
      return "Sign-in failed. Please try again.";
  }
}

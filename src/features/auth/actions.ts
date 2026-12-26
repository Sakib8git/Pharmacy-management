"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuthProvider, getRepos } from "@/server/container";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/server/auth/session";
import { logActivity } from "@/server/services/activity";
import { homeFor } from "@/lib/permissions";
import type { User } from "@/types/domain";

export interface LoginState {
  error?: string;
  email?: string;
}

const schema = z.object({
  email: z.string().trim().min(1, "Email is required.").max(200),
  password: z.string().min(1, "Password is required.").max(200),
  next: z.string().optional(),
});

// Simple in-process throttle against password guessing (per email / per client).
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 5;
const LOCK_MS = 5 * 60 * 1000;

function lockedMessage(key: string): string | null {
  const lock = failures.get(key);
  if (lock && lock.count >= MAX_FAILURES && lock.until > Date.now()) {
    const minutes = Math.ceil((lock.until - Date.now()) / 60000);
    return `Too many failed attempts. Try again in ${minutes} minute${minutes > 1 ? "s" : ""}.`;
  }
  return null;
}

function recordFailure(key: string) {
  const entry = failures.get(key);
  const count = entry && entry.until > Date.now() ? entry.count + 1 : 1;
  failures.set(key, { count, until: Date.now() + LOCK_MS });
}

/** Same-site relative redirects only. */
function safeTarget(next: string | undefined, user: User) {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : homeFor(user.role);
}

/** Issues our own session cookie — identical for every identity provider. */
async function startSession(user: User, method: string) {
  const repos = await getRepos();
  await repos.users.touchLogin(user.id);
  await logActivity(repos, user, "user.login", "user", user.id, `${user.name} signed in (${method})`);
  const token = await signSession({ sub: user.id, role: user.role, name: user.name });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

/** Email + password against the local user table (AUTH_DRIVER=local). */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };
  const { email, password, next } = parsed.data;
  const key = email.toLowerCase();
  const locked = lockedMessage(key);
  if (locked) return { error: locked, email };

  const provider = await getAuthProvider();
  if (provider.name !== "local") return { error: "This pharmacy signs in with Firebase. Reload the page and try again.", email };
  const user = await provider.authenticate({ email, password });
  if (!user) {
    recordFailure(key);
    return { error: "Incorrect email or password, or the account is disabled.", email };
  }
  failures.delete(key);
  await startSession(user, "password");
  redirect(safeTarget(next, user));
}

/**
 * Exchanges a fresh Firebase ID token (from the browser SDK) for our session
 * (AUTH_DRIVER=firebase). The token is verified server-side; the role comes
 * from our user record with the same email.
 */
export async function loginWithFirebase(idToken: string, email: string, next?: string): Promise<LoginState> {
  const key = `fb:${String(email ?? "").trim().toLowerCase()}`;
  const locked = lockedMessage(key);
  if (locked) return { error: locked, email };

  const provider = await getAuthProvider();
  if (provider.name !== "firebase") return { error: "Firebase sign-in is not enabled for this pharmacy." };
  const user = await provider.authenticate({ idToken: typeof idToken === "string" ? idToken : "" });
  if (!user) {
    recordFailure(key);
    return {
      error: "Your Firebase account is valid, but there is no active pharmacy user with this email. Ask an administrator to add you.",
      email,
    };
  }
  failures.delete(key);
  await startSession(user, "Firebase");
  redirect(safeTarget(typeof next === "string" ? next : undefined, user));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

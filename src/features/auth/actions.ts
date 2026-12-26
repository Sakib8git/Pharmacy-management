"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getAuthProvider, getRepos } from "@/server/container";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/server/auth/session";
import { logActivity } from "@/server/services/activity";
import { homeFor } from "@/lib/permissions";

export interface LoginState {
  error?: string;
  email?: string;
}

const schema = z.object({
  email: z.string().trim().min(1, "Email is required.").max(200),
  password: z.string().min(1, "Password is required.").max(200),
  next: z.string().optional(),
});

// Simple in-process throttle against password guessing (per email).
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 5;
const LOCK_MS = 5 * 60 * 1000;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };
  const { email, password, next } = parsed.data;
  const key = email.toLowerCase();

  const lock = failures.get(key);
  if (lock && lock.count >= MAX_FAILURES && lock.until > Date.now()) {
    const minutes = Math.ceil((lock.until - Date.now()) / 60000);
    return { error: `Too many failed attempts. Try again in ${minutes} minute${minutes > 1 ? "s" : ""}.`, email };
  }

  const provider = await getAuthProvider();
  const user = await provider.authenticate({ email, password });
  if (!user) {
    const entry = failures.get(key);
    const count = entry && entry.until > Date.now() ? entry.count + 1 : 1;
    failures.set(key, { count, until: Date.now() + LOCK_MS });
    return { error: "Incorrect email or password, or the account is disabled.", email };
  }
  failures.delete(key);

  const repos = await getRepos();
  await repos.users.touchLogin(user.id);
  await logActivity(repos, user, "user.login", "user", user.id, `${user.name} signed in`);

  const token = await signSession({ sub: user.id, role: user.role, name: user.name });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);

  // Only allow same-site relative redirects.
  const target = next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : homeFor(user.role);
  redirect(target);
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

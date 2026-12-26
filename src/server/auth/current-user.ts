import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getRepos } from "@/server/container";
import { can, homeFor, type Permission } from "@/lib/permissions";
import { AppError } from "@/lib/errors";
import type { Repositories } from "@/server/repositories/types";
import type { User } from "@/types/domain";
import { SESSION_COOKIE, verifySession } from "./session";

/**
 * Resolves the signed-in user from the session cookie, re-reading the user
 * record on every request so deactivation and role changes apply immediately.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const jar = await cookies();
  const session = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const repos = await getRepos();
  const user = await repos.users.findById(session.sub);
  if (!user || !user.isActive) return null;
  return user;
});

/** Context handed to services: who is acting, where, and with which repositories. */
export interface ServiceContext {
  user: User;
  branchId: string;
  repos: Repositories;
}

/** For pages/layouts: redirects to /login, or to the user's home if not permitted. */
export async function requirePage(permission?: Permission): Promise<ServiceContext> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (permission && !can(user.role, permission)) redirect(`${homeFor(user.role)}?denied=1`);
  return { user, branchId: user.branchId, repos: await getRepos() };
}

/** For server actions / route handlers: throws instead of redirecting. */
export async function authorize(permission?: Permission): Promise<ServiceContext> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("Your session has expired. Please sign in again.", "UNAUTHENTICATED");
  if (permission && !can(user.role, permission)) {
    throw new AppError("You do not have permission to perform this action.", "FORBIDDEN");
  }
  return { user, branchId: user.branchId, repos: await getRepos() };
}

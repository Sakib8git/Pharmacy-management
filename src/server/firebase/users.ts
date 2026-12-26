import { getFirebaseAdminAuth } from "./admin";

/**
 * Creates the Firebase Authentication account for an email, or updates its
 * password and display name if it already exists. Roles are NOT stored in
 * Firebase — they always come from our own user records.
 */
export async function ensureFirebaseUser(email: string, password: string, displayName: string): Promise<"created" | "updated"> {
  const auth = getFirebaseAdminAuth();
  const normalized = email.trim().toLowerCase();
  try {
    const existing = await auth.getUserByEmail(normalized);
    await auth.updateUser(existing.uid, { password, displayName, disabled: false });
    await auth.revokeRefreshTokens(existing.uid); // old sessions must sign in again with the new password
    return "updated";
  } catch (err) {
    if ((err as { code?: string })?.code !== "auth/user-not-found") throw err;
    await auth.createUser({ email: normalized, password, displayName, emailVerified: false, disabled: false });
    return "created";
  }
}

/** Disables (or re-enables) the Firebase account so a deactivated user cannot obtain new tokens. */
export async function setFirebaseUserDisabled(email: string, disabled: boolean): Promise<boolean> {
  const auth = getFirebaseAdminAuth();
  try {
    const user = await auth.getUserByEmail(email.trim().toLowerCase());
    await auth.updateUser(user.uid, { disabled });
    if (disabled) await auth.revokeRefreshTokens(user.uid);
    return true;
  } catch (err) {
    if ((err as { code?: string })?.code === "auth/user-not-found") return false;
    throw err;
  }
}

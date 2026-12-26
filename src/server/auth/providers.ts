import bcrypt from "bcryptjs";
import type { Repositories } from "@/server/repositories/types";
import type { User } from "@/types/domain";

/**
 * Identity providers. A provider only proves *who* someone is; roles and
 * permissions always come from our own user records, so business logic does
 * not change when the provider does.
 */
export interface AuthProvider {
  readonly name: "local" | "firebase";
  /** Local: email + password. Firebase: `{ idToken }` from the client SDK. */
  authenticate(credentials: { email?: string; password?: string; idToken?: string }): Promise<User | null>;
}

let _dummy: string | null = null;
const dummyHash = () => (_dummy ??= bcrypt.hashSync("timing-equaliser", 10));

export function createLocalAuthProvider(repos: Repositories): AuthProvider {
  return {
    name: "local",
    async authenticate({ email, password }) {
      if (!email || !password) return null;
      const user = await repos.users.findByEmailWithSecret(email);
      // Always run a bcrypt comparison to keep timing similar for unknown emails.
      const hash = user?.passwordHash ?? dummyHash();
      const ok = await bcrypt.compare(password, hash);
      if (!user || !ok || !user.isActive) return null;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { passwordHash, ...safe } = user;
      return safe;
    },
  };
}

/**
 * Firebase Authentication — NOT IMPLEMENTED YET (Phase 8).
 *
 * Plan: the login page signs in with the Firebase client SDK and posts the ID
 * token; here we verify it with firebase-admin (`getAuth().verifyIdToken`),
 * then look up our user by email / firebase uid and issue the same session
 * cookie as local auth. Service account credentials stay server-side only.
 */
export function createFirebaseAuthProvider(): AuthProvider {
  return {
    name: "firebase",
    async authenticate() {
      throw new Error("Firebase Authentication is not configured yet. Set AUTH_DRIVER=local.");
    },
  };
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

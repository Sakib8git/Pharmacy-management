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

/** The parts of a verified Firebase ID token we rely on. */
export interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  auth_time: number;
  firebase: { sign_in_provider: string };
}

export type FirebaseTokenVerifier = (idToken: string) => Promise<VerifiedFirebaseToken>;

/** Only tokens from a sign-in within this window are accepted (prevents replay of old tokens). */
export const FIREBASE_MAX_AUTH_AGE_SECONDS = 5 * 60;

/**
 * Firebase Authentication. The browser signs in with the Firebase client SDK
 * and sends the ID token; here it is verified with firebase-admin (signature,
 * audience, expiry and revocation). The email is then matched to our own user
 * record, which decides the role and whether the account is active — so the
 * permission model is identical to local auth.
 */
export function createFirebaseAuthProvider(repos: Repositories, verify?: FirebaseTokenVerifier): AuthProvider {
  const verifier: FirebaseTokenVerifier =
    verify ??
    (async (idToken) => {
      const { getFirebaseAdminAuth } = await import("@/server/firebase/admin");
      return (await getFirebaseAdminAuth().verifyIdToken(idToken, true)) as VerifiedFirebaseToken;
    });

  return {
    name: "firebase",
    async authenticate({ idToken }) {
      if (!idToken || typeof idToken !== "string" || idToken.length > 4096) return null;
      let token: VerifiedFirebaseToken;
      try {
        token = await verifier(idToken);
      } catch {
        return null; // invalid, expired or revoked
      }
      if (token.firebase?.sign_in_provider !== "password" || !token.email) return null;
      if (Date.now() / 1000 - token.auth_time > FIREBASE_MAX_AUTH_AGE_SECONDS) return null;
      const user = await repos.users.findByEmailWithSecret(token.email);
      if (!user || !user.isActive) return null;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { passwordHash, ...safe } = user;
      return safe;
    },
  };
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

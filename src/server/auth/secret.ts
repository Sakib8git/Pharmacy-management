import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

let cached: Uint8Array | null = null;

/**
 * Session signing key. Production requires AUTH_SECRET. In development a random
 * secret is generated once and kept in ./data/.auth-secret so the app runs with
 * zero configuration and sessions survive restarts.
 */
export function getAuthSecret(): Uint8Array {
  if (cached) return cached;
  let secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET must be set in production (at least 32 random characters).");
    }
    const file = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "data/.auth-secret");
    try {
      secret = fs.readFileSync(file, "utf8").trim();
    } catch {
      secret = randomBytes(48).toString("base64url");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, secret, { mode: 0o600 });
    }
  }
  if (secret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters long.");
  cached = new TextEncoder().encode(secret);
  return cached;
}

import type { StorageProvider } from "./types";

/**
 * Firebase Storage provider — NOT IMPLEMENTED YET (Phase 8).
 *
 * Planned implementation (server-side only, using firebase-admin):
 *   const bucket = getStorage(app).bucket(process.env.FIREBASE_STORAGE_BUCKET)
 *   save:   bucket.file(key).save(data, { contentType, resumable: false })
 *   delete: bucket.file(key).delete({ ignoreNotFound: true })
 *   read:   return null — files are served from Firebase directly; see src/lib/files.ts
 *
 * Keys keep the same `<folder>/<uuid>.<ext>` format, so migrating is a file copy.
 */
export function createFirebaseStorageProvider(): StorageProvider {
  throw new Error(
    "Firebase Storage is not configured yet. Set STORAGE_DRIVER=local, or implement src/server/storage/firebase-provider.ts.",
  );
}

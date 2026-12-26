/** Builds a browser URL for a stored file key. */
export function fileUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  if (process.env.NEXT_PUBLIC_STORAGE_DRIVER === "firebase" && process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET) {
    const bucket = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
    return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(key)}?alt=media`;
  }
  return `/api/files/${key}`;
}

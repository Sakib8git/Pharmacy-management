/**
 * File storage contract. The database stores only the returned `key`;
 * URLs are derived from keys (see `src/lib/files.ts`), so switching providers
 * needs no data migration beyond copying the files.
 */
export type StorageFolder = "medicines" | "branding";

export interface StoredFile {
  data: Buffer;
  contentType: string;
}

export interface StorageProvider {
  readonly name: string;
  save(folder: StorageFolder, file: StoredFile): Promise<{ key: string }>;
  delete(key: string): Promise<void>;
  /** Returns file bytes when the provider serves files through the app (local only). */
  read(key: string): Promise<StoredFile | null>;
}

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Validates an uploaded image by size and magic bytes (never trusts the declared type alone). */
export async function readImageUpload(file: File): Promise<StoredFile> {
  if (file.size === 0) throw new Error("The selected file is empty.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("Image must be 2 MB or smaller.");
  const data = Buffer.from(await file.arrayBuffer());
  const isPng = data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const isWebp = data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP";
  const contentType = isPng ? "image/png" : isJpeg ? "image/jpeg" : isWebp ? "image/webp" : null;
  if (!contentType) throw new Error("Only PNG, JPEG or WebP images are allowed.");
  return { data, contentType };
}

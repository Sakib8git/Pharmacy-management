import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { IMAGE_TYPES, type StorageProvider } from "./types";

const KEY_PATTERN = /^(medicines|branding)\/[a-f0-9-]{36}\.(png|jpg|webp)$/;
const CONTENT_TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** Stores files on local disk under ./storage/uploads (outside /public). */
export function createLocalStorageProvider(root = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.UPLOAD_DIR || "storage/uploads")): StorageProvider {
  const resolveKey = (key: string) => {
    if (!KEY_PATTERN.test(key)) return null;
    return path.join(/*turbopackIgnore: true*/ root, ...key.split("/"));
  };

  return {
    name: "local",
    async save(folder, file) {
      const ext = IMAGE_TYPES[file.contentType];
      if (!ext) throw new Error("Unsupported file type.");
      const key = `${folder}/${randomUUID()}.${ext}`;
      const target = resolveKey(key)!;
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(/*turbopackIgnore: true*/ target, file.data);
      return { key };
    },
    async delete(key) {
      const target = resolveKey(key);
      if (!target) return;
      await fs.rm(/*turbopackIgnore: true*/ target, { force: true });
    },
    async read(key) {
      const target = resolveKey(key);
      if (!target) return null;
      try {
        const data = await fs.readFile(/*turbopackIgnore: true*/ target);
        return { data, contentType: CONTENT_TYPES[path.extname(target).slice(1)] ?? "application/octet-stream" };
      } catch {
        return null;
      }
    },
  };
}

import type { Repositories } from "@/server/repositories/types";

/**
 * Generates sequential, year-scoped document numbers such as INV-2026-000123.
 * Must be called inside a transaction so the counter and the document commit together.
 */
export async function nextDocumentNumber(
  r: Repositories,
  kind: "invoice" | "purchase",
  prefix: string,
  date: Date = new Date(),
): Promise<string> {
  const year = date.getFullYear();
  const n = await r.counters.next(`${kind}:${year}`);
  return `${prefix}-${year}-${String(n).padStart(kind === "invoice" ? 6 : 5, "0")}`;
}

import type { ClientSession, Collection, Db, Document } from "mongodb";

export { newId, nowISO, paginate } from "../local/util";

/** Stored document shape: string UUID `_id` plus the domain fields (camelCase). */
export type Doc = Document & { _id: string };

export interface MongoCtx {
  db: Db;
  session?: ClientSession;
}

export const COLLECTIONS = {
  branches: "branches",
  users: "users",
  categories: "categories",
  medicines: "medicines",
  batches: "batches",
  movements: "stock_movements",
  suppliers: "suppliers",
  purchases: "purchases",
  purchaseItems: "purchase_items",
  supplierPayments: "supplier_payments",
  customers: "customers",
  regularMedicines: "regular_medicines",
  sales: "sales",
  saleItems: "sale_items",
  payments: "payments",
  expenses: "expenses",
  activity: "activity_logs",
  settings: "settings",
  counters: "counters",
} as const;

export function col(ctx: MongoCtx, name: (typeof COLLECTIONS)[keyof typeof COLLECTIONS]): Collection<Doc> {
  return ctx.db.collection<Doc>(name);
}

/** Session options for every operation (undefined outside a transaction). */
export function so(ctx: MongoCtx) {
  return ctx.session ? { session: ctx.session } : {};
}

/** Maps a stored document to a domain object: `_id` → `id`, nothing else changes. */
export function fromDoc<T>(doc: Doc | null | undefined): T | null {
  if (!doc) return null;
  const { _id, ...rest } = doc;
  return { id: _id, ...rest } as T;
}

export function fromDocs<T>(docs: Doc[]): T[] {
  return docs.map((d) => fromDoc<T>(d) as T);
}

/** Escapes user input for use inside a RegExp. */
export function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Case-insensitive "contains" match, equivalent to SQLite `LIKE '%term%'` on trimmed input. */
export function contains(term: string) {
  return new RegExp(escapeRegex(term.trim()), "i");
}

/** SQLite NOCASE folds ASCII A-Z only; mirror that for in-memory sorts. */
export function asciiLower(s: string) {
  return s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

export function compareNocase(a: string | null | undefined, b: string | null | undefined) {
  const x = a == null ? null : asciiLower(a);
  const y = b == null ? null : asciiLower(b);
  if (x === y) return 0;
  if (x === null) return -1; // SQLite sorts NULL first in ascending order
  if (y === null) return 1;
  return x < y ? -1 : 1;
}

export function compareBinary(a: string | null | undefined, b: string | null | undefined) {
  if (a === b) return 0;
  if (a == null) return -1;
  if (b == null) return 1;
  return a < b ? -1 : 1;
}

/** SQLite raises this for foreign-key violations; MongoDB has none, so we raise it ourselves. */
export function foreignKeyError(detail: string) {
  const err = new Error(`FOREIGN KEY constraint failed (${detail})`);
  err.name = "ForeignKeyError";
  return err;
}

/** Fills SQLite column defaults for fields that were not provided. */
export function withDefaults<T extends Record<string, unknown>>(data: T, defaults: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...data };
  for (const [k, v] of Object.entries(defaults)) {
    if (out[k] === undefined) out[k] = v;
  }
  return out as T;
}

/** Replaces `undefined` with `null` for nullable columns so documents match SQLite rows. */
export function nullify<T extends Record<string, unknown>>(data: T, nullable: readonly string[]): T {
  const out: Record<string, unknown> = { ...data };
  for (const k of nullable) if (out[k] === undefined) out[k] = null;
  return out as T;
}

export function stripUndefined<T extends Record<string, unknown>>(data: T): Partial<T> {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) as Partial<T>;
}

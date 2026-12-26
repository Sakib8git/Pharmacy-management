import { randomUUID } from "node:crypto";

export const newId = () => randomUUID();
export const nowISO = () => new Date().toISOString();

/** Escapes LIKE wildcards and wraps the term for a contains-search. */
export function likeTerm(term: string) {
  return `%${term.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export function paginate(page: number, pageSize: number) {
  const size = Math.min(Math.max(pageSize, 1), 200);
  const p = Math.max(page, 1);
  return { limit: size, offset: (p - 1) * size, page: p, pageSize: size };
}

/** Converts snake_case row keys from raw SQL into camelCase. */
export function camelRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  }
  return out as T;
}

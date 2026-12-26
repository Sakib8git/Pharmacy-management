type SP = Record<string, string | string[] | undefined>;

export function str(sp: SP, key: string): string | undefined {
  const v = sp[key];
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim().slice(0, 200) : undefined;
}

export function int(sp: SP, key: string, fallback: number): number {
  const n = Number.parseInt(str(sp, key) ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function oneOf<T extends string>(sp: SP, key: string, allowed: readonly T[], fallback: T): T;
export function oneOf<T extends string>(sp: SP, key: string, allowed: readonly T[]): T | undefined;
export function oneOf<T extends string>(sp: SP, key: string, allowed: readonly T[], fallback?: T): T | undefined {
  const v = str(sp, key);
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

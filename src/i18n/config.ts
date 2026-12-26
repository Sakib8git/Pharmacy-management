/** Shared (client + server) i18n configuration. */
export const LOCALES = ["en", "bn"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "lang";

export const LOCALE_LABELS: Record<Locale, { short: string; name: string }> = {
  en: { short: "EN", name: "English" },
  bn: { short: "বাং", name: "বাংলা" },
};

export function isLocale(v: unknown): v is Locale {
  return typeof v === "string" && (LOCALES as readonly string[]).includes(v);
}

/** Any nested string dictionary (English is complete; Bangla may be partial). */
export type AnyDictionary = { [k: string]: unknown };

/** Looks up "a.b.c" in a dictionary, falling back to English, then to the key itself. */
export function translate(dict: AnyDictionary, fallback: AnyDictionary, key: string, vars?: Record<string, string | number>): string {
  const find = (d: AnyDictionary) =>
    key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as AnyDictionary)[part] : undefined), d);
  let value = find(dict);
  if (typeof value !== "string") value = find(fallback);
  if (typeof value !== "string") return key;
  return vars ? value.replace(/\{(\w+)\}/g, (_, name: string) => (name in vars ? String(vars[name]) : `{${name}}`)) : value;
}

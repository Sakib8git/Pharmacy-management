import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, translate, type AnyDictionary, type Locale } from "./config";
import { en } from "./dictionaries/en";
import { bn } from "./dictionaries/bn";

const DICTIONARIES: Record<Locale, AnyDictionary> = { en, bn };

export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

export function getDictionary(locale: Locale): AnyDictionary {
  return DICTIONARIES[locale];
}

export type TFunction = (key: string, vars?: Record<string, string | number>) => string;

/** Translator for server components: `const t = await getT(); t("nav.dashboard")`. */
export async function getT(): Promise<TFunction> {
  const locale = await getLocale();
  const dict = DICTIONARIES[locale];
  return (key, vars) => translate(dict, en, key, vars);
}

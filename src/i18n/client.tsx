"use client";

import { createContext, useCallback, useContext, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LOCALE_LABELS, LOCALES, translate, type AnyDictionary, type Locale } from "./config";
import { setLocaleAction } from "./actions";

interface I18nValue {
  locale: Locale;
  dict: AnyDictionary;
  fallback: AnyDictionary;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ locale, dict, fallback, children }: I18nValue & { children: React.ReactNode }) {
  return <I18nContext.Provider value={{ locale, dict, fallback }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n must be used inside I18nProvider");
  return v;
}

/** Translator for client components: `const t = useT(); t("pos.complete")`. */
export function useT() {
  const { dict, fallback } = useI18n();
  return useCallback((key: string, vars?: Record<string, string | number>) => translate(dict, fallback, key, vars), [dict, fallback]);
}

/** EN | বাং switch. Saves the choice in a cookie and re-renders the page. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { locale } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div className={["flex rounded-lg border bg-card p-0.5 text-xs", className].filter(Boolean).join(" ")} role="group" aria-label="Language">
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          disabled={pending}
          aria-pressed={locale === l}
          title={LOCALE_LABELS[l].name}
          onClick={() =>
            locale !== l &&
            startTransition(async () => {
              await setLocaleAction(l);
              router.refresh();
            })
          }
          className={[
            "rounded-md px-2 py-1 font-medium transition-colors",
            locale === l ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          ].join(" ")}
        >
          {LOCALE_LABELS[l].short}
        </button>
      ))}
    </div>
  );
}

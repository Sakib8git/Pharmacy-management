import type { Currency } from "@/types/domain";

/** Money is stored as integer paisa (minor units). */
export function toPaisa(amount: number): number {
  return Math.round(amount * 100);
}

export function fromPaisa(paisa: number): number {
  return paisa / 100;
}

const SYMBOLS: Record<Currency, string> = { BDT: "৳", USD: "$", INR: "₹", EUR: "€" };

const formatters = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string, decimals: number) {
  const key = `${locale}:${decimals}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(key, f);
  }
  return f;
}

/** BDT/INR use South-Asian (lakh) digit grouping, the others western grouping. */
function localeFor(currency: Currency) {
  return currency === "BDT" || currency === "INR" ? "en-IN" : "en-US";
}

export function currencySymbol(currency: Currency = "BDT") {
  return SYMBOLS[currency] ?? currency;
}

export function formatMoney(paisa: number, currency: Currency = "BDT", opts: { compact?: boolean } = {}) {
  const amount = paisa / 100;
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  if (opts.compact && abs >= 100000) {
    const units: [number, string][] =
      currency === "BDT" || currency === "INR"
        ? [
            [10000000, "Cr"],
            [100000, "L"],
          ]
        : [
            [1000000000, "B"],
            [1000000, "M"],
            [1000, "K"],
          ];
    for (const [div, suffix] of units) {
      if (abs >= div) return `${sign}${SYMBOLS[currency]}${(abs / div).toFixed(abs / div >= 100 ? 0 : 1)}${suffix}`;
    }
  }
  return `${sign}${SYMBOLS[currency]}${numberFormat(localeFor(currency), 2).format(abs)}`;
}

export function formatNumber(n: number, decimals = 0) {
  return numberFormat("en-IN", decimals).format(n);
}

/** Plain decimal string for exports (no symbol, no grouping). */
export function moneyPlain(paisa: number) {
  return (paisa / 100).toFixed(2);
}

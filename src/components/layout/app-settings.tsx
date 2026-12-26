"use client";

import { createContext, useContext } from "react";
import type { Currency, DateFormat, Role } from "@/types/domain";
import { formatDateKey, formatTimestamp } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { can, type Permission } from "@/lib/permissions";

export interface AppSettingsValue {
  currency: Currency;
  dateFormat: DateFormat;
  pharmacyName: string;
  user: { id: string; name: string; email: string; role: Role };
}

const Ctx = createContext<AppSettingsValue | null>(null);

export function AppSettingsProvider({ value, children }: { value: AppSettingsValue; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppSettings() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAppSettings must be used inside AppSettingsProvider");
  return v;
}

export function useCan() {
  const { user } = useAppSettings();
  return (p: Permission) => can(user.role, p);
}

export function useFormat() {
  const { currency, dateFormat } = useAppSettings();
  return {
    money: (paisa: number, compact = false) => formatMoney(paisa, currency, { compact }),
    date: (key: string | null | undefined) => formatDateKey(key, dateFormat),
    dateTime: (iso: string | null | undefined) => formatTimestamp(iso, dateFormat),
    currency,
  };
}

/** Formats paisa using the pharmacy's currency. Safe to render from server components. */
export function Money({ value, compact, className }: { value: number; compact?: boolean; className?: string }) {
  const { money } = useFormat();
  return <span className={["num", className].filter(Boolean).join(" ")}>{money(value, compact)}</span>;
}

export function DateText({ value, withTime, className }: { value: string | null | undefined; withTime?: boolean; className?: string }) {
  const { date, dateTime } = useFormat();
  return <span className={className}>{withTime ? dateTime(value) : date(value)}</span>;
}

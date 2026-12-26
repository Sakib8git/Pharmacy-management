import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  format,
  isValid,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
} from "date-fns";
import type { DateFormat } from "@/types/domain";

/**
 * Business dates use the server's local timezone (the pharmacy's timezone).
 * Calendar dates are stored as `YYYY-MM-DD`; timestamps as ISO UTC.
 */
export function toDateKey(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

export function todayKey(): string {
  return toDateKey(new Date());
}

export function addDaysKey(key: string, days: number): string {
  return toDateKey(addDays(parseISO(key), days));
}

export function isDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value));
}

/** Local start-of-day of a date key, as an ISO UTC timestamp (inclusive bound). */
export function dayStartISO(key: string): string {
  return startOfDay(parseISO(key)).toISOString();
}

/** Local end-of-day of a date key, as an ISO UTC timestamp (inclusive bound). */
export function dayEndISO(key: string): string {
  return endOfDay(parseISO(key)).toISOString();
}

/** Converts an ISO timestamp into its local calendar date key. */
export function isoToDateKey(iso: string): string {
  return toDateKey(new Date(iso));
}

export function daysUntil(dateKey: string, from: string = todayKey()): number {
  return differenceInCalendarDays(parseISO(dateKey), parseISO(from));
}

export type RangePreset = "today" | "7d" | "30d" | "this_week" | "this_month" | "this_year" | "custom";

export function rangeForPreset(preset: RangePreset): { from: string; to: string } {
  const now = new Date();
  const to = toDateKey(now);
  switch (preset) {
    case "today":
      return { from: to, to };
    case "7d":
      return { from: toDateKey(subDays(now, 6)), to };
    case "30d":
      return { from: toDateKey(subDays(now, 29)), to };
    case "this_week":
      return { from: toDateKey(startOfWeek(now, { weekStartsOn: 6 })), to };
    case "this_month":
      return { from: toDateKey(startOfMonth(now)), to };
    case "this_year":
      return { from: toDateKey(startOfYear(now)), to };
    default:
      return { from: toDateKey(startOfMonth(now)), to };
  }
}

export function formatDateKey(key: string | null | undefined, fmt: DateFormat = "dd MMM yyyy"): string {
  if (!key) return "—";
  const d = parseISO(key);
  return isValid(d) ? format(d, fmt) : key;
}

export function formatTimestamp(iso: string | null | undefined, fmt: DateFormat = "dd MMM yyyy", withTime = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!isValid(d)) return iso;
  return format(d, withTime ? `${fmt}, h:mm a` : fmt);
}

/* ---------------------------------- Expiry --------------------------------- */

export type ExpiryStatus = "expired" | "30" | "60" | "90" | "ok";

/** A batch is expired (and unsellable) on and after its expiry date. */
export function isExpired(expiryKey: string, today: string = todayKey()): boolean {
  return expiryKey <= today;
}

export function expiryStatus(expiryKey: string, today: string = todayKey()): ExpiryStatus {
  const days = daysUntil(expiryKey, today);
  if (days <= 0) return "expired";
  if (days <= 30) return "30";
  if (days <= 60) return "60";
  if (days <= 90) return "90";
  return "ok";
}

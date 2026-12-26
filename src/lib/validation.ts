import { z } from "zod";
import { isDateKey } from "./dates";

/**
 * Zod helpers that accept both FormData strings and JS values.
 * Money fields accept taka (e.g. "12.50") and output integer paisa.
 */
// Empty strings (FormData) and null (JSON from client components) both mean "not provided".
const emptyToUndefined = (v: unknown) => (v === null || (typeof v === "string" && v.trim() === "") ? undefined : v);

export const requiredText = (label: string, max = 200) =>
  z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max, `${label} is too long.`);

export const optionalText = (max = 500) =>
  z.preprocess(emptyToUndefined, z.string().trim().max(max, "Too long.").optional()).transform((v) => v ?? null);

export const money = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: `${label} must be a number.` })
      .min(0, `${label} cannot be negative.`)
      .max(100_000_000, `${label} is too large.`),
  ).transform((v) => Math.round(v * 100));

export const optionalMoney = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number({ error: `${label} must be a number.` }).min(0, `${label} cannot be negative.`).max(100_000_000).optional(),
  ).transform((v) => (v === undefined ? 0 : Math.round(v * 100)));

export const integer = (label: string, { min = 0, max = 10_000_000 } = {}) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: `${label} must be a number.` })
      .int(`${label} must be a whole number.`)
      .min(min, `${label} must be at least ${min}.`)
      .max(max, `${label} is too large.`),
  );

export const percent = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce.number({ error: `${label} must be a number.` }).min(0, `${label} cannot be negative.`).max(100, `${label} cannot exceed 100%.`).optional(),
  ).transform((v) => (v === undefined ? 0 : Math.round(v * 100) / 100));

export const dateKey = (label: string) =>
  z.string({ error: `${label} is required.` }).trim().refine(isDateKey, `${label} must be a valid date.`);

export const optionalDateKey = (label: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().refine(isDateKey, `${label} must be a valid date.`).optional()).transform((v) => v ?? null);

export const optionalEmail = () =>
  z.preprocess(emptyToUndefined, z.email("Enter a valid email address.").max(200).optional()).transform((v) => v?.toLowerCase() ?? null);

export const optionalPhone = () =>
  z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^[+\d][\d\s-]{5,19}$/, "Enter a valid phone number.")
      .optional(),
  ).transform((v) => v ?? null);

export const checkbox = () => z.preprocess((v) => v === true || v === "on" || v === "true" || v === "1", z.boolean());

export const id = (label = "ID") => z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(64);

/** Flattens Zod issues to `{ field: firstMessage }`. */
export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function formDataToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    out[k] = v;
  }
  return out;
}

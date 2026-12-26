import "server-only";
import type { z } from "zod";
import { AppError, type ActionResult } from "@/lib/errors";
import { fieldErrorsOf, formDataToObject } from "@/lib/validation";

/** Parses input with a schema; throws an AppError carrying field errors. */
export function parseInput<S extends z.ZodType>(schema: S, input: FormData | unknown): z.output<S> {
  const data = input instanceof FormData ? formDataToObject(input) : input;
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError("Please correct the highlighted fields.", "VALIDATION", fieldErrorsOf(result.error));
  }
  return result.data;
}

/**
 * Wraps a server action body: known errors become `{ ok: false }` results,
 * unexpected ones are logged (never swallowed) and reported generically.
 * Next.js control-flow errors (redirect/notFound) are re-thrown.
 */
export async function runAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AppError) {
      return { ok: false, message: err.message, fieldErrors: err.fieldErrors };
    }
    const digest = (err as { digest?: string })?.digest;
    if (typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))) {
      throw err;
    }
    console.error("[action] Unexpected error:", err);
    return { ok: false, message: "Something went wrong while saving. Please try again." };
  }
}

/**
 * Errors thrown by services. Server actions translate them into user-facing
 * results; anything else is logged and reported as a generic failure.
 */
export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN" | "UNAUTHENTICATED" | "STOCK" = "VALIDATION",
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what: string) => new AppError(`${what} not found.`, "NOT_FOUND");
export const conflict = (message: string) => new AppError(message, "CONFLICT");
export const forbidden = (message = "You do not have permission to perform this action.") =>
  new AppError(message, "FORBIDDEN");

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; message: string; fieldErrors?: Record<string, string> };

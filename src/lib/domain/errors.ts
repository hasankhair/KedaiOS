export type BusinessErrorCode =
  | "NOT_FOUND"
  | "VALIDATION"
  | "INVALID_TRANSITION"
  | "INSUFFICIENT_STOCK"
  | "UNMATCHED_ITEMS"
  | "DUPLICATE"
  | "CONFLICT"
  | "FORBIDDEN";

/** Expected, user-facing business rule violation. Thrown by services and shown as a toast. */
export class BusinessError extends Error {
  readonly code: BusinessErrorCode;
  readonly details?: unknown;

  constructor(code: BusinessErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "BusinessError";
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(err: unknown): string {
  if (err instanceof BusinessError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong";
}

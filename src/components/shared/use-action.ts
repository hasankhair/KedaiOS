"use client";

import { toast } from "sonner";
import { ZodError } from "zod";
import { errorMessage } from "@/lib/domain/errors";

/** Runs a store action, showing a toast on success or a readable error. Returns the result or undefined. */
export function runAction<T>(fn: () => T, success?: string | ((r: T) => string)): T | undefined {
  try {
    const r = fn();
    if (success) toast.success(typeof success === "function" ? success(r) : success);
    return r;
  } catch (e) {
    toast.error(readableError(e));
    return undefined;
  }
}

export function readableError(e: unknown): string {
  if (e instanceof ZodError) {
    const issue = e.issues[0];
    return issue ? `${issue.path.length ? `${issue.path.join(" › ")}: ` : ""}${issue.message}` : "Invalid input";
  }
  return errorMessage(e);
}

export function zodFieldErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ZodError) {
    for (const i of e.issues) {
      const key = i.path.join(".");
      if (!out[key]) out[key] = i.message;
    }
  }
  return out;
}

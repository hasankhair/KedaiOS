"use client";

import { runAction } from "@/components/shared/use-action";

/**
 * Like `runAction`, but reports success as a boolean. Needed for actions that return `void`, where
 * `runAction`'s `undefined` result cannot be told apart from a failure.
 */
export function tryAction(fn: () => unknown, success?: string): boolean {
  let ok = false;
  runAction(() => {
    fn();
    ok = true;
  }, success);
  return ok;
}

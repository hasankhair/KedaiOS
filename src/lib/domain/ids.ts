import type { Ctx } from "./schemas";

function randomPart(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  }
  return Math.random().toString(36).slice(2, 18);
}

export function newId(prefix: string): string {
  return `${prefix}_${randomPart()}`;
}

/** Real-time context for the running app. */
export function liveCtx(): Ctx {
  return { now: new Date(), id: newId };
}

/** Deterministic context for tests and seeding. */
export function fixedCtx(now: Date, seed = 1): Ctx {
  let n = seed;
  return {
    now,
    id: (prefix) => `${prefix}_${(n++).toString(36).padStart(6, "0")}`,
  };
}

/** Deterministic PRNG (mulberry32) used by the seed. */
export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
  };
}

export function padSeq(n: number, width = 4): string {
  return String(n).padStart(width, "0");
}

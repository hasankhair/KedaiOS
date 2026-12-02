/**
 * Money is stored as integer sen (1 RM = 100 sen) to avoid floating point errors.
 */

const formatter = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compactFormatter = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Formats sen as "RM 1,234.50". */
export function formatRM(sen: number | null | undefined): string {
  if (sen === null || sen === undefined || Number.isNaN(sen)) return "—";
  return formatter.format(sen / 100).replace(/^RM\s?/, "RM ").replace(/^-RM\s?/, "-RM ");
}

export function formatRMCompact(sen: number): string {
  return compactFormatter.format(sen / 100).replace(/^RM\s?/, "RM ");
}

/** Converts a ringgit amount (number) to sen, rounding half away from zero. */
export function toSen(ringgit: number): number {
  if (!Number.isFinite(ringgit)) throw new Error("Invalid amount");
  return Math.round(ringgit * 100 + (ringgit >= 0 ? 1e-9 : -1e-9));
}

export function senToRinggit(sen: number): number {
  return sen / 100;
}

/**
 * Parses user / OCR money text such as "RM 12.50", "12,50", "1,234.00" into sen.
 * Returns null when the text is not a valid non-negative amount.
 */
export function parseMoneyToSen(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) && input >= 0 ? toSen(input) : null;
  let s = input.trim().replace(/^rm\s*/i, "").replace(/\s/g, "");
  if (!s) return null;
  // "12,50" (comma decimal) → "12.50"; "1,234.50" → "1234.50"
  if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return toSen(Number(s));
}

/** Formats sen into an input-friendly string "12.50". */
export function senToInput(sen: number | null | undefined): string {
  if (sen === null || sen === undefined) return "";
  return (sen / 100).toFixed(2);
}

export function sumSen(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

/** Basis points (1% = 100 bps) applied to an amount, rounded to the nearest sen. */
export function applyBps(sen: number, bps: number): number {
  return Math.round((sen * bps) / 10000);
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

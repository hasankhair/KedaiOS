/**
 * Date helpers. Timestamps are ISO UTC strings. Business dates are "YYYY-MM-DD" in Asia/Kuala_Lumpur.
 * Malaysia has no DST (UTC+8 all year), which keeps date arithmetic predictable.
 */

export const BUSINESS_TZ = "Asia/Kuala_Lumpur";
const KL_OFFSET_MS = 8 * 60 * 60 * 1000;

const timeFmt = new Intl.DateTimeFormat("en-MY", {
  timeZone: BUSINESS_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Returns the KL business date (YYYY-MM-DD) for a timestamp.
 * Uses the fixed UTC+8 offset (Malaysia has no daylight saving), which is much faster than Intl in hot loops.
 */
export function toBusinessDate(input: string | Date): string {
  const t = typeof input === "string" ? Date.parse(input) : input.getTime();
  return new Date(t + KL_OFFSET_MS).toISOString().slice(0, 10);
}

export function todayBusinessDate(now: Date = new Date()): string {
  return toBusinessDate(now);
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Inclusive number of days between two business dates (a ≤ b → ≥ 1). */
export function daysBetweenInclusive(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((tb - ta) / 86_400_000) + 1;
}

/** Day of week for a business date, 0 = Sunday. */
export function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Converts a KL business date + time into an ISO UTC timestamp. */
export function businessDateTimeToIso(date: string, hours = 12, minutes = 0): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hours, minutes) - KL_OFFSET_MS).toISOString();
}

/** Formats YYYY-MM-DD or ISO timestamp as DD/MM/YYYY. */
export function formatDate(input: string | null | undefined): string {
  if (!input) return "—";
  const date = input.length === 10 ? input : toBusinessDate(input);
  const [y, m, d] = date.split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return `${formatDate(iso)}, ${timeFmt.format(new Date(iso))}`;
}

export function formatTime(iso: string): string {
  return timeFmt.format(new Date(iso));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Short chart label: "02 Dec". */
export function formatShortDate(date: string): string {
  const [, m, d] = date.split("-");
  return `${d} ${MONTHS[Number(m) - 1]}`;
}

export function formatMonth(date: string): string {
  const [y, m] = date.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: string): string {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function relativeTime(iso: string, now: Date = new Date()): string {
  const diff = (now.getTime() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(iso);
}

/** Parses DD/MM/YYYY, DD-MM-YYYY, DD.MM.YY, YYYY-MM-DD into YYYY-MM-DD, or null. */
export function parseFlexibleDate(text: string): string | null {
  const t = text.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) {
    const s = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    return isIsoDate(s) ? s : null;
  }
  m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    const s = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return isIsoDate(s) ? s : null;
  }
  return null;
}

export { MONTHS };

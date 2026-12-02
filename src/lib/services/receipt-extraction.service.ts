import { MONTHS, parseFlexibleDate } from "@/lib/domain/dates";
import type { ReceiptExtraction, ReceiptItem } from "@/lib/domain/extraction";
import { matchProduct, type MatchableProduct } from "./product-matching.service";

/**
 * Rule-based receipt parser for OCR text of Malaysian supplier receipts.
 * Recognises "name qty x price amount", "name qty @ price amount", "qty name amount" and "name amount" lines.
 */

const SKIP_LINE =
  /\b(sub\s*-?total|total|jumlah|grand|amount\s+due|cash|tunai|change|baki|balance|rounding|pembundaran|sst|gst|tax|cukai|service\s+charge|tel|phone|fax|date|tarikh|time|masa|invoice|resit|receipt|no\.?\s*resit|cashier|kasyier|thank|terima\s+kasih|www|http|reg|co\.?\s*no|ssm|visa|master|debit|credit|card|qty|description|item|price|harga|kuantiti|amaun|discount|diskaun)\b/i;

const SUPPLIER_HINT = /\b(sdn\.?\s*bhd|bhd|enterprise|ent\.?|trading|store|mart|supply|supplies|borong|kedai|pasar|market|plt|resources|food|industries|sdn)\b/i;

const NUM = String.raw`(\d{1,6}(?:[.,]\d{2}))`;

function toNumber(s: string): number {
  return Number(s.replace(/,(?=\d{2}$)/, ".").replace(/,/g, ""));
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function parseReceiptDate(text: string): string | null {
  const m = text.match(/\b(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})\b/);
  if (m) {
    const d = parseFlexibleDate(m[1]);
    if (d) return d;
  }
  const named = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b/);
  if (named) {
    const idx = MONTHS.findIndex((mo) => named[2].toLowerCase().startsWith(mo.toLowerCase()));
    if (idx >= 0) return `${named[3]}-${String(idx + 1).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  }
  return null;
}

export function parseReceiptTotal(lines: string[]): number | null {
  const candidates: { value: number; priority: number }[] = [];
  for (const line of lines) {
    const amounts = [...line.matchAll(/(\d{1,6}(?:[.,]\d{2}))/g)].map((m) => toNumber(m[1]));
    if (!amounts.length) continue;
    const value = amounts[amounts.length - 1];
    if (/\b(grand\s*total|jumlah\s*besar|net\s*total|amount\s*due|total\s*due|jumlah\s*perlu\s*dibayar)\b/i.test(line)) candidates.push({ value, priority: 3 });
    else if (/\b(sub\s*-?\s*total|jumlah\s*kecil)\b/i.test(line)) candidates.push({ value, priority: 1 });
    else if (/\b(total|jumlah)\b/i.test(line)) candidates.push({ value, priority: 2 });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.priority - a.priority || b.value - a.value);
  return candidates[0].value;
}

export function parseReceiptSupplier(lines: string[]): string | null {
  const head = lines.slice(0, 6);
  const hinted = head.find((l) => SUPPLIER_HINT.test(l) && /[a-z]{3}/i.test(l));
  if (hinted) return hinted.replace(/\s{2,}/g, " ").replace(/[^\w\s&().,'-]/g, "").trim().slice(0, 120);
  const first = head.find((l) => /[a-z]{3}/i.test(l) && !SKIP_LINE.test(l) && !/\d{3,}/.test(l));
  return first ? first.replace(/\s{2,}/g, " ").trim().slice(0, 120) : null;
}

export function parseReceiptLine(line: string): Omit<ReceiptItem, "matched_product_id"> | null {
  const l = line.replace(/\s+/g, " ").replace(/^rm\s*/i, "").trim();
  if (!/[a-z]{2}/i.test(l) || SKIP_LINE.test(l)) return null;
  let m: RegExpMatchArray | null;

  // "Beras 10kg 2 x 32.00 64.00" / "Ayam 5 @ 9.50 47.50"
  m = l.match(new RegExp(String.raw`^(.+?)\s+(\d{1,5}(?:\.\d+)?)\s*(?:x|×|@|\*)\s*(?:rm\s*)?${NUM}(?:\s+(?:rm\s*)?${NUM})?\s*$`, "i"));
  if (m) {
    const qty = Number(m[2]);
    const unit = toNumber(m[3]);
    const total = m[4] ? toNumber(m[4]) : round2(qty * unit);
    return { name: clean(m[1]), quantity: qty, unit_price: unit, line_total: total };
  }
  // "2 Minyak Masak 5L 28.90" (qty first, line total last)
  m = l.match(new RegExp(String.raw`^(\d{1,4})\s+(?:x\s+)?(.+?)\s+(?:rm\s*)?${NUM}\s*$`, "i"));
  if (m && /[a-z]/i.test(m[2])) {
    const qty = Number(m[1]);
    const total = toNumber(m[3]);
    return { name: clean(m[2]), quantity: qty, unit_price: round2(total / qty), line_total: total };
  }
  // "Gula Pasir 1kg 3 9.60" (name, qty, line total)
  m = l.match(new RegExp(String.raw`^(.+?[a-z].*?)\s+(\d{1,4})\s+(?:rm\s*)?${NUM}\s*$`, "i"));
  if (m) {
    const qty = Number(m[2]);
    const total = toNumber(m[3]);
    return { name: clean(m[1]), quantity: qty, unit_price: round2(total / qty), line_total: total };
  }
  // "Tepung Gandum 4.20"
  m = l.match(new RegExp(String.raw`^(.+?[a-z].*?)\s+(?:rm\s*)?${NUM}\s*$`, "i"));
  if (m) {
    const total = toNumber(m[2]);
    return { name: clean(m[1]), quantity: 1, unit_price: total, line_total: total };
  }
  return null;
}

function clean(s: string): string {
  return s.replace(/^[\s\-*•.]+|[\s\-*•:.]+$/g, "").replace(/\s{2,}/g, " ").slice(0, 120);
}

export function extractReceiptRuleBased(text: string): ReceiptExtraction {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const supplier = parseReceiptSupplier(lines);
  const date = parseReceiptDate(text);
  const total = parseReceiptTotal(lines);
  const items: ReceiptItem[] = [];
  for (const line of lines) {
    if (supplier && line.includes(supplier)) continue;
    const item = parseReceiptLine(line);
    if (item) items.push({ ...item, matched_product_id: null });
  }
  const result: ReceiptExtraction = {
    type: "supplier_receipt",
    supplier_name: supplier,
    receipt_date: date,
    items,
    total_amount: total,
    overall_confidence: 0,
    missing_fields: [],
    warnings: [],
  };
  return finaliseReceipt(result);
}

/** Validates arithmetic, lists missing fields and computes confidence. Used for both rules and LLM output. */
export function finaliseReceipt(input: ReceiptExtraction): ReceiptExtraction {
  const r = structuredClone(input);
  const missing: string[] = [];
  const warnings: string[] = [];
  if (!r.supplier_name) missing.push("supplier_name");
  if (!r.receipt_date) missing.push("receipt_date");
  if (r.total_amount === null) missing.push("total_amount");
  if (!r.items.length) missing.push("items");
  const itemsTotal = round2(r.items.reduce((a, i) => a + (i.line_total ?? (i.unit_price ?? 0) * i.quantity), 0));
  let arithmetic = 0.5;
  if (r.total_amount !== null && r.items.length) {
    const diff = Math.abs(itemsTotal - r.total_amount);
    if (diff <= 0.05) arithmetic = 1;
    else {
      arithmetic = 0.3;
      warnings.push(`Item lines add up to RM ${itemsTotal.toFixed(2)} but the receipt total is RM ${r.total_amount.toFixed(2)}. Check the OCR text (tax, rounding or a missed line).`);
    }
  }
  if (r.total_amount === null && r.items.length) r.total_amount = itemsTotal;
  const fieldScore = (r.supplier_name ? 0.25 : 0) + (r.receipt_date ? 0.25 : 0) + (r.items.length ? 0.25 : 0) + (input.total_amount !== null ? 0.25 : 0);
  r.overall_confidence = Math.round((fieldScore * 0.6 + arithmetic * 0.4) * 100) / 100;
  r.missing_fields = missing;
  r.warnings = [...new Set([...r.warnings.filter((w) => !w.startsWith("Item lines add up")), ...warnings])];
  return r;
}

/** Links receipt lines to inventory products where possible. */
export function matchReceiptItems(r: ReceiptExtraction, catalog: MatchableProduct[]): ReceiptExtraction {
  return {
    ...r,
    items: r.items.map((i) => {
      const m = matchProduct(i.name, catalog);
      return { ...i, matched_product_id: m.status === "unmatched" ? null : m.productId, match_score: m.score, match_status: m.status };
    }),
  };
}

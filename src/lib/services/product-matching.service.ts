import type { MatchStatus } from "@/lib/domain/extraction";

export interface MatchableProduct {
  id: string;
  name: string;
  sku?: string;
  aliases?: string[];
}

export interface MatchCandidate {
  productId: string;
  name: string;
  score: number;
}

export interface MatchResult {
  productId: string | null;
  score: number;
  status: MatchStatus;
  candidates: MatchCandidate[];
}

export const AUTO_MATCH_THRESHOLD = 0.75;
export const SUGGEST_THRESHOLD = 0.5;
const AMBIGUITY_MARGIN = 0.04;

/** English → Malay canonical tokens so "iced tea" ~ "teh ais", "mineral water" ~ "air mineral". */
const SYNONYMS: Record<string, string> = {
  tea: "teh",
  ice: "ais",
  iced: "ais",
  water: "air",
  chicken: "ayam",
  rice: "nasi",
  fried: "goreng",
  noodle: "mee",
  mi: "mee",
  egg: "telur",
  beef: "daging",
  fish: "ikan",
  coke: "coca cola",
  cola: "cola",
  cocacola: "coca cola",
  milo: "milo",
  burgers: "burger",
  nasik: "nasi",
};

const STOP_TOKENS = new Set(["the", "a", "an", "of", "and", "set", "special", "biasa", "pcs", "pc", "bungkus", "cup", "can", "tin", "botol", "bottle"]);

function singular(token: string): string {
  if (token.length > 3 && token.endsWith("es") && /(ches|shes|xes|oes)$/.test(token)) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

export function normalizeName(input: string): string {
  return tokenize(input).join(" ");
}

export function tokenize(input: string): string[] {
  const base = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (const raw of base) {
    const syn = SYNONYMS[raw] ?? SYNONYMS[singular(raw)] ?? singular(raw);
    out.push(...syn.split(" "));
  }
  return out;
}

function significant(tokens: string[]): string[] {
  const filtered = tokens.filter((t) => !STOP_TOKENS.has(t));
  return filtered.length ? filtered : tokens;
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const str = s.replace(/\s+/g, " ");
  for (let i = 0; i < str.length - 1; i++) {
    const bg = str.slice(i, i + 2);
    m.set(bg, (m.get(bg) ?? 0) + 1);
  }
  return m;
}

/** Sørensen–Dice coefficient on character bigrams (0..1). */
export function diceCoefficient(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  for (const [k, v] of A) inter += Math.min(v, B.get(k) ?? 0);
  return (2 * inter) / (a.length - 1 + (b.length - 1));
}

/** Similarity between a free-text phrase and one product label (name, alias or SKU). */
export function scoreLabel(query: string, label: string): number {
  const q = significant(tokenize(query));
  const l = significant(tokenize(label));
  if (!q.length || !l.length) return 0;
  const qs = q.join(" ");
  const ls = l.join(" ");
  if (qs === ls) return 1;

  const qSet = new Set(q);
  const lSet = new Set(l);
  const inter = [...qSet].filter((t) => lSet.has(t)).length;
  const union = new Set([...qSet, ...lSet]).size;

  let score = 0;
  if (inter > 0 && inter === qSet.size) {
    // Query is a less specific form of the label ("burger" ⊂ "burger special").
    score = 0.75 + 0.2 * (inter / union);
  } else if (inter > 0 && inter === lSet.size) {
    // Label ⊂ query. Extra words that carry meaning ("nasi lemak *rendang*") make it only a suggestion;
    // size/unit tokens with digits ("320ml", "5kg") are ignored.
    const extra = [...qSet].filter((t) => !lSet.has(t) && !/\d/.test(t));
    score = extra.length ? 0.6 + 0.1 * (inter / union) : 0.75 + 0.2 * (inter / union);
  }
  const dice = diceCoefficient(qs, ls);
  score = Math.max(score, dice * 0.92, (inter / union) * 0.7);
  return Math.min(1, score);
}

export function scoreProduct(query: string, product: MatchableProduct): number {
  const labels = [product.name, ...(product.aliases ?? [])];
  let best = 0;
  for (const label of labels) best = Math.max(best, scoreLabel(query, label));
  if (product.sku && query.trim().toLowerCase() === product.sku.toLowerCase()) best = 1;
  return best;
}

/**
 * Matches a phrase against the catalogue.
 * - ≥ 0.75 and clearly ahead of the runner-up → "matched"
 * - ≥ 0.5 → "suggested" (user should confirm)
 * - otherwise → "unmatched" (user must pick a product)
 */
export function matchProduct(query: string, products: MatchableProduct[], limit = 3): MatchResult {
  const scored = products
    .map((p) => ({ productId: p.id, name: p.name, score: Math.round(scoreProduct(query, p) * 1000) / 1000 }))
    .filter((c) => c.score > 0.2)
    .sort((a, b) => b.score - a.score);
  const candidates = scored.slice(0, limit);
  const top = candidates[0];
  if (!top) return { productId: null, score: 0, status: "unmatched", candidates: [] };
  const second = candidates[1];
  const ambiguous = second !== undefined && top.score - second.score < AMBIGUITY_MARGIN && top.score < 1;

  if (top.score >= AUTO_MATCH_THRESHOLD && !ambiguous) {
    return { productId: top.productId, score: top.score, status: "matched", candidates };
  }
  if (top.score >= SUGGEST_THRESHOLD) {
    return { productId: top.productId, score: top.score, status: "suggested", candidates };
  }
  return { productId: null, score: top.score, status: "unmatched", candidates };
}

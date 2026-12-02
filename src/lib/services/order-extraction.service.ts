import { addDays, dayOfWeek, isIsoDate, todayBusinessDate } from "@/lib/domain/dates";
import {
  type ExtractedOrderItem,
  type ExtractionSource,
  type LlmOrderExtraction,
  type OrderExtraction,
  zOrderExtraction,
} from "@/lib/domain/extraction";
import { matchProduct, normalizeName, type MatchableProduct } from "./product-matching.service";

/**
 * Deterministic, rule-based order extraction for English, Bahasa Melayu and mixed ("Manglish") messages.
 * Used when no LLM provider is configured, and as a safety net when the provider fails.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, dozen: 12,
  satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, lapan: 8, sembilan: 9, sepuluh: 10,
  sebelas: 11, sedozen: 12,
};

const UNIT_WORDS =
  "x|×|pcs?|pieces?|nos|units?|bungkus|bks|pek|packs?|packets?|cawan|cups?|gelas|glass(?:es)?|tins?|cans?|botol|bottles?|biji|keping|sets?|kotak|box(?:es)?|portions?|plates?|pinggan|ketul|kg|kilo";

const FILLER_PREFIX =
  /^(?:(?:hi|hello|hey|hai|salam|assalamualaikum|assalamualaikum\s*w\.?b\.?|boss|bos|kak|akak|abang|bang|sis|bro|dik|tuan|puan|encik|cik|good\s+(?:morning|afternoon|evening)|selamat\s+(?:pagi|petang|malam)|i\s+want\s+to\s+order|i\s+would\s+like\s+to\s+order|i'?d\s+like\s+to\s+order|i'?d\s+like|i\s+would\s+like|can\s+i\s+(?:order|get|have)|could\s+i\s+(?:order|get|have)|i\s+want|i\s+need|we\s+want|please|pls|plz|nak\s+order|saya\s+nak|saya\s+mahu|nak|mahu|nk|order|orders|ordered|ordering|untuk|bagi|give\s+me|get\s+me|also|plus|and|dan|lagi|another|tambah|with)\b[\s,!:.-]*)+/i;

const TRAILING_STOP =
  /\b(?:for|to|please|pls|plz|tomorrow|tmrw|tmr|today|tonight|esok|besok|lusa|untuk|deliver|delivery|hantar|at|on|by|before|ya|yaa|yeah|thanks|thank|tq|terima|ok|okay|je|sahaja|saja|only|sekali|each|setiap|per|pukul|jam|nanti|boleh|can|thx)\b.*$/i;

const DAY_NAMES: Record<string, number> = {
  sunday: 0, sun: 0, ahad: 0, monday: 1, mon: 1, isnin: 1, tuesday: 2, tue: 2, tues: 2, selasa: 2,
  wednesday: 3, wed: 3, rabu: 3, thursday: 4, thu: 4, thurs: 4, khamis: 4, friday: 5, fri: 5,
  jumaat: 5, saturday: 6, sat: 6, sabtu: 6,
};

const MONTH_NAMES: Record<string, number> = {
  jan: 1, january: 1, januari: 1, feb: 2, february: 2, februari: 2, mar: 3, march: 3, mac: 3,
  apr: 4, april: 4, may: 5, mei: 5, jun: 6, june: 6, jul: 7, july: 7, julai: 7, aug: 8, august: 8,
  ogos: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, okt: 10, oktober: 10, nov: 11,
  november: 11, dec: 12, december: 12, dis: 12, disember: 12,
};

const NAME_STOP = new Set([
  "ordered", "order", "orders", "wants", "want", "nak", "mahu", "would", "is", "has", "here", "from", "at",
  "please", "pls", "would", "like", "to", "and", "dan", "untuk", "needs", "need", "minta", "requested", "wanted",
  "say", "said", "kata", "ni", "this", "the", "for", "with", "will", "can", "deliver", "hantar",
]);

const GREETING_LINE =
  /^(hi|hello|hey|hai|salam|assalam|good|selamat|today|yesterday|online|typing|last seen|whatsapp|messages?|\d)/i;

export interface RuleExtractOptions {
  now: Date;
  source: ExtractionSource;
  catalog?: MatchableProduct[];
}

/** Replaces number words with digits: "five burgers" → "5 burgers", "dua belas" → "12". */
export function normalizeNumberWords(text: string): string {
  let out = text.replace(/\b(dua|tiga|empat|lima|enam|tujuh|lapan|sembilan)\s+belas\b/gi, (_, w: string) =>
    String(10 + NUMBER_WORDS[w.toLowerCase()]),
  );
  out = out.replace(/\bhalf\s+(?:a\s+)?dozen\b/gi, "6");
  out = out.replace(/\b(twenty|thirty|forty|fifty)[\s-](one|two|three|four|five|six|seven|eight|nine)\b/gi, (_, t: string, u: string) =>
    String(NUMBER_WORDS[t.toLowerCase()] + NUMBER_WORDS[u.toLowerCase()]),
  );
  out = out.replace(/\b([a-z]+)\b/gi, (word: string) => {
    const n = NUMBER_WORDS[word.toLowerCase()];
    return n !== undefined ? String(n) : word;
  });
  return out;
}

export function extractPhone(text: string): string | null {
  const m = text.match(/(?:\+?60[\s-]?|\b0)1[0-9][\s-]?\d{3,4}[\s-]?\d{3,4}/);
  if (!m) return null;
  return m[0].replace(/\s+/g, " ").trim();
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (["bin", "binti", "bt", "a/l", "a/p"].includes(w) ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

function takeNameWords(fragment: string): string | null {
  const words = fragment.replace(/[^\p{L}\s'/@.-]/gu, " ").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    if (NAME_STOP.has(w.toLowerCase()) || /\d/.test(w)) break;
    out.push(w.replace(/[.,]+$/, ""));
    if (out.length >= 4) break;
  }
  const name = out.join(" ").trim();
  return name.length >= 2 ? titleCase(name) : null;
}

export function extractCustomerName(text: string): { name: string | null; confidence: number } {
  const patterns: RegExp[] = [
    /\b(?:customer|cust|pelanggan|client)\s*(?:name)?\s*[:\-]?\s*([^\n,.]+)/i,
    /\b(?:name|nama)\s*[:\-]\s*([^\n,.]+)/i,
    /\b(?:this is|i am|i'm|im|saya|ini)\s+([^\n,.]+)/i,
    /\b(?:order (?:for|from)|untuk)\s+(?:mr\.?|mrs\.?|ms\.?|cik|encik|puan|tuan)\s+([^\n,.]+)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const name = takeNameWords(m[1]);
      if (name) return { name, confidence: 0.85 };
    }
  }
  const signOff = text.match(/(?:thanks|thank you|tq|terima kasih|regards)[,!.\s-]+([A-Z][a-zA-Z]+(?:\s[A-Z][a-zA-Z]+)?)\s*[.!]?\s*$/);
  if (signOff) return { name: titleCase(signOff[1]), confidence: 0.7 };

  // Chat screenshot header: first short line made of capitalised words.
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 3) {
    const first = lines[0].replace(/[<←‹].*$/, "").trim();
    if (
      /^[A-Z][\p{L}'.]*(?:\s+(?:bin|binti|bt|[A-Z][\p{L}'.]*)){0,3}$/u.test(first) &&
      !GREETING_LINE.test(first) &&
      first.length <= 40
    ) {
      return { name: first, confidence: 0.6 };
    }
  }
  return { name: null, confidence: 0 };
}

const ADDRESS_RE =
  /\b(?:deliver(?:y|ed)?\s+(?:to|at|ke)|send\s+to|ship\s+to|hantar\s+(?:ke|kat|di|pergi)|antar\s+ke|address\s*[:\-]|alamat\s*[:\-]?|location\s*[:\-]|lokasi\s*[:\-]?|drop\s*(?:off)?\s+(?:at|to))\s*([^\n]+)/i;

const ADDRESS_CUT =
  /\s*\b(?:tomorrow|tmrw|tmr|today|tonight|esok|besok|lusa|on|by|before|pukul|jam|pada|this|next|petang|pagi|malam|please|pls|tq|thanks|thank|around|sekitar|before)\b.*$/i;

export function extractAddress(text: string): { address: string | null; matched: string | null } {
  const m = text.match(ADDRESS_RE);
  if (m) {
    let addr = m[1];
    // Address lines may legitimately contain commas and numbers; stop at sentence end or time/date words.
    addr = addr.split(/(?<![A-Za-z]\.)\.(?:\s|$)|[!?]/)[0];
    addr = addr.replace(ADDRESS_CUT, "").replace(/[,.;:\s]+$/, "").trim();
    if (addr.length >= 2) {
      const end = m[0].indexOf(addr) + addr.length;
      return { address: addr, matched: m[0].slice(0, end) };
    }
  }
  if (/\b(self[\s-]?(?:pick\s?up|collect)|pickup|pick up|ambil sendiri|take away|tapau)\b/i.test(text)) {
    return { address: "Self pickup", matched: null };
  }
  return { address: null, matched: null };
}

export function extractDeliveryDate(text: string, now: Date): { date: string | null; time: string | null } {
  const today = todayBusinessDate(now);
  const t = text.toLowerCase();
  let date: string | null = null;

  const explicit = t.match(/\b(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?\b/);
  if (explicit && !/\d{3,}[/\-.]/.test(explicit[0])) {
    const d = Number(explicit[1]);
    const mo = Number(explicit[2]);
    let y = explicit[3] ? Number(explicit[3].length === 2 ? `20${explicit[3]}` : explicit[3]) : Number(today.slice(0, 4));
    let iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (isIsoDate(iso)) {
      if (!explicit[3] && iso < today) {
        y += 1;
        iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
      date = iso;
    }
  }
  if (!date) {
    const named = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b(?:\s+(\d{4}))?/);
    if (named && MONTH_NAMES[named[2]]) {
      let y = named[3] ? Number(named[3]) : Number(today.slice(0, 4));
      const mk = (yy: number) => `${yy}-${String(MONTH_NAMES[named[2]]).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
      let iso = mk(y);
      if (isIsoDate(iso)) {
        if (!named[3] && iso < today) iso = mk(++y);
        date = iso;
      }
    }
  }
  if (!date) {
    if (/\b(day after tomorrow|lusa)\b/.test(t)) date = addDays(today, 2);
    else if (/\b(tomorrow|tmrw|tmr|esok|besok)\b/.test(t)) date = addDays(today, 1);
    else if (/\b(today|tonight|hari ini|harini|malam ni|petang ni|tengahari ni)\b/.test(t)) date = today;
    else {
      const wd = t.match(/\b(?:on|this|next|hari|by)?\s*(sunday|monday|tuesday|wednesday|thursday|friday|saturday|ahad|isnin|selasa|rabu|khamis|jumaat|sabtu)\b/);
      if (wd) {
        const target = DAY_NAMES[wd[1]];
        let diff = (target - dayOfWeek(today) + 7) % 7;
        if (diff === 0) diff = 7;
        date = addDays(today, diff);
      }
    }
  }

  const tm =
    text.match(/\b(?:at|by|before|around|pukul|jam|pkl)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|pagi|petang|tengahari|malam)?)/i) ??
    text.match(/\b(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm))\b/i);
  const time = tm ? tm[1].trim() : null;
  return { date, time };
}

const NOTE_RE =
  /\b(less|kurang|without|tanpa|extra|tambah sambal|lebih|asingkan|separate|note|nota|remark|tak nak|taknak|jangan|don'?t|dont|no (?:ice|sugar|onion|chilli|chili|sambal|spicy|egg|telur|bawang|nuts)|cod|cash on delivery|bank in|transfer|duitnow|spicy|pedas|manis|sweet|halal|birthday|hadiah|gift)\b/i;

interface RawItem {
  name: string;
  quantity: number | null;
  unitPrice: number | null;
  explicitQty: boolean;
}

function cleanItemName(raw: string): string {
  let s = raw.replace(/[()]/g, " ");
  s = s.replace(FILLER_PREFIX, "");
  s = s.replace(TRAILING_STOP, "");
  s = s.replace(new RegExp(`^(?:${UNIT_WORDS})\\b\\s*`, "i"), "");
  s = s.replace(/^(?:of|the)\s+/i, "");
  s = s.replace(/[\s,.:;!?\-–]+$/g, "").replace(/^[\s,.:;!?\-–*•]+/g, "");
  s = s.replace(/\s+/g, " ").trim();
  const words = s.split(" ");
  if (words.length > 6) s = words.slice(0, 6).join(" ");
  return s;
}

function parsePrice(segment: string, qty: number | null): number | null {
  const each = segment.match(/(?:@\s*(?:rm)?|rm\s*)(\d+(?:[.,]\d{1,2})?)\s*(each|setiap|per|\/\s*(?:pc|unit|each|satu)|sebiji|seunit|satu)?/i);
  if (!each) return null;
  const value = Number(each[1].replace(",", "."));
  if (!Number.isFinite(value)) return null;
  const isUnit = segment.includes("@") || Boolean(each[2]);
  if (isUnit || !qty || qty <= 1) return value;
  return Math.round((value / qty) * 100) / 100;
}

function splitSegments(text: string): string[] {
  return text
    .split(/\n|;|,(?!\d)|\.(?=\s|$)|\s+(?:and|dan|dengan|&|n|plus|also|lagi|\+)\s+|\s+\+\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

const QTY_FIRST = new RegExp(
  `(\\d{1,4})\\s*(?:${UNIT_WORDS})?\\s*(?:of\\s+)?([a-z][a-z\\s'()\\-]*[a-z)])`,
  "i",
);
const QTY_AFTER = new RegExp(`^([a-z][a-z\\s'()\\-]*?[a-z)])\\s*(?:x|×|-|:|=)?\\s*(\\d{1,4})\\s*(?:${UNIT_WORDS})?\\s*$`, "i");

function segmentToItem(segment: string, catalog: MatchableProduct[]): RawItem | null {
  const priceless = segment.replace(/(?:@\s*(?:rm)?|rm\s*)\d+(?:[.,]\d{1,2})?\s*(?:each|setiap|per|\/\s*\w+)?/gi, " ").trim();
  const withoutFiller = priceless.replace(FILLER_PREFIX, "").trim();

  // Pattern: "Nasi Lemak Ayam x2", "teh ais - 3", "mee goreng 2 bungkus"
  const after = withoutFiller.replace(TRAILING_STOP, "").trim().match(QTY_AFTER);
  if (after && !/^\d/.test(withoutFiller)) {
    const name = cleanItemName(after[1]);
    const qty = Number(after[2]);
    if (name && qty > 0) return { name, quantity: qty, unitPrice: parsePrice(segment, qty), explicitQty: true };
  }

  // Pattern: "3 nasi lemak ayam", "2x teh ais", "5 burgers"
  const first = withoutFiller.match(QTY_FIRST);
  if (first) {
    const qty = Number(first[1]);
    const name = cleanItemName(first[2]);
    if (name && qty > 0 && !/^(am|pm|pagi|petang|malam|hari|days?|minit|minutes?|jam|hours?|ringgit|sen)\b/i.test(name)) {
      return { name, quantity: qty, unitPrice: parsePrice(segment, qty), explicitQty: true };
    }
  }

  // No explicit quantity: accept only when it clearly names a catalogue product.
  const bare = cleanItemName(withoutFiller);
  if (bare && catalog.length) {
    const best = matchProduct(bare, catalog);
    if (best.status === "matched" && best.score >= 0.8) {
      return { name: bare, quantity: 1, unitPrice: parsePrice(segment, 1), explicitQty: false };
    }
  }
  return null;
}

/** Rule-based extraction (no LLM). Produces the common schema without product matching applied. */
export function extractOrderRuleBased(text: string, opts: RuleExtractOptions): OrderExtraction {
  const catalog = opts.catalog ?? [];
  const original = text.slice(0, 6000);
  const phone = extractPhone(original);
  const { name, confidence: nameConf } = extractCustomerName(original);
  const { address, matched: addressPhrase } = extractAddress(original);
  const { date, time } = extractDeliveryDate(original, opts.now);

  // Remove fields already consumed so they are not parsed as items.
  let working = original;
  if (phone) working = working.replace(phone, " ");
  if (addressPhrase) working = working.replace(addressPhrase, "\n");
  working = working.replace(/\b(?:customer|cust|pelanggan|client|name|nama)\s*[:\-]?\s*[A-Za-z]+(?:\s+(?:bin|binti)\s+[A-Za-z]+)?/gi, "\n");
  working = working.replace(/\b\d{1,2}[/\-.]\d{1,2}(?:[/\-.]\d{2,4})?\b/g, " ");
  working = working.replace(/\b(?:at|by|before|around|pukul|jam|pkl)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|pagi|petang|tengahari|malam)?/gi, " ");
  working = working.replace(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b/gi, " ");
  working = working.replace(/\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|mei|jun|jul|aug|ogos|sep|oct|okt|nov|dec|dis)[a-z]*\b/gi, " ");
  if (name && nameConf >= 0.6) {
    const firstLine = working.split("\n")[0]?.trim();
    if (firstLine === name) working = working.slice(working.indexOf("\n") + 1);
  }
  working = normalizeNumberWords(working);
  // "a burger" / "an apple juice" → quantity 1 (kept only if it matches the catalogue).
  working = working.replace(/\b(?:a|an|se)\s+(?=[a-z])/gi, "1 ");

  const rawItems: RawItem[] = [];
  const noteParts: string[] = [];
  for (const segment of splitSegments(working)) {
    const item = segmentToItem(segment, catalog);
    if (item) {
      // "teh ais kurang manis" → item "teh ais" + note "Teh ais: kurang manis"
      const noteAt = item.name.search(NOTE_RE);
      if (noteAt > 0) {
        const note = item.name.slice(noteAt).trim();
        item.name = item.name.slice(0, noteAt).trim();
        noteParts.push(`${titleCase(item.name)}: ${note}`);
      }
      // Implied "1" from "a/an" must match the catalogue to avoid false positives.
      if (/^\s*1\s/.test(segment) && /\b(?:a|an)\s/i.test(original) && catalog.length) {
        const m = matchProduct(item.name, catalog);
        if (m.status === "unmatched") continue;
      }
      rawItems.push(item);
    } else if (NOTE_RE.test(segment)) {
      noteParts.push(segment.replace(/^[\s,.-]+/, "").trim());
    }
  }

  // Merge duplicates by normalised name.
  const merged = new Map<string, RawItem>();
  for (const it of rawItems) {
    const key = normalizeName(it.name);
    const prev = merged.get(key);
    if (prev) {
      prev.quantity = (prev.quantity ?? 0) + (it.quantity ?? 0);
      prev.unitPrice = prev.unitPrice ?? it.unitPrice;
    } else merged.set(key, { ...it });
  }

  const items: ExtractedOrderItem[] = [...merged.values()].map((it) => ({
    product_name: titleCase(it.name),
    quantity: it.quantity,
    unit_price: it.unitPrice,
    matched_product_id: null,
    confidence: it.explicitQty ? 0.9 : 0.6,
    quantity_assumed: !it.explicitQty,
  }));

  if (time) noteParts.unshift(`Delivery time: ${time}`);
  if (address === "Self pickup") noteParts.push("Customer will self-pickup");

  const result: OrderExtraction = {
    type: items.length ? "customer_order" : "unknown",
    customer: { name, phone, address: address === "Self pickup" ? null : address },
    items,
    delivery_date: date,
    notes: [...new Set(noteParts)].join("; ").slice(0, 1000),
    source: opts.source,
    overall_confidence: 0,
    missing_fields: [],
    warnings: [],
  };
  if (!items.length) result.warnings.push("No products with quantities were found. Add items manually.");
  if (items.some((i) => i.quantity_assumed)) result.warnings.push("Some quantities were not stated and were assumed to be 1.");
  return result;
}

/** Converts validated LLM output into the common schema. */
export function fromLlmExtraction(llm: LlmOrderExtraction, source: ExtractionSource): OrderExtraction {
  return zOrderExtraction.parse({
    type: llm.type,
    customer: llm.customer,
    items: llm.items.map((i) => ({ ...i, matched_product_id: null, quantity_assumed: i.quantity === null })),
    delivery_date: llm.delivery_date && isIsoDate(llm.delivery_date) ? llm.delivery_date : null,
    notes: llm.notes ?? "",
    source,
    overall_confidence: llm.overall_confidence,
    missing_fields: [],
    warnings: [],
  });
}

export interface CatalogProduct extends MatchableProduct {
  priceSen: number;
}

/**
 * Applies product matching, fills missing quantities/prices, computes per-item and overall confidence,
 * and lists missing fields. Always runs in application code, regardless of the extraction engine.
 */
export function enrichOrderExtraction(input: OrderExtraction, catalog: CatalogProduct[]): OrderExtraction {
  const result: OrderExtraction = structuredClone(input);
  result.items = result.items.map((item) => {
    const match = matchProduct(item.product_name, catalog);
    const quantity = item.quantity ?? 1;
    const product = match.productId ? catalog.find((p) => p.id === match.productId) : undefined;
    const matchFactor = match.status === "matched" ? match.score : match.status === "suggested" ? match.score * 0.8 : 0.3;
    return {
      ...item,
      quantity,
      quantity_assumed: item.quantity_assumed || item.quantity === null,
      unit_price: item.unit_price ?? (product ? product.priceSen / 100 : null),
      matched_product_id: match.status === "unmatched" ? null : match.productId,
      match_status: match.status,
      match_score: match.score,
      candidates: match.candidates.map((c) => ({ product_id: c.productId, name: c.name, score: c.score })),
      confidence: Math.round(Math.min(1, item.confidence * matchFactor) * 100) / 100,
    };
  });

  const missing: string[] = [];
  if (!result.customer.name) missing.push("customer.name");
  if (!result.customer.phone) missing.push("customer.phone");
  if (!result.customer.address) missing.push("customer.address");
  if (!result.delivery_date) missing.push("delivery_date");
  if (!result.items.length) missing.push("items");
  result.items.forEach((it, idx) => {
    if (!it.matched_product_id) missing.push(`items[${idx}].product`);
    if (it.quantity_assumed) missing.push(`items[${idx}].quantity`);
  });
  result.missing_fields = missing;

  const unmatched = result.items.filter((i) => i.match_status === "unmatched");
  const suggested = result.items.filter((i) => i.match_status === "suggested");
  const warnings = result.warnings.filter((w) => !w.startsWith("Unknown product") && !w.startsWith("Please confirm"));
  if (unmatched.length) warnings.push(`Unknown product(s): ${unmatched.map((i) => `"${i.product_name}"`).join(", ")}. Select a product manually.`);
  if (suggested.length) warnings.push(`Please confirm the suggested match for ${suggested.map((i) => `"${i.product_name}"`).join(", ")}.`);
  result.warnings = warnings;

  const itemConf = result.items.length ? result.items.reduce((a, i) => a + i.confidence, 0) / result.items.length : 0;
  const fieldConf =
    (result.customer.name ? 0.4 : 0) + (result.customer.phone || result.customer.address ? 0.3 : 0) + (result.delivery_date ? 0.3 : 0);
  const base = result.items.length ? itemConf * 0.8 + fieldConf * 0.2 : 0.1;
  // When the LLM supplied its own overall confidence, never report higher than the evidence supports.
  const overall = input.overall_confidence > 0 ? Math.min(base, input.overall_confidence) : base;
  result.overall_confidence = Math.round(overall * 100) / 100;
  return result;
}

import { describe, expect, it } from "vitest";
import { zOrderExtraction } from "@/lib/domain/extraction";
import { enrichOrderExtraction, extractOrderRuleBased, normalizeNumberWords } from "../order-extraction.service";
import { extractReceiptRuleBased, matchReceiptItems } from "../receipt-extraction.service";

const NOW = new Date("2026-12-02T04:00:00Z");
const catalog = [
  { id: "nla", name: "Nasi Lemak Ayam", priceSen: 950, aliases: [] },
  { id: "tea", name: "Teh Ais", priceSen: 300, aliases: ["iced tea"] },
  { id: "bgs", name: "Burger Special", priceSen: 890, aliases: [] },
  { id: "ccl", name: "Coca-Cola (Can)", priceSen: 280, aliases: ["coke"] },
  { id: "mnw", name: "Mineral Water", priceSen: 150, aliases: ["air mineral"] },
];
const run = (text: string) => enrichOrderExtraction(extractOrderRuleBased(text, { now: NOW, source: "paste", catalog }), catalog);

describe("order extraction (rule-based)", () => {
  it("extracts items, quantities, date and address from an English message", () => {
    const r = run("Hi, I want to order 3 nasi lemak ayam and 2 teh ais for tomorrow. Deliver to Kajang.");
    expect(r.type).toBe("customer_order");
    expect(r.items.map((i) => [i.matched_product_id, i.quantity])).toEqual([
      ["nla", 3],
      ["tea", 2],
    ]);
    expect(r.delivery_date).toBe("2026-12-03");
    expect(r.customer.address).toBe("Kajang");
    expect(r.items[0].unit_price).toBe(9.5); // filled from catalogue, not invented
    expect(() => zOrderExtraction.parse(r)).not.toThrow();
  });

  it("understands number words and customer names from voice transcripts", () => {
    const r = run("Customer Ahmad ordered five burgers and three Coca-Cola. Please create the order.");
    expect(r.customer.name).toBe("Ahmad");
    expect(r.items.map((i) => [i.matched_product_id, i.quantity])).toEqual([
      ["bgs", 5],
      ["ccl", 3],
    ]);
  });

  it("handles Bahasa Melayu, phone numbers and screenshot layout", () => {
    const r = run("Aisyah Rahman\n+60 12-345 6789\nSalam kak, nak order:\n2x Nasi Lemak Ayam\ndua air mineral\nHantar ke Bangi esok pukul 12");
    expect(r.customer.name).toBe("Aisyah Rahman");
    expect(r.customer.phone).toBe("+60 12-345 6789");
    expect(r.customer.address).toBe("Bangi");
    expect(r.delivery_date).toBe("2026-12-03");
    expect(r.items.find((i) => i.matched_product_id === "mnw")?.quantity).toBe(2);
  });

  it("flags unknown products for manual selection instead of guessing", () => {
    const r = run("2 roti john and 1 teh ais");
    const roti = r.items.find((i) => i.product_name.toLowerCase().includes("roti"));
    expect(roti?.matched_product_id).toBeNull();
    expect(roti?.match_status).toBe("unmatched");
    expect(r.warnings.join(" ")).toMatch(/Unknown product/);
    expect(r.missing_fields).toContain("items[0].product");
  });

  it("returns type unknown with a warning when there are no items", () => {
    const r = run("Hello, are you open today?");
    expect(r.type).toBe("unknown");
    expect(r.items).toHaveLength(0);
    expect(r.overall_confidence).toBeLessThan(0.5);
  });

  it("normalises number words", () => {
    expect(normalizeNumberWords("dua belas teh, five burgers")).toBe("12 teh, 5 burgers");
  });
});

describe("receipt extraction", () => {
  const text = `PASAR BORONG SELAYANG SDN BHD
Date: 28/11/2026
Coca-Cola 320ml 48 x 1.45 69.60
Mineral Water 24 @ 0.50 12.00
TOTAL RM 81.60
CASH RM 100.00`;
  it("extracts supplier, date, lines and total, and validates arithmetic", () => {
    const r = matchReceiptItems(extractReceiptRuleBased(text), catalog);
    expect(r.supplier_name).toBe("PASAR BORONG SELAYANG SDN BHD");
    expect(r.receipt_date).toBe("2026-11-28");
    expect(r.total_amount).toBe(81.6);
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({ quantity: 48, unit_price: 1.45, line_total: 69.6, matched_product_id: "ccl" });
    expect(r.warnings).toHaveLength(0);
  });
  it("warns when lines do not add up to the total", () => {
    const r = extractReceiptRuleBased(text.replace("81.60", "90.00"));
    expect(r.warnings.join(" ")).toMatch(/add up/);
  });
});

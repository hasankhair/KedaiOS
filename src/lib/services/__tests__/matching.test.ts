import { describe, expect, it } from "vitest";
import { matchProduct } from "../product-matching.service";

const products = [
  { id: "nla", name: "Nasi Lemak Ayam" },
  { id: "nlb", name: "Nasi Lemak Biasa" },
  { id: "tea", name: "Teh Ais", aliases: ["iced tea"] },
  { id: "bgs", name: "Burger Special" },
  { id: "bga", name: "Burger Ayam" },
  { id: "mnw", name: "Mineral Water" },
];

describe("product matching", () => {
  it("matches exact names and plurals", () => {
    expect(matchProduct("Nasi Lemak Ayam", products)).toMatchObject({ productId: "nla", status: "matched", score: 1 });
    expect(matchProduct("burgers", products)).toMatchObject({ productId: "bgs", status: "matched" });
  });
  it("uses aliases and English↔Malay synonyms", () => {
    expect(matchProduct("iced tea", products).productId).toBe("tea");
    expect(matchProduct("air mineral", products).productId).toBe("mnw");
  });
  it("tolerates typos", () => {
    const r = matchProduct("nasik lemak ayam", products);
    expect(r.productId).toBe("nla");
    expect(r.status).not.toBe("unmatched");
  });
  it("marks unrelated items as unmatched", () => {
    expect(matchProduct("roti john", products)).toMatchObject({ productId: null, status: "unmatched" });
  });
  it("does not auto-match ambiguous phrases", () => {
    const r = matchProduct("nasi lemak telur", products);
    expect(r.status).not.toBe("matched");
  });
});

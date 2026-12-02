import { describe, expect, it } from "vitest";
import { BusinessError } from "@/lib/domain/errors";
import { inventoryValuation, updateStock, weightedAverageCost, applyMovement } from "../inventory.service";
import { createOrder, deleteOrder, findPossibleDuplicates, transitionOrder, updateOrder } from "../order.service";
import { transact } from "../transaction";
import { createInventoryPurchase, deleteExpense } from "../expense.service";
import { orderInput, setup } from "./helpers";

const stockOf = (db: ReturnType<typeof setup>["db"], id: string) => db.products.find((p) => p.id === id)!.stock;

describe("inventory deduction", () => {
  it("does not touch stock for draft or pending orders", () => {
    const { db, ctx, ids } = setup();
    createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 3, unitPriceSen: 950 }]), "draft");
    createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 3, unitPriceSen: 950 }]), "pending");
    expect(stockOf(db, ids.nla)).toBe(20);
    expect(db.movements.filter((m) => m.type === "sale")).toHaveLength(0);
  });

  it("deducts stock exactly once on confirmation and snapshots cost", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 3, unitPriceSen: 950 }]));
    transitionOrder(db, ctx, o.id, "confirmed");
    expect(stockOf(db, ids.nla)).toBe(17);
    expect(o.items[0].unitCostSen).toBe(420);
    transitionOrder(db, ctx, o.id, "processing");
    transitionOrder(db, ctx, o.id, "completed");
    expect(stockOf(db, ids.nla)).toBe(17);
    expect(db.movements.filter((m) => m.type === "sale" && m.referenceId === o.id)).toHaveLength(1);
  });

  it("refuses confirmation when stock is insufficient or items are unmatched", () => {
    const { db, ctx, ids } = setup();
    const big = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 99, unitPriceSen: 950 }]));
    expect(() => transitionOrder(db, ctx, big.id, "confirmed")).toThrow(/Not enough|in stock/);
    const unknown = createOrder(db, ctx, orderInput([{ productId: null, name: "Roti John", quantity: 1, unitPriceSen: 600 }]));
    expect(() => transitionOrder(db, ctx, unknown.id, "confirmed")).toThrow(BusinessError);
    expect(stockOf(db, ids.nla)).toBe(20);
  });

  it("is atomic: a failing multi-line confirmation changes nothing", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([
      { productId: ids.tea, name: "Tea", quantity: 5, unitPriceSen: 300 },
      { productId: ids.nla, name: "NLA", quantity: 50, unitPriceSen: 950 },
    ]));
    expect(() => transact(db, (d) => transitionOrder(d, ctx, o.id, "confirmed"))).toThrow();
    expect(stockOf(db, ids.tea)).toBe(50);
    expect(db.orders[0].status).toBe("pending");
  });

  it("blocks invalid transitions and item edits after confirmation", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 1, unitPriceSen: 950 }]));
    expect(() => transitionOrder(db, ctx, o.id, "completed")).toThrow(/Cannot change/);
    transitionOrder(db, ctx, o.id, "confirmed");
    expect(() => updateOrder(db, ctx, o.id, orderInput([{ productId: ids.nla, name: "NLA", quantity: 5, unitPriceSen: 950 }]))).toThrow(/locked/);
    expect(() => deleteOrder(db, ctx, o.id)).toThrow(/Only draft/);
  });
});

describe("cancellation reversal", () => {
  it("restores stock exactly once when a confirmed order is cancelled", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 4, unitPriceSen: 950 }]));
    transitionOrder(db, ctx, o.id, "confirmed");
    transitionOrder(db, ctx, o.id, "cancelled");
    expect(stockOf(db, ids.nla)).toBe(20);
    expect(db.movements.filter((m) => m.type === "cancellation_reversal")).toHaveLength(1);
    // Cancelling again is a no-op (same status) and cannot reverse twice.
    transitionOrder(db, ctx, o.id, "cancelled");
    expect(stockOf(db, ids.nla)).toBe(20);
    expect(() => transitionOrder(db, ctx, o.id, "confirmed")).toThrow();
  });

  it("does not create reversals for orders that never deducted stock", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 4, unitPriceSen: 950 }]));
    transitionOrder(db, ctx, o.id, "cancelled");
    expect(stockOf(db, ids.nla)).toBe(20);
    expect(db.movements.filter((m) => m.referenceId === o.id)).toHaveLength(0);
  });

  it("does not allow cancelling a completed order", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 1, unitPriceSen: 950 }]));
    transitionOrder(db, ctx, o.id, "confirmed");
    transitionOrder(db, ctx, o.id, "completed");
    expect(() => transitionOrder(db, ctx, o.id, "cancelled")).toThrow();
  });
});

describe("duplicate stock movement prevention", () => {
  it("ignores a repeated idempotency key", () => {
    const { db, ctx, ids } = setup();
    const input = { productId: ids.tea, type: "adjustment" as const, quantity: -2, referenceType: "manual" as const, idempotencyKey: "k1" };
    expect(applyMovement(db, ctx, input).applied).toBe(true);
    expect(applyMovement(db, ctx, input).applied).toBe(false);
    expect(stockOf(db, ids.tea)).toBe(48);
  });
  it("invariant check rejects snapshots containing duplicate keys", () => {
    const { db, ctx, ids } = setup();
    applyMovement(db, ctx, { productId: ids.tea, type: "adjustment", quantity: 1, referenceType: "manual", idempotencyKey: "dup" });
    expect(() => transact(db, (d) => void d.movements.push({ ...d.movements.at(-1)!, id: "x" }))).toThrow(/Duplicate stock movement/);
  });
  it("prevents negative stock from manual adjustments", () => {
    const { db, ctx, ids } = setup();
    expect(() => updateStock(db, ctx, { productId: ids.tea, type: "adjustment", mode: "remove", quantity: 51, unitCostSen: null, note: "" })).toThrow();
  });
  it("creates a low-stock notification when crossing the minimum", () => {
    const { db, ctx, ids } = setup();
    updateStock(db, ctx, { productId: ids.nla, type: "adjustment", mode: "set", quantity: 4, unitCostSen: null, note: "count" });
    expect(db.notifications.some((n) => n.productId === ids.nla && n.type === "low_stock")).toBe(true);
  });
});

describe("duplicate order warnings", () => {
  it("detects the same customer ordering the same items within 48h", () => {
    const { db, ctx, ids } = setup();
    const input = orderInput([{ productId: ids.nla, name: "NLA", quantity: 2, unitPriceSen: 950 }]);
    createOrder(db, ctx, input);
    expect(findPossibleDuplicates(db, input, ctx.now)).toHaveLength(1);
    expect(findPossibleDuplicates(db, { ...input, customer: { name: "Mei Ling", phone: "016-111 2222", address: "" } }, ctx.now)).toHaveLength(0);
  });
});

describe("inventory purchases & valuation", () => {
  it("updates stock and weighted-average cost, and can be deleted while stock remains", () => {
    const { db, ctx, ids } = setup();
    const exp = createInventoryPurchase(db, ctx, { supplierName: "Borong", date: "2026-12-01", description: "", receiptImage: null, notes: "", items: [{ productId: ids.nla, quantity: 20, unitCostSen: 500 }] });
    expect(stockOf(db, ids.nla)).toBe(40);
    expect(db.products.find((p) => p.id === ids.nla)!.costSen).toBe(460);
    expect(exp.kind).toBe("inventory_purchase");
    expect(exp.amountSen).toBe(10000);
    deleteExpense(db, ctx, exp.id);
    expect(stockOf(db, ids.nla)).toBe(20);
  });
  it("weighted average handles unknown or zero previous stock", () => {
    expect(weightedAverageCost(0, 400, 10, 500)).toBe(500);
    expect(weightedAverageCost(10, null, 10, 500)).toBe(500);
    expect(weightedAverageCost(10, 400, 10, 500)).toBe(450);
  });
  it("valuation excludes products with unknown cost instead of valuing them at zero", () => {
    const { db } = setup();
    const v = inventoryValuation(db.products);
    expect(v.totalSen).toBe(20 * 420 + 50 * 90);
    expect(v.unvaluedProducts.map((p) => p.sku)).toEqual(["KLP-001"]);
    expect(v.unitsWithoutCost).toBe(10);
  });
});

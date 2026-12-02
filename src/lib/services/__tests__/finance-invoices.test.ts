import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { createDemoDatabase } from "@/lib/data/seed";
import { parseMoneyToSen, formatRM } from "@/lib/domain/money";
import { zDatabase } from "@/lib/domain/schemas";
import { createExpense, createInventoryPurchase } from "../expense.service";
import { profitAndLoss } from "../finance.service";
import { computeInvoiceTotals, generateInvoiceFromOrder, markInvoicePaid, paymentStatus, recordPayment, updateInvoice } from "../invoice.service";
import { createOrder, orderTotals, transitionOrder, zOrderInput } from "../order.service";
import { assertInvariants } from "../transaction";
import { NOW, orderInput, setup } from "./helpers";

const TODAY = { start: "2026-12-02", end: "2026-12-02" };

describe("invoice totals", () => {
  it("computes subtotal, discount, delivery and no tax by default", () => {
    expect(computeInvoiceTotals([{ quantity: 3, unitPriceSen: 950 }, { quantity: 2, unitPriceSen: 300 }], 150, 500, 0)).toMatchObject({
      subtotalSen: 3450,
      taxSen: 0,
      totalSen: 3450 - 150 + 500,
    });
  });
  it("applies tax only when configured, on subtotal minus discount", () => {
    expect(computeInvoiceTotals([{ quantity: 1, unitPriceSen: 10000 }], 1000, 500, 600)).toMatchObject({ taxSen: 540, totalSen: 9000 + 540 + 500 });
  });
  it("rejects a discount larger than the subtotal", () => {
    expect(() => computeInvoiceTotals([{ quantity: 1, unitPriceSen: 100 }], 200, 0, 0)).toThrow();
  });
  it("generates one invoice per order, tracks partial and full payment", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 2, unitPriceSen: 950 }], { deliveryChargeSen: 300 }));
    const { invoice, created } = generateInvoiceFromOrder(db, ctx, o.id);
    expect(created).toBe(true);
    expect(invoice.totalSen).toBe(orderTotals(o).totalSen);
    expect(invoice.number).toBe("INV-2026-0001");
    expect(generateInvoiceFromOrder(db, ctx, o.id).created).toBe(false);
    recordPayment(db, ctx, invoice.id, { amountSen: 1000, date: "2026-12-02", method: "cash", reference: "" });
    expect(paymentStatus(invoice)).toBe("partially_paid");
    expect(() => recordPayment(db, ctx, invoice.id, { amountSen: 5000, date: "2026-12-02", method: "cash", reference: "" })).toThrow(/exceeds/);
    expect(() => updateInvoice(db, ctx, invoice.id, { customer: invoice.customer, issueDate: invoice.issueDate, dueDate: invoice.dueDate, items: [{ productId: null, description: "x", quantity: 1, unitPriceSen: 500 }], discountSen: 0, deliveryChargeSen: 0, notes: "" })).toThrow(/already paid/);
    markInvoicePaid(db, ctx, invoice.id);
    expect(paymentStatus(invoice)).toBe("paid");
  });
  it("does not recognise revenue when an invoice is generated", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 2, unitPriceSen: 950 }]));
    generateInvoiceFromOrder(db, ctx, o.id);
    expect(profitAndLoss(db, TODAY).revenueSen).toBe(0);
  });
});

describe("profit calculations", () => {
  it("revenue is completed orders; COGS uses the confirmed cost snapshot", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([{ productId: ids.nla, name: "NLA", quantity: 3, unitPriceSen: 950 }], { discountSen: 50, deliveryChargeSen: 400 }));
    transitionOrder(db, ctx, o.id, "confirmed");
    expect(profitAndLoss(db, TODAY).revenueSen).toBe(0); // confirmed is not yet revenue
    transitionOrder(db, ctx, o.id, "completed");
    db.products.find((p) => p.id === ids.nla)!.costSen = 999; // later cost changes do not rewrite history
    const pl = profitAndLoss(db, TODAY);
    expect(pl.revenueSen).toBe(2850 - 50 + 400);
    expect(pl.cogsSen).toBe(3 * 420);
    expect(pl.grossProfitSen).toBe(3200 - 1260);
    expect(pl.isComplete).toBe(true);
  });

  it("marks profit incomplete when a sold product has no cost (never treated as zero silently)", () => {
    const { db, ctx, ids } = setup();
    const o = createOrder(db, ctx, orderInput([
      { productId: ids.kuih, name: "Kuih Lapis", quantity: 2, unitPriceSen: 1200 },
      { productId: ids.tea, name: "Teh Ais", quantity: 1, unitPriceSen: 300 },
    ]));
    transitionOrder(db, ctx, o.id, "confirmed");
    transitionOrder(db, ctx, o.id, "completed");
    const pl = profitAndLoss(db, TODAY);
    expect(pl.isComplete).toBe(false);
    expect(pl.missingCostLines).toBe(1);
    expect(pl.revenueWithoutCostSen).toBe(2400);
    expect(pl.productsWithoutCost).toEqual(["Kuih Lapis"]);
    expect(pl.cogsSen).toBe(90);
  });
});

describe("expense calculations", () => {
  it("counts operating expenses and excludes stock purchases (no double counting)", () => {
    const { db, ctx, ids } = setup();
    createExpense(db, ctx, { description: "Rent", category: "rent", amountSen: 90000, date: "2026-12-02", supplierName: "", receiptImage: null, notes: "" });
    createInventoryPurchase(db, ctx, { supplierName: "Borong", date: "2026-12-02", description: "", receiptImage: null, notes: "", items: [{ productId: ids.tea, quantity: 10, unitCostSen: 100 }] });
    const pl = profitAndLoss(db, TODAY);
    expect(pl.operatingExpensesSen).toBe(90000);
    expect(pl.stockPurchasesSen).toBe(1000);
    expect(pl.netProfitSen).toBe(-90000);
    expect(pl.expensesByCategory.inventory_purchases).toBe(1000);
  });
  it("rejects inventory purchases recorded as plain expenses", () => {
    const { db, ctx } = setup();
    expect(() => createExpense(db, ctx, { description: "Stock", category: "inventory_purchases", amountSen: 100, date: "2026-12-02", supplierName: "", receiptImage: null, notes: "" })).toThrow();
  });
});

describe("data validation", () => {
  it("rejects invalid order input", () => {
    expect(() => zOrderInput.parse(orderInput([]))).toThrow(ZodError);
    expect(() => zOrderInput.parse(orderInput([{ productId: null, name: "x", quantity: 0, unitPriceSen: 100 }]))).toThrow(ZodError);
    expect(() => zOrderInput.parse(orderInput([{ productId: null, name: "x", quantity: 1, unitPriceSen: -5 }]))).toThrow(ZodError);
  });
  it("parses Malaysian money input safely", () => {
    expect(parseMoneyToSen("RM 12.50")).toBe(1250);
    expect(parseMoneyToSen("1,234.00")).toBe(123400);
    expect(parseMoneyToSen("12,5")).toBe(1250);
    expect(parseMoneyToSen("abc")).toBeNull();
    expect(parseMoneyToSen("-3")).toBeNull();
    expect(formatRM(123450)).toBe("RM 1,234.50");
  });
});

describe("demo seed", () => {
  it("is valid, consistent and isolated to one business", () => {
    const db = createDemoDatabase(NOW);
    expect(() => zDatabase.parse(db)).not.toThrow();
    expect(() => assertInvariants(db)).not.toThrow();
    expect(db.orders.length).toBeGreaterThan(300);
    for (const p of db.products) {
      const sum = db.movements.filter((m) => m.productId === p.id).reduce((a, m) => a + m.quantity, 0);
      expect(sum).toBe(p.stock);
    }
    const ids = [db.orders, db.products, db.expenses, db.invoices, db.movements].flat().map((r) => r.businessId);
    expect(new Set(ids)).toEqual(new Set([db.business.id]));
    expect(db.products.some((p) => p.stock <= p.minStock)).toBe(true);
  });
});

import { z } from "zod";
import { BusinessError } from "@/lib/domain/errors";
import { formatRM } from "@/lib/domain/money";
import { type Ctx, type Database, type Expense, type Supplier, zExpenseCategory, zIsoDate, zSen } from "@/lib/domain/schemas";
import { applyMovement, receivePurchase } from "./inventory.service";
import { findOrThrow, logActivity } from "./transaction";

const MAX_RECEIPT_DATA_URL = 1_500_000; // ~1.1 MB image after base64

export const zExpenseInput = z.object({
  description: z.string().trim().min(1, "Description is required").max(200),
  category: zExpenseCategory,
  amountSen: z.number().int().min(1, "Amount must be more than RM 0.00").max(1_000_000_000),
  date: zIsoDate,
  supplierName: z.string().trim().max(120),
  receiptImage: z.string().max(MAX_RECEIPT_DATA_URL, "Receipt image is too large").nullable(),
  notes: z.string().trim().max(1000),
});
export type ExpenseInput = z.infer<typeof zExpenseInput>;

export const zInventoryPurchaseInput = z.object({
  supplierName: z.string().trim().max(120),
  date: zIsoDate,
  description: z.string().trim().max(200),
  receiptImage: z.string().max(MAX_RECEIPT_DATA_URL).nullable(),
  notes: z.string().trim().max(1000),
  items: z
    .array(
      z.object({
        productId: z.string().min(1, "Select a product"),
        quantity: z.number().int().min(1, "Quantity must be at least 1"),
        unitCostSen: zSen,
      }),
    )
    .min(1, "Add at least one product"),
});
export type InventoryPurchaseInput = z.infer<typeof zInventoryPurchaseInput>;

export function resolveSupplier(db: Database, ctx: Ctx, name: string): Supplier | null {
  const n = name.trim();
  if (!n) return null;
  const existing = db.suppliers.find((s) => s.name.toLowerCase() === n.toLowerCase());
  if (existing) return existing;
  const s: Supplier = { id: ctx.id("sup"), businessId: db.business.id, name: n, phone: "", address: "", createdAt: ctx.now.toISOString() };
  db.suppliers.push(s);
  return s;
}

/** Records an operating expense (rent, utilities, ...). */
export function createExpense(db: Database, ctx: Ctx, raw: ExpenseInput): Expense {
  const input = zExpenseInput.parse(raw);
  if (input.category === "inventory_purchases") {
    throw new BusinessError("VALIDATION", "Use “Record stock purchase” for inventory purchases so stock and cost are updated.");
  }
  const supplier = resolveSupplier(db, ctx, input.supplierName);
  const nowIso = ctx.now.toISOString();
  const expense: Expense = {
    id: ctx.id("exp"),
    businessId: db.business.id,
    kind: "operating",
    category: input.category,
    description: input.description,
    amountSen: input.amountSen,
    date: input.date,
    supplierId: supplier?.id ?? null,
    supplierName: supplier?.name ?? "",
    receiptImage: input.receiptImage,
    notes: input.notes,
    purchaseItems: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.expenses.push(expense);
  logActivity(db, ctx, "expense_recorded", `Expense recorded: ${expense.description} (${formatRM(expense.amountSen)})`, "expense", expense.id);
  return expense;
}

/**
 * Records a stock purchase: one expense (kind inventory_purchase, excluded from operating expenses) plus one
 * purchase movement per line, updating stock and weighted-average cost. All-or-nothing inside transact().
 */
export function createInventoryPurchase(db: Database, ctx: Ctx, raw: InventoryPurchaseInput): Expense {
  const input = zInventoryPurchaseInput.parse(raw);
  const supplier = resolveSupplier(db, ctx, input.supplierName);
  const nowIso = ctx.now.toISOString();
  const id = ctx.id("exp");
  const lines = input.items.map((i) => {
    const p = findOrThrow(db.products, i.productId, "Product");
    return { productId: p.id, name: p.name, quantity: i.quantity, unitCostSen: i.unitCostSen };
  });
  const amountSen = lines.reduce((a, l) => a + l.quantity * l.unitCostSen, 0);
  if (amountSen <= 0) throw new BusinessError("VALIDATION", "Purchase total must be more than RM 0.00.");
  const expense: Expense = {
    id,
    businessId: db.business.id,
    kind: "inventory_purchase",
    category: "inventory_purchases",
    description: input.description || `Stock purchase${supplier ? ` from ${supplier.name}` : ""}`,
    amountSen,
    date: input.date,
    supplierId: supplier?.id ?? null,
    supplierName: supplier?.name ?? "",
    receiptImage: input.receiptImage,
    notes: input.notes,
    purchaseItems: lines,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  db.expenses.push(expense);
  lines.forEach((l, idx) => {
    receivePurchase(db, ctx, {
      productId: l.productId,
      quantity: l.quantity,
      unitCostSen: l.unitCostSen,
      referenceType: "expense",
      referenceId: id,
      key: `purchase:${id}:${idx}`,
      note: `Purchase${supplier ? ` from ${supplier.name}` : ""}`,
    });
  });
  logActivity(db, ctx, "expense_recorded", `Stock purchase recorded: ${lines.length} product(s), ${formatRM(amountSen)} — stock updated`, "expense", id);
  return expense;
}

export function updateExpense(db: Database, ctx: Ctx, expenseId: string, raw: ExpenseInput): Expense {
  const input = zExpenseInput.parse(raw);
  const exp = findOrThrow(db.expenses, expenseId, "Expense");
  if (exp.kind === "inventory_purchase") {
    if (input.amountSen !== exp.amountSen || input.category !== exp.category) {
      throw new BusinessError("VALIDATION", "The amount and category of a stock purchase are tied to stock movements. Delete and re-record it to change them.");
    }
  } else if (input.category === "inventory_purchases") {
    throw new BusinessError("VALIDATION", "Use “Record stock purchase” for inventory purchases.");
  }
  const supplier = resolveSupplier(db, ctx, input.supplierName);
  Object.assign(exp, {
    description: input.description,
    category: input.category,
    amountSen: input.amountSen,
    date: input.date,
    supplierId: supplier?.id ?? null,
    supplierName: supplier?.name ?? "",
    receiptImage: input.receiptImage,
    notes: input.notes,
    updatedAt: ctx.now.toISOString(),
  });
  return exp;
}

/** Deletes an expense. For stock purchases the received stock is removed again (blocked if already sold). */
export function deleteExpense(db: Database, ctx: Ctx, expenseId: string): void {
  const exp = findOrThrow(db.expenses, expenseId, "Expense");
  if (exp.kind === "inventory_purchase") {
    exp.purchaseItems.forEach((line, idx) => {
      const original = db.movements.find((m) => m.idempotencyKey === `purchase:${exp.id}:${idx}`);
      if (!original) return;
      const p = db.products.find((x) => x.id === line.productId);
      if (p && p.stock < line.quantity) {
        throw new BusinessError(
          "INSUFFICIENT_STOCK",
          `Cannot delete: ${p.name} only has ${p.stock} ${p.unit} left but this purchase added ${line.quantity}. Some stock was already sold.`,
        );
      }
      applyMovement(db, ctx, {
        productId: line.productId,
        type: "adjustment",
        quantity: -line.quantity,
        referenceType: "expense",
        referenceId: exp.id,
        idempotencyKey: `purchase-void:${exp.id}:${idx}`,
        note: "Stock purchase deleted",
      });
    });
  }
  db.expenses = db.expenses.filter((e) => e.id !== expenseId);
  logActivity(db, ctx, "expense_deleted", `Expense deleted: ${exp.description} (${formatRM(exp.amountSen)})`, "expense", null);
}

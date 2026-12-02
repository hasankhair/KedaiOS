import { BusinessError } from "@/lib/domain/errors";
import type { Ctx, Database, InventoryMovement, MovementType, Product } from "@/lib/domain/schemas";
import { z } from "zod";
import { findOrThrow, logActivity } from "./transaction";

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  in_stock: "In Stock",
  low_stock: "Low Stock",
  out_of_stock: "Out of Stock",
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  opening: "Opening stock",
  purchase: "Purchase",
  sale: "Sale",
  adjustment: "Manual adjustment",
  return: "Return",
  cancellation_reversal: "Cancellation reversal",
};

export function getStockStatus(p: Pick<Product, "stock" | "minStock">, stock = p.stock): StockStatus {
  if (stock <= 0) return "out_of_stock";
  if (stock <= p.minStock) return "low_stock";
  return "in_stock";
}

export interface MovementInput {
  productId: string;
  type: MovementType;
  /** Signed change in stock. */
  quantity: number;
  unitCostSen?: number | null;
  referenceType: InventoryMovement["referenceType"];
  referenceId?: string | null;
  idempotencyKey: string;
  note?: string;
  allowNegative?: false;
}

/**
 * Applies a stock movement exactly once. If a movement with the same idempotency key already exists the call is a
 * no-op and returns `{ applied: false }`. Throws if stock would become negative.
 */
export function applyMovement(db: Database, ctx: Ctx, input: MovementInput): { applied: boolean; movement: InventoryMovement } {
  const existing = db.movements.find((m) => m.idempotencyKey === input.idempotencyKey);
  if (existing) return { applied: false, movement: existing };
  if (!Number.isInteger(input.quantity) || input.quantity === 0) {
    throw new BusinessError("VALIDATION", "Stock change must be a non-zero whole number.");
  }
  const product = findOrThrow(db.products, input.productId, "Product");
  const before = product.stock;
  const after = before + input.quantity;
  if (after < 0) {
    throw new BusinessError(
      "INSUFFICIENT_STOCK",
      `Not enough stock for ${product.name}: ${before} ${product.unit} available, ${-input.quantity} needed.`,
      { productId: product.id, available: before, requested: -input.quantity },
    );
  }
  product.stock = after;
  product.updatedAt = ctx.now.toISOString();
  const movement: InventoryMovement = {
    id: ctx.id("mov"),
    businessId: db.business.id,
    productId: product.id,
    type: input.type,
    quantity: input.quantity,
    unitCostSen: input.unitCostSen ?? product.costSen,
    balanceAfter: after,
    referenceType: input.referenceType,
    referenceId: input.referenceId ?? null,
    idempotencyKey: input.idempotencyKey,
    note: input.note ?? "",
    createdAt: ctx.now.toISOString(),
  };
  db.movements.push(movement);
  checkLowStock(db, ctx, product, before);
  return { applied: true, movement };
}

/** Creates a notification when stock crosses down to/below the minimum level. */
export function checkLowStock(db: Database, ctx: Ctx, product: Product, previousStock: number): void {
  if (!db.settings.lowStockAlerts) return;
  const prev = getStockStatus(product, previousStock);
  const now = getStockStatus(product);
  if (now === "in_stock") {
    // Back in stock: clear stale unread alerts for this product.
    db.notifications.forEach((n) => {
      if (n.productId === product.id && !n.read) n.read = true;
    });
    return;
  }
  if (now === prev) return;
  const out = now === "out_of_stock";
  const message = out
    ? `${product.name} is out of stock.`
    : `${product.name} is running low: ${product.stock} ${product.unit} left (minimum ${product.minStock}).`;
  db.notifications.push({
    id: ctx.id("ntf"),
    businessId: db.business.id,
    type: out ? "out_of_stock" : "low_stock",
    message,
    productId: product.id,
    read: false,
    createdAt: ctx.now.toISOString(),
  });
  logActivity(db, ctx, "low_stock", message, "product", product.id);
}

/** Weighted-average unit cost after receiving `qty` units at `unitCostSen`. */
export function weightedAverageCost(oldStock: number, oldCost: number | null, qty: number, unitCostSen: number): number {
  if (oldCost === null || oldStock <= 0) return unitCostSen;
  return Math.round((oldStock * oldCost + qty * unitCostSen) / (oldStock + qty));
}

/** Receives stock bought from a supplier and updates the product's weighted-average cost. */
export function receivePurchase(
  db: Database,
  ctx: Ctx,
  input: { productId: string; quantity: number; unitCostSen: number; referenceType: "expense" | "manual"; referenceId: string | null; key: string; note?: string },
): InventoryMovement {
  if (input.quantity <= 0) throw new BusinessError("VALIDATION", "Purchase quantity must be at least 1.");
  const product = findOrThrow(db.products, input.productId, "Product");
  const existing = db.movements.find((m) => m.idempotencyKey === input.key);
  if (existing) return existing;
  const newCost = weightedAverageCost(product.stock, product.costSen, input.quantity, input.unitCostSen);
  const { movement } = applyMovement(db, ctx, {
    productId: product.id,
    type: "purchase",
    quantity: input.quantity,
    unitCostSen: input.unitCostSen,
    referenceType: input.referenceType,
    referenceId: input.referenceId,
    idempotencyKey: input.key,
    note: input.note,
  });
  product.costSen = newCost;
  return movement;
}

export const zStockUpdateInput = z
  .object({
    productId: z.string().min(1),
    type: z.enum(["purchase", "adjustment", "return"]),
    mode: z.enum(["add", "remove", "set"]),
    quantity: z.number().int().min(0).max(1_000_000),
    unitCostSen: z.number().int().min(0).nullable(),
    note: z.string().trim().max(400),
  })
  .superRefine((v, ctx) => {
    if (v.type === "purchase" && v.mode !== "add") ctx.addIssue({ code: "custom", message: "Purchases can only add stock.", path: ["mode"] });
    if (v.type === "return" && v.mode !== "add") ctx.addIssue({ code: "custom", message: "Returns add stock back.", path: ["mode"] });
    if (v.mode !== "set" && v.quantity === 0) ctx.addIssue({ code: "custom", message: "Quantity must be at least 1.", path: ["quantity"] });
  });
export type StockUpdateInput = z.infer<typeof zStockUpdateInput>;

/** Manual stock update from the Inventory screen. */
export function updateStock(db: Database, ctx: Ctx, raw: StockUpdateInput): InventoryMovement | null {
  const input = zStockUpdateInput.parse(raw);
  const product = findOrThrow(db.products, input.productId, "Product");
  const delta = input.mode === "add" ? input.quantity : input.mode === "remove" ? -input.quantity : input.quantity - product.stock;
  if (delta === 0) return null;
  const key = `manual:${ctx.id("key")}`;
  let movement: InventoryMovement;
  if (input.type === "purchase") {
    if (input.unitCostSen === null && product.costSen === null) {
      throw new BusinessError("VALIDATION", "Enter the unit cost for this purchase so inventory value stays accurate.");
    }
    movement = receivePurchase(db, ctx, {
      productId: product.id,
      quantity: delta,
      unitCostSen: input.unitCostSen ?? product.costSen ?? 0,
      referenceType: "manual",
      referenceId: null,
      key,
      note: input.note,
    });
  } else {
    movement = applyMovement(db, ctx, {
      productId: product.id,
      type: input.type,
      quantity: delta,
      referenceType: "manual",
      idempotencyKey: key,
      note: input.note,
    }).movement;
  }
  logActivity(
    db,
    ctx,
    "stock_updated",
    `${product.name} stock ${delta > 0 ? "+" : ""}${delta} (${MOVEMENT_LABELS[movement.type]}) → ${product.stock} ${product.unit}`,
    "product",
    product.id,
  );
  return movement;
}

/** Stock level of a product just before `cutoffIso`, obtained by undoing every movement at or after it. */
export function stockAsOf(db: Pick<Database, "movements">, product: Product, cutoffIso: string): number {
  let stock = product.stock;
  for (const m of db.movements) {
    if (m.productId === product.id && m.createdAt >= cutoffIso) stock -= m.quantity;
  }
  return stock;
}

export interface Valuation {
  totalSen: number;
  valuedProducts: number;
  unvaluedProducts: Product[];
  unitsWithoutCost: number;
}

/** Inventory value at recorded unit purchase cost. Products without cost are reported, not valued at zero. */
export function inventoryValuation(products: Product[], stockOf: (p: Product) => number = (p) => p.stock): Valuation {
  let totalSen = 0;
  let valuedProducts = 0;
  let unitsWithoutCost = 0;
  const unvaluedProducts: Product[] = [];
  for (const p of products) {
    if (p.archived) continue;
    const stock = Math.max(0, stockOf(p));
    if (p.costSen === null) {
      if (stock > 0) {
        unvaluedProducts.push(p);
        unitsWithoutCost += stock;
      }
      continue;
    }
    totalSen += stock * p.costSen;
    valuedProducts++;
  }
  return { totalSen, valuedProducts, unvaluedProducts, unitsWithoutCost };
}

export function productMovements(db: Database, productId: string): InventoryMovement[] {
  return db.movements.filter((m) => m.productId === productId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

import { z } from "zod";
import { BusinessError } from "@/lib/domain/errors";
import { padSeq } from "@/lib/domain/ids";
import {
  type Ctx,
  type Customer,
  type Database,
  type Order,
  type OrderItem,
  type OrderStatus,
  zIsoDate,
  zOrderSource,
  zSen,
} from "@/lib/domain/schemas";
import { applyMovement, MOVEMENT_LABELS } from "./inventory.service";
import { normalizeName } from "./product-matching.service";
import { findOrThrow, logActivity } from "./transaction";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  draft: "Draft",
  pending: "Pending",
  confirmed: "Confirmed",
  processing: "Processing",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Allowed status transitions. Stock is deducted on entering "confirmed" and reversed on cancelling after that. */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ["pending", "confirmed", "cancelled"],
  pending: ["draft", "confirmed", "cancelled"],
  confirmed: ["processing", "completed", "cancelled"],
  processing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export const STOCK_HOLDING_STATUSES: OrderStatus[] = ["confirmed", "processing", "completed"];

export const zOrderItemInput = z.object({
  id: z.string().optional(),
  productId: z.string().nullable(),
  name: z.string().trim().min(1, "Item name is required").max(120),
  quantity: z.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(100_000),
  unitPriceSen: zSen,
});

export const zOrderInput = z.object({
  customerId: z.string().nullable(),
  customer: z.object({
    name: z.string().trim().max(120),
    phone: z.string().trim().max(40),
    address: z.string().trim().max(400),
  }),
  items: z.array(zOrderItemInput).min(1, "Add at least one item").max(50),
  discountSen: zSen,
  deliveryChargeSen: zSen,
  deliveryDate: zIsoDate.nullable(),
  deliveryAddress: z.string().trim().max(400),
  notes: z.string().trim().max(2000),
  source: zOrderSource,
});
export type OrderInput = z.infer<typeof zOrderInput>;

export interface OrderTotals {
  subtotalSen: number;
  discountSen: number;
  deliveryChargeSen: number;
  totalSen: number;
}

export function orderTotals(order: Pick<Order, "items" | "discountSen" | "deliveryChargeSen">): OrderTotals {
  const subtotalSen = order.items.reduce((a, i) => a + i.quantity * i.unitPriceSen, 0);
  return {
    subtotalSen,
    discountSen: order.discountSen,
    deliveryChargeSen: order.deliveryChargeSen,
    totalSen: subtotalSen - order.discountSen + order.deliveryChargeSen,
  };
}

function digits(s: string): string {
  return s.replace(/\D/g, "").replace(/^60/, "0");
}

export function customerKey(c: { name: string; phone: string }): string {
  const d = digits(c.phone);
  if (d.length >= 9) return `tel:${d}`;
  const n = normalizeName(c.name);
  return n ? `name:${n}` : "";
}

function itemKey(i: { productId: string | null; name: string }): string {
  return i.productId ?? `name:${normalizeName(i.name)}`;
}

export function computeFingerprint(customer: { name: string; phone: string }, items: { productId: string | null; name: string; quantity: number }[]): string {
  const lines = items.map((i) => `${itemKey(i)}:${i.quantity}`).sort();
  return `${customerKey(customer)}|${lines.join(",")}`;
}

export interface DuplicateWarning {
  order: Order;
  reason: string;
}

/** Finds recent non-cancelled orders that look like the same order (warning only; user can override). */
export function findPossibleDuplicates(
  db: Database,
  input: Pick<OrderInput, "customer" | "items">,
  now: Date,
  excludeOrderId?: string,
): DuplicateWarning[] {
  const fp = computeFingerprint(input.customer, input.items);
  const ck = customerKey(input.customer);
  const windowMs = (ck ? 48 : 6) * 3600_000;
  const since = new Date(now.getTime() - windowMs).toISOString();
  const keys = new Set(input.items.map(itemKey));
  const out: DuplicateWarning[] = [];
  for (const o of db.orders) {
    if (o.id === excludeOrderId || o.status === "cancelled" || o.createdAt < since) continue;
    if (o.fingerprint === fp) {
      out.push({ order: o, reason: "Same customer and identical items" });
      continue;
    }
    if (ck && customerKey(o.customer) === ck) {
      const other = new Set(o.items.map(itemKey));
      const inter = [...keys].filter((k) => other.has(k)).length;
      const overlap = inter / Math.max(keys.size, other.size);
      if (overlap >= 0.8) out.push({ order: o, reason: `Same customer with ${Math.round(overlap * 100)}% matching items` });
    }
  }
  return out;
}

/** Links to an existing customer (by phone, then exact name) or creates one. */
export function resolveCustomer(db: Database, ctx: Ctx, input: OrderInput): Customer | null {
  if (input.customerId) return findOrThrow(db.customers, input.customerId, "Customer");
  const { name, phone, address } = input.customer;
  if (!name && !phone) return null;
  const d = digits(phone);
  const existing =
    (d.length >= 9 ? db.customers.find((c) => digits(c.phone) === d) : undefined) ??
    (name ? db.customers.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase()) : undefined);
  if (existing) {
    if (!existing.phone && phone) existing.phone = phone;
    if (!existing.address && address) existing.address = address;
    return existing;
  }
  const customer: Customer = {
    id: ctx.id("cus"),
    businessId: db.business.id,
    name: name || phone,
    phone,
    email: "",
    address,
    notes: "",
    createdAt: ctx.now.toISOString(),
  };
  db.customers.push(customer);
  return customer;
}

function validateTotals(items: OrderInput["items"], discountSen: number) {
  const subtotal = items.reduce((a, i) => a + i.quantity * i.unitPriceSen, 0);
  if (discountSen > subtotal) throw new BusinessError("VALIDATION", "Discount cannot be more than the subtotal.");
}

function buildItems(ctx: Ctx, items: OrderInput["items"], previous: OrderItem[] = []): OrderItem[] {
  return items.map((i) => {
    const prev = i.id ? previous.find((p) => p.id === i.id) : undefined;
    return {
      id: prev?.id ?? ctx.id("oi"),
      productId: i.productId,
      name: i.name,
      quantity: i.quantity,
      unitPriceSen: i.unitPriceSen,
      unitCostSen: null,
    };
  });
}

export function createOrder(db: Database, ctx: Ctx, raw: OrderInput, status: "draft" | "pending" = "pending"): Order {
  const input = zOrderInput.parse(raw);
  validateTotals(input.items, input.discountSen);
  for (const i of input.items) if (i.productId) findOrThrow(db.products, i.productId, "Product");
  const customer = resolveCustomer(db, ctx, input);
  const seq = db.settings.nextOrderSeq++;
  const nowIso = ctx.now.toISOString();
  const snapshot = {
    name: customer?.name ?? input.customer.name,
    phone: input.customer.phone || customer?.phone || "",
    address: input.customer.address || customer?.address || "",
  };
  const order: Order = {
    id: ctx.id("ord"),
    businessId: db.business.id,
    number: `${db.settings.orderPrefix}-${padSeq(seq)}`,
    customerId: customer?.id ?? null,
    customer: snapshot,
    status,
    items: buildItems(ctx, input.items),
    discountSen: input.discountSen,
    deliveryChargeSen: input.deliveryChargeSen,
    deliveryDate: input.deliveryDate,
    deliveryAddress: input.deliveryAddress || snapshot.address,
    notes: input.notes,
    source: input.source,
    fingerprint: computeFingerprint(snapshot, input.items),
    createdAt: nowIso,
    updatedAt: nowIso,
    confirmedAt: null,
    completedAt: null,
    cancelledAt: null,
  };
  db.orders.push(order);
  const via = input.source === "manual" ? "manually" : `from ${input.source === "paste" ? "pasted message" : input.source}`;
  logActivity(db, ctx, "order_created", `Order ${order.number} created ${via} for ${snapshot.name || "walk-in customer"}`, "order", order.id);
  return order;
}

/** Edits an order. Items can only change while the order has not touched stock (draft/pending). */
export function updateOrder(db: Database, ctx: Ctx, orderId: string, raw: OrderInput): Order {
  const order = findOrThrow(db.orders, orderId, "Order");
  const input = zOrderInput.parse(raw);
  const editableItems = order.status === "draft" || order.status === "pending";
  if (!editableItems) {
    const same = JSON.stringify(input.items.map((i) => [i.productId, i.quantity, i.unitPriceSen, i.name])) ===
      JSON.stringify(order.items.map((i) => [i.productId, i.quantity, i.unitPriceSen, i.name]));
    if (!same || input.discountSen !== order.discountSen || input.deliveryChargeSen !== order.deliveryChargeSen) {
      throw new BusinessError(
        "INVALID_TRANSITION",
        `Items and charges of a ${ORDER_STATUS_LABELS[order.status].toLowerCase()} order are locked because stock was already deducted. Cancel and re-create it instead.`,
      );
    }
  }
  if (order.status === "cancelled") throw new BusinessError("INVALID_TRANSITION", "Cancelled orders cannot be edited.");
  validateTotals(input.items, input.discountSen);
  const customer = resolveCustomer(db, ctx, input);
  order.customerId = customer?.id ?? null;
  order.customer = {
    name: customer?.name ?? input.customer.name,
    phone: input.customer.phone || customer?.phone || "",
    address: input.customer.address || customer?.address || "",
  };
  if (editableItems) {
    order.items = buildItems(ctx, input.items, order.items);
    order.discountSen = input.discountSen;
    order.deliveryChargeSen = input.deliveryChargeSen;
  }
  order.deliveryDate = input.deliveryDate;
  order.deliveryAddress = input.deliveryAddress;
  order.notes = input.notes;
  order.fingerprint = computeFingerprint(order.customer, order.items);
  order.updatedAt = ctx.now.toISOString();
  logActivity(db, ctx, "order_updated", `Order ${order.number} updated`, "order", order.id);
  return order;
}

export function deleteOrder(db: Database, ctx: Ctx, orderId: string): void {
  const order = findOrThrow(db.orders, orderId, "Order");
  if (order.status !== "draft") throw new BusinessError("INVALID_TRANSITION", "Only draft orders can be deleted. Cancel the order instead.");
  db.orders = db.orders.filter((o) => o.id !== orderId);
  logActivity(db, ctx, "order_deleted", `Draft order ${order.number} deleted`, "order", null);
}

export function saleKey(orderId: string, itemId: string) {
  return `sale:${orderId}:${itemId}`;
}
export function reversalKey(orderId: string, itemId: string) {
  return `reversal:${orderId}:${itemId}`;
}

/** Checks whether every line can be fulfilled; returns human-readable problems. */
export function checkFulfilment(db: Database, order: Order): string[] {
  const problems: string[] = [];
  const need = new Map<string, number>();
  for (const item of order.items) {
    if (!item.productId) {
      problems.push(`"${item.name}" is not linked to an inventory product.`);
      continue;
    }
    need.set(item.productId, (need.get(item.productId) ?? 0) + item.quantity);
  }
  for (const [productId, qty] of need) {
    const p = db.products.find((x) => x.id === productId);
    if (!p) problems.push("A product in this order no longer exists.");
    else if (p.archived) problems.push(`${p.name} is archived.`);
    else if (p.stock < qty) problems.push(`${p.name}: ${p.stock} ${p.unit} in stock, ${qty} needed.`);
  }
  return problems;
}

function deductStock(db: Database, ctx: Ctx, order: Order) {
  const problems = checkFulfilment(db, order);
  if (problems.length) {
    const code = order.items.some((i) => !i.productId) ? "UNMATCHED_ITEMS" : "INSUFFICIENT_STOCK";
    throw new BusinessError(code, `Cannot confirm ${order.number}: ${problems.join(" ")}`, problems);
  }
  for (const item of order.items) {
    const product = findOrThrow(db.products, item.productId as string, "Product");
    item.unitCostSen = product.costSen; // COGS snapshot at the moment stock leaves the shelf
    applyMovement(db, ctx, {
      productId: product.id,
      type: "sale",
      quantity: -item.quantity,
      unitCostSen: product.costSen,
      referenceType: "order",
      referenceId: order.id,
      idempotencyKey: saleKey(order.id, item.id),
      note: `${MOVEMENT_LABELS.sale} — ${order.number}`,
    });
  }
}

function reverseStock(db: Database, ctx: Ctx, order: Order) {
  const sales = db.movements.filter((m) => m.type === "sale" && m.referenceId === order.id);
  for (const sale of sales) {
    const itemId = sale.idempotencyKey.split(":")[2];
    applyMovement(db, ctx, {
      productId: sale.productId,
      type: "cancellation_reversal",
      quantity: -sale.quantity,
      unitCostSen: sale.unitCostSen,
      referenceType: "order",
      referenceId: order.id,
      idempotencyKey: reversalKey(order.id, itemId),
      note: `Reversal of ${order.number} (cancelled)`,
    });
  }
}

/** Moves an order through its lifecycle, applying stock effects exactly once. */
export function transitionOrder(db: Database, ctx: Ctx, orderId: string, to: OrderStatus): Order {
  const order = findOrThrow(db.orders, orderId, "Order");
  const from = order.status;
  if (from === to) return order;
  if (!ORDER_TRANSITIONS[from].includes(to)) {
    throw new BusinessError("INVALID_TRANSITION", `Cannot change ${order.number} from ${ORDER_STATUS_LABELS[from]} to ${ORDER_STATUS_LABELS[to]}.`);
  }
  const nowIso = ctx.now.toISOString();
  const wasHolding = STOCK_HOLDING_STATUSES.includes(from);
  if (to === "confirmed" && !wasHolding) {
    deductStock(db, ctx, order);
    order.confirmedAt = nowIso;
  }
  if (to === "completed") {
    if (!order.confirmedAt) order.confirmedAt = nowIso;
    order.completedAt = nowIso;
  }
  if (to === "cancelled") {
    if (wasHolding) reverseStock(db, ctx, order);
    order.cancelledAt = nowIso;
  }
  order.status = to;
  order.updatedAt = nowIso;
  const stockNote = to === "confirmed" ? " — stock deducted" : to === "cancelled" && wasHolding ? " — stock restored" : "";
  logActivity(db, ctx, "order_status", `Order ${order.number} ${ORDER_STATUS_LABELS[to].toLowerCase()}${stockNote}`, "order", order.id);
  return order;
}

export function orderStockMovements(db: Database, orderId: string) {
  return db.movements.filter((m) => m.referenceType === "order" && m.referenceId === orderId);
}

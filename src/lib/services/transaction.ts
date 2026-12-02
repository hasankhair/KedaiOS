import { BusinessError } from "@/lib/domain/errors";
import type { ActivityLog, Ctx, Database } from "@/lib/domain/schemas";

const MAX_ACTIVITY = 400;
const MAX_AI_LOGS = 200;
const MAX_NOTIFICATIONS = 100;

/**
 * Runs `fn` against a deep clone of `db`. If `fn` throws, the original snapshot is untouched
 * (all-or-nothing, the local equivalent of a database transaction). Invariants are checked before commit.
 */
export function transact<T>(db: Database, fn: (draft: Database) => T): { db: Database; result: T } {
  const draft = structuredClone(db);
  const result = fn(draft);
  assertInvariants(draft);
  trimLogs(draft);
  return { db: draft, result };
}

export function assertInvariants(db: Database): void {
  const keys = new Set<string>();
  for (const m of db.movements) {
    if (keys.has(m.idempotencyKey)) {
      throw new BusinessError("CONFLICT", `Duplicate stock movement detected (${m.idempotencyKey}).`);
    }
    keys.add(m.idempotencyKey);
  }
  for (const p of db.products) {
    if (p.stock < 0) {
      throw new BusinessError("INSUFFICIENT_STOCK", `${p.name} cannot have negative stock.`);
    }
  }
  const skus = new Set<string>();
  for (const p of db.products) {
    const sku = p.sku.toLowerCase();
    if (skus.has(sku)) throw new BusinessError("CONFLICT", `SKU "${p.sku}" is already used by another product.`);
    skus.add(sku);
  }
  const invoiceOrders = new Set<string>();
  for (const inv of db.invoices) {
    if (inv.paidSen > inv.totalSen) {
      throw new BusinessError("VALIDATION", `Invoice ${inv.number} cannot be paid more than its total.`);
    }
    if (inv.orderId) {
      if (invoiceOrders.has(inv.orderId)) throw new BusinessError("DUPLICATE", "An order can only have one invoice.");
      invoiceOrders.add(inv.orderId);
    }
  }
}

function trimLogs(db: Database) {
  if (db.activity.length > MAX_ACTIVITY) db.activity = db.activity.slice(-MAX_ACTIVITY);
  if (db.aiLogs.length > MAX_AI_LOGS) db.aiLogs = db.aiLogs.slice(-MAX_AI_LOGS);
  if (db.notifications.length > MAX_NOTIFICATIONS) db.notifications = db.notifications.slice(-MAX_NOTIFICATIONS);
}

export function logActivity(
  db: Database,
  ctx: Ctx,
  type: ActivityLog["type"],
  message: string,
  entityType: ActivityLog["entityType"] = null,
  entityId: string | null = null,
): void {
  db.activity.push({
    id: ctx.id("act"),
    businessId: db.business.id,
    type,
    message,
    entityType,
    entityId,
    createdAt: ctx.now.toISOString(),
  });
}

export function findOrThrow<T extends { id: string }>(list: T[], id: string, label: string): T {
  const item = list.find((x) => x.id === id);
  if (!item) throw new BusinessError("NOT_FOUND", `${label} not found.`);
  return item;
}

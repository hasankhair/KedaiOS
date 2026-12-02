import { z } from "zod";
import { addDays, todayBusinessDate } from "@/lib/domain/dates";
import { BusinessError } from "@/lib/domain/errors";
import { padSeq } from "@/lib/domain/ids";
import { applyBps, formatRM } from "@/lib/domain/money";
import {
  type Ctx,
  type Database,
  type Invoice,
  type InvoiceItem,
  type Payment,
  zIsoDate,
  zPaymentMethod,
  zSen,
} from "@/lib/domain/schemas";
import { orderTotals } from "./order.service";
import { findOrThrow, logActivity } from "./transaction";

export type PaymentStatus = "unpaid" | "partially_paid" | "paid";
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: "Unpaid",
  partially_paid: "Partially Paid",
  paid: "Paid",
};

export interface InvoiceTotals {
  subtotalSen: number;
  discountSen: number;
  deliveryChargeSen: number;
  taxableSen: number;
  taxSen: number;
  totalSen: number;
}

/** Tax (if enabled) is charged on (subtotal − discount). Delivery is not taxed. */
export function computeInvoiceTotals(
  items: Pick<InvoiceItem, "quantity" | "unitPriceSen">[],
  discountSen: number,
  deliveryChargeSen: number,
  taxRateBps: number,
): InvoiceTotals {
  const subtotalSen = items.reduce((a, i) => a + i.quantity * i.unitPriceSen, 0);
  if (discountSen > subtotalSen) throw new BusinessError("VALIDATION", "Discount cannot exceed the subtotal.");
  const taxableSen = subtotalSen - discountSen;
  const taxSen = taxRateBps > 0 ? applyBps(taxableSen, taxRateBps) : 0;
  return { subtotalSen, discountSen, deliveryChargeSen, taxableSen, taxSen, totalSen: taxableSen + taxSen + deliveryChargeSen };
}

export function paymentStatus(inv: Pick<Invoice, "paidSen" | "totalSen">): PaymentStatus {
  if (inv.paidSen <= 0) return "unpaid";
  if (inv.paidSen >= inv.totalSen) return "paid";
  return "partially_paid";
}

export function balanceDue(inv: Pick<Invoice, "paidSen" | "totalSen">): number {
  return Math.max(0, inv.totalSen - inv.paidSen);
}

export function isOverdue(inv: Invoice, now: Date): boolean {
  return paymentStatus(inv) !== "paid" && inv.dueDate < todayBusinessDate(now);
}

export function invoiceForOrder(db: Database, orderId: string): Invoice | undefined {
  return db.invoices.find((i) => i.orderId === orderId);
}

/** Generates (or returns the existing) invoice for an order. Does not recognise revenue. */
export function generateInvoiceFromOrder(db: Database, ctx: Ctx, orderId: string): { invoice: Invoice; created: boolean } {
  const order = findOrThrow(db.orders, orderId, "Order");
  const existing = invoiceForOrder(db, orderId);
  if (existing) return { invoice: existing, created: false };
  if (order.status === "draft") throw new BusinessError("INVALID_TRANSITION", "Move the order out of Draft before invoicing.");
  if (order.status === "cancelled") throw new BusinessError("INVALID_TRANSITION", "Cancelled orders cannot be invoiced.");

  const s = db.settings;
  const taxRateBps = s.taxEnabled ? s.taxRateBps : 0;
  const items: InvoiceItem[] = order.items.map((i) => ({
    id: ctx.id("ii"),
    productId: i.productId,
    description: i.name,
    quantity: i.quantity,
    unitPriceSen: i.unitPriceSen,
  }));
  const totals = computeInvoiceTotals(items, order.discountSen, order.deliveryChargeSen, taxRateBps);
  const issueDate = todayBusinessDate(ctx.now);
  const year = issueDate.slice(0, 4);
  const nowIso = ctx.now.toISOString();
  const invoice: Invoice = {
    id: ctx.id("inv"),
    businessId: db.business.id,
    number: `${s.invoicePrefix}-${year}-${padSeq(s.nextInvoiceSeq++)}`,
    orderId: order.id,
    customer: { name: order.customer.name || "Customer", phone: order.customer.phone, address: order.deliveryAddress || order.customer.address },
    issueDate,
    dueDate: addDays(issueDate, s.invoiceDueDays),
    items,
    discountSen: totals.discountSen,
    deliveryChargeSen: totals.deliveryChargeSen,
    taxLabel: s.taxEnabled ? s.taxLabel : "",
    taxRateBps,
    taxSen: totals.taxSen,
    subtotalSen: totals.subtotalSen,
    totalSen: totals.totalSen,
    paidSen: 0,
    notes: "",
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (orderTotals(order).totalSen !== invoice.totalSen - invoice.taxSen) {
    throw new BusinessError("CONFLICT", "Invoice totals do not match the order. Please review the order.");
  }
  db.invoices.push(invoice);
  logActivity(db, ctx, "invoice_generated", `Invoice ${invoice.number} generated for ${order.number} (${formatRM(invoice.totalSen)})`, "invoice", invoice.id);
  return { invoice, created: true };
}

export const zInvoiceEditInput = z.object({
  customer: z.object({ name: z.string().trim().min(1, "Customer name is required").max(120), phone: z.string().trim().max(40), address: z.string().trim().max(400) }),
  issueDate: zIsoDate,
  dueDate: zIsoDate,
  items: z
    .array(
      z.object({
        id: z.string().optional(),
        productId: z.string().nullable(),
        description: z.string().trim().min(1, "Description is required").max(200),
        quantity: z.number().int().min(1),
        unitPriceSen: zSen,
      }),
    )
    .min(1, "Add at least one line"),
  discountSen: zSen,
  deliveryChargeSen: zSen,
  notes: z.string().trim().max(1000),
});
export type InvoiceEditInput = z.infer<typeof zInvoiceEditInput>;

export function updateInvoice(db: Database, ctx: Ctx, invoiceId: string, raw: InvoiceEditInput): Invoice {
  const input = zInvoiceEditInput.parse(raw);
  const inv = findOrThrow(db.invoices, invoiceId, "Invoice");
  if (input.dueDate < input.issueDate) throw new BusinessError("VALIDATION", "Due date cannot be before the invoice date.");
  const totals = computeInvoiceTotals(input.items, input.discountSen, input.deliveryChargeSen, inv.taxRateBps);
  if (totals.totalSen < inv.paidSen) {
    throw new BusinessError("VALIDATION", `New total ${formatRM(totals.totalSen)} is less than the ${formatRM(inv.paidSen)} already paid.`);
  }
  inv.customer = input.customer;
  inv.issueDate = input.issueDate;
  inv.dueDate = input.dueDate;
  inv.items = input.items.map((i) => ({ ...i, id: i.id ?? ctx.id("ii") }));
  inv.discountSen = totals.discountSen;
  inv.deliveryChargeSen = totals.deliveryChargeSen;
  inv.subtotalSen = totals.subtotalSen;
  inv.taxSen = totals.taxSen;
  inv.totalSen = totals.totalSen;
  inv.notes = input.notes;
  inv.updatedAt = ctx.now.toISOString();
  logActivity(db, ctx, "invoice_updated", `Invoice ${inv.number} updated`, "invoice", inv.id);
  return inv;
}

export const zPaymentInput = z.object({
  amountSen: z.number().int().min(1, "Amount must be more than RM 0.00"),
  date: zIsoDate,
  method: zPaymentMethod,
  reference: z.string().trim().max(120),
});
export type PaymentInput = z.infer<typeof zPaymentInput>;

export function recordPayment(db: Database, ctx: Ctx, invoiceId: string, raw: PaymentInput): Payment {
  const input = zPaymentInput.parse(raw);
  const inv = findOrThrow(db.invoices, invoiceId, "Invoice");
  const balance = balanceDue(inv);
  if (balance === 0) throw new BusinessError("VALIDATION", "This invoice is already fully paid.");
  if (input.amountSen > balance) throw new BusinessError("VALIDATION", `Payment exceeds the balance due of ${formatRM(balance)}.`);
  const payment: Payment = {
    id: ctx.id("pay"),
    businessId: db.business.id,
    invoiceId,
    amountSen: input.amountSen,
    date: input.date,
    method: input.method,
    reference: input.reference,
    createdAt: ctx.now.toISOString(),
  };
  db.payments.push(payment);
  inv.paidSen += input.amountSen;
  inv.updatedAt = ctx.now.toISOString();
  const status = paymentStatus(inv);
  logActivity(db, ctx, "payment_recorded", `${formatRM(input.amountSen)} received for ${inv.number} (${PAYMENT_STATUS_LABELS[status]})`, "invoice", inv.id);
  return payment;
}

export function markInvoicePaid(db: Database, ctx: Ctx, invoiceId: string, method: Payment["method"] = "cash"): Payment {
  const inv = findOrThrow(db.invoices, invoiceId, "Invoice");
  return recordPayment(db, ctx, invoiceId, { amountSen: balanceDue(inv), date: todayBusinessDate(ctx.now), method, reference: "Marked as paid" });
}

export function invoicePayments(db: Database, invoiceId: string): Payment[] {
  return db.payments.filter((p) => p.invoiceId === invoiceId).sort((a, b) => a.date.localeCompare(b.date));
}

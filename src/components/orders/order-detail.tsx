"use client";

import {
  ArrowLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  CircleAlert,
  FileText,
  History,
  MapPin,
  Package,
  Pencil,
  Phone,
  Play,
  RotateCcw,
  SearchX,
  Send,
  Trash2,
  User,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { OrderStatusBadge, PaymentBadge } from "@/components/shared/status-badges";
import { runAction } from "@/components/shared/use-action";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, formatDateTime, relativeTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Database, Order, OrderStatus } from "@/lib/domain/schemas";
import { MOVEMENT_LABELS } from "@/lib/services/inventory.service";
import { balanceDue, invoiceForOrder, isOverdue, paymentStatus } from "@/lib/services/invoice.service";
import {
  checkFulfilment,
  ORDER_STATUS_LABELS,
  ORDER_TRANSITIONS,
  orderStockMovements,
  orderTotals,
  STOCK_HOLDING_STATUSES,
} from "@/lib/services/order.service";
import { cn } from "@/lib/utils";
import { SourceBadge } from "./order-badges";
import { OrderForm } from "./order-form";

interface TransitionMeta {
  label: string;
  icon: LucideIcon;
  variant: ButtonProps["variant"];
  needsConfirm: boolean;
}

const TRANSITION_META: Record<OrderStatus, TransitionMeta> = {
  confirmed: { label: "Confirm order", icon: CheckCircle2, variant: "default", needsConfirm: true },
  processing: { label: "Start processing", icon: Play, variant: "secondary", needsConfirm: false },
  completed: { label: "Mark completed", icon: CheckCircle2, variant: "success", needsConfirm: true },
  cancelled: { label: "Cancel order", icon: Ban, variant: "ghost", needsConfirm: true },
  draft: { label: "Move to draft", icon: RotateCcw, variant: "ghost", needsConfirm: false },
  pending: { label: "Mark as pending", icon: Send, variant: "secondary", needsConfirm: false },
};

function confirmCopy(db: Database, order: Order, to: OrderStatus): { title: string; description: React.ReactNode; confirmLabel: string; tone: "danger" | "default" } {
  const holding = STOCK_HOLDING_STATUSES.includes(order.status);
  if (to === "confirmed") {
    return {
      title: `Confirm ${order.number}?`,
      confirmLabel: "Confirm & deduct stock",
      tone: "default",
      description: (
        <div className="space-y-2">
          <p>Confirming deducts these quantities from your inventory:</p>
          <ul className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
            {order.items.map((i) => {
              const p = i.productId ? db.products.find((x) => x.id === i.productId) : undefined;
              return (
                <li key={i.id} className="flex justify-between gap-2">
                  <span className="truncate">{i.name}</span>
                  <span className="tabular shrink-0 font-medium">
                    −{i.quantity}
                    {p ? ` (${p.stock} → ${p.stock - i.quantity} ${p.unit})` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-muted-foreground">If you cancel later, the stock is restored exactly once.</p>
        </div>
      ),
    };
  }
  if (to === "completed") {
    return {
      title: `Mark ${order.number} as completed?`,
      confirmLabel: "Mark completed",
      tone: "default",
      description: (
        <p>
          Revenue of <strong>{formatRM(orderTotals(order).totalSen)}</strong> is recognised today. Completed orders can no longer be edited or cancelled.
        </p>
      ),
    };
  }
  return {
    title: `Cancel ${order.number}?`,
    confirmLabel: "Cancel order",
    tone: "danger",
    description: (
      <div className="space-y-2">
        {holding ? (
          <>
            <p>Stock deducted for this order will be returned to inventory:</p>
            <ul className="space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
              {order.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-2">
                  <span className="truncate">{i.name}</span>
                  <span className="tabular shrink-0 font-medium">+{i.quantity}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>No stock was deducted for this order, so inventory does not change.</p>
        )}
        {invoiceForOrder(db, order.id) ? <p className="text-xs text-amber-700">This order has an invoice. The invoice is kept; follow up with the customer about any payment.</p> : null}
        <p className="text-xs text-muted-foreground">Cancelled orders cannot be reopened.</p>
      </div>
    ),
  };
}

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { db, actions } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const editing = params.get("edit") === "1";
  const now = useMemo(() => new Date(), []);
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const order = db.orders.find((o) => o.id === id);

  if (!order) {
    return (
      <Card>
        <EmptyState
          icon={<SearchX />}
          title="Order not found"
          description="It may have been deleted, or the link is incorrect."
          action={
            <Button asChild variant="secondary">
              <Link href="/orders">
                <ArrowLeft /> Back to orders
              </Link>
            </Button>
          }
        />
      </Card>
    );
  }

  const back = (
    <Link href="/orders" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-slate-900">
      <ArrowLeft className="size-3.5" /> Orders
    </Link>
  );

  const canEdit = order.status !== "cancelled" && order.status !== "completed";

  if (editing && canEdit) {
    return (
      <div>
        <PageHeader eyebrow={back} title={`Edit ${order.number}`} description="Changes are saved to this order only; existing invoices are not changed." />
        <OrderForm order={order} onDone={() => router.replace(`/orders/${order.id}`)} onCancel={() => router.replace(`/orders/${order.id}`)} />
      </div>
    );
  }

  const totals = orderTotals(order);
  const transitions = ORDER_TRANSITIONS[order.status];
  const preStock = order.status === "draft" || order.status === "pending";
  const problems = preStock ? checkFulfilment(db, order) : [];
  const invoice = invoiceForOrder(db, order.id);
  const movements = orderStockMovements(db, order.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const productById = new Map(db.products.map((p) => [p.id, p]));
  const showCost = STOCK_HOLDING_STATUSES.includes(order.status) || order.items.some((i) => i.unitCostSen !== null);

  const doTransition = (to: OrderStatus) =>
    runAction(() => actions.transitionOrder(order.id, to), (o) => `${o.number} is now ${ORDER_STATUS_LABELS[o.status].toLowerCase()}`);

  const onTransitionClick = (to: OrderStatus) => {
    if (TRANSITION_META[to].needsConfirm) setPending(to);
    else doTransition(to);
  };

  const generateInvoice = () => {
    const r = runAction(() => actions.generateInvoice(order.id), (res) => (res.created ? `Invoice ${res.invoice.number} generated` : `Opening ${res.invoice.number}`));
    if (r) router.push(`/invoices/${r.invoice.id}`);
  };

  const invoiceBlockedReason =
    order.status === "draft" ? "Move the order out of Draft before invoicing." : order.status === "cancelled" ? "Cancelled orders cannot be invoiced." : null;

  const confirm = pending ? confirmCopy(db, order, pending) : null;

  const timeline: { label: string; at: string | null; icon: LucideIcon; tone: string }[] = [
    { label: "Created", at: order.createdAt, icon: CalendarClock, tone: "bg-slate-100 text-slate-600" },
    { label: "Confirmed — stock deducted", at: order.confirmedAt, icon: CheckCircle2, tone: "bg-sky-50 text-sky-600" },
    { label: "Completed — revenue recognised", at: order.completedAt, icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600" },
    { label: "Cancelled", at: order.cancelledAt, icon: Ban, tone: "bg-red-50 text-red-600" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={back}
        title={order.number}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <OrderStatusBadge status={order.status} />
            <SourceBadge source={order.source} />
            <span>
              Created {formatDateTime(order.createdAt)} · {relativeTime(order.createdAt, now)}
            </span>
          </span>
        }
        actions={
          <>
            {canEdit ? (
              <Button asChild variant="secondary">
                <Link href={`/orders/${order.id}?edit=1`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            ) : null}
            {order.status === "draft" ? (
              <Button variant="secondary" className="text-red-600 hover:bg-red-50" onClick={() => setDeleteOpen(true)}>
                <Trash2 /> Delete draft
              </Button>
            ) : null}
          </>
        }
      />

      {transitions.length ? (
        <Card className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm">
              <p className="font-medium text-slate-900">Next step</p>
              <p className="text-xs text-muted-foreground">
                {preStock
                  ? "Confirming deducts stock. Draft and pending orders do not affect inventory."
                  : order.status === "confirmed" || order.status === "processing"
                    ? "Stock has been deducted. Completing the order recognises the revenue."
                    : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {transitions.map((to) => {
                const meta = TRANSITION_META[to];
                const blocked = to === "confirmed" && problems.length > 0;
                return (
                  <Button
                    key={to}
                    variant={meta.variant}
                    className={cn(to === "cancelled" && "text-red-600 hover:bg-red-50")}
                    disabled={blocked}
                    title={blocked ? "Fix the issues below before confirming" : undefined}
                    onClick={() => onTransitionClick(to)}
                  >
                    <meta.icon /> {meta.label}
                  </Button>
                );
              })}
            </div>
          </div>
          {problems.length ? (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800" role="alert">
              <p className="mb-1 flex items-center gap-1.5 font-semibold">
                <CircleAlert className="size-3.5" /> This order cannot be confirmed yet
              </p>
              <ul className="list-disc space-y-0.5 pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <p className="mt-1.5">
                {canEdit ? (
                  <>
                    <Link href={`/orders/${order.id}?edit=1`} className="font-medium underline">
                      Edit the order
                    </Link>{" "}
                    to link items, or{" "}
                  </>
                ) : null}
                <Link href="/inventory" className="font-medium underline">
                  restock in Inventory
                </Link>
                .
              </p>
            </div>
          ) : null}
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Card className="overflow-hidden">
            <CardHeader title="Items" description={showCost ? "Unit cost is the snapshot taken when stock left the shelf (used for COGS)." : undefined} />
            <CardContent className="px-0 pb-0">
              <Table>
                <THead>
                  <tr>
                    <TH>Item</TH>
                    <TH className="text-right">Qty</TH>
                    <TH className="text-right">Unit price</TH>
                    {showCost ? <TH className="text-right">Unit cost</TH> : null}
                    <TH className="text-right">Line total</TH>
                  </tr>
                </THead>
                <tbody>
                  {order.items.map((i) => {
                    const p = i.productId ? productById.get(i.productId) : undefined;
                    return (
                      <TR key={i.id}>
                        <TD>
                          <div className="font-medium text-slate-900">{i.name}</div>
                          {p ? (
                            <Link href={`/inventory?product=${p.id}`} className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline">
                              <Package className="size-3" /> {p.sku} · {p.stock} {p.unit} in stock
                            </Link>
                          ) : i.productId ? (
                            <span className="text-xs text-muted-foreground">Product no longer exists</span>
                          ) : (
                            <span className="text-xs text-amber-700">Not linked to a product</span>
                          )}
                        </TD>
                        <TD className="tabular text-right">{i.quantity}</TD>
                        <TD className="tabular text-right">{formatRM(i.unitPriceSen)}</TD>
                        {showCost ? (
                          <TD className="tabular text-right">{i.unitCostSen === null ? <span className="text-xs text-amber-700">Unknown</span> : formatRM(i.unitCostSen)}</TD>
                        ) : null}
                        <TD className="tabular text-right font-medium text-slate-900">{formatRM(i.quantity * i.unitPriceSen)}</TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
              <dl className="ml-auto max-w-xs space-y-1.5 border-t border-border px-5 py-4 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular">{formatRM(totals.subtotalSen)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Discount</dt>
                  <dd className="tabular">{totals.discountSen ? `− ${formatRM(totals.discountSen)}` : formatRM(0)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Delivery</dt>
                  <dd className="tabular">{formatRM(totals.deliveryChargeSen)}</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 text-base font-semibold text-slate-900">
                  <dt>Grand total</dt>
                  <dd className="tabular">{formatRM(totals.totalSen)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader title="Stock movements" icon={<History />} description="Inventory changes caused by this order." />
            <CardContent className={movements.length ? "px-0 pb-0" : undefined}>
              {movements.length ? (
                <Table>
                  <THead>
                    <tr>
                      <TH>Date</TH>
                      <TH>Product</TH>
                      <TH>Type</TH>
                      <TH className="text-right">Change</TH>
                      <TH className="text-right">Balance after</TH>
                    </tr>
                  </THead>
                  <tbody>
                    {movements.map((m) => {
                      const p = productById.get(m.productId);
                      return (
                        <TR key={m.id}>
                          <TD className="tabular whitespace-nowrap">{formatDateTime(m.createdAt)}</TD>
                          <TD>
                            {p ? (
                              <Link href={`/inventory?product=${p.id}`} className="hover:text-brand-700 hover:underline">
                                {p.name}
                              </Link>
                            ) : (
                              "Deleted product"
                            )}
                          </TD>
                          <TD>{MOVEMENT_LABELS[m.type]}</TD>
                          <TD className={cn("tabular text-right font-medium", m.quantity < 0 ? "text-red-600" : "text-emerald-600")}>
                            {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                          </TD>
                          <TD className="tabular text-right">{m.balanceAfter}</TD>
                        </TR>
                      );
                    })}
                  </tbody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {preStock ? "No stock has moved yet. Stock is deducted when you confirm this order." : "No stock movements recorded for this order."}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Invoice" icon={<FileText />} />
            <CardContent className="space-y-3">
              {invoice ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/invoices/${invoice.id}`} className="text-sm font-semibold text-brand-700 hover:underline">
                      {invoice.number}
                    </Link>
                    <PaymentBadge status={paymentStatus(invoice)} overdue={isOverdue(invoice, now)} />
                  </div>
                  <dl className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Total</dt>
                      <dd className="tabular">{formatRM(invoice.totalSen)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Balance due</dt>
                      <dd className="tabular font-medium text-slate-900">{formatRM(balanceDue(invoice))}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Due</dt>
                      <dd className="tabular">{formatDate(invoice.dueDate)}</dd>
                    </div>
                  </dl>
                  <Button asChild variant="secondary" className="w-full">
                    <Link href={`/invoices/${invoice.id}`}>View invoice</Link>
                  </Button>
                </>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">
                    {invoiceBlockedReason ?? "Create an invoice from this order to send to the customer. Invoicing does not create revenue."}
                  </p>
                  <Button className="w-full" disabled={!!invoiceBlockedReason} onClick={generateInvoice}>
                    <FileText /> Generate invoice
                  </Button>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Customer" icon={<User />} />
            <CardContent className="space-y-2 text-sm">
              <p className="font-medium text-slate-900">{order.customer.name || "Walk-in customer"}</p>
              {order.customer.phone ? (
                <a href={`tel:${order.customer.phone.replace(/[^\d+]/g, "")}`} className="flex items-center gap-1.5 text-slate-700 hover:text-brand-700">
                  <Phone className="size-3.5 text-slate-400" /> {order.customer.phone}
                </a>
              ) : null}
              {order.customer.address ? (
                <p className="flex items-start gap-1.5 text-slate-700">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-slate-400" /> {order.customer.address}
                </p>
              ) : null}
              {order.customerId ? (
                <Link href={`/orders/new?customer=${order.customerId}`} className="inline-block text-xs font-medium text-brand-700 hover:underline">
                  New order for this customer
                </Link>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Delivery & notes" />
            <CardContent className="space-y-3 text-sm">
              <div>
                <p className="text-xs text-muted-foreground">Delivery date</p>
                <p className="tabular text-slate-900">{order.deliveryDate ? formatDate(order.deliveryDate) : "Not set"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Delivery address</p>
                <p className="text-slate-900">{order.deliveryAddress || "Not set"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Notes</p>
                <p className="whitespace-pre-wrap text-slate-900">{order.notes || "No notes"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Timeline" icon={<CalendarClock />} />
            <CardContent>
              <ol className="space-y-3">
                {timeline
                  .filter((t) => t.at)
                  .map((t) => (
                    <li key={t.label} className="flex gap-3">
                      <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", t.tone)}>
                        <t.icon className="size-3.5" />
                      </span>
                      <span>
                        <span className="block text-[13px] text-slate-800">{t.label}</span>
                        <span className="tabular text-[11px] text-muted-foreground">{formatDateTime(t.at)}</span>
                      </span>
                    </li>
                  ))}
              </ol>
              <p className="mt-3 text-[11px] text-muted-foreground">Last updated {formatDateTime(order.updatedAt)}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {confirm ? (
        <ConfirmDialog
          open={pending !== null}
          onOpenChange={(o) => !o && setPending(null)}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          tone={confirm.tone}
          onConfirm={() => {
            if (pending) doTransition(pending);
            setPending(null);
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete draft ${order.number}?`}
        description="The draft is removed permanently. Drafts never touched stock, so inventory is not affected."
        confirmLabel="Delete draft"
        onConfirm={() => {
          const ok = runAction(() => {
            actions.deleteOrder(order.id);
            return true;
          }, `Draft ${order.number} deleted`);
          if (ok) router.push("/orders");
        }}
      />
    </div>
  );
}

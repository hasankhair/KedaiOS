"use client";

import { ArrowRight, CheckCircle2, CircleAlert, FileText, Info, Plus, RotateCcw, ShoppingBag, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { ConfidenceBadge, EngineBadge } from "@/components/shared/status-badges";
import { readableError } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { formatDate } from "@/lib/domain/dates";
import type { EngineInfo, MatchStatus, OrderExtraction } from "@/lib/domain/extraction";
import { formatRM, toSen } from "@/lib/domain/money";
import type { Order, OrderSource } from "@/lib/domain/schemas";
import { findPossibleDuplicates, orderTotals, type OrderInput } from "@/lib/services/order.service";
import { cn } from "@/lib/utils";

interface ReviewItem {
  key: string;
  extractedName: string;
  name: string;
  productId: string | null;
  quantity: number;
  unitPriceSen: number;
  status: MatchStatus;
  score: number;
  resolved: boolean;
  quantityAssumed: boolean;
  candidates: { product_id: string; name: string; score: number }[];
}

function toItems(ex: OrderExtraction): ReviewItem[] {
  return ex.items.map((i, idx) => ({
    key: `x${idx}`,
    extractedName: i.product_name,
    name: i.product_name,
    productId: i.matched_product_id,
    quantity: i.quantity ?? 1,
    unitPriceSen: i.unit_price !== null ? toSen(i.unit_price) : 0,
    status: i.match_status ?? "unmatched",
    score: i.match_score ?? 0,
    resolved: i.match_status === "matched",
    quantityAssumed: Boolean(i.quantity_assumed),
    candidates: i.candidates ?? [],
  }));
}

const SOURCE_MAP: Record<OrderExtraction["source"], OrderSource> = {
  paste: "paste",
  whatsapp_screenshot: "screenshot",
  voice: "voice",
  receipt: "manual",
};

/** Human-in-the-loop review of an extracted order. Nothing is saved until the owner clicks a create button. */
export function OrderReview({ extraction, engine, rawText, onReset }: { extraction: OrderExtraction; engine: EngineInfo; rawText: string; onReset: () => void }) {
  const { db, actions } = useStore();
  const products = useMemo(() => db.products.filter((p) => !p.archived), [db.products]);
  const [name, setName] = useState(extraction.customer.name ?? "");
  const [phone, setPhone] = useState(extraction.customer.phone ?? "");
  const [address, setAddress] = useState(extraction.customer.address ?? "");
  const [deliveryDate, setDeliveryDate] = useState(extraction.delivery_date ?? "");
  const [notes, setNotes] = useState(extraction.notes);
  const [deliveryChargeSen, setDeliveryChargeSen] = useState(0);
  const [items, setItems] = useState<ReviewItem[]>(() => toItems(extraction));
  const [dupAck, setDupAck] = useState(false);
  const [created, setCreated] = useState<Order | null>(null);

  const input: OrderInput = {
    customerId: null,
    customer: { name: name.trim(), phone: phone.trim(), address: address.trim() },
    items: items.map((i) => ({ productId: i.productId, name: i.name.trim() || i.extractedName, quantity: i.quantity, unitPriceSen: i.unitPriceSen })),
    discountSen: 0,
    deliveryChargeSen,
    deliveryDate: deliveryDate || null,
    deliveryAddress: address.trim(),
    notes: notes.trim(),
    source: SOURCE_MAP[extraction.source],
  };
  const totals = orderTotals({ items: input.items.map((i, idx) => ({ ...i, id: String(idx), unitCostSen: null })), discountSen: 0, deliveryChargeSen });
  const duplicates = items.length ? findPossibleDuplicates(db, input, new Date()) : [];
  const unresolved = items.filter((i) => !i.productId || !i.resolved);
  const stockIssues = items.flatMap((i) => {
    const p = i.productId ? products.find((x) => x.id === i.productId) : undefined;
    return p && p.stock < i.quantity ? [`${p.name}: ${p.stock} ${p.unit} in stock, ${i.quantity} needed`] : [];
  });
  const blockedReason = !items.length
    ? "Add at least one item."
    : items.some((i) => i.quantity < 1)
      ? "Quantities must be at least 1."
      : duplicates.length && !dupAck
        ? "Confirm this is not a duplicate."
        : null;
  const confirmBlocked = blockedReason ?? (unresolved.length ? "Link every item to an inventory product to confirm." : stockIssues.length ? "Not enough stock to confirm." : null);

  const update = (key: string, patch: Partial<ReviewItem>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const create = (status: "draft" | "pending", confirm: boolean) => {
    try {
      const order = actions.createOrder(input, { status, confirm });
      setCreated(order);
      toast.success(confirm ? `${order.number} confirmed — stock deducted` : `${order.number} saved as ${status}`);
    } catch (e) {
      toast.error(readableError(e));
    }
  };

  if (created) {
    const live = db.orders.find((o) => o.id === created.id) ?? created;
    const invoice = db.invoices.find((i) => i.orderId === live.id);
    return (
      <Card className="border-emerald-200">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="size-6" />
          </span>
          <div>
            <p className="text-base font-semibold text-slate-900">Order {live.number} created</p>
            <p className="mt-1 text-sm text-slate-600">
              Status <b>{live.status}</b> · {formatRM(orderTotals(live).totalSen)}
              {live.status === "confirmed" ? " · stock has been deducted" : " · stock is untouched until you confirm"}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="secondary">
              <Link href={`/orders/${live.id}`}>
                <ShoppingBag /> View order
              </Link>
            </Button>
            {invoice ? (
              <Button asChild variant="secondary">
                <Link href={`/invoices/${invoice.id}`}>
                  <FileText /> Open invoice {invoice.number}
                </Link>
              </Button>
            ) : live.status !== "draft" ? (
              <Button
                variant="secondary"
                onClick={() => {
                  try {
                    const { invoice: inv } = actions.generateInvoice(live.id);
                    toast.success(`Invoice ${inv.number} generated`);
                  } catch (e) {
                    toast.error(readableError(e));
                  }
                }}
              >
                <FileText /> Generate invoice
              </Button>
            ) : null}
            <Button onClick={onReset}>
              Process another <ArrowRight />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const missing = (field: string) => extraction.missing_fields.includes(field);

  return (
    <Card>
      <CardHeader
        title="Review extracted order"
        description="Check and correct everything below. Fields the AI could not find are highlighted."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <EngineBadge engine={engine.engine} model={engine.model} />
            <ConfidenceBadge value={extraction.overall_confidence} />
          </div>
        }
      />
      <CardContent className="space-y-5">
        {engine.fallbackReason ? (
          <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <Info className="mt-0.5 size-3.5 shrink-0" /> {engine.fallbackReason}
          </p>
        ) : null}
        {extraction.warnings.length ? (
          <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {extraction.warnings.map((w) => (
              <li key={w} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {w}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Customer name" htmlFor="rv-name" hint={missing("customer.name") ? "Not found in message" : undefined}>
            <Input id="rv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk-in customer" className={cn(missing("customer.name") && !name && "border-amber-300 bg-amber-50/40")} />
          </Field>
          <Field label="Phone" htmlFor="rv-phone" hint={missing("customer.phone") ? "Not found in message" : undefined}>
            <Input id="rv-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="012-345 6789" className={cn(missing("customer.phone") && !phone && "border-amber-300 bg-amber-50/40")} />
          </Field>
          <Field label="Delivery address" htmlFor="rv-addr" hint={missing("customer.address") ? "Not found — leave blank for pickup" : undefined}>
            <Input id="rv-addr" value={address} onChange={(e) => setAddress(e.target.value)} className={cn(missing("customer.address") && !address && "border-amber-300 bg-amber-50/40")} />
          </Field>
          <Field label="Delivery date" htmlFor="rv-date" hint={deliveryDate ? formatDate(deliveryDate) : missing("delivery_date") ? "Not found in message" : undefined}>
            <Input id="rv-date" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className={cn(missing("delivery_date") && !deliveryDate && "border-amber-300 bg-amber-50/40")} />
          </Field>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Items</p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setItems((l) => [
                  ...l,
                  { key: `m${Date.now()}`, extractedName: "Manual item", name: "", productId: null, quantity: 1, unitPriceSen: 0, status: "unmatched", score: 0, resolved: false, quantityAssumed: false, candidates: [] },
                ])
              }
            >
              <Plus /> Add item
            </Button>
          </div>
          {items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No items were found. Add them manually.</p>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const product = item.productId ? products.find((p) => p.id === item.productId) : undefined;
                const candidateIds = new Set(item.candidates.map((c) => c.product_id));
                return (
                  <div
                    key={item.key}
                    className={cn(
                      "grid gap-3 rounded-xl border p-3 md:grid-cols-[1.6fr_0.6fr_0.8fr_0.7fr_auto] md:items-end",
                      !item.productId ? "border-red-200 bg-red-50/40" : !item.resolved ? "border-amber-200 bg-amber-50/40" : "border-border",
                    )}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">Heard / read:</span>
                        <span className="font-medium text-slate-800">“{item.extractedName}”</span>
                        <MatchChip item={item} />
                      </div>
                      <Select
                        aria-label={`Inventory product for ${item.extractedName}`}
                        value={item.productId ?? ""}
                        onChange={(e) => {
                          const p = products.find((x) => x.id === e.target.value);
                          update(item.key, p ? { productId: p.id, name: p.name, unitPriceSen: p.priceSen, resolved: true } : { productId: null, resolved: false, name: item.extractedName });
                        }}
                      >
                        <option value="">— Select inventory product —</option>
                        {item.candidates.length ? (
                          <optgroup label="Best matches">
                            {item.candidates.map((c) => (
                              <option key={c.product_id} value={c.product_id}>
                                {c.name} ({Math.round(c.score * 100)}%)
                              </option>
                            ))}
                          </optgroup>
                        ) : null}
                        <optgroup label="All products">
                          {products
                            .filter((p) => !candidateIds.has(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </optgroup>
                      </Select>
                      {item.productId && !item.resolved ? (
                        <button className="text-xs font-medium text-amber-700 hover:underline" onClick={() => update(item.key, { resolved: true })}>
                          ✓ Yes, this is the right product
                        </button>
                      ) : null}
                      {!item.productId ? (
                        <Input aria-label="Line description" value={item.name} placeholder="Description (custom line)" onChange={(e) => update(item.key, { name: e.target.value })} />
                      ) : null}
                    </div>
                    <Field label="Qty" hint={item.quantityAssumed ? "Assumed" : product ? `${product.stock} in stock` : undefined}>
                      <Input
                        type="number"
                        min={1}
                        value={item.quantity}
                        aria-invalid={item.quantity < 1 || (product && product.stock < item.quantity) || undefined}
                        onChange={(e) => update(item.key, { quantity: Math.max(0, Math.floor(Number(e.target.value) || 0)), quantityAssumed: false })}
                      />
                    </Field>
                    <Field label="Unit price">
                      <MoneyInput valueSen={item.unitPriceSen} onChange={(v) => update(item.key, { unitPriceSen: v ?? 0 })} ariaLabel="Unit price" />
                    </Field>
                    <div className="text-right md:pb-2">
                      <p className="text-[11px] text-muted-foreground">Line total</p>
                      <p className="tabular text-sm font-semibold text-slate-900">{formatRM(item.quantity * item.unitPriceSen)}</p>
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove item" onClick={() => setItems((l) => l.filter((x) => x.key !== item.key))}>
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            <Field label="Notes" htmlFor="rv-notes">
              <Textarea id="rv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-20" placeholder="Kurang pedas, delivery time, payment method…" />
            </Field>
            <details className="rounded-lg border border-border px-3 py-2 text-xs text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">Original input ({rawText.length} characters)</summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{rawText}</pre>
            </details>
          </div>
          <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
            <Row label="Subtotal" value={formatRM(totals.subtotalSen)} />
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">Delivery charge</span>
              <MoneyInput className="w-32" valueSen={deliveryChargeSen} onChange={(v) => setDeliveryChargeSen(v ?? 0)} ariaLabel="Delivery charge" />
            </div>
            <div className="border-t border-border pt-2">
              <Row label="Grand total" value={formatRM(totals.totalSen)} strong />
            </div>
            <p className="text-[11px] text-muted-foreground">Calculated by KedaiOS from your prices, not by AI.</p>
          </div>
        </div>

        {duplicates.length ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-medium">
              <TriangleAlert className="size-4" /> Possible duplicate order
            </p>
            <ul className="mt-1.5 space-y-0.5 text-xs">
              {duplicates.slice(0, 3).map((d) => (
                <li key={d.order.id}>
                  <Link className="font-medium underline" href={`/orders/${d.order.id}`} target="_blank">
                    {d.order.number}
                  </Link>{" "}
                  · {d.order.customer.name || "Walk-in"} · {formatRM(orderTotals(d.order).totalSen)} · {d.reason}
                </li>
              ))}
            </ul>
            <label className="mt-2 flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={dupAck} onChange={(e) => setDupAck(e.target.checked)} className="size-4 accent-brand-600" />
              I checked — this is a new, separate order
            </label>
          </div>
        ) : null}

        {stockIssues.length ? (
          <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {stockIssues.join(" · ")}. You can still save as draft or pending.
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" onClick={onReset}>
            <RotateCcw /> Start over
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {confirmBlocked ? <span className="text-xs text-muted-foreground sm:mr-2">{confirmBlocked}</span> : null}
            <Button variant="secondary" disabled={Boolean(blockedReason)} onClick={() => create("draft", false)}>
              Save as draft
            </Button>
            <Button variant="secondary" disabled={Boolean(blockedReason)} onClick={() => create("pending", false)}>
              Create pending order
            </Button>
            <Button disabled={Boolean(confirmBlocked)} onClick={() => create("pending", true)} title="Creates the order and deducts stock">
              <CheckCircle2 /> Approve & confirm
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function MatchChip({ item }: { item: ReviewItem }) {
  if (!item.productId) return <Badge tone="danger">Unknown product · select manually</Badge>;
  if (!item.resolved) return <Badge tone="warning">Suggested match {Math.round(item.score * 100)}% · please confirm</Badge>;
  if (item.status === "matched") return <Badge tone="success">Matched {Math.round(item.score * 100)}%</Badge>;
  return <Badge tone="success">Confirmed by you</Badge>;
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={strong ? "font-semibold text-slate-900" : "text-slate-600"}>{label}</span>
      <span className={cn("tabular", strong ? "text-base font-semibold text-slate-900" : "text-slate-800")}>{value}</span>
    </div>
  );
}

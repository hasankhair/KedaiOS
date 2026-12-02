"use client";

import { CircleAlert, Lock, PackageCheck, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { OrderStatusBadge } from "@/components/shared/status-badges";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Field, Input, Label, Select, Textarea } from "@/components/ui/input";
import { formatDate, relativeTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Order } from "@/lib/domain/schemas";
import {
  type DuplicateWarning,
  findPossibleDuplicates,
  ORDER_STATUS_LABELS,
  type OrderInput,
  orderTotals,
  zOrderInput,
} from "@/lib/services/order.service";
import { cn } from "@/lib/utils";

interface Line {
  key: string;
  id?: string;
  productId: string | null;
  name: string;
  qtyText: string;
  unitPriceSen: number | null;
}

type SubmitMode = "draft" | "pending" | "confirm" | "save";

let lineSeq = 0;
const newKey = () => `line-${++lineSeq}`;
const emptyLine = (): Line => ({ key: newKey(), productId: null, name: "", qtyText: "1", unitPriceSen: null });

function parseQty(text: string): number {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

export function OrderForm({
  order,
  initialCustomerId,
  onDone,
  onCancel,
}: {
  /** When set, the form edits this order. */
  order?: Order;
  initialCustomerId?: string | null;
  onDone?: (order: Order) => void;
  onCancel?: () => void;
}) {
  const { db, actions } = useStore();
  const router = useRouter();
  const uid = useId();
  const isEdit = !!order;
  const itemsLocked = !!order && order.status !== "draft" && order.status !== "pending";

  const [initialCustomer] = useState(() => {
    const id = order?.customerId ?? initialCustomerId ?? null;
    return id ? (db.customers.find((c) => c.id === id) ?? null) : null;
  });

  const [customerId, setCustomerId] = useState<string>(initialCustomer?.id ?? "");
  const [customer, setCustomer] = useState({
    name: order?.customer.name ?? initialCustomer?.name ?? "",
    phone: order?.customer.phone ?? initialCustomer?.phone ?? "",
    address: order?.customer.address ?? initialCustomer?.address ?? "",
  });
  const [lines, setLines] = useState<Line[]>(() =>
    order
      ? order.items.map((i) => ({ key: newKey(), id: i.id, productId: i.productId, name: i.name, qtyText: String(i.quantity), unitPriceSen: i.unitPriceSen }))
      : [emptyLine()],
  );
  const [discountSen, setDiscountSen] = useState<number | null>(order?.discountSen ?? 0);
  const [deliveryChargeSen, setDeliveryChargeSen] = useState<number | null>(order?.deliveryChargeSen ?? 0);
  const [deliveryDate, setDeliveryDate] = useState(order?.deliveryDate ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState(order?.deliveryAddress ?? "");
  const [notes, setNotes] = useState(order?.notes ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = useState<{ mode: SubmitMode; list: DuplicateWarning[] } | null>(null);

  const products = useMemo(
    () => db.products.filter((p) => !p.archived || lines.some((l) => l.productId === p.id)).sort((a, b) => a.name.localeCompare(b.name)),
    [db.products, lines],
  );
  const productById = useMemo(() => new Map(db.products.map((p) => [p.id, p])), [db.products]);
  const customers = useMemo(() => [...db.customers].sort((a, b) => a.name.localeCompare(b.name)), [db.customers]);

  const totals = orderTotals({
    items: lines.map((l) => ({
      id: l.key,
      productId: l.productId,
      name: l.name,
      quantity: Number.isFinite(parseQty(l.qtyText)) ? parseQty(l.qtyText) : 0,
      unitPriceSen: l.unitPriceSen ?? 0,
      unitCostSen: null,
    })),
    discountSen: discountSen ?? 0,
    deliveryChargeSen: deliveryChargeSen ?? 0,
  });

  const updateLine = (key: string, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDuplicates(null);
  };

  const pickCustomer = (id: string) => {
    setCustomerId(id);
    setDuplicates(null);
    const c = db.customers.find((x) => x.id === id);
    if (c) setCustomer({ name: c.name, phone: c.phone, address: c.address });
    else setCustomer({ name: "", phone: "", address: "" });
  };

  const pickProduct = (key: string, productId: string) => {
    const p = productById.get(productId);
    if (!p) updateLine(key, { productId: null });
    else updateLine(key, { productId: p.id, name: p.name, unitPriceSen: p.priceSen });
  };

  const buildInput = (): OrderInput => ({
    customerId: customerId || null,
    customer: { name: customer.name, phone: customer.phone, address: customer.address },
    items: lines.map((l) => ({
      ...(l.id ? { id: l.id } : {}),
      productId: l.productId,
      name: l.name,
      quantity: parseQty(l.qtyText),
      unitPriceSen: l.unitPriceSen ?? Number.NaN,
    })),
    discountSen: discountSen ?? 0,
    deliveryChargeSen: deliveryChargeSen ?? 0,
    deliveryDate: deliveryDate || null,
    deliveryAddress,
    notes,
    source: order?.source ?? "manual",
  });

  const submit = (mode: SubmitMode, force = false) => {
    const raw = buildInput();
    const errs: Record<string, string> = {};
    raw.items.forEach((i, idx) => {
      if (!Number.isFinite(i.quantity)) errs[`items.${idx}.quantity`] = "Enter a whole number";
      if (!Number.isFinite(i.unitPriceSen)) errs[`items.${idx}.unitPriceSen`] = "Enter a price";
    });
    const parsed = zOrderInput.safeParse(raw);
    if (!parsed.success) Object.assign(errs, { ...zodFieldErrors(parsed.error), ...errs });
    if (parsed.success && parsed.data.discountSen > totals.subtotalSen) errs.discountSen = "Discount cannot be more than the subtotal";
    if (Object.keys(errs).length || !parsed.success) {
      setErrors(errs);
      toast.error(errs.items ?? "Please fix the highlighted fields");
      return;
    }
    setErrors({});
    const input = parsed.data;

    if (!force && !itemsLocked) {
      const list = findPossibleDuplicates(db, input, new Date(), order?.id);
      if (list.length) {
        setDuplicates({ mode, list });
        return;
      }
    }
    setDuplicates(null);

    if (order) {
      const updated = runAction(() => actions.updateOrder(order.id, input), `Order ${order.number} updated`);
      if (updated) onDone?.(updated);
      return;
    }
    const created = runAction(
      () => actions.createOrder(input, { status: mode === "draft" ? "draft" : "pending", confirm: mode === "confirm" }),
      (o) => (mode === "confirm" ? `Order ${o.number} confirmed — stock deducted` : mode === "draft" ? `Draft ${o.number} saved` : `Order ${o.number} created`),
    );
    if (created) {
      if (onDone) onDone(created);
      else router.push(`/orders/${created.id}`);
    }
  };

  const fieldId = (name: string) => `${uid}-${name}`;
  const selectedCustomer = customerId ? db.customers.find((c) => c.id === customerId) : undefined;

  return (
    <form
      className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(isEdit ? "save" : "pending");
      }}
    >
      <div className="min-w-0 space-y-4">
        <Card>
          <CardHeader title="Customer" description="Pick an existing customer or type details for a new one. New customers are saved automatically." />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Customer" htmlFor={fieldId("customer")} className="sm:col-span-2">
              <Select id={fieldId("customer")} value={customerId} onChange={(e) => pickCustomer(e.target.value)}>
                <option value="">+ New / walk-in customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.phone ? ` · ${c.phone}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Name"
              htmlFor={fieldId("cname")}
              error={errors["customer.name"]}
              hint={selectedCustomer ? "Edit the name from the Customers tab." : "Leave blank for a walk-in customer."}
            >
              <Input
                id={fieldId("cname")}
                value={customer.name}
                disabled={!!selectedCustomer}
                onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))}
                aria-invalid={!!errors["customer.name"] || undefined}
              />
            </Field>
            <Field label="Phone" htmlFor={fieldId("cphone")} error={errors["customer.phone"]}>
              <Input id={fieldId("cphone")} type="tel" placeholder="012-345 6789" value={customer.phone} onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))} />
            </Field>
            <Field label="Address" htmlFor={fieldId("caddress")} error={errors["customer.address"]} className="sm:col-span-2">
              <Input id={fieldId("caddress")} value={customer.address} onChange={(e) => setCustomer((c) => ({ ...c, address: e.target.value }))} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader
            title="Items"
            description={itemsLocked ? undefined : "Link each line to a product so stock can be deducted when the order is confirmed."}
            action={
              itemsLocked ? null : (
                <Button variant="secondary" size="sm" onClick={() => setLines((ls) => [...ls, emptyLine()])} disabled={lines.length >= 50}>
                  <Plus /> Add line
                </Button>
              )
            }
          />
          <CardContent className="space-y-3">
            {itemsLocked ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <Lock className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Items, discount and delivery charge are locked because this order is {ORDER_STATUS_LABELS[order.status].toLowerCase()} and stock was
                  already deducted. To change them, cancel the order (stock is restored) and create a new one.
                </span>
              </div>
            ) : null}
            {errors.items ? (
              <p className="text-xs text-red-600" role="alert">
                {errors.items}
              </p>
            ) : null}
            <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_80px_120px_100px_36px] gap-2 px-1 md:grid">
              <Label>Product</Label>
              <Label>Item name</Label>
              <Label>Qty</Label>
              <Label>Unit price</Label>
              <Label className="text-right">Line total</Label>
              <span />
            </div>
            {lines.map((l, idx) => {
              const p = l.productId ? productById.get(l.productId) : undefined;
              const qty = parseQty(l.qtyText);
              const short = p && Number.isFinite(qty) && qty > p.stock && !itemsLocked;
              const lineTotal = Number.isFinite(qty) && l.unitPriceSen !== null ? qty * l.unitPriceSen : null;
              return (
                <div key={l.key} className="rounded-xl border border-border p-3 md:border-0 md:p-0">
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_80px_120px_100px_36px] md:items-start">
                    <div className="col-span-2 md:col-span-1">
                      <Label htmlFor={fieldId(`p${idx}`)} className="mb-1 block md:sr-only">
                        Product
                      </Label>
                      <Select id={fieldId(`p${idx}`)} value={l.productId ?? ""} disabled={itemsLocked} onChange={(e) => pickProduct(l.key, e.target.value)}>
                        <option value="">Not linked to a product</option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} ({prod.sku}){prod.archived ? " — archived" : ""}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="col-span-2 md:col-span-1">
                      <Label htmlFor={fieldId(`n${idx}`)} className="mb-1 block md:sr-only">
                        Item name
                      </Label>
                      <Input
                        id={fieldId(`n${idx}`)}
                        value={l.name}
                        disabled={itemsLocked}
                        placeholder="e.g. Kuih lapis (box)"
                        aria-invalid={!!errors[`items.${idx}.name`] || undefined}
                        onChange={(e) => updateLine(l.key, { name: e.target.value })}
                      />
                      {errors[`items.${idx}.name`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.name`]}</p> : null}
                    </div>
                    <div>
                      <Label htmlFor={fieldId(`q${idx}`)} className="mb-1 block md:sr-only">
                        Quantity
                      </Label>
                      <Input
                        id={fieldId(`q${idx}`)}
                        inputMode="numeric"
                        className="tabular text-right"
                        value={l.qtyText}
                        disabled={itemsLocked}
                        aria-invalid={!!errors[`items.${idx}.quantity`] || undefined}
                        onChange={(e) => updateLine(l.key, { qtyText: e.target.value })}
                      />
                      {errors[`items.${idx}.quantity`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.quantity`]}</p> : null}
                    </div>
                    <div>
                      <Label htmlFor={fieldId(`u${idx}`)} className="mb-1 block md:sr-only">
                        Unit price
                      </Label>
                      <MoneyInput
                        id={fieldId(`u${idx}`)}
                        valueSen={l.unitPriceSen}
                        allowEmpty
                        disabled={itemsLocked}
                        invalid={!!errors[`items.${idx}.unitPriceSen`]}
                        onChange={(sen) => updateLine(l.key, { unitPriceSen: sen })}
                      />
                      {errors[`items.${idx}.unitPriceSen`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.unitPriceSen`]}</p> : null}
                    </div>
                    <div className="tabular flex h-9 items-center text-sm font-medium text-slate-900 md:justify-end">
                      <span className="mr-1 text-xs font-normal text-muted-foreground md:hidden">Line total:</span>
                      {formatRM(lineTotal)}
                    </div>
                    <div className="flex justify-end">
                      {itemsLocked ? null : (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove line ${idx + 1}`}
                          disabled={lines.length <= 1}
                          onClick={() => {
                            setLines((ls) => ls.filter((x) => x.key !== l.key));
                            setDuplicates(null);
                          }}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </div>
                  {p ? (
                    <p className={cn("mt-1 flex items-center gap-1 px-1 text-xs", short ? "text-amber-700" : "text-muted-foreground")}>
                      {short ? <TriangleAlert className="size-3" /> : <PackageCheck className="size-3" />}
                      {p.stock} {p.unit} in stock
                      {short ? " — not enough to confirm this order" : ""}
                      {p.archived ? " · product is archived" : ""}
                    </p>
                  ) : !itemsLocked ? (
                    <p className="mt-1 px-1 text-xs text-muted-foreground">Unlinked lines can be saved, but the order cannot be confirmed until every line is linked.</p>
                  ) : null}
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Delivery & notes" />
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Delivery date" htmlFor={fieldId("ddate")} error={errors.deliveryDate}>
              <Input id={fieldId("ddate")} type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} />
            </Field>
            <Field label="Delivery address" htmlFor={fieldId("daddr")} error={errors.deliveryAddress} hint="Defaults to the customer's address.">
              <Input id={fieldId("daddr")} value={deliveryAddress} placeholder={customer.address || "Self pick-up"} onChange={(e) => setDeliveryAddress(e.target.value)} />
            </Field>
            <Field label="Notes" htmlFor={fieldId("notes")} error={errors.notes} className="sm:col-span-2">
              <Textarea id={fieldId("notes")} className="min-h-20" value={notes} placeholder="Special requests, packaging, payment notes…" onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <CardHeader title="Summary" action={order ? <OrderStatusBadge status={order.status} /> : null} />
          <CardContent className="space-y-3">
            <Field label="Discount" htmlFor={fieldId("disc")} error={errors.discountSen}>
              <MoneyInput id={fieldId("disc")} valueSen={discountSen} onChange={setDiscountSen} disabled={itemsLocked} invalid={!!errors.discountSen} />
            </Field>
            <Field label="Delivery charge" htmlFor={fieldId("deliv")} error={errors.deliveryChargeSen}>
              <MoneyInput id={fieldId("deliv")} valueSen={deliveryChargeSen} onChange={setDeliveryChargeSen} disabled={itemsLocked} />
            </Field>
            <dl className="space-y-1.5 border-t border-border pt-3 text-sm">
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
                <dt>Total</dt>
                <dd className="tabular">{formatRM(totals.totalSen)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

        {duplicates ? (
          <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
            <p className="flex items-center gap-1.5 font-semibold">
              <CircleAlert className="size-4" /> This may be a duplicate
            </p>
            <ul className="space-y-1 text-xs">
              {duplicates.list.map((d) => (
                <li key={d.order.id}>
                  <Link href={`/orders/${d.order.id}`} target="_blank" className="font-medium underline">
                    {d.order.number}
                  </Link>{" "}
                  · {d.order.customer.name || "Walk-in"} · {formatRM(orderTotals(d.order).totalSen)} · {relativeTime(d.order.createdAt)} ({formatDate(d.order.createdAt)})
                  <span className="block text-amber-700">{d.reason}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" onClick={() => submit(duplicates.mode, true)}>
                {isEdit ? "Save anyway" : "Create anyway"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDuplicates(null)}>
                Go back
              </Button>
            </div>
          </div>
        ) : null}

        <Card>
          <CardContent className="space-y-2">
            {isEdit ? (
              <>
                <Button type="submit" className="w-full">
                  Save changes
                </Button>
                <Button variant="secondary" className="w-full" onClick={onCancel}>
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <Button type="submit" className="w-full">
                  Create pending order
                </Button>
                <Button variant="success" className="w-full" onClick={() => submit("confirm")}>
                  <PackageCheck /> Create &amp; confirm
                </Button>
                <Button variant="secondary" className="w-full" onClick={() => submit("draft")}>
                  Save as draft
                </Button>
                <p className="pt-1 text-xs text-muted-foreground">
                  <strong className="font-medium text-slate-700">Pending</strong> and <strong className="font-medium text-slate-700">draft</strong> orders do not touch stock.{" "}
                  <strong className="font-medium text-slate-700">Create &amp; confirm</strong> deducts stock immediately; if any line is unlinked or short on
                  stock, nothing is saved.
                </p>
                {onCancel ? (
                  <Button variant="ghost" className="w-full" onClick={onCancel}>
                    Cancel
                  </Button>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}

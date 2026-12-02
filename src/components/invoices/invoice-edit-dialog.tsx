"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useActions } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Label, Textarea } from "@/components/ui/input";
import { errorMessage } from "@/lib/domain/errors";
import { formatRM } from "@/lib/domain/money";
import type { Invoice } from "@/lib/domain/schemas";
import { computeInvoiceTotals, type InvoiceEditInput, type InvoiceTotals, zInvoiceEditInput } from "@/lib/services/invoice.service";
import { formatTaxRate } from "./invoice-document";

interface Line {
  key: string;
  id?: string;
  productId: string | null;
  description: string;
  qtyText: string;
  unitPriceSen: number | null;
}

let seq = 0;
const nextKey = () => `il-${++seq}`;

function parseQty(text: string): number {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
}

export function InvoiceEditDialog({ invoice, open, onOpenChange }: { invoice: Invoice; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <EditForm invoice={invoice} onClose={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function EditForm({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const actions = useActions();
  const uid = useId();
  const fid = (n: string) => `${uid}-${n}`;
  const [customer, setCustomer] = useState({ ...invoice.customer });
  const [issueDate, setIssueDate] = useState(invoice.issueDate);
  const [dueDate, setDueDate] = useState(invoice.dueDate);
  const [lines, setLines] = useState<Line[]>(() =>
    invoice.items.map((i) => ({ key: nextKey(), id: i.id, productId: i.productId, description: i.description, qtyText: String(i.quantity), unitPriceSen: i.unitPriceSen })),
  );
  const [discountSen, setDiscountSen] = useState<number | null>(invoice.discountSen);
  const [deliveryChargeSen, setDeliveryChargeSen] = useState<number | null>(invoice.deliveryChargeSen);
  const [notes, setNotes] = useState(invoice.notes);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  let totals: InvoiceTotals | null = null;
  let totalsError: string | null = null;
  try {
    totals = computeInvoiceTotals(
      lines.map((l) => ({ quantity: Number.isFinite(parseQty(l.qtyText)) ? parseQty(l.qtyText) : 0, unitPriceSen: l.unitPriceSen ?? 0 })),
      discountSen ?? 0,
      deliveryChargeSen ?? 0,
      invoice.taxRateBps,
    );
  } catch (e) {
    totalsError = errorMessage(e);
  }
  const belowPaid = totals !== null && totals.totalSen < invoice.paidSen;

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const raw: InvoiceEditInput = {
      customer,
      issueDate,
      dueDate,
      items: lines.map((l) => ({
        ...(l.id ? { id: l.id } : {}),
        productId: l.productId,
        description: l.description,
        quantity: parseQty(l.qtyText),
        unitPriceSen: l.unitPriceSen ?? Number.NaN,
      })),
      discountSen: discountSen ?? 0,
      deliveryChargeSen: deliveryChargeSen ?? 0,
      notes,
    };
    const errs: Record<string, string> = {};
    raw.items.forEach((i, idx) => {
      if (!Number.isFinite(i.quantity) || i.quantity < 1) errs[`items.${idx}.quantity`] = "Whole number ≥ 1";
      if (!Number.isFinite(i.unitPriceSen)) errs[`items.${idx}.unitPriceSen`] = "Enter a price";
    });
    const parsed = zInvoiceEditInput.safeParse(raw);
    if (!parsed.success) Object.assign(errs, { ...zodFieldErrors(parsed.error), ...errs });
    if (dueDate && issueDate && dueDate < issueDate) errs.dueDate = "Due date cannot be before the invoice date";
    if (totalsError) errs.discountSen = totalsError;
    if (Object.keys(errs).length || !parsed.success) {
      setErrors(errs);
      toast.error(errs.items ?? "Please fix the highlighted fields");
      return;
    }
    setErrors({});
    const ok = runAction(() => actions.updateInvoice(invoice.id, parsed.data), `Invoice ${invoice.number} updated`);
    if (ok) onClose();
  };

  return (
    <DialogContent
      size="xl"
      title={`Edit ${invoice.number}`}
      description="Changes affect this invoice only. The source order, stock and revenue are not changed."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={fid("form")} disabled={belowPaid}>
            Save invoice
          </Button>
        </>
      }
    >
      <form id={fid("form")} onSubmit={save} noValidate className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-3">
          <Field label="Customer name" htmlFor={fid("name")} error={errors["customer.name"]} required>
            <Input id={fid("name")} value={customer.name} aria-invalid={!!errors["customer.name"] || undefined} onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))} />
          </Field>
          <Field label="Phone" htmlFor={fid("phone")} error={errors["customer.phone"]}>
            <Input id={fid("phone")} type="tel" value={customer.phone} onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))} />
          </Field>
          <Field label="Address" htmlFor={fid("addr")} error={errors["customer.address"]}>
            <Input id={fid("addr")} value={customer.address} onChange={(e) => setCustomer((c) => ({ ...c, address: e.target.value }))} />
          </Field>
          <Field label="Invoice date" htmlFor={fid("issue")} error={errors.issueDate} required>
            <Input id={fid("issue")} type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
          </Field>
          <Field label="Due date" htmlFor={fid("due")} error={errors.dueDate} required>
            <Input id={fid("due")} type="date" value={dueDate} min={issueDate} onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Line items</h4>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLines((ls) => [...ls, { key: nextKey(), productId: null, description: "", qtyText: "1", unitPriceSen: null }])}
            >
              <Plus /> Add line
            </Button>
          </div>
          {errors.items ? <p className="text-xs text-red-600">{errors.items}</p> : null}
          <div className="hidden grid-cols-[minmax(0,1fr)_80px_130px_110px_36px] gap-2 sm:grid">
            <Label>Description</Label>
            <Label>Qty</Label>
            <Label>Unit price</Label>
            <Label className="text-right">Amount</Label>
            <span />
          </div>
          {lines.map((l, idx) => {
            const q = parseQty(l.qtyText);
            return (
              <div key={l.key} className="grid grid-cols-[1fr_1fr] gap-2 rounded-xl border border-border p-2 sm:grid-cols-[minmax(0,1fr)_80px_130px_110px_36px] sm:border-0 sm:p-0">
                <div className="col-span-2 sm:col-span-1">
                  <Input
                    aria-label={`Line ${idx + 1} description`}
                    value={l.description}
                    aria-invalid={!!errors[`items.${idx}.description`] || undefined}
                    onChange={(e) => update(l.key, { description: e.target.value })}
                  />
                  {errors[`items.${idx}.description`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.description`]}</p> : null}
                </div>
                <div>
                  <Input
                    aria-label={`Line ${idx + 1} quantity`}
                    inputMode="numeric"
                    className="tabular text-right"
                    value={l.qtyText}
                    aria-invalid={!!errors[`items.${idx}.quantity`] || undefined}
                    onChange={(e) => update(l.key, { qtyText: e.target.value })}
                  />
                  {errors[`items.${idx}.quantity`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.quantity`]}</p> : null}
                </div>
                <div>
                  <MoneyInput
                    ariaLabel={`Line ${idx + 1} unit price`}
                    valueSen={l.unitPriceSen}
                    allowEmpty
                    invalid={!!errors[`items.${idx}.unitPriceSen`]}
                    onChange={(sen) => update(l.key, { unitPriceSen: sen })}
                  />
                  {errors[`items.${idx}.unitPriceSen`] ? <p className="mt-1 text-xs text-red-600">{errors[`items.${idx}.unitPriceSen`]}</p> : null}
                </div>
                <div className="tabular flex h-9 items-center text-sm font-medium text-slate-900 sm:justify-end">
                  {formatRM(Number.isFinite(q) && l.unitPriceSen !== null ? q * l.unitPriceSen : null)}
                </div>
                <div className="flex justify-end">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${idx + 1}`}
                    disabled={lines.length <= 1}
                    onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            );
          })}
        </section>

        <section className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Discount" htmlFor={fid("disc")} error={errors.discountSen}>
                <MoneyInput id={fid("disc")} valueSen={discountSen} onChange={setDiscountSen} invalid={!!errors.discountSen} />
              </Field>
              <Field label="Delivery charge" htmlFor={fid("deliv")} error={errors.deliveryChargeSen}>
                <MoneyInput id={fid("deliv")} valueSen={deliveryChargeSen} onChange={setDeliveryChargeSen} />
              </Field>
            </div>
            <Field label="Notes" htmlFor={fid("notes")} error={errors.notes} hint="Shown on the invoice.">
              <Textarea id={fid("notes")} className="min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </div>
          <dl className="space-y-1.5 self-start rounded-xl bg-slate-50 p-4 text-sm">
            {totals ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular">{formatRM(totals.subtotalSen)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Discount</dt>
                  <dd className="tabular">{totals.discountSen ? `− ${formatRM(totals.discountSen)}` : formatRM(0)}</dd>
                </div>
                {invoice.taxRateBps > 0 ? (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">
                      {invoice.taxLabel || "Tax"} ({formatTaxRate(invoice.taxRateBps)})
                    </dt>
                    <dd className="tabular">{formatRM(totals.taxSen)}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Delivery</dt>
                  <dd className="tabular">{formatRM(totals.deliveryChargeSen)}</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-2 font-semibold text-slate-900">
                  <dt>New total</dt>
                  <dd className="tabular">{formatRM(totals.totalSen)}</dd>
                </div>
                <div className="flex justify-between text-xs">
                  <dt className="text-muted-foreground">Already paid</dt>
                  <dd className="tabular">{formatRM(invoice.paidSen)}</dd>
                </div>
              </>
            ) : (
              <p className="text-xs text-red-600">{totalsError}</p>
            )}
            {belowPaid ? (
              <p className="pt-1 text-xs text-red-600" role="alert">
                The new total is less than the amount already paid. Increase the total to save.
              </p>
            ) : null}
          </dl>
        </section>
      </form>
    </DialogContent>
  );
}

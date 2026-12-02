"use client";

import { Info, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { todayBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { zInventoryPurchaseInput, type InventoryPurchaseInput } from "@/lib/services/expense.service";
import { ReceiptField } from "./receipt-field";

interface Line {
  key: number;
  productId: string;
  quantity: string;
  unitCostSen: number | null;
}

export function PurchaseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <PurchaseForm onDone={() => onOpenChange(false)} /> : null}</Dialog>;
}

function PurchaseForm({ onDone }: { onDone: () => void }) {
  const { db, actions } = useStore();
  const formId = useId();
  const id = (k: string) => `${formId}-${k}`;
  const products = db.products.filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name));
  const [supplierName, setSupplierName] = useState("");
  const [date, setDate] = useState(todayBusinessDate());
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [receiptImage, setReceiptImage] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([{ key: 1, productId: "", quantity: "1", unitCostSen: null }]);
  const [nextKey, setNextKey] = useState(2);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const qtyOf = (l: Line) => (/^\d+$/.test(l.quantity.trim()) ? Number(l.quantity) : NaN);
  // Display-only running total; the service computes and stores the authoritative amount.
  const total = lines.reduce((a, l) => {
    const q = qtyOf(l);
    return Number.isFinite(q) && l.unitCostSen !== null ? a + q * l.unitCostSen : a;
  }, 0);

  function submit(e: FormEvent) {
    e.preventDefault();
    const input: InventoryPurchaseInput = {
      supplierName,
      date,
      description,
      receiptImage,
      notes,
      items: lines.map((l) => ({ productId: l.productId, quantity: Number.isFinite(qtyOf(l)) ? qtyOf(l) : 0, unitCostSen: l.unitCostSen ?? -1 })),
    };
    const parsed = zInventoryPurchaseInput.safeParse(input);
    const errs = parsed.success ? {} : zodFieldErrors(parsed.error);
    lines.forEach((l, i) => {
      if (l.unitCostSen === null) errs[`items.${i}.unitCostSen`] = "Enter the unit cost";
    });
    const seen = new Set<string>();
    lines.forEach((l, i) => {
      if (l.productId && seen.has(l.productId)) errs[`items.${i}.productId`] = "Already added above — combine the quantities";
      seen.add(l.productId);
    });
    setErrors(errs);
    if (Object.keys(errs).length || !parsed.success) return;
    const ok = runAction(() => actions.createInventoryPurchase(parsed.data), (r) => `Stock purchase recorded (${formatRM(r.amountSen)}) — stock updated`);
    if (ok) onDone();
  }

  return (
    <DialogContent
      size="xl"
      title="Record stock purchase"
      description="For stock you bought to sell. After you confirm, stock goes up and each product's average cost is recalculated (weighted average)."
      footer={
        <>
          <span className="mr-auto self-center text-sm text-slate-600">
            Total <span className="tabular font-semibold text-slate-900">{formatRM(total)}</span>
          </span>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" form={formId} disabled={!products.length}>
            Confirm purchase &amp; update stock
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4" noValidate>
        <p className="flex gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Stock purchases are added to inventory value, not counted as operating expenses, so profit is not reduced twice. Have a supplier receipt?
            The{" "}
            <Link href="/brain?tab=receipt" className="font-medium underline">
              AI Brain receipt flow
            </Link>{" "}
            can read it and match items to your products for you to review.
          </span>
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Supplier" htmlFor={id("sup")} error={errors.supplierName}>
            <Input id={id("sup")} list={id("sup-list")} value={supplierName} onChange={(e) => setSupplierName(e.target.value)} autoComplete="off" placeholder="e.g. Pasar Borong Selayang" />
            <datalist id={id("sup-list")}>
              {db.suppliers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Date" htmlFor={id("date")} error={errors.date} required>
            <Input id={id("date")} type="date" value={date} max={todayBusinessDate()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Description" htmlFor={id("desc")} error={errors.description} hint="Optional">
            <Input id={id("desc")} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Stock purchase" />
          </Field>
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-xs font-medium text-slate-700">Products received</legend>
          {!products.length ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              You have no products yet.{" "}
              <Link href="/inventory" className="font-medium underline">
                Add products in Inventory
              </Link>{" "}
              first.
            </p>
          ) : null}
          <div className="hidden grid-cols-[1fr_6rem_9rem_7rem_2rem] gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid">
            <span>Product</span>
            <span>Qty</span>
            <span>Unit cost</span>
            <span className="text-right">Line total</span>
            <span />
          </div>
          {lines.map((l, i) => {
            const p = products.find((x) => x.id === l.productId);
            const q = qtyOf(l);
            const lineTotal = Number.isFinite(q) && l.unitCostSen !== null ? q * l.unitCostSen : null;
            const errFor = (k: string) => errors[`items.${i}.${k}`];
            return (
              <div key={l.key} className="grid grid-cols-2 gap-2 rounded-xl border border-border p-2 sm:grid-cols-[1fr_6rem_9rem_7rem_2rem] sm:items-start sm:border-0 sm:p-0">
                <div className="col-span-2 sm:col-span-1">
                  <Select
                    aria-label={`Product, line ${i + 1}`}
                    value={l.productId}
                    aria-invalid={!!errFor("productId") || undefined}
                    onChange={(e) => {
                      const prod = products.find((x) => x.id === e.target.value);
                      update(l.key, { productId: e.target.value, unitCostSen: l.unitCostSen ?? prod?.costSen ?? null });
                    }}
                  >
                    <option value="">Select a product…</option>
                    {products.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.sku})
                      </option>
                    ))}
                  </Select>
                  {errFor("productId") ? <p className="mt-1 text-xs text-red-600">{errFor("productId")}</p> : null}
                  {p ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      In stock {p.stock} {p.unit} · current avg. cost {p.costSen === null ? "unknown" : formatRM(p.costSen)}
                    </p>
                  ) : null}
                </div>
                <div>
                  <Input
                    aria-label={`Quantity, line ${i + 1}`}
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    value={l.quantity}
                    onChange={(e) => update(l.key, { quantity: e.target.value })}
                    aria-invalid={!!errFor("quantity") || undefined}
                  />
                  {errFor("quantity") ? <p className="mt-1 text-xs text-red-600">{errFor("quantity")}</p> : null}
                </div>
                <div>
                  <MoneyInput
                    ariaLabel={`Unit cost, line ${i + 1}`}
                    valueSen={l.unitCostSen}
                    onChange={(v) => update(l.key, { unitCostSen: v })}
                    allowEmpty
                    invalid={!!errFor("unitCostSen")}
                  />
                  {errFor("unitCostSen") ? <p className="mt-1 text-xs text-red-600">{errFor("unitCostSen")}</p> : null}
                </div>
                <p className="tabular self-center text-right text-sm font-medium text-slate-900 sm:h-9 sm:leading-9">{formatRM(lineTotal)}</p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove line ${i + 1}`}
                  className="justify-self-end"
                  disabled={lines.length === 1}
                  onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          {errors.items ? <p className="text-xs text-red-600">{errors.items}</p> : null}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setLines((ls) => [...ls, { key: nextKey, productId: "", quantity: "1", unitCostSen: null }]);
              setNextKey((k) => k + 1);
            }}
          >
            <Plus /> Add line
          </Button>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Notes" htmlFor={id("notes")} error={errors.notes}>
            <Textarea id={id("notes")} className="min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div>
            <ReceiptField value={receiptImage} onChange={setReceiptImage} />
            {errors.receiptImage ? <p className="mt-1 text-xs text-red-600">{errors.receiptImage}</p> : null}
          </div>
        </div>
      </form>
    </DialogContent>
  );
}

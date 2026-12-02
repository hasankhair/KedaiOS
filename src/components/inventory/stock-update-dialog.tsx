"use client";

import { ArrowRight, Info } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { StockBadge } from "@/components/shared/status-badges";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { formatRM } from "@/lib/domain/money";
import type { Product } from "@/lib/domain/schemas";
import { getStockStatus, zStockUpdateInput, type StockUpdateInput } from "@/lib/services/inventory.service";
import { cn } from "@/lib/utils";

type UpdateType = StockUpdateInput["type"];
type UpdateMode = StockUpdateInput["mode"];

const TYPE_OPTIONS: { value: UpdateType; label: string; hint: string }[] = [
  { value: "purchase", label: "Purchase (bought stock)", hint: "Adds stock and updates the average cost." },
  { value: "adjustment", label: "Manual adjustment", hint: "Stock count correction, damage, expiry or own use." },
  { value: "return", label: "Customer return", hint: "Item came back and can be sold again." },
];

export function StockUpdateDialog({ product, onOpenChange }: { product: Product | null; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={!!product} onOpenChange={onOpenChange}>
      {product ? <StockForm product={product} onDone={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function StockForm({ product, onDone }: { product: Product; onDone: () => void }) {
  const { actions } = useStore();
  const formId = useId();
  const [type, setType] = useState<UpdateType>("purchase");
  const [mode, setMode] = useState<UpdateMode>("add");
  const [quantity, setQuantity] = useState("");
  const [unitCostSen, setUnitCostSen] = useState<number | null>(product.costSen);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onlyAdd = type !== "adjustment";
  const effectiveMode: UpdateMode = onlyAdd ? "add" : mode;
  const qty = quantity.trim() === "" ? NaN : Number(quantity);
  const qtyValid = Number.isInteger(qty) && qty >= 0;
  // Preview only; the service recomputes and validates the real change.
  const resulting = !qtyValid ? null : effectiveMode === "add" ? product.stock + qty : effectiveMode === "remove" ? product.stock - qty : qty;
  const negative = resulting !== null && resulting < 0;

  function submit(e: FormEvent) {
    e.preventDefault();
    const input: StockUpdateInput = {
      productId: product.id,
      type,
      mode: effectiveMode,
      quantity: qtyValid ? qty : -1,
      unitCostSen: type === "purchase" ? unitCostSen : null,
      note,
    };
    const parsed = zStockUpdateInput.safeParse(input);
    const errs = parsed.success ? {} : zodFieldErrors(parsed.error);
    if (!qtyValid) errs.quantity = "Enter a whole number";
    if (type === "purchase" && unitCostSen === null && product.costSen === null) errs.unitCostSen = "Enter the unit cost so inventory value stays accurate";
    if (negative) errs.quantity = `Only ${product.stock} ${product.unit} in stock`;
    setErrors(errs);
    if (Object.keys(errs).length || !parsed.success) return;
    if (resulting === product.stock) {
      setErrors({ quantity: "This does not change the stock level" });
      return;
    }
    const ok = runAction(() => actions.updateStock(parsed.data), `${product.name}: stock now ${resulting} ${product.unit}`);
    if (ok !== undefined) onDone();
  }

  const id = (k: string) => `${formId}-${k}`;

  return (
    <DialogContent
      title={`Update stock · ${product.name}`}
      description="Every change is saved as a stock movement you can review later."
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" form={formId}>
            Save stock update
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4" noValidate>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-slate-50/70 px-4 py-3">
          <div>
            <p className="text-xs text-muted-foreground">Current stock</p>
            <p className="tabular text-lg font-semibold text-slate-900">
              {product.stock} <span className="text-sm font-normal text-muted-foreground">{product.unit}</span>
            </p>
          </div>
          <ArrowRight className="size-4 text-slate-400" aria-hidden />
          <div className="text-right">
            <p className="text-xs text-muted-foreground">After update</p>
            <p className={cn("tabular text-lg font-semibold", negative ? "text-red-600" : "text-slate-900")} aria-live="polite">
              {resulting ?? "—"} <span className="text-sm font-normal text-muted-foreground">{product.unit}</span>
            </p>
            {resulting !== null && !negative ? (
              <div className="mt-0.5">
                <StockBadge status={getStockStatus(product, resulting)} />
              </div>
            ) : null}
          </div>
        </div>

        <Field label="Type of change" htmlFor={id("type")} hint={TYPE_OPTIONS.find((t) => t.value === type)?.hint}>
          <Select id={id("type")} value={type} onChange={(e) => setType(e.target.value as UpdateType)}>
            {TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Change" htmlFor={id("mode")} error={errors.mode} hint={onlyAdd ? "Purchases and returns can only add stock." : undefined}>
            <Select id={id("mode")} value={effectiveMode} onChange={(e) => setMode(e.target.value as UpdateMode)} disabled={onlyAdd}>
              <option value="add">Add to stock</option>
              <option value="remove">Remove from stock</option>
              <option value="set">Set exact count</option>
            </Select>
          </Field>
          <Field label={effectiveMode === "set" ? `New stock count (${product.unit})` : `Quantity (${product.unit})`} htmlFor={id("qty")} error={errors.quantity} required>
            <Input
              id={id("qty")}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={!!errors.quantity || undefined}
              autoFocus
            />
          </Field>
        </div>

        {type === "purchase" ? (
          <Field
            label="Unit cost for this purchase"
            htmlFor={id("cost")}
            error={errors.unitCostSen}
            hint={`Your average cost is recalculated (weighted average of ${product.stock} existing at ${formatRM(product.costSen)} and the new units). Past orders keep their original cost.`}
          >
            <MoneyInput id={id("cost")} valueSen={unitCostSen} onChange={setUnitCostSen} allowEmpty invalid={!!errors.unitCostSen} />
          </Field>
        ) : null}

        <Field label="Note" htmlFor={id("note")} error={errors.note} hint="Optional, e.g. “Stock count 1 May” or “2 packs expired”.">
          <Textarea id={id("note")} className="min-h-16" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <p className="flex gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Stock for orders is handled automatically: confirming an order deducts it, cancelling a confirmed order puts it back. To record a supplier
          bill with several products, use Expenses → Record stock purchase.
        </p>
      </form>
    </DialogContent>
  );
}

"use client";

import { Boxes, CheckCircle2, Info, Plus, Receipt, RotateCcw, Trash2, TriangleAlert } from "lucide-react";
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
import { todayBusinessDate } from "@/lib/domain/dates";
import type { EngineInfo, ReceiptExtraction } from "@/lib/domain/extraction";
import { formatRM, toSen } from "@/lib/domain/money";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from "@/lib/domain/schemas";
import { weightedAverageCost } from "@/lib/services/inventory.service";
import { cn } from "@/lib/utils";

interface Line {
  key: string;
  name: string;
  productId: string | null;
  quantity: number;
  unitCostSen: number;
  include: boolean;
  score: number;
}

/** Review of an OCR'd supplier receipt; records an expense or a stock purchase only after confirmation. */
export function ReceiptReview({
  extraction,
  engine,
  rawText,
  receiptImage,
  onReset,
}: {
  extraction: ReceiptExtraction;
  engine: EngineInfo;
  rawText: string;
  receiptImage: string | null;
  onReset: () => void;
}) {
  const { db, actions } = useStore();
  const products = useMemo(() => db.products.filter((p) => !p.archived), [db.products]);
  const [supplier, setSupplier] = useState(extraction.supplier_name ?? "");
  const [date, setDate] = useState(extraction.receipt_date ?? todayBusinessDate());
  const [totalSen, setTotalSen] = useState<number | null>(extraction.total_amount !== null ? toSen(extraction.total_amount) : null);
  const [mode, setMode] = useState<"purchase" | "expense">(extraction.items.some((i) => i.matched_product_id) ? "purchase" : "expense");
  const [category, setCategory] = useState<ExpenseCategory>("other");
  const [description, setDescription] = useState(extraction.supplier_name ? `Receipt from ${extraction.supplier_name}` : "Supplier receipt");
  const [notes, setNotes] = useState("");
  const [attach, setAttach] = useState(Boolean(receiptImage));
  const [done, setDone] = useState<null | { kind: "purchase" | "expense"; amountSen: number }>(null);
  const [lines, setLines] = useState<Line[]>(() =>
    extraction.items.map((i, idx) => {
      const unit = i.unit_price ?? (i.line_total !== null && i.quantity ? i.line_total / i.quantity : 0);
      return {
        key: `r${idx}`,
        name: i.name,
        productId: i.matched_product_id,
        quantity: Math.max(1, Math.round(i.quantity || 1)),
        unitCostSen: toSen(unit),
        include: Boolean(i.matched_product_id),
        score: i.match_score ?? 0,
      };
    }),
  );
  const update = (key: string, patch: Partial<Line>) => setLines((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const included = lines.filter((l) => l.include);
  const purchaseTotal = included.reduce((a, l) => a + l.quantity * l.unitCostSen, 0);
  const excludedTotal = lines.filter((l) => !l.include).reduce((a, l) => a + l.quantity * l.unitCostSen, 0);
  const purchaseBlocked = !included.length
    ? "Tick at least one line linked to a product."
    : included.some((l) => !l.productId)
      ? "Every ticked line needs an inventory product."
      : new Set(included.map((l) => l.productId)).size !== included.length
        ? "Each product can appear only once."
        : null;
  const expenseBlocked = !totalSen ? "Enter the total amount." : !description.trim() ? "Enter a description." : null;

  const confirm = () => {
    try {
      const image = attach ? receiptImage : null;
      if (mode === "purchase") {
        const exp = actions.createInventoryPurchase({
          supplierName: supplier,
          date,
          description: description.trim(),
          receiptImage: image,
          notes: notes.trim(),
          items: included.map((l) => ({ productId: l.productId!, quantity: l.quantity, unitCostSen: l.unitCostSen })),
        });
        setDone({ kind: "purchase", amountSen: exp.amountSen });
        toast.success(`Stock purchase recorded — ${included.length} product(s) restocked`);
      } else {
        const exp = actions.createExpense({ description: description.trim(), category, amountSen: totalSen ?? 0, date, supplierName: supplier, receiptImage: image, notes: notes.trim() });
        setDone({ kind: "expense", amountSen: exp.amountSen });
        toast.success("Expense recorded");
      }
    } catch (e) {
      toast.error(readableError(e));
    }
  };

  if (done) {
    return (
      <Card className="border-emerald-200">
        <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="size-6" />
          </span>
          <p className="text-base font-semibold text-slate-900">{done.kind === "purchase" ? "Stock purchase recorded" : "Expense recorded"} · {formatRM(done.amountSen)}</p>
          <p className="max-w-md text-sm text-slate-600">
            {done.kind === "purchase"
              ? "Stock levels and weighted-average costs were updated. The purchase is shown as cash spent on stock, not as an operating expense."
              : "The expense now appears in your expense report and reduces net profit."}
          </p>
          <div className="flex gap-2">
            <Button asChild variant="secondary">
              <Link href={done.kind === "purchase" ? "/inventory" : "/expenses"}>{done.kind === "purchase" ? "View inventory" : "View expenses"}</Link>
            </Button>
            <Button onClick={onReset}>Scan another receipt</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Review receipt"
        description="Correct the OCR results, then choose how to record this receipt."
        action={
          <div className="flex flex-wrap gap-2">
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
        {extraction.warnings.length || extraction.missing_fields.length ? (
          <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {extraction.warnings.map((w) => (
              <li key={w} className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {w}
              </li>
            ))}
            {extraction.missing_fields.length ? (
              <li className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> Not found: {extraction.missing_fields.map((f) => f.replace(/_/g, " ")).join(", ")}
              </li>
            ) : null}
          </ul>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Supplier" htmlFor="rc-sup">
            <Input id="rc-sup" list="rc-suppliers" value={supplier} onChange={(e) => setSupplier(e.target.value)} className={cn(!extraction.supplier_name && !supplier && "border-amber-300 bg-amber-50/40")} />
            <datalist id="rc-suppliers">
              {db.suppliers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </Field>
          <Field label="Receipt date" htmlFor="rc-date">
            <Input id="rc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={cn(!extraction.receipt_date && "border-amber-300 bg-amber-50/40")} />
          </Field>
          <Field label="Receipt total" hint={extraction.total_amount === null ? "Total not found on receipt" : undefined}>
            <MoneyInput valueSen={totalSen} allowEmpty onChange={setTotalSen} ariaLabel="Receipt total" />
          </Field>
        </div>

        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How to record">
          <ModeCard active={mode === "purchase"} onClick={() => setMode("purchase")} icon={<Boxes />} title="Record as inventory purchase" body="Adds stock and updates weighted-average cost. Not counted as an operating expense." />
          <ModeCard active={mode === "expense"} onClick={() => setMode("expense")} icon={<Receipt />} title="Record as business expense" body="For supplies you don't track as stock (packaging, gas, cleaning…)." />
        </div>

        {mode === "purchase" ? (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Receipt lines</p>
              <Button size="sm" variant="ghost" onClick={() => setLines((l) => [...l, { key: `m${Date.now()}`, name: "", productId: null, quantity: 1, unitCostSen: 0, include: true, score: 0 }])}>
                <Plus /> Add line
              </Button>
            </div>
            <div className="space-y-2">
              {lines.map((l) => {
                const p = l.productId ? products.find((x) => x.id === l.productId) : undefined;
                const newCost = p ? weightedAverageCost(p.stock, p.costSen, l.quantity, l.unitCostSen) : null;
                return (
                  <div key={l.key} className={cn("grid gap-3 rounded-xl border p-3 md:grid-cols-[auto_1.5fr_0.5fr_0.8fr_0.7fr_auto] md:items-end", !l.include ? "border-dashed border-border opacity-70" : !l.productId ? "border-red-200 bg-red-50/40" : "border-border")}>
                    <label className="flex items-center gap-2 text-xs md:pb-2.5">
                      <input type="checkbox" className="size-4 accent-brand-600" checked={l.include} onChange={(e) => update(l.key, { include: e.target.checked })} aria-label={`Include ${l.name}`} />
                      <span className="md:hidden">Include</span>
                    </label>
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-muted-foreground">Receipt:</span>
                        <span className="font-medium text-slate-800">“{l.name || "manual line"}”</span>
                        {l.productId ? <Badge tone={l.score >= 0.75 ? "success" : "warning"}>{l.score ? `${Math.round(l.score * 100)}% match` : "Selected"}</Badge> : <Badge tone="neutral">Not a stock item?</Badge>}
                      </div>
                      <Select
                        aria-label="Inventory product"
                        value={l.productId ?? ""}
                        onChange={(e) => {
                          const prod = products.find((x) => x.id === e.target.value);
                          update(l.key, { productId: prod?.id ?? null, include: Boolean(prod) || l.include, score: prod ? 1 : 0, unitCostSen: l.unitCostSen || prod?.costSen || 0 });
                        }}
                      >
                        <option value="">— Link to inventory product —</option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Field label="Qty">
                      <Input type="number" min={1} value={l.quantity} onChange={(e) => update(l.key, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} />
                    </Field>
                    <Field label="Unit cost" hint={p && newCost !== null && l.include ? `Avg cost → ${formatRM(newCost)}` : undefined}>
                      <MoneyInput valueSen={l.unitCostSen} onChange={(v) => update(l.key, { unitCostSen: v ?? 0 })} ariaLabel="Unit cost" />
                    </Field>
                    <div className="text-right md:pb-2">
                      <p className="text-[11px] text-muted-foreground">Line total</p>
                      <p className="tabular text-sm font-semibold">{formatRM(l.quantity * l.unitCostSen)}</p>
                    </div>
                    <Button variant="ghost" size="icon-sm" aria-label="Remove line" onClick={() => setLines((x) => x.filter((y) => y.key !== l.key))}>
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <span className="text-slate-600">
                Stock purchase total <b className="tabular text-slate-900">{formatRM(purchaseTotal)}</b>
                {totalSen !== null && Math.abs(purchaseTotal + excludedTotal - totalSen) > 5 ? <span className="ml-2 text-xs text-amber-700">Receipt total is {formatRM(totalSen)}</span> : null}
              </span>
              {excludedTotal > 0 ? <span className="text-xs text-muted-foreground">{formatRM(excludedTotal)} of unticked lines will not be recorded — add them as a separate expense if needed.</span> : null}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Description" htmlFor="rc-desc">
              <Input id="rc-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
            </Field>
            <Field label="Category" htmlFor="rc-cat">
              <Select id="rc-cat" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
                {EXPENSE_CATEGORIES.filter((c) => c !== "inventory_purchases").map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
          <div className="space-y-3">
            <Field label="Notes" htmlFor="rc-notes">
              <Textarea id="rc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-16" />
            </Field>
            <details className="rounded-lg border border-border px-3 py-2 text-xs text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">OCR text</summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{rawText}</pre>
            </details>
          </div>
          {receiptImage ? (
            <label className="flex items-center gap-2 self-start rounded-lg border border-border p-2 text-xs text-slate-600">
              <input type="checkbox" className="size-4 accent-brand-600" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={receiptImage} alt="Receipt thumbnail" className="size-10 rounded object-cover" />
              Attach receipt image to the record
            </label>
          ) : null}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" onClick={onReset}>
            <RotateCcw /> Start over
          </Button>
          <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
            {(mode === "purchase" ? purchaseBlocked : expenseBlocked) ? <span className="text-xs text-muted-foreground">{mode === "purchase" ? purchaseBlocked : expenseBlocked}</span> : null}
            <Button disabled={Boolean(mode === "purchase" ? purchaseBlocked : expenseBlocked)} onClick={confirm}>
              <CheckCircle2 /> {mode === "purchase" ? `Confirm purchase & update stock (${formatRM(purchaseTotal)})` : `Record expense (${formatRM(totalSen ?? 0)})`}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ModeCard({ active, onClick, icon, title, body }: { active: boolean; onClick: () => void; icon: React.ReactNode; title: string; body: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn("flex items-start gap-3 rounded-xl border p-3 text-left transition-colors [&_svg]:size-4", active ? "border-brand-400 bg-brand-50 ring-2 ring-brand-100" : "border-border hover:bg-slate-50")}
    >
      <span className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg", active ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600")}>{icon}</span>
      <span>
        <span className="block text-sm font-medium text-slate-900">{title}</span>
        <span className="mt-0.5 block text-xs text-slate-600">{body}</span>
      </span>
    </button>
  );
}

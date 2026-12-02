"use client";

import { Info, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { ConfidenceBadge, EngineBadge } from "@/components/shared/status-badges";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { todayBusinessDate } from "@/lib/domain/dates";
import { parseMoneyToSen } from "@/lib/domain/money";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, type Expense, type ExpenseCategory } from "@/lib/domain/schemas";
import { zExpenseInput, type ExpenseInput } from "@/lib/services/expense.service";
import { PurchaseLinesTable } from "./purchase-lines-table";
import { ReceiptField, type ScanResult } from "./receipt-field";

const OPERATING_CATEGORIES = EXPENSE_CATEGORIES.filter((c) => c !== "inventory_purchases");

export function ExpenseFormDialog({ open, onOpenChange, expense }: { open: boolean; onOpenChange: (open: boolean) => void; expense?: Expense | null }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <ExpenseForm expense={expense ?? null} onDone={() => onOpenChange(false)} /> : null}</Dialog>;
}

function ExpenseForm({ expense, onDone }: { expense: Expense | null; onDone: () => void }) {
  const { db, actions } = useStore();
  const formId = useId();
  const isPurchase = expense?.kind === "inventory_purchase";
  const [description, setDescription] = useState(expense?.description ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "other");
  const [amountSen, setAmountSen] = useState<number | null>(expense?.amountSen ?? null);
  const [date, setDate] = useState(expense?.date ?? todayBusinessDate());
  const [supplierName, setSupplierName] = useState(expense?.supplierName ?? "");
  const [notes, setNotes] = useState(expense?.notes ?? "");
  const [receiptImage, setReceiptImage] = useState<string | null>(expense?.receiptImage ?? null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const id = (k: string) => `${formId}-${k}`;

  function applyScan(s: ScanResult) {
    setScan(s);
    const r = s.result;
    if (r.supplier_name) setSupplierName(r.supplier_name);
    if (r.receipt_date) setDate(r.receipt_date);
    if (!isPurchase && r.total_amount !== null) {
      const sen = parseMoneyToSen(r.total_amount);
      if (sen !== null) setAmountSen(sen);
    }
    if (!description.trim()) {
      const items = r.items.slice(0, 3).map((i) => i.name);
      setDescription(
        (r.supplier_name ? `Receipt from ${r.supplier_name}` : items.length ? items.join(", ") : "Receipt").slice(0, 200),
      );
    }
    setErrors({});
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const input: ExpenseInput = {
      description,
      category,
      amountSen: amountSen ?? 0,
      date,
      supplierName,
      receiptImage,
      notes,
    };
    const parsed = zExpenseInput.safeParse(input);
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const ok = expense
      ? runAction(() => actions.updateExpense(expense.id, parsed.data), "Expense updated")
      : runAction(() => actions.createExpense(parsed.data), "Expense recorded");
    if (ok) onDone();
  }

  const matched = scan ? scan.result.items.filter((i) => i.matched_product_id).length : 0;

  return (
    <DialogContent
      size="lg"
      title={expense ? (isPurchase ? "Edit stock purchase" : "Edit expense") : "Add expense"}
      description={
        isPurchase
          ? "You can change the description, date, supplier, notes and receipt."
          : "Rent, utilities, transport, marketing and other running costs. To buy stock, use “Record stock purchase”."
      }
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" form={formId}>
            {expense ? "Save changes" : "Save expense"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <ReceiptField value={receiptImage} onChange={setReceiptImage} onScanned={applyScan} />
        </div>

        {scan ? (
          <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/50 p-3 sm:col-span-2" role="status">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="size-4 text-brand-600" aria-hidden />
              <span className="text-sm font-medium text-slate-900">Draft filled from receipt</span>
              <EngineBadge engine={scan.engine.engine} model={scan.engine.model} />
              <ConfidenceBadge value={scan.result.overall_confidence} />
            </div>
            <p className="text-xs text-slate-700">
              <strong>Please check every field before saving.</strong> OCR and extraction can misread amounts and dates. Nothing is saved until you click
              Save.
            </p>
            {scan.engine.fallbackReason ? <p className="text-xs text-muted-foreground">{scan.engine.fallbackReason}</p> : null}
            {[...scan.result.warnings, ...scan.result.missing_fields.map((f) => `Could not find: ${f.replace(/_/g, " ")}`)].map((w) => (
              <p key={w} className="flex items-start gap-1.5 text-xs text-amber-800">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {w}
              </p>
            ))}
            {matched && !isPurchase ? (
              <p className="flex items-start gap-1.5 text-xs text-sky-800">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {matched} item(s) match products you sell. If this is stock, record it as a stock purchase instead (or use the{" "}
                <Link href="/brain?tab=receipt" className="font-medium underline">
                  AI Brain receipt flow
                </Link>
                ) so stock and cost are updated.
              </p>
            ) : null}
          </div>
        ) : null}

        <Field label="Description" htmlFor={id("desc")} error={errors.description} required className="sm:col-span-2">
          <Input id={id("desc")} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. TNB electricity April" aria-invalid={!!errors.description || undefined} />
        </Field>
        <Field
          label="Category"
          htmlFor={id("cat")}
          error={errors.category}
          hint={isPurchase ? "Stock purchases stay in “Inventory purchases” because they are tied to stock movements." : undefined}
        >
          <Select id={id("cat")} value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} disabled={isPurchase}>
            {(isPurchase ? EXPENSE_CATEGORIES : OPERATING_CATEGORIES).map((c) => (
              <option key={c} value={c}>
                {EXPENSE_CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Amount"
          htmlFor={id("amount")}
          error={errors.amountSen}
          hint={isPurchase ? "Calculated from the purchase lines. Delete and re-record the purchase to change it." : undefined}
          required
        >
          <MoneyInput id={id("amount")} valueSen={amountSen} onChange={setAmountSen} allowEmpty disabled={isPurchase} invalid={!!errors.amountSen} />
        </Field>
        <Field label="Date" htmlFor={id("date")} error={errors.date} required>
          <Input id={id("date")} type="date" value={date} max={todayBusinessDate()} onChange={(e) => setDate(e.target.value)} aria-invalid={!!errors.date || undefined} />
        </Field>
        <Field label="Supplier / payee" htmlFor={id("sup")} error={errors.supplierName} hint="Optional. Pick an existing one or type a new name.">
          <Input id={id("sup")} list={id("sup-list")} value={supplierName} onChange={(e) => setSupplierName(e.target.value)} autoComplete="off" />
          <datalist id={id("sup-list")}>
            {db.suppliers.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
        </Field>
        <Field label="Notes" htmlFor={id("notes")} error={errors.notes} className="sm:col-span-2">
          <Textarea id={id("notes")} className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {errors.receiptImage ? <p className="text-xs text-red-600 sm:col-span-2">{errors.receiptImage}</p> : null}

        {isPurchase && expense ? (
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-xs font-medium text-slate-700">Products received</p>
            <PurchaseLinesTable expense={expense} />
          </div>
        ) : null}
      </form>
    </DialogContent>
  );
}

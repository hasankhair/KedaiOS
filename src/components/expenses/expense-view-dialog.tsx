"use client";

import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatDate, formatDateTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { EXPENSE_CATEGORY_LABELS, type Expense } from "@/lib/domain/schemas";
import { KindBadge } from "./kind-badge";
import { PurchaseLinesTable } from "./purchase-lines-table";

export function ExpenseViewDialog({
  expense,
  onOpenChange,
  onEdit,
  onDelete,
}: {
  expense: Expense | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (e: Expense) => void;
  onDelete: (e: Expense) => void;
}) {
  return (
    <Dialog open={!!expense} onOpenChange={onOpenChange}>
      {expense ? (
        <DialogContent
          size="lg"
          title={expense.description}
          description={`${formatDate(expense.date)} · ${EXPENSE_CATEGORY_LABELS[expense.category]}`}
          footer={
            <>
              <Button variant="ghost" className="mr-auto text-red-600 hover:bg-red-50" onClick={() => onDelete(expense)}>
                <Trash2 /> Delete
              </Button>
              <Button variant="secondary" onClick={() => onEdit(expense)}>
                <Pencil /> Edit
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="tabular text-2xl font-semibold text-slate-900">{formatRM(expense.amountSen)}</span>
              <KindBadge kind={expense.kind} />
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Supplier / payee</dt>
                <dd className="text-slate-900">{expense.supplierName || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Recorded</dt>
                <dd className="text-slate-900">{formatDateTime(expense.createdAt)}</dd>
              </div>
              {expense.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Notes</dt>
                  <dd className="whitespace-pre-wrap text-slate-900">{expense.notes}</dd>
                </div>
              ) : null}
            </dl>
            {expense.kind === "inventory_purchase" ? (
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-700">Products received (added to stock)</p>
                <PurchaseLinesTable expense={expense} />
              </div>
            ) : null}
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-700">Receipt</p>
              {expense.receiptImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={expense.receiptImage} alt={`Receipt for ${expense.description}`} className="max-h-[70vh] w-full rounded-xl border border-border bg-slate-50 object-contain" />
              ) : (
                <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">No receipt attached. Use Edit to add one.</p>
              )}
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

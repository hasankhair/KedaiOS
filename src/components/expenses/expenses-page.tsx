"use client";

import { Banknote, Download, Eye, ImageIcon, MoreHorizontal, Package, PackagePlus, PieChart, Plus, Receipt, Search, Trash2, Wallet, Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { useStore } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { PeriodFilter, type PeriodValue } from "@/components/shared/period-filter";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { downloadFile, toCsv } from "@/lib/csv";
import { formatDate } from "@/lib/domain/dates";
import { formatRM, senToInput } from "@/lib/domain/money";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, type Expense, type ExpenseCategory } from "@/lib/domain/schemas";
import { resolvePeriod } from "@/lib/services/analytics.service";
import { expensesByCategory, inRange, operatingExpenses, stockPurchases } from "@/lib/services/finance.service";
import { cn } from "@/lib/utils";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { ExpenseViewDialog } from "./expense-view-dialog";
import { KindBadge } from "./kind-badge";
import { PurchaseDialog } from "./purchase-dialog";
import { tryAction } from "./try-action";

type KindFilter = "all" | Expense["kind"];

export function ExpensesPage() {
  const { db, actions } = useStore();
  const [period, setPeriod] = useState<PeriodValue>({ preset: "30d" });
  const now = useMemo(() => new Date(), []);
  const p = useMemo(() => resolvePeriod(period.preset, now, period.custom), [period, now]);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | ExpenseCategory>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [form, setForm] = useState<{ open: boolean; expense: Expense | null }>({ open: false, expense: null });
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [viewing, setViewing] = useState<Expense | null>(null);
  const [deleting, setDeleting] = useState<Expense | null>(null);

  const summary = useMemo(() => {
    const opex = operatingExpenses(db, p.range);
    const stock = stockPurchases(db, p.range);
    const byCat = expensesByCategory(db, p.range);
    const operatingCats = EXPENSE_CATEGORIES.filter((c) => c !== "inventory_purchases")
      .map((c) => ({ category: c, amountSen: byCat[c] }))
      .filter((c) => c.amountSen > 0)
      .sort((a, b) => b.amountSen - a.amountSen);
    return { opex, stock, total: opex + stock, operatingCats, biggest: operatingCats[0] ?? null };
  }, [db, p.range]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return db.expenses
      .filter((e) => inRange(e.date, p.range))
      .filter((e) => (category === "all" ? true : e.category === category))
      .filter((e) => (kind === "all" ? true : e.kind === kind))
      .filter((e) => !q || e.description.toLowerCase().includes(q) || e.supplierName.toLowerCase().includes(q) || e.notes.toLowerCase().includes(q))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [db.expenses, p.range, query, category, kind]);

  const filtersActive = query.trim() !== "" || category !== "all" || kind !== "all";
  const maxCat = Math.max(1, ...summary.operatingCats.map((c) => c.amountSen), summary.stock);

  function exportCsv() {
    const csv = toCsv(rows, [
      { header: "date", value: (e) => e.date },
      { header: "description", value: (e) => e.description },
      { header: "type", value: (e) => (e.kind === "inventory_purchase" ? "Stock purchase" : "Operating") },
      { header: "category", value: (e) => EXPENSE_CATEGORY_LABELS[e.category] },
      { header: "supplier", value: (e) => e.supplierName },
      { header: "amount_rm", value: (e) => senToInput(e.amountSen) },
      { header: "items", value: (e) => e.purchaseItems.map((i) => `${i.quantity} x ${i.name} @ ${senToInput(i.unitCostSen)}`).join("; ") },
      { header: "notes", value: (e) => e.notes },
      { header: "has_receipt", value: (e) => (e.receiptImage ? "yes" : "no") },
    ]);
    downloadFile(`kedaios-expenses-${p.range.start}-to-${p.range.end}.csv`, csv);
  }

  const openEdit = (e: Expense) => {
    setViewing(null);
    setForm({ open: true, expense: e });
  };
  const askDelete = (e: Expense) => {
    setViewing(null);
    setDeleting(e);
  };

  const rowActions = (e: Expense) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${e.description}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem onSelect={() => setViewing(e)}>
          <Eye /> View
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openEdit(e)}>
          <Pencil /> Edit
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem destructive onSelect={() => setDeleting(e)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses & Receipts"
        description={`Running costs and stock purchases · ${p.label}${p.preset === "custom" ? "" : ` (${formatDate(p.range.start)} – ${formatDate(p.range.end)})`}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setPurchaseOpen(true)}>
              <PackagePlus /> Record stock purchase
            </Button>
            <Button onClick={() => setForm({ open: true, expense: null })}>
              <Plus /> Add expense
            </Button>
          </>
        }
      />
      <PeriodFilter value={period} onChange={setPeriod} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Operating expenses" value={formatRM(summary.opex)} icon={<Receipt />} accent="amber" footer="reduces net profit" />
        <StatCard
          label="Stock purchases"
          value={formatRM(summary.stock)}
          icon={<Package />}
          accent="sky"
          footer="added to inventory value; reaches profit as COGS when sold, so it is not counted twice"
        />
        <StatCard label="Total cash out" value={formatRM(summary.total)} icon={<Wallet />} accent="slate" footer="operating + stock purchases" />
        <StatCard
          label="Biggest category"
          value={summary.biggest ? EXPENSE_CATEGORY_LABELS[summary.biggest.category] : "—"}
          icon={<PieChart />}
          accent="rose"
          footer={summary.biggest ? `${formatRM(summary.biggest.amountSen)} of operating expenses` : "no operating expenses"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Spending by category" description="Operating expenses, with stock purchases shown separately" />
          <CardContent>
            {summary.operatingCats.length || summary.stock ? (
              <ul className="space-y-3">
                {summary.operatingCats.map((c) => (
                  <CategoryBar key={c.category} label={EXPENSE_CATEGORY_LABELS[c.category]} amountSen={c.amountSen} max={maxCat} color="bg-amber-500" onClick={() => setCategory(c.category)} />
                ))}
                {summary.stock ? (
                  <li className="border-t border-dashed border-border pt-3">
                    <CategoryBarInner label="Stock purchases (not operating)" amountSen={summary.stock} max={maxCat} color="bg-sky-500" onClick={() => setKind("inventory_purchase")} />
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">No spending in this period.</p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <Input className="pl-9" placeholder="Search description, supplier, notes" aria-label="Search expenses" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <Select aria-label="Category" className="w-auto min-w-40" value={category} onChange={(e) => setCategory(e.target.value as "all" | ExpenseCategory)}>
              <option value="all">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {EXPENSE_CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Select aria-label="Type" className="w-auto min-w-36" value={kind} onChange={(e) => setKind(e.target.value as KindFilter)}>
              <option value="all">All types</option>
              <option value="operating">Operating</option>
              <option value="inventory_purchase">Stock purchase</option>
            </Select>
            <Button variant="secondary" onClick={exportCsv} disabled={!rows.length}>
              <Download /> CSV
            </Button>
          </div>

          {rows.length ? (
            <>
              <div className="hidden md:block">
                <Table>
                  <THead>
                    <tr>
                      <TH>Date</TH>
                      <TH>Description</TH>
                      <TH>Supplier</TH>
                      <TH className="text-right">Amount</TH>
                      <TH className="w-10">
                        <span className="sr-only">Actions</span>
                      </TH>
                    </tr>
                  </THead>
                  <tbody>
                    {rows.map((e) => (
                      <TR key={e.id} className="hover:bg-slate-50/60">
                        <TD className="tabular whitespace-nowrap text-xs">{formatDate(e.date)}</TD>
                        <TD>
                          <button className="text-left" onClick={() => setViewing(e)}>
                            <span className="flex items-center gap-1.5 font-medium text-slate-900 hover:text-brand-700">
                              {e.description}
                              {e.receiptImage ? <ImageIcon className="size-3.5 text-slate-400" aria-label="Has receipt" /> : null}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <KindBadge kind={e.kind} />
                              {EXPENSE_CATEGORY_LABELS[e.category]}
                            </span>
                          </button>
                        </TD>
                        <TD className="text-xs">{e.supplierName || "—"}</TD>
                        <TD className="tabular text-right font-medium text-slate-900">{formatRM(e.amountSen)}</TD>
                        <TD>{rowActions(e)}</TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              </div>
              <ul className="divide-y divide-border md:hidden">
                {rows.map((e) => (
                  <li key={e.id} className="flex items-start gap-2 p-3">
                    <button className="min-w-0 flex-1 text-left" onClick={() => setViewing(e)}>
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-slate-900">{e.description}</span>
                        <span className="tabular shrink-0 font-medium text-slate-900">{formatRM(e.amountSen)}</span>
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <KindBadge kind={e.kind} />
                        {formatDate(e.date)} · {EXPENSE_CATEGORY_LABELS[e.category]}
                        {e.supplierName ? ` · ${e.supplierName}` : ""}
                        {e.receiptImage ? <ImageIcon className="size-3.5" aria-label="Has receipt" /> : null}
                      </span>
                    </button>
                    {rowActions(e)}
                  </li>
                ))}
              </ul>
              <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
                {rows.length} record(s) · {formatRM(rows.reduce((a, e) => a + e.amountSen, 0))} shown
              </p>
            </>
          ) : (
            <EmptyState
              icon={<Banknote />}
              title={filtersActive ? "No expenses match" : "No expenses in this period"}
              description={filtersActive ? "Try a different search or clear the filters." : "Record a bill or a stock purchase, or choose a longer period."}
              action={
                filtersActive ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setCategory("all");
                      setKind("all");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button onClick={() => setForm({ open: true, expense: null })}>
                    <Plus /> Add expense
                  </Button>
                )
              }
            />
          )}
        </Card>
      </div>

      <ExpenseFormDialog open={form.open} expense={form.expense} onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))} />
      <PurchaseDialog open={purchaseOpen} onOpenChange={setPurchaseOpen} />
      <ExpenseViewDialog expense={viewing} onOpenChange={(o) => !o && setViewing(null)} onEdit={openEdit} onDelete={askDelete} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting?.kind === "inventory_purchase" ? "Delete stock purchase?" : "Delete expense?"}
        confirmLabel="Delete"
        description={
          deleting ? (
            <div className="space-y-2">
              <p>
                <strong>{deleting.description}</strong> · {formatRM(deleting.amountSen)} on {formatDate(deleting.date)}
              </p>
              {deleting.kind === "inventory_purchase" ? (
                <p>
                  The stock it added will be removed again ({deleting.purchaseItems.map((i) => `${i.quantity} × ${i.name}`).join(", ")}). If some of that stock
                  was already sold, deleting is blocked so your stock never goes negative.
                </p>
              ) : (
                <p>This removes it from your expense records and profit reports. This cannot be undone.</p>
              )}
            </div>
          ) : null
        }
        onConfirm={() => {
          if (!deleting) return;
          if (!tryAction(() => actions.deleteExpense(deleting.id), deleting.kind === "inventory_purchase" ? "Stock purchase deleted — stock removed" : "Expense deleted"))
            return false;
        }}
      />
    </div>
  );
}

function CategoryBar(props: { label: string; amountSen: number; max: number; color: string; onClick: () => void }) {
  return (
    <li>
      <CategoryBarInner {...props} />
    </li>
  );
}

function CategoryBarInner({ label, amountSen, max, color, onClick }: { label: string; amountSen: number; max: number; color: string; onClick: () => void }) {
  return (
    <button className="group block w-full text-left" onClick={onClick} title={`Filter list: ${label}`}>
      <span className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-700 group-hover:text-brand-700">{label}</span>
        <span className="tabular font-medium text-slate-900">{formatRM(amountSen)}</span>
      </span>
      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-100">
        <span className={cn("block h-full rounded-full", color)} style={{ width: `${Math.max(2, (amountSen / max) * 100)}%` }} />
      </span>
    </button>
  );
}

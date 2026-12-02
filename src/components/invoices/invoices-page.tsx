"use client";

import { AlarmClock, CircleDollarSign, Download, FileText, Info, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useDb } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { PaymentBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { downloadFile, toCsv } from "@/lib/csv";
import { formatDate, formatMonth, todayBusinessDate } from "@/lib/domain/dates";
import { formatRM, senToInput } from "@/lib/domain/money";
import type { Invoice } from "@/lib/domain/schemas";
import { balanceDue, isOverdue, PAYMENT_STATUS_LABELS, paymentStatus, type PaymentStatus } from "@/lib/services/invoice.service";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | PaymentStatus | "overdue";
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unpaid", label: "Unpaid" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
];
const PAGE_SIZE = 50;

function parseFilter(v: string | null): StatusFilter {
  if (v === "partial" || v === "partially-paid") return "partially_paid";
  return FILTERS.some((f) => f.value === v) ? (v as StatusFilter) : "all";
}

function matchesFilter(inv: Invoice, f: StatusFilter, now: Date): boolean {
  if (f === "all") return true;
  if (f === "overdue") return isOverdue(inv, now);
  return paymentStatus(inv) === f;
}

export function InvoicesPage() {
  const db = useDb();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const status = parseFilter(params.get("status"));
  const [query, setQuery] = useState("");
  const now = useMemo(() => new Date(), []);
  const today = todayBusinessDate(now);

  const setStatus = (s: StatusFilter) => {
    const next = new URLSearchParams(params.toString());
    if (s === "all") next.delete("status");
    else next.set("status", s);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const summary = useMemo(() => {
    const month = today.slice(0, 7);
    let outstanding = 0;
    let overdueCount = 0;
    let overdueSen = 0;
    let invoiced = 0;
    for (const inv of db.invoices) {
      outstanding += balanceDue(inv);
      invoiced += inv.totalSen;
      if (isOverdue(inv, now)) {
        overdueCount += 1;
        overdueSen += balanceDue(inv);
      }
    }
    const monthPayments = db.payments.filter((p) => p.date.startsWith(month));
    return {
      outstanding,
      overdueCount,
      overdueSen,
      invoiced,
      paidThisMonth: monthPayments.reduce((a, p) => a + p.amountSen, 0),
      paymentsThisMonth: monthPayments.length,
      unpaidCount: db.invoices.filter((i) => paymentStatus(i) !== "paid").length,
    };
  }, [db.invoices, db.payments, now, today]);

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    const orderNumbers = new Map(db.orders.map((o) => [o.id, o.number]));
    return db.invoices
      .filter((inv) => {
        if (!q) return true;
        const orderNo = inv.orderId ? (orderNumbers.get(inv.orderId) ?? "") : "";
        return (
          inv.number.toLowerCase().includes(q) ||
          inv.customer.name.toLowerCase().includes(q) ||
          (qDigits.length >= 3 && inv.customer.phone.replace(/\D/g, "").includes(qDigits)) ||
          orderNo.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number));
  }, [db.invoices, db.orders, query]);

  const counts = useMemo(() => {
    const c = {} as Record<StatusFilter, number>;
    for (const f of FILTERS) c[f.value] = searched.filter((inv) => matchesFilter(inv, f.value, now)).length;
    return c;
  }, [searched, now]);
  const filtered = useMemo(() => searched.filter((inv) => matchesFilter(inv, status, now)), [searched, status, now]);

  const filterKey = `${query}|${status}`;
  const [page, setPage] = useState({ key: filterKey, limit: PAGE_SIZE });
  const limit = page.key === filterKey ? page.limit : PAGE_SIZE;
  const visible = filtered.slice(0, limit);

  const exportCsv = () => {
    if (!filtered.length) {
      toast.error("No invoices to export");
      return;
    }
    const orderNumbers = new Map(db.orders.map((o) => [o.id, o.number]));
    const csv = toCsv(filtered, [
      { header: "Invoice #", value: (i) => i.number },
      { header: "Order #", value: (i) => (i.orderId ? (orderNumbers.get(i.orderId) ?? "") : "") },
      { header: "Customer", value: (i) => i.customer.name },
      { header: "Phone", value: (i) => i.customer.phone },
      { header: "Issue date", value: (i) => formatDate(i.issueDate) },
      { header: "Due date", value: (i) => formatDate(i.dueDate) },
      { header: "Subtotal (RM)", value: (i) => senToInput(i.subtotalSen) },
      { header: "Discount (RM)", value: (i) => senToInput(i.discountSen) },
      { header: "Delivery (RM)", value: (i) => senToInput(i.deliveryChargeSen) },
      { header: "Tax (RM)", value: (i) => senToInput(i.taxSen) },
      { header: "Total (RM)", value: (i) => senToInput(i.totalSen) },
      { header: "Paid (RM)", value: (i) => senToInput(i.paidSen) },
      { header: "Balance (RM)", value: (i) => senToInput(balanceDue(i)) },
      { header: "Status", value: (i) => (isOverdue(i, now) ? "Overdue" : PAYMENT_STATUS_LABELS[paymentStatus(i)]) },
    ]);
    downloadFile(`invoices-${today}.csv`, csv);
    toast.success(`Exported ${filtered.length} invoice(s)`);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invoices"
        description={
          <>
            Invoices are generated from <Link href="/orders" className="font-medium text-brand-700 hover:underline">orders</Link>. Open an order and click
            “Generate invoice”. Invoices track what customers owe; revenue is recognised when the order is completed.
          </>
        }
        actions={
          <Button variant="secondary" onClick={exportCsv}>
            <Download /> Export CSV
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Outstanding balance" value={formatRM(summary.outstanding)} icon={<Wallet />} accent="amber" footer={`${summary.unpaidCount} invoice(s) not fully paid`} />
        <StatCard
          label="Overdue"
          value={summary.overdueCount}
          icon={<AlarmClock />}
          accent={summary.overdueCount ? "rose" : "emerald"}
          footer={summary.overdueCount ? `${formatRM(summary.overdueSen)} past due date` : "nothing overdue"}
        />
        <StatCard
          label="Paid this month"
          value={formatRM(summary.paidThisMonth)}
          icon={<CircleDollarSign />}
          accent="emerald"
          footer={`${summary.paymentsThisMonth} payment(s) in ${formatMonth(today)}`}
        />
        <StatCard label="Total invoiced" value={formatRM(summary.invoiced)} icon={<FileText />} accent="slate" footer={`${db.invoices.length} invoice(s), all time`} />
      </div>

      <Card className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search invoices" placeholder="Search invoice #, order #, customer or phone" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by payment status">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={status === f.value}
              onClick={() => setStatus(f.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                status === f.value ? "border-brand-300 bg-brand-50 text-brand-700" : "border-border bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {f.label}
              <span className={cn("tabular rounded-full px-1.5 text-[10px]", status === f.value ? "bg-brand-100" : "bg-slate-100")}>{counts[f.value]}</span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {visible.length === 0 ? (
          db.invoices.length === 0 ? (
            <EmptyState
              icon={<FileText />}
              title="No invoices yet"
              description="Invoices are created from orders. Open a pending or confirmed order and click “Generate invoice”."
              action={
                <Button asChild>
                  <Link href="/orders">Go to orders</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="No invoices match"
              description="Try a different search or status."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setStatus("all");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <tr>
                    <TH>Invoice #</TH>
                    <TH>Customer</TH>
                    <TH>Issue date</TH>
                    <TH>Due date</TH>
                    <TH className="text-right">Total</TH>
                    <TH className="text-right">Paid</TH>
                    <TH className="text-right">Balance</TH>
                    <TH>Status</TH>
                  </tr>
                </THead>
                <tbody>
                  {visible.map((inv) => {
                    const overdue = isOverdue(inv, now);
                    return (
                      <TR key={inv.id} className="cursor-pointer hover:bg-slate-50" onClick={() => router.push(`/invoices/${inv.id}`)}>
                        <TD className="font-medium text-slate-900">
                          <Link href={`/invoices/${inv.id}`} className="hover:text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                            {inv.number}
                          </Link>
                        </TD>
                        <TD>
                          <div className="max-w-48 truncate text-slate-900">{inv.customer.name}</div>
                          {inv.customer.phone ? <div className="text-xs text-muted-foreground">{inv.customer.phone}</div> : null}
                        </TD>
                        <TD className="tabular whitespace-nowrap">{formatDate(inv.issueDate)}</TD>
                        <TD className={cn("tabular whitespace-nowrap", overdue && "font-medium text-red-600")}>{formatDate(inv.dueDate)}</TD>
                        <TD className="tabular text-right">{formatRM(inv.totalSen)}</TD>
                        <TD className="tabular text-right">{formatRM(inv.paidSen)}</TD>
                        <TD className="tabular text-right font-medium text-slate-900">{formatRM(balanceDue(inv))}</TD>
                        <TD>
                          <PaymentBadge status={paymentStatus(inv)} overdue={overdue} />
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {visible.map((inv) => {
                const overdue = isOverdue(inv, now);
                return (
                  <li key={inv.id}>
                    <Link href={`/invoices/${inv.id}`} className="block space-y-1.5 px-4 py-3 hover:bg-slate-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{inv.number}</span>
                        <PaymentBadge status={paymentStatus(inv)} overdue={overdue} />
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate text-slate-700">{inv.customer.name}</span>
                        <span className="tabular shrink-0 font-medium text-slate-900">{formatRM(inv.totalSen)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className={cn(overdue && "text-red-600")}>Due {formatDate(inv.dueDate)}</span>
                        <span>Balance {formatRM(balanceDue(inv))}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Info className="size-3.5" /> Showing {visible.length} of {filtered.length} invoice(s)
              </span>
              {visible.length < filtered.length ? (
                <Button variant="secondary" size="sm" onClick={() => setPage({ key: filterKey, limit: limit + PAGE_SIZE })}>
                  Show more
                </Button>
              ) : null}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}

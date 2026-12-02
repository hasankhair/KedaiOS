"use client";

import { Download, Plus, Search, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useDb } from "@/components/providers/store-provider";
import { OrderStatusBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { toCsv, downloadFile } from "@/lib/csv";
import { addDays, formatDate, relativeTime, todayBusinessDate, toBusinessDate } from "@/lib/domain/dates";
import { formatRM, senToInput } from "@/lib/domain/money";
import { ORDER_STATUSES, type Order, type OrderStatus } from "@/lib/domain/schemas";
import { ORDER_STATUS_LABELS, orderTotals } from "@/lib/services/order.service";
import { cn } from "@/lib/utils";
import { SOURCE_LABELS, SourceBadge } from "./order-badges";

type DatePreset = "all" | "today" | "7d" | "30d" | "custom";
const DATE_LABELS: Record<DatePreset, string> = { all: "All time", today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", custom: "Custom range" };
const PAGE_SIZE = 50;

export function itemsSummary(order: Pick<Order, "items">): string {
  const first = order.items.slice(0, 2).map((i) => `${i.quantity}× ${i.name}`);
  const more = order.items.length - first.length;
  return more > 0 ? `${first.join(", ")} +${more} more` : first.join(", ");
}

export function OrdersTab() {
  const db = useDb();
  const router = useRouter();
  const now = useMemo(() => new Date(), []);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [preset, setPreset] = useState<DatePreset>("all");
  const today = todayBusinessDate(now);
  const [from, setFrom] = useState(addDays(today, -30));
  const [to, setTo] = useState(today);

  const range = useMemo<{ start: string; end: string } | null>(() => {
    switch (preset) {
      case "today":
        return { start: today, end: today };
      case "7d":
        return { start: addDays(today, -6), end: today };
      case "30d":
        return { start: addDays(today, -29), end: today };
      case "custom":
        return from && to ? { start: from <= to ? from : to, end: from <= to ? to : from } : null;
      default:
        return null;
    }
  }, [preset, today, from, to]);

  // Orders matching search + date (status counts are computed from this set).
  const base = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return db.orders
      .filter((o) => {
        if (range) {
          const d = toBusinessDate(o.createdAt);
          if (d < range.start || d > range.end) return false;
        }
        if (!q) return true;
        if (o.number.toLowerCase().includes(q) || o.customer.name.toLowerCase().includes(q)) return true;
        if (qDigits.length >= 3 && o.customer.phone.replace(/\D/g, "").includes(qDigits)) return true;
        return o.items.some((i) => i.name.toLowerCase().includes(q));
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [db.orders, query, range]);

  const counts = useMemo(() => {
    const c: Record<OrderStatus | "all", number> = { all: base.length, draft: 0, pending: 0, confirmed: 0, processing: 0, completed: 0, cancelled: 0 };
    for (const o of base) c[o.status] += 1;
    return c;
  }, [base]);

  const filtered = useMemo(() => (status === "all" ? base : base.filter((o) => o.status === status)), [base, status]);

  // Reset pagination whenever the filters change.
  const filterKey = `${query}|${status}|${preset}|${from}|${to}`;
  const [page, setPage] = useState({ key: filterKey, limit: PAGE_SIZE });
  const limit = page.key === filterKey ? page.limit : PAGE_SIZE;
  const visible = filtered.slice(0, limit);

  const exportCsv = () => {
    if (!filtered.length) {
      toast.error("No orders to export");
      return;
    }
    const csv = toCsv(filtered, [
      { header: "Order #", value: (o) => o.number },
      { header: "Created", value: (o) => formatDate(o.createdAt) },
      { header: "Status", value: (o) => ORDER_STATUS_LABELS[o.status] },
      { header: "Source", value: (o) => SOURCE_LABELS[o.source] },
      { header: "Customer", value: (o) => o.customer.name },
      { header: "Phone", value: (o) => o.customer.phone },
      { header: "Items", value: (o) => o.items.map((i) => `${i.quantity}x ${i.name}`).join("; ") },
      { header: "Subtotal (RM)", value: (o) => senToInput(orderTotals(o).subtotalSen) },
      { header: "Discount (RM)", value: (o) => senToInput(o.discountSen) },
      { header: "Delivery (RM)", value: (o) => senToInput(o.deliveryChargeSen) },
      { header: "Total (RM)", value: (o) => senToInput(orderTotals(o).totalSen) },
      { header: "Delivery date", value: (o) => (o.deliveryDate ? formatDate(o.deliveryDate) : "") },
      { header: "Completed", value: (o) => (o.completedAt ? formatDate(o.completedAt) : "") },
    ]);
    downloadFile(`orders-${today}.csv`, csv);
    toast.success(`Exported ${filtered.length} order(s)`);
  };

  const hasFilters = query.trim() !== "" || status !== "all" || preset !== "all";

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search orders"
              placeholder="Search order #, customer, phone or item"
              className="pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Date range" className="w-40" value={preset} onChange={(e) => setPreset(e.target.value as DatePreset)}>
              {(Object.keys(DATE_LABELS) as DatePreset[]).map((p) => (
                <option key={p} value={p}>
                  {DATE_LABELS[p]}
                </option>
              ))}
            </Select>
            {preset === "custom" ? (
              <>
                <Input type="date" aria-label="From date" className="w-38" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
                <span className="text-xs text-muted-foreground">to</span>
                <Input type="date" aria-label="To date" className="w-38" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
              </>
            ) : null}
            <Button variant="secondary" onClick={exportCsv}>
              <Download /> Export CSV
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          {(["all", ...ORDER_STATUSES] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                status === s ? "border-brand-300 bg-brand-50 text-brand-700" : "border-border bg-white text-slate-600 hover:bg-slate-50",
              )}
            >
              {s === "all" ? "All" : ORDER_STATUS_LABELS[s]}
              <span className={cn("tabular rounded-full px-1.5 text-[10px]", status === s ? "bg-brand-100" : "bg-slate-100")}>{counts[s]}</span>
            </button>
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {visible.length === 0 ? (
          db.orders.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag />}
              title="No orders yet"
              description="Create an order manually, or paste a WhatsApp message into the Business Brain."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button asChild>
                    <Link href="/orders/new">
                      <Plus /> New order
                    </Link>
                  </Button>
                  <Button asChild variant="secondary">
                    <Link href="/brain">Open Business Brain</Link>
                  </Button>
                </div>
              }
            />
          ) : (
            <EmptyState
              icon={<Search />}
              title="No orders match your filters"
              description="Try a different search, status or date range."
              action={
                hasFilters ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setStatus("all");
                      setPreset("all");
                    }}
                  >
                    Clear filters
                  </Button>
                ) : null
              }
            />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <tr>
                    <TH>Order #</TH>
                    <TH>Customer</TH>
                    <TH>Items</TH>
                    <TH className="text-right">Total</TH>
                    <TH>Status</TH>
                    <TH>Source</TH>
                    <TH>Created</TH>
                  </tr>
                </THead>
                <tbody>
                  {visible.map((o) => (
                    <TR
                      key={o.id}
                      className="cursor-pointer hover:bg-slate-50"
                      onClick={() => router.push(`/orders/${o.id}`)}
                    >
                      <TD className="font-medium text-slate-900">
                        <Link href={`/orders/${o.id}`} className="hover:text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                          {o.number}
                        </Link>
                      </TD>
                      <TD>
                        <div className="max-w-44 truncate text-slate-900">{o.customer.name || "Walk-in customer"}</div>
                        {o.customer.phone ? <div className="text-xs text-muted-foreground">{o.customer.phone}</div> : null}
                      </TD>
                      <TD>
                        <div className="max-w-64 truncate text-xs text-slate-600" title={itemsSummary(o)}>
                          {itemsSummary(o)}
                        </div>
                      </TD>
                      <TD className="tabular text-right font-medium text-slate-900">{formatRM(orderTotals(o).totalSen)}</TD>
                      <TD>
                        <OrderStatusBadge status={o.status} />
                      </TD>
                      <TD>
                        <SourceBadge source={o.source} />
                      </TD>
                      <TD className="whitespace-nowrap">
                        <div className="tabular">{formatDate(o.createdAt)}</div>
                        <div className="text-xs text-muted-foreground">{relativeTime(o.createdAt, now)}</div>
                      </TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {visible.map((o) => (
                <li key={o.id}>
                  <Link href={`/orders/${o.id}`} className="block space-y-1.5 px-4 py-3 hover:bg-slate-50">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{o.number}</span>
                      <span className="tabular text-sm font-semibold text-slate-900">{formatRM(orderTotals(o).totalSen)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-slate-700">{o.customer.name || "Walk-in customer"}</span>
                      <span className="shrink-0 text-muted-foreground">{relativeTime(o.createdAt, now)}</span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{itemsSummary(o)}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <OrderStatusBadge status={o.status} />
                      <SourceBadge source={o.source} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>
                Showing {visible.length} of {filtered.length} order(s)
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

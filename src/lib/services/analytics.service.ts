import {
  addDays,
  businessDateTimeToIso,
  daysBetweenInclusive,
  endOfMonth,
  formatDate,
  formatMonth,
  formatShortDate,
  startOfMonth,
  toBusinessDate,
  todayBusinessDate,
} from "@/lib/domain/dates";
import { formatRM, percentChange } from "@/lib/domain/money";
import { EXPENSE_CATEGORY_LABELS, type Database, type Order, type Product } from "@/lib/domain/schemas";
import { type DateRange, inRange, profitAndLoss, recognisedOrders } from "./finance.service";
import { getStockStatus, inventoryValuation, stockAsOf, type StockStatus } from "./inventory.service";
import { balanceDue, paymentStatus } from "./invoice.service";
import { orderTotals, STOCK_HOLDING_STATUSES } from "./order.service";

export type PeriodPreset = "today" | "7d" | "30d" | "90d" | "custom";
export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  custom: "Custom range",
};

export type Bucket = "day" | "week" | "month";

export interface Period {
  preset: PeriodPreset;
  range: DateRange;
  previous: DateRange;
  bucket: Bucket;
  label: string;
  days: number;
}

export function resolvePeriod(preset: PeriodPreset, now: Date, custom?: DateRange): Period {
  const today = todayBusinessDate(now);
  let range: DateRange;
  switch (preset) {
    case "today":
      range = { start: today, end: today };
      break;
    case "7d":
      range = { start: addDays(today, -6), end: today };
      break;
    case "30d":
      range = { start: addDays(today, -29), end: today };
      break;
    case "90d":
      range = { start: addDays(today, -89), end: today };
      break;
    case "custom": {
      const start = custom?.start ?? addDays(today, -29);
      const end = custom?.end ?? today;
      range = start <= end ? { start, end } : { start: end, end: start };
      break;
    }
  }
  const days = daysBetweenInclusive(range.start, range.end);
  const previous = { start: addDays(range.start, -days), end: addDays(range.start, -1) };
  const bucket: Bucket = days <= 31 ? "day" : days <= 120 ? "week" : "month";
  const label = preset === "custom" ? `${formatDate(range.start)} – ${formatDate(range.end)}` : PERIOD_LABELS[preset];
  return { preset, range, previous, bucket, label, days };
}

/** Exclusive ISO cutoff for "end of business date". */
export function endOfDayIso(date: string): string {
  return businessDateTimeToIso(addDays(date, 1), 0, 0);
}

/** Orders received (created) in range, excluding drafts. */
export function ordersReceived(db: Pick<Database, "orders">, range: DateRange): Order[] {
  return db.orders.filter((o) => o.status !== "draft" && inRange(toBusinessDate(o.createdAt), range));
}

export interface Kpi {
  value: number;
  previous: number | null;
  changePct: number | null;
}

export interface DashboardKpis {
  revenue: Kpi;
  orders: Kpi;
  profit: Kpi & { isComplete: boolean; missingCostLines: number; revenueWithoutCostSen: number; grossProfitSen: number };
  inventoryValue: { value: number; unvaluedCount: number; asOf: string };
  pendingOrders: { value: number; valueSen: number };
  lowStock: { value: number; outOfStock: number; asOf: string };
}

function kpi(current: number, previous: number): Kpi {
  return { value: current, previous, changePct: percentChange(current, previous) };
}

export function dashboardKpis(db: Database, period: Period): DashboardKpis {
  const pl = profitAndLoss(db, period.range);
  const prevPl = profitAndLoss(db, period.previous);
  const received = ordersReceived(db, period.range);
  const prevReceived = ordersReceived(db, period.previous);
  const cutoff = endOfDayIso(period.range.end);
  const active = db.products.filter((p) => !p.archived);
  const valuation = inventoryValuation(active, (p) => stockAsOf(db, p, cutoff));
  const statuses = active.map((p) => getStockStatus(p, stockAsOf(db, p, cutoff)));
  const pending = received.filter((o) => o.status === "pending");
  return {
    revenue: kpi(pl.revenueSen, prevPl.revenueSen),
    orders: kpi(received.length, prevReceived.length),
    profit: {
      ...kpi(pl.netProfitSen, prevPl.netProfitSen),
      isComplete: pl.isComplete,
      missingCostLines: pl.missingCostLines,
      revenueWithoutCostSen: pl.revenueWithoutCostSen,
      grossProfitSen: pl.grossProfitSen,
    },
    inventoryValue: { value: valuation.totalSen, unvaluedCount: valuation.unvaluedProducts.length, asOf: period.range.end },
    pendingOrders: { value: pending.length, valueSen: pending.reduce((a, o) => a + orderTotals(o).totalSen, 0) },
    lowStock: {
      value: statuses.filter((s) => s !== "in_stock").length,
      outOfStock: statuses.filter((s) => s === "out_of_stock").length,
      asOf: period.range.end,
    },
  };
}

export interface SeriesPoint {
  key: string;
  label: string;
  revenue: number;
  orders: number;
  expenses: number;
  cogs: number;
  grossProfit: number;
}

export function bucketKey(date: string, bucket: Bucket, rangeStart: string): string {
  if (bucket === "day") return date;
  if (bucket === "month") return startOfMonth(date);
  const offset = Math.floor((daysBetweenInclusive(rangeStart, date) - 1) / 7);
  return addDays(rangeStart, offset * 7);
}

export function bucketKeys(range: DateRange, bucket: Bucket): string[] {
  const keys: string[] = [];
  if (bucket === "month") {
    let k = startOfMonth(range.start);
    while (k <= range.end) {
      keys.push(k);
      k = addDays(endOfMonth(k), 1);
    }
    return keys;
  }
  const step = bucket === "day" ? 1 : 7;
  for (let d = range.start; d <= range.end; d = addDays(d, step)) keys.push(d);
  return keys;
}

function bucketLabel(key: string, bucket: Bucket): string {
  if (bucket === "month") return formatMonth(key);
  return formatShortDate(key);
}

/** Revenue (completed), orders received, operating expenses and COGS per bucket. Recharts values in RM. */
export function timeSeries(db: Database, period: Period): SeriesPoint[] {
  const { range, bucket } = period;
  const map = new Map<string, SeriesPoint>();
  for (const key of bucketKeys(range, bucket)) {
    map.set(key, { key, label: bucketLabel(key, bucket), revenue: 0, orders: 0, expenses: 0, cogs: 0, grossProfit: 0 });
  }
  const get = (date: string) => map.get(bucketKey(date, bucket, range.start));
  for (const o of recognisedOrders(db, range)) {
    const p = get(toBusinessDate(o.completedAt as string));
    if (!p) continue;
    const total = orderTotals(o).totalSen;
    const cogs = o.items.reduce((a, i) => a + (i.unitCostSen ?? 0) * i.quantity, 0);
    p.revenue += total;
    p.cogs += cogs;
  }
  for (const o of ordersReceived(db, range)) {
    const p = get(toBusinessDate(o.createdAt));
    if (p) p.orders += 1;
  }
  for (const e of db.expenses) {
    if (e.kind !== "operating" || !inRange(e.date, range)) continue;
    const p = get(e.date);
    if (p) p.expenses += e.amountSen;
  }
  return [...map.values()].map((p) => ({
    ...p,
    revenue: p.revenue / 100,
    expenses: p.expenses / 100,
    cogs: p.cogs / 100,
    grossProfit: (p.revenue - p.cogs) / 100,
  }));
}

export interface ProductSales {
  productId: string | null;
  name: string;
  units: number;
  salesSen: number;
  cogsSen: number | null;
  grossProfitSen: number | null;
  marginPct: number | null;
  orders: number;
}

/**
 * Units sold = lines of orders that deducted stock (confirmed / processing / completed) in the range,
 * dated by confirmation. Cancelled orders are excluded because their stock was reversed.
 */
export function productSales(db: Database, range: DateRange): ProductSales[] {
  const map = new Map<string, ProductSales & { missingCost: boolean }>();
  for (const o of db.orders) {
    if (!STOCK_HOLDING_STATUSES.includes(o.status) || !o.confirmedAt) continue;
    if (!inRange(toBusinessDate(o.confirmedAt), range)) continue;
    for (const i of o.items) {
      const key = i.productId ?? `name:${i.name}`;
      const product = i.productId ? db.products.find((p) => p.id === i.productId) : undefined;
      const row = map.get(key) ?? {
        productId: i.productId,
        name: product?.name ?? i.name,
        units: 0,
        salesSen: 0,
        cogsSen: 0,
        grossProfitSen: 0,
        marginPct: null,
        orders: 0,
        missingCost: false,
      };
      row.units += i.quantity;
      row.salesSen += i.quantity * i.unitPriceSen;
      row.orders += 1;
      if (i.unitCostSen === null) row.missingCost = true;
      else row.cogsSen = (row.cogsSen ?? 0) + i.quantity * i.unitCostSen;
      map.set(key, row);
    }
  }
  return [...map.values()]
    .map(({ missingCost, ...r }) => {
      if (missingCost) return { ...r, cogsSen: null, grossProfitSen: null, marginPct: null };
      const gp = r.salesSen - (r.cogsSen ?? 0);
      return { ...r, grossProfitSen: gp, marginPct: r.salesSen > 0 ? (gp / r.salesSen) * 100 : null };
    })
    .sort((a, b) => b.units - a.units || b.salesSen - a.salesSen);
}

export function inventoryStatusCounts(db: Database, asOfDate?: string): Record<StockStatus, number> {
  const cutoff = asOfDate ? endOfDayIso(asOfDate) : null;
  const out: Record<StockStatus, number> = { in_stock: 0, low_stock: 0, out_of_stock: 0 };
  for (const p of db.products) {
    if (p.archived) continue;
    out[getStockStatus(p, cutoff ? stockAsOf(db, p, cutoff) : p.stock)]++;
  }
  return out;
}

export function lowStockProducts(db: Database): Product[] {
  return db.products
    .filter((p) => !p.archived && getStockStatus(p) !== "in_stock")
    .sort((a, b) => a.stock / Math.max(1, a.minStock) - b.stock / Math.max(1, b.minStock));
}

export interface CustomerStats {
  key: string;
  customerId: string | null;
  name: string;
  phone: string;
  orders: number;
  bookedSen: number;
  revenueSen: number;
  lastOrderAt: string;
  avgOrderSen: number;
}

/** Orders per customer in range (non-draft, non-cancelled). Revenue counts completed orders only. */
export function customerStats(db: Database, range: DateRange): CustomerStats[] {
  const map = new Map<string, CustomerStats>();
  for (const o of ordersReceived(db, range)) {
    if (o.status === "cancelled") continue;
    const key = o.customerId ?? `anon:${o.customer.name || "Walk-in"}`;
    const total = orderTotals(o).totalSen;
    const row = map.get(key) ?? {
      key,
      customerId: o.customerId,
      name: o.customer.name || "Walk-in customer",
      phone: o.customer.phone,
      orders: 0,
      bookedSen: 0,
      revenueSen: 0,
      lastOrderAt: o.createdAt,
      avgOrderSen: 0,
    };
    row.orders += 1;
    row.bookedSen += total;
    if (o.status === "completed") row.revenueSen += total;
    if (o.createdAt > row.lastOrderAt) row.lastOrderAt = o.createdAt;
    map.set(key, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, avgOrderSen: Math.round(r.bookedSen / r.orders) }))
    .sort((a, b) => b.orders - a.orders || b.bookedSen - a.bookedSen);
}

export interface Insight {
  id: string;
  tone: "positive" | "negative" | "warning" | "info";
  title: string;
  detail: string;
  href?: string;
}

/** Insights derived strictly from stored data. Nothing is shown when the underlying data is absent. */
export function generateInsights(db: Database, period: Period, now: Date): Insight[] {
  const out: Insight[] = [];
  const pl = profitAndLoss(db, period.range);
  const prev = profitAndLoss(db, period.previous);
  const change = percentChange(pl.revenueSen, prev.revenueSen);
  if (change !== null && pl.revenueSen > 0) {
    const up = change >= 0;
    out.push({
      id: "revenue-change",
      tone: up ? "positive" : "negative",
      title: `Revenue ${up ? "increased" : "decreased"} by ${Math.abs(change).toFixed(0)}%`,
      detail: `${formatRM(pl.revenueSen)} in ${period.label.toLowerCase()} vs ${formatRM(prev.revenueSen)} in the previous ${period.days} day${period.days > 1 ? "s" : ""}.`,
      href: "/reports?tab=revenue",
    });
  }
  const best = productSales(db, period.range)[0];
  if (best && best.units > 0) {
    out.push({
      id: "best-seller",
      tone: "info",
      title: `Best seller: ${best.name}`,
      detail: `${best.units} units sold (${formatRM(best.salesSen)}) in ${period.label.toLowerCase()}.`,
      href: "/reports?tab=best-sellers",
    });
  }
  const low = lowStockProducts(db);
  if (low.length) {
    const names = low.slice(0, 3).map((p) => `${p.name} (${p.stock} left)`).join(", ");
    out.push({
      id: "low-stock",
      tone: "warning",
      title: low.length === 1 ? `${low[0].name} inventory is running low` : `${low.length} products are running low`,
      detail: `${names}${low.length > 3 ? ` and ${low.length - 3} more` : ""}. Restock soon to avoid missed orders.`,
      href: "/inventory?status=low",
    });
  }
  if (!pl.isComplete) {
    out.push({
      id: "missing-cost",
      tone: "warning",
      title: "Profit is incomplete",
      detail: `${pl.missingCostLines} sold line(s) worth ${formatRM(pl.revenueWithoutCostSen)} have no recorded cost (${pl.productsWithoutCost.slice(0, 3).join(", ")}). Add product costs for accurate profit.`,
      href: "/inventory",
    });
  }
  const unpaid = db.invoices.filter((i) => paymentStatus(i) !== "paid");
  if (unpaid.length) {
    const due = unpaid.reduce((a, i) => a + balanceDue(i), 0);
    const today = todayBusinessDate(now);
    const overdue = unpaid.filter((i) => i.dueDate < today).length;
    out.push({
      id: "unpaid",
      tone: overdue ? "negative" : "info",
      title: `${formatRM(due)} waiting to be collected`,
      detail: `${unpaid.length} invoice(s) not fully paid${overdue ? `, ${overdue} overdue` : ""}.`,
      href: "/invoices?status=unpaid",
    });
  }
  const cats = Object.entries(pl.expensesByCategory).filter(([c, v]) => c !== "inventory_purchases" && v > 0).sort((a, b) => b[1] - a[1]);
  if (cats.length && pl.operatingExpensesSen > 0) {
    const [cat, amt] = cats[0];
    out.push({
      id: "top-expense",
      tone: "info",
      title: `Biggest expense: ${EXPENSE_CATEGORY_LABELS[cat as keyof typeof EXPENSE_CATEGORY_LABELS]}`,
      detail: `${formatRM(amt)} (${Math.round((amt / pl.operatingExpensesSen) * 100)}% of operating expenses) in ${period.label.toLowerCase()}.`,
      href: "/expenses",
    });
  }
  return out;
}

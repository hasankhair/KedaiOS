import { z } from "zod";
import { addDays, dayOfWeek, endOfMonth, formatDate, startOfMonth, todayBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { EXPENSE_CATEGORY_LABELS, type Database } from "@/lib/domain/schemas";
import { customerStats, lowStockProducts, ordersReceived, productSales, timeSeries, type Bucket } from "./analytics.service";
import { type DateRange, profitAndLoss } from "./finance.service";
import { productMargin } from "./finance.service";
import { inventoryValuation } from "./inventory.service";
import { balanceDue, paymentStatus } from "./invoice.service";
import { orderTotals } from "./order.service";

/**
 * "Ask KedaiOS": the question is classified into an intent + period (by rules, or by an LLM that may only return
 * these enums). Every figure in the answer is computed here from stored records.
 */

export const ASSISTANT_INTENTS = [
  "revenue",
  "expenses",
  "profit",
  "best_seller",
  "low_stock",
  "order_count",
  "top_margin",
  "revenue_trend",
  "top_customers",
  "inventory_value",
  "pending_orders",
  "unpaid_invoices",
  "unknown",
] as const;
export const ASSISTANT_PERIODS = [
  "today",
  "yesterday",
  "this_week",
  "last_7_days",
  "this_month",
  "last_month",
  "last_30_days",
  "last_90_days",
  "this_year",
  "all_time",
] as const;

export const zAssistantIntent = z.object({
  intent: z.enum(ASSISTANT_INTENTS),
  period: z.enum(ASSISTANT_PERIODS).nullable(),
});
export type AssistantIntent = z.infer<typeof zAssistantIntent>;
export type AssistantPeriod = (typeof ASSISTANT_PERIODS)[number];

export const EXAMPLE_QUESTIONS = [
  "How much did I earn this month?",
  "What is my best-selling product?",
  "Which products are running low?",
  "How many orders did I receive today?",
  "Which products have the highest profit margin?",
  "How much did I spend this month?",
  "Show me my revenue trend",
  "Which customers ordered the most?",
];

const INTENT_RULES: { intent: AssistantIntent["intent"]; re: RegExp }[] = [
  { intent: "revenue_trend", re: /\b(trend|over time|growth|graph|chart|perkembangan|tren)\b/i },
  { intent: "top_margin", re: /\b(margin|most profitable|paling untung|highest profit)\b/i },
  { intent: "profit", re: /\b(profit|untung|keuntungan|net income|laba)\b/i },
  { intent: "low_stock", re: /\b(low|running out|run out|restock|out of stock|habis|stok rendah|kurang stok|hampir habis)\b/i },
  { intent: "inventory_value", re: /\b(inventory value|stock value|nilai stok|worth of (?:my )?(?:stock|inventory)|valuation)\b/i },
  { intent: "unpaid_invoices", re: /\b(unpaid|owe|outstanding|belum bayar|hutang|receivable|collect)\b/i },
  { intent: "pending_orders", re: /\b(pending|belum confirm|waiting)\b/i },
  { intent: "top_customers", re: /\b(customer|customers|pelanggan|client|buyer)s?\b/i },
  { intent: "best_seller", re: /\b(best[\s-]?sell|top[\s-]?sell|most popular|popular|laris|paling laku|sold the most|top product)/i },
  { intent: "expenses", re: /\b(spend|spent|expense|expenses|belanja|perbelanjaan|cost me|kos)\b/i },
  { intent: "order_count", re: /\b(how many orders|orders? (?:did|have|today|this)|number of orders|berapa order|bilangan order|jumlah order|order count|orders)\b/i },
  { intent: "revenue", re: /\b(earn|earned|revenue|sales|income|make|made|jualan|pendapatan|dapat|hasil)\b/i },
];

const PERIOD_RULES: { period: AssistantPeriod; re: RegExp }[] = [
  { period: "yesterday", re: /\b(yesterday|semalam)\b/i },
  { period: "today", re: /\b(today|hari ini|harini)\b/i },
  { period: "last_7_days", re: /\b(last 7 days|past week|7 hari)\b/i },
  { period: "this_week", re: /\b(this week|minggu ini|week)\b/i },
  { period: "last_month", re: /\b(last month|previous month|bulan lepas)\b/i },
  { period: "last_30_days", re: /\b(last 30 days|30 hari)\b/i },
  { period: "last_90_days", re: /\b(last 90 days|3 months|quarter|90 hari|3 bulan)\b/i },
  { period: "this_year", re: /\b(this year|tahun ini|year)\b/i },
  { period: "all_time", re: /\b(all time|ever|overall|semua|keseluruhan)\b/i },
  { period: "this_month", re: /\b(this month|bulan ini|month)\b/i },
];

export function classifyQuestion(question: string): AssistantIntent {
  const q = question.trim();
  const intent = INTENT_RULES.find((r) => r.re.test(q))?.intent ?? "unknown";
  const period = PERIOD_RULES.find((r) => r.re.test(q))?.period ?? null;
  return { intent, period };
}

const DEFAULT_PERIOD: Record<AssistantIntent["intent"], AssistantPeriod> = {
  revenue: "this_month",
  expenses: "this_month",
  profit: "this_month",
  best_seller: "last_30_days",
  low_stock: "today",
  order_count: "today",
  top_margin: "all_time",
  revenue_trend: "last_90_days",
  top_customers: "last_90_days",
  inventory_value: "today",
  pending_orders: "all_time",
  unpaid_invoices: "all_time",
  unknown: "this_month",
};

export const PERIOD_TEXT: Record<AssistantPeriod, string> = {
  today: "today",
  yesterday: "yesterday",
  this_week: "this week",
  last_7_days: "in the last 7 days",
  this_month: "this month",
  last_month: "last month",
  last_30_days: "in the last 30 days",
  last_90_days: "in the last 90 days",
  this_year: "this year",
  all_time: "in total",
};

export function periodRange(period: AssistantPeriod, now: Date): DateRange {
  const today = todayBusinessDate(now);
  switch (period) {
    case "today":
      return { start: today, end: today };
    case "yesterday":
      return { start: addDays(today, -1), end: addDays(today, -1) };
    case "this_week": {
      const dow = (dayOfWeek(today) + 6) % 7; // Monday start
      return { start: addDays(today, -dow), end: today };
    }
    case "last_7_days":
      return { start: addDays(today, -6), end: today };
    case "this_month":
      return { start: startOfMonth(today), end: today };
    case "last_month": {
      const lastEnd = addDays(startOfMonth(today), -1);
      return { start: startOfMonth(lastEnd), end: endOfMonth(lastEnd) };
    }
    case "last_30_days":
      return { start: addDays(today, -29), end: today };
    case "last_90_days":
      return { start: addDays(today, -89), end: today };
    case "this_year":
      return { start: `${today.slice(0, 4)}-01-01`, end: today };
    case "all_time":
      return { start: "2000-01-01", end: today };
  }
}

export interface AssistantAnswer {
  intent: AssistantIntent["intent"];
  period: AssistantPeriod;
  periodLabel: string;
  text: string;
  figures: { label: string; value: string }[];
  chart?: { kind: "bar" | "line"; format: "rm" | "count"; data: { label: string; value: number }[] };
  notes: string[];
  rangeLabel: string;
}

export function answerQuestion(db: Database, intent: AssistantIntent, now: Date): AssistantAnswer {
  const period = intent.period ?? DEFAULT_PERIOD[intent.intent];
  const range = periodRange(period, now);
  const pText = PERIOD_TEXT[period];
  const rangeLabel = period === "all_time" ? "All records" : range.start === range.end ? formatDate(range.start) : `${formatDate(range.start)} – ${formatDate(range.end)}`;
  const base = { intent: intent.intent, period, periodLabel: pText, rangeLabel, notes: [] as string[], figures: [] as AssistantAnswer["figures"] };

  switch (intent.intent) {
    case "revenue": {
      const pl = profitAndLoss(db, range);
      return {
        ...base,
        text: `You earned ${formatRM(pl.revenueSen)} in revenue ${pText} from ${pl.recognisedOrderCount} completed order${pl.recognisedOrderCount === 1 ? "" : "s"}.`,
        figures: [
          { label: "Revenue", value: formatRM(pl.revenueSen) },
          { label: "Completed orders", value: String(pl.recognisedOrderCount) },
          { label: "Gross profit", value: formatRM(pl.grossProfitSen) + (pl.isComplete ? "" : " (incomplete)") },
        ],
        notes: ["Revenue counts completed orders only (see accounting policy)."],
      };
    }
    case "expenses": {
      const pl = profitAndLoss(db, range);
      const cats = Object.entries(pl.expensesByCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
      return {
        ...base,
        text: `You spent ${formatRM(pl.operatingExpensesSen)} on operating expenses ${pText}, plus ${formatRM(pl.stockPurchasesSen)} buying stock.`,
        figures: [
          { label: "Operating expenses", value: formatRM(pl.operatingExpensesSen) },
          { label: "Stock purchases", value: formatRM(pl.stockPurchasesSen) },
          { label: "Total cash out", value: formatRM(pl.operatingExpensesSen + pl.stockPurchasesSen) },
        ],
        chart: cats.length
          ? { kind: "bar", format: "rm", data: cats.map(([c, v]) => ({ label: EXPENSE_CATEGORY_LABELS[c as keyof typeof EXPENSE_CATEGORY_LABELS], value: v / 100 })) }
          : undefined,
        notes: ["Stock purchases are capitalised into inventory and reach profit through COGS when sold."],
      };
    }
    case "profit": {
      const pl = profitAndLoss(db, range);
      return {
        ...base,
        text: `Your estimated net profit ${pText} is ${formatRM(pl.netProfitSen)} (revenue ${formatRM(pl.revenueSen)} − COGS ${formatRM(pl.cogsSen)} − operating expenses ${formatRM(pl.operatingExpensesSen)}).`,
        figures: [
          { label: "Revenue", value: formatRM(pl.revenueSen) },
          { label: "COGS", value: formatRM(pl.cogsSen) },
          { label: "Gross profit", value: formatRM(pl.grossProfitSen) },
          { label: "Net profit", value: formatRM(pl.netProfitSen) },
        ],
        notes: pl.isComplete
          ? []
          : [`Incomplete: ${pl.missingCostLines} sold line(s) worth ${formatRM(pl.revenueWithoutCostSen)} have no recorded cost, so profit is overstated.`],
      };
    }
    case "best_seller": {
      const rows = productSales(db, range).slice(0, 5);
      if (!rows.length) return { ...base, text: `No confirmed sales ${pText} yet.` };
      return {
        ...base,
        text: `Your best-selling product ${pText} is ${rows[0].name} with ${rows[0].units} units sold (${formatRM(rows[0].salesSen)}).`,
        figures: rows.map((r) => ({ label: r.name, value: `${r.units} units · ${formatRM(r.salesSen)}` })),
        chart: { kind: "bar", format: "count", data: rows.map((r) => ({ label: r.name, value: r.units })) },
      };
    }
    case "low_stock": {
      const low = lowStockProducts(db);
      if (!low.length) return { ...base, periodLabel: "right now", rangeLabel: "Current stock", text: "All products are above their minimum stock level." };
      return {
        ...base,
        periodLabel: "right now",
        rangeLabel: "Current stock",
        text: `${low.length} product${low.length === 1 ? " is" : "s are"} at or below minimum stock: ${low.slice(0, 4).map((p) => p.name).join(", ")}${low.length > 4 ? "…" : "."}`,
        figures: low.map((p) => ({ label: p.name, value: `${p.stock} ${p.unit} left (min ${p.minStock})` })),
      };
    }
    case "order_count": {
      const orders = ordersReceived(db, range);
      const byStatus = new Map<string, number>();
      orders.forEach((o) => byStatus.set(o.status, (byStatus.get(o.status) ?? 0) + 1));
      const value = orders.filter((o) => o.status !== "cancelled").reduce((a, o) => a + orderTotals(o).totalSen, 0);
      return {
        ...base,
        text: `You received ${orders.length} order${orders.length === 1 ? "" : "s"} ${pText}, worth ${formatRM(value)} excluding cancellations.`,
        figures: [...byStatus.entries()].map(([s, n]) => ({ label: s[0].toUpperCase() + s.slice(1), value: String(n) })),
        notes: ["Draft orders are not counted."],
      };
    }
    case "top_margin": {
      const rows = db.products
        .filter((p) => !p.archived)
        .map((p) => ({ p, m: productMargin(p) }))
        .filter((r): r is { p: (typeof r)["p"]; m: NonNullable<(typeof r)["m"]> } => r.m !== null)
        .sort((a, b) => b.m.marginPct - a.m.marginPct)
        .slice(0, 5);
      const missing = db.products.filter((p) => !p.archived && p.costSen === null);
      if (!rows.length) return { ...base, text: "No products have both a price and a cost recorded." };
      return {
        ...base,
        periodLabel: "current prices",
        rangeLabel: "Current price list",
        text: `${rows[0].p.name} has the highest margin at ${rows[0].m.marginPct.toFixed(1)}% (${formatRM(rows[0].m.marginSen)} per ${rows[0].p.unit}).`,
        figures: rows.map((r) => ({ label: r.p.name, value: `${r.m.marginPct.toFixed(1)}% · ${formatRM(r.m.marginSen)}/${r.p.unit}` })),
        chart: { kind: "bar", format: "count", data: rows.map((r) => ({ label: r.p.name, value: Math.round(r.m.marginPct * 10) / 10 })) },
        notes: missing.length ? [`Excluded (no cost recorded): ${missing.map((p) => p.name).join(", ")}.`] : [],
      };
    }
    case "revenue_trend": {
      const days = Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000) + 1;
      const bucket: Bucket = days <= 31 ? "day" : days <= 120 ? "week" : "month";
      const series = timeSeries(db, { preset: "custom", range, previous: range, bucket, label: pText, days });
      const total = series.reduce((a, p) => a + p.revenue, 0);
      const half = Math.floor(series.length / 2);
      const first = series.slice(0, half).reduce((a, p) => a + p.revenue, 0);
      const second = series.slice(half).reduce((a, p) => a + p.revenue, 0);
      const dir = first === 0 ? null : ((second - first) / first) * 100;
      return {
        ...base,
        text:
          dir === null
            ? `Revenue ${pText} totals ${formatRM(Math.round(total * 100))}.`
            : `Revenue ${pText} totals ${formatRM(Math.round(total * 100))}. The second half of the period was ${Math.abs(dir).toFixed(0)}% ${dir >= 0 ? "higher" : "lower"} than the first half.`,
        figures: [{ label: "Total revenue", value: formatRM(Math.round(total * 100)) }],
        chart: { kind: "line", format: "rm", data: series.map((p) => ({ label: p.label, value: p.revenue })) },
      };
    }
    case "top_customers": {
      const rows = customerStats(db, range).slice(0, 5);
      if (!rows.length) return { ...base, text: `No customer orders ${pText}.` };
      return {
        ...base,
        text: `${rows[0].name} ordered the most ${pText}: ${rows[0].orders} orders worth ${formatRM(rows[0].bookedSen)}.`,
        figures: rows.map((r) => ({ label: r.name, value: `${r.orders} orders · ${formatRM(r.bookedSen)}` })),
        chart: { kind: "bar", format: "count", data: rows.map((r) => ({ label: r.name, value: r.orders })) },
      };
    }
    case "inventory_value": {
      const v = inventoryValuation(db.products);
      return {
        ...base,
        periodLabel: "right now",
        rangeLabel: "Current stock",
        text: `Your current inventory is worth ${formatRM(v.totalSen)} at recorded purchase cost.`,
        figures: [
          { label: "Inventory value", value: formatRM(v.totalSen) },
          { label: "Products valued", value: String(v.valuedProducts) },
        ],
        notes: v.unvaluedProducts.length ? [`Not valued (no cost): ${v.unvaluedProducts.map((p) => p.name).join(", ")}.`] : [],
      };
    }
    case "pending_orders": {
      const pending = db.orders.filter((o) => o.status === "pending");
      return {
        ...base,
        periodLabel: "right now",
        rangeLabel: "Open orders",
        text: `You have ${pending.length} pending order${pending.length === 1 ? "" : "s"} worth ${formatRM(pending.reduce((a, o) => a + orderTotals(o).totalSen, 0))} waiting for confirmation.`,
        figures: pending.slice(0, 6).map((o) => ({ label: `${o.number} · ${o.customer.name || "Walk-in"}`, value: formatRM(orderTotals(o).totalSen) })),
      };
    }
    case "unpaid_invoices": {
      const unpaid = db.invoices.filter((i) => paymentStatus(i) !== "paid");
      const due = unpaid.reduce((a, i) => a + balanceDue(i), 0);
      return {
        ...base,
        periodLabel: "right now",
        rangeLabel: "Open invoices",
        text: `${unpaid.length} invoice${unpaid.length === 1 ? " is" : "s are"} not fully paid, with ${formatRM(due)} outstanding.`,
        figures: unpaid.slice(0, 6).map((i) => ({ label: `${i.number} · ${i.customer.name}`, value: formatRM(balanceDue(i)) })),
      };
    }
    case "unknown":
      return {
        ...base,
        text: "I can answer questions about your revenue, profit, expenses, orders, stock, customers and invoices. Try one of these:",
        figures: EXAMPLE_QUESTIONS.map((q) => ({ label: q, value: "" })),
      };
  }
}

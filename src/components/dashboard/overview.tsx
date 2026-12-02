"use client";

import {
  Activity,
  ArrowRight,
  Boxes,
  CircleDollarSign,
  Clock,
  FileText,
  Lightbulb,
  Package,
  Receipt,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useStore } from "@/components/providers/store-provider";
import { CHART_COLORS, ChartEmpty, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { PageHeader } from "@/components/shared/page-header";
import { PeriodFilter, type PeriodValue } from "@/components/shared/period-filter";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, relativeTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { ActivityLog } from "@/lib/domain/schemas";
import {
  dashboardKpis,
  generateInsights,
  inventoryStatusCounts,
  productSales,
  resolvePeriod,
  timeSeries,
  type Insight,
} from "@/lib/services/analytics.service";
import { cn } from "@/lib/utils";

function greeting(now: Date) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Kuala_Lumpur" }).format(now));
  if (h < 12) return "Selamat pagi";
  if (h < 15) return "Selamat tengah hari";
  if (h < 19) return "Selamat petang";
  return "Selamat malam";
}

export function OverviewDashboard() {
  const { db, actions } = useStore();
  const [period, setPeriod] = useState<PeriodValue>({ preset: "30d" });
  const now = useMemo(() => new Date(), []);

  const data = useMemo(() => {
    const p = resolvePeriod(period.preset, now, period.custom);
    return {
      period: p,
      kpis: dashboardKpis(db, p),
      series: timeSeries(db, p),
      best: productSales(db, p.range).slice(0, 6),
      stock: inventoryStatusCounts(db, p.range.end),
      insights: generateInsights(db, p, now),
    };
  }, [db, period, now]);
  const { kpis, series, best, stock, insights, period: p } = data;
  const firstName = db.user.name.split(" ")[0];
  const hasSeries = series.some((s) => s.revenue > 0 || s.orders > 0 || s.expenses > 0);
  const stockData = [
    { name: "In stock", value: stock.in_stock, color: CHART_COLORS.emerald },
    { name: "Low stock", value: stock.low_stock, color: CHART_COLORS.amber },
    { name: "Out of stock", value: stock.out_of_stock, color: CHART_COLORS.red },
  ];
  const totalProducts = stock.in_stock + stock.low_stock + stock.out_of_stock;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting(now)}, ${firstName}`}
        description={`Here's how ${db.business.name} is doing · ${p.label}${p.preset === "custom" ? "" : ` (${formatDate(p.range.start)} – ${formatDate(p.range.end)})`}`}
        actions={<PeriodFilter value={period} onChange={setPeriod} />}
      />

      {!db.settings.onboardingDismissed ? <DemoTour onDismiss={() => actions.dismissOnboarding()} /> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Total revenue"
          value={formatRM(kpis.revenue.value)}
          icon={<CircleDollarSign />}
          changePct={kpis.revenue.changePct}
          footer="vs previous period · completed orders"
        />
        <StatCard label="Total orders" value={kpis.orders.value.toLocaleString("en-MY")} icon={<ShoppingBag />} accent="sky" changePct={kpis.orders.changePct} footer="received, excl. drafts" />
        <StatCard
          label="Estimated net profit"
          value={formatRM(kpis.profit.value)}
          icon={kpis.profit.value >= 0 ? <TrendingUp /> : <TrendingDown />}
          accent={kpis.profit.value >= 0 ? "emerald" : "rose"}
          changePct={kpis.profit.changePct}
          badge={
            !kpis.profit.isComplete ? (
              <Badge tone="warning" title={`${kpis.profit.missingCostLines} sold line(s) worth ${formatRM(kpis.profit.revenueWithoutCostSen)} have no cost`}>
                <TriangleAlert /> Incomplete
              </Badge>
            ) : null
          }
          footer={`Gross ${formatRM(kpis.profit.grossProfitSen)}`}
        />
        <StatCard
          label="Inventory value"
          value={formatRM(kpis.inventoryValue.value)}
          icon={<Boxes />}
          accent="slate"
          footer={`at cost, as of ${formatDate(kpis.inventoryValue.asOf)}${kpis.inventoryValue.unvaluedCount ? ` · ${kpis.inventoryValue.unvaluedCount} unvalued` : ""}`}
        />
        <StatCard
          label="Pending orders"
          value={kpis.pendingOrders.value}
          icon={<Clock />}
          accent="amber"
          footer={kpis.pendingOrders.value ? `${formatRM(kpis.pendingOrders.valueSen)} awaiting confirmation` : "nothing waiting"}
        />
        <StatCard
          label="Low stock products"
          value={kpis.lowStock.value}
          icon={<Package />}
          accent={kpis.lowStock.value ? "rose" : "emerald"}
          footer={`${kpis.lowStock.outOfStock} out of stock · as of ${formatDate(kpis.lowStock.asOf)}`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Revenue & orders over time" description={`Revenue by completion date · orders by date received · grouped by ${p.bucket}`} />
          <CardContent className="h-72 pt-2">
            {hasSeries ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ left: -10, right: 0, top: 8 }}>
                  <defs>
                    <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={CHART_COLORS.brand} stopOpacity={0.25} />
                      <stop offset="100%" stopColor={CHART_COLORS.brand} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#eef0f5" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={16} />
                  <YAxis yAxisId="rm" tickFormatter={rmTick} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} width={60} />
                  <YAxis yAxisId="n" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} width={30} />
                  <Tooltip content={<ChartTooltip formatters={{ revenue: "rm", orders: "count" }} />} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="n" dataKey="orders" name="Orders" fill={CHART_COLORS.brandSoft} radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Area yAxisId="rm" type="monotone" dataKey="revenue" name="Revenue" stroke={CHART_COLORS.brand} strokeWidth={2} fill="url(#rev)" />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Inventory status" description={`${totalProducts} active products as of ${formatDate(p.range.end)}`} action={<Link href="/inventory" className="text-xs font-medium text-brand-700 hover:underline">View</Link>} />
          <CardContent className="flex h-72 flex-col pt-2">
            {totalProducts ? (
              <>
                <div className="relative min-h-0 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={stockData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
                        {stockData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip format="count" />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="tabular text-2xl font-semibold text-slate-900">{stock.in_stock}</span>
                    <span className="text-xs text-muted-foreground">healthy</span>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                  {stockData.map((d) => (
                    <div key={d.name} className="rounded-lg bg-slate-50 py-1.5">
                      <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="size-2 rounded-full" style={{ background: d.color }} /> {d.name}
                      </div>
                      <div className="tabular text-sm font-semibold text-slate-900">{d.value}</div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <ChartEmpty message="No products yet" />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Revenue vs operating expenses" description="Stock purchases are excluded (they reach profit via COGS)" />
          <CardContent className="h-64 pt-2">
            {hasSeries ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ left: -10, right: 0, top: 8 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke="#eef0f5" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={16} />
                  <YAxis tickFormatter={rmTick} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} width={60} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f5f3ff" }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill={CHART_COLORS.brand} radius={[4, 4, 0, 0]} maxBarSize={16} />
                  <Bar dataKey="expenses" name="Operating expenses" fill={CHART_COLORS.amber} radius={[4, 4, 0, 0]} maxBarSize={16} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Best-selling products" description="Units from confirmed orders in this period" action={<Link href="/reports?tab=best-sellers" className="text-xs font-medium text-brand-700 hover:underline">Full report</Link>} />
          <CardContent className="h-64 pt-2">
            {best.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={best.map((b) => ({ name: b.name, units: b.units }))} layout="vertical" margin={{ left: 0, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke="#eef0f5" />
                  <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={130} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip content={<ChartTooltip format="count" />} cursor={{ fill: "#f5f3ff" }} />
                  <Bar dataKey="units" name="Units sold" fill={CHART_COLORS.brand} radius={[0, 4, 4, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No confirmed sales in this period" />
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Business insights"
            icon={<Lightbulb />}
            description="Calculated from your records. No figures are generated by AI."
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href="/brain?tab=ask">
                  <Sparkles /> Ask KedaiOS
                </Link>
              </Button>
            }
          />
          <CardContent className="space-y-2.5">
            {insights.length ? insights.map((i) => <InsightRow key={i.id} insight={i} />) : <EmptyState icon={<Lightbulb />} title="Not enough data yet" description="Insights appear once you have orders and expenses in this period." />}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Recent activity" icon={<Activity />} description="Latest changes across your business" />
          <CardContent className="pt-3">
            <ActivityFeed items={[...db.activity].reverse().slice(0, 9)} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function InsightRow({ insight }: { insight: Insight }) {
  const tone = {
    positive: "border-emerald-200 bg-emerald-50/60 text-emerald-700",
    negative: "border-red-200 bg-red-50/60 text-red-700",
    warning: "border-amber-200 bg-amber-50/60 text-amber-700",
    info: "border-sky-200 bg-sky-50/60 text-sky-700",
  }[insight.tone];
  const Icon = { positive: TrendingUp, negative: TrendingDown, warning: TriangleAlert, info: Lightbulb }[insight.tone];
  const body = (
    <div className="flex items-start gap-3 rounded-xl border border-border p-3 transition-colors hover:bg-slate-50">
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border", tone)}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{insight.title}</p>
        <p className="mt-0.5 text-xs text-slate-600">{insight.detail}</p>
      </div>
      {insight.href ? <ArrowRight className="mt-2 size-4 shrink-0 text-slate-400" /> : null}
    </div>
  );
  return insight.href ? <Link href={insight.href}>{body}</Link> : body;
}

const ACTIVITY_ICON: Partial<Record<ActivityLog["type"], { icon: typeof Activity; className: string }>> = {
  order_created: { icon: ShoppingBag, className: "bg-sky-50 text-sky-600" },
  order_status: { icon: ShoppingBag, className: "bg-brand-50 text-brand-600" },
  stock_updated: { icon: Package, className: "bg-slate-100 text-slate-600" },
  invoice_generated: { icon: FileText, className: "bg-brand-50 text-brand-600" },
  payment_recorded: { icon: Wallet, className: "bg-emerald-50 text-emerald-600" },
  expense_recorded: { icon: Receipt, className: "bg-amber-50 text-amber-600" },
  low_stock: { icon: TriangleAlert, className: "bg-red-50 text-red-600" },
  ai_extraction: { icon: Sparkles, className: "bg-brand-50 text-brand-600" },
};

export function ActivityFeed({ items }: { items: ActivityLog[] }) {
  if (!items.length) return <EmptyState icon={<Activity />} title="No activity yet" />;
  return (
    <ol className="relative space-y-3.5">
      {items.map((a) => {
        const meta = ACTIVITY_ICON[a.type] ?? { icon: Activity, className: "bg-slate-100 text-slate-600" };
        const href = a.entityId ? (a.entityType === "order" ? `/orders/${a.entityId}` : a.entityType === "invoice" ? `/invoices/${a.entityId}` : a.entityType === "product" ? `/inventory?product=${a.entityId}` : null) : null;
        const content = (
          <>
            <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", meta.className)}>
              <meta.icon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] leading-snug text-slate-800">{a.message}</span>
              <span className="text-[11px] text-muted-foreground">{relativeTime(a.createdAt)}</span>
            </span>
          </>
        );
        return (
          <li key={a.id}>
            {href ? (
              <Link href={href} className="flex gap-3 rounded-lg hover:bg-slate-50">
                {content}
              </Link>
            ) : (
              <div className="flex gap-3">{content}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function DemoTour({ onDismiss }: { onDismiss: () => void }) {
  const steps = [
    { n: 1, title: "Paste a WhatsApp order", body: "The Brain reads it, extracts items and matches your products.", href: "/brain?sample=paste" },
    { n: 2, title: "Review & approve", body: "Fix anything flagged, then confirm. Only then is stock deducted.", href: "/brain?sample=paste" },
    { n: 3, title: "Generate the invoice", body: "One click from the order page. Download PDF or print.", href: "/orders" },
    { n: 4, title: "Scan a supplier receipt", body: "OCR a receipt and record it as a stock purchase.", href: "/brain?tab=receipt" },
  ];
  return (
    <Card className="relative overflow-hidden border-brand-200 bg-gradient-to-br from-navy-900 via-navy-800 to-brand-900 text-white">
      <button onClick={onDismiss} className="absolute right-3 top-3 rounded-md p-1 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="Dismiss tour">
        <X className="size-4" />
      </button>
      <div className="grid gap-5 p-5 lg:grid-cols-[1fr_2fr] lg:p-6">
        <div>
          <Badge tone="dark" className="border-white/10 bg-white/10 text-brand-100">
            <Sparkles /> 3-minute demo
          </Badge>
          <h2 className="mt-3 text-lg font-semibold tracking-tight">One brain, stitched from many tools.</h2>
          <p className="mt-1.5 text-sm text-slate-300">
            OCR, speech recognition, AI reasoning, inventory and finance work together here. Try the full flow with the sample data already loaded.
          </p>
          <Button asChild className="mt-4 bg-white text-navy-900 hover:bg-brand-50">
            <Link href="/brain?sample=paste">
              Start the demo <ArrowRight />
            </Link>
          </Button>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2">
          {steps.map((s) => (
            <li key={s.n}>
              <Link href={s.href} className="flex h-full gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 transition-colors hover:bg-white/[0.08]">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-500/30 text-xs font-semibold text-brand-100">{s.n}</span>
                <span>
                  <span className="block text-sm font-medium">{s.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-300">{s.body}</span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

"use client";

import { ArrowRight, CircleDollarSign, Percent, TrendingDown, TrendingUp, TriangleAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate } from "@/lib/domain/dates";
import { formatRM, percentChange } from "@/lib/domain/money";
import { timeSeries } from "@/lib/services/analytics.service";
import { profitAndLoss, type ProfitAndLoss } from "@/lib/services/finance.service";
import { cn } from "@/lib/utils";
import { AXIS_TICK, csvPct, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, pctLabel, type CsvColumn, type ReportProps } from "./report-kit";

interface PlRow {
  line: string;
  kind: "money" | "pct";
  current: number | null;
  previous: number | null;
  emphasis?: boolean;
  sign?: "minus";
}

function plRows(cur: ProfitAndLoss, prev: ProfitAndLoss): PlRow[] {
  return [
    { line: "Revenue", kind: "money", current: cur.revenueSen, previous: prev.revenueSen },
    { line: "Cost of goods sold (COGS)", kind: "money", current: cur.cogsSen, previous: prev.cogsSen, sign: "minus" },
    { line: "Gross profit", kind: "money", current: cur.grossProfitSen, previous: prev.grossProfitSen, emphasis: true },
    { line: "Gross margin", kind: "pct", current: cur.grossMarginPct, previous: prev.grossMarginPct },
    { line: "Operating expenses", kind: "money", current: cur.operatingExpensesSen, previous: prev.operatingExpensesSen, sign: "minus" },
    { line: "Net profit", kind: "money", current: cur.netProfitSen, previous: prev.netProfitSen, emphasis: true },
  ];
}

function rowChange(r: PlRow): number | null {
  if (r.kind === "pct" || r.current === null || r.previous === null) return null;
  return percentChange(r.current, r.previous);
}

export function ProfitReport({ db, period }: ReportProps) {
  const { pl, prev, series } = useMemo(
    () => ({ pl: profitAndLoss(db, period.range), prev: profitAndLoss(db, period.previous), series: timeSeries(db, period) }),
    [db, period],
  );
  const rows = plRows(pl, prev);
  const curLabel = `${formatDate(period.range.start)} – ${formatDate(period.range.end)}`;
  const prevLabel = `${formatDate(period.previous.start)} – ${formatDate(period.previous.end)}`;
  const columns: CsvColumn<PlRow>[] = [
    { header: "Line", value: (r) => (r.kind === "pct" ? `${r.line} (%)` : `${r.line} (RM)`) },
    { header: `Current ${period.range.start} to ${period.range.end}`, value: (r) => (r.kind === "pct" ? csvPct(r.current) : csvRM(r.current)) },
    { header: `Previous ${period.previous.start} to ${period.previous.end}`, value: (r) => (r.kind === "pct" ? csvPct(r.previous) : csvRM(r.previous)) },
    { header: "Change (%)", value: (r) => csvPct(rowChange(r)) },
  ];
  const hasData = series.some((s) => s.revenue > 0 || s.cogs > 0);
  const incompleteBadge = !pl.isComplete ? (
    <Badge tone="warning">
      <TriangleAlert /> Incomplete
    </Badge>
  ) : null;

  return (
    <div className="space-y-4">
      {!pl.isComplete ? (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-start">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
            <TriangleAlert className="size-5" />
          </span>
          <div className="min-w-0 flex-1 text-sm text-amber-900">
            <p className="font-semibold">Profit is incomplete and overstated</p>
            <p className="mt-1">
              {pl.missingCostLines} sold line{pl.missingCostLines === 1 ? "" : "s"} worth <strong className="tabular">{formatRM(pl.revenueWithoutCostSen)}</strong> have no recorded
              cost, so their COGS is unknown. The profit figures below leave that cost out and are higher than reality.
            </p>
            {pl.productsWithoutCost.length ? (
              <p className="mt-1.5 text-xs text-amber-800">
                Missing cost: {pl.productsWithoutCost.join(", ")}
              </p>
            ) : null}
          </div>
          <Button asChild variant="secondary" size="sm" className="shrink-0">
            <Link href="/inventory">
              Add product costs <ArrowRight />
            </Link>
          </Button>
        </div>
      ) : null}

      <KpiGrid>
        <StatCard
          label="Gross profit"
          value={formatRM(pl.grossProfitSen)}
          icon={<CircleDollarSign />}
          changePct={percentChange(pl.grossProfitSen, prev.grossProfitSen)}
          badge={incompleteBadge}
          footer={`COGS ${formatRM(pl.cogsSen)}`}
        />
        <StatCard label="Gross margin" value={pctLabel(pl.grossMarginPct)} icon={<Percent />} accent="sky" badge={incompleteBadge} footer={`previous ${pctLabel(prev.grossMarginPct)}`} />
        <StatCard
          label="Operating expenses"
          value={formatRM(pl.operatingExpensesSen)}
          icon={<Wallet />}
          accent="amber"
          invertChange
          changePct={percentChange(pl.operatingExpensesSen, prev.operatingExpensesSen)}
          footer="excl. stock purchases"
        />
        <StatCard
          label="Net profit"
          value={formatRM(pl.netProfitSen)}
          icon={pl.netProfitSen >= 0 ? <TrendingUp /> : <TrendingDown />}
          accent={pl.netProfitSen >= 0 ? "emerald" : "rose"}
          changePct={percentChange(pl.netProfitSen, prev.netProfitSen)}
          badge={incompleteBadge}
        />
      </KpiGrid>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader
            title="Profit & loss statement"
            description={pl.isComplete ? "This period vs the previous period of equal length" : "Incomplete: some sold items have no recorded cost, so profit is overstated"}
            action={<ExportCsvButton report="profit" period={period} rows={rows} columns={columns} />}
          />
          <CardContent className="px-0 pb-2">
            <Table>
              <THead>
                <tr>
                  <TH>Line</TH>
                  <TH className="text-right">
                    This period
                    <span className="block font-normal normal-case tracking-normal text-slate-400">{curLabel}</span>
                  </TH>
                  <TH className="text-right">
                    Previous
                    <span className="block font-normal normal-case tracking-normal text-slate-400">{prevLabel}</span>
                  </TH>
                  <TH className="text-right">Change</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => {
                  const ch = rowChange(r);
                  const fmt = (v: number | null) => (r.kind === "pct" ? pctLabel(v) : formatRM(v));
                  return (
                    <TR key={r.line} className={cn(r.emphasis && "bg-slate-50/70")}>
                      <TD className={cn(r.emphasis ? "font-semibold text-slate-900" : r.sign === "minus" ? "pl-8" : "")}>
                        {r.sign === "minus" ? "− " : ""}
                        {r.line}
                      </TD>
                      <TD className={cn("text-right", r.emphasis && "font-semibold text-slate-900")}>
                        <Num>{fmt(r.current)}</Num>
                      </TD>
                      <TD className="text-right text-slate-500">
                        <Num>{fmt(r.previous)}</Num>
                      </TD>
                      <TD className="text-right text-xs">
                        {ch === null ? <span className="text-muted-foreground">{r.kind === "pct" ? "—" : "No prior data"}</span> : <Num>{`${ch >= 0 ? "+" : ""}${ch.toFixed(1)}%`}</Num>}
                      </TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
            <p className="px-5 pt-3 text-xs text-muted-foreground">
              Stock purchases in this period: <span className="tabular">{formatRM(pl.stockPurchasesSen)}</span> (capitalised into inventory, reaches profit through COGS when sold).
            </p>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Gross profit trend" description={`Revenue, COGS and gross profit per ${period.bucket}${pl.isComplete ? "" : " · COGS excludes items without cost"}`} />
          <CardContent className="h-80 pt-2">
            {hasData ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={series} margin={{ left: -10, right: 0, top: 8 }} barGap={2}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={16} />
                  <YAxis tickFormatter={rmTick} tickLine={false} axisLine={false} tick={AXIS_TICK} width={60} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f5f3ff" }} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="revenue" name="Revenue" fill={CHART_COLORS.brandSoft} radius={[4, 4, 0, 0]} maxBarSize={14} />
                  <Bar dataKey="cogs" name="COGS" fill={CHART_COLORS.slate} radius={[4, 4, 0, 0]} maxBarSize={14} />
                  <Line type="monotone" dataKey="grossProfit" name="Gross profit" stroke={CHART_COLORS.emerald} strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

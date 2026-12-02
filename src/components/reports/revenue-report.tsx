"use client";

import { CircleDollarSign, Hourglass, Receipt, ShoppingBag } from "lucide-react";
import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatRM, percentChange, toSen } from "@/lib/domain/money";
import { timeSeries, type SeriesPoint } from "@/lib/services/analytics.service";
import { profitAndLoss } from "@/lib/services/finance.service";
import { orderTotals } from "@/lib/services/order.service";
import { AXIS_TICK, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, type CsvColumn, type ReportProps } from "./report-kit";

const columns: CsvColumn<SeriesPoint>[] = [
  { header: "Period", value: (r) => r.key },
  { header: "Revenue (RM)", value: (r) => csvRM(toSen(r.revenue)) },
  { header: "Orders received", value: (r) => r.orders },
];

export function RevenueReport({ db, period }: ReportProps) {
  const data = useMemo(() => {
    const pl = profitAndLoss(db, period.range);
    const prev = profitAndLoss(db, period.previous);
    const pipeline = db.orders.filter((o) => o.status === "confirmed" || o.status === "processing");
    return {
      pl,
      prev,
      series: timeSeries(db, period),
      pipelineCount: pipeline.length,
      pipelineSen: pipeline.reduce((a, o) => a + orderTotals(o).totalSen, 0),
    };
  }, [db, period]);
  const { pl, prev, series, pipelineCount, pipelineSen } = data;
  const aov = pl.recognisedOrderCount ? Math.round(pl.revenueSen / pl.recognisedOrderCount) : null;
  const prevAov = prev.recognisedOrderCount ? Math.round(prev.revenueSen / prev.recognisedOrderCount) : null;
  const hasData = series.some((s) => s.revenue > 0 || s.orders > 0);

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard
          label="Revenue"
          value={formatRM(pl.revenueSen)}
          icon={<CircleDollarSign />}
          changePct={percentChange(pl.revenueSen, prev.revenueSen)}
          footer={`vs ${formatRM(prev.revenueSen)} previous`}
        />
        <StatCard
          label="Completed orders"
          value={pl.recognisedOrderCount.toLocaleString("en-MY")}
          icon={<ShoppingBag />}
          accent="sky"
          changePct={percentChange(pl.recognisedOrderCount, prev.recognisedOrderCount)}
          footer="recognised as revenue"
        />
        <StatCard
          label="Average order value"
          value={formatRM(aov)}
          icon={<Receipt />}
          accent="emerald"
          changePct={aov !== null && prevAov !== null ? percentChange(aov, prevAov) : null}
          footer="revenue ÷ completed orders"
        />
        <StatCard
          label="Pipeline (booked, not revenue)"
          value={formatRM(pipelineSen)}
          icon={<Hourglass />}
          accent="amber"
          footer={`${pipelineCount} confirmed / processing order${pipelineCount === 1 ? "" : "s"} open now`}
        />
      </KpiGrid>

      <Card>
        <CardHeader title="Revenue over time" description={`Completed orders by completion date · grouped by ${period.bucket}`} />
        <CardContent className="h-72 pt-2">
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={series} margin={{ left: -10, right: 0, top: 8 }}>
                <defs>
                  <linearGradient id="rep-rev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={CHART_COLORS.brand} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={CHART_COLORS.brand} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={16} />
                <YAxis yAxisId="rm" tickFormatter={rmTick} tickLine={false} axisLine={false} tick={AXIS_TICK} width={60} />
                <YAxis yAxisId="n" orientation="right" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#94a3b8" }} width={30} />
                <Tooltip content={<ChartTooltip formatters={{ revenue: "rm", orders: "count" }} />} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Area yAxisId="rm" type="monotone" dataKey="revenue" name="Revenue" stroke={CHART_COLORS.brand} strokeWidth={2} fill="url(#rep-rev)" />
                <Line yAxisId="n" type="monotone" dataKey="orders" name="Orders received" stroke={CHART_COLORS.sky} strokeWidth={1.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmpty />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Revenue by period"
          description="Revenue counts completed orders only. Orders received excludes drafts."
          action={<ExportCsvButton report="revenue" period={period} rows={series} columns={columns} />}
        />
        <CardContent className="px-0 pb-2">
          <Table>
            <THead>
              <tr>
                <TH>{period.bucket === "day" ? "Date" : period.bucket === "week" ? "Week starting" : "Month"}</TH>
                <TH className="text-right">Revenue</TH>
                <TH className="text-right">Orders received</TH>
              </tr>
            </THead>
            <tbody>
              {series.map((s) => (
                <TR key={s.key}>
                  <TD>{s.label}</TD>
                  <TD className="text-right">
                    <Num>{formatRM(toSen(s.revenue))}</Num>
                  </TD>
                  <TD className="text-right">
                    <Num>{s.orders}</Num>
                  </TD>
                </TR>
              ))}
              <TR className="bg-slate-50/70 font-semibold">
                <TD className="text-slate-900">Total</TD>
                <TD className="text-right text-slate-900">
                  <Num>{formatRM(pl.revenueSen)}</Num>
                </TD>
                <TD className="text-right text-slate-900">
                  <Num>{series.reduce((a, s) => a + s.orders, 0)}</Num>
                </TD>
              </TR>
            </tbody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

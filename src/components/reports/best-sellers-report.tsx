"use client";

import { Award, Package, Percent, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatRM } from "@/lib/domain/money";
import { productSales, type ProductSales } from "@/lib/services/analytics.service";
import { cn } from "@/lib/utils";
import { AXIS_TICK, csvPct, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, pctLabel, type CsvColumn, type ReportProps } from "./report-kit";

type RankBy = "units" | "sales";
type Ranked = ProductSales & { rank: number };

export function BestSellersReport({ db, period }: ReportProps) {
  const [by, setBy] = useState<RankBy>("units");
  const all = useMemo(() => productSales(db, period.range), [db, period]);
  const ranked: Ranked[] = useMemo(
    () =>
      [...all]
        .sort((a, b) => (by === "units" ? b.units - a.units || b.salesSen - a.salesSen : b.salesSen - a.salesSen || b.units - a.units))
        .slice(0, 10)
        .map((r, i) => ({ ...r, rank: i + 1 })),
    [all, by],
  );
  const topUnits = all[0];
  const topSales = [...all].sort((a, b) => b.salesSen - a.salesSen)[0];
  const top10Units = ranked.reduce((a, r) => a + r.units, 0);
  const totalUnits = all.reduce((a, r) => a + r.units, 0);
  const chartData = ranked.map((r) => ({ name: r.name, value: by === "units" ? r.units : r.salesSen / 100 }));
  const columns: CsvColumn<Ranked>[] = [
    { header: "Rank", value: (r) => r.rank },
    { header: "Product", value: (r) => r.name },
    { header: "Units sold", value: (r) => r.units },
    { header: "Sales value (RM)", value: (r) => csvRM(r.salesSen) },
    { header: "Margin (%)", value: (r) => csvPct(r.marginPct) },
  ];

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard label="#1 by units" value={topUnits ? topUnits.name : "—"} icon={<Trophy />} footer={topUnits ? `${topUnits.units} units sold` : "no sales yet"} />
        <StatCard label="#1 by sales value" value={topSales ? topSales.name : "—"} icon={<Award />} accent="emerald" footer={topSales ? formatRM(topSales.salesSen) : "no sales yet"} />
        <StatCard label="Products sold" value={all.length} icon={<Package />} accent="sky" footer="with confirmed sales in period" />
        <StatCard
          label="Top 10 share of units"
          value={totalUnits ? pctLabel((top10Units / totalUnits) * 100) : "—"}
          icon={<Percent />}
          accent="amber"
          footer={`${top10Units} of ${totalUnits} units (current ranking)`}
        />
      </KpiGrid>

      <Card>
        <CardHeader
          title={`Top 10 by ${by === "units" ? "units sold" : "sales value"}`}
          description="From confirmed, processing and completed orders confirmed in this period"
          action={
            <div className="inline-flex rounded-lg border border-border bg-white p-0.5" role="group" aria-label="Rank by">
              {(["units", "sales"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={by === k}
                  onClick={() => setBy(k)}
                  className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", by === k ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100")}
                >
                  {k === "units" ? "By units" : "By sales value"}
                </button>
              ))}
            </div>
          }
        />
        <CardContent className="h-80 pt-2">
          {chartData.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 16 }}>
                <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                <XAxis
                  type="number"
                  allowDecimals={by !== "units"}
                  tickFormatter={by === "sales" ? rmTick : undefined}
                  tickLine={false}
                  axisLine={false}
                  tick={AXIS_TICK}
                />
                <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={150} tick={{ fontSize: 11, fill: "#334155" }} />
                <Tooltip content={<ChartTooltip format={by === "units" ? "count" : "rm"} />} cursor={{ fill: "#f5f3ff" }} />
                <Bar dataKey="value" name={by === "units" ? "Units sold" : "Sales value"} fill={by === "units" ? CHART_COLORS.brand : CHART_COLORS.emerald} radius={[0, 4, 4, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmpty message="No confirmed sales in this period" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Ranking"
          description={`Ranked by ${by === "units" ? "units sold" : "sales value"}`}
          action={<ExportCsvButton report={`best-sellers-by-${by}`} period={period} rows={ranked} columns={columns} />}
        />
        <CardContent className="px-0 pb-2">
          {ranked.length ? (
            <Table>
              <THead>
                <tr>
                  <TH className="w-12">#</TH>
                  <TH>Product</TH>
                  <TH className="text-right">Units</TH>
                  <TH className="text-right">Sales value</TH>
                  <TH className="text-right">Margin</TH>
                </tr>
              </THead>
              <tbody>
                {ranked.map((r) => (
                  <TR key={r.productId ?? `name:${r.name}`}>
                    <TD>
                      <span
                        className={cn(
                          "tabular inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold",
                          r.rank === 1 ? "bg-amber-100 text-amber-800" : r.rank <= 3 ? "bg-brand-50 text-brand-700" : "bg-slate-100 text-slate-600",
                        )}
                      >
                        {r.rank}
                      </span>
                    </TD>
                    <TD className="font-medium text-slate-900">{r.name}</TD>
                    <TD className={cn("text-right", by === "units" && "font-semibold text-slate-900")}>
                      <Num>{r.units}</Num>
                    </TD>
                    <TD className={cn("text-right", by === "sales" && "font-semibold text-slate-900")}>
                      <Num>{formatRM(r.salesSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      {r.marginPct === null && r.cogsSen === null ? <span className="text-xs text-amber-700">missing cost</span> : <Num>{pctLabel(r.marginPct)}</Num>}
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="px-5 pb-3">
              <ChartEmpty message="No confirmed sales in this period" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

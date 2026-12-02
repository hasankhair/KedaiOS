"use client";

import { Boxes, CircleDollarSign, Package, ShoppingBag, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, PIE_COLORS } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatRM } from "@/lib/domain/money";
import { ORDER_SOURCES, ORDER_STATUSES, type OrderSource } from "@/lib/domain/schemas";
import { ordersReceived, productSales, type ProductSales } from "@/lib/services/analytics.service";
import { ORDER_STATUS_LABELS } from "@/lib/services/order.service";
import { AXIS_TICK, csvPct, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, pctLabel, type CsvColumn, type ReportProps } from "./report-kit";

export const SOURCE_LABELS: Record<OrderSource, string> = {
  manual: "Manual entry",
  paste: "Pasted text",
  screenshot: "Screenshot",
  voice: "Voice note",
};

const STATUS_COLORS: Record<string, string> = {
  pending: CHART_COLORS.amber,
  confirmed: CHART_COLORS.sky,
  processing: CHART_COLORS.brand,
  completed: CHART_COLORS.emerald,
  cancelled: CHART_COLORS.red,
};

const columns: CsvColumn<ProductSales>[] = [
  { header: "Product", value: (r) => r.name },
  { header: "Units sold", value: (r) => r.units },
  { header: "Order lines", value: (r) => r.orders },
  { header: "Sales value (RM)", value: (r) => csvRM(r.salesSen) },
  { header: "COGS (RM)", value: (r) => (r.cogsSen === null ? "missing cost" : csvRM(r.cogsSen)) },
  { header: "Gross profit (RM)", value: (r) => (r.grossProfitSen === null ? "" : csvRM(r.grossProfitSen)) },
  { header: "Margin (%)", value: (r) => csvPct(r.marginPct) },
];

export function SalesReport({ db, period }: ReportProps) {
  const data = useMemo(() => {
    const rows = productSales(db, period.range);
    const received = ordersReceived(db, period.range);
    const bySource = ORDER_SOURCES.map((s) => ({ name: SOURCE_LABELS[s], orders: received.filter((o) => o.source === s).length }));
    const byStatus = ORDER_STATUSES.filter((s) => s !== "draft").map((s) => ({
      key: s,
      name: ORDER_STATUS_LABELS[s],
      orders: received.filter((o) => o.status === s).length,
    }));
    return { rows, received: received.length, bySource, byStatus };
  }, [db, period]);
  const { rows, received, bySource, byStatus } = data;
  const units = rows.reduce((a, r) => a + r.units, 0);
  const salesSen = rows.reduce((a, r) => a + r.salesSen, 0);
  const missing = rows.filter((r) => r.cogsSen === null).length;

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard label="Units sold" value={units.toLocaleString("en-MY")} icon={<Package />} footer="confirmed orders, by confirmation date" />
        <StatCard label="Sales value" value={formatRM(salesSen)} icon={<CircleDollarSign />} accent="emerald" footer="line totals, before order discounts" />
        <StatCard label="Products sold" value={rows.length} icon={<Boxes />} accent="sky" footer={missing ? `${missing} with missing cost` : "all with known cost"} />
        <StatCard label="Orders received" value={received} icon={<ShoppingBag />} accent="amber" footer="excl. drafts, by date received" />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Orders by source" description="How orders reached you (orders received in this period)" />
          <CardContent className="h-64 pt-2">
            {received ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bySource} margin={{ left: -4, right: 0, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="name" tickLine={false} axisLine={false} tick={AXIS_TICK} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} width={40} />
                  <Tooltip content={<ChartTooltip format="count" />} cursor={{ fill: "#f5f3ff" }} />
                  <Bar dataKey="orders" name="Orders" radius={[4, 4, 0, 0]} maxBarSize={42}>
                    {bySource.map((d, i) => (
                      <Cell key={d.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No orders received in this period" />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader title="Orders by status" description="Current status of orders received in this period" />
          <CardContent className="h-64 pt-2">
            {received ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byStatus} layout="vertical" margin={{ left: 0, right: 16 }}>
                  <CartesianGrid horizontal={false} stroke={GRID_STROKE} />
                  <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={AXIS_TICK} />
                  <YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={90} tick={{ fontSize: 11, fill: "#334155" }} />
                  <Tooltip content={<ChartTooltip format="count" />} cursor={{ fill: "#f5f3ff" }} />
                  <Bar dataKey="orders" name="Orders" radius={[0, 4, 4, 0]} maxBarSize={18}>
                    {byStatus.map((d) => (
                      <Cell key={d.key} fill={STATUS_COLORS[d.key] ?? CHART_COLORS.slate} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No orders received in this period" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Sales by product"
          description="Lines of confirmed, processing and completed orders confirmed in this period. Cancelled orders are excluded."
          action={<ExportCsvButton report="sales" period={period} rows={rows} columns={columns} />}
        />
        <CardContent className="px-0 pb-2">
          {rows.length ? (
            <Table>
              <THead>
                <tr>
                  <TH>Product</TH>
                  <TH className="text-right">Units</TH>
                  <TH className="text-right">Sales value</TH>
                  <TH className="text-right">COGS</TH>
                  <TH className="text-right">Gross profit</TH>
                  <TH className="text-right">Margin</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.productId ?? `name:${r.name}`}>
                    <TD>
                      <span className="block font-medium text-slate-900">{r.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {r.orders} order line{r.orders === 1 ? "" : "s"}
                        {r.productId ? "" : " · not linked to a product"}
                      </span>
                    </TD>
                    <TD className="text-right">
                      <Num>{r.units}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.salesSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      {r.cogsSen === null ? (
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-muted-foreground">—</span>
                          <Badge tone="warning">
                            <TriangleAlert /> missing cost
                          </Badge>
                        </span>
                      ) : (
                        <Num>{formatRM(r.cogsSen)}</Num>
                      )}
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.grossProfitSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{pctLabel(r.marginPct)}</Num>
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

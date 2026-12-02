"use client";

import { CircleDollarSign, Receipt, UserRound, Users } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, rmTick } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, relativeTime, toBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { customerStats, type CustomerStats } from "@/lib/services/analytics.service";
import { AXIS_TICK, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, type CsvColumn, type ReportProps } from "./report-kit";

const columns: CsvColumn<CustomerStats>[] = [
  { header: "Customer", value: (r) => r.name },
  { header: "Phone", value: (r) => r.phone },
  { header: "Type", value: (r) => (r.customerId ? "Saved customer" : "Walk-in / not saved") },
  { header: "Orders", value: (r) => r.orders },
  { header: "Booked value (RM)", value: (r) => csvRM(r.bookedSen) },
  { header: "Revenue - completed (RM)", value: (r) => csvRM(r.revenueSen) },
  { header: "Average order (RM)", value: (r) => csvRM(r.avgOrderSen) },
  { header: "Last order", value: (r) => toBusinessDate(r.lastOrderAt) },
];

export function CustomersReport({ db, period }: ReportProps) {
  const rows = useMemo(() => customerStats(db, period.range), [db, period]);
  const saved = rows.filter((r) => r.customerId);
  const walkIn = rows.filter((r) => !r.customerId);
  const walkInOrders = walkIn.reduce((a, r) => a + r.orders, 0);
  const totalOrders = rows.reduce((a, r) => a + r.orders, 0);
  const booked = rows.reduce((a, r) => a + r.bookedSen, 0);
  const repeat = saved.filter((r) => r.orders > 1).length;
  const top = rows.slice(0, 8).map((r) => ({ name: r.name, booked: r.bookedSen / 100, revenue: r.revenueSen / 100 }));

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard label="Customers ordering" value={saved.length} icon={<Users />} footer={`${repeat} ordered more than once`} />
        <StatCard
          label="Walk-in / unsaved orders"
          value={walkInOrders}
          icon={<UserRound />}
          accent="slate"
          footer={totalOrders ? `${Math.round((walkInOrders / totalOrders) * 100)}% of ${totalOrders} orders` : "no orders"}
        />
        <StatCard label="Booked value" value={formatRM(booked)} icon={<Receipt />} accent="sky" footer="non-cancelled orders received" />
        <StatCard label="Average order" value={totalOrders ? formatRM(Math.round(booked / totalOrders)) : "—"} icon={<CircleDollarSign />} accent="emerald" footer="booked value ÷ orders" />
      </KpiGrid>

      <Card>
        <CardHeader title="Top customers" description="Booked value vs revenue recognised from completed orders (top 8 by orders)" />
        <CardContent className="h-72 pt-2">
          {top.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top} margin={{ left: -10, right: 0, top: 8 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={AXIS_TICK} interval={0} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
                <YAxis tickFormatter={rmTick} tickLine={false} axisLine={false} tick={AXIS_TICK} width={60} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: "#f5f3ff" }} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="booked" name="Booked" fill={CHART_COLORS.brandSoft} radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="revenue" name="Revenue (completed)" fill={CHART_COLORS.brand} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmpty message="No customer orders in this period" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Customer orders"
          description="Orders received in this period, excluding drafts and cancelled orders. Revenue counts completed orders only."
          action={<ExportCsvButton report="customers" period={period} rows={rows} columns={columns} />}
        />
        <CardContent className="px-0 pb-2">
          {rows.length ? (
            <Table>
              <THead>
                <tr>
                  <TH>Customer</TH>
                  <TH className="text-right">Orders</TH>
                  <TH className="text-right">Booked</TH>
                  <TH className="text-right">Revenue</TH>
                  <TH className="text-right">Avg order</TH>
                  <TH>Last order</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.key}>
                    <TD>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">{r.name}</span>
                        {!r.customerId ? <Badge tone="neutral">Walk-in</Badge> : null}
                      </span>
                      {r.phone ? <span className="text-xs text-muted-foreground">{r.phone}</span> : null}
                    </TD>
                    <TD className="text-right">
                      <Num>{r.orders}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.bookedSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.revenueSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.avgOrderSen)}</Num>
                    </TD>
                    <TD>
                      <span className="block text-slate-700">{formatDate(r.lastOrderAt)}</span>
                      <span className="text-xs text-muted-foreground">{relativeTime(r.lastOrderAt)}</span>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="px-5 pb-3">
              <ChartEmpty message="No customer orders in this period" />
            </div>
          )}
          {walkIn.length ? (
            <p className="px-5 pt-3 text-xs text-muted-foreground">
              Walk-in rows are orders without a saved customer record. They are grouped by the name typed on the order (or &quot;Walk-in customer&quot; when blank), so the
              same person may appear more than once.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

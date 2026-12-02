"use client";

import { Boxes, Receipt, Store, Wallet } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip, PIE_COLORS, rmTick } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatRM, percentChange } from "@/lib/domain/money";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, type ExpenseCategory } from "@/lib/domain/schemas";
import { timeSeries } from "@/lib/services/analytics.service";
import { expensesByCategory, inRange, profitAndLoss } from "@/lib/services/finance.service";
import { AXIS_TICK, csvPct, csvRM, ExportCsvButton, GRID_STROKE, KpiGrid, Num, pctLabel, type CsvColumn, type ReportProps } from "./report-kit";

interface CategoryRow {
  category: ExpenseCategory;
  label: string;
  kind: "operating" | "inventory_purchase";
  amountSen: number;
  count: number;
  sharePct: number | null;
  color: string;
}

interface SupplierRow {
  name: string;
  amountSen: number;
  count: number;
  stockSen: number;
}

const categoryColumns: CsvColumn<CategoryRow>[] = [
  { header: "Type", value: (r) => (r.kind === "operating" ? "Operating expense" : "Stock purchase (capitalised)") },
  { header: "Category", value: (r) => r.label },
  { header: "Entries", value: (r) => r.count },
  { header: "Amount (RM)", value: (r) => csvRM(r.amountSen) },
  { header: "Share of operating (%)", value: (r) => csvPct(r.sharePct) },
];

const supplierColumns: CsvColumn<SupplierRow>[] = [
  { header: "Supplier", value: (r) => r.name },
  { header: "Entries", value: (r) => r.count },
  { header: "Total spend (RM)", value: (r) => csvRM(r.amountSen) },
  { header: "Of which stock purchases (RM)", value: (r) => csvRM(r.stockSen) },
];

export function ExpensesReport({ db, period }: ReportProps) {
  const data = useMemo(() => {
    const pl = profitAndLoss(db, period.range);
    const prev = profitAndLoss(db, period.previous);
    const inPeriod = db.expenses.filter((e) => inRange(e.date, period.range));
    const operating = inPeriod.filter((e) => e.kind === "operating");
    const opByCat = expensesByCategory({ expenses: operating }, period.range);
    const counts = new Map<string, number>();
    for (const e of inPeriod) counts.set(`${e.kind}:${e.category}`, (counts.get(`${e.kind}:${e.category}`) ?? 0) + 1);

    const opRows: CategoryRow[] = EXPENSE_CATEGORIES.filter((c) => opByCat[c] > 0)
      .map((c) => ({
        category: c,
        label: EXPENSE_CATEGORY_LABELS[c],
        kind: "operating" as const,
        amountSen: opByCat[c],
        count: counts.get(`operating:${c}`) ?? 0,
        sharePct: pl.operatingExpensesSen > 0 ? (opByCat[c] / pl.operatingExpensesSen) * 100 : null,
        color: "",
      }))
      .sort((a, b) => b.amountSen - a.amountSen)
      .map((r, i) => ({ ...r, color: PIE_COLORS[i % PIE_COLORS.length] }));
    const stockCount = inPeriod.filter((e) => e.kind === "inventory_purchase").length;
    const stockRow: CategoryRow | null =
      pl.stockPurchasesSen > 0 || stockCount
        ? {
            category: "inventory_purchases",
            label: EXPENSE_CATEGORY_LABELS.inventory_purchases,
            kind: "inventory_purchase",
            amountSen: pl.stockPurchasesSen,
            count: stockCount,
            sharePct: null,
            color: CHART_COLORS.slate,
          }
        : null;

    const suppliers = new Map<string, SupplierRow>();
    for (const e of inPeriod) {
      const name = e.supplierName.trim() || "No supplier recorded";
      const row = suppliers.get(name.toLowerCase()) ?? { name, amountSen: 0, count: 0, stockSen: 0 };
      row.amountSen += e.amountSen;
      row.count += 1;
      if (e.kind === "inventory_purchase") row.stockSen += e.amountSen;
      suppliers.set(name.toLowerCase(), row);
    }
    return {
      pl,
      prev,
      opRows,
      stockRow,
      opCount: operating.length,
      series: timeSeries(db, period),
      suppliers: [...suppliers.values()].sort((a, b) => b.amountSen - a.amountSen).slice(0, 10),
    };
  }, [db, period]);
  const { pl, prev, opRows, stockRow, opCount, series, suppliers } = data;
  const tableRows = stockRow ? [...opRows, stockRow] : opRows;
  const pieData = opRows.map((r) => ({ name: r.label, value: r.amountSen / 100, color: r.color }));
  const hasTrend = series.some((s) => s.expenses > 0);
  const top = opRows[0];

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard
          label="Operating expenses"
          value={formatRM(pl.operatingExpensesSen)}
          icon={<Wallet />}
          accent="amber"
          invertChange
          changePct={percentChange(pl.operatingExpensesSen, prev.operatingExpensesSen)}
          footer={`${opCount} entr${opCount === 1 ? "y" : "ies"}`}
        />
        <StatCard label="Stock purchases" value={formatRM(pl.stockPurchasesSen)} icon={<Boxes />} accent="slate" footer="capitalised into inventory" />
        <StatCard
          label="Total cash out"
          value={formatRM(pl.operatingExpensesSen + pl.stockPurchasesSen)}
          icon={<Receipt />}
          accent="rose"
          footer="operating + stock purchases"
        />
        <StatCard
          label="Biggest category"
          value={top ? top.label : "—"}
          icon={<Store />}
          accent="sky"
          footer={top ? `${formatRM(top.amountSen)} · ${pctLabel(top.sharePct)} of operating` : "no operating expenses"}
        />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Operating expenses by category" description="Stock purchases are shown separately (not an operating expense)" />
          <CardContent className="flex h-72 flex-col pt-2">
            {pieData.length ? (
              <>
                <div className="relative min-h-0 flex-1">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="88%" paddingAngle={2} stroke="none">
                        {pieData.map((d) => (
                          <Cell key={d.name} fill={d.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="tabular text-base font-semibold text-slate-900">{formatRM(pl.operatingExpensesSen)}</span>
                    <span className="text-xs text-muted-foreground">operating</span>
                  </div>
                </div>
                <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                  {pieData.map((d) => (
                    <li key={d.name} className="flex items-center gap-1.5">
                      <span className="size-2 rounded-full" style={{ background: d.color }} /> {d.name}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ChartEmpty message="No operating expenses in this period" />
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader title="Operating expenses over time" description={`By expense date · grouped by ${period.bucket}`} />
          <CardContent className="h-72 pt-2">
            {hasTrend ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ left: -10, right: 0, top: 8 }}>
                  <CartesianGrid vertical={false} stroke={GRID_STROKE} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={16} />
                  <YAxis tickFormatter={rmTick} tickLine={false} axisLine={false} tick={AXIS_TICK} width={60} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "#fffbeb" }} />
                  <Bar dataKey="expenses" name="Operating expenses" fill={CHART_COLORS.amber} radius={[4, 4, 0, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ChartEmpty message="No operating expenses in this period" />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Expenses by category"
          description="Operating expenses reduce profit directly. Stock purchases become inventory and reach profit via COGS."
          action={<ExportCsvButton report="expenses" period={period} rows={tableRows} columns={categoryColumns} />}
        />
        <CardContent className="px-0 pb-2">
          {tableRows.length ? (
            <Table>
              <THead>
                <tr>
                  <TH>Category</TH>
                  <TH className="text-right">Entries</TH>
                  <TH className="text-right">Amount</TH>
                  <TH className="text-right">Share of operating</TH>
                </tr>
              </THead>
              <tbody>
                {opRows.map((r) => (
                  <TR key={r.category}>
                    <TD>
                      <span className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ background: r.color }} />
                        {r.label}
                      </span>
                    </TD>
                    <TD className="text-right">
                      <Num>{r.count}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(r.amountSen)}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{pctLabel(r.sharePct)}</Num>
                    </TD>
                  </TR>
                ))}
                <TR className="bg-slate-50/70 font-semibold">
                  <TD className="text-slate-900">Total operating expenses</TD>
                  <TD className="text-right text-slate-900">
                    <Num>{opCount}</Num>
                  </TD>
                  <TD className="text-right text-slate-900">
                    <Num>{formatRM(pl.operatingExpensesSen)}</Num>
                  </TD>
                  <TD />
                </TR>
                {stockRow ? (
                  <TR className="border-t-2 border-dashed">
                    <TD>
                      <span className="flex flex-wrap items-center gap-2">
                        {stockRow.label}
                        <Badge tone="neutral">Capitalised · not an expense</Badge>
                      </span>
                    </TD>
                    <TD className="text-right">
                      <Num>{stockRow.count}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(stockRow.amountSen)}</Num>
                    </TD>
                    <TD className="text-right text-muted-foreground">—</TD>
                  </TR>
                ) : null}
              </tbody>
            </Table>
          ) : (
            <div className="px-5 pb-3"><ChartEmpty message="No expenses recorded in this period" /></div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Top suppliers by spend"
          description="All expenses and stock purchases in this period, grouped by supplier name (top 10)"
          action={<ExportCsvButton report="suppliers" period={period} rows={suppliers} columns={supplierColumns} />}
        />
        <CardContent className="px-0 pb-2">
          {suppliers.length ? (
            <Table>
              <THead>
                <tr>
                  <TH>Supplier</TH>
                  <TH className="text-right">Entries</TH>
                  <TH className="text-right">Total spend</TH>
                  <TH className="text-right">Of which stock</TH>
                </tr>
              </THead>
              <tbody>
                {suppliers.map((s) => (
                  <TR key={s.name}>
                    <TD className={s.name === "No supplier recorded" ? "italic text-muted-foreground" : "font-medium text-slate-900"}>{s.name}</TD>
                    <TD className="text-right">
                      <Num>{s.count}</Num>
                    </TD>
                    <TD className="text-right">
                      <Num>{formatRM(s.amountSen)}</Num>
                    </TD>
                    <TD className="text-right text-slate-500">
                      <Num>{formatRM(s.stockSen)}</Num>
                    </TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="px-5 pb-3"><ChartEmpty message="No supplier spend in this period" /></div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

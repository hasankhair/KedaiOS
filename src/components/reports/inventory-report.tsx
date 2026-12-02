"use client";

import { ArrowRight, Boxes, PackageX, TriangleAlert, Warehouse } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { CHART_COLORS, ChartEmpty, ChartTooltip } from "@/components/shared/chart-kit";
import { StatCard } from "@/components/shared/stat-card";
import { StockBadge } from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, toBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { MOVEMENT_TYPES, type MovementType, type Product } from "@/lib/domain/schemas";
import { endOfDayIso, inventoryStatusCounts } from "@/lib/services/analytics.service";
import { inRange } from "@/lib/services/finance.service";
import { getStockStatus, inventoryValuation, MOVEMENT_LABELS, STOCK_STATUS_LABELS, stockAsOf, type StockStatus } from "@/lib/services/inventory.service";
import { csvRM, ExportCsvButton, KpiGrid, Num, type CsvColumn, type ReportProps } from "./report-kit";

interface StockRow {
  product: Product;
  category: string;
  stock: number;
  valueSen: number | null;
  status: StockStatus;
}

interface MovementRow {
  type: MovementType;
  count: number;
  unitsIn: number;
  unitsOut: number;
}

const stockColumns: CsvColumn<StockRow>[] = [
  { header: "Product", value: (r) => r.product.name },
  { header: "SKU", value: (r) => r.product.sku },
  { header: "Category", value: (r) => r.category },
  { header: "Stock as of period end", value: (r) => r.stock },
  { header: "Unit", value: (r) => r.product.unit },
  { header: "Unit cost (RM)", value: (r) => csvRM(r.product.costSen) },
  { header: "Value at cost (RM)", value: (r) => csvRM(r.valueSen) },
  { header: "Status", value: (r) => STOCK_STATUS_LABELS[r.status] },
];

const movementColumns: CsvColumn<MovementRow>[] = [
  { header: "Movement type", value: (r) => MOVEMENT_LABELS[r.type] },
  { header: "Movements", value: (r) => r.count },
  { header: "Units in", value: (r) => r.unitsIn },
  { header: "Units out", value: (r) => r.unitsOut },
  { header: "Net units", value: (r) => r.unitsIn - r.unitsOut },
];

export function InventoryReport({ db, period }: ReportProps) {
  const data = useMemo(() => {
    const cutoff = endOfDayIso(period.range.end);
    const active = db.products.filter((p) => !p.archived);
    const stockOf = (p: Product) => stockAsOf(db, p, cutoff);
    const valuation = inventoryValuation(active, stockOf);
    const catName = new Map(db.categories.map((c) => [c.id, c.name]));
    const rows: StockRow[] = active
      .map((p) => {
        const stock = stockOf(p);
        return {
          product: p,
          category: p.categoryId ? (catName.get(p.categoryId) ?? "—") : "Uncategorised",
          stock,
          valueSen: p.costSen === null ? null : inventoryValuation([p], () => stock).totalSen,
          status: getStockStatus(p, stock),
        };
      })
      .sort((a, b) => (b.valueSen ?? -1) - (a.valueSen ?? -1) || a.product.name.localeCompare(b.product.name));
    const movements = new Map<MovementType, MovementRow>();
    for (const m of db.movements) {
      if (!inRange(toBusinessDate(m.createdAt), period.range)) continue;
      const row = movements.get(m.type) ?? { type: m.type, count: 0, unitsIn: 0, unitsOut: 0 };
      row.count += 1;
      if (m.quantity >= 0) row.unitsIn += m.quantity;
      else row.unitsOut += -m.quantity;
      movements.set(m.type, row);
    }
    return {
      valuation,
      rows,
      counts: inventoryStatusCounts(db, period.range.end),
      movementRows: MOVEMENT_TYPES.flatMap((t) => movements.get(t) ?? []),
    };
  }, [db, period]);
  const { valuation, rows, counts, movementRows } = data;
  const asOf = formatDate(period.range.end);
  const total = counts.in_stock + counts.low_stock + counts.out_of_stock;
  const stockData = [
    { name: "In stock", value: counts.in_stock, color: CHART_COLORS.emerald },
    { name: "Low stock", value: counts.low_stock, color: CHART_COLORS.amber },
    { name: "Out of stock", value: counts.out_of_stock, color: CHART_COLORS.red },
  ];

  return (
    <div className="space-y-4">
      <KpiGrid>
        <StatCard label="Inventory value at cost" value={formatRM(valuation.totalSen)} icon={<Boxes />} footer={`as of ${asOf}`} />
        <StatCard label="Valued products" value={valuation.valuedProducts} icon={<Warehouse />} accent="sky" footer={`of ${rows.length} active products`} />
        <StatCard
          label="Unvalued stock"
          value={valuation.unvaluedProducts.length}
          icon={<TriangleAlert />}
          accent={valuation.unvaluedProducts.length ? "amber" : "emerald"}
          footer={valuation.unvaluedProducts.length ? `${valuation.unitsWithoutCost} units with no cost` : "every product has a cost"}
        />
        <StatCard
          label="Low / out of stock"
          value={counts.low_stock + counts.out_of_stock}
          icon={<PackageX />}
          accent={counts.low_stock + counts.out_of_stock ? "rose" : "emerald"}
          footer={`${counts.out_of_stock} out of stock · as of ${asOf}`}
        />
      </KpiGrid>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Stock status" description={`${total} active products as of ${asOf}`} />
          <CardContent className="flex h-72 flex-col pt-2">
            {total ? (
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
                    <span className="tabular text-2xl font-semibold text-slate-900">{total}</span>
                    <span className="text-xs text-muted-foreground">products</span>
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

        <Card className="lg:col-span-3">
          <CardHeader
            title="Stock movements in this period"
            description="Every stock change recorded between the period start and end"
            action={<ExportCsvButton report="stock-movements" period={period} rows={movementRows} columns={movementColumns} />}
          />
          <CardContent className="px-0 pb-2">
            {movementRows.length ? (
              <Table>
                <THead>
                  <tr>
                    <TH>Type</TH>
                    <TH className="text-right">Movements</TH>
                    <TH className="text-right">Units in</TH>
                    <TH className="text-right">Units out</TH>
                    <TH className="text-right">Net</TH>
                  </tr>
                </THead>
                <tbody>
                  {movementRows.map((m) => {
                    const net = m.unitsIn - m.unitsOut;
                    return (
                      <TR key={m.type}>
                        <TD className="font-medium text-slate-900">{MOVEMENT_LABELS[m.type]}</TD>
                        <TD className="text-right">
                          <Num>{m.count}</Num>
                        </TD>
                        <TD className="text-right text-emerald-700">
                          <Num>{m.unitsIn ? `+${m.unitsIn}` : "0"}</Num>
                        </TD>
                        <TD className="text-right text-red-700">
                          <Num>{m.unitsOut ? `−${m.unitsOut}` : "0"}</Num>
                        </TD>
                        <TD className="text-right font-medium">
                          <Num>{net > 0 ? `+${net}` : net}</Num>
                        </TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            ) : (
              <div className="px-5 pb-3">
                <ChartEmpty message="No stock movements in this period" />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {valuation.unvaluedProducts.length ? (
        <Card className="border-amber-200">
          <CardHeader
            title="Unvalued products"
            icon={<TriangleAlert />}
            description="These products have stock but no recorded cost, so they are excluded from inventory value (not counted as zero)."
            action={
              <Button asChild variant="secondary" size="sm">
                <Link href="/inventory">
                  Add costs <ArrowRight />
                </Link>
              </Button>
            }
          />
          <CardContent>
            <ul className="flex flex-wrap gap-2">
              {valuation.unvaluedProducts.map((p) => (
                <li key={p.id}>
                  <Link href={`/inventory?product=${p.id}`} className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-900 hover:bg-amber-100">
                    {p.name}
                    <span className="tabular text-amber-700">
                      {Math.max(0, rows.find((r) => r.product.id === p.id)?.stock ?? 0)} {p.unit}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Inventory valuation by product"
          description={`Stock reconstructed as of end of ${asOf} from the movement ledger · valued at recorded unit cost`}
          action={<ExportCsvButton report="inventory" period={period} rows={rows} columns={stockColumns} />}
        />
        <CardContent className="px-0 pb-2">
          {rows.length ? (
            <Table>
              <THead>
                <tr>
                  <TH>Product</TH>
                  <TH>Category</TH>
                  <TH className="text-right">Stock</TH>
                  <TH className="text-right">Unit cost</TH>
                  <TH className="text-right">Value</TH>
                  <TH>Status</TH>
                </tr>
              </THead>
              <tbody>
                {rows.map((r) => (
                  <TR key={r.product.id}>
                    <TD>
                      <span className="block font-medium text-slate-900">{r.product.name}</span>
                      <span className="text-xs text-muted-foreground">{r.product.sku}</span>
                    </TD>
                    <TD className="text-slate-500">{r.category}</TD>
                    <TD className="text-right">
                      <Num>
                        {r.stock} <span className="text-xs text-muted-foreground">{r.product.unit}</span>
                      </Num>
                    </TD>
                    <TD className="text-right">
                      {r.product.costSen === null ? <span className="text-xs font-medium text-amber-700">No cost</span> : <Num>{formatRM(r.product.costSen)}</Num>}
                    </TD>
                    <TD className="text-right">{r.valueSen === null ? <span className="text-muted-foreground">—</span> : <Num>{formatRM(r.valueSen)}</Num>}</TD>
                    <TD>
                      <StockBadge status={r.status} />
                    </TD>
                  </TR>
                ))}
                <TR className="bg-slate-50/70 font-semibold">
                  <TD className="text-slate-900" colSpan={4}>
                    Total inventory value
                  </TD>
                  <TD className="text-right text-slate-900">
                    <Num>{formatRM(valuation.totalSen)}</Num>
                  </TD>
                  <TD />
                </TR>
              </tbody>
            </Table>
          ) : (
            <div className="px-5 pb-3">
              <ChartEmpty message="No active products" />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

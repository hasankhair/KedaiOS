"use client";

import {
  Archive,
  ArchiveRestore,
  Boxes,
  Download,
  History,
  MoreHorizontal,
  Package,
  PackagePlus,
  PackageX,
  Pencil,
  Plus,
  Search,
  Tags,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useStore } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StockBadge } from "@/components/shared/status-badges";
import { tryAction } from "./try-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Select } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { downloadFile } from "@/lib/csv";
import { todayBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Product } from "@/lib/domain/schemas";
import { productMargin } from "@/lib/services/finance.service";
import { getStockStatus, inventoryValuation, type StockStatus } from "@/lib/services/inventory.service";
import { cn } from "@/lib/utils";
import { CategoriesDialog } from "./categories-dialog";
import { DeleteProductDialog } from "./delete-product-dialog";
import { ImportDialog } from "./import-dialog";
import { productsToCsv } from "./product-csv";
import { ProductFormDialog } from "./product-form-dialog";
import { ProductSheet } from "./product-sheet";
import { ProductThumb } from "./product-thumb";
import { StockUpdateDialog } from "./stock-update-dialog";

type StatusFilter = "all" | "in" | "low" | "out";
type SortKey = "name" | "stock_asc" | "stock_desc" | "price" | "value" | "updated";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All statuses" },
  { value: "in", label: "In stock" },
  { value: "low", label: "Low or out of stock" },
  { value: "out", label: "Out of stock" },
];
const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "name", label: "Name A–Z" },
  { value: "stock_asc", label: "Stock: lowest first" },
  { value: "stock_desc", label: "Stock: highest first" },
  { value: "price", label: "Price: highest first" },
  { value: "value", label: "Stock value: highest first" },
  { value: "updated", label: "Recently updated" },
];

function matchesStatus(s: StockStatus, f: StatusFilter): boolean {
  if (f === "all") return true;
  if (f === "in") return s === "in_stock";
  if (f === "low") return s !== "in_stock";
  return s === "out_of_stock";
}

/** Stock value of one product via the valuation service; null when cost is unknown. */
function stockValue(p: Product): number | null {
  return p.costSen === null ? null : inventoryValuation([{ ...p, archived: false }]).totalSen;
}

export function InventoryPage() {
  const { db, actions } = useStore();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const statusParam = params.get("status");
  const status: StatusFilter = STATUS_OPTIONS.some((o) => o.value === statusParam) ? (statusParam as StatusFilter) : "all";
  const sheetProductId = params.get("product");

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState<{ open: boolean; product: Product | null }>({ open: false, product: null });
  const [stockFor, setStockFor] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<Product | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value === null) next.delete(key);
    else next.set(key, value);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const catName = useMemo(() => new Map(db.categories.map((c) => [c.id, c.name])), [db.categories]);
  const active = useMemo(() => db.products.filter((p) => !p.archived), [db.products]);
  const valuation = useMemo(() => inventoryValuation(db.products), [db.products]);
  const counts = useMemo(() => {
    let low = 0;
    let out = 0;
    for (const p of active) {
      const s = getStockStatus(p);
      if (s === "low_stock") low++;
      if (s === "out_of_stock") out++;
    }
    return { low, out };
  }, [active]);
  const archivedCount = db.products.length - active.length;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = db.products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (category === "none" ? p.categoryId !== null : category !== "all" && p.categoryId !== category) return false;
      if (!matchesStatus(getStockStatus(p), status)) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.aliases.some((a) => a.toLowerCase().includes(q));
    });
    const val = (p: Product) => stockValue(p) ?? -1;
    const cmp: Record<SortKey, (a: Product, b: Product) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      stock_asc: (a, b) => a.stock - b.stock || a.name.localeCompare(b.name),
      stock_desc: (a, b) => b.stock - a.stock || a.name.localeCompare(b.name),
      price: (a, b) => b.priceSen - a.priceSen,
      value: (a, b) => val(b) - val(a),
      updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
    };
    return list.sort((a, b) => Number(a.archived) - Number(b.archived) || cmp[sort](a, b));
  }, [db.products, query, category, status, sort, showArchived]);

  const filtersActive = query.trim() !== "" || category !== "all" || status !== "all";

  const openSheet = (p: Product) => setParam("product", p.id);
  const openEdit = (p: Product) => setForm({ open: true, product: p });

  function exportCsv() {
    downloadFile(`kedaios-products-${todayBusinessDate()}.csv`, productsToCsv(active, db.categories));
  }

  const rowActions = (p: Product) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${p.name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {p.archived ? (
          <>
            <DropdownMenuItem onSelect={() => openSheet(p)}>
              <History /> Movement history
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => tryAction(() => actions.restoreProduct(p.id), `${p.name} restored`)}>
              <ArchiveRestore /> Restore
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => openEdit(p)}>
              <Pencil /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setStockFor(p)}>
              <PackagePlus /> Update stock
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSheet(p)}>
              <History /> Movement history
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => setDeleting(p)}>
              <Archive /> Archive / delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Products, stock levels and stock value. Stock changes automatically when orders are confirmed or cancelled."
        actions={
          <>
            <Button variant="secondary" onClick={() => setCategoriesOpen(true)}>
              <Tags /> Categories
            </Button>
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <Upload /> Import CSV
            </Button>
            <Button variant="secondary" onClick={exportCsv} disabled={!active.length}>
              <Download /> Export CSV
            </Button>
            <Button onClick={() => setForm({ open: true, product: null })}>
              <Plus /> Add product
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Inventory value (at cost)"
          value={formatRM(valuation.totalSen)}
          icon={<Boxes />}
          badge={
            valuation.unvaluedProducts.length ? (
              <UnvaluedPopover products={valuation.unvaluedProducts} units={valuation.unitsWithoutCost} onPick={openEdit} />
            ) : null
          }
          footer={valuation.unvaluedProducts.length ? "products without cost are not counted as RM 0" : `${valuation.valuedProducts} products valued`}
        />
        <StatCard label="Products" value={active.length} icon={<Package />} accent="sky" footer={archivedCount ? `${archivedCount} archived` : "active"} />
        <StatCard
          label="Low stock"
          value={counts.low}
          icon={<TriangleAlert />}
          accent={counts.low ? "amber" : "emerald"}
          footer={
            <button className="font-medium text-brand-700 hover:underline" onClick={() => setParam("status", "low")}>
              Show low &amp; out
            </button>
          }
        />
        <StatCard
          label="Out of stock"
          value={counts.out}
          icon={<PackageX />}
          accent={counts.out ? "rose" : "emerald"}
          footer={
            <button className="font-medium text-brand-700 hover:underline" onClick={() => setParam("status", "out")}>
              Show out of stock
            </button>
          }
        />
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input className="pl-9" placeholder="Search name, SKU or alias" aria-label="Search products" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Select aria-label="Category" className="w-auto min-w-40" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            <option value="none">Uncategorised</option>
            {[...db.categories]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
          <Select aria-label="Stock status" className="w-auto min-w-40" value={status} onChange={(e) => setParam("status", e.target.value === "all" ? null : e.target.value)}>
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Select aria-label="Sort by" className="w-auto min-w-44" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 px-1 text-xs font-medium text-slate-700">
            <Switch checked={showArchived} onCheckedChange={setShowArchived} aria-label="Show archived products" />
            Show archived
          </label>
        </div>

        {rows.length ? (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <tr>
                    <TH>Product</TH>
                    <TH className="text-right">Price</TH>
                    <TH className="text-right">Cost</TH>
                    <TH className="text-right">Margin</TH>
                    <TH>Stock</TH>
                    <TH className="text-right">Stock value</TH>
                    <TH className="w-10">
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <tbody>
                  {rows.map((p) => {
                    const margin = productMargin(p);
                    const value = stockValue(p);
                    return (
                      <TR key={p.id} className={cn("hover:bg-slate-50/60", p.archived && "opacity-60")}>
                        <TD>
                          <button className="flex items-center gap-3 text-left" onClick={() => openSheet(p)}>
                            <ProductThumb product={p} />
                            <span className="min-w-0">
                              <span className="block font-medium text-slate-900 hover:text-brand-700">{p.name}</span>
                              <span className="block text-xs text-muted-foreground">
                                {p.sku} · {p.categoryId ? catName.get(p.categoryId) ?? "Uncategorised" : "Uncategorised"}
                                {p.archived ? " · Archived" : ""}
                              </span>
                            </span>
                          </button>
                        </TD>
                        <TD className="tabular text-right">{formatRM(p.priceSen)}</TD>
                        <TD className="tabular text-right">{p.costSen === null ? <Badge tone="warning">No cost</Badge> : formatRM(p.costSen)}</TD>
                        <TD className={cn("tabular text-right", margin && margin.marginPct < 0 && "text-red-600")}>{margin ? `${margin.marginPct.toFixed(1)}%` : "—"}</TD>
                        <TD>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular font-medium text-slate-900">
                              {p.stock} <span className="font-normal text-muted-foreground">{p.unit}</span>
                            </span>
                            <StockBadge status={getStockStatus(p)} />
                          </div>
                          <span className="text-[11px] text-muted-foreground">min {p.minStock}</span>
                        </TD>
                        <TD className="tabular text-right">{value === null ? <span className="text-muted-foreground">—</span> : formatRM(value)}</TD>
                        <TD>{rowActions(p)}</TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            </div>
            <ul className="divide-y divide-border md:hidden">
              {rows.map((p) => {
                const value = stockValue(p);
                return (
                  <li key={p.id} className={cn("flex items-start gap-3 p-3", p.archived && "opacity-60")}>
                    <button className="flex min-w-0 flex-1 items-start gap-3 text-left" onClick={() => openSheet(p)}>
                      <ProductThumb product={p} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-slate-900">{p.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {p.sku} · {formatRM(p.priceSen)}
                          {p.costSen === null ? "" : ` · cost ${formatRM(p.costSen)}`}
                        </span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="tabular text-sm font-medium text-slate-900">
                            {p.stock} {p.unit}
                          </span>
                          <StockBadge status={getStockStatus(p)} />
                          {p.costSen === null ? <Badge tone="warning">No cost</Badge> : null}
                          {p.archived ? <Badge>Archived</Badge> : null}
                        </span>
                        <span className="mt-1 block text-[11px] text-muted-foreground">
                          min {p.minStock} · value {value === null ? "—" : formatRM(value)}
                        </span>
                      </span>
                    </button>
                    {rowActions(p)}
                  </li>
                );
              })}
            </ul>
          </>
        ) : db.products.length === 0 ? (
          <EmptyState
            icon={<Package />}
            title="No products yet"
            description="Add the items you sell, or import them from a spreadsheet."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setForm({ open: true, product: null })}>
                  <Plus /> Add product
                </Button>
                <Button variant="secondary" onClick={() => setImportOpen(true)}>
                  <Upload /> Import CSV
                </Button>
              </div>
            }
          />
        ) : (
          <EmptyState
            icon={<Search />}
            title="No products match"
            description={filtersActive ? "Try a different search or clear the filters." : "All products are archived. Turn on “Show archived” to see them."}
            action={
              filtersActive ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setQuery("");
                    setCategory("all");
                    setParam("status", null);
                  }}
                >
                  Clear filters
                </Button>
              ) : null
            }
          />
        )}
        {rows.length ? (
          <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            Showing {rows.length} of {showArchived ? db.products.length : active.length} products
          </p>
        ) : null}
      </Card>

      <ProductFormDialog open={form.open} product={form.product} onOpenChange={(o) => setForm((f) => ({ ...f, open: o }))} />
      <StockUpdateDialog product={stockFor} onOpenChange={(o) => !o && setStockFor(null)} />
      <DeleteProductDialog product={deleting} onOpenChange={(o) => !o && setDeleting(null)} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <CategoriesDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} />
      <ProductSheet
        productId={sheetProductId}
        onOpenChange={(o) => !o && setParam("product", null)}
        onEdit={(p) => {
          setParam("product", null);
          openEdit(p);
        }}
        onUpdateStock={(p) => {
          setParam("product", null);
          setStockFor(p);
        }}
      />
    </div>
  );
}

function UnvaluedPopover({ products, units, onPick }: { products: Product[]; units: number; onPick: (p: Product) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-brand-100" aria-label="Show products without cost">
          <Badge tone="warning" className="cursor-pointer">
            <TriangleAlert /> {products.length} unvalued
          </Badge>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <p className="text-sm font-semibold text-slate-900">Products without a cost</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {units} unit(s) in stock are not included in the value above. Add a purchase cost to value them.
        </p>
        <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
          {products.map((p) => (
            <li key={p.id}>
              <button className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => onPick(p)}>
                <span className="truncate text-slate-800">{p.name}</span>
                <span className="tabular text-xs text-muted-foreground">
                  {p.stock} {p.unit}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

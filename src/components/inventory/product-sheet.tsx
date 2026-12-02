"use client";

import { History, PackagePlus, Pencil } from "lucide-react";
import Link from "next/link";
import { useStore } from "@/components/providers/store-provider";
import { StockBadge } from "@/components/shared/status-badges";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, SheetContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { InventoryMovement, MovementType, Product } from "@/lib/domain/schemas";
import { productMargin } from "@/lib/services/finance.service";
import { getStockStatus, inventoryValuation, MOVEMENT_LABELS, productMovements } from "@/lib/services/inventory.service";
import { cn } from "@/lib/utils";
import { ProductThumb } from "./product-thumb";

const MOVEMENT_TONES: Record<MovementType, BadgeTone> = {
  opening: "neutral",
  purchase: "success",
  sale: "brand",
  adjustment: "warning",
  return: "info",
  cancellation_reversal: "info",
};

/** Product details + full movement history. Opened via `?product=<id>`. */
export function ProductSheet({
  productId,
  onOpenChange,
  onEdit,
  onUpdateStock,
}: {
  productId: string | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (p: Product) => void;
  onUpdateStock: (p: Product) => void;
}) {
  const { db } = useStore();
  const product = productId ? db.products.find((p) => p.id === productId) ?? null : null;
  const open = !!productId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        product ? (
          <ProductSheetBody product={product} onEdit={onEdit} onUpdateStock={onUpdateStock} />
        ) : (
          <SheetContent title="Product not found">
            <EmptyState icon={<History />} title="This product no longer exists" description="It may have been deleted. Close this panel to return to the list." />
          </SheetContent>
        )
      ) : null}
    </Dialog>
  );
}

function ProductSheetBody({ product, onEdit, onUpdateStock }: { product: Product; onEdit: (p: Product) => void; onUpdateStock: (p: Product) => void }) {
  const { db } = useStore();
  const movements = productMovements(db, product.id);
  const category = product.categoryId ? db.categories.find((c) => c.id === product.categoryId)?.name : null;
  const margin = productMargin(product);
  const value = product.costSen === null ? null : inventoryValuation([{ ...product, archived: false }]).totalSen;

  return (
    <SheetContent
      title={product.name}
      description={`${product.sku}${category ? ` · ${category}` : ""}${product.archived ? " · Archived" : ""}`}
      footer={
        product.archived ? null : (
          <>
            <Button variant="secondary" onClick={() => onEdit(product)}>
              <Pencil /> Edit
            </Button>
            <Button onClick={() => onUpdateStock(product)}>
              <PackagePlus /> Update stock
            </Button>
          </>
        )
      }
    >
      <div className="flex items-start gap-4">
        <ProductThumb product={product} className="size-16 text-base" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular text-2xl font-semibold text-slate-900">{product.stock}</span>
            <span className="text-sm text-muted-foreground">{product.unit}</span>
            <StockBadge status={getStockStatus(product)} />
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">Minimum level {product.minStock}</p>
          {product.description ? <p className="mt-2 text-sm text-slate-600">{product.description}</p> : null}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <Stat label="Price" value={formatRM(product.priceSen)} />
        <Stat label="Avg. cost" value={product.costSen === null ? <Badge tone="warning">No cost</Badge> : formatRM(product.costSen)} />
        <Stat label="Margin" value={margin ? `${margin.marginPct.toFixed(1)}%` : "—"} />
        <Stat label="Stock value" value={value === null ? "—" : formatRM(value)} />
      </dl>
      {product.aliases.length ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Aliases:</span>
          {product.aliases.map((a) => (
            <Badge key={a}>{a}</Badge>
          ))}
        </div>
      ) : null}

      <h3 className="mb-2 mt-6 text-sm font-semibold text-slate-900">Movement history</h3>
      {movements.length ? (
        <ol className="divide-y divide-border rounded-xl border border-border">
          {movements.map((m) => (
            <MovementRow key={m.id} m={m} unit={product.unit} />
          ))}
        </ol>
      ) : (
        <EmptyState icon={<History />} title="No stock movements yet" description="Purchases, sales and adjustments will appear here." className="rounded-xl border border-dashed border-border py-8" />
      )}
    </SheetContent>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 font-medium text-slate-900">{value}</dd>
    </div>
  );
}

function MovementRow({ m, unit }: { m: InventoryMovement; unit: string }) {
  const href = m.referenceType === "order" && m.referenceId ? `/orders/${m.referenceId}` : m.referenceType === "expense" ? "/expenses" : null;
  const refLabel = m.referenceType === "order" ? "View order" : m.referenceType === "expense" ? "View expense" : m.referenceType === "import" ? "CSV import" : "Manual";
  return (
    <li className="flex items-start gap-3 px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={MOVEMENT_TONES[m.type]}>{MOVEMENT_LABELS[m.type]}</Badge>
          <span className="text-xs text-muted-foreground">{formatDateTime(m.createdAt)}</span>
        </div>
        {m.note ? <p className="mt-1 text-xs text-slate-600">{m.note}</p> : null}
        <p className="mt-1 text-[11px] text-muted-foreground">
          Unit cost {formatRM(m.unitCostSen)} ·{" "}
          {href ? (
            <Link href={href} className="font-medium text-brand-700 hover:underline">
              {refLabel}
            </Link>
          ) : (
            refLabel
          )}
        </p>
      </div>
      <div className="text-right">
        <p className={cn("tabular text-sm font-semibold", m.quantity > 0 ? "text-emerald-700" : "text-red-600")}>
          {m.quantity > 0 ? "+" : ""}
          {m.quantity}
        </p>
        <p className="tabular text-[11px] text-muted-foreground">
          → {m.balanceAfter} {unit}
        </p>
      </div>
    </li>
  );
}

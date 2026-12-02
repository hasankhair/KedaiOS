"use client";

import { useStore } from "@/components/providers/store-provider";
import { runAction } from "@/components/shared/use-action";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Product } from "@/lib/domain/schemas";
import { productReferences, type deleteOrArchiveProduct } from "@/lib/services/catalog.service";
import { productMovements } from "@/lib/services/inventory.service";

type Outcome = ReturnType<typeof deleteOrArchiveProduct>;

export function DeleteProductDialog({ product, onOpenChange }: { product: Product | null; onOpenChange: (open: boolean) => void }) {
  const { db, actions } = useStore();
  const refs = product ? productReferences(db, product.id) : null;
  const hasHistory = !!product && !!refs && (refs.orders > 0 || refs.purchases > 0 || productMovements(db, product.id).some((m) => m.type !== "opening"));

  return (
    <ConfirmDialog
      open={!!product}
      onOpenChange={onOpenChange}
      title={product ? (hasHistory ? `Archive ${product.name}?` : `Delete ${product.name}?`) : ""}
      confirmLabel={hasHistory ? "Archive product" : "Delete product"}
      description={
        product && refs ? (
          <div className="space-y-2">
            <p>
              This product is referenced by <strong>{refs.orders}</strong> order(s), <strong>{refs.purchases}</strong> stock purchase(s) and{" "}
              <strong>{refs.movements}</strong> stock movement(s).
            </p>
            {hasHistory ? (
              <p>
                Products with history are <strong>archived instead of deleted</strong>, so past orders, invoices and reports stay correct. Archived products are
                hidden from new orders and can be restored any time.
              </p>
            ) : (
              <p>It has no sales or purchases yet, so it will be permanently deleted. This cannot be undone.</p>
            )}
          </div>
        ) : null
      }
      onConfirm={() => {
        if (!product) return;
        const r = runAction<Outcome>(() => actions.deleteOrArchiveProduct(product.id), (res) =>
          res === "deleted" ? `${product.name} deleted` : `${product.name} archived (kept for order history)`,
        );
        if (r === undefined) return false;
      }}
    />
  );
}

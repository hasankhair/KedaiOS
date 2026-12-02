import { Package, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Expense } from "@/lib/domain/schemas";

export function KindBadge({ kind }: { kind: Expense["kind"] }) {
  return kind === "inventory_purchase" ? (
    <Badge tone="info" title="Capitalised into inventory, not an operating expense">
      <Package /> Stock purchase
    </Badge>
  ) : (
    <Badge tone="neutral">
      <Receipt /> Operating
    </Badge>
  );
}

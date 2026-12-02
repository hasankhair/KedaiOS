import { createEmptyDatabase } from "@/lib/data/seed";
import { fixedCtx } from "@/lib/domain/ids";
import type { Ctx, Database } from "@/lib/domain/schemas";
import { createProduct } from "../catalog.service";
import type { OrderInput } from "../order.service";

export const NOW = new Date("2026-12-02T04:00:00Z"); // 12:00 in Kuala Lumpur

export function setup(): { db: Database; ctx: Ctx; ids: Record<string, string> } {
  const ctx = fixedCtx(NOW);
  const db = createEmptyDatabase(NOW);
  const nla = createProduct(db, ctx, { name: "Nasi Lemak Ayam", sku: "NLA-001", categoryId: null, description: "", costSen: 420, priceSen: 950, minStock: 5, unit: "pack", imageDataUrl: null, aliases: [] }, 20);
  const tea = createProduct(db, ctx, { name: "Teh Ais", sku: "TEA-001", categoryId: null, description: "", costSen: 90, priceSen: 300, minStock: 5, unit: "cup", imageDataUrl: null, aliases: ["iced tea"] }, 50);
  const kuih = createProduct(db, ctx, { name: "Kuih Lapis", sku: "KLP-001", categoryId: null, description: "", costSen: null, priceSen: 1200, minStock: 2, unit: "box", imageDataUrl: null, aliases: [] }, 10);
  return { db, ctx, ids: { nla: nla.id, tea: tea.id, kuih: kuih.id } };
}

export function orderInput(items: { productId: string | null; name: string; quantity: number; unitPriceSen: number }[], extra: Partial<OrderInput> = {}): OrderInput {
  return {
    customerId: null,
    customer: { name: "Ahmad", phone: "012-345 6789", address: "Kajang" },
    items,
    discountSen: 0,
    deliveryChargeSen: 0,
    deliveryDate: null,
    deliveryAddress: "",
    notes: "",
    source: "manual",
    ...extra,
  };
}

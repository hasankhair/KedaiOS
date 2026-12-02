import { senToInput } from "@/lib/domain/money";
import type { Category, Product } from "@/lib/domain/schemas";
import { toCsv } from "@/lib/csv";
import { PRODUCT_CSV_COLUMNS } from "@/lib/services/catalog.service";

type Column = (typeof PRODUCT_CSV_COLUMNS)[number];

/** Product export in exactly the format accepted by the CSV import (round-trippable). */
export function productsToCsv(products: Product[], categories: Category[]): string {
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const values: Record<Column, (p: Product) => unknown> = {
    sku: (p) => p.sku,
    name: (p) => p.name,
    category: (p) => (p.categoryId ? catName.get(p.categoryId) ?? "" : ""),
    description: (p) => p.description,
    cost: (p) => senToInput(p.costSen),
    price: (p) => senToInput(p.priceSen),
    stock: (p) => p.stock,
    min_stock: (p) => p.minStock,
    unit: (p) => p.unit,
    aliases: (p) => p.aliases.join("|"),
  };
  return toCsv(
    products,
    PRODUCT_CSV_COLUMNS.map((c) => ({ header: c, value: values[c] })),
  );
}

export function productCsvTemplate(): string {
  const example: Record<Column, string> = {
    sku: "DRK-COLA-320",
    name: "Coca-Cola 320ml",
    category: "Drinks",
    description: "Can",
    cost: "1.60",
    price: "2.50",
    stock: "48",
    min_stock: "12",
    unit: "can",
    aliases: "coke|cola|coca cola",
  };
  return toCsv([example], PRODUCT_CSV_COLUMNS.map((c) => ({ header: c, value: (r: Record<Column, string>) => r[c] })));
}

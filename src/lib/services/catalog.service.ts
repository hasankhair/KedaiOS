import { z } from "zod";
import { BusinessError } from "@/lib/domain/errors";
import { parseMoneyToSen } from "@/lib/domain/money";
import { type Category, type Ctx, type Customer, type Database, type Product, zSen } from "@/lib/domain/schemas";
import { applyMovement } from "./inventory.service";
import { findOrThrow, logActivity } from "./transaction";

const MAX_IMAGE = 400_000;

export const zProductInput = z.object({
  name: z.string().trim().min(1, "Product name is required").max(120),
  sku: z
    .string()
    .trim()
    .min(1, "SKU is required")
    .max(40)
    .regex(/^[A-Za-z0-9._-]+$/, "SKU may contain letters, numbers, dot, dash and underscore"),
  categoryId: z.string().nullable(),
  description: z.string().trim().max(1000),
  costSen: zSen.nullable(),
  priceSen: zSen,
  minStock: z.number().int().min(0, "Minimum stock cannot be negative").max(1_000_000),
  unit: z.string().trim().min(1, "Unit is required").max(20),
  imageDataUrl: z.string().max(MAX_IMAGE, "Image is too large (max ~300 KB after resizing)").nullable(),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20),
});
export type ProductInput = z.infer<typeof zProductInput>;

export function createProduct(db: Database, ctx: Ctx, raw: ProductInput, openingStock = 0): Product {
  const input = zProductInput.parse(raw);
  if (!Number.isInteger(openingStock) || openingStock < 0) throw new BusinessError("VALIDATION", "Opening stock must be a whole number ≥ 0.");
  if (input.categoryId) findOrThrow(db.categories, input.categoryId, "Category");
  const nowIso = ctx.now.toISOString();
  const product: Product = { id: ctx.id("prd"), businessId: db.business.id, ...input, stock: 0, archived: false, createdAt: nowIso, updatedAt: nowIso };
  db.products.push(product);
  if (openingStock > 0) {
    applyMovement(db, ctx, {
      productId: product.id,
      type: "opening",
      quantity: openingStock,
      unitCostSen: product.costSen,
      referenceType: "manual",
      idempotencyKey: `opening:${product.id}`,
      note: "Opening stock",
    });
  }
  logActivity(db, ctx, "product_created", `Product added: ${product.name} (${product.sku})`, "product", product.id);
  return product;
}

export function updateProduct(db: Database, ctx: Ctx, id: string, raw: ProductInput): Product {
  const input = zProductInput.parse(raw);
  const product = findOrThrow(db.products, id, "Product");
  if (input.categoryId) findOrThrow(db.categories, input.categoryId, "Category");
  Object.assign(product, input, { updatedAt: ctx.now.toISOString() });
  logActivity(db, ctx, "product_updated", `Product updated: ${product.name}`, "product", product.id);
  return product;
}

export function productReferences(db: Database, id: string): { orders: number; movements: number; purchases: number } {
  return {
    orders: db.orders.filter((o) => o.items.some((i) => i.productId === id)).length,
    movements: db.movements.filter((m) => m.productId === id).length,
    purchases: db.expenses.filter((e) => e.purchaseItems.some((i) => i.productId === id)).length,
  };
}

/**
 * Deletes a product that has never been used. Products with history are archived instead so past orders,
 * movements and reports stay intact.
 */
export function deleteOrArchiveProduct(db: Database, ctx: Ctx, id: string): "deleted" | "archived" {
  const product = findOrThrow(db.products, id, "Product");
  const refs = productReferences(db, id);
  const onlyOpening = db.movements.filter((m) => m.productId === id).every((m) => m.type === "opening");
  if (refs.orders === 0 && refs.purchases === 0 && onlyOpening) {
    db.products = db.products.filter((p) => p.id !== id);
    db.movements = db.movements.filter((m) => m.productId !== id);
    db.notifications = db.notifications.filter((n) => n.productId !== id);
    logActivity(db, ctx, "product_archived", `Product deleted: ${product.name}`, "product", null);
    return "deleted";
  }
  const open = db.orders.some((o) => ["draft", "pending"].includes(o.status) && o.items.some((i) => i.productId === id));
  if (open) throw new BusinessError("CONFLICT", `${product.name} is used in open draft/pending orders. Complete or cancel them first.`);
  product.archived = true;
  product.updatedAt = ctx.now.toISOString();
  logActivity(db, ctx, "product_archived", `Product archived: ${product.name} (kept for order history)`, "product", product.id);
  return "archived";
}

export function restoreProduct(db: Database, ctx: Ctx, id: string): void {
  const product = findOrThrow(db.products, id, "Product");
  product.archived = false;
  product.updatedAt = ctx.now.toISOString();
  logActivity(db, ctx, "product_updated", `Product restored: ${product.name}`, "product", product.id);
}

/* ---------- categories ---------- */

export function createCategory(db: Database, ctx: Ctx, name: string): Category {
  const n = z.string().trim().min(1, "Category name is required").max(60).parse(name);
  if (db.categories.some((c) => c.name.toLowerCase() === n.toLowerCase())) throw new BusinessError("DUPLICATE", `Category "${n}" already exists.`);
  const c: Category = { id: ctx.id("cat"), businessId: db.business.id, name: n };
  db.categories.push(c);
  return c;
}

export function renameCategory(db: Database, id: string, name: string): void {
  const n = z.string().trim().min(1).max(60).parse(name);
  const c = findOrThrow(db.categories, id, "Category");
  if (db.categories.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) throw new BusinessError("DUPLICATE", `Category "${n}" already exists.`);
  c.name = n;
}

export function deleteCategory(db: Database, id: string): void {
  findOrThrow(db.categories, id, "Category");
  db.products.forEach((p) => {
    if (p.categoryId === id) p.categoryId = null;
  });
  db.categories = db.categories.filter((c) => c.id !== id);
}

/* ---------- customers ---------- */

export const zCustomerInput = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[+\d\s()-]*$/, "Phone may only contain digits, spaces, +, - and brackets"),
  email: z.union([z.literal(""), z.email("Invalid email")]),
  address: z.string().trim().max(400),
  notes: z.string().trim().max(1000),
});
export type CustomerInput = z.infer<typeof zCustomerInput>;

export function createCustomer(db: Database, ctx: Ctx, raw: CustomerInput): Customer {
  const input = zCustomerInput.parse(raw);
  const c: Customer = { id: ctx.id("cus"), businessId: db.business.id, ...input, createdAt: ctx.now.toISOString() };
  db.customers.push(c);
  return c;
}

export function updateCustomer(db: Database, id: string, raw: CustomerInput): Customer {
  const input = zCustomerInput.parse(raw);
  const c = findOrThrow(db.customers, id, "Customer");
  Object.assign(c, input);
  return c;
}

export function deleteCustomer(db: Database, id: string): void {
  const c = findOrThrow(db.customers, id, "Customer");
  const count = db.orders.filter((o) => o.customerId === id).length;
  if (count) throw new BusinessError("CONFLICT", `${c.name} has ${count} order(s) and cannot be deleted.`);
  db.customers = db.customers.filter((x) => x.id !== id);
}

/* ---------- CSV import ---------- */

export const PRODUCT_CSV_COLUMNS = ["sku", "name", "category", "description", "cost", "price", "stock", "min_stock", "unit", "aliases"] as const;

export interface ProductImportRow {
  line: number;
  sku: string;
  name: string;
  category: string;
  description: string;
  costSen: number | null;
  priceSen: number;
  stock: number | null;
  minStock: number;
  unit: string;
  aliases: string[];
  action: "create" | "update";
  errors: string[];
}

/** Validates parsed CSV records. Nothing is written until `applyProductImport` is called. */
export function previewProductImport(db: Database, records: Record<string, string>[]): ProductImportRow[] {
  const seen = new Set<string>();
  return records.map((r, idx) => {
    const errors: string[] = [];
    const sku = (r.sku ?? "").trim();
    const name = (r.name ?? "").trim();
    if (!sku) errors.push("SKU is required");
    else if (!/^[A-Za-z0-9._-]+$/.test(sku)) errors.push("SKU has invalid characters");
    if (sku && seen.has(sku.toLowerCase())) errors.push("Duplicate SKU in file");
    seen.add(sku.toLowerCase());
    const existing = db.products.find((p) => p.sku.toLowerCase() === sku.toLowerCase());
    if (!name && !existing) errors.push("Name is required");
    const price = parseMoneyToSen(r.price ?? "");
    if (price === null && !existing) errors.push("Price must be a number like 9.50");
    const costRaw = (r.cost ?? "").trim();
    const cost = costRaw === "" ? null : parseMoneyToSen(costRaw);
    if (costRaw !== "" && cost === null) errors.push("Cost must be a number or blank");
    const stockRaw = (r.stock ?? "").trim();
    const stock = stockRaw === "" ? null : Number(stockRaw);
    if (stock !== null && (!Number.isInteger(stock) || stock < 0)) errors.push("Stock must be a whole number ≥ 0");
    const minRaw = (r.min_stock ?? "").trim();
    const min = minRaw === "" ? existing?.minStock ?? 0 : Number(minRaw);
    if (!Number.isInteger(min) || min < 0) errors.push("min_stock must be a whole number ≥ 0");
    return {
      line: idx + 2,
      sku,
      name: name || existing?.name || "",
      category: (r.category ?? "").trim(),
      description: (r.description ?? "").trim(),
      costSen: costRaw === "" ? existing?.costSen ?? null : cost,
      priceSen: price ?? existing?.priceSen ?? 0,
      stock,
      minStock: Number.isInteger(min) ? min : 0,
      unit: (r.unit ?? "").trim() || existing?.unit || "unit",
      aliases: (r.aliases ?? "").split("|").map((a) => a.trim()).filter(Boolean),
      action: existing ? "update" : "create",
      errors,
    };
  });
}

export function applyProductImport(db: Database, ctx: Ctx, rows: ProductImportRow[]): { created: number; updated: number } {
  const valid = rows.filter((r) => r.errors.length === 0);
  if (valid.length !== rows.length) throw new BusinessError("VALIDATION", "Fix the highlighted rows before importing.");
  let created = 0;
  let updated = 0;
  for (const r of valid) {
    let categoryId: string | null = null;
    if (r.category) {
      categoryId = db.categories.find((c) => c.name.toLowerCase() === r.category.toLowerCase())?.id ?? createCategory(db, ctx, r.category).id;
    }
    const existing = db.products.find((p) => p.sku.toLowerCase() === r.sku.toLowerCase());
    if (existing) {
      Object.assign(existing, {
        name: r.name,
        categoryId: categoryId ?? existing.categoryId,
        description: r.description || existing.description,
        costSen: r.costSen,
        priceSen: r.priceSen,
        minStock: r.minStock,
        unit: r.unit,
        aliases: r.aliases.length ? r.aliases : existing.aliases,
        updatedAt: ctx.now.toISOString(),
      });
      if (r.stock !== null && r.stock !== existing.stock) {
        applyMovement(db, ctx, {
          productId: existing.id,
          type: "adjustment",
          quantity: r.stock - existing.stock,
          referenceType: "import",
          idempotencyKey: `import:${ctx.id("key")}`,
          note: "Stock set by CSV import",
        });
      }
      updated++;
    } else {
      createProduct(
        db,
        ctx,
        { name: r.name, sku: r.sku, categoryId, description: r.description, costSen: r.costSen, priceSen: r.priceSen, minStock: r.minStock, unit: r.unit, imageDataUrl: null, aliases: r.aliases },
        r.stock ?? 0,
      );
      created++;
    }
  }
  logActivity(db, ctx, "stock_updated", `CSV import: ${created} product(s) added, ${updated} updated`, "product", null);
  return { created, updated };
}

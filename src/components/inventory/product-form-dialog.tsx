"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import type { Product } from "@/lib/domain/schemas";
import { resizeImageToDataUrl, validateImageFile } from "@/lib/image";
import { zProductInput, type ProductInput } from "@/lib/services/catalog.service";
import { ProductThumb } from "./product-thumb";

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this product; omit to create a new one. */
  product?: Product | null;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <ProductForm product={product ?? null} onDone={() => onOpenChange(false)} /> : null}</Dialog>;
}

function ProductForm({ product, onDone }: { product: Product | null; onDone: () => void }) {
  const { db, actions } = useStore();
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(product?.name ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [categoryId, setCategoryId] = useState<string>(product?.categoryId ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [costSen, setCostSen] = useState<number | null>(product ? product.costSen : null);
  const [priceSen, setPriceSen] = useState<number | null>(product?.priceSen ?? null);
  const [minStock, setMinStock] = useState(String(product?.minStock ?? 5));
  const [unit, setUnit] = useState(product?.unit ?? "unit");
  const [aliases, setAliases] = useState((product?.aliases ?? []).join(", "));
  const [image, setImage] = useState<string | null>(product?.imageDataUrl ?? null);
  const [openingStock, setOpeningStock] = useState("0");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyImage, setBusyImage] = useState(false);

  const categories = [...db.categories].sort((a, b) => a.name.localeCompare(b.name));

  async function onImage(file: File | undefined) {
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      toast.error(err);
      return;
    }
    setBusyImage(true);
    try {
      setImage(await resizeImageToDataUrl(file, 320));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read this image.");
    } finally {
      setBusyImage(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const input: ProductInput = {
      name,
      sku,
      categoryId: categoryId || null,
      description,
      costSen,
      priceSen: priceSen ?? -1,
      minStock: minStock.trim() === "" ? -1 : Number(minStock),
      unit,
      imageDataUrl: image,
      aliases: aliases
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
    };
    const parsed = zProductInput.safeParse(input);
    const errs = parsed.success ? {} : zodFieldErrors(parsed.error);
    if (priceSen === null) errs.priceSen = "Selling price is required";
    if (!Number.isInteger(Number(minStock)) || minStock.trim() === "") errs.minStock = "Enter a whole number (0 or more)";
    const dupe = db.products.find((p) => p.id !== product?.id && p.sku.toLowerCase() === sku.trim().toLowerCase());
    if (dupe) errs.sku = `SKU already used by ${dupe.name}${dupe.archived ? " (archived)" : ""}`;
    const opening = Number(openingStock);
    if (!product && (!Number.isInteger(opening) || opening < 0)) errs.openingStock = "Enter a whole number (0 or more)";
    setErrors(errs);
    if (Object.keys(errs).length || !parsed.success) return;
    const ok = product
      ? runAction(() => actions.updateProduct(product.id, parsed.data), `${parsed.data.name} updated`)
      : runAction(() => actions.createProduct(parsed.data, opening), `${parsed.data.name} added`);
    if (ok) onDone();
  }

  const id = (k: string) => `${formId}-${k}`;

  return (
    <DialogContent
      size="lg"
      title={product ? `Edit ${product.name}` : "Add product"}
      description={product ? "Changes apply to new orders. Past orders keep the price and cost they were made with." : "Add an item you sell. You can import many at once with CSV."}
      footer={
        <>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button type="submit" form={formId} disabled={busyImage}>
            {product ? "Save changes" : "Add product"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="flex items-center gap-4 sm:col-span-2">
          <ProductThumb product={{ name: name || "?", imageDataUrl: image }} className="size-16 text-base" />
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg" className="sr-only" id={id("image")} onChange={(e) => void onImage(e.target.files?.[0])} />
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()} disabled={busyImage}>
              <ImagePlus /> {busyImage ? "Processing…" : image ? "Change image" : "Upload image"}
            </Button>
            {image ? (
              <Button variant="ghost" size="sm" onClick={() => setImage(null)}>
                <Trash2 /> Remove
              </Button>
            ) : null}
            <p className="w-full text-xs text-muted-foreground">PNG or JPG. Resized to 320 px and stored in this browser.</p>
          </div>
        </div>

        <Field label="Product name" htmlFor={id("name")} error={errors.name} required className="sm:col-span-2">
          <Input id={id("name")} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name || undefined} autoFocus />
        </Field>
        <Field label="SKU" htmlFor={id("sku")} error={errors.sku} hint="Your own short code, e.g. NL-AYAM-01" required>
          <Input id={id("sku")} value={sku} onChange={(e) => setSku(e.target.value)} aria-invalid={!!errors.sku || undefined} />
        </Field>
        <Field label="Category" htmlFor={id("cat")} error={errors.categoryId}>
          <Select id={id("cat")} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Uncategorised</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description" htmlFor={id("desc")} error={errors.description} className="sm:col-span-2">
          <Textarea id={id("desc")} className="min-h-16" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field
          label="Purchase cost (per unit)"
          htmlFor={id("cost")}
          error={errors.costSen}
          hint="Leave blank if unknown. Unknown cost is not treated as RM 0: profit reports are marked incomplete until you add it."
        >
          <MoneyInput id={id("cost")} valueSen={costSen} onChange={setCostSen} allowEmpty placeholder="Unknown" invalid={!!errors.costSen} />
        </Field>
        <Field label="Selling price (per unit)" htmlFor={id("price")} error={errors.priceSen} required>
          <MoneyInput id={id("price")} valueSen={priceSen} onChange={setPriceSen} allowEmpty invalid={!!errors.priceSen} />
        </Field>
        <Field label="Minimum stock level" htmlFor={id("min")} error={errors.minStock} hint="You get a low-stock alert at or below this level.">
          <Input id={id("min")} type="number" min={0} step={1} inputMode="numeric" value={minStock} onChange={(e) => setMinStock(e.target.value)} aria-invalid={!!errors.minStock || undefined} />
        </Field>
        <Field label="Unit" htmlFor={id("unit")} error={errors.unit} hint="e.g. pack, can, kg, box" required>
          <Input id={id("unit")} value={unit} onChange={(e) => setUnit(e.target.value)} aria-invalid={!!errors.unit || undefined} />
        </Field>
        <Field
          label="Aliases"
          htmlFor={id("aliases")}
          error={errors.aliases ?? Object.entries(errors).find(([k]) => k.startsWith("aliases."))?.[1]}
          hint="Comma-separated nicknames customers use, e.g. “coke, cola”. They help the AI Brain match messy orders to this product."
          className="sm:col-span-2"
        >
          <Input id={id("aliases")} value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="coke, cola" />
        </Field>
        {!product ? (
          <Field label="Opening stock" htmlFor={id("opening")} error={errors.openingStock} hint="Units you have right now. Recorded as an “Opening stock” movement.">
            <Input
              id={id("opening")}
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={openingStock}
              onChange={(e) => setOpeningStock(e.target.value)}
              aria-invalid={!!errors.openingStock || undefined}
            />
          </Field>
        ) : (
          <p className="self-end rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
            Stock is not edited here. Use <strong>Update stock</strong> so every change is recorded in the movement history.
          </p>
        )}
        {errors.imageDataUrl ? <p className="text-xs text-red-600 sm:col-span-2">{errors.imageDataUrl}</p> : null}
      </form>
    </DialogContent>
  );
}

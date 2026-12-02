import type { Product } from "@/lib/domain/schemas";
import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export function ProductThumb({ product, className }: { product: Pick<Product, "name" | "imageDataUrl">; className?: string }) {
  if (product.imageDataUrl) {
    return (
      // Data URLs from the local store; next/image adds nothing here.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={product.imageDataUrl} alt="" className={cn("size-10 shrink-0 rounded-lg border border-border object-cover", className)} />
    );
  }
  return (
    <span
      aria-hidden
      className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-xs font-semibold text-brand-700", className)}
    >
      {initials(product.name)}
    </span>
  );
}

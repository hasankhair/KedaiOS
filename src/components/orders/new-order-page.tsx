"use client";

import { ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { OrderForm } from "./order-form";

export function NewOrderPage() {
  const params = useSearchParams();
  const router = useRouter();
  const customerId = params.get("customer");

  return (
    <div>
      <PageHeader
        eyebrow={
          <Link href="/orders" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-slate-900">
            <ArrowLeft className="size-3.5" /> Orders
          </Link>
        }
        title="New order"
        description="Enter the order manually. Nothing changes in your stock until the order is confirmed."
        actions={
          <Button asChild variant="secondary">
            <Link href="/brain">
              <Sparkles /> Paste a WhatsApp message instead
            </Link>
          </Button>
        }
      />
      <OrderForm initialCustomerId={customerId} onCancel={() => router.push("/orders")} />
    </div>
  );
}

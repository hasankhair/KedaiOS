import { Bot, Cpu, PackageCheck, PackageX, TriangleAlert } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { OrderStatus } from "@/lib/domain/schemas";
import { STOCK_STATUS_LABELS, type StockStatus } from "@/lib/services/inventory.service";
import { PAYMENT_STATUS_LABELS, type PaymentStatus } from "@/lib/services/invoice.service";
import { ORDER_STATUS_LABELS } from "@/lib/services/order.service";

const ORDER_TONES: Record<OrderStatus, BadgeTone> = {
  draft: "neutral",
  pending: "warning",
  confirmed: "info",
  processing: "brand",
  completed: "success",
  cancelled: "danger",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export function StockBadge({ status }: { status: StockStatus }) {
  const tone: BadgeTone = status === "in_stock" ? "success" : status === "low_stock" ? "warning" : "danger";
  const Icon = status === "in_stock" ? PackageCheck : status === "low_stock" ? TriangleAlert : PackageX;
  return (
    <Badge tone={tone}>
      <Icon />
      {STOCK_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PaymentBadge({ status, overdue }: { status: PaymentStatus; overdue?: boolean }) {
  if (overdue) return <Badge tone="danger">Overdue</Badge>;
  const tone: BadgeTone = status === "paid" ? "success" : status === "partially_paid" ? "warning" : "neutral";
  return <Badge tone={tone}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

export function EngineBadge({ engine, model }: { engine: "llm" | "rules"; model?: string | null }) {
  return engine === "llm" ? (
    <Badge tone="brand" title="Extracted by the configured language model">
      <Bot />
      LLM · {model ?? "AI"}
    </Badge>
  ) : (
    <Badge tone="dark" title="Deterministic rules — no AI provider was used">
      <Cpu />
      Rule-based (Demo)
    </Badge>
  );
}

export function ConfidenceBadge({ value, label = "confidence" }: { value: number; label?: string }) {
  const pct = Math.round(value * 100);
  const tone: BadgeTone = pct >= 80 ? "success" : pct >= 55 ? "warning" : "danger";
  return (
    <Badge tone={tone}>
      {pct}% {label}
    </Badge>
  );
}

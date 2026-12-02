import { Camera, ClipboardPaste, Mic, PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { OrderSource } from "@/lib/domain/schemas";

export const SOURCE_LABELS: Record<OrderSource, string> = {
  manual: "Manual",
  paste: "Pasted text",
  screenshot: "Screenshot",
  voice: "Voice note",
};

const SOURCE_ICONS = { manual: PenLine, paste: ClipboardPaste, screenshot: Camera, voice: Mic } as const;

export function SourceBadge({ source }: { source: OrderSource }) {
  const Icon = SOURCE_ICONS[source];
  return (
    <Badge tone={source === "manual" ? "neutral" : "brand"}>
      <Icon />
      {SOURCE_LABELS[source]}
    </Badge>
  );
}

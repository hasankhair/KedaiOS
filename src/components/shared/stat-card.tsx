import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  icon,
  changePct,
  invertChange,
  footer,
  accent = "brand",
  badge,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  changePct?: number | null;
  invertChange?: boolean;
  footer?: ReactNode;
  accent?: "brand" | "emerald" | "sky" | "amber" | "rose" | "slate";
  badge?: ReactNode;
}) {
  const accents = {
    brand: "bg-brand-50 text-brand-600",
    emerald: "bg-emerald-50 text-emerald-600",
    sky: "bg-sky-50 text-sky-600",
    amber: "bg-amber-50 text-amber-600",
    rose: "bg-rose-50 text-rose-600",
    slate: "bg-slate-100 text-slate-600",
  };
  const hasChange = changePct !== undefined && changePct !== null && Number.isFinite(changePct);
  const good = hasChange && (invertChange ? changePct! < 0 : changePct! >= 0);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className={cn("flex size-8 items-center justify-center rounded-lg [&_svg]:size-4", accents[accent])}>{icon}</span>
      </div>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="tabular text-2xl font-semibold tracking-tight text-slate-900">{value}</span>
        {badge}
      </div>
      <div className="flex min-h-5 flex-wrap items-center gap-2 text-xs">
        {changePct !== undefined ? (
          hasChange ? (
            <span className={cn("inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-medium", good ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
              {changePct! >= 0 ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
              {Math.abs(changePct!).toFixed(1)}%
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Minus className="size-3" /> No prior data
            </span>
          )
        ) : null}
        {footer ? <span className="text-muted-foreground">{footer}</span> : null}
      </div>
    </Card>
  );
}

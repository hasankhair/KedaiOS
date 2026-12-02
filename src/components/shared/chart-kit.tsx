"use client";

import type { ReactNode } from "react";
import { formatRM } from "@/lib/domain/money";

export const CHART_COLORS = {
  brand: "#7c3aed",
  brandSoft: "#c4b5fd",
  navy: "#1e2a4a",
  emerald: "#10b981",
  amber: "#f59e0b",
  red: "#ef4444",
  sky: "#0ea5e9",
  slate: "#94a3b8",
};

export const PIE_COLORS = ["#7c3aed", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#64748b", "#ec4899", "#14b8a6"];

/** Values passed to charts are in RM (not sen). */
export function rmTick(v: number) {
  if (Math.abs(v) >= 1000) return `RM${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k`;
  return `RM${Math.round(v)}`;
}

export function rmValue(v: number) {
  return formatRM(Math.round(v * 100));
}

interface TooltipPayload {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

export function ChartTooltip({
  active,
  payload,
  label,
  format = "rm",
  formatters,
}: {
  active?: boolean;
  payload?: TooltipPayload[];
  label?: ReactNode;
  format?: "rm" | "count" | "pct";
  formatters?: Record<string, "rm" | "count" | "pct">;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-white px-3 py-2 text-xs shadow-pop">
      {label !== undefined ? <p className="mb-1 font-medium text-slate-900">{label}</p> : null}
      {payload.map((p, i) => {
        const f = formatters?.[String(p.dataKey)] ?? format;
        const v = Number(p.value ?? 0);
        return (
          <p key={i} className="flex items-center gap-2 text-slate-600">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            <span>{p.name}</span>
            <span className="tabular ml-auto pl-3 font-medium text-slate-900">{f === "rm" ? rmValue(v) : f === "pct" ? `${v.toFixed(1)}%` : v.toLocaleString("en-MY")}</span>
          </p>
        );
      })}
    </div>
  );
}

export function ChartEmpty({ message = "No data for this period" }: { message?: string }) {
  return <div className="flex h-full min-h-40 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">{message}</div>;
}

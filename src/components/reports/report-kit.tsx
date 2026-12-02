"use client";

import { Download } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadFile, toCsv } from "@/lib/csv";
import type { Database } from "@/lib/domain/schemas";
import type { Period } from "@/lib/services/analytics.service";
import { cn } from "@/lib/utils";

export interface ReportProps {
  db: Database;
  period: Period;
}

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => unknown;
}

/** Sen → "1234.50" for CSV cells (RM with 2 decimals, no currency symbol so spreadsheets treat it as a number). */
export function csvRM(sen: number | null | undefined): string {
  if (sen === null || sen === undefined) return "";
  return (sen / 100).toFixed(2);
}

export function csvPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "";
  return pct.toFixed(1);
}

export function reportFilename(report: string, period: Period): string {
  return `kedaios-${report}-${period.range.start}-${period.range.end}.csv`;
}

/** Exports exactly the rows/columns passed in (the table on screen). */
export function ExportCsvButton<T>({
  report,
  period,
  rows,
  columns,
  label = "Export CSV",
}: {
  report: string;
  period: Period;
  rows: T[];
  columns: CsvColumn<T>[];
  label?: string;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={!rows.length}
      title={rows.length ? undefined : "Nothing to export for this period"}
      onClick={() => {
        const filename = reportFilename(report, period);
        downloadFile(filename, toCsv(rows, columns));
        toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"} to ${filename}`);
      }}
    >
      <Download /> {label}
    </Button>
  );
}

export function KpiGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-4 sm:grid-cols-2 xl:grid-cols-4", className)}>{children}</div>;
}

export function Num({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("tabular", className)}>{children}</span>;
}

export function pctLabel(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return "—";
  return `${pct.toFixed(1)}%`;
}

export const AXIS_TICK = { fontSize: 11, fill: "#64748b" } as const;
export const GRID_STROKE = "#eef0f5";

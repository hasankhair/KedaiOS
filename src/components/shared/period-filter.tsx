"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, formatDate, isIsoDate, todayBusinessDate } from "@/lib/domain/dates";
import type { DateRange } from "@/lib/services/finance.service";
import { PERIOD_LABELS, type PeriodPreset } from "@/lib/services/analytics.service";
import { cn } from "@/lib/utils";

export interface PeriodValue {
  preset: PeriodPreset;
  custom?: DateRange;
}

const PRESETS: PeriodPreset[] = ["today", "7d", "30d", "90d"];
const SHORT: Record<PeriodPreset, string> = { today: "Today", "7d": "7D", "30d": "30D", "90d": "90D", custom: "Custom" };

export function PeriodFilter({ value, onChange, className }: { value: PeriodValue; onChange: (v: PeriodValue) => void; className?: string }) {
  const today = todayBusinessDate();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(value.custom?.start ?? addDays(today, -29));
  const [end, setEnd] = useState(value.custom?.end ?? today);
  const valid = isIsoDate(start) && isIsoDate(end) && start <= end;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="inline-flex rounded-xl border border-border bg-white p-1 shadow-xs" role="group" aria-label="Period">
        {PRESETS.map((p) => (
          <button
            key={p}
            onClick={() => onChange({ preset: p })}
            aria-pressed={value.preset === p}
            title={PERIOD_LABELS[p]}
            className={cn(
              "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
              value.preset === p ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {SHORT[p]}
          </button>
        ))}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant={value.preset === "custom" ? "outline" : "secondary"} size="sm">
            <CalendarDays />
            {value.preset === "custom" && value.custom ? `${formatDate(value.custom.start)} – ${formatDate(value.custom.end)}` : "Custom range"}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-4">
          <p className="mb-3 text-sm font-semibold text-slate-900">Custom date range</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-600">
              From
              <Input type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} className="mt-1" />
            </label>
            <label className="text-xs text-slate-600">
              To
              <Input type="date" value={end} max={today} onChange={(e) => setEnd(e.target.value)} className="mt-1" />
            </label>
          </div>
          {!valid ? <p className="mt-2 text-xs text-red-600">Start date must be on or before end date.</p> : null}
          <Button
            className="mt-3 w-full"
            size="sm"
            disabled={!valid}
            onClick={() => {
              onChange({ preset: "custom", custom: { start, end } });
              setOpen(false);
            }}
          >
            Apply range
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}

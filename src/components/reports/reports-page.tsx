"use client";

import { BadgeDollarSign, BookOpen, Boxes, ChevronDown, LineChart, Receipt, ShoppingCart, Trophy, Users } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ComponentType, useMemo, useState } from "react";
import { useDb } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { PeriodFilter, type PeriodValue } from "@/components/shared/period-filter";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/domain/dates";
import { resolvePeriod } from "@/lib/services/analytics.service";
import { ACCOUNTING_POLICY } from "@/lib/services/finance.service";
import { BestSellersReport } from "./best-sellers-report";
import { CustomersReport } from "./customers-report";
import { ExpensesReport } from "./expenses-report";
import { InventoryReport } from "./inventory-report";
import { ProfitReport } from "./profit-report";
import type { ReportProps } from "./report-kit";
import { RevenueReport } from "./revenue-report";
import { SalesReport } from "./sales-report";

const REPORTS = [
  { value: "revenue", label: "Revenue", icon: LineChart, Component: RevenueReport },
  { value: "profit", label: "Profit", icon: BadgeDollarSign, Component: ProfitReport },
  { value: "expenses", label: "Expenses", icon: Receipt, Component: ExpensesReport },
  { value: "inventory", label: "Inventory", icon: Boxes, Component: InventoryReport },
  { value: "sales", label: "Sales", icon: ShoppingCart, Component: SalesReport },
  { value: "best-sellers", label: "Best sellers", icon: Trophy, Component: BestSellersReport },
  { value: "customers", label: "Customers", icon: Users, Component: CustomersReport },
] as const satisfies readonly { value: string; label: string; icon: ComponentType; Component: ComponentType<ReportProps> }[];

type ReportTab = (typeof REPORTS)[number]["value"];

function parseTab(v: string | null): ReportTab {
  return REPORTS.find((r) => r.value === v)?.value ?? "revenue";
}

export function ReportsPage() {
  const db = useDb();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const urlTab = parseTab(params.get("tab"));

  // Local tab state for instant switching; re-sync when the URL changes from outside (e.g. a link from Overview).
  const [tab, setTab] = useState<ReportTab>(urlTab);
  const [syncedUrlTab, setSyncedUrlTab] = useState<ReportTab>(urlTab);
  if (urlTab !== syncedUrlTab) {
    setSyncedUrlTab(urlTab);
    setTab(urlTab);
  }

  const [periodValue, setPeriodValue] = useState<PeriodValue>({ preset: "30d" });
  const [now] = useState(() => new Date());
  const period = useMemo(() => resolvePeriod(periodValue.preset, now, periodValue.custom), [periodValue, now]);

  const changeTab = (value: string) => {
    const next = parseTab(value);
    setTab(next);
    setSyncedUrlTab(next);
    const sp = new URLSearchParams(params.toString());
    sp.set("tab", next);
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports"
        description={`${period.label}${period.preset === "custom" ? "" : ` (${formatDate(period.range.start)} – ${formatDate(period.range.end)})`} · compared with ${formatDate(period.previous.start)} – ${formatDate(period.previous.end)}`}
        actions={<PeriodFilter value={periodValue} onChange={setPeriodValue} />}
      />

      <AccountingPolicyCard />

      <Tabs value={tab} onValueChange={changeTab} className="space-y-5">
        <TabsList aria-label="Report">
          {REPORTS.map((r) => (
            <TabsTrigger key={r.value} value={r.value}>
              <r.icon />
              {r.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {REPORTS.map((r) => (
          <TabsContent key={r.value} value={r.value} className="focus-visible:outline-none">
            {tab === r.value ? <r.Component db={db} period={period} /> : null}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function AccountingPolicyCard() {
  const [open, setOpen] = useState(false);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="accounting-policy"
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left hover:bg-slate-50"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
          <BookOpen className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">Accounting policy</span>
          <span className="block text-xs text-muted-foreground">How KedaiOS calculates revenue, COGS and profit. Every figure comes from your records.</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <ul id="accounting-policy" className="space-y-2 border-t border-border px-5 py-4 text-sm text-slate-700">
          {ACCOUNTING_POLICY.map((p) => (
            <li key={p} className="flex gap-2.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-brand-500" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

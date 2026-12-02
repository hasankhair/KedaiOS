"use client";

import { Bot, Database, FileText, Languages, Percent, Store } from "lucide-react";
import { useStore } from "@/components/providers/store-provider";
import { PageHeader } from "@/components/shared/page-header";
import { AiStatusSection } from "./ai-status-section";
import { BusinessProfileSection } from "./business-profile-section";
import { DataSection } from "./data-section";
import { LanguageSection, OrdersInvoicesSection, TaxSection } from "./invoice-settings-sections";

const NAV = [
  { id: "profile", label: "Business profile", icon: Store },
  { id: "invoices", label: "Orders & invoices", icon: FileText },
  { id: "tax", label: "Tax (SST)", icon: Percent },
  { id: "language", label: "Language", icon: Languages },
  { id: "ai", label: "AI provider", icon: Bot },
  { id: "data", label: "Data & storage", icon: Database },
];

export function SettingsPage() {
  const { db } = useStore();
  // Remount forms when the whole dataset is replaced (import / reset / start empty) so they show the new values.
  const dataKey = `${db.business.id}:${db.seededAt}`;

  return (
    <div>
      <PageHeader title="Settings" description={`Business details, invoicing, tax, AI and data for ${db.business.name}.`} />
      <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
            {NAV.map((n) => (
              <li key={n.id}>
                <a
                  href={`#${n.id}`}
                  className="flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-xs"
                >
                  <n.icon className="size-4 text-slate-400" />
                  {n.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div key={dataKey} className="min-w-0 space-y-5">
          <BusinessProfileSection />
          <OrdersInvoicesSection />
          <TaxSection />
          <LanguageSection />
          <AiStatusSection />
          <DataSection />
        </div>
      </div>
    </div>
  );
}

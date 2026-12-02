"use client";

import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { BusinessSettings } from "@/lib/domain/schemas";
import type { InvoiceSettingsInput } from "@/lib/services/settings.service";
import { cn } from "@/lib/utils";

/** zInvoiceSettingsInput requires every field: start from the stored settings and overlay a section's edits. */
export function settingsInput(current: BusinessSettings, patch: Partial<InvoiceSettingsInput>): InvoiceSettingsInput {
  return {
    invoicePrefix: current.invoicePrefix,
    orderPrefix: current.orderPrefix,
    invoiceDueDays: current.invoiceDueDays,
    paymentInstructions: current.paymentInstructions,
    taxEnabled: current.taxEnabled,
    taxLabel: current.taxLabel,
    taxRateBps: current.taxRateBps,
    taxRegistrationNo: current.taxRegistrationNo,
    lowStockAlerts: current.lowStockAlerts,
    language: current.language,
    ...patch,
  };
}

export function SettingsSection({
  id,
  title,
  description,
  icon,
  action,
  children,
  footer,
  className,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <Card className={cn("overflow-hidden", className)}>
        <CardHeader title={<span id={`${id}-title`}>{title}</span>} description={description} icon={icon} action={action} />
        <CardContent>{children}</CardContent>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border bg-slate-50/60 px-5 py-3">{footer}</div> : null}
      </Card>
    </section>
  );
}

export function ToggleRow({ title, description, control }: { title: string; description?: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-border p-3.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{title}</p>
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      <div className="pt-0.5">{control}</div>
    </div>
  );
}

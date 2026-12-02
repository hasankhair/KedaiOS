"use client";

import { FileText, Languages, Percent } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { readableError, zodFieldErrors } from "@/components/shared/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { todayBusinessDate } from "@/lib/domain/dates";
import { padSeq } from "@/lib/domain/ids";
import type { InvoiceSettingsInput } from "@/lib/services/settings.service";
import { settingsInput, SettingsSection, ToggleRow } from "./settings-kit";

/** Saves a partial settings patch; returns field errors (empty on success). */
function useSaveSettings() {
  const { db, actions } = useStore();
  return (patch: Partial<InvoiceSettingsInput>, success: string): Record<string, string> => {
    try {
      actions.updateBusinessSettings(settingsInput(db.settings, patch));
      toast.success(success);
      return {};
    } catch (e) {
      toast.error(readableError(e));
      return zodFieldErrors(e);
    }
  };
}

/* ---------------- Orders & invoices ---------------- */

export function OrdersInvoicesSection() {
  const { db } = useStore();
  const s = db.settings;
  const save = useSaveSettings();
  const [orderPrefix, setOrderPrefix] = useState(s.orderPrefix);
  const [invoicePrefix, setInvoicePrefix] = useState(s.invoicePrefix);
  const [dueDays, setDueDays] = useState(String(s.invoiceDueDays));
  const [instructions, setInstructions] = useState(s.paymentInstructions);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dueNum = Number(dueDays);
  const dueValid = /^\d{1,3}$/.test(dueDays.trim()) && dueNum <= 365;
  const dirty = orderPrefix !== s.orderPrefix || invoicePrefix !== s.invoicePrefix || dueDays !== String(s.invoiceDueDays) || instructions !== s.paymentInstructions;

  const onSave = () => {
    if (!dueValid) {
      setErrors({ invoiceDueDays: "Enter a whole number of days from 0 to 365" });
      return;
    }
    setErrors(
      save(
        { orderPrefix: orderPrefix.trim(), invoicePrefix: invoicePrefix.trim(), invoiceDueDays: dueNum, paymentInstructions: instructions },
        "Order & invoice settings saved",
      ),
    );
  };

  const nextOrder = `${orderPrefix.trim() || s.orderPrefix}-${padSeq(s.nextOrderSeq)}`;
  const nextInvoice = `${invoicePrefix.trim() || s.invoicePrefix}-${todayBusinessDate().slice(0, 4)}-${padSeq(s.nextInvoiceSeq)}`;

  return (
    <SettingsSection
      id="invoices"
      title="Orders & invoices"
      icon={<FileText />}
      description="Numbering, payment terms and stock alerts."
      footer={
        <Button onClick={onSave} disabled={!dirty}>
          Save changes
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Order number prefix" htmlFor="st-order-prefix" error={errors.orderPrefix} hint={`Next order: ${nextOrder}`}>
          <Input id="st-order-prefix" value={orderPrefix} maxLength={10} aria-invalid={errors.orderPrefix ? true : undefined} onChange={(e) => setOrderPrefix(e.target.value)} />
        </Field>
        <Field label="Invoice number prefix" htmlFor="st-invoice-prefix" error={errors.invoicePrefix} hint={`Next invoice: ${nextInvoice}`}>
          <Input
            id="st-invoice-prefix"
            value={invoicePrefix}
            maxLength={10}
            aria-invalid={errors.invoicePrefix ? true : undefined}
            onChange={(e) => setInvoicePrefix(e.target.value)}
          />
        </Field>
        <Field label="Invoice due (days)" htmlFor="st-due" error={errors.invoiceDueDays} hint="0 = due on issue date">
          <Input id="st-due" inputMode="numeric" value={dueDays} aria-invalid={errors.invoiceDueDays ? true : undefined} onChange={(e) => setDueDays(e.target.value)} />
        </Field>
        <Field
          label="Payment instructions"
          htmlFor="st-pay"
          error={errors.paymentInstructions}
          hint={`Printed on every invoice · ${instructions.length}/600`}
          className="sm:col-span-3"
        >
          <Textarea
            id="st-pay"
            rows={3}
            maxLength={600}
            value={instructions}
            placeholder="e.g. Maybank 1234 5678 9012 (Kedai Makan Aina). DuitNow QR available."
            onChange={(e) => setInstructions(e.target.value)}
          />
        </Field>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Prefixes may contain letters, numbers and dashes. Changing a prefix only affects new orders and invoices.</p>
      <div className="mt-4">
        <ToggleRow
          title="Low-stock alerts"
          description="Notify me when a product drops to or below its minimum stock level. Saves immediately."
          control={
            <Switch
              checked={s.lowStockAlerts}
              aria-label="Low-stock alerts"
              onCheckedChange={(v) => save({ lowStockAlerts: v }, v ? "Low-stock alerts turned on" : "Low-stock alerts turned off")}
            />
          }
        />
      </div>
    </SettingsSection>
  );
}

/* ---------------- Tax (SST) ---------------- */

function bpsToPctText(bps: number): string {
  return bps ? String(bps / 100) : "";
}

/** "6" → 600, "8.5" → 850. Null when not a valid percentage with at most 2 decimals. */
function pctTextToBps(text: string): number | null {
  const t = text.trim().replace(",", ".").replace(/%$/, "");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

export function TaxSection() {
  const { db } = useStore();
  const s = db.settings;
  const save = useSaveSettings();
  const [enabled, setEnabled] = useState(s.taxEnabled);
  const [label, setLabel] = useState(s.taxLabel || "SST");
  const [rate, setRate] = useState(bpsToPctText(s.taxRateBps) || "");
  const [regNo, setRegNo] = useState(s.taxRegistrationNo);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bps = pctTextToBps(rate);
  const dirty =
    enabled !== s.taxEnabled ||
    (enabled && (label !== (s.taxLabel || "SST") || rate !== bpsToPctText(s.taxRateBps) || regNo !== s.taxRegistrationNo));

  const onSave = () => {
    if (!enabled) {
      // Keep the stored label/rate/number so turning tax back on later restores them.
      setErrors(save({ taxEnabled: false }, "Tax turned off. New invoices will not include tax."));
      return;
    }
    const local: Record<string, string> = {};
    if (!label.trim()) local.taxLabel = "Enter a label, e.g. SST";
    if (bps === null) local.taxRateBps = "Enter a rate like 6 or 8.5 (max 2 decimals)";
    else if (bps <= 0) local.taxRateBps = "Enter a tax rate above 0%";
    else if (bps > 5000) local.taxRateBps = "Rate cannot exceed 50%";
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setErrors(save({ taxEnabled: true, taxLabel: label.trim(), taxRateBps: bps ?? 0, taxRegistrationNo: regNo.trim() }, "Tax settings saved. Applies to newly generated invoices."));
  };

  return (
    <SettingsSection
      id="tax"
      title="Tax (SST)"
      icon={<Percent />}
      description="KedaiOS never adds tax unless you enable it."
      action={s.taxEnabled ? <Badge tone="success">On · {s.taxLabel} {s.taxRateBps / 100}%</Badge> : <Badge tone="neutral">Off</Badge>}
      footer={
        <Button onClick={onSave} disabled={!dirty}>
          Save tax settings
        </Button>
      }
    >
      <ToggleRow
        title="Charge tax on invoices"
        description="Only turn this on if your business is registered for SST with the Royal Malaysian Customs Department (JKDM)."
        control={<Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Charge tax on invoices" />}
      />
      {enabled ? (
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Tax label" htmlFor="tax-label" error={errors.taxLabel} hint="Shown on invoices">
            <Input id="tax-label" value={label} maxLength={20} aria-invalid={errors.taxLabel ? true : undefined} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Field label="Rate (%)" htmlFor="tax-rate" error={errors.taxRateBps} hint={bps !== null && bps > 0 ? `Stored as ${bps} basis points` : "e.g. 6 or 8.5"}>
            <div className="relative">
              <Input
                id="tax-rate"
                inputMode="decimal"
                value={rate}
                placeholder="6"
                className="pr-8 text-right tabular"
                aria-invalid={errors.taxRateBps ? true : undefined}
                onChange={(e) => setRate(e.target.value)}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
            </div>
          </Field>
          <Field label="SST registration no." htmlFor="tax-reg" error={errors.taxRegistrationNo} required>
            <Input id="tax-reg" value={regNo} maxLength={60} placeholder="e.g. W10-1808-32000123" aria-invalid={errors.taxRegistrationNo ? true : undefined} onChange={(e) => setRegNo(e.target.value)} />
          </Field>
        </div>
      ) : null}
      <p className="mt-3 text-xs text-muted-foreground">
        Tax settings apply to newly generated invoices only. Existing invoices keep the tax they were issued with. Revenue in reports always excludes tax.
      </p>
    </SettingsSection>
  );
}

/* ---------------- Language ---------------- */

export function LanguageSection() {
  const { db } = useStore();
  const save = useSaveSettings();
  return (
    <SettingsSection id="language" title="Language" icon={<Languages />} description="Bahasa Melayu is a preview: navigation labels only for now.">
      <Field label="App language" htmlFor="st-lang" className="max-w-xs">
        <Select
          id="st-lang"
          value={db.settings.language}
          onChange={(e) => {
            const language = e.target.value === "ms" ? "ms" : "en";
            save({ language }, language === "ms" ? "Bahasa Melayu (preview) enabled" : "English enabled");
          }}
        >
          <option value="en">English</option>
          <option value="ms">Bahasa Melayu (preview)</option>
        </Select>
      </Field>
    </SettingsSection>
  );
}

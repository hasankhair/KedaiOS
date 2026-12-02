"use client";

import { useId, useState } from "react";
import { useActions } from "@/components/providers/store-provider";
import { MoneyInput } from "@/components/shared/money-input";
import { runAction, zodFieldErrors } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { todayBusinessDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { type Invoice, PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain/schemas";
import { balanceDue, zPaymentInput } from "@/lib/services/invoice.service";

export function RecordPaymentDialog({ invoice, open, onOpenChange }: { invoice: Invoice; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <PaymentForm invoice={invoice} onClose={() => onOpenChange(false)} /> : null}
    </Dialog>
  );
}

function PaymentForm({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const actions = useActions();
  const uid = useId();
  const fid = (n: string) => `${uid}-${n}`;
  const balance = balanceDue(invoice);
  const [amountSen, setAmountSen] = useState<number | null>(balance);
  const [date, setDate] = useState(todayBusinessDate());
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const remaining = balance - (amountSen ?? 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const parsed = zPaymentInput.safeParse({ amountSen: amountSen ?? 0, date, method, reference });
    if (!parsed.success) Object.assign(errs, zodFieldErrors(parsed.error));
    if ((amountSen ?? 0) > balance) errs.amountSen = `Cannot be more than the balance due of ${formatRM(balance)}`;
    if (Object.keys(errs).length || !parsed.success) {
      setErrors(errs);
      return;
    }
    setErrors({});
    const ok = runAction(() => actions.recordPayment(invoice.id, parsed.data), `${formatRM(parsed.data.amountSen)} recorded for ${invoice.number}`);
    if (ok) onClose();
  };

  return (
    <DialogContent
      size="sm"
      title="Record payment"
      description={`${invoice.number} · ${invoice.customer.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={fid("form")} disabled={balance === 0}>
            Record payment
          </Button>
        </>
      }
    >
      <form id={fid("form")} onSubmit={submit} noValidate className="space-y-4">
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
          <div>
            <dt className="text-muted-foreground">Total</dt>
            <dd className="tabular font-medium text-slate-900">{formatRM(invoice.totalSen)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="tabular font-medium text-slate-900">{formatRM(invoice.paidSen)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Balance due</dt>
            <dd className="tabular font-semibold text-slate-900">{formatRM(balance)}</dd>
          </div>
        </dl>
        <Field
          label="Amount received"
          htmlFor={fid("amount")}
          error={errors.amountSen}
          hint={amountSen !== null && remaining > 0 ? `${formatRM(remaining)} will remain outstanding` : amountSen === balance ? "Settles the invoice in full" : undefined}
          required
        >
          <MoneyInput id={fid("amount")} valueSen={amountSen} onChange={setAmountSen} invalid={!!errors.amountSen} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Payment date" htmlFor={fid("date")} error={errors.date} required>
            <Input id={fid("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Method" htmlFor={fid("method")} error={errors.method}>
            <Select id={fid("method")} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Reference" htmlFor={fid("ref")} error={errors.reference} hint="Optional, e.g. bank transfer ref or receipt no.">
          <Input id={fid("ref")} value={reference} maxLength={120} onChange={(e) => setReference(e.target.value)} />
        </Field>
      </form>
    </DialogContent>
  );
}

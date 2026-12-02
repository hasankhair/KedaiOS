import { formatDate } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import type { Business, BusinessSettings, Invoice } from "@/lib/domain/schemas";
import { balanceDue, PAYMENT_STATUS_LABELS, paymentStatus } from "@/lib/services/invoice.service";
import { cn } from "@/lib/utils";

export function formatTaxRate(bps: number): string {
  return `${(bps / 100).toLocaleString("en-MY", { maximumFractionDigits: 2 })}%`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "K").slice(0, 2)).toUpperCase();
}

/** A4-style invoice preview. Printed via the `.print-area` rule in globals.css. */
export function InvoiceDocument({
  invoice,
  business,
  settings,
  overdue,
}: {
  invoice: Invoice;
  business: Business;
  settings: BusinessSettings;
  overdue: boolean;
}) {
  const status = paymentStatus(invoice);
  const balance = balanceDue(invoice);
  const statusTone =
    overdue ? "border-red-200 bg-red-50 text-red-700" : status === "paid" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : status === "partially_paid" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 bg-slate-50 text-slate-700";

  return (
    <div className="print-area mx-auto w-full max-w-[210mm] overflow-hidden rounded-lg border border-border bg-white text-slate-800 shadow-card">
      <div className="flex min-h-[260mm] flex-col p-6 sm:p-10">
        <header className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            {business.logoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL from local storage
              <img src={business.logoDataUrl} alt={`${business.name} logo`} className="size-16 shrink-0 rounded-lg object-contain" />
            ) : (
              <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-lg font-semibold text-white" aria-hidden>
                {initials(business.name)}
              </div>
            )}
            <div className="space-y-0.5 text-xs text-slate-600">
              <p className="text-base font-semibold text-slate-900">{business.name}</p>
              {business.registrationNo ? <p>Reg. no. {business.registrationNo}</p> : null}
              {business.address ? <p className="max-w-64 whitespace-pre-line">{business.address}</p> : null}
              {business.phone ? <p>Tel: {business.phone}</p> : null}
              {business.email ? <p>{business.email}</p> : null}
              {invoice.taxRateBps > 0 && settings.taxRegistrationNo ? (
                <p>
                  {invoice.taxLabel || "Tax"} reg. no. {settings.taxRegistrationNo}
                </p>
              ) : null}
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-2xl font-semibold tracking-[0.2em] text-slate-900">INVOICE</p>
            <p className="mt-1 text-sm font-medium text-slate-700">{invoice.number}</p>
            <span className={cn("mt-2 inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-medium", statusTone)}>
              {overdue ? "Overdue" : PAYMENT_STATUS_LABELS[status]}
            </span>
          </div>
        </header>

        <section className="mt-8 grid gap-6 border-y border-slate-200 py-5 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bill to</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{invoice.customer.name}</p>
            {invoice.customer.phone ? <p className="text-xs text-slate-600">{invoice.customer.phone}</p> : null}
            {invoice.customer.address ? <p className="mt-0.5 max-w-72 whitespace-pre-line text-xs text-slate-600">{invoice.customer.address}</p> : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:justify-self-end">
            <dt className="text-slate-500">Invoice date</dt>
            <dd className="tabular text-right font-medium text-slate-900">{formatDate(invoice.issueDate)}</dd>
            <dt className="text-slate-500">Due date</dt>
            <dd className={cn("tabular text-right font-medium", overdue ? "text-red-600" : "text-slate-900")}>{formatDate(invoice.dueDate)}</dd>
            <dt className="text-slate-500">Balance due</dt>
            <dd className="tabular text-right font-semibold text-slate-900">{formatRM(balance)}</dd>
          </dl>
        </section>

        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-2 text-left font-semibold">#</th>
                <th className="py-2 pr-2 text-left font-semibold">Description</th>
                <th className="py-2 pr-2 text-right font-semibold">Qty</th>
                <th className="py-2 pr-2 text-right font-semibold">Unit price</th>
                <th className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((i, idx) => (
                <tr key={i.id} className="border-b border-slate-100">
                  <td className="py-2.5 pr-2 text-xs text-slate-500">{idx + 1}</td>
                  <td className="py-2.5 pr-2 text-slate-900">{i.description}</td>
                  <td className="tabular py-2.5 pr-2 text-right">{i.quantity}</td>
                  <td className="tabular py-2.5 pr-2 text-right">{formatRM(i.unitPriceSen)}</td>
                  <td className="tabular py-2.5 text-right font-medium text-slate-900">{formatRM(i.quantity * i.unitPriceSen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <dl className="w-full max-w-72 space-y-1.5 text-sm">
            <Row label="Subtotal" value={formatRM(invoice.subtotalSen)} />
            {invoice.discountSen > 0 ? <Row label="Discount" value={`− ${formatRM(invoice.discountSen)}`} /> : null}
            {invoice.taxRateBps > 0 ? <Row label={`${invoice.taxLabel || "Tax"} (${formatTaxRate(invoice.taxRateBps)})`} value={formatRM(invoice.taxSen)} /> : null}
            {invoice.deliveryChargeSen > 0 ? <Row label="Delivery" value={formatRM(invoice.deliveryChargeSen)} /> : null}
            <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-semibold text-slate-900">
              <dt>Total</dt>
              <dd className="tabular">{formatRM(invoice.totalSen)}</dd>
            </div>
            <Row label="Amount paid" value={formatRM(invoice.paidSen)} />
            <div className="flex justify-between rounded-md bg-slate-100 px-2 py-1.5 font-semibold text-slate-900">
              <dt>Balance due</dt>
              <dd className="tabular">{formatRM(balance)}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-8 grid gap-6 text-xs sm:grid-cols-2">
          {settings.paymentInstructions ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Payment instructions</p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{settings.paymentInstructions}</p>
            </div>
          ) : null}
          {invoice.notes ? (
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Notes</p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{invoice.notes}</p>
            </div>
          ) : null}
        </div>

        <footer className="mt-auto pt-10 text-center text-[10px] text-slate-400">
          Thank you for your business · Generated by KedaiOS
        </footer>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-slate-500">{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}

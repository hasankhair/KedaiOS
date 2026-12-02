"use client";

import { ArrowLeft, CheckCircle2, Download, Info, Loader2, Pencil, Printer, SearchX, ShoppingBag, Wallet } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useStore } from "@/components/providers/store-provider";
import { OrderStatusBadge, PaymentBadge } from "@/components/shared/status-badges";
import { readableError, runAction } from "@/components/shared/use-action";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Label, Select } from "@/components/ui/input";
import { formatDate, formatDateTime } from "@/lib/domain/dates";
import { formatRM } from "@/lib/domain/money";
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, type PaymentMethod } from "@/lib/domain/schemas";
import { balanceDue, invoicePayments, isOverdue, paymentStatus } from "@/lib/services/invoice.service";
import { InvoiceDocument } from "./invoice-document";
import { InvoiceEditDialog } from "./invoice-edit-dialog";
import { RecordPaymentDialog } from "./record-payment-dialog";

export function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { db, actions } = useStore();
  const router = useRouter();
  const now = useMemo(() => new Date(), []);
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [markOpen, setMarkOpen] = useState(false);
  const [markMethod, setMarkMethod] = useState<PaymentMethod>("cash");
  const [pdfBusy, setPdfBusy] = useState(false);

  const invoice = db.invoices.find((i) => i.id === id);
  if (!invoice) {
    return (
      <Card>
        <EmptyState
          icon={<SearchX />}
          title="Invoice not found"
          description="The link may be incorrect, or the data was reset."
          action={
            <Button asChild variant="secondary">
              <Link href="/invoices">
                <ArrowLeft /> Back to invoices
              </Link>
            </Button>
          }
        />
      </Card>
    );
  }

  const status = paymentStatus(invoice);
  const overdue = isOverdue(invoice, now);
  const balance = balanceDue(invoice);
  const payments = invoicePayments(db, invoice.id);
  const order = invoice.orderId ? db.orders.find((o) => o.id === invoice.orderId) : undefined;

  const downloadPdf = async () => {
    setPdfBusy(true);
    try {
      const { downloadInvoicePdf } = await import("./invoice-pdf");
      await downloadInvoicePdf({ invoice, business: db.business, settings: db.settings, payments, overdue });
      toast.success(`${invoice.number}.pdf downloaded`);
    } catch (e) {
      toast.error(`Could not create PDF: ${readableError(e)}`);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="icon" aria-label="Back to invoices" onClick={() => router.push("/invoices")}>
            <ArrowLeft />
          </Button>
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight text-slate-900">
              {invoice.number} <PaymentBadge status={status} overdue={overdue} />
            </h1>
            <p className="text-sm text-muted-foreground">
              {invoice.customer.name} · issued {formatDate(invoice.issueDate)} · due {formatDate(invoice.dueDate)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setEditOpen(true)}>
            <Pencil /> Edit
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer /> Print
          </Button>
          <Button variant="secondary" onClick={downloadPdf} disabled={pdfBusy}>
            {pdfBusy ? <Loader2 className="animate-spin" /> : <Download />} Download PDF
          </Button>
          {balance > 0 ? (
            <>
              <Button variant="secondary" onClick={() => setPayOpen(true)}>
                <Wallet /> Record payment
              </Button>
              <Button variant="success" onClick={() => setMarkOpen(true)}>
                <CheckCircle2 /> Mark as paid
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 overflow-x-auto">
          <InvoiceDocument invoice={invoice} business={db.business} settings={db.settings} overdue={overdue} />
        </div>

        <div className="no-print space-y-4">
          <Card>
            <CardHeader title="Payment" icon={<Wallet />} />
            <CardContent className="space-y-3">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Total</dt>
                  <dd className="tabular">{formatRM(invoice.totalSen)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Paid</dt>
                  <dd className="tabular text-emerald-700">{formatRM(invoice.paidSen)}</dd>
                </div>
                <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-slate-900">
                  <dt>Balance due</dt>
                  <dd className="tabular">{formatRM(balance)}</dd>
                </div>
              </dl>
              {overdue ? <p className="text-xs text-red-600">Payment was due on {formatDate(invoice.dueDate)}.</p> : null}
              <div>
                <p className="mb-2 text-xs font-medium text-slate-700">Payment history</p>
                {payments.length ? (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {payments.map((p) => (
                      <li key={p.id} className="flex items-start justify-between gap-2 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">{PAYMENT_METHOD_LABELS[p.method]}</p>
                          <p className="truncate text-muted-foreground">
                            {formatDate(p.date)}
                            {p.reference ? ` · ${p.reference}` : ""}
                          </p>
                        </div>
                        <span className="tabular shrink-0 font-medium text-emerald-700">{formatRM(p.amountSen)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">No payments recorded yet.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader title="Source order" icon={<ShoppingBag />} />
            <CardContent className="space-y-2 text-sm">
              {order ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/orders/${order.id}`} className="font-semibold text-brand-700 hover:underline">
                      {order.number}
                    </Link>
                    <OrderStatusBadge status={order.status} />
                  </div>
                  {order.status === "cancelled" ? (
                    <p className="text-xs text-amber-700">The order was cancelled. Follow up with the customer about this invoice.</p>
                  ) : null}
                </>
              ) : (
                <p className="text-xs text-muted-foreground">{invoice.orderId ? "The source order no longer exists." : "Not linked to an order."}</p>
              )}
              <p className="flex items-start gap-1.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                <Info className="mt-0.5 size-3.5 shrink-0 text-slate-400" />
                Invoices don&apos;t create revenue; revenue is recognised when the order is completed.
              </p>
              <p className="text-[11px] text-muted-foreground">Last updated {formatDateTime(invoice.updatedAt)}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <InvoiceEditDialog invoice={invoice} open={editOpen} onOpenChange={setEditOpen} />
      <RecordPaymentDialog invoice={invoice} open={payOpen} onOpenChange={setPayOpen} />
      <ConfirmDialog
        open={markOpen}
        onOpenChange={setMarkOpen}
        tone="default"
        title={`Mark ${invoice.number} as paid?`}
        confirmLabel={`Record ${formatRM(balance)}`}
        description={
          <div className="space-y-3">
            <p>
              A payment of <strong>{formatRM(balance)}</strong> dated today will be recorded, settling the invoice in full.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mark-paid-method">Payment method</Label>
              <Select id="mark-paid-method" value={markMethod} onChange={(e) => setMarkMethod(e.target.value as PaymentMethod)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABELS[m]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        }
        onConfirm={() => {
          runAction(() => actions.markInvoicePaid(invoice.id, markMethod), `${invoice.number} marked as paid`);
        }}
      />
    </div>
  );
}

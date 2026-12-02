import Link from "next/link";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { formatRM } from "@/lib/domain/money";
import type { Expense } from "@/lib/domain/schemas";

/** Read-only lines of a stock purchase. Line totals are qty × unit cost as recorded. */
export function PurchaseLinesTable({ expense }: { expense: Expense }) {
  return (
    <div className="rounded-xl border border-border">
      <Table>
        <THead>
          <tr>
            <TH>Product</TH>
            <TH className="text-right">Qty</TH>
            <TH className="text-right">Unit cost</TH>
            <TH className="text-right">Line total</TH>
          </tr>
        </THead>
        <tbody>
          {expense.purchaseItems.map((l, i) => (
            <TR key={`${l.productId}-${i}`}>
              <TD>
                <Link href={`/inventory?product=${l.productId}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                  {l.name}
                </Link>
              </TD>
              <TD className="tabular text-right">{l.quantity}</TD>
              <TD className="tabular text-right">{formatRM(l.unitCostSen)}</TD>
              <TD className="tabular text-right">{formatRM(l.quantity * l.unitCostSen)}</TD>
            </TR>
          ))}
          <TR>
            <TD colSpan={3} className="text-right text-xs font-medium text-muted-foreground">
              Total
            </TD>
            <TD className="tabular text-right font-semibold text-slate-900">{formatRM(expense.amountSen)}</TD>
          </TR>
        </tbody>
      </Table>
    </div>
  );
}

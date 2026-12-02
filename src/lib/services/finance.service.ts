import { toBusinessDate } from "@/lib/domain/dates";
import { EXPENSE_CATEGORIES, type Database, type ExpenseCategory, type Order, type Product } from "@/lib/domain/schemas";
import { orderTotals } from "./order.service";

/**
 * ACCOUNTING POLICY (shown in-app on the Reports page)
 * - Revenue: grand total (after discount, including delivery, excluding tax) of orders with status Completed,
 *   recognised on the KL business date of completion. Invoices do not create revenue.
 * - COGS: quantity × unit cost snapshotted when the order was confirmed. Lines without a known cost are reported
 *   as missing — never treated as zero.
 * - Operating expenses: expenses of kind "operating" by expense date.
 * - Inventory purchases are capitalised into stock; they appear as "cash spent on stock" but not as operating
 *   expenses, so their cost reaches profit only once, through COGS when sold.
 */
export const ACCOUNTING_POLICY = [
  "Revenue is recognised when an order is marked Completed, on its completion date. Generating an invoice does not create revenue.",
  "Revenue = order grand total after discounts, including delivery charges, excluding any tax collected.",
  "COGS uses the product's unit cost recorded at the moment the order was confirmed and stock was deducted.",
  "Gross profit = Revenue − COGS. Net profit = Gross profit − Operating expenses.",
  "Stock purchases are added to inventory at weighted-average cost and shown as cash spent on stock. They are not counted as operating expenses, so the same purchase is never counted twice.",
  "Products without a recorded cost are flagged. Profit figures that depend on them are marked incomplete.",
];

export interface DateRange {
  /** inclusive YYYY-MM-DD */
  start: string;
  /** inclusive YYYY-MM-DD */
  end: string;
}

export function inRange(date: string, range: DateRange): boolean {
  return date >= range.start && date <= range.end;
}

/** Completed orders recognised within the range (by completion date). */
export function recognisedOrders(db: Pick<Database, "orders">, range: DateRange): Order[] {
  return db.orders.filter((o) => o.status === "completed" && o.completedAt && inRange(toBusinessDate(o.completedAt), range));
}

export interface CogsResult {
  cogsSen: number;
  missingCostLines: number;
  revenueWithoutCostSen: number;
  productsWithoutCost: string[];
}

export function cogsForOrders(orders: Order[]): CogsResult {
  let cogsSen = 0;
  let missingCostLines = 0;
  let revenueWithoutCostSen = 0;
  const names = new Set<string>();
  for (const o of orders) {
    for (const i of o.items) {
      if (i.unitCostSen === null) {
        missingCostLines++;
        revenueWithoutCostSen += i.quantity * i.unitPriceSen;
        names.add(i.name);
      } else {
        cogsSen += i.quantity * i.unitCostSen;
      }
    }
  }
  return { cogsSen, missingCostLines, revenueWithoutCostSen, productsWithoutCost: [...names] };
}

export interface ProfitAndLoss extends CogsResult {
  revenueSen: number;
  grossProfitSen: number;
  operatingExpensesSen: number;
  netProfitSen: number;
  stockPurchasesSen: number;
  recognisedOrderCount: number;
  /** False when some revenue has unknown cost: profit is overstated by an unknown amount. */
  isComplete: boolean;
  grossMarginPct: number | null;
  expensesByCategory: Record<ExpenseCategory, number>;
}

export function expensesByCategory(db: Pick<Database, "expenses">, range: DateRange): Record<ExpenseCategory, number> {
  const out = Object.fromEntries(EXPENSE_CATEGORIES.map((c) => [c, 0])) as Record<ExpenseCategory, number>;
  for (const e of db.expenses) if (inRange(e.date, range)) out[e.category] += e.amountSen;
  return out;
}

export function operatingExpenses(db: Pick<Database, "expenses">, range: DateRange): number {
  return db.expenses.filter((e) => e.kind === "operating" && inRange(e.date, range)).reduce((a, e) => a + e.amountSen, 0);
}

export function stockPurchases(db: Pick<Database, "expenses">, range: DateRange): number {
  return db.expenses.filter((e) => e.kind === "inventory_purchase" && inRange(e.date, range)).reduce((a, e) => a + e.amountSen, 0);
}

export function profitAndLoss(db: Pick<Database, "orders" | "expenses">, range: DateRange): ProfitAndLoss {
  const orders = recognisedOrders(db, range);
  const revenueSen = orders.reduce((a, o) => a + orderTotals(o).totalSen, 0);
  const cogs = cogsForOrders(orders);
  const grossProfitSen = revenueSen - cogs.cogsSen;
  const opex = operatingExpenses(db, range);
  return {
    ...cogs,
    revenueSen,
    grossProfitSen,
    operatingExpensesSen: opex,
    netProfitSen: grossProfitSen - opex,
    stockPurchasesSen: stockPurchases(db, range),
    recognisedOrderCount: orders.length,
    isComplete: cogs.missingCostLines === 0,
    grossMarginPct: revenueSen > 0 ? (grossProfitSen / revenueSen) * 100 : null,
    expensesByCategory: expensesByCategory(db, range),
  };
}

/** Unit margin based on current price and cost. Null when cost is unknown or price is zero. */
export function productMargin(p: Pick<Product, "priceSen" | "costSen">): { marginSen: number; marginPct: number } | null {
  if (p.costSen === null || p.priceSen <= 0) return null;
  const marginSen = p.priceSen - p.costSen;
  return { marginSen, marginPct: (marginSen / p.priceSen) * 100 };
}

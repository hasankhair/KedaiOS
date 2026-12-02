import type { AiProcessingLog, OrderStatus, Payment } from "@/lib/domain/schemas";
import * as catalog from "@/lib/services/catalog.service";
import * as expenses from "@/lib/services/expense.service";
import * as inventory from "@/lib/services/inventory.service";
import * as invoices from "@/lib/services/invoice.service";
import * as orders from "@/lib/services/order.service";
import * as settings from "@/lib/services/settings.service";
import { logActivity } from "@/lib/services/transaction";
import type { Store } from "./store";

/** UI-facing mutations. Each one is a single atomic transaction through the store. */
export function createActions(store: Store) {
  const c = store.commit.bind(store);
  return {
    // Orders
    createOrder: (input: orders.OrderInput, opts: { status: "draft" | "pending"; confirm?: boolean }) =>
      c((db, ctx) => {
        const o = orders.createOrder(db, ctx, input, opts.status);
        if (opts.confirm) orders.transitionOrder(db, ctx, o.id, "confirmed");
        return o;
      }),
    updateOrder: (id: string, input: orders.OrderInput) => c((db, ctx) => orders.updateOrder(db, ctx, id, input)),
    deleteOrder: (id: string) => c((db, ctx) => orders.deleteOrder(db, ctx, id)),
    transitionOrder: (id: string, to: OrderStatus) => c((db, ctx) => orders.transitionOrder(db, ctx, id, to)),

    // Invoices
    generateInvoice: (orderId: string) => c((db, ctx) => invoices.generateInvoiceFromOrder(db, ctx, orderId)),
    updateInvoice: (id: string, input: invoices.InvoiceEditInput) => c((db, ctx) => invoices.updateInvoice(db, ctx, id, input)),
    recordPayment: (id: string, input: invoices.PaymentInput) => c((db, ctx) => invoices.recordPayment(db, ctx, id, input)),
    markInvoicePaid: (id: string, method?: Payment["method"]) => c((db, ctx) => invoices.markInvoicePaid(db, ctx, id, method)),

    // Inventory
    createProduct: (input: catalog.ProductInput, openingStock: number) => c((db, ctx) => catalog.createProduct(db, ctx, input, openingStock)),
    updateProduct: (id: string, input: catalog.ProductInput) => c((db, ctx) => catalog.updateProduct(db, ctx, id, input)),
    deleteOrArchiveProduct: (id: string) => c((db, ctx) => catalog.deleteOrArchiveProduct(db, ctx, id)),
    restoreProduct: (id: string) => c((db, ctx) => catalog.restoreProduct(db, ctx, id)),
    updateStock: (input: inventory.StockUpdateInput) => c((db, ctx) => inventory.updateStock(db, ctx, input)),
    applyProductImport: (rows: catalog.ProductImportRow[]) => c((db, ctx) => catalog.applyProductImport(db, ctx, rows)),
    createCategory: (name: string) => c((db, ctx) => catalog.createCategory(db, ctx, name)),
    renameCategory: (id: string, name: string) => c((db) => catalog.renameCategory(db, id, name)),
    deleteCategory: (id: string) => c((db) => catalog.deleteCategory(db, id)),

    // Customers
    createCustomer: (input: catalog.CustomerInput) => c((db, ctx) => catalog.createCustomer(db, ctx, input)),
    updateCustomer: (id: string, input: catalog.CustomerInput) => c((db) => catalog.updateCustomer(db, id, input)),
    deleteCustomer: (id: string) => c((db) => catalog.deleteCustomer(db, id)),

    // Expenses
    createExpense: (input: expenses.ExpenseInput) => c((db, ctx) => expenses.createExpense(db, ctx, input)),
    createInventoryPurchase: (input: expenses.InventoryPurchaseInput) => c((db, ctx) => expenses.createInventoryPurchase(db, ctx, input)),
    updateExpense: (id: string, input: expenses.ExpenseInput) => c((db, ctx) => expenses.updateExpense(db, ctx, id, input)),
    deleteExpense: (id: string) => c((db, ctx) => expenses.deleteExpense(db, ctx, id)),

    // Settings
    updateBusinessProfile: (input: settings.BusinessProfileInput) => c((db, ctx) => settings.updateBusinessProfile(db, ctx, input)),
    updateBusinessSettings: (input: settings.InvoiceSettingsInput) => c((db, ctx) => settings.updateBusinessSettings(db, ctx, input)),
    dismissOnboarding: () => c((db) => void (db.settings.onboardingDismissed = true)),
    showOnboarding: () => c((db) => void (db.settings.onboardingDismissed = false)),

    // Notifications
    markNotificationRead: (id: string) =>
      c((db) => {
        const n = db.notifications.find((x) => x.id === id);
        if (n) n.read = true;
      }),
    markAllNotificationsRead: () => c((db) => db.notifications.forEach((n) => (n.read = true))),

    // AI logs
    logAi: (entry: Omit<AiProcessingLog, "id" | "businessId" | "createdAt">) =>
      c((db, ctx) => {
        db.aiLogs.push({ ...entry, id: ctx.id("ai"), businessId: db.business.id, createdAt: ctx.now.toISOString() });
        logActivity(
          db,
          ctx,
          "ai_extraction",
          `${entry.mode === "receipt" ? "Receipt" : entry.mode === "assistant" ? "Question" : "Order"} processed from ${entry.source} (${entry.engine === "llm" ? entry.model ?? "LLM" : "rule-based"})`,
          "ai",
          null,
        );
      }),

    // Data management
    resetDemo: () => store.resetDemo(),
    startEmpty: (name: string) => store.startEmpty(name),
    importBackup: (json: string) => store.importBackup(json),
  };
}

export type Actions = ReturnType<typeof createActions>;

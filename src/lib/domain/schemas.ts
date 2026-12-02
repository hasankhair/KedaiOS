import { z } from "zod";
import { isIsoDate } from "./dates";

/* ---------- primitives ---------- */

export const zId = z.string().min(1).max(64);
export const zSen = z.number().int().min(0).max(1_000_000_000);
export const zIsoDate = z.string().refine(isIsoDate, "Expected date YYYY-MM-DD");
export const zTimestamp = z.string().min(10);
const zTrimmed = (max: number) => z.string().trim().max(max);

/* ---------- enums ---------- */

export const ORDER_STATUSES = ["draft", "pending", "confirmed", "processing", "completed", "cancelled"] as const;
export const zOrderStatus = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof zOrderStatus>;

export const ORDER_SOURCES = ["manual", "paste", "screenshot", "voice"] as const;
export const zOrderSource = z.enum(ORDER_SOURCES);
export type OrderSource = z.infer<typeof zOrderSource>;

export const MOVEMENT_TYPES = ["opening", "purchase", "sale", "adjustment", "return", "cancellation_reversal"] as const;
export const zMovementType = z.enum(MOVEMENT_TYPES);
export type MovementType = z.infer<typeof zMovementType>;

export const EXPENSE_CATEGORIES = [
  "inventory_purchases",
  "rent",
  "utilities",
  "transport",
  "marketing",
  "salaries",
  "equipment",
  "other",
] as const;
export const zExpenseCategory = z.enum(EXPENSE_CATEGORIES);
export type ExpenseCategory = z.infer<typeof zExpenseCategory>;

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  inventory_purchases: "Inventory purchases",
  rent: "Rent",
  utilities: "Utilities",
  transport: "Transport",
  marketing: "Marketing",
  salaries: "Salaries",
  equipment: "Equipment",
  other: "Other",
};

export const PAYMENT_METHODS = ["cash", "bank_transfer", "duitnow", "ewallet", "card", "other"] as const;
export const zPaymentMethod = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof zPaymentMethod>;
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  bank_transfer: "Bank transfer",
  duitnow: "DuitNow QR",
  ewallet: "E-wallet",
  card: "Card",
  other: "Other",
};

/* ---------- entities ---------- */

export const zUser = z.object({
  id: zId,
  name: z.string(),
  email: z.string(),
  role: z.enum(["owner", "staff"]),
});
export type User = z.infer<typeof zUser>;

export const zBusiness = z.object({
  id: zId,
  ownerId: zId,
  name: zTrimmed(120).min(1),
  ownerName: zTrimmed(120),
  phone: zTrimmed(40),
  email: zTrimmed(120),
  address: zTrimmed(400),
  registrationNo: zTrimmed(60),
  logoDataUrl: z.string().nullable(),
  currency: z.literal("MYR"),
  timezone: z.literal("Asia/Kuala_Lumpur"),
  createdAt: zTimestamp,
});
export type Business = z.infer<typeof zBusiness>;

export const zBusinessSettings = z.object({
  businessId: zId,
  orderPrefix: zTrimmed(10).min(1),
  nextOrderSeq: z.number().int().min(1),
  invoicePrefix: zTrimmed(10).min(1),
  nextInvoiceSeq: z.number().int().min(1),
  invoiceDueDays: z.number().int().min(0).max(365),
  paymentInstructions: zTrimmed(600),
  taxEnabled: z.boolean(),
  taxLabel: zTrimmed(20),
  taxRateBps: z.number().int().min(0).max(5000),
  taxRegistrationNo: zTrimmed(60),
  language: z.enum(["en", "ms"]),
  lowStockAlerts: z.boolean(),
  onboardingDismissed: z.boolean(),
});
export type BusinessSettings = z.infer<typeof zBusinessSettings>;

export const zCustomer = z.object({
  id: zId,
  businessId: zId,
  name: zTrimmed(120).min(1),
  phone: zTrimmed(40),
  email: zTrimmed(120),
  address: zTrimmed(400),
  notes: zTrimmed(1000),
  createdAt: zTimestamp,
});
export type Customer = z.infer<typeof zCustomer>;

export const zCategory = z.object({ id: zId, businessId: zId, name: zTrimmed(60).min(1) });
export type Category = z.infer<typeof zCategory>;

export const zSupplier = z.object({
  id: zId,
  businessId: zId,
  name: zTrimmed(120).min(1),
  phone: zTrimmed(40),
  address: zTrimmed(400),
  createdAt: zTimestamp,
});
export type Supplier = z.infer<typeof zSupplier>;

export const zProduct = z.object({
  id: zId,
  businessId: zId,
  name: zTrimmed(120).min(1),
  sku: zTrimmed(40).min(1),
  categoryId: zId.nullable(),
  description: zTrimmed(1000),
  costSen: zSen.nullable(),
  priceSen: zSen,
  stock: z.number().int(),
  minStock: z.number().int().min(0),
  unit: zTrimmed(20).min(1),
  imageDataUrl: z.string().nullable(),
  aliases: z.array(z.string()),
  archived: z.boolean(),
  createdAt: zTimestamp,
  updatedAt: zTimestamp,
});
export type Product = z.infer<typeof zProduct>;

export const zOrderItem = z.object({
  id: zId,
  productId: zId.nullable(),
  name: zTrimmed(120).min(1),
  quantity: z.number().int().min(1).max(100_000),
  unitPriceSen: zSen,
  unitCostSen: zSen.nullable(),
});
export type OrderItem = z.infer<typeof zOrderItem>;

export const zCustomerSnapshot = z.object({
  name: zTrimmed(120),
  phone: zTrimmed(40),
  address: zTrimmed(400),
});
export type CustomerSnapshot = z.infer<typeof zCustomerSnapshot>;

export const zOrder = z.object({
  id: zId,
  businessId: zId,
  number: z.string(),
  customerId: zId.nullable(),
  customer: zCustomerSnapshot,
  status: zOrderStatus,
  items: z.array(zOrderItem),
  discountSen: zSen,
  deliveryChargeSen: zSen,
  deliveryDate: zIsoDate.nullable(),
  deliveryAddress: zTrimmed(400),
  notes: zTrimmed(2000),
  source: zOrderSource,
  fingerprint: z.string(),
  createdAt: zTimestamp,
  updatedAt: zTimestamp,
  confirmedAt: zTimestamp.nullable(),
  completedAt: zTimestamp.nullable(),
  cancelledAt: zTimestamp.nullable(),
});
export type Order = z.infer<typeof zOrder>;

export const zInventoryMovement = z.object({
  id: zId,
  businessId: zId,
  productId: zId,
  type: zMovementType,
  quantity: z.number().int(),
  unitCostSen: zSen.nullable(),
  balanceAfter: z.number().int(),
  referenceType: z.enum(["order", "expense", "manual", "import"]),
  referenceId: z.string().nullable(),
  idempotencyKey: z.string().min(1),
  note: zTrimmed(400),
  createdAt: zTimestamp,
});
export type InventoryMovement = z.infer<typeof zInventoryMovement>;

export const zPurchaseItem = z.object({
  productId: zId,
  name: z.string(),
  quantity: z.number().int().min(1),
  unitCostSen: zSen,
});
export type PurchaseItem = z.infer<typeof zPurchaseItem>;

export const zExpense = z.object({
  id: zId,
  businessId: zId,
  kind: z.enum(["operating", "inventory_purchase"]),
  category: zExpenseCategory,
  description: zTrimmed(200).min(1),
  amountSen: zSen,
  date: zIsoDate,
  supplierId: zId.nullable(),
  supplierName: zTrimmed(120),
  receiptImage: z.string().nullable(),
  notes: zTrimmed(1000),
  purchaseItems: z.array(zPurchaseItem),
  createdAt: zTimestamp,
  updatedAt: zTimestamp,
});
export type Expense = z.infer<typeof zExpense>;

export const zInvoiceItem = z.object({
  id: zId,
  productId: zId.nullable(),
  description: zTrimmed(200).min(1),
  quantity: z.number().int().min(1),
  unitPriceSen: zSen,
});
export type InvoiceItem = z.infer<typeof zInvoiceItem>;

export const zInvoice = z.object({
  id: zId,
  businessId: zId,
  number: z.string(),
  orderId: zId.nullable(),
  customer: zCustomerSnapshot,
  issueDate: zIsoDate,
  dueDate: zIsoDate,
  items: z.array(zInvoiceItem).min(1),
  discountSen: zSen,
  deliveryChargeSen: zSen,
  taxLabel: z.string(),
  taxRateBps: z.number().int().min(0),
  taxSen: zSen,
  subtotalSen: zSen,
  totalSen: zSen,
  paidSen: zSen,
  notes: zTrimmed(1000),
  createdAt: zTimestamp,
  updatedAt: zTimestamp,
});
export type Invoice = z.infer<typeof zInvoice>;

export const zPayment = z.object({
  id: zId,
  businessId: zId,
  invoiceId: zId,
  amountSen: zSen.min(1),
  date: zIsoDate,
  method: zPaymentMethod,
  reference: zTrimmed(120),
  createdAt: zTimestamp,
});
export type Payment = z.infer<typeof zPayment>;

export const zNotification = z.object({
  id: zId,
  businessId: zId,
  type: z.enum(["low_stock", "out_of_stock", "info"]),
  message: z.string(),
  productId: zId.nullable(),
  read: z.boolean(),
  createdAt: zTimestamp,
});
export type AppNotification = z.infer<typeof zNotification>;

export const ACTIVITY_TYPES = [
  "order_created",
  "order_status",
  "order_updated",
  "order_deleted",
  "stock_updated",
  "product_created",
  "product_updated",
  "product_archived",
  "invoice_generated",
  "invoice_updated",
  "payment_recorded",
  "expense_recorded",
  "expense_deleted",
  "low_stock",
  "ai_extraction",
  "settings_updated",
] as const;
export const zActivityLog = z.object({
  id: zId,
  businessId: zId,
  type: z.enum(ACTIVITY_TYPES),
  message: z.string(),
  entityType: z.enum(["order", "product", "invoice", "expense", "customer", "settings", "ai"]).nullable(),
  entityId: z.string().nullable(),
  createdAt: zTimestamp,
});
export type ActivityLog = z.infer<typeof zActivityLog>;
export type ActivityType = ActivityLog["type"];

export const zAiProcessingLog = z.object({
  id: zId,
  businessId: zId,
  source: z.enum(["paste", "screenshot", "voice", "receipt", "assistant"]),
  mode: z.enum(["order", "receipt", "assistant"]),
  engine: z.enum(["llm", "rules"]),
  model: z.string().nullable(),
  overallConfidence: z.number().min(0).max(1).nullable(),
  status: z.enum(["success", "error", "fallback"]),
  message: z.string(),
  durationMs: z.number().min(0),
  inputPreview: z.string().max(200),
  createdAt: zTimestamp,
});
export type AiProcessingLog = z.infer<typeof zAiProcessingLog>;

/* ---------- database snapshot ---------- */

export const SCHEMA_VERSION = 1;

export const zDatabase = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  seededAt: zTimestamp,
  user: zUser,
  business: zBusiness,
  settings: zBusinessSettings,
  customers: z.array(zCustomer),
  categories: z.array(zCategory),
  suppliers: z.array(zSupplier),
  products: z.array(zProduct),
  orders: z.array(zOrder),
  movements: z.array(zInventoryMovement),
  expenses: z.array(zExpense),
  invoices: z.array(zInvoice),
  payments: z.array(zPayment),
  notifications: z.array(zNotification),
  activity: z.array(zActivityLog),
  aiLogs: z.array(zAiProcessingLog),
});
export type Database = z.infer<typeof zDatabase>;

/** Execution context passed to every service: clock + id generator (injectable for tests). */
export interface Ctx {
  now: Date;
  id: (prefix: string) => string;
}

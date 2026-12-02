# KedaiOS — Requirements

Acceptance criteria use EARS style (WHEN / IF / THE SYSTEM SHALL). IDs are referenced from `design.md` and `tasks.md`.

## R1 Demo mode and storage
**User story:** As a hackathon judge or new owner, I want to use KedaiOS immediately without accounts or API keys.
1. WHEN the app loads with no stored data THE SYSTEM SHALL seed a Malaysian demo business (products, customers,
   suppliers, ~90 days of orders, expenses, invoices, payments).
2. THE SYSTEM SHALL show a visible "Demo Mode" indicator while data is stored in localStorage.
3. WHEN the owner clicks "Reset demo data" and confirms THE SYSTEM SHALL replace all data with a fresh seed.
4. THE SYSTEM SHALL store each business's data under a business-scoped key and every record SHALL carry `businessId`.
5. IF stored data fails schema validation THE SYSTEM SHALL offer a reset instead of crashing.

## R2 Overview dashboard
1. THE SYSTEM SHALL show KPI cards: Total Revenue, Total Orders, Estimated Profit, Inventory Value, Pending Orders,
   Low Stock Products.
2. WHEN the period filter changes (Today, 7, 30, 90 days, custom) THE SYSTEM SHALL recompute every card and chart.
3. THE SYSTEM SHALL show charts: revenue over time, orders over time, revenue vs expenses, best sellers, inventory status.
4. THE SYSTEM SHALL show a recent activity feed sourced from `activity_logs`.
5. THE SYSTEM SHALL show insights generated only from stored data; IF a comparison period has no data THE SYSTEM
   SHALL NOT show a percentage change.
6. IF any recognised sale lacks product cost THE SYSTEM SHALL mark profit as incomplete.

## R3 AI Business Brain — capture
1. THE SYSTEM SHALL offer four inputs: Paste message, Upload screenshot, Record voice, Upload receipt.
2. WHEN text is submitted THE SYSTEM SHALL extract customer name, phone, address, items (name, quantity, unit price),
   delivery date and notes into the common `ExtractionResult` schema.
3. THE SYSTEM SHALL match extracted items against inventory and show per-item confidence; IF confidence < 0.5
   THE SYSTEM SHALL flag the item for manual product selection.
4. WHEN an LLM provider is configured THE SYSTEM SHALL use it server-side and validate its JSON with Zod; IF it is not
   configured or fails THE SYSTEM SHALL use the deterministic extractor and label the result "Rule-based (Demo)".
5. WHEN a screenshot (PNG/JPG/JPEG ≤ 8 MB) is uploaded THE SYSTEM SHALL preview it, run Tesseract OCR with progress,
   and let the user edit the text before extraction. Other types or sizes SHALL be rejected with a message.
6. WHEN the user records voice in a supporting browser THE SYSTEM SHALL show a recording indicator and live
   transcript (English or Bahasa Melayu) that the user can edit. IF unsupported or permission is denied THE SYSTEM
   SHALL explain why and allow typing the transcript.
7. THE SYSTEM SHALL NOT create a confirmed order or change stock from OCR, voice or AI output without explicit approval.
8. WHEN an extracted order resembles an existing non-cancelled order from the last 48 hours THE SYSTEM SHALL warn
   about a possible duplicate and require explicit override.
9. WHEN a receipt is processed THE SYSTEM SHALL extract supplier, date, items, quantities, unit prices and total, and
   offer "Record as expense" or "Record as inventory purchase".
10. THE SYSTEM SHALL log each extraction run (engine, confidence, duration) to `ai_processing_logs`.

## R4 AI assistant (Ask KedaiOS)
1. WHEN the owner asks a supported question THE SYSTEM SHALL classify intent and period, compute the answer with
   deterministic code from stored data, and show the figures used.
2. THE SYSTEM SHALL NOT display any monetary figure produced by an LLM.
3. IF the question is not understood THE SYSTEM SHALL list example questions it can answer.

## R5 Orders
1. Statuses: Draft, Pending, Confirmed, Processing, Completed, Cancelled.
2. THE SYSTEM SHALL support manual creation, AI creation, edit (draft/pending), delete (draft only), search, filter by
   status and date, details, notes and invoice generation.
3. Order totals: subtotal = Σ qty × unit price; grand total = subtotal − discount + delivery charge; discount SHALL
   NOT exceed subtotal.
4. WHEN an order becomes Confirmed THE SYSTEM SHALL deduct stock once per line using idempotent movements. IF any
   line is unmatched or stock is insufficient THE SYSTEM SHALL refuse confirmation and explain why.
5. Draft and Pending orders SHALL NOT affect stock.
6. WHEN a Confirmed or Processing order is cancelled THE SYSTEM SHALL create exactly one reversal per sale movement.
7. Completed orders SHALL NOT be cancelled (use a stock Return instead).

## R6 Inventory
1. Product fields: id, name, SKU (unique per business), category, description, purchase cost (nullable), selling
   price, stock, minimum stock, unit, image, created date.
2. THE SYSTEM SHALL support add, edit, search, filter by category, sort, stock update, movement history, CSV import
   (validated, preview before apply) and CSV export.
3. Status: Out of Stock (≤ 0), Low Stock (≤ minimum), In Stock.
4. WHEN stock falls to or below minimum THE SYSTEM SHALL create a low-stock notification.
5. IF a product is referenced by orders or movements THE SYSTEM SHALL archive instead of hard delete.
6. Movement types: purchase, sale, adjustment, return, cancellation_reversal, opening.
7. Inventory valuation = Σ stock × unit purchase cost; products without cost SHALL be listed as unvalued.

## R7 Expenses & receipts
1. Categories: Inventory purchases, Rent, Utilities, Transport, Marketing, Salaries, Equipment, Other.
2. THE SYSTEM SHALL support add, edit, delete (with confirmation), search, filter by category/date, receipt image
   upload and OCR prefill.
3. WHEN an inventory purchase is confirmed THE SYSTEM SHALL increase stock, update weighted-average cost, and record
   one expense of kind `inventory_purchase` that is excluded from operating expenses.
4. IF deleting an inventory purchase would make stock negative THE SYSTEM SHALL block the deletion.

## R8 Invoices
1. WHEN generating from an order THE SYSTEM SHALL create at most one invoice per order with a unique sequential number.
2. THE SYSTEM SHALL include business name/logo/contact, customer, invoice/due dates, lines, subtotal, discount,
   delivery, optional tax (only if enabled), grand total and payment status (Unpaid / Partially Paid / Paid).
3. THE SYSTEM SHALL support preview, edit, PDF download, print, mark as paid and partial payments; payments SHALL NOT
   exceed the balance; edits SHALL NOT reduce the total below the amount paid.
4. Generating an invoice SHALL NOT recognise revenue.

## R9 Reports
1. Reports: Revenue, Profit, Expense, Inventory, Sales, Best-selling products, Customer orders.
2. THE SYSTEM SHALL apply the documented accounting policy and display it.
3. THE SYSTEM SHALL show missing-cost warnings and the revenue affected.
4. THE SYSTEM SHALL export each report as CSV.

## R10 Settings
1. Edit business profile (name, owner, phone, email, address, registration no., logo).
2. Invoice prefix, due days, payment instructions; optional tax (label, rate, registration number), off by default.
3. Show storage mode and AI provider status (without revealing secrets).
4. Language selector (English; Bahasa Melayu preview).
5. Reset demo data and export a JSON backup.

## R11 Security and reliability
1. Validate all inputs with Zod; reject files that are not PNG/JPEG or exceed size limits.
2. API keys only in server env; AI routes limit body size (≤ 20 KB text).
3. Never trust LLM JSON without schema validation.
4. All mutations are atomic.

## R12 UX
1. Sidebar with 8 sections, collapsible, mobile drawer, business name, user profile, notifications.
2. Empty, loading and error states; toast notifications; confirmation dialogs; keyboard accessible controls.
3. A first-run guided tour shows the full Brain → Order → Stock → Invoice → Report flow.

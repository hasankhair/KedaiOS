# KedaiOS — Design

## 1. Architecture

```
 Browser (Client Components)                                  Server (Route Handlers)
 ┌──────────────────────────────────────────────┐            ┌──────────────────────────────┐
 │ Pages (app/(app)/*)                           │            │ /api/ai/extract   POST        │
 │   └─ Feature components                       │  fetch     │ /api/ai/assistant POST        │
 │        └─ useStore() → actions / selectors    │──────────▶ │ /api/ai/status    GET         │
 │ StoreProvider (use(browser()) + Suspense)     │            │   └─ lib/ai/provider.ts       │
 │   └─ Repository (LocalRepository | Supabase*) │            │       OpenAI-compatible, Zod  │
 │ Services (pure TS, unit tested)               │            └──────────────────────────────┘
 │ Tesseract.js OCR · Web Speech API             │
 └──────────────────────────────────────────────┘
```

* The Supabase repository is designed (schema + RLS in `supabase/migrations`) but the MVP ships the LocalRepository.

### Data flow for a mutation
1. UI calls `actions.confirmOrder(id)`.
2. Store runs `transact(db, draft => orderService.transition(draft, id, 'confirmed', ctx))`.
3. `transact` deep-clones the snapshot, runs the service, validates invariants (no negative stock), and returns the
   new snapshot. Any thrown `BusinessError` aborts and the old snapshot stays.
4. Repository persists the snapshot; subscribers re-render via `useSyncExternalStore`.

### AI pipeline
```
 input (text | OCR text | transcript)
   → POST /api/ai/extract {mode, text, source, catalog}
       ├─ provider configured → LLM JSON → Zod validate → engine "llm"
       └─ not configured / error → 501 / error → client runs rules → engine "rules"
   → productMatching.matchItems(result, products)    (always local, deterministic)
   → duplicate detection against recent orders
   → Review UI (editable) → explicit approval → order/expense service
```

## 2. Domain model (local snapshot mirrors SQL tables)

| Entity | Key fields |
|---|---|
| Business | id, name, ownerName, phone, email, address, registrationNo, logoDataUrl |
| BusinessSettings | invoicePrefix, nextInvoiceSeq, orderPrefix, nextOrderSeq, dueDays, tax{enabled,label,rateBps,regNo}, language, paymentInstructions |
| User | id, name, email, role |
| Customer | id, businessId, name, phone, address, email, notes |
| Category | id, businessId, name |
| Supplier | id, businessId, name, phone, address |
| Product | id, businessId, name, sku, categoryId, description, costSen \| null, priceSen, stock, minStock, unit, imageDataUrl, aliases[], archived |
| Order | id, number, customerId, customer snapshot, status, items[], discountSen, deliveryChargeSen, deliveryDate, deliveryAddress, notes, source, fingerprint, confirmedAt, completedAt, cancelledAt |
| OrderItem | id, productId \| null, name, quantity, unitPriceSen, unitCostSen \| null (snapshot at confirmation) |
| InventoryMovement | id, productId, type, quantity (signed), unitCostSen, balanceAfter, referenceType, referenceId, idempotencyKey (unique) |
| Expense | id, kind (operating \| inventory_purchase), category, description, amountSen, date, supplierId, receiptImage, notes, purchaseItems[] |
| Invoice | id, number, orderId (unique), customer snapshot, issueDate, dueDate, items[], discountSen, deliveryChargeSen, taxLabel, taxRateBps, taxSen, totalSen, paidSen, notes |
| Payment | id, invoiceId, amountSen, date, method, reference |
| Notification | id, type, message, productId, read |
| ActivityLog | id, type, message, entityType, entityId |
| AiProcessingLog | id, source, mode, engine, model, overallConfidence, status, durationMs, inputPreview |

SQL schema with FKs, indexes, check constraints and RLS: `supabase/migrations/0001_init.sql`.

## 3. Key algorithms

### Order state machine
```
draft ──▶ pending ──▶ confirmed ──▶ processing ──▶ completed
  │          │  ▲         │              │
  │          ▼  │         ▼              ▼
  └────────▶ cancelled ◀──┴──────────────┘
draft ──▶ confirmed (direct)      confirmed ──▶ completed (direct)
```
* Entering `confirmed` (from draft/pending): require all lines matched and stock available; write `sale` movement per
  line with key `sale:<orderId>:<itemId>`; snapshot `unitCostSen`.
* Entering `cancelled` from confirmed/processing: for each `sale` movement of the order write
  `cancellation_reversal` with key `reversal:<orderId>:<itemId>`. Keys make repeat calls no-ops.

### Weighted-average cost on purchase
`newCost = round((oldStock × oldCost + qty × unitCost) / (oldStock + qty))`; if oldCost is null or oldStock ≤ 0 then
`newCost = unitCost`.

### Product matching
Normalise (lowercase, strip punctuation, singularise simple plurals, Malay/English synonyms), then score each product
by max of: exact name/alias/SKU (1.0), token containment (0.85–0.95), bigram Dice coefficient. ≥ 0.75 auto-match,
0.5–0.75 suggested (needs review), < 0.5 unmatched.

### Duplicate detection
Fingerprint = normalised customer (phone or name) + sorted `productId|name:qty`. Warn if a non-cancelled order
with the same fingerprint, or same customer and ≥ 80% item overlap, exists within 48 h.

### Analytics
* Period presets resolve to inclusive KL business-date ranges plus an equal-length previous range.
* Revenue = Σ grandTotal of completed orders by completion date.
* COGS = Σ qty × unitCostSen of those orders; lines with null cost are reported as `missingCostLines` and their
  revenue as `revenueWithoutCost`.
* Operating expenses = Σ expenses where kind = operating.
* Inventory value as of period end = Σ stockAsOf(end) × current cost (stockAsOf replays movements).
* Buckets: daily ≤ 31 days, weekly ≤ 120 days, else monthly.

### Assistant
Intent classifier (keywords, or LLM returning `{intent, period}` only) → deterministic answer functions in
`assistant.service.ts` that return `{text, figures[], chart?}`.

## 4. Components
* `components/ui`: Button, Card, Input, Textarea, Label, Select (native), Badge, Dialog, Sheet, DropdownMenu, Tabs,
  Table, Skeleton, EmptyState, ConfirmDialog, Field, Money, StatCard.
* `components/layout`: AppShell, Sidebar (collapsible, mobile drawer), Topbar (period-agnostic), NotificationsMenu,
  UserMenu, DemoBadge.
* `components/brain`: PipelineVisual, InputPicker, PasteInput, ScreenshotInput, VoiceInput, ReceiptInput,
  OrderReview, ReceiptReview, AssistantChat.
* Module components under `components/{orders,inventory,expenses,invoices,reports,settings,dashboard}`.

## 5. Error handling
* `BusinessError(code, message)` thrown by services, shown as toast.
* Route handlers return `{ok:false, error}` with proper status; client falls back to rules and records the reason.
* Store load validates with Zod; invalid data → recovery screen with reset.

## 6. Testing strategy
Vitest unit tests on services: extraction, matching, inventory deduction, reversal, idempotency, invoice totals,
profit, expenses, missing costs, validation, seed consistency.

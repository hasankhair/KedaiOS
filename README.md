# KedaiOS — The Frankenstein Business Brain

**One Brain. Every Business Operation.** · Kiroween Hackathon 2026 · Category: Frankenstein

Small businesses run on WhatsApp chats, voice notes, photos of receipts, spreadsheets and calculators. KedaiOS
stitches **OCR, speech recognition, AI reasoning, inventory, finance and invoicing** into one business brain for
Malaysian micro-businesses. Messy inputs become structured orders, stock movements, expenses and invoices, and the
owner approves each one before it is saved.

```
 INPUTS                      AI PROCESSING                              BUSINESS ACTIONS
 Customer screenshot ─┐      Read (Tesseract OCR)                       Create order
 Voice message ───────┤      Listen (Web Speech API)                    Update stock after approval
 Pasted WhatsApp text ┼────▶ Understand (LLM or rules) → Extract (Zod) ▶ Generate invoice
 Supplier receipt ────┘      Match (inventory) → Validate (dupes/stock)  Track expenses · Profit · Insights
```

## Features

| Module | What works |
|---|---|
| **Overview** | Six KPIs (revenue, orders, net profit, inventory value, pending, low stock) and five charts. Period filter: Today, 7/30/90 days or a custom range. Activity feed, insights computed from your data, first-run demo tour |
| **AI Business Brain** | Paste a message, upload a screenshot (OCR with progress and editable text), record voice (live transcription in EN/BM), upload a receipt (OCR). Shared review screen with confidence and match chips, unknown-product flagging, duplicate-order warning, and explicit approval |
| **Ask KedaiOS** | Questions in English or BM ("How much did I earn this month?", "Berapa untung bulan ini?"). An LLM or rules classify the intent. Every figure is calculated by app code |
| **Orders** | Draft → Pending → Confirmed → Processing → Completed / Cancelled. Manual and AI creation, edit, delete drafts, search and filters, customers, duplicate protection. Stock is deducted on confirmation and reversed once on cancel |
| **Inventory** | Products with SKU, category, cost, price, minimum stock and image. In/Low/Out status, low-stock notifications, movement history, weighted-average cost, valuation that flags products with no cost, CSV import (with preview) and export, archive instead of delete when a product has history |
| **Expenses & Receipts** | Eight categories. Add and edit with receipt image and OCR prefill. A stock purchase updates stock and cost and is never counted twice |
| **Invoices** | Generated from an order (one per order, sequential numbers). Professional preview, edit, real-text PDF (jsPDF), print, partial payments, mark as paid. Tax only if you enable SST |
| **Reports** | Revenue, Profit (P&L), Expenses, Inventory, Sales, Best sellers, Customers. Charts, CSV export, accounting policy shown, incomplete-cost warnings |
| **Settings** | Business profile and logo, prefixes and due days, optional SST, language (EN / BM preview), AI and storage status, AI run log, JSON backup export/import, reset demo, start an empty business |

## Quick start

Requires **Node.js ≥ 20.9** (tested on Node 26).

```bash
npm install
npm run dev          # http://localhost:3000
```

No accounts or API keys are needed. On first load KedaiOS seeds a demo business, *Kedai Makan Aina* in Kajang,
with 13 products, 14 customers, about 90 days of orders, expenses, invoices and payments. Everything is stored in
your browser's `localStorage`. The **Demo Mode** badge in the top bar shows this.

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Vitest unit tests (41 tests on business logic) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint (Next.js + TypeScript rules) |
| `npm run build` / `npm start` | Production build and server |

## 3-minute demo script

1. **Overview**: start the demo tour, switch periods, and note the *Nasi Lemak Ayam is running low* insight and the *Profit is incomplete* badge (Kuih Lapis has no recorded cost).
2. **AI Brain → Paste message**: the sample is prefilled. Click **Extract order** to see items matched to inventory, the delivery date resolved to tomorrow, and the address. Click **Approve & confirm**, which deducts stock. Then **Generate invoice**.
3. **Invoice**: download the PDF, record a partial payment, and see the status change to *Partially Paid*.
4. **AI Brain → Upload screenshot → Use sample screenshot**: real Tesseract OCR runs on a generated WhatsApp image. Edit the text if you need to, then extract.
5. **Record voice**: speak "Customer Ahmad ordered five burgers and three Coca-Cola" (Chrome, Edge or Safari), or click *Use sample transcript*.
6. **Upload receipt → Use sample receipt**: OCR, lines matched to products, a weighted-average cost preview, then **Confirm purchase & update stock**.
7. **Ask KedaiOS**: "Which products are running low?" or "Berapa untung bulan ini?"
8. **Orders**: cancel a confirmed order and watch the *Cancellation reversal* stock movement. **Reports → Profit** shows the P&L and the accounting policy.

Use **Settings → Data & storage → Reset demo data** to start over.

## Configuration (all optional)

Copy `.env.example` to `.env.local`.

### LLM provider

```env
AI_API_KEY=sk-...
AI_BASE_URL=https://api.openai.com/v1   # any OpenAI-compatible endpoint (Groq, OpenRouter, Ollama, ...)
AI_MODEL=gpt-4o-mini
```

- The key is read only in server route handlers (`src/app/api/ai/*`) and is never sent to the browser. `/api/ai/status` reports the provider and model, never the key.
- The model returns JSON that is validated with Zod on the server and again on the client. Product matching, confidence scoring, totals and every figure stay in application code.
- Without a key, or if the provider fails or returns invalid JSON, KedaiOS uses the deterministic extractor. The result is labelled **Rule-based (Demo)** along with the reason.

### Supabase

`supabase/migrations/0001_init.sql` contains the production schema: 19 tables with foreign keys, check constraints,
indexes, unique idempotency keys for stock movements, one invoice per order, and Row Level Security scoped to
business membership. See the table under **Current limitations** for what this MVP connects to it.

## Architecture

```
src/
  app/(app)/…            pages: thin server components rendering client modules
  app/api/ai/*           server-only AI routes (extract, assistant, status)
  components/ui          design-system primitives (radix-ui + Tailwind v4)
  components/<module>    feature UI (brain, orders, inventory, expenses, invoices, reports, settings)
  lib/domain             Zod schemas, money (integer sen), KL dates, errors
  lib/services           pure business logic: *.service.ts (unit tested)
  lib/data               Repository interface, LocalRepository, Store, seed
  lib/ai                 provider abstraction (server) + client wrapper with rule fallback
supabase/migrations      Postgres schema + RLS
.kiro/                   steering, spec (requirements/design/tasks), hooks, custom agents
```

- **Transactions.** Every mutation runs in `transact()`: clone the snapshot, run the service, check invariants (no negative stock, unique movement keys, unique SKUs, one invoice per order, payments ≤ total), then persist. If anything fails, nothing is saved.
- **Browser-only data.** The app shell uses React 19.3 `use(browser())` inside `<Suspense>`, so localStorage is read only in the browser. The prerendered HTML is a skeleton.
- **Seed by replay.** The demo history is generated by running the real services in chronological order, so every movement, cost, invoice and payment is consistent. A unit test verifies that the movements sum to each product's stock.

### Accounting policy

- **Revenue** is recognised when an order is **Completed**, on its completion date. It is the grand total after discount, including delivery, excluding tax. Invoices do not create revenue.
- **COGS** uses the unit cost snapshotted when the order was confirmed.
- **Gross profit** = Revenue − COGS. **Net profit** = Gross profit − Operating expenses.
- **Stock purchases** are capitalised at weighted-average cost. They are shown as cash spent on stock but are not counted as operating expenses, so they reach profit once, through COGS.
- **Missing costs** are flagged and profit is marked *incomplete*. They are never treated as zero.

## Security and reliability

- Zod validation on every boundary: forms, CSV import, stored data on load, API bodies, and LLM output (validated twice).
- Uploads must be PNG or JPEG up to 8 MB. Images are re-encoded through a canvas, which strips EXIF and limits size. OCR runs in the browser, so images are not uploaded.
- AI routes enforce a body-size limit (40 KB), a text limit (6,000 characters), a request timeout and per-instance rate limiting.
- CSV export guards against formula injection.
- OCR, voice and AI only produce drafts. Stock, orders and expenses change only after explicit approval. Destructive actions ask for confirmation.

## Kiro workflow

- **Steering:** `.kiro/steering/product.md`, `tech.md` and `structure.md` (always included). `build-check.md` is a manual `/build-check` command.
- **Spec:** `.kiro/specs/kedaios/requirements.md` (EARS acceptance criteria), `design.md` and `tasks.md`.
- **Hooks** (`.kiro/hooks/*.json`, IDE 1.0 format):
  - lint the saved file (`scripts/lint-changed.mjs`);
  - run Vitest when `src/lib/{services,domain,data}` changes;
  - `tsc --noEmit` on agent stop, which sends errors back to the agent.
- **Custom agents** (`.kiro/agents/`): `kedaios-frontend`, `kedaios-backend`, `kedaios-ai` and `kedaios-reviewer`, each with scoped tools and shell permissions.

## Deploy to Vercel

1. Push the repository and import it in Vercel. The framework is detected automatically.
2. Optionally add `AI_API_KEY`, `AI_BASE_URL` and `AI_MODEL` as environment variables. Do not prefix them with `NEXT_PUBLIC_`.
3. Deploy. Without variables, the deployed app runs fully in Demo Mode.

## Current limitations

| Area | Status |
|---|---|
| Cloud storage | Data stays in the browser's localStorage. `supabase/migrations/0001_init.sql` and the `Repository` interface are ready, but the `SupabaseRepository` adapter and Supabase Auth sign-in are not implemented (P2) |
| Bahasa Melayu | Covers navigation and common labels only. Module text is English |
| Voice | Uses the browser's live speech recognition (Chrome, Edge, Safari). Uploaded audio files are **not** transcribed. A server Whisper-style endpoint is planned |
| OCR | Tesseract downloads its engine and English language data from its CDN on first use, so this needs internet once |
| Invoice PDF | Uses built-in Helvetica, so non-Latin characters (for example Chinese or Tamil names) do not render |
| Rule-based extractor | Handles common EN/BM/Manglish order phrasing. Unusual phrasing may need manual correction in the review screen, or an LLM key |

# KedaiOS — Implementation Tasks

Status legend: `[x]` done, `[ ]` open. Requirement references in brackets.

## Phase 0 — Foundation
- [x] 1. Scaffold Next.js 16 + TS strict + Tailwind v4; install zod, recharts, lucide, tesseract.js, sonner, radix-ui, jspdf, vitest.
- [x] 2. Steering files (`product.md`, `tech.md`, `structure.md`) and this spec.
- [x] 3. Domain layer: Zod schemas/types, money (sen), KL dates, ids, BusinessError. [R11]
- [x] 4. `transact()` + LocalRepository + store provider with `use(browser())`. [R1]
- [x] 5. SQL schema with RLS in `supabase/migrations/0001_init.sql`. [R1.4]

## Phase 1 — P0 business logic
- [x] 6. `product-matching.service.ts` with confidence scoring. [R3.3]
- [x] 7. `order-extraction.service.ts` rule-based extractor (EN + BM). [R3.2]
- [x] 8. `inventory.service.ts`: idempotent movements, status, valuation, stockAsOf, low-stock notifications. [R6]
- [x] 9. `order.service.ts`: create/update/delete/transition, duplicate detection. [R5]
- [x] 10. `invoice.service.ts`: generate, edit, payments, totals. [R8]
- [x] 11. `finance.service.ts` + `analytics.service.ts`: revenue, COGS, profit, series, insights. [R2, R9]
- [x] 12. `expense.service.ts` + `receipt-extraction.service.ts`. [R7, R3.9]
- [x] 13. Deterministic seed built by replaying services. [R1.1]
- [x] 14. Unit tests for 1–13.

## Phase 2 — P0 UI
- [x] 15. Design system primitives + app shell (sidebar collapse, mobile drawer, notifications, user menu, demo badge). [R12]
- [x] 16. Overview dashboard with period filter, KPIs, charts, activity, insights. [R2]
- [x] 17. AI Brain: paste + screenshot OCR + review/approve. [R3]
- [x] 18. Orders list/detail/form/customers. [R5]
- [x] 19. Inventory list/form/stock update/movements/CSV. [R6]
- [x] 20. Invoices list/preview/edit/payments/PDF/print. [R8]

## Phase 3 — P1
- [x] 21. Voice capture with Web Speech API + manual transcript. [R3.6]
- [x] 22. Receipt OCR + expense / inventory purchase flow. [R3.9, R7]
- [x] 23. Expenses module. [R7]
- [x] 24. Reports (7) + CSV export. [R9]
- [x] 25. Ask KedaiOS assistant. [R4]
- [x] 26. Server AI provider + routes + status. [R3.4]
- [x] 27. Settings + reset + backup. [R10]

## Phase 4 — Quality
- [x] 28. Kiro hooks (lint, tests, typecheck) and custom agents.
- [x] 29. Lint, typecheck, tests, production build pass.
- [x] 30. README with setup, demo script, deployment.

## Phase 5 — P2 (not in this MVP)
- [ ] 31. SupabaseRepository implementing the Repository interface against `0001_init.sql`.
- [ ] 32. Supabase Auth sign-in and multi-business switcher.
- [ ] 33. Complete Bahasa Melayu dictionary.
- [ ] 34. Server-side audio transcription (e.g. Whisper-compatible endpoint) for uploaded voice notes.

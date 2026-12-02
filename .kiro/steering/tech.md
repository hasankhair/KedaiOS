---
inclusion: always
---

# KedaiOS — Tech Steering

## Stack
- Next.js 16 App Router (`cacheComponents` enabled), React 19.3, TypeScript strict.
- Tailwind CSS v4 (CSS-first config in `src/app/globals.css`), shadcn-style components built on `radix-ui`.
- Lucide icons, Recharts 3, Sonner toasts, Zod 4 validation, Tesseract.js 7 (client OCR), jsPDF for invoices.
- Vitest for unit tests of business logic.
- Optional: Supabase (Postgres + Auth + RLS) — schema in `supabase/migrations`.
- Optional: any OpenAI-compatible LLM endpoint via server-side env vars (`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`).

## Next.js 16 notes (read `node_modules/next/dist/docs/` before using new APIs)
- This Next.js version differs from older training data. Check bundled docs first.
- The app shell renders business data only in the browser: `use(browser(...))` from `react-dom` inside a
  `<Suspense>` boundary (see `src/components/providers/store-provider.tsx`). Do not read localStorage during render
  outside that boundary.
- Route handlers in `src/app/api/**` are the only place that reads AI secrets. Call `await connection()` before
  reading `process.env` in GET handlers so values are not frozen at build time.

## Engineering rules
- Business logic lives in `src/lib/services/*.service.ts` as pure functions over a `Database` draft. UI components
  call store actions; they never compute stock, totals or profit themselves.
- Every mutation runs through `transact()` (clone → mutate → validate → persist). If anything throws, nothing is
  persisted. This is the local equivalent of a DB transaction.
- Stock movements carry an `idempotencyKey`; services must refuse to apply the same key twice.
- Money is integer sen (`number`). Use helpers in `src/lib/domain/money.ts`. Never use floats for totals.
- Dates: timestamps are ISO UTC strings; business dates are `YYYY-MM-DD` in Asia/Kuala_Lumpur
  (`src/lib/domain/dates.ts`).
- Validate every trust boundary with Zod: form input, CSV import, OCR/LLM JSON, API request bodies.
- Secrets only in server env. Nothing prefixed `NEXT_PUBLIC_` may contain a secret.

## Commands
- `npm run dev` — dev server
- `npm test` — Vitest unit tests
- `npm run lint` — ESLint
- `npm run typecheck` — `tsc --noEmit`
- `npm run build` — production build

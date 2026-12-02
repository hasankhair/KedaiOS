---
inclusion: always
---

# KedaiOS — Structure Steering

```
src/
  app/
    (app)/                 # Authenticated app shell (sidebar + top bar)
      page.tsx             # Overview dashboard
      brain/               # AI Business Brain (capture + ask)
      orders/              # Orders list, [id] detail, customers tab
      inventory/           # Products, stock movements, CSV
      expenses/            # Expenses & receipts
      invoices/            # Invoice list and [id] preview/PDF
      reports/             # Seven reports + CSV export
      settings/            # Business profile, tax, AI/storage status, reset demo
    api/ai/                # Server-only AI routes (extract, assistant, status)
  components/
    ui/                    # Design-system primitives (button, card, dialog, ...)
    layout/                # Sidebar, top bar, demo banner
    <module>/              # Feature components per module
    providers/             # Store provider (browser-only boundary)
  lib/
    domain/                # Zod schemas, types, money, dates, ids
    services/              # Pure business logic (*.service.ts) — unit tested
    data/                  # Repository interface, localStorage repo, seed, store
    ai/                    # Provider abstraction (server) + client wrapper
    i18n/                  # en / ms dictionaries
  tests/ (in src/lib/**/__tests__)
supabase/migrations/       # Postgres schema + RLS
.kiro/                     # steering, specs, hooks, agents
```

## Conventions
- File names kebab-case; React components PascalCase exports.
- Services are named `<area>.service.ts` and export plain functions; no React imports.
- Feature components may import from `@/lib/services` only for read-only derivations (e.g. `getStockStatus`).
  Mutations go through `useStore().actions`.
- Every destructive action uses `ConfirmDialog`. Every async action shows a toast on success and failure.
- Empty states use `EmptyState`; loading uses `Skeleton`.

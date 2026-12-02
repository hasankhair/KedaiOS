---
inclusion: always
---

# KedaiOS — Product Steering

**Tagline:** One Brain. Every Business Operation.
**Category:** Kiroween 2026 — Frankenstein (OCR + speech + LLM + inventory + finance stitched into one brain).

## Who it is for
Malaysian micro and small businesses: home food sellers, kedai runcit, online sellers, freelancers. Users are
not technical. Every screen must be understandable without training.

## Core promise
Messy inputs (WhatsApp text, screenshots, voice notes, supplier receipts) become structured business records
(orders, stock movements, expenses, invoices) after a human approves them.

## Non-negotiable product rules
1. **Human approval before business-changing actions.** OCR, speech and AI only produce *drafts*. Stock, expenses
   and orders change only after the owner clicks an explicit confirm button.
2. **Never invent numbers.** All money, counts and insights are computed by application code from stored records.
   The LLM may classify, extract and phrase; it never supplies authoritative figures.
3. **Be honest about the engine.** Results from the rule-based extractor are labelled "Rule-based (Demo)". Results
   from an LLM show the model name. Nothing pretends a transcription or LLM call happened when it did not.
4. **Incomplete data is shown as incomplete.** Unknown product costs are never treated as zero; reports flag them.
5. **Stock integrity.** Only confirmed orders deduct stock. Cancelling a confirmed order reverses stock exactly once.
6. **No paid services required.** The full demo runs offline with localStorage and rule-based extraction.

## Malaysian conventions
- Currency MYR, displayed as `RM 1,234.50`. Money is stored as integer sen.
- Dates displayed `DD/MM/YYYY`; business dates computed in `Asia/Kuala_Lumpur`.
- English UI first; strings routed through `src/lib/i18n` so Bahasa Melayu can be completed later.
- No SST/tax is applied unless the owner enables it in Settings.

## Accounting policy (documented in-app on the Reports page)
- **Revenue** is recognised when an order is **Completed**, dated by its completion date. Generating an invoice
  does not create revenue.
- **COGS** uses the unit cost snapshotted when the order was confirmed (stock left the shelf).
- **Gross profit** = Revenue − COGS. **Net profit** = Gross profit − Operating expenses.
- **Inventory purchases** are capitalised into stock (weighted-average cost) and shown as cash spent on stock; they
  are excluded from operating expenses so that the same purchase is not counted twice (once as expense, once as COGS).

---
inclusion: manual
---

# Build check (run with /build-check)

Run, in order, from the project root and report a short pass/fail summary with the first error of each failing step:

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `npm run build`

Fix failures in the code; never disable a rule, skip a test, or weaken a type to make a check pass.

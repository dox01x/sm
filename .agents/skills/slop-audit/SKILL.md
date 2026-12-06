---
name: slop-audit
description: Audits Basurhat Model Madrasah ERP for AI slop, dummy placeholders, dark-mode contrast regressions, blocked print popups, duplicate controls, naming mismatches, and WCAG 2.2 issues before Cloudflare Workers deployment.
---

## Pre-Deploy Anti-Slop Audit Checklist
1. Scan `src/` for forbidden strings and regressions:
   - Dummy placeholders: `0123456789`, `example.com`, `institution.edu`
   - Typos & chrome: `Database Connected`, `Sports Fee Fee`, `Invigillation`, `1 Grades`
   - Unsanctioned patterns: `backdrop-blur`, `<div onClick`, `<span onClick`, silent `window.open(` for printable documents
   - Bengali characters or `৳` currency symbol (Strictly English policy)
2. Verify navigation, modal titles, breadcrumbs, role labels, and `⌘K` entries import from `src/config/terminology.ts`.
3. Verify `/finance/tuition/overdue` and `/finance/daily-closing` always resolve loading states in `finally` blocks and never get stuck on `AbortError` or empty data.
4. Verify per-exam `full_marks` and `pass_marks` are respected across `/exams`, `/marks`, `/results`, `/reports/results`, `/promotion`, and `/portal` (never hardcoded `100` for MCTs).
5. Run verification gates (confirm 0 errors and 0 warnings):
   - `npm run type-check`
   - `npm run lint`
   - `npm test`
   - `npm run test:e2e`
   - `npm run build`
6. Report every remaining issue with exact `file:line` references and fix all P0/P1 findings before deploying via `npm run deploy:cf`.

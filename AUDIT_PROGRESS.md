# Full Production Audit Progress (`school-management`)

**Branch:** `audit/full-review` (baseline snapshot commit `5142282`, `main` untouched at `7fdd0c8`)  
**Stack:** Next.js `16.4.6` (App Router + `src/proxy.ts`), React `19.2.3`, TypeScript `5`, Tailwind CSS `4`, Radix UI, TanStack React Query `5`, Framer Motion `14`, Recharts `3`, Zod `4`, Supabase (`@supabase/ssr` + `@supabase/supabase-js`), OpenNext Cloudflare (`@opennextjs/cloudflare`)  
**Database:** Live/remote Supabase (`https://mucxebajvuqgjenzzesc.supabase.co`) — **STRICT SAFETY RULE:** Zero real records deleted or mutated. Temporary test notice (`TEST-Audit Verification Notice`) created during browser QA was verified and deleted cleanly (0 test data remaining). Zero DB schema changes made without user approval.  
**Language Policy (`AGENTS.md`):** Strictly English across all UI, code, print docs, currency (`BDT`/`Tk`, never `৳`), addresses, comments, and commits (verified 0 Bengali chars and 0 `৳` symbols across all 350 files in `src/`).

---

## Step 0: Pre-Audit Setup
- [x] Create git branch `audit/full-review` and snapshot pre-existing working tree (`5142282`)
- [x] Inspect stack, `package.json`, `.env.local` keys (redacted), `next.config.ts`, `supabase/migrations/`
- [x] Verify DB target (remote Supabase — live safety rules active)
- [x] Add `AUDIT_PROGRESS.md` to `.gitignore` and initialize tracker
- [x] Baseline checks: `type-check` (0 errors), `lint` (0 errors), `test` (24/24 suites pass)

---

## Step 1: Project-Specific Production Readiness Checklist

### A. Security & OWASP + Next.js 16 / Supabase SSR
- [x] Server-side auth (`getUser()`) and RBAC/ownership checks audited across all 59 API routes (fixed `/api/finance/tuition/receipt`, `/api/attendance/low-attendance/notify`, `/api/attendance/import`, `/api/reports`, `/api/portal/data`, `/api/cron/daily-automations`, `src/proxy.ts` redirect loop, `/auth/callback` OTP support)
- [x] Zod validation & canonical enum normalization enforced (`normalizedPaymentMethodSchema` preventing Postgres CHECK failures)
- [x] XSS / formula injection / print sandbox hardened (`printHtml()` sandboxed iframe, `marks/_components/import-dialog.tsx` switched to formula-safe `csvEscape`)
- [x] Migration-safe portal session revocation (`portal_token_version`) implemented across login, data fetch, sibling switch, online payment, and guardian phone updates
- [x] `finance_audit_logs` inserts routed via `createAdminClient()` so RLS hardening never drops audit trails
- [ ] **Pending User Decision (DB Schema):** Unapplied migrations `20261127000001` & `20261127000002` contain SQL bugs (`results.class_id` non-existent index column, missing `profile_role()` check in `get_finance_overview_summary()`, overly broad `sms_logs` RLS for `class_teacher`) plus residual `SELECT USING (true)` policies and missing composite indexes — reported to user before any SQL push

### B. UI/UX, Design System & Anti-AI-Slop
- [x] Semantic color tokens unified on finance ledger, longitudinal growth dark mode, and teacher-shift leave controls; unified `SlideDrawer` shadow token
- [x] Strict English policy verified 100% clean across all 350 files in `src/`
- [x] Per-page `metadata` titles added to `/`, `/login`, `/forgot-password`, `/reset-password`, `/portal/login`
- [x] Replaced vague `"Something went wrong"` in `finance/error.tsx`, formatted raw enum fee headings (`SESSION`/`MCT_EXAM`/`SEMESTER_EXAM`) in Portal Dues tab, added inline validation + `noValidate` + `aria-describedby` + `DialogDescription` on Notice Board
- [x] Accessibility fixes: `role="radio"` and labeled radios in Settings, removed nested interactive `<div onClick>` in Longitudinal Growth, added `aria-label` on icon-only edit/delete/approve/reject/range controls, added `name="classId"` on Portal Login `<Select>` (0 DevTools form-field issues), keyboard access on Routine cells
- [x] Preserved existing Google Sans 5-tier variable-font hierarchy (`typography-and-print-font.test.ts` PASS)

### C. Mobile Web (`360px`, `390px`, `430px`, `768px`)
- [x] Zero horizontal overflow verified across tested pages at `360px`, `390px`, `430px`, `768px`
- [x] `viewportFit: "cover"`, `min-h-dvh`, `env(safe-area-inset-bottom)` added on layouts, modals, bottom sheets, and `SaveChangesBar` (no overlap with `MobileBottomNav`)
- [x] Mobile close buttons bumped to 44x44px (`size-11 sm:size-9`)
- [x] Fixed `/finance/ledger` 360px `Filter Period` 2-column grid (no dangling `"to"`)
- [x] Fixed `MobileBottomNav` nested route active highlighting (`Finance` on `/finance/*`, `Exams` on `/marks`/`/results`/`/administration/exam-schedule`)

### D. Print Materials & Special Certificate Rule
- [x] Fixed `.pd-ornate--ink-saver` clearing `.pd-ornate-chrome`, suppressed page numbers on single-page ornate certificates, added POS receipt `thead` repeat + `tr { break-inside: avoid }`, unified `en-GB` + `Asia/Dhaka` print timestamps, removed double-escaping in `dateInWords` and duplicate `BDT` inside `Amount (BDT)` column
- [x] **Special Certificate Rule Verdict:** Kept certificate design, layout, borders, colors, and luxury Latin serif fonts (`Cinzel`, `Playfair Display`, `Cormorant Garamond`) **UNTOUCHED** — no free single font satisfies full Bengali OpenType conjunct shaping + classical luxury aesthetics + zero layout shift on tight 14-row A4 `Transfer Certificate` without breaking `AGENTS.md` English-only rules and `letter-spacing` conjunct integrity

### E. Code Quality, Deduplication & Testing
- [x] Removed verified dead exports (`EASE_INSET`, `queryKeys.marksGrid`/`portalClasses`, `DEFAULT_EXAMS`, `getRoomRowOptions`, `serializeAddress`, 6 unused column constants, dead `formatCurrencyToWords` alias, redundant `eslint-plugin-react-hooks` devDependency)
- [x] Deduplicated time formatting/overlap helpers (`formatTime12` moved to `src/lib/date-utils.ts`, removed local duplicates in `routine/page.tsx`)
- [x] Added regression test suite `tests/unit/full-audit-regressions.test.ts` (25/25 unit suites + 103/103 E2E tests)
- [x] Synced `.env.example`, `package.json` (`test:e2e`), and `README.md`
- [ ] **Pending User Decision (Unreferenced APIs):** 6 API routes with 0 in-repo callers kept intact pending confirmation (`/api/reports`, `/api/administration/routine/by-teacher`, `/api/finance/summary`, `/api/finance/salary`, `/api/finance/tuition`, `/api/finance/payment/verify`)

### F. Performance, Core Logic & Foundations
- [x] Fixed `cron/daily-automations` (`att_date` column, `"P"` canonical status, `fetchAllPages` pagination, batched `sms_logs`, SHA-256 `timingSafeEqual`)
- [x] Eliminated N+1 `sms_logs` inserts across attendance batch, attendance import, low-attendance notify, overdue remind, exam duties notify, results publish, and daily cron
- [x] Eliminated live HTTP 400 `rooms.columns_count` spam on `/exams?tab=rooms` and `/exams?tab=seatPlan`
- [x] Fixed `results/publish` 1,000-row PostgREST truncation via exact head-only counts
- [x] Fixed `/administration/exam-schedule` unsolicited `POST` on page mount + added delete `ConfirmDialog`
- [x] Fixed `StudentProfileSheet` Academic Progress contradictory empty state and misleading cross-category raw-mark delta
- [x] Hardened logout (`queryClient.clear()`, `signingOut` guard, `onAuthStateChange` `SIGNED_OUT` redirect) and form double-submit locks

---

## Commit Log (`audit/full-review`)
1. `5142282` — `chore: snapshot pre-audit working tree baseline`
2. `298eb18` — `fix(security): harden proxy redirects, portal token versions, audit logs, RBAC, and print sandbox`
3. `10a5507` — `fix(core): fix cron attendance query, payment_method checks, room 400s, publish counts, and auth UX`
4. `8e82df0` — `fix(ui): improve mobile safe-area, dvh layouts, bottom nav, accessibility, and per-page metadata`
5. `80ca35d` — `fix(print): unify ink-saver, suppress certificate page numbers, fix date/currency consistency`
6. `c3f3620` — `chore(cleanup): remove dead exports, deduplicate helpers, update docs, add audit regression tests`
7. `b237701` — `chore(lint): remove unused import and extra hook dependency`
8. `8ddba89` — `fix(notice): add noValidate and aria-describedby so inline validation triggers`
9. `fadcd22` — `fix(notice): add accessible DialogDescription to notice modal`

---

## Final Verification Gate (ALL PASSED)
- **Live Browser QA (Initial + Regression Pass):** 7/7 regression checks PASSED across desktop (`1440x900`) and mobile (`360x800`), 0 console errors, 0 failed network requests (4xx/5xx), 0 horizontal overflow, 0 test records left in DB.
- **TypeScript (`npm run type-check`):** PASS (0 errors)
- **ESLint (`npm run lint`):** PASS (0 errors, 0 warnings)
- **Unit & Integration Tests (`npm test`):** PASS (25/25 suites)
- **E2E Suite (`npm run test:e2e`):** PASS (103/103 tests — 56 baseline + 47 remediation)
- **Production Build (`npm run build`):** PASS (`next build --webpack`, 66/66 static/dynamic routes compiled cleanly)

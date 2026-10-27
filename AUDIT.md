# AUDIT.md — Phase 1 Deep Audit (read-only)

Date: 2026-10-20
Branch: `audit/safety-baseline`
Environment: local dev server on port 3000 (owner's), Chrome via Playwright (headless), viewports 1366x900 and 390x844, login role `super_admin`.
Constraint: **no code, migration or database change was made**. Writes triggered by UI (Compute Results, Publish toggles, Pay/Disburse, Promote/Undo, Void/Refund, attendance save, imports, user management, settings save) were deliberately not executed. All findings below are from observation, API probes, DOM inspection or source reading.

## Severity scale

- **High** — breaks a core workflow or can corrupt/misstate financial or academic records.
- **Medium** — wrong information shown, data leakage, or a real functional failure in a secondary flow.
- **Low** — display, wording, consistency, hygiene or hardening issues.

Summary: **2 High, 5 Medium, 13 Low** findings, plus a "verified OK" list.

---

## High

### A1. Promotion archive/undo will fail: `archived_students` dropped but RPCs still use it

- Evidence:
  - `supabase/migrations/20260115000000_schema_cleanup_and_consolidation.sql:9` — `DROP TABLE IF EXISTS archived_students CASCADE;`
  - `supabase/migrations/20260101000000_initial_schema.sql:1050` — `perform_yearly_promotion()` still contains `INSERT INTO archived_students (...)`.
  - `supabase/migrations/20260101000000_initial_schema.sql:1107` — `undo_yearly_promotion()` still contains unconditional `DELETE FROM archived_students WHERE archived_year = ...`.
  - Live DB probe (service role): `/rest/v1/archived_students` → 404; the PostgREST schema (44 tables) does not expose it. No later migration re-creates the table or re-defines the two functions.
- Impact:
  - "Undo" on any future promotion will always fail at runtime with `relation "archived_students" does not exist`.
  - The archive step of the next promotion cycle (when `Examinee` students exist) will fail the same way.
  - Today the archive path is not reached because there are no `Examinee` students and zero `promotion_logs`.
- Proposed fix (decision needed): either
  - (preferred) add a new migration that re-creates `archived_students` with RLS matching the old definition, or
  - update both RPCs to stop referencing the dropped table (the current UI never reads archives).
- Risk/needs: touches DB; requires verified backup + owner approval. Must be tested on a scratch database first.

### A2. Yearly promotion is deadlocked by stale `school_info` data

- Evidence:
  - `school_info` row: `current_academic_year = "2026"`, `last_promotion_year = "2026"` (live DB).
  - `promotion_logs` row count = 0; no `Examinee` class exists; `archived_students` absent → promotion has never actually run.
  - `/api/promotion/preview` (read-only RPC) returns `already_promoted: true`.
  - `perform_yearly_promotion()` raises `Promotion already completed for year 2026. Cannot run twice.` whenever `last_promotion_year = current_academic_year` (initial_schema.sql:1035-1037).
  - UI additionally disables the Preview button while `calendar year == current_academic_year` (`src/app/(dashboard)/promotion/page.tsx:326`), so the mismatch only becomes visible in January 2027 — and then the server will still refuse.
- Impact: the 2026 → 2027 promotion cannot be executed (and cannot be undone, see A1). Silent until the new calendar year.
- Proposed fix: after backup and with owner confirmation, correct the stale flag (single-row `UPDATE school_info SET last_promotion_year = ... WHERE id = ...`). Confirm with the owner why it was set; also verify `settings` cannot set it (it does not).
- Risk/needs: data change; owner approval; backup.

---

## Medium

### A3. Voided payments are displayed as "Failed"; pending payments are displayed as "Completed"

- Evidence: `src/components/finance/PaymentHistoryTable.tsx:153` renders `<PaymentStatusBadge status={isVoid ? "FAILED" : "SUCCESS"} />`. Real data: 3 payments, all void/refunded, each showing a red "Failed" badge; any future `pending/processing` payment would show "Completed".
- Related: `PaymentStatusBadge.tsx` + `getStatusDetails()` support all 12 real statuses, so the table is throwing that information away.
- Fix: pass the real status (`p.status`) to the badge; keep a dedicated "Void" visual if desired.
- Risk: display-only, low runtime risk.

### A4. Raw database errors returned to API clients

- Evidence (authenticated probes):
  - `/api/results?exam_id=x` → 400 `invalid input syntax for type uuid: "x"`.
  - `/api/marks?...exam_id=x` → same class of error.
  - `/api/administration/routine?class_id=x` → 500 with raw Postgres message.
- Cause: routes pass `error.message` straight through and do not validate UUIDs.
- Fix: Zod UUID validation + generic 4xx messages for these routes (audit all `/api` handlers for `error.message` responses).
- Risk: leaks schema details; low exploitability, easy to fix.

### A5. CSV exports are not safely escaped (formula injection / broken CSV)

- Evidence:
  - `src/app/(dashboard)/results/page.tsx:1135` — names wrapped in quotes but inner `"` not doubled.
  - `src/app/(dashboard)/reports/results/page.tsx:868-947` — same pattern for names, sections, subject lists.
  - `src/app/(dashboard)/promotion/page.tsx:193-202` — no quoting at all.
  - `src/app/api/dashboard/export/route.ts:68-99` — only `student_name` doubles quotes; other text fields do not; no formula guard anywhere.
- Impact: malformed CSV for names containing quotes/commas; `=`, `+`, `-`, `@`-prefixed values can be interpreted as formulas by Excel.
- Fix: one shared CSV builder (RFC 4180 escaping + leading-character guard) used by all exports.
- Risk: low; output-only.

### A6. CSP blocks the Source Sans 3 stylesheet on every page (fonts fall back)

- Evidence: console error on every route: `Loading the stylesheet 'https://fonts.googleapis.com/css2?family=Source+Sans+3...' violates ... "style-src 'self' 'unsafe-inline'"`. Print documents also `@import` the same Google Fonts URL (`src/lib/print-document-builder.ts:78-80`, `finance-receipt-template.ts`), and the iframe inherits the CSP, so print typography falls back too.
- Impact: the whole product and all printouts silently use the fallback stack instead of Source Sans 3. No Bangla/font-family change is involved; fixing this preserves the required font.
- Fix options: (a) self-host the font files and reference them locally (recommended), or (b) allow `https://fonts.googleapis.com` in `style-src` and `https://fonts.gstatic.com` in `font-src`. Decision is a small config/font-asset change; needs owner sign-off because it touches fonts.

### A7. Two parallel payroll implementations (config/tables split)

- Evidence: teacher payroll (`/finance/salary/pay`) uses `staff_salary_config` (singular) + `salary_payments`; staff payroll (`/finance/staff-salary/pay`) uses `staffs` + `staff_salary_configs` (plural) + `staff_salary_payments`; the DB contains all of `staff_salary_config`, `staff_salary_configs`, `salary_payments`, `staff_salary_payments` (all currently empty except future use). Teacher UI loads `teachers` (31 rows); staff UI loads `staffs` (0 rows → dropdown empty, which is accurate, not a bug).
- Impact: no failure today; risk of confusing duplication and wrong-table writes later.
- Fix: Phase 6 database cleanup proposal; verify intended table names with owner before any migration.

### A8. `requireRole()` lets `admin` bypass every allowed list and cannot express "super_admin only"

- Evidence: `src/lib/api-auth.ts` treats `super_admin` and `admin` as always allowed; all 48 `requireRole([...])` call sites include both. Only `/api/users` uses a custom super-admin-only check.
- Impact: no escalation today (admin is intended to be allowed everywhere listed). Latent risk if a future route relies on `requireRole(["super_admin"])` to be restrictive.
- Fix: make `requireRole` honour the explicit list (with `admin` listed where intended), or document the bypass clearly.

---

## Low

### A9. Middleware role check fails open when the profile lookup fails

- `src/middleware.ts:73-101` — if `profiles.role` is missing/unreadable, no route guard is applied (data still protected by RLS + API auth; page is only UX). Suggest redirect to a safe page or log a warning.

### A10. Login form can leak credentials into the URL before hydration

- `src/app/(auth)/login/page.tsx:103` — `<form onSubmit=...>` with no `method`/`action`, so a native submit (JS not yet hydrated) issues a GET with `email`/`password` in the query string. Observed once during automation; must never be repeated in reports.
- Fix: add `method="post"` (and/or disable submit until hydrated).

### A11. Attendance report shows 0% as "-" and excludes that student from "Below 75%"

- Real data (Six/Girls, October 2026, 3 working days): 15 students at 100%, 6 below 75%, 1 student (Sidratul Muntaha, Roll 11) with 0/3 → report shows `-` and stats remain 15/6; the printed register correctly shows `0%` and Abs=3.
- Fix: treat 0% as a real value when records exist; show `0%` and include in the below-75% count/list.

### A12. Publish page label shows term as "Academic Year"

- `src/app/(dashboard)/results/publish/page.tsx:98` renders `Academic Year {exam.academic_year}` but the `exams` table has no `academic_year` column (columns: id, name, exam_type, term, created_at, is_published). Cards therefore read "Academic Year 3 / 2 / 1" (the term). Fix: label as "Term" or show the real year (2026).

### A13. Fee collection shows "No fee structures configured." before a student is selected

- `src/app/(dashboard)/finance/tuition/collect/page.tsx:1079`. Misleading empty state; use "Select a student to load fees". (When a student is selected, 7 fee items and totals are correct.)

### A14. Marks entry shows "(Saved)" / "All changes saved" before any edit

- Observed on `/marks` immediately after filters load with an empty grid. Cosmetic but misleading; show only after a real save.

### A15. Overdue list needs a manual Search; dashboard "View Overdue List" does not pre-load it

- Not a functional bug: after the correct Search click the page lists 22 students x 1,500 TK = 33,000 TK (11 days), matching the dashboard. Optional UX: auto-run the query on first load.

### A16. Students page default filter (Play, Section A) shows an empty list

- Default landing state says "No students found in this section" while other classes have data. Consider "All Sections" or first class with data as default.

### A17. `viewer` role advertised but unsupported

- The permissions matrix (Settings → Permissions) shows a Viewer column and README mentions viewer, but `UserRole`/`ALL_ROLES` and the DB exclude it; it can never be assigned. Fix: remove the column or implement the role (owner decision).

### A18. Mojibake in source comments

- `src/lib/rbac.ts` and `src/app/(dashboard)/students/_components/students-view.tsx` (~line 166), several migration banners contain `??` replacement characters. No runtime effect; clean up when touching those files.

### A19. Lint gate fails on a pre-existing scratch file

- `npm run lint` → 1 error `scratch/check-skia-fonts.ts:8` (`prefer-const`), 117 warnings. Pre-existing; not touched by this audit. Decide: fix or delete the scratch file in Phase 2.

### A20. Receipt modal spacing: `Receipt No: RCP-2026-000003•Date:` (missing spaces around the bullet)

- Cosmetic; the printed receipt HTML is correct.

---

## Verified OK (evidence-backed)

1. **RLS**: anonymous REST reads of 22 sensitive tables (students, marks, results, profiles, fee_structure, tuition_payments, payment_orders, attendance_records, salaries, expenses, logs, etc.) all returned `[]`. No anonymous data exposure.
2. **Unauthenticated APIs**: all admin APIs return 401 except `GET /api/school-info`, which returns `200 {success:true,data:null}` (RLS hides the row). Acceptable, but a "not found" style answer would be cleaner.
3. **Full route sweep** (54 routes at 1366 and 390): all expected 200/404, no page-level horizontal overflow, no broken images, no non-English characters, 404 page works. Redirect stubs behave as intended (marks/entry, exam-configuration*, finance legacy paths, settings/school, attendance/report, reports/finance).
4. **Skeletons**: `/finance/staff-salary`, `/attendance/report` and `/finance/fee-structure` appeared stuck in earlier sweeps only due to dev-server compile latency; retest at 3 s and 12 s shows 0 skeletons and correct content. `/finance/fee-structure` shows "1 Grade / Six / 7 components", matching the API (7 rows). Not a bug.
5. **Fee data**: 7 fee rows for Six 2026 (tuition 1500, session 3000, hostel 6000, transport 500, mct 500, semester 700, sports 300); collect page computes 1,500 TK tuition total correctly; overdue 22 x 1,500 = 33,000 TK matches the dashboard.
6. **Rooms/seat plan**: 8 rooms, 216 tables, capacity 432 = tables x 2 seats; `RoomsTab` (pre-existing change) is consistent with `SeatPlanTab` logic. Migration `20260119000000_sync_rooms_capacity.sql` is idempotent, not applied, and matches the same rule — recommendation: **keep** (report before deleting, as agreed).
7. **Print outputs** captured and verified: attendance register (Six/Girls, October 2026) and receipt `RCP-2026-000003` — English only, `TK` currency, English amount words ("Twelve Thousand Five Hundred Taka Only"), correct VOIDED status, no `undefined`/`NaN`/template leftovers. Result card/tabulation CSS variables resolve to Source Sans 3 (no font change). A4 portrait fits the result-sheet's 6-7 summary columns.
8. **Academic data present**: `marks` 2,795 rows, `results` 172 rows, `final_results` 0 (compute not executed). Results page computes from `marks` on click; it does not read `results` for display.
9. **Build/test gates**: type-check PASS, build PASS (85 routes), `npm test` 17/17 PASS. Only lint fails (A19).
10. **Service-role key**: now confirmed **working** (this corrects the Phase 0 note that it returned 401). Admin client paths (`/api/users` → 3 users) succeed. Database backup/restore still not performed (owner deferred).
11. **Roles**: `/settings/users` = 3 users (Super Admin, Admin, Exam Controller); permissions matrix data loads.
12. **Promotion preview** (read-only RPC): works and returns 5 transitions, 101 students to promote (29 Five→Six, 22 Six→Seven, 15 Nine→Ten, 35 Ten→Examinee), 0 to archive — consistent with enrollment counts (101 students).

---

## Proposed Phase 2 order (after the backup gate)

1. A2 stale promotion flag — confirm cause with owner, then single-row data fix (backup first).
2. A1 `archived_students` / RPC drift — migration + function fix (owner decision on archive feature).
3. A3 payment badge correctness.
4. A4 API input validation (UUID/Zod) and generic error messages.
5. A5 shared CSV export utility.
6. A11 attendance 0% display + below-75% inclusion.
7. A12-A16 wording/default/UX fixes (small, isolated).
8. A6 font loading (self-host or CSP allowlist) — with owner sign-off.
9. A10 login form hardening; A8 `requireRole` semantics; A9 middleware fallback.
10. A17/A18/A19 cleanup + documentation updates.

Every item must be one small commit, verified on the scratch copy/backup first where DB-related.

## Items intentionally not executed (safety)

Compute Results (writes `results`), Publish/Unpublish toggles, Yearly Promote/Undo, Pay & Generate Slip (writes `salary_payments`/`expense_entries`/audit logs), Void/Refund, attendance manual save/import, student CSV import, Add/Edit user, school settings saves, SMS reminders. These need a verified backup and (for DB semantics) a scratch restore before testing.

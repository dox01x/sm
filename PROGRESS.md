# Progress

Last updated: 2026-10-22 (Phase 8 complete; production build and final verification passed; optional items documented)
Branch: `audit/safety-baseline`
Current phase: **Phase 8 (final verification) complete — production build passed, critical routes/APIs/RBAC verified, regression checks green; optional print/performance/design items remain**
Status: Phase 1 read-only deep audit is complete (`AUDIT.md`). On 2026-10-20 the owner approved:
take a verified DB backup and organize the DB, fix the promotion problems (A1/A2), fix font loading
the safest possible way, and later create 4 role test accounts. A full logical backup was exported
and count-verified, and a scratch restore was proven (PostgreSQL 17.10: 45/45 tables, 5,532 rows,
all count/sum/orphan checks pass) — so the no-change gate is lifted. Fixes proceed one at a time
per `AUDIT.md`; the A1 migration is now applied live and all fixes below are verified in the UI.

> Resume rule: read this file, then PROJECT_MAP.md. Do not start Phase 2 changes before a verified
> backup exists (it does now — see "What was done in Phase 2"). One fix per commit.

## Phase checklist

| Phase | Status |
| --- | --- |
| 0. Understand and secure | Partly done – map, branch, project copy, build/lint/type-check/tests, smoke test. DB backup + restore proof **done (Phase 2)**; golden snapshots **done**. |
| 1. Deep audit (read-only) | **Done** – full route sweep (1366/390), all interactive modules, API/RLS probes, print capture, schema-drift check. `AUDIT.md` written. |
| 2. Fix functions and small problems | **Done** – A1-A6, A8-A16, A19 fixed and verified; A17 viewer role removed; A7 resolved (keep both payrolls); A18/A20 verified as non-issues. See "What was done in Phase 2 (fixes so far)". |
| 3. Design consistency (site) | **In progress** – core pass + inner-detail pass done and re-audited: all dashboard pages use 28px PageHeader + accent, 8px card/panel radius with no shadows, 13px table headers, 6px buttons/inputs, 4px badges, 12px modals; control heights now follow page context. Remaining: optional tab-style unification (two patterns, see Phase 3 item 8). |
| 4. Print consistency | **Representative pass done** – 21 outputs captured and rendered across students, attendance, routine, exams, seat plans, finance and duties; page counts/fonts/content checked; 6 print fixes applied. Secondary/data-gated items remain: notice (empty board), computed result cards (no generated results), paper-checking prints. |
| 5. Security | A4, A5, A6, A8-A10 findings fixed. 4 role test accounts created (2026-10-21); route matrix, RLS class scoping and write gates verified. **Done** for approved scope. |
| 6. Database | Schema-drift analysis done (A1 applied live, verified 45/45 tables; A7 resolved — both payroll features kept). |
| 7. Performance | **Done** for approved scope – route/query audit, 3 safe fixes, owner-applied indexes, dashboard/attendance/monthly-report/results pagination, and production bundle measurement. Optional: SQL/RPC aggregates and lazy-loaded print/import modules. |
| 8. Final verification and report | **Done** – production build passed; 27-route production sweep, 4-role RBAC matrix, critical APIs, DB counts, print smoke, and full regression checks passed. Data-gated print limitations are documented. |

## What was done in Phase 0

1. Read the project structure, package scripts, configuration, routes, database migrations,
   auth/RBAC code, print code, and tests.
2. Created `PROJECT_MAP.md`.
3. Safety setup:
   - Created branch `audit/safety-baseline` from `main` (`8af113b`). The existing working-tree
     changes were carried over untouched.
   - Full working-tree copy (including `.git` and `.env.local`, excluding `node_modules`,
     `.next`, `.open-next`, `.wrangler`, `tsconfig.tsbuildinfo`):
     `C:\Users\Mahdi\AppData\Local\Temp\opencode\phase0-project-copy-20261020-220913`
     This copy contains secrets from `.env.local` and must be kept private and deleted after the
     audit. Any future database backup will contain children's personal data and must be protected
     the same way.
   - Copy verification: 944 files copied; SHA-256 compared for 401 files under `src/`,
     `supabase/`, `tests/`, `public/` plus key config files; **0 mismatches**.
   - Pre-existing changes preserved as a patch and as a copy in that folder:
     `PRE-EXISTING-WORKING-CHANGES.patch` and
     `PRE-EXISTING-UNTRACKED-20260119000000_sync_rooms_capacity.sql`.
   - The pre-existing changes are **not** authored by this audit:
     `src/app/(dashboard)/exams/_components/RoomsTab.tsx` (modified) and
     `supabase/migrations/20260119000000_sync_rooms_capacity.sql` (untracked).
4. Ran the existing checks (see results below).
5. Smoke-tested the app: an already running dev server on port 3000 returned `/login` 200 and
   redirected `/dashboard` to login (307). That server was **not** stopped or modified.

## What was done in Phase 1 (read-only deep audit)

1. Playwright tooling (temporary, outside the repo): `C:\Users\Mahdi\AppData\Local\Temp\opencode\audit-tools`
   with saved login state; artifacts in `%TEMP%\opencode\phase1` (route sweeps, screenshots, page
   dumps, print HTML, API probes).
2. Full route sweep at 1366x900 and 390x844 (54 routes): all expected statuses, no overflow, no
   broken images, no non-English text; redirect stubs confirmed.
3. Interactive passes: students list/profile sheet, marks filters, attendance report/import/manual
   tabs, exams incl. Rooms/Seat Plan, fee structure, collect flow, overdue, payments/receipts,
   results (view only), publish list, settings, administration, reports, payroll, promotion preview.
   Writes (Compute/Publish/Pay/Promote/Void/Import/Save) were intentionally not triggered.
4. API and RLS probes with the service key and anonymously; raw-error and validation behaviour
   recorded in `AUDIT.md`.
5. Print capture: attendance register and a receipt were captured from the live app and audited
   (English only, TK, correct VOIDED status, correct amount words).
6. Schema-drift check against migrations and live DB: live DB exposes 44 tables; `archived_students`
   and 4 legacy tables are migration-only. `archived_students` is still referenced by the promotion
   RPCs → High finding A1.
7. `AUDIT.md` written with IDs, severity, evidence, proposed fix, risk and Phase 2 order.

## What was done in Phase 2 (backup + restore proof)

1. Full logical backup of all 44 live tables exported through the API with the service key:
   `%TEMP%\opencode\phase2-backup-20261020\data\<table>.json` (5,532 rows total),
   `manifest.json` (row counts + SHA-256 per file), `openapi-spec.json`.
   Counts re-verified against the live DB (`verify-counts.json`): 44/44 tables, **0 mismatches**.
   Key counts: `marks` 2,795; `results` 172; `students` 101; `attendance_records` 660;
   `subjects` 121; `sections` 23; `classes` 12; `teachers` 31; `exams` 8; `fee_structure` 7;
   `tuition_payments` 3; `school_info` 1.
2. Scratch restore proof: temporary PostgreSQL 17.10 (embedded-postgres, outside the repo) on port
   55432; Supabase shims (auth schema, `auth.uid()`/`auth.role()`/`auth.jwt()`, `auth.users`,
   roles, `pg_trgm`); 19 tracked migrations replayed (the untracked rooms migration excluded to
   match the live DB); all backup data imported; checks run.
   Result (`restore-proof.json`): **all checks pass** — 44/44 tables match the live table set,
   5,532 rows imported, all row counts match, `marks` total 102,632.10, fee/payment sums match,
   0 orphan rows; 0 migration statements left skipped (one deferred ALTER replayed successfully —
   this project's migration files are not strictly numeric in application order).
3. Notes: several migrations are not idempotent or are written to be run manually in the Supabase
   SQL Editor; the restore script makes replay deterministic (policy last-wins preprocessing +
   deferred-statement retry) and records any skipped statements. The backup contains children's
   personal data and must be kept private, like `.env.local`.

## What was done in Phase 2 (fixes so far)

One small fix at a time; nothing committed yet; findings and evidence in `AUDIT.md`.

1. **A2 fixed (data):** `school_info.last_promotion_year` was stale (2026) and made the promotion
   functions report "already promoted". Set to NULL via REST (service key); record:
   `%TEMP%\opencode\phase2-backup-20261020\a2-fix-record.json`. Verified: `/api/promotion/preview`
   now returns `already_promoted:false`, next year 2027, 101 students to promote. Note: the UI
   Preview button stays disabled while the calendar year equals the current academic year (2026) —
   by design; it enables in Jan 2027.
2. **A1 migration applied and verified (live):** new
   `supabase/migrations/20260120000000_restore_archived_students.sql` (recreates
   `archived_students` + index + RLS + 4 policies; idempotent) was created, tested twice in the
   restore proof (second apply is a no-op), and then run by the owner in the Supabase SQL Editor.
   Verified via REST: the table exists with the expected 25 columns, service access works, anon
   returns `[]` (RLS). Restore proof refreshed: **45/45 live and scratch tables, 0 extras, 5,532
   rows, all checks pass** (`restore-proof.json`).
3. **A3 fixed (payment badge):** `PaymentHistoryTable.tsx` showed "FAILED" for voided payments; now
   shows a neutral "Voided" badge. Verified in the UI (all 3 test payments are void).
4. **A6 fixed (print fonts):** Source Sans 3 is now self-hosted (`public/fonts/source-sans-3.css`
   + 14 woff2 files); remote Google Fonts links removed from `print-document-builder.ts`,
   `results-report-template.ts`, `results/page.tsx` and `layout.tsx`. Verified: print previews load
   fonts from the app origin, no failures, no googleapis requests. No font-family change.
5. **A4 fixed (raw errors):** new `src/lib/validation.ts` (`isUuid`); `/api/results`, `/api/marks`,
   `/api/students`, `/api/exams`, `/api/promotion/preview` and the routine routes now validate IDs
   (clean 400 "Invalid <param>") and log details server-side with generic 500 messages. Verified
   with probes: invalid IDs -> 400, valid request -> 200.
6. **A5 fixed (CSV):** new `src/lib/csv.ts` (`csvRow`/`csvEscape`: quotes/commas/newlines escaped;
   formula-injection guard; "-" placeholders and numbers untouched). Used by the results page,
   reports results page, promotion report and `/api/dashboard/export`. Verified: real browser
   download works; exported files parse correctly.
7. **A8 fixed (role guard):** `requireRole()` no longer lets `admin` bypass the allowed list
   (`src/lib/api-auth.ts`); `super_admin` keeps universal access. All call sites already list
   `admin` explicitly where intended, so behaviour is unchanged except user-management actions,
   which are now genuinely super_admin-only as documented.
8. **A9 fixed (middleware):** a failed profile lookup or missing role no longer bypasses the route
   guard; the request is redirected to `/dashboard?access=denied` and the error is logged.
9. **A10 fixed (login form):** the sign-in form now uses `method="post"`, so a pre-hydration
   native submit can never put the email/password into the URL. Verified with JavaScript disabled:
   no credentials in the URL after submit.
10. **A11 fixed (attendance 0%):** a student with recorded absences but 0% now shows `0%` instead
    of `—` and is included in the "below 75%" alert/list. Verified Six/Girls October 2026: Roll 11
    shows `0%`; below-75 count is now 7 (was 6).
11. **A12 fixed (publish label):** the publish page showed "Academic Year" using the term value;
    it now shows `Term <n>` (or the exam type). Verified: no "Academic Year" text remains.
12. **A13 fixed (collect empty state):** before a student is selected the fee panel now says
    "Select a student to load fees." instead of "No fee structures configured." Verified.
13. **A14 fixed (marks saved indicator):** "(Saved)" / "All changes saved" appear only after a real
    save (new `hasSavedOnce` state reset on filter change). Verified: absent before any edit.
14. **A15 fixed (overdue auto-load):** `/finance/tuition/overdue` now runs the query on first load.
    Verified: 22 overdue students show without clicking Search.
15. **A16 fixed (students default):** with no filters the page now defaults to the first class and
    section that actually have students. Verified: Five/Girls, 25 rows, no empty state.
16. **A18 verified not a bug:** there are no U+FFFD replacement characters in `src/` or
    `supabase/migrations`; the "mojibake" seen earlier is valid box-drawing characters rendered
    badly by some terminals. No change needed.
17. **A19 fixed (lint gate):** `scratch/check-skia-fonts.ts:8` `prefer-const` fixed; `npm run lint`
    now reports **0 errors** (116 pre-existing warnings remain).
18. **A20 verified no change needed:** the receipt modal already has visible spacing around the
    bullet (`mx-2`, 8px each side); earlier finding was a text-extraction artifact.
19. **A17 fixed (viewer role removed):** owner decided to drop it. Removed from `types/auth.ts`,
    `lib/rbac.ts` labels/colors, the users role options, the permissions matrix column, the settings
    role list, the publish-page wording and README. Verified in the UI: no "Viewer" text anywhere
    on permissions/settings/users pages. The live DB has no viewer users, so no data change needed.
20. **A8 completion (user management now super_admin-only in the UI too):** the admin bypass in
    `canAccessRoute` no longer applies to `/settings/users` / `/dashboard/users`, and the
    Settings → Access & Security "User Management" card only renders for super_admin. Verified:
    admin sidebar has no User Management, direct URL redirects to `/dashboard?access=denied`,
    the card is absent, and GET/POST/PATCH/DELETE `/api/users` return 403 for admin; super_admin
    is unaffected.

Remaining from `AUDIT.md`: none. **A7 resolved by owner decision (2026-10-21): keep both payroll
features** — they serve different populations (teachers vs administrative staff), the tables are
not true duplicates, and both systems stay as-is. No table deletion will be performed.

Corrections to Phase 0 notes (verified during Phase 1):
- **Service-role key works** (the earlier 401 was wrong): admin-client routes succeed
  (`/api/users` returns 3 users). Database backup/restore was completed in Phase 2 (see below).
- **Academic data exists**: `marks` = 2,795 rows, `results` = 172 rows, `final_results` = 0.
- `/finance/fee-structure` and the two "stuck skeleton" pages were dev-compile artifacts; they load
  correctly when retested with longer waits.

## Verification results (actually run)

| Check | Result |
| --- | --- |
| `npm run type-check` | PASS (no output, exit 0) |
| `npm run build` | PASS. Compiled, 85 route entries generated. Warning: `middleware` file convention deprecated in Next 16. |
| `npm test` | PASS. 17/17 suites, 0 failed, 0.50 s. Covers academic calculator, payment lifecycle, portal scoping, dashboard math. All tests are pure/in-memory; none touch the real database or a browser. |
| `npm run lint` | PASS (0 errors). 116 pre-existing warnings across src and scratch (unused imports/vars, `any`). Former blocking error in `scratch/check-skia-fonts.ts:8` fixed (A19). |
| DB connectivity | Anon key reaches Supabase (`/auth/v1/health` 200). Anonymous `classes` query returns `[]` (RLS). Service-role secret returns HTTP 401 for both REST and auth health. |
| App smoke test | `/login` 200, `/dashboard` 307 (redirect to login). Done against the pre-existing server on port 3000. |

Golden snapshots: **CREATED** (2026-10-20, before the Phase 2 fixes) in
`%TEMP%\opencode\phase2-golden-20261020\`: attendance register, 3 receipts, dashboard /
fee-structure / results-landing text, students prints (roster, ID cards, blank admission form),
seat-plan prints (door notice, master, student audit), plus `MANIFEST.txt` (SHA-256). Desk-sticker
print needs a class/section filter, so it was not captured. `baseline/` and `scratch/test-docs/`
remain previous-session mock artifacts, not golden outputs of the current system.

## Blockers

### B1. No database backup — RESOLVED (2026-10-20)

- Phase 0's "401" note was wrong: the service-role key works. The owner then approved taking a
  backup, verifying it, and organizing the database.
- **Resolution:** full logical backup exported and count-verified (44/44 tables, 0 mismatches) and a
  scratch restore was proven (see "What was done in Phase 2"): 5,532 rows, all count/sum/orphan
  checks pass. Files: `%TEMP%\opencode\phase2-backup-20261020\` (`data/*.json`, `manifest.json`,
  `verify-counts.json`, `restore-proof.json`, `openapi-spec.json`). Keep private (personal data).
- The no-change gate (hard rule 2) is lifted for Phase 2. Still required: back up anything before
  changing it, and owner approval before database structure changes (DDL cannot run through the
  API — it needs the Supabase SQL Editor or a direct connection).

### B2. Test logins (partially resolved)

- **Status 2026-10-20:** credentials were added to `.env.local` as `AUDIT_TEST_EMAIL` /
  `AUDIT_TEST_PASSWORD` and verified through Supabase Auth (password grant). The profile row was
  read successfully; role = **super_admin**.
- Only one account has been provided so far. Accounts for the other four roles (admin,
  exam_controller, accountant, class_teacher) are still needed, or explicit approval to create
  them from Settings → Users (this writes to the real database).
- Data-changing tests must run on a copy or in a safe read-only mode, never on the real data,
  unless explicitly approved.

### B3. Language contradiction (decision needed)

- The application contains **0 Bengali characters** in `src/`; it is English (`lang="en"`).
- `AGENTS.md` (project policy) says the whole project must be English, no Bengali.
- The task brief says the interface language is Bangla and asks for Bangla microcopy in later phases.
- The font is Source Sans 3 with a **Latin-only** subset (`subsets: ["latin"]`), which has no
  Bengali glyphs. Switching the UI to Bangla would require a Bengali font, which conflicts with
  rule 3 (do not change the font family).
- **Owner decision (2026-10-20): English only.** No language or font change will be made. The
  Bangla-interface idea is dropped for this audit.

### B4. Pre-existing uncommitted work (decision needed)

- `RoomsTab.tsx` edit + `20260119000000_sync_rooms_capacity.sql` were present before this audit.
  They appear to synchronise room capacity with tables × seats, but are unverified and untested.
- **Owner decision (2026-10-20): verify them; keep if correct, discard if not.** Verification will
  be reported before anything is deleted. The preserved copy remains available either way.
- **Static verification so far:** `SeatPlanTab.tsx` already computes room capacity as
  `tables_count * seats_per_table`, so the `RoomsTab` change is consistent with the seat-plan
  logic. The untracked migration is a single idempotent `UPDATE` limited to rows where
  `tables_count > 0` and `capacity` is null or 0; it has **not** been applied. **Phase 1 live check
  agrees**: DB has 8 rooms, 216 tables, capacity 432 (= tables x 2), so the change is likely
  **keep**; the final decision still waits for the Phase 2 real-data test. Nothing will be deleted
  before that report.

### B5. Partial/invalid local environment

`.env.local` lacks: `PORTAL_SESSION_SECRET`, `CRON_SECRET`, payment gateway keys,
`PAYMENT_MOCK_ENABLED`, SMS keys, `NEXT_PUBLIC_ALLOW_SIGNUP`; `GOOGLE_SHEETS_API_KEY` is empty.
`SUPABASE_SERVICE_ROLE_KEY` is valid (verified in Phase 1). Local behaviour does not necessarily
match production (Cloudflare environment may hold different secrets) – **unverified**.

## Preliminary risks seen while mapping (not yet audited)

These are observations for Phase 1; none has been changed. Severity is provisional.

| ID | Preliminary risk | Evidence |
| --- | --- | --- |
| P1 | No verified backup / no restore path | service key 401, no pg tools |
| P2 | Cannot verify real outputs | no test logins |
| P3 | UI language (resolved) | Owner chose English only on 2026-10-20; 0 Bengali chars; `layout.tsx` `subsets: ["latin"]`; AGENTS.md English-only. No change needed. |
| P4 | `viewer` role advertised but not supported | `README.md`, `ROLE_LABELS_EN` include viewer; `UserRole`/`ALL_ROLES` exclude it; middleware/route guard cannot authorize it |
| P5 | Real-looking student data committed to git | `scratch/pre_migration_backup.json`: 101 students, 2 payments, 7 fee rows, timestamp 2026-10-17; tracked. Also generated PDFs/HTML in `scratch/` and `baseline/`. |
| P6 | Student server actions have no explicit role check | `src/features/students/actions.ts` has no `requireRole`; relies on RLS. Needs security review. |
| P7 | Middleware role guard fails open on profile lookup errors | `src/middleware.ts`: role remains undefined and access is allowed; pages also lack a per-page role check. Needs verification. |
| P8 | Service-role key doubles as portal session secret fallback | `src/lib/portal-session.ts`; missing dedicated `PORTAL_SESSION_SECRET`. |
| P9 | CSP allows `unsafe-eval`/`unsafe-inline`; print CSS imports Google Fonts | `next.config.ts`; `print-document-builder.ts` `@import url(...)`; remote CSS likely blocked by CSP and unavailable offline. Unverified visual impact. |
| P10 | Duplicate/legacy finance and result tables | DB table list: `salary_payments` vs `staff_salary_payments`, `staff_salary_config` vs `staff_salary_configs`, `fee_structure` vs `fee_settings`, `results` vs `final_results`. |
| P11 | Lint gate fails | 1 error in `scratch/check-skia-fonts.ts:8`. |
| P12 | Critical-flow test gaps | No browser/E2E tests for login per role, student CRUD, marks save, result generation/publish, fee collection, printing. |
| P13 | Print code duplication | Result card and tabulation sheet have their own CSS inside `results/page.tsx` (73 KB), separate from `print-document-builder.ts` and `print-docs.css`. |
| P14 | Long-running dev server on port 3000 | PID 14300; owner confirmed it is theirs and allowed to use it (2026-10-20). |
| P15 | Untracked nested empty git repo | `school-management/` contains only `.git` and `.gitattributes`. |
| P16 | Build deprecation warning | Next 16: `middleware` convention will become `proxy`. |

## Owner decisions (2026-10-20)

1. **Database access/backup:** deferred ("leave it for now"). No code/DB changes until it is
   resolved and a restore is proven; read-only audit may continue.
2. **Scratch restore target:** deferred.
3. **Test accounts:** owner says to use test account(s). One super_admin account was added to
   `.env.local` as `AUDIT_TEST_EMAIL` / `AUDIT_TEST_PASSWORD` and its login was verified on
   2026-10-20. Other role accounts are still pending (create from Settings → Users with approval,
   or provide them privately). Do not paste passwords in chat.
4. **Language:** English only. No translation and no font change.
5. **Pre-existing `RoomsTab`/migration:** verify; keep if correct, discard if not. Report before
   deleting.
6. **Port 3000:** owner's dev server; the audit may use it.
7. **Backup + DB tidy (2026-10-20, later):** if a backup is possible, take it, verify it, and
   organize the whole database. Done — see "What was done in Phase 2".
8. **Fix approval:** fix the promotion problems (A1, A2).
9. **Font loading:** fix it the way that causes no problems (no font-family change).
10. **Role accounts:** permission granted to create the 4 remaining test accounts (admin,
    exam_controller, accountant, class_teacher) when needed; this writes to the real DB.
    Done 2026-10-21 — see "What was done in Phase 5".
11. **A7 payroll (2026-10-21):** keep both payroll implementations — they serve different
    populations and are not duplicates. No tables deleted.
12. **A17 viewer role (2026-10-21):** remove it everywhere (types, UI matrix, role options, README).

## What was done in Phase 5 (per-role testing)

Started 2026-10-21 after owner approval. Created 4 live test accounts through the app's own
`POST /api/users` (super_admin session), each with a strong random password stored only in
`%TEMP%\opencode\phase5-accounts.json` (outside the repo; never printed in chat):

| Email | Role | Notes |
| --- | --- | --- |
| `audit.admin@example.com` | admin | — |
| `audit.exam@example.com` | exam_controller | — |
| `audit.accountant@example.com` | accountant | — |
| `audit.teacher@example.com` | class_teacher | assigned to Six / Girls |

Results (all logins via the real login form; session states in `%TEMP%\opencode\phase5-states\`):
- All 4 accounts log in successfully and reach `/dashboard`.
- Route guard matches `ROUTE_ACCESS`: admin 10/10 checked routes; exam_controller 12/13
  (`/exam-configuration` is an intentional redirect stub to `/exams`); accountant 10/10
  (`/dashboard/finance` is explicitly allowed to accountants); class_teacher 10/10.
  Denied routes redirect to `/dashboard?access=denied` as designed.
- `GET /api/users` returns 403 "Only super admin can manage users" for all four roles; admin
  `POST`/`PATCH`/`DELETE /api/users` also return 403 (A8 verified at runtime).
- Admin UI follow-up fix: no "User Management" nav item, direct `/settings/users` denied, and the
  Settings security card hidden (see fix 20). super_admin still sees and can open the page.
- Results JSON: `%TEMP%\opencode\phase5-role-test.json`.
- class_teacher data scoping (RLS): assigned Six/Girls returns 22 students; another class
  (Five/Girls) returns 0; unfiltered `/api/students` returns only the assigned 22; `/api/marks`
  returns 878 of the 2,795 DB rows (only assigned students). Scoping is enforced by RLS.
- Per-role write gates (empty-body probes, no data written): class_teacher → finance collect 403;
  accountant → exam-schedule 403; exam_controller → finance expense 403; allowed roles reached
  validation as expected (marks batch / attendance batch / tuition collect → 400).
- Fixture note: the first class_teacher assignment used a same-named "Girls" section from another
  class; corrected to Six/Girls (`43618bb0…`). The `class_teacher_assignments` table has no
  constraint tying the section to the class — low-risk data-integrity observation for later.

Phase 5 approved scope is complete. Remaining role checks (optional): interactive flows per role
(marks entry, attendance marking) after any further changes.

## What was done in Phase 3 (design consistency)

Started 2026-10-21. Design tokens (`src/styles/tokens.css`): cards 8px radius with no shadow, modals
12px, buttons 6px, control heights 36/44/48, no gradients. The primitives (`ui/card.tsx`,
`ui/button.tsx`, `ui/table.tsx`, `ui/dialog.tsx`) already follow them; the work was making pages
stop overriding them. All checks below were re-run after the changes.

1. **Audit:** Playwright design audit over ~48 dashboard routes (desktop 1366x900). Measured H1
   size/weight/accent, card radius/shadow, table header size, primary button size/radius, horizontal
   overflow. Initial findings: five operational pages used ad-hoc 24px headers with no accent;
   many pages overrode Card/Table/Button/Dialog styles with arbitrary radii and shadows.
2. **Headers:** `/results/publish`, `/administration/routine/settings`, `/finance/daily-closing`,
   `/finance/salary/config`, `/finance/staff-salary/config` now use `PageHeader`
   (`src/components/layout/page-header.tsx`) instead of custom 24px headers. `PageHeader` now
   renders its optional `icon` prop (used by `/promotion`). Detail pages keep their custom headers
   on purpose (`routine/teacher/[teacherId]`, `results/[resultId]`, `students/[studentId]`).
3. **Cards/panels:** codemod normalized 108 `<Card>` tags in 29 files (12px/16px → 8px, removed
   `shadow-xs/sm/md`). Second pass fixed remaining non-Card surfaces: promotion banner and confirm
   box, reports/results panels and empty states, settings icon cards/list panel, `settings/users`
   table card, `address-picker`, PaymentHistoryTable thead tokens.
4. **Tables:** removed typography overrides from 218 `<TableHead>` tags (now uniform 13px semibold
   muted from the primitive); `/finance/payments` custom thead re-themed to the same tokens
   (`#F1EEE7` header, 13px, no uppercase).
5. **Buttons/dialogs:** removed non-token radius/shadows from 231 `<Button>` tags (now 6px, no
   shadow; heights 36/44) and rounded/shadow overrides from 30 `<DialogContent>` tags (now the
   primitive 12px modal radius/shadow).
6. **Verified:** `npm run type-check` PASS; `npm run lint` 0 errors (116 pre-existing warnings);
   design re-audit shows 28px/700 H1 with green accent on every live dashboard page, 8px cards,
   13px table headers, 6px primary buttons. No horizontal overflow. Redirect stubs still behave
   (`/attendance/report` snapshot timing only). The audit's "shadow" flag on some pages is a
   fully transparent computed box-shadow (`rgba(0,0,0,0)`), i.e. effectively none.
7. Not in scope: the public parent portal (`src/app/portal`) keeps its own compact styling; the
   three detail pages above keep custom headers; `/administration/routine/settings` day chips are
   toggles (30px/8px) by design.
8. **Inner-detail pass (2026-10-21):**
   - Surfaces: the remaining 12px/16px panels in dashboard pages and dashboard components were
     reduced to the 8px card radius (161 occurrences, including icon tiles, list panels, nested
     alert/info blocks and skeletons); select dropdown panels are 8px; only modals remain 12px.
   - Controls: radius overrides removed from 148 `<Input>` / `<Textarea>` / `<SelectTrigger>` tags
     (all now 6px) and from 58 `<Badge>` tags (all now 4px). Micro text raised from 9px to 10px.
   - **Select height bug fixed:** `data-[size=default]:h-[38px]` in the primitive outranked page
     `h-9`/`h-10`/`h-11` classes, so page height overrides never worked. The trigger now defaults
     to 44px (token) and `size="sm"` to 36px, with normal class merging. Filter rows (e.g.
     `/students` 40px) and dialog forms (Role select 44px next to inputs) now line up.
   - Buttons: removed bold/semibold overrides from 235 `<Button>` tags (primitive medium weight);
     cleaned 79 empty `className` attributes left by the codemods. Uppercase CardTitle eyebrow
     labels normalized to semibold (7).
   - Inner computed-style audit over 40 dashboard routes: every input/select/textarea is 6px
     radius, every badge 4px, every card/panel 8px, no real card/button shadows; table headers are
     13px except 5 intentionally dense custom tables (11px). No horizontal overflow.
   - Remaining observations left as-is: two tab patterns (underline primitive on Settings, Exams and
     Student profile; segmented pills on Attendance, Teacher Shift, Reports and Exam detail) —
     optional owner decision; dense tables keep 12px cells; control heights 32/36/40/44 are used by
     context; the portal is excluded.
   - Checks re-run after this pass: `type-check` PASS, `lint` 0 errors (116 pre-existing warnings),
     `npm test` 17/17 PASS. Screenshots in `%TEMP%\opencode\phase3-shots\`.
   - Dev server used for verification was restarted (old PID 6008 exited); current server PID 3320.

## What was done in Phase 4 (print consistency)

Representative deep pass on 2026-10-21: 21 printed outputs were captured from the live UI and rendered
to PDF at A4/A5 sizes. No blank trailing pages were found in the rendered set.

1. **Captured and checked:** attendance register (2 pages, signatures on page 2), fee receipt (1),
   student roster (2, signatures on page 2), 8-up bulk ID sheets (3, last row partial, no blank page),
   blank admission form (1), class routine (1), teacher routine (1), exam schedule (1), exam duty &
   remuneration bill (1), door notice (5 pages for 5 rooms), desk slips (13 pages / 101 slips, no
   blank page), master seat plan (1), student seat audit (12 pages for 6 rooms), monthly finance report (1), annual finance
   report (1), daily cash closing (1), student ID card (1), testimonial (1), transfer certificate (1),
   filled admission form (1), academic report (1).
2. **Fixes made and verified:**
   - `printHtml()` now waits for `document.fonts.ready` and image load/error before printing, fixing
     missing logos/fonts in several outputs.
   - Blank admission form reduced from 2 pages to 1: banner margin `3mm → 2mm`, wrapper padding
     `0 3mm`, declaration/signature spacing reduced in both embedded and external print CSS.
   - Result-card print CSS no longer adds page padding on top of the 8mm/10mm body margin; `.pg`
     is full-width with `padding: 0`.
   - POS receipt duplicate `style=` attribute fixed; the preview still ignores `format="pos"` (see below).
   - Transfer certificate serial label no longer duplicates: `Serial No: TC-2026-0001` (previously
     `Serial No: Certificate No: TC-...`).
   - Admission gender normalization accepts `M`/`F` and full words; synthetic check confirmed
     `F → Female`, `M → Male`, other non-empty values → `Other`. The captured student still prints
     blank because that student record has gender `—`/null.
3. **Observed, not changed:** student audit sheets use 2 pages per room (page 1: 24 rows; page 2:
   last rows + signatures) — functional but wasteful, decision pending. Seat plans correctly show
   `TOTAL ROOMS: 5` and `TOTAL CANDIDATES: 230`. Door cards cover rooms 201/301/303/304/204.
   Finance zero lines render as `+0 TK`/`-0 TK`; daily closing repeats the date in two header fields.
   `renderDocFooter()` is a no-op and `.pd-footer` is hidden; embedded print CSS and
   `src/styles/print-docs.css` remain duplicated (P13). `PrintReceipt.tsx` still renders the preview
   as a standard receipt even when `format="pos"`.
4. **Not verified:**
   - Result cards/sheets: the tested classes/exams have no generated results; only **Compute Results**
     is available and clicking it is forbidden.
   - Notice board: 0 Print buttons because the board has no records.
   - Paper-checking prints and the live POS collection preview: not reached without creating data;
     teacher routine was reachable via the teacher-specific route and is verified above.
5. **Checks:** `npm run type-check` PASS; `npm run lint` 0 errors (116 pre-existing warnings);
   `npm test` 17/17 PASS. Artifacts are in `%TEMP%\opencode\phase4-print\`; audit scripts are in
   `%TEMP%\opencode\audit-tools\`.

## What was done in Phase 7 (performance)

Read-only audit started 2026-10-21 on 8 dashboard routes (`/dashboard`, `/students`, `/marks`,
`/attendance`, `/results`, `/finance/payments`, `/exams`, `/reports/students`). The dev server was
used for route smoke/measurement only; no production build or bundle measurement has been run yet.
Static tracing shows roughly 23 PostgREST queries per dashboard load; browser-visible API requests
ranged from 2 to 14 per route (server-side RSC fetches are not visible in the browser).

1. **Highest-risk finding — the 1,000-row PostgREST cap:** several screens read a large table once
   and silently use only the first 1,000 rows. This affected dashboard finance/attendance/student
   metrics, transaction CSV export, overdue tuition, monthly finance reports, month-long attendance
   grids, the results attendance tie-breaker, and payment-history KPIs. Some totals could be
   understated and some later dates could disappear. Dashboard, export, payment KPIs, attendance,
   and monthly reports, plus the results attendance tie-breaker, are now paginated. This was a
   correctness issue, not only speed.
2. **Dashboard over-fetch:** finance metrics select all completed tuition payments and all students
   and aggregate in JS; attendance trend loads raw attendance rows with per-row class/section embeds.
   Filter changes can trigger both an RSC reload and the stats API, doubling an already query-heavy
   path. Recommended direction: grouped SQL/RPC aggregates and a single loader.
3. **Payment history KPIs use only the latest 100 rows:** `/finance/payments` computes “total
   collected”, completed count, and void count from the same 100-row page used for the table.
   Recommended direction: separate date-range aggregation from the paginated ledger.
4. **Missing indexes — fixed live:** `attendance_records(att_date)` and
   `tuition_payments(payment_date)` had no standalone indexes for dashboard date-range queries,
   export ordering, or recent-payment feeds. `supabase/migrations/20261021000000_performance_indexes.sql`
   contains the idempotent `CREATE INDEX IF NOT EXISTS` statements and was applied by the owner in
   the Supabase SQL Editor on 2026-10-21.
5. **Bundle pressure:** `students-view` statically imports the ~73 KB print builder and `papaparse`;
   marks imports `papaparse` through the import dialog; reports statically import large report and
   analytics modules. `qrcode` is loaded with the print builder even when printing is not used.
   Recommended direction: dynamic imports inside print/import handlers and inactive tabs.
6. **Safe fixes applied:**
   - Transaction CSV export now walks PostgREST pages with `.range()` and a deterministic
     `payment_date, id` order instead of silently exporting at most 1,000 rows. Verified the endpoint
     returns the expected CSV header and respects void filtering; the available October 2026 range
     contains 2 void payments, so the test CSV correctly had 0 data rows. Multi-page behavior was
     not data-tested because the live dataset is below 1,000 payments.
   - `/reports/students` now uses an embedded `students(count)` aggregate instead of downloading
     every student ID through `classes.students(id)`. UI and printed counts now match the database:
     101 total students (Ten 35, Five 29, Six 22, Nine 15); report still renders on 1 page.
   - `/finance/payments` no longer computes “Total Collected” from only the latest 100 rows. A
     count-then-page all-time stats query now powers the KPI cards and falls back to the latest-100
     calculation only if that request fails. The live UI matched the database (3 payments: 0
     collected, 3 void/refunded); the multi-page loop is not data-tested because only 3 payments exist.
7. **Checks after fixes:** `npm run type-check` PASS; `npm run lint` 0 errors (116 pre-existing
   warnings); `npm test` 17/17 PASS. No production build was run while the dev server was active.
   The dev server was restarted after it stopped; current PID is 12844.
8. **Aggregate pagination refactor (owner approved 2026-10-22):**
   - Added `src/lib/supabase/fetch-all.ts` (`fetchAllPages`, 1,000-row pages) and switched every
     dashboard aggregate query to it: students, today/trend attendance, period/previous/today
     finance, all completed tuition, student roster, payment orders, refunds, and academic results.
     Query builders are recreated per page so filters/range are not reused on a mutated builder.
   - Paginated the month-long attendance report query in
     `src/app/(dashboard)/attendance/_components/attendance-report-tab.tsx` with `att_date, id`
     ordering. Live check: Class Six / Girls / October 2026 shows 22 students, 3 school days,
     83% average, 15 at 100%, 7 below 75%, and no console errors.
   - Paginated all seven monthly-report aggregates in `src/app/api/finance/report/monthly/route.ts`
     and made core query failures fail closed instead of returning partial totals. The optional
     staff-salary table still falls back to zero. Live check matched the raw data: October 2026 has
     2 void tuition payments, 101 students, 1 active tuition fee row; API/UI show expected
     33,000 TK due, 0 collected, 33,000 TK overdue, 0% collection, 0 TK net.
   - Paginated the results attendance tie-breaker query in
     `src/app/(dashboard)/results/page.tsx`; if that data cannot be loaded, result generation now
     stops with a toast instead of ranking students with an incomplete attendance count.
   - Tests now mock `.range()` and assert a 1,005-row student result set returns all 1,005 rows,
     proving the loop crosses the 1,000-row boundary.
9. **Checks after pagination refactor:** `npm run type-check` PASS; full `npm run lint` 0 errors
   (116 pre-existing warnings, no increase); `npm test` 17/17 PASS; live dashboard API 200 with no
   browser errors; attendance, monthly-report and results pages smoke-checked. Compute Results was
   not clicked.

## What was done in Phase 8 (final verification)

Started 2026-10-22 after the owner asked to stop the dev server, run a production build, and
perform final verification.

1. **Production build:** stopped dev server PID 12844 and confirmed port 3000 was free. Ran
   `npm run build` (Next.js 16.1.6, webpack): compiled successfully in 24.5 s, TypeScript passed,
   and all 85/85 static-generation steps completed. Build emitted one non-blocking Next.js warning:
   the `middleware` file convention is deprecated in favor of `proxy`.
2. **Bundle measurement:** `.next/static` is 4.08 MB across 204 files; JS chunks total 3.7 MB
   across 192 files before gzip. Largest page-specific chunks: reports/results 214.7 KB raw /
   35.7 KB gzip, exams 83.8 KB / 16.7 KB, dashboard 62.7 KB / 14.1 KB, students 46.7 KB /
   12.6 KB, marks 43.6 KB / 12.9 KB. This confirms the static-import pressure noted in Phase 7;
   lazy-loading print/import/analytics modules remains an optional optimization.
3. **Production server:** started with `npm start`; ready in 1,119 ms. Current production server is
   PID 15804 on `http://localhost:3000` (logs:
   `%TEMP%\opencode\prod-server.log` and `prod-server.err.log`). It is not the old dev server.
4. **Route sweep (production, authenticated super_admin, 1366x900):** 27 critical routes returned
   HTTP 200 and rendered without browser console errors, including dashboard, students, attendance,
   marks, exams, results/publish, exam configuration, finance/payments/overdue/daily-closing,
   monthly/yearly reports, student/result/finance reports, administration/notice/routine/exam
   schedule/teacher shift, promotion, settings/users, classes and subjects. An anonymous
   `/dashboard` request redirected to `/login?next=%2Fdashboard`.
5. **RBAC matrix (production):** all four saved role sessions reached `/dashboard`; allowed routes
   passed (admin `/finance`; exam_controller `/exams`, `/classes`; accountant `/finance`;
   class_teacher `/marks`, `/attendance`), and denied routes redirected to
   `/dashboard?access=denied` (admin `/settings/users`; exam_controller `/finance`, `/students`;
   accountant `/exams`, `/students`; class_teacher `/finance`, `/settings/users`). `GET /api/users`
   returned 403 for all four non-super-admin roles and 200 for super_admin.
6. **Critical APIs (production):** `/api/dashboard/stats?range=30d`, monthly finance report,
   `/api/school-info`, and the dashboard CSV export all returned 200. The October CSV correctly
   contained only the header because both October payments are void.
7. **Data integrity:** direct authenticated counts remain unchanged: 101 students, 660 attendance
   records, 3 tuition payments, 2,795 marks, 172 results, 0 archived students. No writes were made.
8. **Print smoke:** the attendance register opened an iframe titled
   `Attendance Register - Six October 2026` with the expected table/content. Full print coverage
   remains as documented in Phase 4 (result cards, notice, paper-checking and POS live preview are
   data-gated).
9. **Regression checks after the build:** `npm run type-check` PASS; `npm run lint` 0 errors
   (116 pre-existing warnings); `npm test` 17/17 suites PASS. No application console errors during
   the route sweep. The production server stderr contains non-blocking Recharts "width(-1) height(-1)"
   warnings from charts rendered without layout; they do not break rendering.
10. **Still optional / data-gated:** the Phase 3 tab-style unification; result-card/notice/
    paper-checking/POS print verification; SQL/RPC aggregate optimization and lazy imports; and a
    real >1,000-row live-data test (the 1,005-row mock test covers the pagination boundary).

## Next actions

1. ~~Owner decision on A7~~ — resolved 2026-10-21: keep both payroll features (no deletion).
2. Phase 5 (done): accounts, route matrix, A8 runtime, RLS class scoping and write gates all
   verified. Optional later: interactive per-role flows after further changes.
3. Phase 7 and Phase 8 are complete for the approved scope. Optional follow-ups: SQL/RPC
   aggregates instead of fetching all rows, lazy-loading print/import/analytics modules, and a
   real >1,000-row live-data test when the dataset grows.
4. Phase 4 secondary items: decide whether the 2-page student audit layout stays, and capture
   result/notice/paper-checking prints only when the needed data or safe route exists.
5. Phase 3 optional item: unify the two remaining tab styles.
6. Commit policy: one fix per commit, only when the owner explicitly asks. All current changes are
   uncommitted on `audit/safety-baseline`.
7. Production server PID 15804 is serving the verified build on port 3000; stop it with
   `Stop-Process -Id 15804` when no longer needed. Restart the dev server only when development
   continues.

## Rollback

- Code: all audit fixes (Phase 2, Phase 3, Phase 4 and Phase 7) are uncommitted on `audit/safety-baseline`; discard a
  single fix with `git checkout -- <file>` or restore the whole tree from the verified copy at
  `C:\Users\Mahdi\AppData\Local\Temp\opencode\phase0-project-copy-20261020-220913`.
- Pre-existing work: re-apply `PRE-EXISTING-WORKING-CHANGES.patch` and copy the preserved migration.
- Database: the live changes are the A1 migration (`archived_students` table + index + policies),
  the A2 data fix (`school_info.last_promotion_year` set to NULL; old value 2026 recorded in
  `%TEMP%\opencode\phase2-backup-20261020\a2-fix-record.json`), the 4 Phase 5 audit accounts
  (auth users + profile roles + one class_teacher assignment; emails listed above), and the Phase 7
  indexes (`idx_attendance_records_att_date`, `idx_tuition_payments_payment_date`, applied
  2026-10-21). To revert A1, run `DROP TABLE IF EXISTS public.archived_students;` in the SQL Editor
  (only if the owner asks; it is currently empty). To remove the audit accounts, delete them from
  Settings → Users as super_admin (or via the Supabase auth admin API). To revert the Phase 7
  indexes, run `DROP INDEX IF EXISTS public.idx_attendance_records_att_date; DROP INDEX IF EXISTS
  public.idx_tuition_payments_payment_date;` only if the owner asks. Backups and the restore proof
  live in `%TEMP%\opencode\phase2-backup-20261020\`.

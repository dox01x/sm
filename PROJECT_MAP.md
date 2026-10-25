# Project Map

Last verified: 2026-10-20
Branch: `audit/safety-baseline` (created from `main` at `8af113b`)
Working tree at mapping time: 1 modified file + 1 untracked migration (pre-existing, not created by this audit; see PROGRESS.md).

This is a short, factual map based on reading the repository, running the build, and testing the local endpoints. The live database contents and live deployment configuration could not be verified (no valid privileged database key, no test login). Items that depend on the live database are marked **unverified**.

## 1. Stack

| Area | What is used |
| --- | --- |
| Framework | Next.js 16.1.6 (`--webpack` build), App Router, React 19.2.3, TypeScript |
| Styling | Tailwind CSS 4 (PostCSS), custom design tokens, Radix UI primitives, shadcn-style components, `lucide-react` icons, `sonner` toasts |
| Fonts | Source Sans 3 (Google font loaded through `next/font`, Latin subset) for UI; Geist Mono for numbers/codes; print documents also use Source Sans 3 |
| Database / Auth | Supabase (hosted PostgreSQL + Supabase Auth + Storage). Clients: browser, server (cookie session), admin (service-role key), middleware session refresh |
| Validation | Zod 4 (student forms, finance, exams, marks, users) |
| Charts | Recharts 3 |
| Other | QRCode (print verification QR), PapaParse (CSV import) |
| Deployment | Cloudflare Workers through `@opennextjs/cloudflare` (`wrangler.jsonc`, `open-next.config.ts`) |
| Tests | Custom TypeScript test runner (`tsx`), 17 suites, no browser/E2E framework |
| Node | Local Node 24.11.0; `package.json` requires Node >= 22 |

Commands:

- `npm run dev` – development server
- `npm run build` – production build (verified passing on 2026-10-20, 85 route entries)
- `npm run start` – production server
- `npm run lint` – ESLint (currently fails: 1 error in `scratch/check-skia-fonts.ts`, 117 warnings)
- `npm run type-check` – `tsc --noEmit` (passes)
- `npm test` – all 17 suites (passes)
- `npm run build:cf` / `deploy:cf` / `preview:cf` – Cloudflare build/deploy

## 2. Folder structure

```
src/
  app/
    (auth)/               login, forgot-password
    (dashboard)/          all staff-facing pages (see route list below)
    api/                  53 route handlers
    portal/               student/guardian portal (separate HMAC session)
    auth/callback/        Supabase auth callback
    layout.tsx            root layout (lang="en", Source Sans 3, Toaster, skip link)
    not-found.tsx, error.tsx, loading.tsx
  components/
    ui/                   buttons, inputs, dialogs, tables, tabs, badges, etc.
    layout/               sidebar, header, mobile bottom nav, command palette
    common/               address picker
    dashboard/            KPI cards, charts, activity, attention centre, drill-downs
    feedback/             empty state, spinner, table skeleton
    finance/              payment modal, history table, status badge, print components
    students/ staff/ teachers/  profile sheets (large, multi-purpose)
    navigation/           breadcrumbs
  config/navigation.ts    sidebar menu definition and per-role visibility
  features/               domain logic grouped by feature: students, marks, exams,
                          exam-configuration, results, finance, reports, users
  lib/                    calculators, print builders, finance helpers, payment
                          gateways/state machine, Supabase clients, RBAC, portal
                          session, SMS, geo data, caches, hooks
  styles/                 globals.css, tokens.css, print-docs.css
  types/                  shared domain types
supabase/
  migrations/             19 forward migrations + 1 rollback (see database section)
  seed.sql                demo classes/sections/subjects/school
  config.toml             local Supabase CLI config (not used by the hosted app)
tests/                    unit, integration, security, "production scenarios"
baseline/                 print before-images and old copies from a previous session
scratch/                  previous session's scripts, generated test documents and a
                          partial JSON data export
school-management/        untracked empty folder containing only a nested .git
```

## 3. Pages and routes

63 `page.tsx` files. Route groups `(auth)` and `(dashboard)` do not appear in the URL.

- Public / auth: `/` (redirect), `/login`, `/forgot-password`, `/auth/callback`, `/portal/login`, `/portal`, 404 page.
- Dashboard: `/dashboard`.
- Students: `/students`, `/students/[studentId]`, `/classes`, `/classes/[classId]`, `/subjects`.
- Exams: `/exams`, `/exams/[examId]` (tabs: schedule, rooms, seat plan, duties, paper checking), `/marks`, `/marks/entry` (small wrapper), `/results`, `/results/[resultId]`, `/results/publish`, `/exam-configuration` (+ `/grading`, `/rules`, `/subjects`, `/components`).
- Attendance: `/attendance`, `/attendance/report`.
- Administration: `/administration`, `/administration/exam-schedule`, `/administration/notice`, `/administration/routine`, `/administration/routine/settings`, `/administration/routine/teacher/[teacherId]`, `/administration/staff`, `/administration/teacher-shift`, `/administration/teachers-rooms`.
- Finance: `/finance`, `/finance/tuition`, `/finance/tuition/collect`, `/finance/tuition/overdue`, `/finance/fees`, `/finance/fee-structure`, `/finance/dues`, `/finance/payments`, `/finance/income`, `/finance/expense`, `/finance/salary` (+ `/config`, `/pay`), `/finance/staff-salary` (+ `/config`, `/pay`), `/finance/daily-closing`, `/finance/report` (+ `/monthly`, `/yearly`).
- Reports: `/reports`, `/reports/results`, `/reports/students`, `/reports/finance`.
- Settings: `/settings`, `/settings/school`, `/settings/users`, `/settings/permissions`.
- Promotion: `/promotion`.

Notable duplicate-looking page families to examine in the audit (not yet judged):
`/finance/dues` vs `/finance/tuition/overdue`; `/finance/fees` vs `/finance/fee-structure`;
`/finance/payments` vs `/finance/tuition/collect`; `/finance/report` vs `/reports/finance`;
`/finance/salary` vs `/finance/staff-salary` (teacher vs staff may be intentional).

## 4. API endpoints (53 route files)

- Administration: exam schedule (+config), notice, routine (+by-teacher, conflict-check, settings), teacher shift.
- Attendance: batch, import.
- Dashboard: stats, export.
- Exams: CRUD (`/api/exams`), sheets sync (`/api/sheets`), cron sync (`/api/cron/sync-sheets`).
- Finance: generic finance, daily closing, expense, fee structure, income, salary (+pay, slip), staff salary pay, summary, tuition (collect, overdue, reminder, receipt, void), monthly/yearly reports, payments (create, callback, verify, webhook, reconcile, refund).
- Academic: marks, marks/batch, results, reports, promotion (preview, yearly, undo).
- Other: students, users, school-info, search, portal/auth, portal/data.

Server-side auth helpers: `src/lib/api-auth.ts` (`requireAuth`, `requireRole`); role is read from `profiles` (fallback to `app_metadata`). Middleware (`src/middleware.ts`) refreshes the Supabase session and guards page routes. RLS is the final data boundary (policies in migrations).

Roles in code: `super_admin`, `admin`, `exam_controller`, `accountant`, `class_teacher`. A `viewer` label exists in `src/lib/rbac.ts` and in README, but `viewer` is **not** in the `UserRole` type or `ALL_ROLES` list; behaviour is inconsistent (preliminary finding).

## 5. Database

48 unique tables appear across the migrations. The live database may differ (drift unverified). No DB access was possible during Phase 0: the `sb_secret_...` key in `.env.local` returns HTTP 401 from the Supabase project; the anon key works but RLS returns no rows to anonymous callers.

Grouped tables:

- Academic core: `classes`, `sections`, `subjects`, `students`, `exams`, `grading_rules`, `exam_subject_config`, `marks`, `results`, `final_results`, `final_result_details`, `archived_students`, `promotion_logs`, `attendance_records`, `class_teacher_assignments`.
- School / staff / timetable: `school_info` (singleton, id=1), `teachers`, `staffs`, `profiles`, `rooms`, `class_routines`, `exam_schedules`, `exam_routine_configs`, `notices`, `routine_settings`, `teacher_shifts`, `leave_requests`, `proxy_assignments`, `sheet_configs`.
- Exam operations: `exam_seat_plans`, `exam_duties`, `exam_paper_distributions`.
- Finance: `fee_structure`, `fee_settings`, `services`, `student_services`, `student_ledger`, `tuition_payments`, `salary_payments`, `staff_salary_config`, `staff_salary_configs`, `staff_salary_payments`, `income_entries`, `expense_entries`, `finance_audit_logs`.
- Online payments: `payment_orders`, `payment_idempotency_keys`, `payment_refunds`, `payment_webhook_events`.

Key relations observed in SQL (not all constraints re-verified on the live DB):

- `sections.class_id`, `subjects.class_id` -> `classes.id`.
- `students.class_id` -> `classes.id`, `students.section_id` -> `sections.id`.
- `marks` -> `students`, `subjects`, `exams` (+ `academic_year`); `results` -> `students`, `exams`.
- `final_results` -> `students`, `classes`, `exams`; `final_result_details` -> `final_results`, `subjects`.
- `attendance_records` -> `students`, `classes`, `sections`.
- `class_teacher_assignments` -> `auth.users`, `classes`, `sections`.
- `tuition_payments.student_id` -> `students`; fee rows also carry text `class_name` / `section`.
- `staff_salary_configs.staff_id` -> `staffs`; newer staff payroll tables exist beside older `salary_payments` / `staff_salary_config`.
- `profiles.id` -> `auth.users.id`.
- `payment_*` tables relate to `tuition_payments` / `students` (exact FK behaviour to be audited).

Suspected overlapping data (must be verified in Phase 1/6, not changed now):
`salary_payments` vs `staff_salary_payments`; `staff_salary_config` vs `staff_salary_configs`;
`fee_structure` vs `fee_settings` vs `services`/`student_services`; `results` vs `final_results`.

Migrations (in order): initial schema, RBAC, exam features, paper checking, RLS fixes,
payment hardening, security hardening, exam publish flag, exam routine configs, staff
separation, finance hardening, tuition constraint, rates/exam additions, student
residence/address, schema cleanup, accountant least privilege, oral bill settings,
service master + student ledger (has a rollback script), and an untracked
`20260119000000_sync_rooms_capacity.sql` (room capacity sync).

## 6. Printable documents and exports

Printing is HTML-in-hidden-iframe (no server-side PDF library). Shared builder:
`src/lib/print-document-builder.ts` (header/footer/signatures/QR + CSS); finance:
`src/lib/finance-receipt-template.ts`; analytics: `src/lib/results-report-template.ts`.
Many exam/attendance/routine documents build HTML inline in their page/component files.

Inventory:

- Result Card (single and bulk) and Tabulation Sheet: inline in `src/app/(dashboard)/results/page.tsx` (about 73 KB, own CSS, not the shared builder).
- Testimonial, Transfer Certificate, Admit Card (single/bulk), Student ID Card (front/back, bulk), Admission Form, Honor Certificate, Student Roster: `print-document-builder.ts`.
- Tuition Receipt (several formats), Salary Slip, Daily Cash Closing, Monthly and Yearly Finance Reports: `finance-receipt-template.ts`.
- Eleven result-analytics reports (failures, subject difficulty, GPA distribution, remedial, benchmark, merit, growth, etc.): `results-report-template.ts`.
- Exam Schedule, Class Routine, Notice, Attendance Report, Exam Duty Roster, Paper Checking, Seat Plan / desk cards: inline `wrapInPrintHtml` calls.
- Student roster and bulk ID cards are also triggered from the students list; student and teacher profile sheets print letters/certificates.

## 7. Shared design / UI system

- Tokens: `src/styles/tokens.css` (colours, spacing 4px scale, radii 4/6/8/12, control heights 36/44/48, layout sizes, motion) and `globals.css` (Tailwind theme mapping, light theme only).
- UI primitives: `src/components/ui/*` (button, input, label, select, dialog, alert-dialog, sheet, table, tabs, badge, card, tooltip, popover, dropdown, checkbox, switch, textarea, scroll-area, separator, skeleton, confirm-dialog).
- Print CSS: `src/styles/print-docs.css` plus embedded `PRINT_DOCS_CSS` in `print-document-builder.ts` (two copies to keep in sync).
- Brand: forest green `#155E47`, paper background `#F7F5F0`, Source Sans 3; no dark theme (`forcedTheme="light"`).

## 8. Configuration and environment

`.env.example` documents:

- Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Production portal: `PORTAL_SESSION_SECRET` (falls back to the service-role key in code).
- Optional: `AUTH_DISABLED` (dev only), `PAYMENT_MOCK_ENABLED`, `CRON_SECRET`, `NEXT_PUBLIC_ALLOW_SIGNUP`, SMS gateway settings.

Local `.env.local` at mapping time contains only: Supabase URL, anon key, an invalid/rejected
service-role secret, and an empty `GOOGLE_SHEETS_API_KEY`. Missing: portal secret, cron
secret, payment keys, SMS keys, signup flag. Consequences for local testing are listed in
PROGRESS.md.

Deployment: `wrangler.jsonc` (Cloudflare Worker + assets), `open-next.config.ts`; no secrets
in the repository config. `.env*` is git-ignored (only `.env.example` is tracked).

## 9. Tests

- Unit: payment calculator/state machine/errors, academic calculator (including 12 scenarios),
  publish-results validation, address parsing, dashboard math, geo data.
- Integration: payment flows/idempotency/webhook/refund, portal auth/scoping, dashboard RBAC and aggregators.
- Security: amount tampering, BOLA, replay defence.
- Comprehensive audit script: 30 assertions.
- Missing: real login per role, add/edit/delete student against a real database, marks entry and
  save, result generation/publish against real data, fee collection/void against real data,
  print rendering/browser checks, visual regression, accessibility, performance. These need DB
  access and test accounts (blocked in Phase 0).

## 10. Known structural oddities (not changed)

- `school-management/` is an untracked nested empty Git repository with only `.gitattributes`.
- `baseline/` and `scratch/` are tracked and contain a previous session's work products,
  including `scratch/pre_migration_backup.json` with 101 student records and 2 payments
  (appears to be a real pre-migration export; authenticity unverified) and generated PDFs/HTML.
- Two large prompt documents sit at the repository root.
- The current working tree has a pre-existing edit to `RoomsTab.tsx` and an untracked room-capacity
  migration. Both are preserved and not part of this audit's work.
- `next build` prints a deprecation warning for the `middleware` file convention (Next 16 suggests
  `proxy`); it still builds and runs.
- A development server was already listening on port 3000 when Phase 0 ran (PID 14300, started
  21:16 local time). It was not stopped; the Phase 0 smoke test hit that server (login 200,
  `/dashboard` 307 to login). Ownership of that process is unknown.

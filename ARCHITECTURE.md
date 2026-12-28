# Basurhat Model Madrasah ERP — Codebase Architecture & Engineering Guide

> **Purpose:** Single-file technical reference for developers and AI agents. Read this document before adding, modifying, or debugging any feature so you understand exact file ownership, data flows, RBAC boundaries, print pipelines, database RPCs, and known invariants without scanning the entire repository.
>
> **Companion Docs:** [AGENTS.md](./AGENTS.md) (language & anti-slop rules) · [DESIGN.md](./DESIGN.md) (visual tokens & component specs) · [.env.example](./.env.example) (environment variables)

---

## 1. Tech Stack & Runtime Architecture

| Layer | Technology | Key Files |
|---|---|---|
| **Framework** | Next.js 16.5 (App Router, React 19, TypeScript 5) | `next.config.ts`, `src/proxy.ts` |
| **Deployment** | Cloudflare Workers via `@opennextjs/cloudflare` + Wrangler | `wrangler.jsonc`, `src/lib/cloudflare-runtime.ts` |
| **Database & Auth** | Supabase (PostgreSQL + RLS + RPCs + GoTrue Auth) | `src/lib/supabase/*`, `src/lib/database.types.ts`, `supabase/migrations/` (57 migrations) |
| **Styling & UI** | Tailwind CSS v4, Radix UI (`radix-ui`), Lucide Icons, Recharts, Framer Motion, Sonner | `src/app/globals.css`, `src/components/ui/*`, `src/components/ui/surface.ts` |
| **State & Forms** | TanStack Query v5, React Hook Form + Zod v4 | `src/lib/schemas/api.ts`, `src/lib/cache/master-data-cache.ts` |
| **Testing** | Custom TypeScript Unit + 103-case Opaque-Box E2E Harness | `tests/run-all-tests.ts`, `tests/e2e/run-e2e-tests.ts` |

### Hard Project Contracts (Always Enforce)
1. **Strictly English Policy:** Every UI string, label, toast, error message, print template, monetary-in-words output, CSV header, comment, and doc must be in **English**. Currency is always **`BDT`** (or `Tk`), never the Bengali currency symbol (`U+09F3`). Enforced by automated E2E tests (`T1-F7-01..05`).
2. **Single Terminology Source:** All page titles, nav labels, breadcrumbs, role labels, and command palette entries come from `src/config/terminology.ts` (`ROUTE_TERMINOLOGY`, `ROLE_TERMINOLOGY`, `INSTITUTION_DEFAULTS`).
3. **Asia/Dhaka Timezone (`UTC+6`):** Never use raw `new Date().toISOString().slice(0, 10)` for Bangladesh business dates (attendance, cash closing, salary/expense dates). Always use `src/lib/date-utils.ts` (`getDhakaDateString`, `getBangladeshDayBoundsUtc`, `formatDhakaDate`, `getDhakaYearMonth`).
4. **No Dummy Placeholders:** Never hardcode `0123456789`, `example.com`, `institution.edu`, or fake metrics. Read institution details via `getPublicSchoolBranding()` (`src/lib/supabase/public-branding.ts`) and sanitize phone numbers via `sanitizeInstitutionalPhone()`.
5. **Dynamic Exam Full Marks:** Never hardcode `Full Marks: 100` (MCT exams commonly use `20`, Board paired papers use `200`, etc.). Always resolve `full_marks` and `pass_marks` from `exam_subject_config` / `subjects` / `grading_rules`.
6. **Unified Print Preview:** Never call raw `window.open()` or `window.print()` directly for printable documents. Always route HTML documents through `printHtml()` (`src/lib/print-utils.ts`) or `PrintPreviewModal` (`src/components/print/print-preview-modal.tsx`).
7. **Next.js 16 Proxy Convention:** Request interception lives in `src/proxy.ts` (NOT `src/middleware.ts`).

---

## 2. Directory Map

```text
src/
├── proxy.ts                      # Edge/request guard: Staff auth, RBAC route matrix, HMAC header, /portal 307 redirect
├── config/
│   ├── terminology.ts            # Single source of truth for route titles, roles, institution defaults
│   ├── navigation.ts             # Sidebar nav groups & items (filtered by RBAC)
│   ├── site-appearance.ts        # Theme presets (default: slate-indigo) & appearance tokens
│   ├── appearance-fonts.ts       # Google Sans + Young Serif font config
│   └── homepage-content.ts       # Public landing page editable content defaults
├── app/
│   ├── page.tsx                  # Public landing page
│   ├── admission/page.tsx        # Public online admission form
│   ├── notices/page.tsx          # Public notice board
│   ├── verify/ & verify/[serial]/# Public QR & serial verification portal
│   ├── portal/                   # Student & Guardian Portal (/portal & /portal/login)
│   ├── (auth)/                   # Staff auth (/login, /forgot-password, /reset-password)
│   ├── (dashboard)/              # Authenticated staff ERP (all protected modules)
│   └── api/                      # 80+ REST API route handlers (self-authenticating)
├── components/                   # Reusable domain & UI components (auth, dashboard, finance, landing, layout, print, ui, etc.)
├── features/                     # Feature-scoped server queries, actions & analytics (finance, reports, results, students)
├── lib/                          # Core domain engines, calculators, Supabase clients, RBAC, print builders, gateways
├── styles/print-docs.css         # Print stylesheet reference (see Section 6 for inline core.ts mirror!)
└── types/                        # Domain TypeScript definitions (finance, etc.)
```

---

## 3. Authentication, Authorization (RBAC) & Security

### 3.1 Three-Layer Defense-in-Depth
1. **Layer 1 — `src/proxy.ts` (Page Route Guard):**
   - Strips any client-supplied `INTERNAL_AUTH_HEADER` to prevent spoofing.
   - Immediately redirects unauthenticated `/portal` requests (excluding `/portal/login`) with HTTP `307` when `portal_session` cookie is absent.
   - Skips Supabase auth calls on public paths (`/`, `/admission`, `/notices`, `/verify`).
   - For all staff routes in `PROTECTED_PREFIXES`, calls `updateSession(request)`, looks up authoritative `profiles.role` from Postgres (never trusts `user_metadata` or cookies), enforces `canAccessRoute(role, pathname)`, and forwards an HMAC-signed `INTERNAL_AUTH_HEADER` (`src/lib/supabase/internal-auth-header.ts`) to Server Components.
2. **Layer 2 — API & Server Component Guards (`src/lib/api-auth.ts`):**
   - API routes call `requireRole([...allowedRoles])` which returns `{ user, role, supabase }` or a `401`/`403` `NextResponse`.
   - Server Components can call `requirePageRole([...])`.
   - `class_teacher` endpoints call `getAssignedClasses(supabase, user.id)` (reading `class_teacher_assignments`) and fail closed (`0` records / `403`) on any unassigned `class_id`/`section_id`.
   - All API payloads are validated with Zod (`src/lib/schemas/api.ts`), UUID params checked with `isUuid()` (`src/lib/validation.ts`), and errors sanitized via `sanitizeApiError()`.
3. **Layer 3 — PostgreSQL RLS & Atomic RPCs:**
   - Supabase RLS policies enforce table-level access and `class_teacher` scoping at the database layer.

### 3.2 Staff Roles & Access Matrix (`src/lib/rbac.ts`)
Roles are defined in `ALL_ROLES`: `super_admin`, `admin`, `exam_controller`, `accountant`, `class_teacher`.

| Module / Prefix | `super_admin` | `admin` | `exam_controller` | `accountant` | `class_teacher` |
|---|:---:|:---:|:---:|:---:|:---:|
| `/dashboard`, `/reset-password`, `/administration/calendar`, `/administration/messages`, `/admit-cards` | Yes | Yes | Yes | Yes | Yes (scoped) |
| `/settings/users` & `/api/users` | **Only** | No | No | No | No |
| `/settings`, `/settings/permissions`, `/settings/activity-log` | Yes (edit) | Yes (read-only perms) | No | No | No |
| `/finance/*` | Yes | Yes | No | Yes (read-only fee rates) | No |
| `/exams`, `/administration/exam-schedule`, `/results/*`, `/reports/results`, `/certificates`, `/classes`, `/subjects` | Yes | Yes | Yes | No | No |
| `/marks` | Yes | Yes | Yes | No | Yes (assigned only) |
| `/students`, `/attendance`, `/courses` | Yes | Yes | No | No | Yes (assigned; read-only courses) |
| `/teachers`, `/promotion`, `/reports/students`, `/administration/*` (staff, routine, notice, teacher-shift) | Yes | Yes | No | No | No |
| **Admit Card Override Approval (`PATCH /api/exams/admit-cards/overrides/[id]`)** | **Only** | Request only | Request only | View only | View only |

> **Client-side RBAC Hook:** Use `useUserRole()` (`src/lib/hooks/use-user-role.tsx`) + `canAccessRoute(role, href)` or `isNavItemVisible(role, href)` to hide links/buttons that the current role cannot access. Never expose dead links that bounce to `/dashboard?access=denied`.

### 3.3 Guardian Portal Authentication (`src/lib/portal-otp.ts`, `src/lib/portal-session.ts`)
- **Step 1 (`POST /api/portal/auth/request-otp`):**
  - Enforces distributed IP rate limit, Cloudflare Turnstile (`src/lib/turnstile.ts`), per-student quota, and 60s resend cooldown (`src/lib/rate-limit.ts`).
  - Matches `identifier` (Roll or `student_id`) + normalized `phone` + optional `guardian_email` against `students`.
  - Stores HMAC-SHA256 hash of 6-digit OTP in `portal_otp_challenges` and dispatches via `sendPortalOtpEmail()` (`src/lib/email-gateway.ts` supporting Resend, Brevo, Mailgun, or dev mock mode).
  - Dev-only testing: When `NODE_ENV === "development"`, `EMAIL_GATEWAY=none`, and `ALLOW_DEV_MOCK_OTP=true`, returns `dev_mock_otp` (displayed in a toast by `PortalLoginForm`).
- **Step 2 (`POST /api/portal/auth`):**
  - Atomically increments attempts via `claim_portal_otp_attempt` RPC, verifies constant-time HMAC hash, consumes challenge, and sets `HttpOnly` signed `portal_session` cookie encoding `studentId.expiresAt.tokenVersion`.
- **Revocation (`DELETE /api/portal/auth`):**
  - Increments `students.portal_token_version` so stolen cookies immediately fail `isPortalSessionVersionValid()`, then clears `portal_session`.
- **IDOR Protection:** `/api/portal/data`, `/api/portal/messages`, `/api/portal/siblings`, and portal-mode `/api/exams/admit-cards/generate` ALWAYS derive `studentId` exclusively from the verified `portal_session` cookie and ignore any client-supplied `student_id` query/body param.

---

## 4. Feature Modules: How Everything Works

### 4.1 Public Gateway & Verification
- **Landing Page (`/`):** Server-rendered branding & editable content (`school_info.homepage_content`, `src/config/homepage-content.ts`), published notices, and quick links.
- **Online Admission (`/admission` → `POST /api/admission`):** Validated by `src/lib/admission.ts` & `src/components/landing/admission-form.tsx`. Stores submissions in `admission_applications` with generated reference (`ADM-YYYY-...`). `Group` (`General`/`Science`/`Muzabbid`) is only enabled/required for Dakhil Classes 9 & 10.
  - *Known Gap:* `GET /api/admission` serves applications, but no dedicated Admin UI review/conversion screen exists yet.
- **Public Notices (`/notices`):** Displays published notices (`notices` table where `is_published = true`).
- **Document Verification (`/verify`, `/verify/[serial]` → `/api/verify`):** Calls Postgres RPC `verify_document_by_serial` across receipts (`RCP-*`), salary slips (`SAL-*`), admit cards (`ADM-*`), marksheets (`MR-*`), notices (`NOT-*`), and certificates (`TEST-*`, `TC-*`, `CHAR-*`, `MERIT-*`, `MIG-*`). Displays authentic holder metadata or revoked/unverified status.

### 4.2 Dashboard & Analytics (`/dashboard`)
- **Files:** `src/app/(dashboard)/dashboard/page.tsx`, `src/app/api/dashboard/stats/route.ts`, `src/lib/dashboard/dashboard-service.ts`, `src/components/dashboard/*`.
- **How it works:** Server Component preloads shared promises (`fetchStudentRoster`, `classes`, `notices`, `recentPayments`) and fans out in parallel to `getStudentMetrics`, `getStaffMetrics`, `getAttendanceMetrics`, `getFinanceMetrics`, `getAcademicMetrics`, `getOperationsMetrics`, `getActivityFeed`, and `getAttentionAlerts`.
- **Role Scoping:**
  - `accountant` skips academic queries (`getAcademicMetrics` returns zeros).
  - `class_teacher` scopes roster, attendance, `exam_schedules`, `exam_subject_config` (via `subjects!inner(class_id)`), and `results` (via assigned `student_id`s + `is_published = true` exams) strictly to `class_teacher_assignments`.
  - `exam_controller` skips finance & attendance trend links.

### 4.3 Students, Classes, Subjects, Teachers, Courses & Promotion
- **Students (`/students`, `/students/[studentId]`):**
  - Server-first directory (`src/app/(dashboard)/students/page.tsx`) + client workspace (`_components/students-view.tsx`).
  - Mutations in `src/features/students/` and `/api/students/*` (CRUD, CSV bulk import, roll management, optional subjects).
  - **Gender Resolution Invariant:** Resolve from explicit `students.gender` first (`male`/`female`/`other`); if null, infer ONLY from `sectionName.includes("boy")` or `sectionName.includes("girl")` — **never** match single-letter sections like `"b"` (Class Two Section `B` is an alphabetical section, not Boys). Keep `dashboard-service.ts`, `students/page.tsx`, and `reports/students/page.tsx` identical.
  - Student Profile (`/students/[studentId]`) has 4 tabs (Profile, Academic & Marks, Attendance, Tuition & Fees) + printable CR80 Student ID Card with verification QR.
- **Classes & Sections (`/classes`):** Grade ordering (`Play = -1`, `Nursery = 0`, `One..Ten = 1..10`), class deduplication via `filterDisplayClasses()` (`src/lib/class-normalization.ts`). Roster links to `/students?classId=...` are hidden for `exam_controller`.
- **Subjects (`/subjects`) & Teachers (`/teachers`, `/administration/teachers-rooms` redirect):** Cached via `src/lib/cache/master-data-cache.ts` (`invalidateMasterCache()` after mutations).
- **Parallel Courses (`/courses` → `/api/courses`):** Independent programmes (e.g., Hifz, Spoken English) with enrollment, fee generation, attendance, and course exams. `New course` & `Generate course fees` are restricted to `super_admin`/`admin`.
- **Yearly Promotion (`/promotion` → `/api/promotion/*`):** Atomic Postgres RPCs (`preview_yearly_promotion`, `perform_yearly_promotion`, `undo_yearly_promotion`) with `promotion_logs` and `archived_students`.

### 4.4 Attendance (`/attendance`)
- **Files:** `src/app/(dashboard)/attendance/page.tsx`, `_components/attendance-client.tsx`, `_components/attendance-report-tab.tsx`, `src/lib/attendance/attendance-calculator.ts`, `/api/attendance/*`, `/api/iclock/cdata` (ZKTeco biometric device push).
- **How it works:** Daily roll call (`P` / `A`, saved via `POST /api/attendance/batch` with `class_teacher` scope validation), CSV import, low-attendance notifications, staff attendance, and Monthly Attendance Register (A4 landscape 31-day matrix print).

### 4.5 Examinations, Admit Cards, Marks & Results
- **Examinations Hub (`/exams` → `/api/exams`):** 8 tabs (`Overview`, `Exam terms`, `Subjects & marks`, `Schedule`, `Seat plan`, `Exam duty`, `Paper checking`, `Exam setup` [Rooms & Grading scale]).
  - Automation engine (`src/lib/exams/exam-automation.ts`): auto-fills schedules skipping Fridays, rotates invigilation duties without conflicts (`src/lib/conflict-detector.ts`), balances paper rechecking (`src/lib/exams/paper-recheck.ts`), computes exam duty & paper-checking pay bills using `school_info.exam_duty_rate` and `paper_checking_rate`.
  - Exam Schedule (`/administration/exam-schedule` redirects to `/exams?tab=schedule`) is rendered by `ExamScheduleWorkspace.tsx`. Print dynamically scales `table-layout: fixed` fonts/padding when dates ≥ 8 and ≥ 11 so up to 15+ dates fit A4 landscape cleanly.
- **Admit Cards & Fee-Gating (`/admit-cards` → `/api/exams/admit-cards/*`):**
  - Core engine: `src/lib/exams/admit-card-eligibility.ts` & `src/lib/exams/admit-card-server.ts`.
  - **Workflow:** A student is eligible to print an Admit Card for an exam ONLY if:
    1. Their exam fee for that exam is **Paid** (`tuition_payments`), OR
    2. A **Super Admin** has approved a row in `admit_card_override_requests` (`status = 'approved'`).
  - `admin` / `exam_controller` can submit override requests (`POST /api/exams/admit-cards/overrides`), which create `status = 'pending'`. Only `super_admin` can approve/reject (`PATCH /api/exams/admit-cards/overrides/[id]`).
  - `POST /api/exams/admit-cards/generate` enforces eligibility for both staff AND Guardian Portal callers (`403 EXAM_FEE_UNPAID` if blocked) and returns single or 2-up A4 portrait ornate Admit Card HTML with verification QR and exam routine.
- **Marks Entry (`/marks` → `/api/marks`, `/api/marks/batch`):**
  - Supports standalone exams (e.g., `1st MCT` with `full_marks = 20`) AND combined `MCT + Semester` paired entry (`20 + 80 = 100`), plus optional CQ/MCQ/Practical component breakdown.
  - Per-exam `full_marks` & `pass_marks` come from `exam_subject_config` (falling back to `subjects`).
- **Results, Grading & Publishing (`/results`, `/results/[resultId]`, `/results/publish`, `/reports/results`):**
  - **Calculator (`src/lib/academic-calculator.ts`):** Handles Bangladesh grading scale (`A+ = 5.00` down to `F = 0.00`), 4th optional subject bonus (`GP > 2.0` adds `GP - 2.0`, capped at `5.00`), Board Standard paired papers (`school_info.board_subject_pairs` — e.g., Bangla 1st + 2nd Paper = 200 full / 66 pass, with CQ/MCQ/Practical pass thresholds), and 4-tier merit ranking (`sortAndRankStudentResults`).
  - **Publishing (`/results/publish` → `/api/results/publish`):** Toggles `exams.is_published`. **Unpublished exams are strictly hidden from Guardian Portal** (enforced in `/api/portal/data`).
  - **Analytics (`/reports/results`):** Powered by `src/features/reports/analytics/results-analytics-engine.ts` and printable via `src/lib/results-report-template.ts`. Unassessed students (`totalSubjectsAssessed === 0`) display `"Not assessed"`.

### 4.6 Finance, Tuition, Payroll, Wallets & Reports (`/finance/*`)
- **Overview (`/finance`):** Server query `src/features/finance/queries.ts` → `FinanceDashboardView` (`src/components/finance/finance-dashboard-view.tsx`) + `WalletBalancesWidget` (5-wallet balance & transfer via `/api/finance/wallets`).
- **Fee Structures (`/finance/fee-structure` → `/api/finance/fee-structure`):** Class-wise rates (`tuition`, `semester_exam`, `mct_exam`, `admission`, `session`, `hostel`, `transport`, `sports`). Editable by `super_admin`/`admin`; read-only for `accountant` (`Actions` column hidden).
- **Fee Collection (`/finance/tuition/collect` → `POST /api/finance/tuition/collect`):**
  - Supports single-head or multi-head (`fee_type: "multiple"` with `fee_details` JSON array) payments, discounts, fines, partials, and idempotency (`src/lib/payment/idempotency.ts`).
  - Atomically inserts `tuition_payments`, synchronized `income_entries` (`reference_type = 'tuition_payment'`), and `payment_orders` (with compensating rollback or `collect_tuition_atomic` RPC).
  - Voiding uses `POST /api/finance/tuition/void` (`void_tuition_payment_atomic` RPC). Always filter out void payments via `isPaymentVoid()` (`src/lib/finance-utils.ts`).
  - Due calculation lives in `src/lib/finance/due-calculator.ts` (`computeStudentPaymentSummary`, `getReceiptAmountForMonth`).
- **Online Payments (`/api/finance/payment/*`):** Gateway manager (`src/lib/payment/gateway-manager.ts`) supporting `bkash`, `sslcommerz`, and dev-only `mock-sandbox`, with strict state machine (`state-machine.ts`), webhook deduplication (`payment_webhook_events`), reconciliation, and atomic refunds (`process_payment_refund_atomic`).
- **Overdue Dues (`/finance/tuition/overdue` → `/api/finance/tuition/overdue`):** Always settles loading state inside `finally` with AbortController timeout handling; includes SMS reminders and printable Overdue Register.
- **Payroll (`/finance/payroll` → `/api/finance/salary/*`, `/api/finance/staff-salary/pay`):** Atomic teacher/staff disbursement (`disburse_teacher_salary_atomic`, `disburse_staff_salary_atomic`), void/repay support, and printable Salary Slips with QR verification.
- **Income & Expense Ledger (`/finance/ledger` → `/api/finance/income`, `/api/finance/expense`):** Unified `LedgerTransactionWorkspace` with printable vouchers.
- **Daily Cash Closing (`/finance/daily-closing` → `/api/finance/daily-closing`):** Reconciles Dhaka-day collections, expenses, payroll, physical BDT note denominations, and closing sign-off (`daily_cash_closings`).
- **Monthly & Yearly Financial Reports (`/finance/report/monthly`, `/finance/report/yearly`):**
  - **Multi-Head Income Decomposition:** `GET /api/finance/report/monthly` inspects `income_entries` linked to `tuition_payments` (`reference_type = 'tuition_payment'`). When `fee_type === 'multiple'` (or `category === 'other'`), it proportionally splits `amount` across `tuition_payments.fee_details` heads (`tuition`, `exam`, `session`, etc.) so Income Breakdown matches the Tuition KPI card.

### 4.7 Administration, Notices, Messages & Certificates
- **Class Routine (`/administration/routine` & `/settings`):** Period grid, teacher/room conflict detector (`src/lib/conflict-detector.ts`), day copy, and A4 landscape printable routine.
- **Office Staff (`/administration/staff`), Teacher Shifts & Leaves (`/administration/teacher-shift` → `create_leave_request_with_proxies` RPC), Academic Calendar (`/administration/calendar`).**
- **Notice Board (`/administration/notice` → `/api/administration/notice`):** Audience targeting (`all`, `students`, `teachers`, `guardians`), priority (`normal`, `high`, `urgent`), printable official memo with QR code.
- **Messages (`/administration/messages` → `/api/administration/messages/*`):** 5 tabs (Compose Broadcast with SIM SMS / WhatsApp / Gateway SMS, Due Reminders, Attendance & Exam Alerts, Guardian Conversations syncing with `message_threads` + `thread_messages`, Delivery Logs). SMS gateway abstraction in `src/lib/sms-gateway.ts` (`bulksmsbd`, `sslwireless`, `greenweb`, `none`).
- **Certificates (`/certificates` → `/api/certificates/*`):** Issues Testimonial, Character, Transfer (TC), Migration, and Merit certificates (`src/lib/certificates-merit-engine.ts`).
  - **Immutability Invariant:** `issued_certificates` blocks SQL `DELETE` via DB policy/trigger (`42501`). Revocation MUST set `revoked_at` and `revoke_reason` via `/api/certificates/cancel`.

### 4.8 Settings & Audit (`/settings/*`)
- `/settings`: School profile, Homepage CMS, Academic & Board evaluation rules, Exam duty/paper-checking rates, Google Sheets sync (`src/lib/google-sheets.ts`), Appearance theme/fonts, Access & security.
- `/settings/users`: `super_admin` only (`/api/users`). Self-delete protected.
- `/settings/permissions`: Module permission matrix (`super_admin` editable, `admin` read-only; `/api/rbac/roles`).
- `/settings/activity-log`: Audit feed (`/api/activity-log`).

---

## 5. Print & PDF Architecture (Critical Reference)

Every printable document follows this exact pipeline:
```text
Template Builder (HTML string with @page + print-color-adjust: exact)
  → printHtml(html, { title, landscape })            [src/lib/print-utils.ts → src/lib/utils.ts]
  → dispatchPrintPreview()                           [src/lib/print-preview-bus.ts]
  → GlobalPrintPreviewHost                           [src/components/print/global-print-preview-host.tsx]
  → PrintPreviewModal (<iframe srcDoc={sanitized} sandbox="" />)
  → User clicks "Print" → printHtmlDirectly(sanitizedHtml) (hidden iframe window.print())
```

### Key Print Files
| File | Responsibility |
|---|---|
| `src/components/print/print-preview-modal.tsx` | Sandboxed preview dialog (`max-w-5xl` portrait; `max-w-[min(98vw,1220px)]` landscape), strips `<script>`/event handlers, injects `<base>` & Google Sans font, applies table density CSS. |
| `src/lib/print-preview-bus.ts` | Pub/sub event bus, `inferPrintLandscape()`, and `inferPrintTitle()` (decodes HTML entities like `&amp;`). |
| `src/lib/print/core.ts` | **Master inline CSS bundle** injected into `wrapInPrintHtml()`, plus `renderFullHeader`, `renderCompactHeader`, `renderDocTitle`, `renderSignatureBlocks`, `renderDocFooter`, `renderWatermark` (sanitizes `logo_url`), `renderQrSvg` (synchronous inline SVG QR). |
| `src/styles/print-docs.css` | App-level print CSS stylesheet mirror. |
| `src/lib/print/templates/academic-docs.ts` | Testimonials, TC, Admit Cards (single & 2-up), CR80 Student ID Cards, Marksheets (single & bulk), Tabulation Sheets. |
| `src/lib/print/templates/certificate-classic.ts` | Ornate A4 landscape serif certificates (Merit, Testimonial, Character, Migration, TC). |
| `src/lib/print/templates/finance-docs.ts` | Payment Receipts (A4 standard, Dual Copy, 80mm POS), Salary Slips, Overdue Register, Daily Cash Closing, Monthly & Yearly Financial Reports, Ledger Vouchers. |
| `src/lib/print/templates/seat-plan-visual.ts` | Visual exam room seat allocation charts. |
| `src/lib/results-report-template.ts` | Student failure breakdown, subject analytics, grade distribution & comprehensive result reports. |
| `src/lib/portal/print-templates.ts` | Guardian Portal receipt, marksheet, class routine & exam routine print wrappers. |
| `src/lib/print/currency-to-words.ts` | English `amountInWords()` (handles Lakh, Crore, Poisha, Zero, Negative — strictly English). |
| `src/lib/document-codes.ts` | Non-sequential verification serial generator (`RCP`, `SAL`, `ADM`, `MR`, `NOT`, `TEST`, `TC`, `EXS`, `DTB`, `DCL`, `MFS`, `AFS`, `OVR`). |

> **CRITICAL PRINT GOTCHA:** `wrapInPrintHtml()` in `src/lib/print/core.ts` embeds its own inline CSS string into the sandboxed iframe `srcdoc`. If you edit a `.pd-*` rule (like `.pd-ac-sigs` or `.pd-ac-qr-card`), you **MUST update BOTH `src/lib/print/core.ts` AND `src/styles/print-docs.css`** so standalone `srcdoc` previews and in-app previews stay 100% in sync.

---

## 6. Database Schema & Atomic RPC Summary

- **Core Academic:** `school_info`, `classes`, `sections`, `subjects`, `students`, `teachers`, `staffs`, `rooms`, `class_teacher_assignments`, `promotion_logs`, `archived_students`, `courses` (+ enrollments/exams).
- **Attendance & Routine:** `attendance_records`, `class_routines`, `routine_settings`, `teacher_shifts`, `leave_requests`, `proxy_assignments`.
- **Examinations:** `exams`, `grading_rules`, `exam_subject_config`, `exam_schedules`, `exam_routine_configs`, `exam_seat_plans`, `exam_duties`, `exam_paper_distributions`, `admit_card_override_requests`, `marks`, `results`, `final_results`, `final_result_details`.
- **Finance:** `fee_structure`, `fee_settings`, `tuition_payments`, `payment_orders`, `payment_idempotency_keys`, `payment_refunds`, `payment_webhook_events`, `income_entries`, `expense_entries`, `daily_cash_closings`, `salary_payments`, `staff_salary_configs`, `staff_salary_payments`, `finance_audit_logs`, `student_ledger`.
- **Communication, Portal & Documents:** `notices`, `admission_applications`, `portal_otp_challenges`, `message_threads`, `thread_messages`, `issued_certificates`, `document_sequences`, `profiles`.
- **Key Atomic Postgres RPCs:** `collect_tuition_atomic`, `void_tuition_payment_atomic`, `process_payment_refund_atomic`, `disburse_teacher_salary_atomic`, `disburse_staff_salary_atomic`, `create_leave_request_with_proxies`, `preview_yearly_promotion`, `perform_yearly_promotion`, `undo_yearly_promotion`, `verify_document_by_serial`, `next_document_number`, `claim_portal_otp_attempt`.

---

## 7. Playbooks: Adding or Modifying Features

### A. Adding a New Dashboard Page & API Endpoint
1. **Terminology & Nav:** Add the route title/category to `ROUTE_TERMINOLOGY` in `src/config/terminology.ts` and add its sidebar link to `src/config/navigation.ts`.
2. **RBAC:** Add the route prefix and allowed roles to `ROUTE_ACCESS` in `src/lib/rbac.ts` (and `PROTECTED_PREFIXES` in `src/proxy.ts` if it is a new top-level prefix).
3. **API Route (`src/app/api/<feature>/route.ts`):**
   - Set `export const dynamic = "force-dynamic";`.
   - Call `requireRole([...])` at the top; if `class_teacher` is allowed, enforce `getAssignedClasses()`.
   - Validate input with Zod (`src/lib/schemas/api.ts`), validate UUIDs with `isUuid()`, and wrap errors with `sanitizeApiError()`.
4. **UI Page (`src/app/(dashboard)/<feature>/page.tsx`):**
   - Use `PageHeader`, `SURFACE_CARD` / `Card` (`rounded-2xl`), semantic tokens from `DESIGN.md`, native `<button type="button">`, and `DialogDescription` inside every Radix `Dialog`/`Drawer`.
   - Gate role-specific action buttons/links with `useUserRole()` + `canAccessRoute()`.
   - Always resolve loading states inside `finally` blocks.

### B. Adding or Updating a Printable Document
1. Build HTML using helpers from `src/lib/print/core.ts` (`wrapInPrintHtml`, `renderCompactHeader`/`renderFullHeader`, `renderDocTitle`, `renderSignatureBlocks`, `renderDocFooter`, `renderQrSvg`).
2. Escape all dynamic text with `escapeHtml()`; format money with `formatTaka()` / `formatZeroSafeSignedTaka()` and `amountInWords()` (zero `U+09F3` currency symbol, zero Bengali UI labels).
3. Set explicit `@page` size/margin and `print-color-adjust: exact !important`. For wide tables (> 8 columns), use `orientation: "landscape"` + `table-layout: fixed; width: 100%` so it fits `1032px` (`273mm`) A4 landscape printable width with `0px` horizontal overflow.
4. Dispatch via `printHtml(html, { title, landscape })` — never `window.open()` or raw `window.print()`.
5. If adding/changing `.pd-*` styles, update **both** `src/lib/print/core.ts` and `src/styles/print-docs.css`.

### C. Modifying Finance, Exams, or Guardian Portal
- **Finance:** Use `roundCurrency()` for all math, filter void records with `isPaymentVoid()`, keep `tuition_payments` ↔ `income_entries` synchronized, and verify multi-head receipts (`fee_type: "multiple"`) decompose cleanly in monthly/yearly reports.
- **Exams/Marks/Results:** Always read `full_marks` and `pass_marks` from `exam_subject_config` / `subjects`, preserve Board Standard paired-paper logic in `academic-calculator.ts`, and never expose unpublished exam marks to `/api/portal/data`.
- **Guardian Portal:** Never accept `student_id` from request params for authorization — always read from `verifyPortalSessionPayload()` + `isPortalSessionVersionValid()`. Remember the DB column for student address is `students.address` (and `permanent_address`), not `present_address`.

---

## 8. Mandatory Verification Gates Before Shipping

Run all 5 commands from the project root and confirm **0 errors and 0 warnings**:
```powershell
npm run type-check   # TypeScript strict check (tsc --noEmit)
npm run lint         # ESLint (0 errors, 0 warnings)
npm test             # 40 unit & integration suites (finance, calculator, board rules, exams)
npm run test:e2e     # 103 opaque-box E2E tests (security, RBAC/IDOR, English policy, print, Dhaka TZ)
npm run build        # Full Next.js production webpack build
```
For Cloudflare Workers deployment: `npm run deploy:cf`.

# School Management ERP

A modern, production-grade **School Management & Institutional ERP** platform built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, **Framer Motion**, and **Supabase (PostgreSQL + RLS Auth)**.

---

## Core Modules

### 1. Executive Dashboard & Analytics
- **Real-Time KPI Metrics**: Active students, teaching faculty, daily attendance rate, and financial collection totals.
- **Class Distribution & Alerts**: Clickable class-by-class enrollment breakdowns, low-attendance warnings, and upcoming exam notices.
- **Role-Scoped Views**: Automatically tailored dashboards for `super_admin`, `admin`, `exam_controller`, `class_teacher`, and `accountant`.

### 2. Academic & Student Operations
- **Student Directory**: Class and section filtering (with All-Sections support), instant search, numeric roll sorting, CSV/sheet bulk import, and individual student profile sheets.
- **Classes, Subjects & Promotion**: Grade hierarchy (`classes`, `sections`, `subjects`) and automated year-end student promotion with preview and undo support.
- **Official Printable Documents**: 100% Sans-Serif A4/ID/receipt layouts for Marksheets, Tabulation Sheets, Admit Cards, Transfer Certificates, Testimonials, ID Cards, Admission Forms, and Fee Receipts with verification QR serials (`/verify/[serial]`).

### 3. Examination & Results Engine
- **Exam Control Center**: Exam terms & weights, subject mark configurations, grading scale rules, room capacities, seat plan generation, invigilation duties, and paper checking evaluation.
- **Marks Tabulation**: Inline keyboard-friendly marks entry grid, CSV/batch upload API, and Board Standard evaluation support.
- **Result Publication & Analytics**: One-click publish state, Grade/GPA distribution analytics, borderline radar, component gap analysis, and section benchmarks.

### 4. Finance, Payroll & Daily Closing
- **Fee Structures & Tuition Collection**: Class-based fee setups, cash/online tuition collection, void/audit logs, and overdue reminders.
- **Online Payments**: Gateway integrations (`bKash`, `SSLCommerz`, and Sandbox) with idempotency locks, HMAC webhook validation, refunds, and reconciliation.
- **Staff Payroll & Ledger**: Teacher and staff salary configuration, printable payslips, income/expense registers, and daily cash closing reconciliation.

### 5. Attendance, Timetable & Portal
- **Daily Roll Call & Monthly Grid**: Fast single-day attendance roll call alongside monthly matrix editing and CSV import/reporting.
- **Administration**: Class routine builder with conflict detection, exam schedules, teacher shifts, staff directory, and institutional notices.
- **Student & Guardian Portal (`/portal`)**: Self-service portal for published results, online fee payments, notices, and class routines using HMAC-signed portal sessions.

---

## Project Architecture

```text
sm-main/
├── public/
│   └── templates/                  # CSV import templates
├── src/
│   ├── app/
│   │   ├── (auth)/                 # Login, Forgot Password, Reset Password
│   │   ├── (dashboard)/            # Authenticated Staff & Admin ERP routes
│   │   │   ├── administration/     # Routine, Exam schedule, Notice, Staff, Shifts, Rooms
│   │   │   ├── attendance/         # Daily roll call, monthly register, import, reports
│   │   │   ├── classes/            # Classes & sections
│   │   │   ├── dashboard/          # Executive overview
│   │   │   ├── exams/              # Exam workspace, seat plans, paper checking, duties
│   │   │   ├── finance/            # Tuition, fee structure, payroll, ledger, closing
│   │   │   ├── marks/              # Subject marks entry
│   │   │   ├── promotion/          # Year-end promotion engine
│   │   │   ├── reports/            # Academic, finance, and demographic reports
│   │   │   ├── results/            # Result publication & marksheets
│   │   │   ├── settings/           # Institution profile, RBAC permissions, users
│   │   │   ├── students/           # Student directory & profiles
│   │   │   └── subjects/           # Curriculum subjects
│   │   ├── api/                    # RBAC-protected REST endpoints
│   │   ├── auth/                   # Auth OAuth callback
│   │   ├── portal/                 # Student & Guardian self-service portal
│   │   └── verify/[serial]/        # Public certificate & document verification
│   ├── components/
│   │   ├── auth/                   # Split-screen authentication shell & SVG canvas
│   │   ├── dashboard/              # Bento KPI cards, charts, quick actions
│   │   ├── feedback/               # Error boundaries & skeletons
│   │   ├── finance/                # Print receipts, slips, payroll & ledger views
│   │   ├── layout/                 # Header, sidebar, bottom nav, command palette
│   │   ├── motion/                 # Framer Motion primitives (GPU-only, reduced-motion safe)
│   │   ├── providers/              # TanStack React Query provider
│   │   ├── staff/                  # Staff profile sheets
│   │   ├── students/               # Student profile sheets
│   │   ├── teachers/               # Faculty profile sheets
│   │   └── ui/                     # Standardized Radix + Tailwind primitives
│   ├── config/                     # Navigation & role configuration
│   ├── features/                   # Active domain queries, analytics & student actions
│   ├── lib/                        # Calculators, print templates, class normalization, Supabase clients
│   ├── styles/                     # Tailwind v4 design tokens & print stylesheet
│   └── types/                      # Shared domain TypeScript interfaces
├── supabase/
│   ├── migrations/                 # 32 ordered PostgreSQL migrations (Schema, RLS, RPCs, Indexes)
│   └── seed.sql                    # Sample seed script
└── tests/                          # Automated unit, integration, security & E2E test suites
```

---

## Local Setup

### 1. Prerequisites
- **Node.js**: `v22.0.0` or higher
- **Supabase Project**

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure `.env.local`
Copy `.env.example` to `.env.local` and configure the required values:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
PORTAL_SESSION_SECRET=your-32-char-random-secret-key
CRON_SECRET=your-cron-secret
GOOGLE_SHEETS_API_KEY=
PAYMENT_MOCK_ENABLED=false
SMS_GATEWAY=none
```

### 4. Apply Database Migrations
Run the SQL migrations in `supabase/migrations/` sequentially in the Supabase SQL Editor.

### 5. Run & Verify
```bash
npm run dev
npm run type-check
npm run lint
npm test
npm run test:e2e
npm run build
```

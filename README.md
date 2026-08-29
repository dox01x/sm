# 🏫 EduPulse — Comprehensive School Result & ERP Management System

A production-ready, full-featured **School Management & Result Processing ERP** built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS 4**, and **Supabase (PostgreSQL + RLS Auth)**. Designed for modern educational institutions, high schools, madrasahs, and academies.

---

## 🌟 Key Highlights & Modules

### 1. 📊 Executive Dashboard & Real-Time Analytics
- **Live KPI Metrics**: Total students, active teachers, staff members, total revenue, monthly collection, and pending dues.
- **Attendance Insights**: Visual attendance charts (Present, Absent, Late), day-over-day trends, and unrecorded attendance guards.
- **Financial Health**: Real-time breakdown of cash vs. online gateway collections, monthly income/expense flow, and net balance.

### 2. 🎓 Academic & Student Management
- **Student Roster**: Filterable and searchable student directory with pagination and advanced search.
- **Student Profiles**: Comprehensive student details including admission roll, guardian contacts, residence type (*Residential / Non-Residential / Day Care*), full address with Bangladesh Geo-Data (*Division, District, Upazila*).
- **Classes & Sections**: Hierarchical curriculum structure (Classes, Sections, Subjects).
- **Student Promotion Engine**: Automated year-end student promotion across classes based on final academic performance and GPA thresholds.

### 3. 📝 Examination & Evaluation Engine
- **Exam Configuration**: Flexible exam cycles (1st Term, 2nd Term, Final, Test Exam) with custom weightages.
- **Grading Scale Rules**: Bangladeshi standard 7-tier GPA system (A+, A, A-, B, C, D, F) with customizable grade points and marks ranges.
- **Marks Tabulation**: Rapid marks entry grid with instant autosave, CSV/Excel batch upload, and real-time GPA recalculation.
- **Seat Plan Generator**: Automated exam seat plan generator with room matrix assignment, roll ordering, and printable desk cards.
- **Paper Checking & Duty Allocation**: Distribute exam papers to teachers with customizable checking rates, rechecking workflow, and oral exam bill calculation.
- **Result Publication & Marksheets**: Single-click result publication toggle, interactive student report cards, grade distribution analytics, and batch PDF/Print output.

### 4. 💰 School Finance & Accounting
- **Fee Structures**: Configure custom fee items (Monthly Tuition, Admission Fee, Exam Fee, Lab Fee, Sports, Session Charge) per class.
- **Fee Collection**: Real-time student fee collection with cash and online payment gateway support (bKash, SSLCommerz).
- **Payment Receipts**: Instant, beautiful, print-ready 2-copy cash receipts (School Copy + Student Copy) using non-blocking hidden iframe printing.
- **Outstanding Dues Ledger**: One-click tracking of overdue student fees with class-wise filtering and payment reminders.
- **Payroll & Staff Salary**: Automated salary generation, allowances, deductions, and payment vouchers for teaching and non-teaching staff.
- **Expense & Income Registers**: Categorized daily expense logging with receipt attachments and recurring income tracking.
- **Daily Cash Closing**: End-of-day register closing with physical cash vs. system totals reconciliation and supervisor lock.
- **Financial Reports**: Monthly and annual P&L summaries, collection comparisons, and exportable ledger sheets.

### 5. 📅 Attendance, Timetable & Routine
- **Daily Attendance**: Class and section-wise attendance recording with one-click bulk marking.
- **QR / Barcode Attendance**: Camera-based and scanner-based instant attendance marking.
- **Class Timetable Generator**: Routine creation with automatic teacher overlap and room conflict detection.
- **Teacher Shifts & Duty**: Manage teacher shifts (Morning / Day) and special exam invigilation duties.

### 6. 📱 Student & Guardian Self-Service Portal
- **Lightweight Auth**: Fast, secure mobile number + student roll / PIN access signed with HMAC portal session tokens.
- **Live Marksheet View**: Guardians can view published semester results, letter grades, and GPA transcripts.
- **Online Fee Payment**: Guardians can check pending dues and pay securely online via bKash / SSLCommerz.
- **Notices & Routines**: Direct access to school announcements and weekly class routines.

### 7. 📲 SMS Gateway Integration
- Support for multiple SMS providers: **BulkSMS BD**, **SSL Wireless**, **Greenweb**.
- Automated SMS dispatch on:
  - Tuition fee payment confirmation
  - Monthly attendance alerts
  - Exam result publication notice
  - General institutional notices

### 8. 🛡️ Enterprise Security & RBAC
- **6 Built-in Roles**:
  - `super_admin`: Full infrastructure & institutional authority
  - `admin`: Academic and operations manager
  - `exam_controller`: Exam schedules, marks approval, result publishing
  - `class_teacher`: Scoped student records, attendance, assigned subject marks
  - `accountant`: Tuition collection, payroll, income/expense records
  - `viewer`: Read-only access to published reports
- **Row-Level Security (RLS)**: Fine-grained PostgreSQL RLS policies in Supabase guaranteeing absolute data isolation.
- **Payment Security Hardening**: Idempotency keys, HMAC webhook signature verification, anti-replay defense, IDOR / BOLA protection, and audit logs.

---

## 🏗️ Project Architecture & Directory Layout

```
school-result-system/
├── public/                     # Static assets, logos, templates
├── src/
│   ├── app/                    # Next.js App Router (16.x)
│   │   ├── (auth)/             # Authentication routes (Login, Register, Callback)
│   │   ├── (dashboard)/        # Admin & Staff ERP portal routes
│   │   │   ├── administration/ # Routine, Teacher shifts, Staff, Notices, Exam schedule
│   │   │   ├── attendance/     # Attendance register & QR scanning
│   │   │   ├── classes/        # Class & Section management
│   │   │   ├── dashboard/      # Executive analytics dashboard
│   │   │   ├── exam-configuration/ # Grading rules, subjects, components
│   │   │   ├── exams/          # Exam cycles, Seat plan, Paper checking, Duty
│   │   │   ├── finance/        # Tuition, Fees, Payroll, Expenses, Invoices, Closing
│   │   │   ├── marks/          # Marks entry & tabulation
│   │   │   ├── promotion/      # Student promotion engine
│   │   │   ├── reports/        # Academic & demographic reports
│   │   │   ├── results/        # Results & marksheets
│   │   │   ├── settings/       # School profile, RBAC permissions, User management
│   │   │   └── subjects/       # Subject definitions
│   │   ├── api/                # Secure REST API endpoints (RBAC protected)
│   │   └── portal/             # Student/Guardian self-service portal
│   ├── components/             # Reusable UI & Feature components
│   │   ├── common/             # Tables, modals, stat cards, search bars
│   │   ├── dashboard/          # KPI cards, charts, summaries
│   │   ├── feedback/           # Skeletons, alerts, loading states
│   │   ├── finance/            # Printable receipts, fee forms
│   │   ├── layout/             # Sidebar, Header, NavConfig
│   │   ├── staff/              # Staff management sheets
│   │   ├── students/           # Student profile & edit sheets
│   │   ├── teachers/           # Faculty profile sheets
│   │   └── ui/                 # Radix UI + Tailwind Design System
│   ├── config/                 # App-wide navigation & menu configurations
│   ├── features/               # Domain-specific logic & server mutations
│   ├── lib/                    # Core engines & utilities
│   │   ├── academic-calculator.ts # GPA, rank, and final result calculator
│   │   ├── api-auth.ts         # Server-side RBAC session guards
│   │   ├── conflict-detector.ts # Routine overlap checker
│   │   ├── database.types.ts   # Supabase generated database types
│   │   ├── finance-utils.ts    # Currency, calculation, and invoice formatters
│   │   ├── geo-data.ts         # Bangladesh Geo-data (Divisions, Districts, Upazilas)
│   │   ├── payment/            # Payment state machine, idempotency, gateway adapters
│   │   ├── portal-session.ts   # Guardian portal JWT/HMAC session management
│   │   ├── print-utils.ts      # Hidden iframe print engine
│   │   ├── rbac.ts             # Role-based access control matrix
│   │   ├── sms-gateway.ts      # Multi-gateway SMS dispatcher
│   │   ├── supabase/           # Client, Server, and Middleware clients
│   │   └── utils.ts            # Common utility functions
│   └── types/                  # Centralized TypeScript interface definitions
├── supabase/
│   ├── migrations/             # 17 ordered SQL migrations (Schema, RLS, Functions)
│   └── seed.sql                # Initial development seed data
└── tests/                      # Automated test suite (Unit, Integration, Security, E2E)
```

---

## ⚙️ Quick Start & Local Setup

### 1. Prerequisites
- **Node.js**: `v20.0.0` or higher (v22 recommended)
- **Package Manager**: `npm`
- **Database**: Free or Pro instance at [Supabase](https://supabase.com)

### 2. Clone and Install
```bash
git clone <repository-url>
cd school-result-system
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

Fill in your configuration:
```env
# Supabase Configuration (Required)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Portal Auth Secret (Required for production student/guardian portal)
PORTAL_SESSION_SECRET=your-32-char-random-secret-key

# Payment Gateways (Optional)
PAYMENT_MOCK_ENABLED=true

# SMS Gateway (Optional: bulksmsbd | sslwireless | greenweb | none)
SMS_GATEWAY=none
SMS_API_KEY=your-sms-api-key
SMS_SENDER_ID=SchoolERP

# Local Auth Bypass (Dev only)
AUTH_DISABLED=false
```

### 4. Database Setup (Supabase)
Apply all database migrations in `supabase/migrations/` sequentially or run them in your Supabase SQL Editor:
1. `20260101000000_initial_schema.sql` (Full core schema)
2. `20260102000000_rbac_migration.sql` through `20260117000000_oral_bill_settings.sql`
3. Optional: Run `supabase/seed.sql` to populate sample classes, sections, and subjects.

### 5. Run the Application
```bash
# Start Next.js Development Server
npm run dev

# Open http://localhost:3000 in your browser
```

---

## 🧪 Testing & Quality Assurance

The codebase includes an enterprise test suite covering unit math, integration flows, security attacks, and E2E payment lifecycle scenarios.

```bash
# Run all automated test suites (15 suites)
npm test

# Run TypeScript type-checking
npm run type-check

# Run ESLint analysis
npm run lint
```

---

## 🚀 Deployment

### Cloudflare Pages (OpenNext)
This project is configured with `@opennextjs/cloudflare` for lightning-fast edge delivery:
```bash
# Build Cloudflare bundle
npm run build:cf

# Deploy to Cloudflare Pages
npm run deploy:cf
```

### Vercel / Standard Node.js Server
```bash
# Production build with Webpack
npm run build

# Start production server
npm run start
```

---

## 📄 License & Maintainer

Maintained with ❤️ for modern educational institutions.

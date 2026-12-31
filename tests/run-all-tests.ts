/**
 * Master Payment & Finance Automated Test Runner
 */
if (!process.env.NODE_ENV) {
  (process.env as Record<string, string | undefined>).NODE_ENV = "test";
}

console.log("==============================================================================");
console.log("🏫 SCHOOL MANAGEMENT — AUTOMATED AUDIT & TEST SUITE");
console.log("==============================================================================\n");

async function runAll() {
  const start = Date.now();
  let passed = 0;
  let failed = 0;

  const testSuites = [
    { name: "Payment Calculator & Math Unit Tests", path: "./unit/payment-calculator.test.ts" },
    { name: "Payment State Machine Unit Tests", path: "./unit/payment-state-machine.test.ts" },
    { name: "Payment Error Mapping Unit Tests", path: "./unit/payment-error-mapping.test.ts" },
    { name: "Payment Lifecycle & Gateway Integration Tests", path: "./integration/payment-flow.test.ts" },
    { name: "Idempotency & Deduplication Integration Tests", path: "./integration/payment-idempotency.test.ts" },
    { name: "Webhook & IPN Verification Integration Tests", path: "./integration/payment-webhook.test.ts" },
    { name: "Payment Refunds & Cumulative Limits Integration Tests", path: "./integration/payment-refund.test.ts" },
    { name: "Payment Security, Anti-Tampering & BOLA Tests", path: "./security/payment-security.test.ts" },
    { name: "10 End-to-End Production Scenarios Tests", path: "./integration/payment-production-scenarios.test.ts" },
    { name: "Academic Calculator Tests", path: "./unit/academic-calculator.test.ts" },
    { name: "Board Standard Grading & Pair Calculation Unit Tests", path: "./unit/board-grading-calculator.test.ts" },
    { name: "12 Comprehensive Academic Audit Scenarios", path: "./unit/academic-12-scenarios.test.ts" },
    { name: "Publish Results Validation Unit Tests", path: "./unit/publish-results.test.ts" },
    { name: "Guardian & Student Portal Auth & Scoping Tests", path: "./integration/portal-auth.test.ts" },
    { name: "Geo Address Parser & Formatter Unit Tests", path: "./unit/geo-address.test.ts" },
    { name: "Dashboard Calculator & Safe Math Unit Tests", path: "./unit/dashboard-calculator.test.ts" },
    { name: "Dashboard RBAC, Aggregators & Data Scoping Integration Tests", path: "./integration/dashboard-api.test.ts" },
    { name: "Comprehensive End-to-End Feature & Logic Audit", path: "./comprehensive-audit.ts" },
    { name: "QA Edge-Case Bugfixes & Normalization Tests", path: "./unit/qa-bugfixes.test.ts" },
    { name: "Hardening & Regression Unit Tests", path: "./unit/hardening-regression.test.ts" },
    { name: "Class Normalization, Deduplication & Roll Ordering Unit Tests", path: "./unit/class-normalization.test.ts" },
    { name: "Typography & Print Font Regression Unit Tests", path: "./unit/typography-and-print-font.test.ts" },
    { name: "M1 Security, RBAC & Validation Hardening Unit Tests", path: "./unit/m1-security-hardening.test.ts" },
    { name: "Visual 2D/3D Seat Plan & Anti-Cheating Unit Tests", path: "./unit/seat-plan-visual.test.ts" },
    { name: "Full Production Audit Regression Suite", path: "./unit/full-audit-regressions.test.ts" },
    { name: "Security (Email OTP + Turnstile) & 3-Mode Bilingual Print Tests", path: "./unit/security-otp-turnstile-i18n.test.ts" },
    { name: "Live Audit (2026-12) Regression Suite", path: "./unit/live-audit-2026-12.test.ts" },
    { name: "Production Readiness Audit Regression Suite (M5)", path: "./unit/production-readiness-audit.test.ts" },
    { name: "Paper Recheck Accounting & Policy Unit Tests", path: "./unit/paper-recheck.test.ts" },
    { name: "Site Appearance (Themes, Fonts & Super Admin RBAC) Unit Tests", path: "./unit/site-appearance.test.ts" },
    { name: "Site-Wide Heading & Card Surface Hierarchy Unit Tests", path: "./unit/site-hierarchy.test.ts" },
    { name: "Deep Security Audit (2026-12) Regression Suite", path: "./unit/deep-security-audit-2026-12.test.ts" },
    { name: "Random Mixed-Alphanumeric Serial, Reference & QR Code Unit Tests", path: "./unit/random-document-codes.test.ts" },
    { name: "Database-Driven Homepage & Zero-Hardcode Unit Tests", path: "./unit/homepage-db-driven.test.ts" },
    { name: "Combined MCT + Semester Excel Marks Sheet Unit Tests", path: "./unit/marks-sheet-utils.test.ts" },
    { name: "Sidebar Navigation, Route Guards & Dead-Code Regression Tests", path: "./unit/sidebar-navigation.test.ts" },
    { name: "Student Status & Real-World Bugfix Regression Tests", path: "./unit/student-status-and-bugs.test.ts" },
    { name: "Payroll Audit & Validation Regression Tests", path: "./unit/payroll-audit.test.ts" },
    { name: "Examinations Phase 1 Audit & Data-Integrity Regression Tests", path: "./unit/examinations-phase1-audit.test.ts" },
    { name: "Examinations Automation Engine Unit Tests", path: "./unit/exam-automation.test.ts" },
    { name: "Examinations Overview Metrics Engine Unit Tests", path: "./unit/exam-dashboard-metrics.test.ts" },
    { name: "QR Attendance Scanner & Deterministic ID Card QR Unit Tests", path: "./unit/qr-attendance.test.ts" },
    { name: "Dashboard Role Modules RBAC Unit Tests", path: "./unit/dashboard-role-modules.test.ts" },
  ];

  for (const suite of testSuites) {
    try {
      const mod = await import(suite.path);
      if (mod?.ready instanceof Promise) {
        await mod.ready;
      }
      passed++;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      console.error(`❌ Suite Failed: ${suite.name}`);
      console.error(err);
      failed++;
    }
  }

  const duration = ((Date.now() - start) / 1000).toFixed(2);
  console.log("==============================================================================");
  console.log(`📊 TEST SUITE SUMMARY:`);
  console.log(`✔ Passed Suites: ${passed}`);
  console.log(`❌ Failed Suites: ${failed}`);
  console.log(`⏱ Total Duration: ${duration}s`);
  console.log("==============================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runAll();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeSalaryTotals,
  isValidPayrollMonth,
  isValidPayrollYear,
  toNumericRecord,
  validateSalaryStructureInput,
} from "../../src/lib/finance/payroll-helpers";
import { isPaymentVoid } from "../../src/lib/finance-utils";
import { generateSalarySlipHtml } from "../../src/lib/print/templates/finance-docs";

const rootDir = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(rootDir, rel), "utf8");

console.log("==============================================================================");
console.log("PAYROLL AUDIT, VOID & REAL-WORLD REGRESSION TESTS");
console.log("==============================================================================\n");

// 1. Period validation bounds
{
  assert.equal(isValidPayrollMonth(1), true);
  assert.equal(isValidPayrollMonth(12), true);
  assert.equal(isValidPayrollMonth(0), false);
  assert.equal(isValidPayrollMonth(13), false);
  assert.equal(isValidPayrollMonth(Number.NaN), false);

  assert.equal(isValidPayrollYear(2000), true);
  assert.equal(isValidPayrollYear(2026), true);
  assert.equal(isValidPayrollYear(2100), true);
  assert.equal(isValidPayrollYear(2), false);
  assert.equal(isValidPayrollYear(202), false);
  assert.equal(isValidPayrollYear(1999), false);
  assert.equal(isValidPayrollYear(2101), false);
}

// 2. Numeric record normalization & floating-point safe totals
{
  const rec = toNumericRecord({ " House Rent ": "100.1", Medical: 200.2, "": 50, Bad: "abc" });
  assert.deepEqual(rec, { "House Rent": 100.1, Medical: 200.2, Bad: 0 });
  assert.equal(toNumericRecord(null), null);
  assert.equal(toNumericRecord([1, 2]), null);

  const totals = computeSalaryTotals(15000, { "House Rent": 100.1, Medical: 200.2 }, { Tax: 50.15 });
  assert.equal(totals.basic, 15000);
  assert.equal(totals.totalAllowances, 300.3);
  assert.equal(totals.gross, 15300.3);
  assert.equal(totals.totalDeductions, 50.15);
  assert.equal(totals.net, 15250.15);
}

// 3. Salary structure validation prevents negative, unnamed, duplicate, and zero-net configs
{
  const valid = validateSalaryStructureInput(
    "20000",
    [
      { id: "1", name: " House Rent ", amount: "3000" },
      { id: "2", name: "", amount: "" }, // blank row safely ignored
    ],
    [{ id: "3", name: "Provident Fund", amount: "1000" }]
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.basicSalary, 20000);
    assert.deepEqual(valid.allowances, { "House Rent": 3000 });
    assert.deepEqual(valid.deductions, { "Provident Fund": 1000 });
    assert.equal(valid.totals.net, 22000);
  }

  assert.equal(validateSalaryStructureInput("-5000", [], []).ok, false);
  assert.equal(
    validateSalaryStructureInput("15000", [{ id: "1", name: "Medical", amount: "-500" }], []).ok,
    false
  );
  assert.equal(
    validateSalaryStructureInput("15000", [{ id: "1", name: "   ", amount: "1000" }], []).ok,
    false
  );
  assert.equal(
    validateSalaryStructureInput(
      "15000",
      [],
      [
        { id: "1", name: "Tax", amount: "500" },
        { id: "2", name: " tax ", amount: "200" },
      ]
    ).ok,
    false
  );
  assert.equal(
    validateSalaryStructureInput("10000", [], [{ id: "1", name: "Advance", amount: "10000" }]).ok,
    false
  );
  // Overflow amounts beyond NUMERIC(12,2) / MAX_PAYROLL_AMOUNT rejected
  assert.equal(validateSalaryStructureInput("100000000000", [], []).ok, false);
  assert.equal(
    validateSalaryStructureInput("90000000", [{ id: "1", name: "Bonus", amount: "20000000" }], []).ok,
    false
  );
}

// 4. Void/cancel detection & cancelled payslip HTML stamping
{
  assert.equal(isPaymentVoid({ status: "paid" }), false);
  assert.equal(isPaymentVoid({ status: "cancelled" }), true);
  assert.equal(isPaymentVoid({ status: "canceled" }), true);
  assert.equal(isPaymentVoid({ status: "paid", cancel_reason: "Wrong bank account" }), true);

  const cancelledHtml = generateSalarySlipHtml({
    school: {
      name: "Basurhat Model Madrasah",
      address: "Happy Cottage, KG Residential Area, Basurhat, Companiganj, Noakhali",
      phone: "",
    },
    slip_number: "SAL-2026-ABCD1234",
    staff: { name: "Abdul Karim", designation: "Senior Teacher", phone: "01700000000" },
    month_name: "December",
    year: 2026,
    basic_salary: 18000,
    allowances: [{ label: "Medical", amount: 2000 }],
    deductions: [],
    gross_salary: 20000,
    net_salary: 20000,
    payment_method: "bank",
    payment_date: "2026-12-25T10:00:00.000Z",
    status: "cancelled",
    cancel_reason: "Incorrect allowance figure",
    is_computer_generated: true,
  });

  assert.ok(cancelledHtml.includes("CANCELLED"), "Cancelled payslip must display CANCELLED status");
  assert.ok(
    cancelledHtml.includes("Incorrect allowance figure"),
    "Cancelled payslip must include cancellation reason"
  );
  assert.ok(
    !cancelledHtml.includes(">PAID<"),
    "Cancelled payslip must never stamp PAID"
  );
  assert.ok(
    cancelledHtml.includes('class="pd-inv-table"') &&
      cancelledHtml.includes('colspan="3"') &&
      !cancelledHtml.includes('class="pd-payslip-columns"'),
    "Salary slip HTML must use unified receipt-aligned .pd-inv-table and full-width Employee Name row"
  );
}

// 5. Real-world SQL, API, Report & UI regression assertions
{
  const pageSrc = readSrc("src/app/(dashboard)/finance/payroll/page.tsx");
  const paySrc = readSrc("src/components/finance/payroll-payment-workspace.tsx");
  const cfgSrc = readSrc("src/components/finance/payroll-config-workspace.tsx");
  const slipSrc = readSrc("src/components/finance/PrintSlip.tsx");
  const cancelApiSrc = readSrc("src/app/api/finance/salary/cancel/route.ts");
  const payTeacherApiSrc = readSrc("src/app/api/finance/salary/pay/route.ts");
  const payStaffApiSrc = readSrc("src/app/api/finance/staff-salary/pay/route.ts");
  const monthlyReportSrc = readSrc("src/app/api/finance/report/monthly/route.ts");
  const financeQueriesSrc = readSrc("src/features/finance/queries.ts");
  const migrationSrc = readSrc(
    "supabase/migrations/20261225000001_payroll_void_repay_and_wallet_reconciliation.sql"
  );
  const verifyMigrationSrc = readSrc(
    "supabase/migrations/20261225000002_verify_voided_salary_slips.sql"
  );
  const incomeApiSrc = readSrc("src/app/api/finance/income/route.ts");
  const staffDocsSrc = readSrc("src/lib/print-staff-docs.ts");
  const staffProfileSrc = readSrc("src/components/staff/staff-profile-sheet.tsx");
  const teacherProfileSrc = readSrc("src/components/teachers/teacher-profile-sheet.tsx");

  // Page state isolation & centralized terminology
  assert.ok(pageSrc.includes("key={`pay-${employeeType}`}"), "PayrollPaymentWorkspace must key on employeeType");
  assert.ok(pageSrc.includes("key={`config-${employeeType}`}"), "PayrollConfigWorkspace must key on employeeType");
  assert.ok(pageSrc.includes('ROUTE_TERMINOLOGY["/finance/payroll"].title'), "Payroll page must use centralized terminology");

  // Payment workspace: batch confirm, void dialog, disbursement register, sequence guard
  assert.ok(paySrc.includes("<ConfirmDialog"), "Batch pay must use ConfirmDialog before disbursing");
  assert.ok(paySrc.includes("!selectedPaidInfo"), "Already-paid employee must disable submit");
  assert.ok(paySrc.includes("printHtml("), "Reprinting paid slip must use in-app Print Preview Modal");
  assert.ok(paySrc.includes("/api/finance/salary/cancel"), "Payroll UI must wire void action to cancel API");
  assert.ok(paySrc.includes("Disbursement register"), "Payroll UI must include monthly disbursement register");
  assert.ok(paySrc.includes("paidReqIdRef"), "Payroll voucher loader must guard against out-of-order async races");

  // Config workspace: atomic upsert, is_active: true, WCAG labels, no sunken headers
  assert.ok(cfgSrc.includes("is_active: true"), "Salary structure save must reactivate inactive rows");
  assert.ok(cfgSrc.includes(".upsert("), "Salary structure save must use atomic upsert on staff_id");
  assert.ok(cfgSrc.includes("htmlFor={`payroll-config-${employeeType}-staff`}"), "Staff select label must bind via htmlFor");
  assert.ok(cfgSrc.includes("htmlFor={`payroll-config-${employeeType}-basic`}"), "Basic salary label must bind via htmlFor");
  assert.ok(!cfgSrc.includes("bg-surface-sunken border-b"), "Card headers must not use sunken fills inside light cards");

  // API & Reports: ignore cancelled salaries on re-pay & reporting
  assert.ok(payTeacherApiSrc.includes("!isPaymentVoid(row)"), "Teacher salary pay API must allow re-pay after void");
  assert.ok(payStaffApiSrc.includes("!isPaymentVoid(row)"), "Staff salary pay API must allow re-pay after void");
  assert.ok(cancelApiSrc.includes("sanitizeApiError"), "Cancel salary route must use sanitizeApiError");
  assert.ok(cancelApiSrc.includes("getBangladeshLocalDateString"), "Cancel fallback must use Asia/Dhaka date");
  assert.ok(monthlyReportSrc.includes("!isPaymentVoid(sp)"), "Monthly report must exclude voided salaries");
  assert.ok(financeQueriesSrc.includes("!isPaymentVoid(r)"), "Finance dashboard summary must exclude voided salaries");

  // SQL migration: partial unique indexes, wallet double-count fix, Asia/Dhaka date
  assert.ok(
    migrationSrc.includes("uq_salary_payments_active_period") &&
      migrationSrc.includes("uq_staff_salary_payments_active_period"),
    "Migration must add partial unique indexes excluding cancelled salaries"
  );
  assert.ok(
    migrationSrc.includes("'salary_reversal', 'staff_salary_reversal'"),
    "get_wallet_balances must exclude salary reversals to prevent double-crediting wallets"
  );
  assert.ok(
    migrationSrc.includes("AT TIME ZONE 'Asia/Dhaka'"),
    "cancel_salary_payment_atomic must post reversal income_date in Asia/Dhaka timezone"
  );
  assert.ok(
    verifyMigrationSrc.includes("verify_document_by_serial") &&
      verifyMigrationSrc.includes("sp.cancel_reason") &&
      verifyMigrationSrc.includes("ssp.cancel_reason"),
    "verify_document_by_serial must mark cancelled salary slips as revoked"
  );
  assert.ok(
    incomeApiSrc.includes("salary_reversal") && incomeApiSrc.includes("staff_salary_reversal"),
    "DELETE /api/finance/income must block deleting automated salary reversal entries"
  );
  assert.ok(
    staffDocsSrc.includes("isPaymentVoid(payment)"),
    "reprintSalarySlipDocument fallback must preserve cancelled status"
  );
  assert.ok(
    staffProfileSrc.includes("isPaymentVoid(s)") && teacherProfileSrc.includes("isPaymentVoid(s)"),
    "Teacher and staff profile sheets must distinguish voided salary vouchers"
  );

  // Anti-slop & Strictly English guarantees
  for (const [label, content] of [
    ["payroll/page.tsx", pageSrc],
    ["payroll-payment-workspace.tsx", paySrc],
    ["payroll-config-workspace.tsx", cfgSrc],
    ["PrintSlip.tsx", slipSrc],
  ] as const) {
    assert.ok(!/[\u0980-\u09FF]/.test(content), `${label} must not contain Bengali script`);
    assert.ok(!content.includes("৳"), `${label} must not contain ৳ symbol`);
    assert.ok(!content.includes("window.open("), `${label} must not use silent window.open`);
    assert.ok(!content.includes("backdrop-blur"), `${label} must not use backdrop-blur`);
    assert.ok(!/<(?:div|span)[^>]*onClick/.test(content), `${label} must not use div/span onClick`);
  }
}

console.log("✔ All Payroll Audit, Void & Real-World Regression Tests passed!");

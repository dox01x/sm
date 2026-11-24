import { 
  getGradeFromGpa,
  calculateSubjectGrade, 
} from "../src/lib/academic-calculator";

import {
  isPaymentVoid,
  calculateTrendPercentage,
  calculateDateRangeBounds,
} from "../src/lib/dashboard/dashboard-service";

import {
  roundCurrency,
  formatCurrency,
  amountInWords,
} from "../src/lib/finance-utils";

import {
  isValidTransition,
  isTerminalStatus
} from "../src/lib/payment/state-machine";

import {
  parseAddressString,
  formatStructuredAddress,
  DIVISIONS,
  DISTRICTS
} from "../src/lib/geo-data";

import {
  canAccessRoute,
  UserRole
} from "../src/lib/rbac";

console.log("==============================================================================");
console.log("🔍 COMPREHENSIVE END-TO-END FEATURE & LOGIC AUDIT");
console.log("==============================================================================\n");

let passed = 0;
let total = 0;

function assert(condition: boolean, message: string) {
  total++;
  if (condition) {
    passed++;
    console.log(`  ✔ [PASS] ${message}`);
  } else {
    console.error(`  ❌ [FAIL] ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  }
}

// 1. ACADEMIC ENGINE TESTS
console.log("▶ 1. Academic Calculation Engine & Edge Cases");
{
  assert(getGradeFromGpa(5.0) === "A+", "GPA 5.0 -> A+");
  assert(getGradeFromGpa(4.0) === "A", "GPA 4.0 -> A");
  assert(getGradeFromGpa(3.5) === "A-", "GPA 3.5 -> A-");
  assert(getGradeFromGpa(3.0) === "B", "GPA 3.0 -> B");
  assert(getGradeFromGpa(2.0) === "C", "GPA 2.0 -> C");
  assert(getGradeFromGpa(1.0) === "D", "GPA 1.0 -> D");
  assert(getGradeFromGpa(0.0) === "F", "GPA 0.0 -> F");

  // Subject Grade Calculation
  const subRes = calculateSubjectGrade(85, 100);
  assert(subRes.grade === "A+" && subRes.gradePoint === 5.0 && subRes.isPass === true, "85/100 gives A+ / 5.0 / Pass");

  const subFail = calculateSubjectGrade(25, 100);
  assert(subFail.grade === "F" && subFail.gradePoint === 0 && subFail.isPass === false, "25/100 gives F / 0.0 / Fail");
}

// 2. FINANCE & PAYMENT ENGINE TESTS
console.log("\n▶ 2. Finance Calculation & State Machine");
{
  assert(roundCurrency(10.1 + 20.2) === 30.3, "Floating point precision rounding");
  assert(formatCurrency(1250) === "BDT 1,250", "Currency formatting (BDT 1,250)");
  assert(amountInWords(2500) === "Two Thousand Five Hundred Taka Only", "Number to words conversion");

  const trend = calculateTrendPercentage(150, 100);
  assert(trend?.pct === 50 && trend?.direction === "up", "Trend percentage (+50% up)");

  // Payment Status Transitions
  assert(isValidTransition("PENDING", "SUCCESS") === true, "Pending -> Success is valid");
  assert(isValidTransition("PENDING", "FAILED") === true, "Pending -> Failed is valid");
  assert(isValidTransition("SUCCESS", "PENDING") === false, "Success -> Pending is invalid (terminal transition)");
  assert(isValidTransition("SUCCESS", "REFUNDED") === true, "Success -> Refunded is valid");
  assert(isTerminalStatus("FAILED") === true, "FAILED is a terminal status");
  assert(isPaymentVoid({ status: "void" } as { status?: string }) === true, "isPaymentVoid detects void status");

  const bounds = calculateDateRangeBounds("today");
  assert(Boolean(bounds.current.startDateStr), "calculateDateRangeBounds returns current bounds");
}

// 3. RBAC & PERMISSION TESTS
console.log("\n▶ 3. RBAC & Role Permission Matrix");
{
  assert(canAccessRoute("super_admin" as UserRole, "/settings") === true, "Super Admin can access /settings");
  assert(canAccessRoute("super_admin" as UserRole, "/finance") === true, "Super Admin can access /finance");
  assert(canAccessRoute("accountant" as UserRole, "/finance") === true, "Accountant can access /finance");
  assert(canAccessRoute("accountant" as UserRole, "/exam-configuration") === false, "Accountant CANNOT access /exam-configuration");
  assert(canAccessRoute("class_teacher" as UserRole, "/marks") === true, "Class Teacher can access /marks");
  assert(canAccessRoute("class_teacher" as UserRole, "/finance") === false, "Class Teacher CANNOT access /finance");
}

// 4. ADDRESS PARSER TESTS
console.log("\n▶ 4. Address Parser & Geolocation Formatting");
{
  const formatted = "House 12, Road 4, Post Office: 1711, Upazila: Tongi, District: Gazipur, Division: Dhaka, Bangladesh";
  const parsed = parseAddressString(formatted);
  assert(parsed.division === "Dhaka" && parsed.district === "Gazipur" && parsed.upazila === "Tongi", "Address parsed properly");
  assert(formatStructuredAddress(parsed).includes("Bangladesh"), "Address serialized properly");
  assert(DIVISIONS.length === 8, "All 8 Bangladesh divisions configured");
  assert(DISTRICTS.length === 64, "All 64 Bangladesh districts configured");
}

console.log("\n==============================================================================");
console.log(`🎉 ALL ${passed}/${total} AUDIT ASSERTIONS COMPLETED SUCCESSFULLY!`);
console.log("==============================================================================\n");

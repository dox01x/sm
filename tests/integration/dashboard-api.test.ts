import assert from "node:assert";
import {
  getStudentMetrics,
  getStaffMetrics,
  getAttendanceMetrics,
  getFinanceMetrics,
  getAttentionAlerts,
  calculateDateRangeBounds,
  type DashboardFilters,
  type UserRoleContext,
} from "../../src/lib/dashboard/dashboard-service";

console.log("▶ Running Integration Tests: Dashboard RBAC, Aggregators & Data Scoping...");

// Mock Supabase Query Builder
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function createMockSupabase(dataMap: Record<string, any[]>) {
  return {
    from: (table: string) => {
      let data = dataMap[table] ? [...dataMap[table]] : [];
      let isCount = false;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const builder: any = {
        select: (columns: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.count === "exact") {
            isCount = true;
          }
          return builder;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        eq: (col: string, val: any) => {
          data = data.filter((item) => item[col] === val);
          return builder;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        neq: (col: string, val: any) => {
          data = data.filter((item) => item[col] !== val);
          return builder;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        in: (col: string, vals: any[]) => {
          data = data.filter((item) => vals.includes(item[col]));
          return builder;
        },
        or: (expr: string) => {
          const clauses = expr.split(",").map((c) => c.trim()).filter(Boolean);
          data = data.filter((item) =>
            clauses.some((clause) => {
              const eqMatch = clause.match(/^([^.]+)\.eq\.(.+)$/);
              if (eqMatch) return String(item[eqMatch[1]]) === eqMatch[2];
              const gteMatch = clause.match(/^([^.]+)\.gte\.(.+)$/);
              if (gteMatch) return String(item[gteMatch[1]] ?? "") >= gteMatch[2];
              return true;
            })
          );
          return builder;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        gte: (col: string, val: any) => {
          data = data.filter((item) => item[col] >= val);
          return builder;
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        lte: (col: string, val: any) => {
          data = data.filter((item) => item[col] <= val);
          return builder;
        },
        order: (_col: string, _opts?: { ascending?: boolean }) => {
          return builder;
        },
        range: (from: number, to: number) => {
          data = data.slice(from, to + 1);
          return builder;
        },
        limit: (n: number) => {
          data = data.slice(0, n);
          return builder;
        },
        maybeSingle: async () => {
          return { data: data[0] || null, error: null };
        },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        then: (resolve: any) => {
          if (isCount) {
            resolve({ count: data.length, data: null, error: null });
          } else {
            resolve({ data, error: null });
          }
        },
      };
      return builder;
    },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

async function runDashboardIntegrationTests() {
  const mockDbData = {
    students: [
      { id: "s1", class_id: "c1", section_id: "sec1", gender: "Male", classes: { name: "Class 8" } },
      { id: "s2", class_id: "c1", section_id: "sec1", gender: "Female", classes: { name: "Class 8" } },
      { id: "s3", class_id: "c2", section_id: "sec2", gender: "Female", classes: { name: "Class 9" } },
    ],
    teachers: [
      { id: "t1", name: "Rahim Sir" },
      { id: "t2", name: "Karim Sir" },
    ],
    staffs: [
      { id: "st1", name: "Abdul Accountant" },
    ],
    attendance_records: [
      { student_id: "s1", class_id: "c1", section_id: "sec1", att_date: "2026-08-19", status: "P", classes: { name: "Class 8" } },
      { student_id: "s2", class_id: "c1", section_id: "sec1", att_date: "2026-08-19", status: "P", classes: { name: "Class 8" } },
      { student_id: "s3", class_id: "c2", section_id: "sec2", att_date: "2026-08-19", status: "A", classes: { name: "Class 9" } },
    ],
    tuition_payments: [
      { id: "p1", receipt_number: "REC-001", student_id: "s1", class_name: "Class 8", amount_paid: 2000, payment_method: "cash", payment_date: "2026-08-19T10:00:00Z", status: "completed" },
      { id: "p2", receipt_number: "REC-002", student_id: "s2", class_name: "Class 8", amount_paid: 1500, payment_method: "bkash", payment_date: "2026-08-19T10:30:00Z", status: "completed" },
      { id: "p3", receipt_number: "REC-003", student_id: "s3", class_name: "Class 9", amount_paid: 1000, payment_method: "cash", payment_date: "2026-08-19T11:00:00Z", status: "void", void_reason: "Mistake" },
    ],
    fee_structure: [
      { class_name: "Class 8", fee_type: "tuition", amount: 2000, is_active: true },
      { class_name: "Class 9", fee_type: "tuition", amount: 2500, is_active: true },
    ],
    payment_orders: [
      { id: "po1", status: "SUCCESS", gateway: "bkash", payment_method: "bkash", amount_paid: 1500, created_at: "2026-08-19T10:30:00Z" },
    ],
    payment_refunds: [],
    exams: [
      { id: "ex1", name: "Annual Exam 2026" },
    ],
    exam_schedules: [],
    results: [
      { id: "r1", gpa: 5.0, grade: "A+" },
      { id: "r2", gpa: 4.0, grade: "A" },
    ],
    exam_subject_config: [],
  };

  const mockSupabase = createMockSupabase(mockDbData);
  const bounds = calculateDateRangeBounds("today", undefined, undefined, new Date("2026-08-19T12:00:00Z"));
  const filters: DashboardFilters = { range: "today" };

  // 1. Test Super Admin access to Finance Metrics
  const adminRoleContext: UserRoleContext = { role: "admin", userId: "u1" };
  const adminFinance = await getFinanceMetrics(mockSupabase, bounds, filters, adminRoleContext);
  assert(adminFinance !== null, "Admin must receive finance metrics");
  assert.strictEqual(adminFinance?.cashCollection, 2000, "Cash collection should be 2000 (voided payment REC-003 excluded)");
  assert.strictEqual(adminFinance?.onlineCollection, 1500, "Online collection should be 1500");
  assert.strictEqual(adminFinance?.totalCollection, 3500, "Total collection must be cash + online (3500)");
  console.log("✔ Admin authoritative finance metrics calculation & void filtering passed.");

  // 2. Test Class Teacher Financial Data Redaction (Security & Least Privilege)
  const teacherRoleContext: UserRoleContext = {
    role: "class_teacher",
    userId: "u2",
    assignedClasses: [{ class_id: "c1", section_id: "sec1", class_name: "Class 8" }],
  };
  const teacherFinance = await getFinanceMetrics(mockSupabase, bounds, filters, teacherRoleContext);
  assert.strictEqual(teacherFinance, null, "Class Teacher must NOT receive financial dashboard metrics (zero data leak)");
  console.log("✔ Class teacher financial data scoping & authorization verified.");

  // 3. Test Student & Staff counts
  const studentMetrics = await getStudentMetrics(mockSupabase, filters, adminRoleContext);
  assert.strictEqual(studentMetrics.totalStudents, 3, "Total students should be 3");
  assert.strictEqual(studentMetrics.genderDistribution.male, 1);
  assert.strictEqual(studentMetrics.genderDistribution.female, 2);

  const staffMetrics = await getStaffMetrics(mockSupabase);
  assert.strictEqual(staffMetrics.totalTeachers, 2);
  assert.strictEqual(staffMetrics.totalGeneralStaff, 1);
  assert.strictEqual(staffMetrics.totalEmployees, 3);
  console.log("✔ Student & staff aggregation verified.");

  // 4. Test Attendance Rates & Anomaly Detection
  const attendanceMetrics = await getAttendanceMetrics(mockSupabase, bounds, filters, adminRoleContext);
  assert.strictEqual(attendanceMetrics.today.total, 3);
  assert.strictEqual(attendanceMetrics.today.present, 2);
  assert.strictEqual(attendanceMetrics.today.absent, 1);
  assert.strictEqual(attendanceMetrics.today.rate, 66.7);
  console.log("✔ Attendance rates and daily breakdown verified.");

  // 5. Test Teacher Class Scoping
  const teacherStudents = await getStudentMetrics(mockSupabase, filters, teacherRoleContext);
  assert.strictEqual(teacherStudents.totalStudents, 2, "Teacher must only see students from assigned Class 8");
  console.log("✔ Teacher student roster scoping verified.");

  // 6. Test Continuous Date Range in Collection Trend
  const sevenDayBounds = calculateDateRangeBounds("7d", undefined, undefined, new Date("2026-08-19T12:00:00Z"));
  const sevenDayFinance = await getFinanceMetrics(mockSupabase, sevenDayBounds, { range: "7d" }, adminRoleContext);
  assert(sevenDayFinance !== null);
  assert.strictEqual(sevenDayFinance.collectionTrend.length, 7, "7-day collection trend should have exactly 7 continuous date points");
  console.log("✔ Continuous 7-day time series timeline verification passed.");

  // 7. Test Class-wise Outstanding Due Calculation: Cumulative all-time due up to current month (August = 8)
  // Expected: Class 8 (2 students * 2000 * 8 = 32000 expected, s1 paid 2000 -> 14000 due, s2 paid 1500 -> 14500 due, total 28500)
  // Expected: Class 9 (1 student * 2500 * 8 = 20000 expected, paid: 0 (void excluded), due = 20000)
  const class8Due = sevenDayFinance.dueByClass.find((d) => d.className === "Class 8");
  const class9Due = sevenDayFinance.dueByClass.find((d) => d.className === "Class 9");
  assert.strictEqual(class8Due?.due, 28500, "Class 8 due should be 28500");
  assert.strictEqual(class9Due?.due, 20000, "Class 9 due should be 20000");
  assert.strictEqual(sevenDayFinance.totalOutstandingDue, 48500, "Total outstanding due should be 48500");
  console.log("✔ Class-wise due calculations & partial payment math verified.");

  // 8. Test Zero Attendance Handling When No Attendance Taken Today (Zero Fake Data)
  const emptyAttendanceDb = { ...mockDbData, attendance_records: [] };
  const mockSupabaseEmptyAtt = createMockSupabase(emptyAttendanceDb);
  const emptyAttendanceMetrics = await getAttendanceMetrics(mockSupabaseEmptyAtt, bounds, filters, adminRoleContext);
  assert.strictEqual(emptyAttendanceMetrics.today.total, 0, "When no attendance is taken, total must be 0");
  assert.strictEqual(emptyAttendanceMetrics.today.present, 0, "Present must be 0");
  assert.strictEqual(emptyAttendanceMetrics.today.absent, 0, "Absent must be 0");
  assert.strictEqual(emptyAttendanceMetrics.today.rate, 0, "Rate must be 0%");
  assert.strictEqual(emptyAttendanceMetrics.today.dateLabel, "Today");
  assert.strictEqual(
    emptyAttendanceMetrics.classAttendanceScope,
    "today",
    "Unmarked single-day today range must keep 'today' scope rather than falling back to 'period'"
  );
  console.log("✔ Unrecorded today attendance handling verified (100% zero fake data).");

  // 8b. Test Friday weekly holiday detection, prev_month period scope, and alert guards
  const fridayBounds = calculateDateRangeBounds("today", undefined, undefined, new Date("2026-08-21T12:00:00Z"));
  const fridayAtt = await getAttendanceMetrics(mockSupabaseEmptyAtt, fridayBounds, { range: "today" }, adminRoleContext);
  assert.strictEqual(fridayAtt.isWeeklyHoliday, true, "Friday must be flagged as weekly holiday");
  const fridayAlerts = await getAttentionAlerts(mockSupabaseEmptyAtt, null, fridayAtt, null as never, adminRoleContext);
  assert.strictEqual(
    fridayAlerts.some((a) => a.id === "alert-missing-att-today"),
    false,
    "Weekly holiday must not emit missing attendance alert"
  );

  const yestBounds = calculateDateRangeBounds("yesterday", undefined, undefined, new Date("2026-08-20T12:00:00Z"));
  const yestUnmarkedAtt = await getAttendanceMetrics(mockSupabaseEmptyAtt, yestBounds, { range: "yesterday" }, adminRoleContext);
  const yestAlerts = await getAttentionAlerts(mockSupabaseEmptyAtt, null, yestUnmarkedAtt, null as never, adminRoleContext);
  assert.strictEqual(
    yestAlerts.some((a) => a.id === "alert-missing-att-today"),
    false,
    "Viewing yesterday must not emit 'Today's attendance has not been submitted'"
  );

  const nonFridayAlerts = await getAttentionAlerts(mockSupabaseEmptyAtt, null, emptyAttendanceMetrics, null as never, adminRoleContext);
  assert.strictEqual(
    nonFridayAlerts.some((a) => a.id === "alert-missing-att-today"),
    true,
    "Non-Friday Today with 0 attendance must emit missing attendance alert"
  );

  const prevMonthBounds = calculateDateRangeBounds("prev_month", undefined, undefined, new Date("2026-09-05T12:00:00Z"));
  const prevMonthAtt = await getAttendanceMetrics(mockSupabase, prevMonthBounds, { range: "prev_month" }, adminRoleContext);
  assert.strictEqual(
    prevMonthAtt.classAttendanceScope,
    "period",
    "prev_month range with records must use 'period' scope for class-wise attendance"
  );
  console.log("✔ Weekly holiday, yesterday alert guard, and prev_month period scope verified.");

  // 9. Test pagination beyond the 1,000-row PostgREST cap
  const pagedStudents = Array.from({ length: 1005 }, (_, i) => ({
    id: `ps${i}`,
    class_id: "c1",
    section_id: "sec1",
    gender: "Male",
    classes: { name: "Class 8" },
  }));
  const pagedStudentMetrics = await getStudentMetrics(
    createMockSupabase({ ...mockDbData, students: pagedStudents }),
    filters,
    adminRoleContext
  );
  assert.strictEqual(pagedStudentMetrics.totalStudents, 1005, "Pagination must include rows beyond the first 1,000");
  console.log("✔ 1,005-row pagination verified (no silent 1,000-row truncation).");

  console.log("==============================================================================");
  console.log("🎉 ALL DASHBOARD INTEGRATION TESTS PASSED 100%!");
}

export default runDashboardIntegrationTests;

runDashboardIntegrationTests().catch((err) => {
  console.error("❌ Dashboard Integration Test Failed:", err);
  process.exit(1);
});

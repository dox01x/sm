import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import {
  ATTENDANCE_COLUMNS,
  EXAM_COLUMNS,
  FEE_STRUCTURE_COLUMNS,
  MARK_COLUMNS,
  NOTICE_COLUMNS,
  RESULT_COLUMNS,
  ROUTINE_SETTINGS_COLUMNS,
  STUDENT_COLUMNS,
} from "@/lib/supabase/select-columns";
import {
  PORTAL_SESSION_COOKIE,
  clearPortalSessionCookie,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import { matchesClassName } from "@/lib/class-normalization";
import {
  computeStudentPaymentSummary,
  isMonthlyFee,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";
import { getDhakaDateString } from "@/lib/date-utils";
import {
  getBangladeshLocalDateString,
  getMonthName,
  isPaymentVoid,
  roundCurrency,
} from "@/lib/finance-utils";
import type { Database } from "@/lib/database.types";

interface PortalStudent {
  id: string;
  class_id: string;
  section_id: string | null;
  residence_type?: string | null;
  uses_transport?: boolean | null;
  classes: { id: string; name: string } | null;
  sections: { id: string; name: string } | null;
  [key: string]: unknown;
}

interface PortalSchoolInfo {
  id?: string;
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logo_url?: string | null;
  principal_name?: string | null;
  established_year?: string | null;
  current_academic_year?: string | null;
  eiin?: string | null;
  school_code?: string | null;
  website?: string | null;
  government_text?: string | null;
  [key: string]: unknown;
}

interface PortalExamRow {
  id: string;
  name: string;
  exam_type?: string | null;
  term?: string | null;
  is_published?: boolean | null;
}

interface PortalMarkRow {
  total?: number | null;
  subjects?: {
    id: string;
    name: string;
    full_marks?: number | null;
    pass_marks?: number | null;
    has_theory?: boolean | null;
    has_mcq?: boolean | null;
    has_practical?: boolean | null;
  } | null;
  exams?: { id: string; name: string; exam_type?: string | null; term?: string | null } | null;
  [key: string]: unknown;
}

interface PortalResultRow {
  exam_id: string;
  gpa?: number | null;
  grade?: string | null;
  total_marks?: number | null;
  total_full_marks?: number | null;
  percentage?: number | null;
  exams?: { id: string; name: string; exam_type?: string | null; term?: string | null } | null;
  [key: string]: unknown;
}

interface PortalAttendanceRow {
  att_date: string | null;
  status: string | null;
  [key: string]: unknown;
}

interface PortalFeeStructureRow {
  id: string;
  fee_type: string;
  amount: number | string | null;
  description?: string | null;
  [key: string]: unknown;
}

interface PortalRoutineRow {
  section_id: string | null;
  [key: string]: unknown;
}

interface PortalTuitionPaymentRow extends PaymentRecord {
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

export async function GET(request: NextRequest) {
  try {
    // Identity is derived ONLY from the signed HttpOnly session cookie.
    // Client-supplied student ids (query params) are ignored to prevent IDOR.
    const session = verifyPortalSessionPayload(
      request.cookies.get(PORTAL_SESSION_COOKIE)?.value
    );

    if (!session) {
      return NextResponse.json(
        { error: "Student session not found or expired." },
        { status: 401 }
      );
    }
    const { studentId } = session;

    const ip = extractClientIp(request.headers);
    const rl = await checkDistributedRateLimit({
      key: `portal_data:student:${studentId}:${ip}`,
      maxAttempts: 60,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    let supabase: SupabaseClient<Database>;
    try {
      supabase = createAdminClient();
    } catch {
      supabase = await createServerSupabaseClient();
    }

    if (!(await isPortalSessionVersionValid(supabase, session))) {
      const revokedRes = NextResponse.json(
        { error: "Student session has been revoked. Please sign in again." },
        { status: 401 }
      );
      clearPortalSessionCookie(revokedRes);
      return revokedRes;
    }

    // 1. Fetch Student Details (explicit columns; no select("*"))
    const { data: rawStudent, error: sErr } = await supabase
      .from("students")
      .select(`${STUDENT_COLUMNS}, classes(id, name), sections(id, name)`)
      .eq("id", studentId)
      .maybeSingle();

    if (sErr) {
      return NextResponse.json({ error: "Failed to load student record." }, { status: 500 });
    }
    if (!rawStudent) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    const student = rawStudent as unknown as PortalStudent;

    // 2. Fetch all student- and class-independent data + student-scoped domain tables in ONE parallel stage.
    const [
      schoolInfoRes,
      gradingRulesRes,
      publishedExamsRes,
      attendanceRes,
      tuitionPaymentsRes,
      feeStructuresRes,
      crRes,
      setRes,
      examSchedulesRes,
      noticesRes,
    ] = await Promise.all([
      supabase
        .from("school_info")
        .select(
          "id, name, address, phone, email, logo_url, principal_name, established_year, current_academic_year, eiin, school_code, website, government_text"
        )
        .limit(1)
        .maybeSingle(),
      supabase
        .from("grading_rules")
        .select("id, marks_category, min_marks, max_marks, grade, grade_point, created_at")
        .order("min_marks", { ascending: false }),
      supabase
        .from("exams")
        .select(EXAM_COLUMNS)
        .eq("is_published", true)
        .order("created_at", { ascending: false }),
      supabase
        .from("attendance_records")
        .select(ATTENDANCE_COLUMNS)
        .eq("student_id", studentId)
        .lte("att_date", getDhakaDateString())
        .order("att_date", { ascending: false })
        .limit(400),
      supabase
        .from("tuition_payments")
        .select(
          "id, receipt_number, student_id, student_name, roll, class_name, section, fee_type, fee_details, month, year, amount_due, amount_paid, discount, fine, payment_method, payment_date, note, is_printed, status, void_reason"
        )
        .eq("student_id", studentId)
        .order("payment_date", { ascending: false })
        .limit(500),
      supabase
        .from("fee_structure")
        .select(FEE_STRUCTURE_COLUMNS)
        .eq("is_active", true),
      supabase
        .from("class_routines")
        .select(
          "id, class_id, section_id, subject_id, teacher_id, room_id, day_of_week, start_time, end_time, subjects(id, name), teachers(id, name, designation), rooms(id, name, room_type)"
        )
        .eq("class_id", student.class_id)
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase.from("routine_settings").select(ROUTINE_SETTINGS_COLUMNS).maybeSingle(),
      supabase
        .from("exam_schedules")
        .select(
          "id, exam_id, class_id, subject_id, exam_date, start_time, end_time, room_id, exams(id, name, exam_type, term, is_published), subjects(id, name, full_marks, pass_marks), rooms(id, name)"
        )
        .eq("class_id", student.class_id)
        .order("exam_date", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("is_published", true)
        .in("audience", ["all", "students", "parents"])
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const coreStage2Queries: Array<[string, unknown]> = [
      ["publishedExams", publishedExamsRes.error],
      ["attendance", attendanceRes.error],
      ["tuitionPayments", tuitionPaymentsRes.error],
      ["feeStructures", feeStructuresRes.error],
    ];
    for (const [label, queryError] of coreStage2Queries) {
      if (queryError) {
        console.error(`[Portal Data] Core query failed (${label}):`, queryError);
        return NextResponse.json(
          { error: sanitizeApiError(queryError, "Failed to load portal data") },
          { status: 500 }
        );
      }
    }

    const optionalStage2Queries: Array<[string, unknown]> = [
      ["schoolInfo", schoolInfoRes.error],
      ["gradingRules", gradingRulesRes.error],
      ["classRoutines", crRes.error],
      ["routineSettings", setRes.error],
      ["examSchedules", examSchedulesRes.error],
      ["notices", noticesRes.error],
    ];
    for (const [label, queryError] of optionalStage2Queries) {
      if (queryError) {
        console.warn(`[Portal Data] Optional query failed (${label}):`, queryError);
      }
    }

    const schoolInfo = (schoolInfoRes.data as unknown as PortalSchoolInfo | null) ?? null;
    const currentAcademicYear = schoolInfo?.current_academic_year?.trim() || null;
    const gradingRules = gradingRulesRes.data || [];
    const publishedExams = (publishedExamsRes.data || []) as unknown as PortalExamRow[];
    const publishedExamIds = publishedExams.map((e) => e.id);
    const scheduledExamIds = Array.from(
      new Set(
        (examSchedulesRes.data || [])
          .map((s) => (s as { exam_id?: string | null }).exam_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const allConfigExamIds = Array.from(new Set([...publishedExamIds, ...scheduledExamIds]));

    // 3. Fetch Marks, Summary Results, and per-exam subject configs for Published & Scheduled Exams in parallel
    let marks: PortalMarkRow[] = [];
    let results: PortalResultRow[] = [];
    const examConfigMap = new Map<string, { full_marks: number; pass_marks?: number | null; weight_percent: number }>();
    if (allConfigExamIds.length > 0) {
      const [marksRes, resultsRes, configsRes] = await Promise.all([
        publishedExamIds.length > 0
          ? supabase
              .from("marks")
              .select(
                `${MARK_COLUMNS}, subjects(id, name, full_marks, pass_marks, has_theory, has_mcq, has_practical), exams(id, name, exam_type, term)`
              )
              .eq("student_id", studentId)
              .in("exam_id", publishedExamIds)
          : Promise.resolve({ data: [], error: null }),
        publishedExamIds.length > 0
          ? supabase
              .from("results")
              .select(`${RESULT_COLUMNS}, exams(id, name, exam_type, term)`)
              .eq("student_id", studentId)
              .in("exam_id", publishedExamIds)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        (async () => {
          const primary = await supabase
            .from("exam_subject_config")
            .select("exam_id, subject_id, full_marks, pass_marks, weight_percent")
            .in("exam_id", allConfigExamIds);
          if (!primary.error) return primary;
          return supabase
            .from("exam_subject_config")
            .select("exam_id, subject_id, full_marks, weight_percent")
            .in("exam_id", allConfigExamIds);
        })(),
      ]);
      const coreStage3Queries: Array<[string, unknown]> = [
        ["marks", marksRes.error],
        ["results", resultsRes.error],
      ];
      for (const [label, queryError] of coreStage3Queries) {
        if (queryError) {
          console.error(`[Portal Data] Core query failed (${label}):`, queryError);
          return NextResponse.json(
            { error: sanitizeApiError(queryError, "Failed to load portal data") },
            { status: 500 }
          );
        }
      }
      if (configsRes.error) {
        console.warn("[Portal Data] Optional query failed (examSubjectConfig):", configsRes.error);
      }

      for (const cfg of (configsRes.data || []) as Array<{
        exam_id: string;
        subject_id: string;
        full_marks?: number | null;
        pass_marks?: number | null;
        weight_percent?: number | null;
      }>) {
        examConfigMap.set(`${cfg.exam_id}:${cfg.subject_id}`, {
          full_marks: Number(cfg.full_marks || 0),
          pass_marks: cfg.pass_marks != null ? Number(cfg.pass_marks) : null,
          weight_percent: Number(cfg.weight_percent ?? 100),
        });
      }

      const rawMarksRows = (marksRes.data || []) as unknown as Array<
        PortalMarkRow & { academic_year?: string | null }
      >;
      const rawResultsRows = (resultsRes.data || []) as unknown as Array<
        PortalResultRow & { academic_year?: string | null }
      >;

      const marksConcreteYears = Array.from(
        new Set(rawMarksRows.map((m) => (m.academic_year || "").trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a));
      const resultsConcreteYears = Array.from(
        new Set(rawResultsRows.map((r) => (r.academic_year || "").trim()).filter(Boolean))
      ).sort((a, b) => b.localeCompare(a));

      // Resolve a single consistent academic year jointly across marks & results when concrete years exist,
      // while preserving legacy rows whose academic_year is null/unset in older datasets.
      const allConcreteYears = Array.from(
        new Set([...resultsConcreteYears, ...marksConcreteYears])
      ).sort((a, b) => b.localeCompare(a));

      const targetAcademicYear =
        currentAcademicYear && allConcreteYears.includes(currentAcademicYear)
          ? currentAcademicYear
          : allConcreteYears[0] ?? null;

      const effectiveMarksRows =
        targetAcademicYear && marksConcreteYears.length > 0
          ? rawMarksRows.filter((m) => (m.academic_year || "").trim() === targetAcademicYear)
          : rawMarksRows;

      marks = effectiveMarksRows.map((m) => {
        const subjectId = m.subjects?.id || (m as unknown as { subject_id?: string }).subject_id || "";
        const cfg = examConfigMap.get(`${m.exam_id}:${subjectId}`) ?? null;
        const subjectFull = Number(m.subjects?.full_marks ?? 0);
        const subjectPass = Number(m.subjects?.pass_marks ?? 0);
        const hasConfiguredFull = (cfg !== null && cfg.full_marks > 0) || subjectFull > 0;
        const resolved = hasConfiguredFull
          ? resolveEffectiveExamSubjectMarks({
              subject: {
                full_marks: subjectFull,
                pass_marks: subjectPass,
              },
              exam: m.exams ? { exam_type: m.exams.exam_type || "standalone" } : null,
              examConfig: cfg,
              applyWeight: false,
            })
          : null;
        return {
          ...m,
          effective_full_marks: resolved && resolved.fullMarks > 0 ? resolved.fullMarks : null,
          effective_pass_marks: resolved && resolved.passMarks > 0 ? resolved.passMarks : null,
        };
      });

      results =
        targetAcademicYear && resultsConcreteYears.length > 0
          ? rawResultsRows.filter((r) => (r.academic_year || "").trim() === targetAcademicYear)
          : rawResultsRows;
    }

    // 4. Attendance aggregation (already fetched in Stage 2)
    const rawAttendance = attendanceRes.data;

    const attendanceRecords = (rawAttendance || []) as unknown as PortalAttendanceRow[];
    const isRecordPresent = (s?: string | null) => {
      const v = (s || "").toLowerCase().trim();
      return v === "p" || v === "present";
    };
    const isRecordLate = (s?: string | null) => {
      const v = (s || "").toLowerCase().trim();
      return v === "l" || v === "late";
    };
    const isRecordAbsent = (s?: string | null) => {
      const v = (s || "").toLowerCase().trim();
      return v === "a" || v === "absent";
    };

    const presentDays = attendanceRecords.filter((a) => isRecordPresent(a.status)).length;
    const lateDays = attendanceRecords.filter((a) => isRecordLate(a.status)).length;
    const absentDays = attendanceRecords.filter((a) => isRecordAbsent(a.status)).length;
    // Exclude non-attendance rows (holidays/excused) from denominator so rate matches attendance-calculator
    const totalDays = presentDays + lateDays + absentDays;
    const effectiveAttended = presentDays + lateDays;
    const attendanceRate =
      totalDays > 0 ? Math.round((effectiveAttended / totalDays) * 1000) / 10 : 0;

    // Monthly attendance history breakdown
    const monthlyAttMap = new Map<
      string,
      { monthName: string; year: number; total: number; present: number; late: number; absent: number }
    >();
    for (const rec of attendanceRecords) {
      if (!rec.att_date) continue;
      const isP = isRecordPresent(rec.status);
      const isL = isRecordLate(rec.status);
      const isA = isRecordAbsent(rec.status);
      if (!isP && !isL && !isA) continue;
      const isoMatch = /^(\d{4})-(\d{2})/.exec(rec.att_date.trim());
      let yNum: number;
      let mNum: number;
      if (isoMatch) {
        yNum = Number(isoMatch[1]);
        mNum = Number(isoMatch[2]);
      } else {
        const d = new Date(rec.att_date);
        if (Number.isNaN(d.getTime())) continue;
        yNum = d.getUTCFullYear();
        mNum = d.getUTCMonth() + 1;
      }
      if (!yNum || mNum < 1 || mNum > 12) continue;
      const key = `${yNum}-${String(mNum).padStart(2, "0")}`;
      const entry = monthlyAttMap.get(key) || {
        monthName: getMonthName(mNum),
        year: yNum,
        total: 0,
        present: 0,
        late: 0,
        absent: 0,
      };
      entry.total++;
      if (isP) entry.present++;
      else if (isL) entry.late++;
      else if (isA) entry.absent++;
      monthlyAttMap.set(key, entry);
    }
    const monthlyAttendance = Array.from(monthlyAttMap.entries())
      .map(([key, val]) => ({
        key,
        ...val,
        rate: val.total > 0 ? Math.round(((val.present + val.late) / val.total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.key.localeCompare(a.key));

    // 5. Tuition Payments & Fee Structure (already fetched in Stage 2)
    const rawTuitionPayments = tuitionPaymentsRes.data;

    const tuitionPayments = (rawTuitionPayments || []) as unknown as PortalTuitionPaymentRow[];

    // Filter out voided/fully refunded payments using canonical isPaymentVoid helper
    const validPayments = tuitionPayments.filter((p) => !isPaymentVoid(p));

    const className = student.classes?.name || "";
    const bdToday = getBangladeshLocalDateString();
    const [bdYearStr, bdMonthStr] = bdToday.split("-");
    const bdYearNum = parseInt(bdYearStr, 10);
    const currentMonthNum = parseInt(bdMonthStr, 10);
    const academicYearNum =
      parseInt(schoolInfo?.current_academic_year || bdYearStr, 10) || bdYearNum;

    const rawFeeStructures = feeStructuresRes.data;

    const allActiveFeeStructures = (rawFeeStructures || []) as unknown as (PortalFeeStructureRow & {
      class_name?: string | null;
      academic_year?: string | null;
    })[];
    const matchedFees = className
      ? allActiveFeeStructures.filter(
          (f) => f.class_name === className || matchesClassName(f.class_name, className)
        )
      : [];
    const currentYearStr = academicYearNum.toString();
    const yearMatchedFees = matchedFees.filter((f) => f.academic_year === currentYearStr);
    const feeStructures = (
      yearMatchedFees.length > 0 ? yearMatchedFees : matchedFees
    ) as PortalFeeStructureRow[];

    const isResidentialStudent = student.residence_type === "residential";
    const usesStudentTransport = Boolean(student.uses_transport);
    const isApplicableStudentMonthlyFee = (rawFeeType?: string | null): boolean => {
      const norm = (rawFeeType || "").toLowerCase().trim();
      if (norm === "tuition" || norm === "tuition fee") return true;
      if (norm === "hostel" || norm === "boarding") return isResidentialStudent;
      if (norm === "transport") return usesStudentTransport;
      return false;
    };

    const monthlyTuitionRate = roundCurrency(
      feeStructures
        .filter((f) => isApplicableStudentMonthlyFee(f.fee_type))
        .reduce((sum, f) => sum + Number(f.amount || 0), 0)
    );
    const effectiveCurrentMonth =
      academicYearNum < bdYearNum ? 12 : academicYearNum > bdYearNum ? 0 : currentMonthNum;

    const paymentSummary = computeStudentPaymentSummary(
      validPayments,
      monthlyTuitionRate,
      academicYearNum,
      { monthlyFeeMatcher: isApplicableStudentMonthlyFee }
    );

    // Build 12-month schedule for the academic year
    const monthsBreakdown: {
      month: number;
      monthName: string;
      scheduled: number;
      paid: number;
      remaining: number;
      status: "paid" | "partial" | "overdue" | "due" | "upcoming";
    }[] = [];

    let totalMonthlyScheduledDue = 0;
    let totalMonthlyPaid = 0;

    for (let m = 1; m <= 12; m++) {
      const mName = getMonthName(m);
      const isPaid = paymentSummary.paidMonths.includes(m);
      const part = paymentSummary.partiallyPaidMonths[m];

      let paid = 0;
      let remaining = 0;
      let status: "paid" | "partial" | "overdue" | "due" | "upcoming" = "upcoming";

      if (isPaid) {
        paid = monthlyTuitionRate;
        remaining = 0;
        status = "paid";
      } else if (part) {
        paid = part.paid;
        remaining = part.remaining;
        status = "partial";
      } else if (m < effectiveCurrentMonth) {
        paid = 0;
        remaining = monthlyTuitionRate;
        status = monthlyTuitionRate > 0 ? "overdue" : "paid";
      } else if (m === effectiveCurrentMonth) {
        paid = 0;
        remaining = monthlyTuitionRate;
        status = monthlyTuitionRate > 0 ? "due" : "paid";
      } else {
        paid = 0;
        remaining = 0;
        status = "upcoming";
      }

      if (m <= effectiveCurrentMonth) {
        totalMonthlyScheduledDue = roundCurrency(totalMonthlyScheduledDue + monthlyTuitionRate);
      }
      totalMonthlyPaid = roundCurrency(totalMonthlyPaid + paid);

      monthsBreakdown.push({
        month: m,
        monthName: mName,
        scheduled: monthlyTuitionRate,
        paid,
        remaining,
        status,
      });
    }

    // Non-monthly fees (e.g. Session fee, Exam fee, Transport, Hostel)
    const nonMonthlyFees = feeStructures
      .filter((f) => !isMonthlyFee(f.fee_type))
      .map((f) => {
        const fType = (f.fee_type || "").toLowerCase().trim();
        const isPaid =
          paymentSummary.paidYearlyFees.includes(fType) ||
          paymentSummary.paidExamFees.some((k) => k.startsWith(fType));
        return {
          id: f.id,
          feeType: f.fee_type,
          amount: Number(f.amount || 0),
          description: f.description || null,
          isPaid,
        };
      });

    const totalValidPaidAll = validPayments.reduce(
      (sum, p) => sum + (Number(p.amount_paid) || 0),
      0
    );
    const nonMonthlyDueTotal = nonMonthlyFees.reduce(
      (sum, f) => sum + (f.isPaid ? 0 : f.amount),
      0
    );

    const totalOutstanding = roundCurrency(
      Math.max(
        0,
        totalMonthlyScheduledDue - totalMonthlyPaid + paymentSummary.totalArrears + nonMonthlyDueTotal
      )
    );

    const duesSummary = {
      academicYear: academicYearNum,
      monthlyTuitionRate,
      totalScheduled: roundCurrency(
        totalMonthlyScheduledDue +
          paymentSummary.totalArrears +
          nonMonthlyFees.reduce((s, f) => s + f.amount, 0)
      ),
      totalPaid: totalValidPaidAll,
      totalOutstanding,
      totalArrears: paymentSummary.totalArrears,
      isOverdue: totalOutstanding > 0 && monthsBreakdown.some((mb) => mb.status === "overdue"),
      months: monthsBreakdown,
      nonMonthlyFees,
    };

    // 6. Class Routine & Settings (already fetched in Stage 2)
    let classRoutines = (crRes.data || []) as unknown as PortalRoutineRow[];
    if (student.section_id && classRoutines.length > 0) {
      const sectionSpecific = classRoutines.filter((r) => r.section_id === student.section_id);
      if (sectionSpecific.length > 0) {
        classRoutines = sectionSpecific;
      }
    }

    // 7. Exam Schedules for Student's Class — show scheduled exam routines & admit cards
    // scoped to the active academic year (so prior-year schedules don't mix into current routines).
    const activeScheduleYearPrefix = `${academicYearNum}-`;
    const allDatedSchedules = (examSchedulesRes.data || []).filter((sched) => {
      const raw = sched as unknown as { exam_date?: string | null };
      return Boolean(raw.exam_date);
    });
    const currentYearSchedules = allDatedSchedules.filter((sched) => {
      const raw = sched as unknown as { exam_date?: string | null };
      return Boolean(raw.exam_date && raw.exam_date.startsWith(activeScheduleYearPrefix));
    });
    const scopedSchedules = currentYearSchedules.length > 0 ? currentYearSchedules : allDatedSchedules;
    const examSchedules = scopedSchedules
      .map((sched) => {
        const raw = sched as unknown as {
          exam_id?: string;
          subject_id?: string;
          exams?: { exam_type?: string | null } | Array<{ exam_type?: string | null }> | null;
          subjects?: { id?: string; full_marks?: number | null; pass_marks?: number | null } | Array<{ id?: string; full_marks?: number | null; pass_marks?: number | null }> | null;
        };
        const subObj = Array.isArray(raw.subjects) ? raw.subjects[0] : raw.subjects;
        const exObj = Array.isArray(raw.exams) ? raw.exams[0] : raw.exams;
        const sid = subObj?.id || raw.subject_id || "";
        const cfg = raw.exam_id && sid ? examConfigMap.get(`${raw.exam_id}:${sid}`) ?? null : null;
        const subFull = Number(subObj?.full_marks ?? 0);
        const subPass = Number(subObj?.pass_marks ?? 0);
        const hasConfiguredFull = (cfg !== null && cfg.full_marks > 0) || subFull > 0;
        const resolved = hasConfiguredFull
          ? resolveEffectiveExamSubjectMarks({
              subject: {
                full_marks: subFull,
                pass_marks: subPass,
              },
              exam: exObj ? { exam_type: exObj.exam_type || "standalone" } : null,
              examConfig: cfg,
              applyWeight: false,
            })
          : null;
        return {
          ...sched,
          effective_full_marks: resolved && resolved.fullMarks > 0 ? resolved.fullMarks : null,
          effective_pass_marks: resolved && resolved.passMarks > 0 ? resolved.passMarks : null,
        };
      });

    // 10. Compute Performance Analytics
    const gpaProgression = results.map((r) => ({
      examId: r.exam_id,
      examName: r.exams?.name || "Exam",
      term: r.exams?.term || null,
      gpa: Number(r.gpa || 0),
      grade: r.grade || "N/A",
      totalMarks: Number(r.total_marks || 0),
      totalFullMarks: Number(r.total_full_marks || 0),
      percentage: Number(
        r.percentage || (r.total_full_marks ? (Number(r.total_marks || 0) / r.total_full_marks) * 100 : 0)
      ),
    }));

    // Subject strengths and focus areas
    const subjectMap = new Map<
      string,
      { name: string; marks: number; fullMarks: number; count: number }
    >();
    for (const m of marks) {
      const sName = m.subjects?.name || "Subject";
      const total = Number(m.total || 0);
      const full = Number(
        (m as unknown as { effective_full_marks?: number | null }).effective_full_marks ??
          m.subjects?.full_marks ??
          0
      );
      if (full <= 0) continue;
      const existing = subjectMap.get(sName) || { name: sName, marks: 0, fullMarks: 0, count: 0 };
      existing.marks += total;
      existing.fullMarks += full;
      existing.count += 1;
      subjectMap.set(sName, existing);
    }

    const subjectPerformance = Array.from(subjectMap.values())
      .map((s) => {
        const pct = s.fullMarks > 0 ? Math.round((s.marks / s.fullMarks) * 1000) / 10 : 0;
        let status: "strength" | "average" | "needs_improvement" = "average";
        if (pct >= 80) status = "strength";
        else if (pct < 60) status = "needs_improvement";
        return {
          subjectName: s.name,
          averagePercentage: pct,
          status,
        };
      })
      .sort((a, b) => b.averagePercentage - a.averagePercentage);

    const overallGpa =
      gpaProgression.length > 0
        ? Math.round(
            (gpaProgression.reduce((sum, g) => sum + g.gpa, 0) / gpaProgression.length) * 100
          ) / 100
        : null;

    // 8. Notices (already fetched in Stage 2)
    const notices = noticesRes.data;

    return NextResponse.json({
      success: true,
      student,
      schoolInfo,
      grading_rules: gradingRules,
      publishedExams,
      marks,
      results,
      attendance: {
        summary: {
          totalDays,
          presentDays,
          lateDays,
          absentDays,
          attendanceRate,
        },
        monthly: monthlyAttendance,
        records: attendanceRecords,
      },
      finance: {
        payments: validPayments,
        feeStructures,
        dues: duesSummary,
      },
      classRoutine: {
        routines: classRoutines,
        settings: setRes.data || null,
      },
      examSchedules,
      performance: {
        overallGpa,
        gpaProgression,
        subjectPerformance,
      },
      notices: notices || [],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load portal data") },
      { status: 500 }
    );
  }
}

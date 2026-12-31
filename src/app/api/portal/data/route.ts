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
import {
  resolveEffectiveExamComponents,
  resolveEffectiveExamSubjectMarks,
} from "@/lib/academic-calculator";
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
import { PaymentGatewayManager } from "@/lib/payment/gateway-manager";

interface PortalStudent {
  id: string;
  class_id: string;
  section_id: string | null;
  roll?: string | null;
  fees_start_month?: number | null;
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
    theory_marks?: number | null;
    mcq_marks?: number | null;
    practical_marks?: number | null;
  } | null;
  exams?: { id: string; name: string; exam_type?: string | null; term?: string | null } | null;
  [key: string]: unknown;
}

interface PortalResultRow {
  exam_id: string;
  academic_year?: string | null;
  gpa?: number | null;
  grade?: string | null;
  total_marks?: number | null;
  total_full_marks?: number | null;
  percentage?: number | null;
  position?: number | null;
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

    // Stage 1: Verify session version, fetch student record, and hoist ALL 9 studentId/global
    // queries in ONE parallel batch (collapsing 5 sequential hops down to 2).
    const [
      sessionValid,
      studentRes,
      schoolInfoRes,
      gradingRulesRes,
      publishedExamsRes,
      attendanceRes,
      tuitionPaymentsRes,
      feeStructuresRes,
      setRes,
      noticesRes,
      calendarEventsRes,
    ] = await Promise.all([
      isPortalSessionVersionValid(supabase, session),
      supabase
        .from("students")
        .select(`${STUDENT_COLUMNS}, classes(id, name, numeric_value), sections(id, name)`)
        .eq("id", studentId)
        .maybeSingle(),
      (async () => {
        const primary = await supabase
          .from("school_info")
          .select(
            "id, name, address, phone, email, logo_url, principal_name, established_year, current_academic_year, eiin, school_code, website, government_text, detailed_marks, board_evaluation_mode, board_evaluation_classes, board_evaluation_exam_scope, board_evaluation_exam_ids, board_subject_pairs"
          )
          .limit(1)
          .maybeSingle();
        if (!primary.error) return primary;
        return supabase
          .from("school_info")
          .select(
            "id, name, address, phone, email, logo_url, principal_name, established_year, current_academic_year, eiin, school_code, website, government_text, detailed_marks"
          )
          .limit(1)
          .maybeSingle();
      })(),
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
      supabase.from("routine_settings").select(ROUTINE_SETTINGS_COLUMNS).maybeSingle(),
      supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("is_published", true)
        .in("audience", ["all", "students", "parents"])
        .order("created_at", { ascending: false })
        .limit(20),
      (async () => {
        try {
          const db = supabase as unknown as {
            from: (t: string) => {
              select: (c: string) => {
                in: (col: string, vals: string[]) => {
                  order: (col: string, opts: { ascending: boolean }) => {
                    limit: (n: number) => PromiseLike<{
                      data: Array<{
                        id: string;
                        title: string;
                        category: string;
                        start_date: string;
                        end_date?: string | null;
                        is_all_day?: boolean | null;
                        start_time?: string | null;
                        end_time?: string | null;
                        color?: string | null;
                        description?: string | null;
                      }> | null;
                      error: unknown;
                    }>;
                  };
                };
              };
            };
          };
          const res = await db
            .from("academic_calendar_events")
            .select(
              "id, title, category, start_date, end_date, is_all_day, start_time, end_time, color, description"
            )
            .in("visibility", ["Everyone", "Students and guardians"])
            .order("start_date", { ascending: true })
            .limit(200);
          return res.error ? { data: [], error: null } : res;
        } catch {
          return { data: [], error: null };
        }
      })(),
    ]);

    if (!sessionValid) {
      const revokedRes = NextResponse.json(
        { error: "Student session has been revoked. Please sign in again." },
        { status: 401 }
      );
      clearPortalSessionCookie(revokedRes);
      return revokedRes;
    }

    const { data: rawStudent, error: sErr } = studentRes;
    if (sErr) {
      return NextResponse.json({ error: "Failed to load student record." }, { status: 500 });
    }
    if (!rawStudent) {
      return NextResponse.json({ error: "Student record not found." }, { status: 404 });
    }

    const student = rawStudent as unknown as PortalStudent;

    const coreStage1Queries: Array<[string, unknown]> = [
      ["publishedExams", publishedExamsRes.error],
      ["attendance", attendanceRes.error],
      ["tuitionPayments", tuitionPaymentsRes.error],
      ["feeStructures", feeStructuresRes.error],
    ];
    for (const [label, queryError] of coreStage1Queries) {
      if (queryError) {
        console.error(`[Portal Data] Core query failed (${label}):`, queryError);
        return NextResponse.json(
          { error: sanitizeApiError(queryError, "Failed to load portal data") },
          { status: 500 }
        );
      }
    }

    const schoolInfo = (schoolInfoRes.data as unknown as PortalSchoolInfo | null) ?? null;
    const currentAcademicYear = schoolInfo?.current_academic_year?.trim() || null;
    const gradingRules = gradingRulesRes.data || [];
    const publishedExams = (publishedExamsRes.data || []) as unknown as PortalExamRow[];
    const publishedExamIds = publishedExams.map((e) => e.id);

    // Stage 2: Fetch class-scoped routines, exam schedules, published marks, and published results in ONE parallel batch.
    const [crRes, examSchedulesRes, marksRes, resultsRes] = await Promise.all([
      supabase
        .from("class_routines")
        .select(
          "id, class_id, section_id, subject_id, teacher_id, room_id, day_of_week, start_time, end_time, subjects(id, name), teachers(id, name, designation), rooms(id, name, room_type)"
        )
        .eq("class_id", student.class_id)
        .order("day_of_week", { ascending: true })
        .order("start_time", { ascending: true }),
      supabase
        .from("exam_schedules")
        .select(
          "id, exam_id, class_id, subject_id, exam_date, start_time, end_time, room_id, exams(id, name, exam_type, term, is_published), subjects(id, name, full_marks, pass_marks), rooms(id, name)"
        )
        .eq("class_id", student.class_id)
        .order("exam_date", { ascending: true })
        .order("start_time", { ascending: true }),
      publishedExamIds.length > 0
        ? supabase
            .from("marks")
            .select(
              `${MARK_COLUMNS}, subjects(id, name, full_marks, pass_marks, is_optional, has_theory, has_mcq, has_practical, theory_marks, mcq_marks, practical_marks), exams(id, name, exam_type, term)`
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
    ]);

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

    const scheduledExamIds = Array.from(
      new Set(
        (examSchedulesRes.data || [])
          .map((s) => (s as { exam_id?: string | null }).exam_id)
          .filter((id): id is string => Boolean(id))
      )
    );
    const allConfigExamIds = Array.from(new Set([...publishedExamIds, ...scheduledExamIds]));

    let marks: PortalMarkRow[] = (marksRes.data || []) as unknown as PortalMarkRow[];
    let results: PortalResultRow[] = (resultsRes.data || []) as unknown as PortalResultRow[];
    const examConfigMap = new Map<
      string,
      {
        full_marks: number;
        pass_marks?: number | null;
        weight_percent: number;
        has_theory?: boolean | null;
        has_mcq?: boolean | null;
        has_practical?: boolean | null;
        theory_marks?: number | null;
        mcq_marks?: number | null;
        practical_marks?: number | null;
      }
    >();
    if (allConfigExamIds.length > 0) {
      const relevantSubjectIds = Array.from(
        new Set(
          [
            ...marks.map((m) => {
              const rel = m.subjects as { id?: string } | Array<{ id?: string }> | null | undefined;
              const relId = Array.isArray(rel) ? rel[0]?.id : rel?.id;
              return relId || (m as { subject_id?: string | null }).subject_id;
            }),
            ...(examSchedulesRes.data || []).map((s) => {
              const row = s as {
                subject_id?: string | null;
                subjects?: { id?: string } | Array<{ id?: string }> | null;
              };
              const relId = Array.isArray(row.subjects)
                ? row.subjects[0]?.id
                : row.subjects?.id;
              return row.subject_id || relId;
            }),
          ].filter((id): id is string => Boolean(id))
        )
      );
      const configsRes =
        relevantSubjectIds.length === 0
          ? { data: [], error: null }
          : await (async () => {
              const primary = await supabase
                .from("exam_subject_config")
                .select(
                  "exam_id, subject_id, full_marks, pass_marks, weight_percent, has_theory, has_mcq, has_practical, theory_marks, mcq_marks, practical_marks"
                )
                .in("exam_id", allConfigExamIds)
                .in("subject_id", relevantSubjectIds);
              if (!primary.error) return primary;
              return supabase
                .from("exam_subject_config")
                .select("exam_id, subject_id, full_marks, weight_percent")
                .in("exam_id", allConfigExamIds)
                .in("subject_id", relevantSubjectIds);
            })();
      if (configsRes.error) {
        console.warn("[Portal Data] Optional query failed (examSubjectConfig):", configsRes.error);
      }

      for (const cfg of (configsRes.data || []) as Array<{
        exam_id: string;
        subject_id: string;
        full_marks?: number | null;
        pass_marks?: number | null;
        weight_percent?: number | null;
        has_theory?: boolean | null;
        has_mcq?: boolean | null;
        has_practical?: boolean | null;
        theory_marks?: number | null;
        mcq_marks?: number | null;
        practical_marks?: number | null;
      }>) {
        examConfigMap.set(`${cfg.exam_id}:${cfg.subject_id}`, {
          full_marks: Number(cfg.full_marks || 0),
          pass_marks: cfg.pass_marks != null ? Number(cfg.pass_marks) : null,
          weight_percent: Number(cfg.weight_percent ?? 100),
          has_theory: cfg.has_theory,
          has_mcq: cfg.has_mcq,
          has_practical: cfg.has_practical,
          theory_marks: cfg.theory_marks != null ? Number(cfg.theory_marks) : null,
          mcq_marks: cfg.mcq_marks != null ? Number(cfg.mcq_marks) : null,
          practical_marks: cfg.practical_marks != null ? Number(cfg.practical_marks) : null,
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
        const resolvedComponents =
          resolved && resolved.fullMarks > 0 && m.exams?.exam_type !== "mct"
            ? resolveEffectiveExamComponents({
                subject: m.subjects
                  ? {
                      full_marks: subjectFull,
                      has_theory: Boolean(m.subjects.has_theory),
                      has_mcq: Boolean(m.subjects.has_mcq),
                      has_practical: Boolean(m.subjects.has_practical),
                      theory_marks: Number(m.subjects.theory_marks ?? 0),
                      mcq_marks: Number(m.subjects.mcq_marks ?? 0),
                      practical_marks: Number(m.subjects.practical_marks ?? 0),
                    }
                  : null,
                examConfig: cfg,
                effectiveFullMarks: resolved.fullMarks,
              })
            : null;
        return {
          ...m,
          effective_full_marks: resolved && resolved.fullMarks > 0 ? resolved.fullMarks : null,
          effective_pass_marks: resolved && resolved.passMarks > 0 ? resolved.passMarks : null,
          effective_components: resolvedComponents,
        };
      });

      results =
        targetAcademicYear && resultsConcreteYears.length > 0
          ? rawResultsRows.filter((r) => (r.academic_year || "").trim() === targetAcademicYear)
          : rawResultsRows;

      // Compute merit position within the student's class for each published exam result
      if (results.length > 0 && student.class_id) {
        const resultExamIds = Array.from(new Set(results.map((r) => r.exam_id).filter(Boolean)));
        try {
          const { data: classPeers } = await supabase
            .from("students")
            .select("id, roll")
            .eq("class_id", student.class_id);

          const peerRollMap = new Map<string, string>();
          for (const p of (classPeers || []) as Array<{ id: string; roll?: string | null }>) {
            peerRollMap.set(p.id, String(p.roll ?? ""));
          }
          if (!peerRollMap.has(studentId)) {
            peerRollMap.set(studentId, String(student.roll ?? ""));
          }
          const classStudentIds = Array.from(peerRollMap.keys());

          const peerResultRows: Array<{
            student_id: string;
            exam_id: string;
            academic_year?: string | null;
            gpa?: number | null;
            grade?: string | null;
            total_marks?: number | null;
          }> = [];

          const PEER_CHUNK = 200;
          for (let i = 0; i < classStudentIds.length; i += PEER_CHUNK) {
            const chunk = classStudentIds.slice(i, i + PEER_CHUNK);
            const { data: chunkRows } = await supabase
              .from("results")
              .select("student_id, exam_id, academic_year, gpa, grade, total_marks")
              .in("exam_id", resultExamIds)
              .in("student_id", chunk);
            if (Array.isArray(chunkRows)) {
              peerResultRows.push(
                ...(chunkRows as Array<{
                  student_id: string;
                  exam_id: string;
                  academic_year?: string | null;
                  gpa?: number | null;
                  grade?: string | null;
                  total_marks?: number | null;
                }>)
              );
            }
          }

          results = results.map((resRow) => {
            const resYear = (resRow.academic_year || "").trim();
            const examRows = peerResultRows.filter((pr) => pr.exam_id === resRow.exam_id);
            const hasConcreteYears = examRows.some((pr) => Boolean((pr.academic_year || "").trim()));
            const scopedRows =
              resYear && hasConcreteYears
                ? examRows.filter((pr) => (pr.academic_year || "").trim() === resYear)
                : examRows;

            const deduped = new Map<
              string,
              { student_id: string; gpa: number; grade: string; total_marks: number; roll: string }
            >();
            for (const pr of scopedRows) {
              if (!deduped.has(pr.student_id)) {
                deduped.set(pr.student_id, {
                  student_id: pr.student_id,
                  gpa: Number(pr.gpa ?? 0),
                  grade: String(pr.grade ?? ""),
                  total_marks: Number(pr.total_marks ?? 0),
                  roll: peerRollMap.get(pr.student_id) ?? "",
                });
              }
            }
            if (!deduped.has(studentId)) {
              deduped.set(studentId, {
                student_id: studentId,
                gpa: Number(resRow.gpa ?? 0),
                grade: String(resRow.grade ?? ""),
                total_marks: Number(resRow.total_marks ?? 0),
                roll: String(student.roll ?? ""),
              });
            }

            const isFailRow = (entry: { grade: string; gpa: number }) =>
              entry.grade === "F" || entry.gpa <= 0;

            const compareRolls = (a: string, b: string) => {
              const na = Number.parseInt(a, 10);
              const nb = Number.parseInt(b, 10);
              if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) {
                return na - nb;
              }
              return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
            };

            const sorted = Array.from(deduped.values()).sort((a, b) => {
              const aFail = isFailRow(a);
              const bFail = isFailRow(b);
              if (!aFail && bFail) return -1;
              if (aFail && !bFail) return 1;
              if (b.gpa !== a.gpa) return b.gpa - a.gpa;
              if (b.total_marks !== a.total_marks) return b.total_marks - a.total_marks;
              return compareRolls(a.roll, b.roll);
            });

            let position: number | null = null;
            let currentRank = 1;
            sorted.forEach((entry, idx) => {
              if (idx > 0) {
                const prev = sorted[idx - 1];
                const sameTier = isFailRow(entry) === isFailRow(prev);
                const sameScore =
                  sameTier && entry.gpa === prev.gpa && entry.total_marks === prev.total_marks;
                if (!sameScore) {
                  currentRank = idx + 1;
                }
              }
              if (entry.student_id === studentId) {
                position = currentRank;
              }
            });

            return {
              ...resRow,
              position,
            };
          });
        } catch (rankErr) {
          console.warn("[Portal Data] Optional merit position calculation failed:", rankErr);
        }
      }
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

    const rawFeesStartMonth = Number(student.fees_start_month ?? 1);
    const feesStartMonth = Number.isFinite(rawFeesStartMonth)
      ? Math.min(12, Math.max(1, Math.trunc(rawFeesStartMonth)))
      : 1;

    // Build monthly schedule for the student's enrolled months in the academic year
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

    for (let m = feesStartMonth; m <= 12; m++) {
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

    // 9. Published Homework / Syllabus & Hifz Progress (best-effort so pre-migration DBs never fail)
    let studyMaterials: Record<string, unknown>[] = [];
    let hifzProgress: Record<string, unknown>[] = [];
    try {
      const dbDyn = supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
      const [matRes, hifzRes] = await Promise.all([
        dbDyn
          .from("academic_materials")
          .select("id, material_type, title, description, due_date, attachment_url, created_by_name, created_at, subjects(name), section_id")
          .eq("class_id", student.class_id)
          .eq("is_published", true)
          .in("material_type", ["homework", "syllabus"])
          .order("created_at", { ascending: false })
          .limit(60),
        dbDyn
          .from("hifz_progress_logs")
          .select("id, log_date, track_type, para_number, surah_name, sabaq, sabqi, amukhta, lines_memorized, quality_rating, completed_paras, remarks, teachers(name)")
          .eq("student_id", student.id)
          .order("log_date", { ascending: false })
          .limit(60),
      ]);
      if (!matRes.error && Array.isArray(matRes.data)) {
        studyMaterials = (matRes.data as Array<Record<string, unknown>>).filter(
          (m) => !m.section_id || m.section_id === student.section_id
        );
      }
      if (!hifzRes.error && Array.isArray(hifzRes.data)) {
        hifzProgress = hifzRes.data as Array<Record<string, unknown>>;
      }
    } catch {
      // Optional residential/study tables may not exist yet
    }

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
        availableGateways: PaymentGatewayManager.getAvailableOnlineGateways(),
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
      calendarEvents: calendarEventsRes?.data || [],
      studyMaterials,
      hifzProgress,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load portal data") },
      { status: 500 }
    );
  }
}

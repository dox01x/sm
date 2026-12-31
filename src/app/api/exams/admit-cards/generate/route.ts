import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { compareStudentRoll } from "@/lib/class-normalization";
import {
  PORTAL_SESSION_COOKIE,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { formatZodError } from "@/lib/schemas/api";
import { formatDhakaDate } from "@/lib/date-utils";
import { SCHOOL_INFO_COLUMNS } from "@/lib/supabase/select-columns";
import {
  generateAdmitCardHtml,
  generateBulkAdmitCardsHtml,
  type AdmitCardData,
  type ExamScheduleItem,
  type SchoolInfo as PrintSchoolInfo,
} from "@/lib/print-document-builder";
import {
  extractRelName,
  issueOrReuseAdmitSerial,
  loadAdmitEligibilityBatch,
  type AdmitStudentRow,
} from "@/lib/exams/admit-card-server";

export const dynamic = "force-dynamic";

const generateAdmitCardSchema = z.object({
  exam_id: z.uuid("A valid exam_id is required"),
  student_ids: z
    .array(z.uuid("Invalid student_id"))
    .min(1, "Select at least one student")
    .max(250, "Cannot generate more than 250 admit cards at once")
    .optional(),
  layout: z.enum(["single", "bulk"]).optional(),
  academic_year: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "academic_year must be a 4-digit year")
    .optional(),
});

interface ScheduleQueryRow {
  class_id: string;
  exam_date: string | null;
  start_time: string | null;
  end_time: string | null;
  subjects: { name?: string | null } | { name?: string | null }[] | null;
  rooms: { name?: string | null } | { name?: string | null }[] | null;
}

interface SeatPlanRow {
  class_id: string;
  section_id: string | null;
  rooms: { name?: string | null } | { name?: string | null }[] | null;
}

function formatTimeRange(start?: string | null, end?: string | null): string {
  const s = start ? String(start).slice(0, 5) : "";
  const e = end ? String(end).slice(0, 5) : "";
  if (s && e) return `${s} – ${e}`;
  return s || "TBA";
}

function resolveStudentRoomFromSeatPlans(
  seatPlans: SeatPlanRow[],
  classId: string,
  sectionId: string | null
): string | null {
  const exactSection = seatPlans.find(
    (sp) => sp.class_id === classId && Boolean(sectionId) && sp.section_id === sectionId
  );
  if (exactSection) {
    const roomName = extractRelName(exactSection.rooms);
    if (roomName) return roomName;
  }
  const byClass = seatPlans.find((sp) => sp.class_id === classId);
  return byClass ? extractRelName(byClass.rooms) : null;
}

export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = generateAdmitCardSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { exam_id, layout, academic_year } = parsed.data;
    let db: SupabaseClient<Database>;
    let targetStudentIds: string[] = [];
    let actorUserId: string | null = null;
    let isPortalCaller = false;
    let staffRole: string | null = null;

    // 1. Authenticate Staff OR Student Portal session
    const staffAuth = await requireRole([
      "super_admin",
      "admin",
      "exam_controller",
      "accountant",
      "class_teacher",
    ]);

    if (!(staffAuth instanceof NextResponse)) {
      db = staffAuth.supabase;
      staffRole = staffAuth.role;
      actorUserId = staffAuth.synthetic ? null : staffAuth.user.id;
      targetStudentIds = Array.from(new Set(parsed.data.student_ids || []));
      if (targetStudentIds.length === 0) {
        return NextResponse.json(
          { success: false, error: "Select at least one student" },
          { status: 400 }
        );
      }

      const rl = await checkDistributedRateLimit({
        key: `admit_generate:staff:${staffAuth.user.id}`,
        maxAttempts: 40,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { success: false, error: "Too many admit card requests. Please wait a moment." },
          { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
        );
      }
    } else {
      // Try signed Student/Guardian Portal cookie
      const portalSession = verifyPortalSessionPayload(
        request.cookies.get(PORTAL_SESSION_COOKIE)?.value
      );
      if (!portalSession) {
        return staffAuth;
      }

      try {
        db = createAdminClient();
      } catch {
        db = await createServerSupabaseClient();
      }

      const validSession = await isPortalSessionVersionValid(db, portalSession);
      if (!validSession) {
        return NextResponse.json(
          { success: false, error: "Student portal session expired. Please sign in again." },
          { status: 401 }
        );
      }

      const rl = await checkDistributedRateLimit({
        key: `admit_generate:portal:${portalSession.studentId}`,
        maxAttempts: 20,
        windowSeconds: 60,
      });
      if (!rl.allowed) {
        return NextResponse.json(
          { success: false, error: "Too many requests. Please wait a moment." },
          { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
        );
      }

      isPortalCaller = true;
      // Strict IDOR prevention: portal can ONLY generate for its authenticated student
      targetStudentIds = [portalSession.studentId];
    }

    // 2. Load student rows & enforce class_teacher scope
    const { data: studentRows, error: studentsErr } = await db
      .from("students")
      .select(
        "id, student_id, name, roll, class_id, section_id, father_name, mother_name, date_of_birth, group_name, photo_url, status, classes(id, name), sections(id, name)"
      )
      .in("id", targetStudentIds);

    if (studentsErr) {
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(studentsErr, "Failed to load student records"),
        },
        { status: 500 }
      );
    }

    const fetchedStudents = (
      (studentRows || []) as unknown as AdmitStudentRow[]
    ).sort((a, b) => compareStudentRoll(a.roll, b.roll));
    if (fetchedStudents.length === 0) {
      return NextResponse.json(
        { success: false, error: "No matching students found" },
        { status: 404 }
      );
    }

    if (staffRole === "class_teacher" && actorUserId) {
      const { data: assigned, error: assignErr } = await getAssignedClasses(
        db,
        actorUserId
      );
      if (assignErr) {
        return NextResponse.json(
          {
            success: false,
            error: sanitizeApiError(assignErr, "Failed to verify assigned classes"),
          },
          { status: 500 }
        );
      }
      const assignedSet = new Set(
        assigned.map((a) => `${a.class_id}:${a.section_id}`)
      );
      const unauthorized = fetchedStudents.find(
        (s) => !assignedSet.has(`${s.class_id}:${s.section_id ?? ""}`)
      );
      if (unauthorized) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Forbidden: You can only generate admit cards for your assigned students.",
          },
          { status: 403 }
        );
      }
    }

    // Preserve requested order (or roll order)
    const studentById = new Map(fetchedStudents.map((s) => [s.id, s]));
    const orderedStudents = targetStudentIds
      .map((id) => studentById.get(id))
      .filter((s): s is AdmitStudentRow => Boolean(s));

    // 3. Authoritative Backend Fee Gating & Super Admin Override Check
    const { exam, academicYear, eligibilityByStudentId } =
      await loadAdmitEligibilityBatch({
        supabase: db,
        examId: exam_id,
        students: orderedStudents,
        // Allow authenticated staff to generate for a specific session year (e.g., cross-year fee collection);
        // student portal always stays pinned to the institution's active academic year.
        academicYearOverride: isPortalCaller ? null : (academic_year ?? null),
      });

    if (!exam) {
      return NextResponse.json(
        { success: false, error: "Examination not found" },
        { status: 404 }
      );
    }

    const blockedStudents: Array<{
      student_id: string;
      student_name: string;
      roll: string;
      class_name: string;
      required_amount: number;
      paid_amount: number;
      remaining_amount: number;
      override_status: string;
    }> = [];

    for (const stu of orderedStudents) {
      const elig = eligibilityByStudentId.get(stu.id);
      if (!elig || !elig.eligible) {
        blockedStudents.push({
          student_id: stu.id,
          student_name: stu.name,
          roll: stu.roll,
          class_name: extractRelName(stu.classes) || "—",
          required_amount: elig?.requiredAmount ?? 0,
          paid_amount: elig?.paidAmount ?? 0,
          remaining_amount: elig?.remainingAmount ?? 0,
          override_status: elig?.overrideStatus ?? "none",
        });
      }
    }

    if (blockedStudents.length > 0) {
      const first = blockedStudents[0];
      const msg =
        blockedStudents.length === 1
          ? first.override_status === "pending"
            ? `Admit card blocked for ${first.student_name}: ${exam.name} fee is unpaid and Super Admin approval is still pending.`
            : first.override_status === "rejected"
              ? `Admit card blocked for ${first.student_name}: ${exam.name} fee is unpaid and the override request was rejected.`
              : `Admit card blocked for ${first.student_name}: fee for ${exam.name} has not been paid. Collect the exam fee or obtain Super Admin override approval.`
          : `Admit card generation blocked: ${blockedStudents.length} student(s) have unpaid fees for ${exam.name} without Super Admin override approval.`;

      return NextResponse.json(
        {
          success: false,
          code: "EXAM_FEE_UNPAID",
          error: msg,
          exam_id: exam.id,
          exam_name: exam.name,
          blocked_students: blockedStudents,
        },
        { status: 403 }
      );
    }

    // 4. Load school info, exam schedules, routine instructions, and seat plan halls
    const classIds = Array.from(
      new Set(orderedStudents.map((s) => s.class_id).filter(Boolean))
    );

    const [schoolRes, schedRes, seatPlanRes, routineCfgRes] = await Promise.all([
      db.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle(),
      classIds.length > 0
        ? db
            .from("exam_schedules")
            .select("class_id, exam_date, start_time, end_time, subjects(name), rooms(name)")
            .eq("exam_id", exam.id)
            .in("class_id", classIds)
            .order("exam_date", { ascending: true })
            .order("start_time", { ascending: true })
        : Promise.resolve({ data: [] as ScheduleQueryRow[], error: null }),
      classIds.length > 0
        ? db
            .from("exam_seat_plans")
            .select("class_id, section_id, rooms(name)")
            .eq("exam_id", exam.id)
            .in("class_id", classIds)
        : Promise.resolve({ data: [] as SeatPlanRow[], error: null }),
      db
        .from("exam_routine_configs")
        .select("instructions")
        .eq("exam_id", exam.id)
        .maybeSingle()
        .then(
          (res) => res,
          () => ({ data: null, error: null })
        ),
    ]);

    const school = (schoolRes.data as unknown as PrintSchoolInfo | null) ?? null;

    const scheduleByClass = new Map<string, ExamScheduleItem[]>();
    for (const row of (schedRes.data || []) as unknown as ScheduleQueryRow[]) {
      const dateStr = row.exam_date
        ? formatDhakaDate(row.exam_date, {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : "TBA";
      const dayStr = row.exam_date
        ? formatDhakaDate(row.exam_date, { weekday: "short" })
        : "";
      const list = scheduleByClass.get(row.class_id) || [];
      list.push({
        date: dateStr,
        day: dayStr,
        subject: extractRelName(row.subjects) || "Subject",
        time: formatTimeRange(row.start_time, row.end_time),
        room: extractRelName(row.rooms) || undefined,
      });
      scheduleByClass.set(row.class_id, list);
    }

    const seatPlans = (seatPlanRes.data || []) as unknown as SeatPlanRow[];

    let customInstructions: string[] | undefined;
    const rawInstructions = (routineCfgRes?.data as { instructions?: unknown } | null)
      ?.instructions;
    if (Array.isArray(rawInstructions)) {
      const cleaned = rawInstructions
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean)
        .slice(0, 4);
      if (cleaned.length > 0) customInstructions = cleaned;
    }

    // 5. Issue or reuse persisted verification serials for QR verification
    const cardsData: AdmitCardData[] = [];
    const serials: Record<string, string> = {};

    for (const stu of orderedStudents) {
      const elig = eligibilityByStudentId.get(stu.id)!;
      const className = extractRelName(stu.classes) || "—";
      const sectionName = extractRelName(stu.sections) || undefined;
      const schedule = scheduleByClass.get(stu.class_id) || [];
      const hallFromSeatPlan = resolveStudentRoomFromSeatPlans(
        seatPlans,
        stu.class_id,
        stu.section_id
      );
      const firstScheduleRoom = schedule.find((item) => item.room)?.room;
      const hallOrCenter = hallFromSeatPlan || firstScheduleRoom || "Main Campus";

      const serialNo = await issueOrReuseAdmitSerial({
        supabase: db,
        studentId: stu.id,
        studentName: stu.name,
        studentRoll: stu.roll,
        className,
        sectionName: sectionName ?? null,
        studentCode: stu.student_id || null,
        examId: exam.id,
        examName: exam.name,
        academicYear,
        eligibilityReason:
          elig.eligibilityReason === "super_admin_override"
            ? "super_admin_override"
            : "fee_paid",
        overrideRequestId: elig.overrideRequest?.id ?? null,
        issuedByUserId: isPortalCaller ? null : actorUserId,
      });

      serials[stu.id] = serialNo;
      cardsData.push({
        serialNo,
        examName: exam.name,
        academicYear,
        studentName: stu.name,
        fatherName: stu.father_name || undefined,
        motherName: stu.mother_name || undefined,
        dateOfBirth: stu.date_of_birth || undefined,
        groupName: stu.group_name || undefined,
        className,
        sectionName,
        roll: stu.roll,
        studentId: stu.student_id || undefined,
        hallOrCenter,
        studentPhotoUrl: stu.photo_url || undefined,
        clearanceStatus:
          elig.eligibilityReason === "super_admin_override"
            ? "Approved Override"
            : "Fee Cleared",
        schedule,
        instructions: customInstructions,
      });
    }

    const effectiveLayout =
      layout || (cardsData.length === 1 ? "single" : "bulk");
    const html =
      effectiveLayout === "single" && cardsData.length === 1
        ? generateAdmitCardHtml(cardsData[0], school)
        : generateBulkAdmitCardsHtml(cardsData, school);

    return NextResponse.json({
      success: true,
      data: {
        html,
        cards_count: cardsData.length,
        exam_id: exam.id,
        exam_name: exam.name,
        serials,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        error: sanitizeApiError(err, "Failed to generate admit card"),
      },
      { status: 500 }
    );
  }
}

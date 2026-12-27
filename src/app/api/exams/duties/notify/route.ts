import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { formatZodError } from "@/lib/schemas/api";
import { sendSms } from "@/lib/sms-gateway";
import { buildExamDutyMessage } from "@/lib/teacher-notify";

export const dynamic = "force-dynamic";

const dutySubjectSchema = z.object({
  className: z.string().trim().min(1).max(80),
  subjectName: z.string().trim().min(1).max(120),
  teacherNames: z.array(z.string().trim().min(1).max(120)).max(20).optional().default([]),
});

const notifyDutiesSchema = z.object({
  examId: z.string().uuid("Invalid exam ID"),
  examName: z.string().trim().min(1).max(160),
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid exam date"),
  dayName: z.string().trim().max(40).optional().default(""),
  shiftName: z.string().trim().max(80).optional().default(""),
  startTime: z.string().trim().max(40).optional().default(""),
  endTime: z.string().trim().max(40).optional().default(""),
  assignments: z
    .array(
      z.object({
        teacherId: z.string().uuid("Invalid teacher ID"),
        roomName: z.string().trim().min(1).max(80),
        studentCount: z.number().int().min(0).max(10000).optional(),
        seatedSummary: z.string().trim().max(240).optional(),
        subjects: z.array(dutySubjectSchema).max(30).optional(),
      })
    )
    .min(1, "At least one invigilator assignment is required")
    .max(200),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user } = auth;

    const rl = await checkDistributedRateLimit({
      key: `exam_duties_notify:user:${user.id}`,
      maxAttempts: 20,
      windowSeconds: 300,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many SMS notification requests. Please wait before retrying." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = notifyDutiesSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { examId, examName, examDate, dayName, shiftName, startTime, endTime, assignments } = parsed.data;
    const teacherIds = Array.from(new Set(assignments.map((a) => a.teacherId)));

    const [{ data: examRow, error: examErr }, { data: teachers, error: tErr }, { data: schoolInfo }] = await Promise.all([
      supabase.from("exams").select("id, name").eq("id", examId).maybeSingle(),
      supabase.from("teachers").select("id, name, phone").in("id", teacherIds),
      supabase.from("school_info").select("name").limit(1).maybeSingle(),
    ]);

    if (examErr || tErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(examErr || tErr, "Failed to verify exam and teacher contacts") },
        { status: 500 }
      );
    }
    if (!examRow) {
      return NextResponse.json(
        { success: false, error: "Exam not found" },
        { status: 404 }
      );
    }

    const verifiedExamName = examRow.name || examName;
    const schoolName = schoolInfo?.name || "School";
    const teacherMap = new Map((teachers || []).map((t) => [t.id, t]));
    const todayBD = getBangladeshLocalDateString();

    const shiftKey = (shiftName || `${startTime}-${endTime}` || "default")
      .toLowerCase()
      .replace(/\s+/g, "_")
      .slice(0, 60);
    const dedupeTag = `exam_duty:${examId}:${examDate}:${shiftKey}`;
    const alreadySentPhones = new Set<string>();
    try {
      const { data: logs } = await (supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            eq: (c: string, v: string) => {
              eq: (c: string, v: string) => Promise<{ data: Array<{ phone: string }> | null }>;
            };
          };
        };
      })
        .from("sms_logs")
        .select("phone")
        .eq("sms_type", dedupeTag)
        .eq("sent_date", todayBD);
      for (const row of logs || []) {
        if (row.phone) alreadySentPhones.add(row.phone);
      }
    } catch {
      // sms_logs table may not exist pre-migration
    }

    let sentCount = 0;
    let skippedCount = 0;
    const seenTeachers = new Set<string>();
    const smsLogRows: Array<Record<string, unknown>> = [];

    for (const a of assignments) {
      if (seenTeachers.has(a.teacherId)) {
        skippedCount++;
        continue;
      }
      seenTeachers.add(a.teacherId);

      const teacher = teacherMap.get(a.teacherId);
      const phone = (teacher?.phone || "").trim();
      if (!phone || alreadySentPhones.has(phone)) {
        skippedCount++;
        continue;
      }

      const msg = buildExamDutyMessage({
        schoolName,
        teacherName: teacher?.name || "Faculty",
        examName: verifiedExamName,
        examDate,
        dayName,
        shiftName,
        startTime,
        endTime,
        roomName: a.roomName,
        studentCount: a.studentCount,
        seatedSummary: a.seatedSummary,
        subjects: a.subjects,
      });
      const res = await sendSms(phone, msg);
      if (res.success) {
        sentCount++;
        alreadySentPhones.add(phone);
        smsLogRows.push({
          phone,
          sms_type: dedupeTag,
          message: msg,
          status: "sent",
          gateway: res.gateway || null,
          actor_id: user.id,
          sent_date: todayBD,
        });
      } else {
        skippedCount++;
      }
    }

    if (smsLogRows.length > 0) {
      try {
        await (supabase as unknown as {
          from: (t: string) => { insert: (rows: unknown) => Promise<unknown> };
        })
          .from("sms_logs")
          .insert(smsLogRows);
      } catch {
        // ignore if sms_logs not yet migrated
      }
    }

    return NextResponse.json({
      success: true,
      sentCount,
      skippedCount,
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to send invigilation SMS") },
      { status: 500 }
    );
  }
}

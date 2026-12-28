import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getDhakaDateString } from "@/lib/date-utils";
import {
    DEFAULT_LATE_CUTOFF_TIME,
    getDhakaTimeMinutes,
    parseStudentIdCardQr,
    parseTimeToMinutes,
    resolveQrAttendanceStatus,
} from "@/lib/attendance/qr-attendance";
import { isStudentActive } from "@/lib/students/status";
import { attendanceQrScanSchema, formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

interface ScannedStudentRow {
    id: string;
    student_id: string | null;
    roll: string;
    name: string;
    class_id: string;
    section_id: string;
    photo_url?: string | null;
    status?: string | null;
}

interface ExistingAttendanceRow {
    id: string;
    status: string;
    source?: string | null;
    check_in_time?: string | null;
    locked_by_leave_id?: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
    if (!err) return false;
    return (
        err.code === "42703" ||
        err.code === "PGRST204" ||
        /column .* does not exist|schema cache/i.test(err.message || "")
    );
}

export async function POST(req: NextRequest) {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const rl = await checkDistributedRateLimit({
        key: `att_qr_scan:user:${user.id}`,
        maxAttempts: 120,
        windowSeconds: 60,
    });
    if (!rl.allowed) {
        return NextResponse.json(
            {
                success: false,
                error: "Too many QR scans in a short window. Pause briefly and try again.",
            },
            { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
        );
    }

    let rawBody: unknown;
    try {
        rawBody = await req.json();
    } catch {
        return NextResponse.json(
            { success: false, error: "Invalid JSON body" },
            { status: 400 }
        );
    }

    const parsed = attendanceQrScanSchema.safeParse(rawBody);
    if (!parsed.success) {
        return NextResponse.json(
            { success: false, error: formatZodError(parsed.error) },
            { status: 400 }
        );
    }

    const {
        code,
        att_date,
        mode,
        late_after,
        class_id: scopedClassId,
        section_id: scopedSectionId,
        restrict_to_scope,
    } = parsed.data;

    const todayDhaka = getDhakaDateString();
    const targetDate = att_date || todayDhaka;
    if (targetDate > todayDhaka) {
        return NextResponse.json(
            {
                success: false,
                error: `Cannot record attendance for a future date (${targetDate}). Select today (${todayDhaka}) or an earlier date.`,
            },
            { status: 400 }
        );
    }

    // Verify class_teacher assignments up front (fail-closed)
    let assignedSet: Set<string> | null = null;
    if (role === "class_teacher") {
        const { data: assignments, error: assignErr } = await getAssignedClasses(supabase, user.id);
        if (assignErr) {
            return NextResponse.json(
                {
                    success: false,
                    error: sanitizeApiError(assignErr, "Failed to verify class assignments"),
                },
                { status: 500 }
            );
        }
        if (assignments.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Forbidden: No class assignments found for your account",
                },
                { status: 403 }
            );
        }
        assignedSet = new Set(assignments.map((a) => `${a.class_id}:${a.section_id}`));

        if (
            restrict_to_scope &&
            scopedClassId &&
            scopedSectionId &&
            !assignedSet.has(`${scopedClassId}:${scopedSectionId}`)
        ) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Unauthorized: You can only scan attendance for your assigned class and section",
                },
                { status: 403 }
            );
        }
    }

    const parsedQr = parseStudentIdCardQr(code);
    if (!parsedQr) {
        return NextResponse.json(
            {
                success: false,
                code: "INVALID_QR",
                error: "Unrecognized QR code. Scan a Basurhat Model Madrasah student ID card or enter a valid Student ID.",
            },
            { status: 400 }
        );
    }

    const studentColsWithStatus =
        "id, student_id, roll, name, class_id, section_id, photo_url, status";
    const studentColsFallback = "id, student_id, roll, name, class_id, section_id, photo_url";

    const lookupStudent = async (
        cols: string
    ): Promise<{
        data: ScannedStudentRow | null;
        ambiguous?: boolean;
        error: { code?: string; message?: string } | null;
    }> => {
        if (parsedQr.kind === "uuid") {
            const res = await supabase
                .from("students")
                .select(cols)
                .eq("id", parsedQr.uuid)
                .maybeSingle();
            return {
                data: (res.data as unknown as ScannedStudentRow | null) ?? null,
                error: res.error,
            };
        }

        const exactRes = await supabase
            .from("students")
            .select(cols)
            .eq("student_id", parsedQr.code)
            .limit(2);
        if (exactRes.error) {
            return { data: null, error: exactRes.error };
        }
        const exactRows = (exactRes.data as unknown as ScannedStudentRow[] | null) ?? [];
        if (exactRows.length > 1) {
            return { data: null, ambiguous: true, error: null };
        }
        if (exactRows.length === 1) {
            return { data: exactRows[0], error: null };
        }

        const escapedCode = parsedQr.code.replace(/[\\%_]/g, "\\$&");
        const ilikeRes = await supabase
            .from("students")
            .select(cols)
            .ilike("student_id", escapedCode)
            .limit(2);
        if (ilikeRes.error) {
            return { data: null, error: ilikeRes.error };
        }
        const ilikeRows = (ilikeRes.data as unknown as ScannedStudentRow[] | null) ?? [];
        if (ilikeRows.length > 1) {
            return { data: null, ambiguous: true, error: null };
        }
        return { data: ilikeRows[0] ?? null, error: null };
    };

    let stuRes = await lookupStudent(studentColsWithStatus);
    if (isMissingColumnError(stuRes.error)) {
        stuRes = await lookupStudent(studentColsFallback);
    }

    if (stuRes.error) {
        return NextResponse.json(
            {
                success: false,
                error: sanitizeApiError(stuRes.error, "Failed to look up student record"),
            },
            { status: 500 }
        );
    }

    if (stuRes.ambiguous) {
        return NextResponse.json(
            {
                success: false,
                code: "AMBIGUOUS_STUDENT_ID",
                error: "Multiple students share this Student ID. Scan the QR code on the student's ID card instead.",
            },
            { status: 409 }
        );
    }

    const student = stuRes.data;
    if (!student) {
        return NextResponse.json(
            {
                success: false,
                code: "STUDENT_NOT_FOUND",
                error:
                    role === "class_teacher"
                        ? "Student not found in your assigned class and section. Verify this ID card belongs to your class."
                        : "No student found for this ID card QR. Reprint the student's ID card if it is from an older session.",
            },
            { status: 404 }
        );
    }

    if (role === "class_teacher" && assignedSet) {
        if (!assignedSet.has(`${student.class_id}:${student.section_id}`)) {
            return NextResponse.json(
                {
                    success: false,
                    code: "FORBIDDEN_SCOPE",
                    error: "Unauthorized: This student belongs to a class outside your assignment.",
                },
                { status: 403 }
            );
        }
    }

    const [classRes, sectionRes] = await Promise.all([
        supabase.from("classes").select("name").eq("id", student.class_id).maybeSingle(),
        supabase.from("sections").select("name").eq("id", student.section_id).maybeSingle(),
    ]);
    const className = classRes.data?.name || "Class";
    const sectionName = sectionRes.data?.name || "Section";

    const studentPayload = {
        id: student.id,
        student_id: student.student_id,
        roll: student.roll,
        name: student.name,
        class_id: student.class_id,
        section_id: student.section_id,
        class_name: className,
        section_name: sectionName,
        photo_url: student.photo_url ?? null,
    };

    if (!isStudentActive(student.status)) {
        return NextResponse.json(
            {
                success: false,
                code: "STUDENT_INACTIVE",
                error: `${student.name} (Roll ${student.roll}) is currently inactive and cannot be marked.`,
                student: studentPayload,
            },
            { status: 400 }
        );
    }

    if (restrict_to_scope) {
        const wrongClass = Boolean(scopedClassId && student.class_id !== scopedClassId);
        const wrongSection = Boolean(scopedSectionId && student.section_id !== scopedSectionId);
        if (wrongClass || wrongSection) {
            return NextResponse.json(
                {
                    success: false,
                    code: "OUT_OF_SCOPE",
                    error: `${student.name} (Roll ${student.roll}) belongs to ${className} · ${sectionName}, not the selected section.`,
                    student: studentPayload,
                },
                { status: 409 }
            );
        }
    }

    // Check existing record for this student on targetDate
    const rawDb = supabase as unknown as {
        from: (t: string) => {
            select: (cols: string) => {
                eq: (c: string, v: string) => {
                    eq: (c2: string, v2: string) => {
                        maybeSingle: () => Promise<{
                            data: ExistingAttendanceRow | null;
                            error: { code?: string; message?: string } | null;
                        }>;
                    };
                };
            };
            upsert: (
                row: Record<string, unknown>,
                opts: { onConflict: string }
            ) => Promise<{ error: { code?: string; message?: string } | null }>;
        };
    };

    let existingRes = await rawDb
        .from("attendance_records")
        .select("id, status, source, check_in_time, locked_by_leave_id, created_at, updated_at")
        .eq("student_id", student.id)
        .eq("att_date", targetDate)
        .maybeSingle();

    if (isMissingColumnError(existingRes.error)) {
        existingRes = await rawDb
            .from("attendance_records")
            .select("id, status, source, created_at, updated_at")
            .eq("student_id", student.id)
            .eq("att_date", targetDate)
            .maybeSingle();
    }

    if (existingRes.error) {
        return NextResponse.json(
            {
                success: false,
                error: sanitizeApiError(existingRes.error, "Failed to check existing attendance"),
            },
            { status: 500 }
        );
    }

    const existing = existingRes.data;
    if (existing?.locked_by_leave_id) {
        return NextResponse.json(
            {
                success: false,
                code: "LEAVE_LOCKED",
                error: `${student.name} is on approved leave for ${targetDate}.`,
                student: studentPayload,
            },
            { status: 409 }
        );
    }

    const lateAfterMinutes =
        parseTimeToMinutes(late_after) ??
        parseTimeToMinutes(DEFAULT_LATE_CUTOFF_TIME) ??
        510;
    const now = new Date();
    const nowIso = now.toISOString();
    const targetStatus = resolveQrAttendanceStatus({
        mode,
        attDate: targetDate,
        todayDhaka,
        nowMinutesDhaka: getDhakaTimeMinutes(now),
        lateAfterMinutes,
    });

    const previousStatus = existing?.status ? existing.status.toUpperCase().trim() : null;

    if (existing && previousStatus === targetStatus) {
        return NextResponse.json({
            success: true,
            alreadyMarked: true,
            updated: false,
            status: targetStatus,
            previousStatus,
            attDate: targetDate,
            checkInTime: existing.check_in_time ?? existing.updated_at ?? existing.created_at ?? null,
            student: studentPayload,
        });
    }

    const checkInTimeValue = targetStatus === "A" ? null : nowIso;
    let upsertRes = await rawDb.from("attendance_records").upsert(
        {
            student_id: student.id,
            class_id: student.class_id,
            section_id: student.section_id,
            att_date: targetDate,
            status: targetStatus,
            source: "qr",
            check_in_time: checkInTimeValue,
        },
        { onConflict: "student_id,att_date" }
    );

    if (isMissingColumnError(upsertRes.error)) {
        upsertRes = await rawDb.from("attendance_records").upsert(
            {
                student_id: student.id,
                class_id: student.class_id,
                section_id: student.section_id,
                att_date: targetDate,
                status: targetStatus,
                source: "qr",
            },
            { onConflict: "student_id,att_date" }
        );
    }

    if (upsertRes.error) {
        return NextResponse.json(
            {
                success: false,
                error: sanitizeApiError(upsertRes.error, "Failed to save scanned attendance"),
            },
            { status: 500 }
        );
    }

    return NextResponse.json({
        success: true,
        alreadyMarked: false,
        updated: Boolean(existing),
        status: targetStatus,
        previousStatus,
        attDate: targetDate,
        checkInTime: checkInTimeValue,
        student: studentPayload,
    });
}

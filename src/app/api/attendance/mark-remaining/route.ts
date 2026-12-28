import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getDhakaDateString } from "@/lib/date-utils";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { isStudentActive } from "@/lib/students/status";
import { attendanceMarkRemainingSchema, formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const CHUNK_SIZE = 500;

interface StudentRow {
    id: string;
    status?: string | null;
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
        key: `att_mark_remaining:user:${user.id}`,
        maxAttempts: 20,
        windowSeconds: 60,
    });
    if (!rl.allowed) {
        return NextResponse.json(
            {
                success: false,
                error: "Too many bulk attendance updates. Wait a moment and try again.",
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

    const parsed = attendanceMarkRemainingSchema.safeParse(rawBody);
    if (!parsed.success) {
        return NextResponse.json(
            { success: false, error: formatZodError(parsed.error) },
            { status: 400 }
        );
    }

    const { class_id, section_id, att_date, status, source } = parsed.data;

    const todayDhaka = getDhakaDateString();
    if (att_date > todayDhaka) {
        return NextResponse.json(
            {
                success: false,
                error: `Cannot mark attendance for a future date (${att_date}). Attendance can only be recorded up to today (${todayDhaka}).`,
            },
            { status: 400 }
        );
    }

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
        const allowed = assignments.some(
            (a) => a.class_id === class_id && a.section_id === section_id
        );
        if (!allowed) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Unauthorized: You can only manage attendance for your assigned class and section",
                },
                { status: 403 }
            );
        }
    }

    const fetchStudents = (cols: string) =>
        fetchAllPages<StudentRow>((from, to) =>
            supabase
                .from("students")
                .select(cols)
                .eq("class_id", class_id)
                .eq("section_id", section_id)
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                data: StudentRow[] | null;
                error: PostgrestError | null;
            }>
        );

    let studentsRes = await fetchStudents("id, status");
    if (isMissingColumnError(studentsRes.error)) {
        studentsRes = await fetchStudents("id");
    }

    if (studentsRes.error) {
        return NextResponse.json(
            {
                success: false,
                error: sanitizeApiError(studentsRes.error, "Failed to load students"),
            },
            { status: 500 }
        );
    }

    const activeStudents = (studentsRes.data ?? []).filter((s) =>
        isStudentActive(s.status)
    );

    if (activeStudents.length === 0) {
        return NextResponse.json({
            success: true,
            data: {
                markedCount: 0,
                alreadyMarkedCount: 0,
                totalActiveStudents: 0,
                status,
                attDate: att_date,
            },
        });
    }

    const existingRes = await fetchAllPages<{ student_id: string }>((from, to) =>
        supabase
            .from("attendance_records")
            .select("student_id")
            .eq("class_id", class_id)
            .eq("section_id", section_id)
            .eq("att_date", att_date)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { student_id: string }[] | null;
            error: PostgrestError | null;
        }>
    );

    if (existingRes.error) {
        return NextResponse.json(
            {
                success: false,
                error: sanitizeApiError(existingRes.error, "Failed to load existing attendance records"),
            },
            { status: 500 }
        );
    }

    const markedSet = new Set((existingRes.data ?? []).map((r) => r.student_id));
    const unmarkedStudents = activeStudents.filter((s) => !markedSet.has(s.id));

    for (let i = 0; i < unmarkedStudents.length; i += CHUNK_SIZE) {
        const chunk = unmarkedStudents.slice(i, i + CHUNK_SIZE).map((s) => ({
            student_id: s.id,
            class_id,
            section_id,
            att_date,
            status,
            source,
        }));
        const { error: upsertErr } = await supabase
            .from("attendance_records")
            .upsert(chunk, { onConflict: "student_id,att_date" });
        if (upsertErr) {
            return NextResponse.json(
                {
                    success: false,
                    error: sanitizeApiError(upsertErr, "Failed to mark remaining students"),
                },
                { status: 500 }
            );
        }
    }

    return NextResponse.json({
        success: true,
        data: {
            markedCount: unmarkedStudents.length,
            alreadyMarkedCount: activeStudents.length - unmarkedStudents.length,
            totalActiveStudents: activeStudents.length,
            status,
            attDate: att_date,
        },
    });
}

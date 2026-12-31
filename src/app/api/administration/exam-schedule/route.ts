import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { EXAM_SCHEDULE_COLUMNS } from "@/lib/supabase/select-columns";
import { examScheduleUpsertSchema, formatZodError } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const examId = searchParams.get("exam_id");
        const classId = searchParams.get("class_id");
        const subjectId = searchParams.get("subject_id");

        if (examId && !isUuid(examId)) {
            return NextResponse.json({ success: false, error: "Invalid exam_id" }, { status: 400 });
        }
        if (classId && !isUuid(classId)) {
            return NextResponse.json({ success: false, error: "Invalid class_id" }, { status: 400 });
        }
        if (subjectId && !isUuid(subjectId)) {
            return NextResponse.json({ success: false, error: "Invalid subject_id" }, { status: 400 });
        }

        const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) => {
            let query = supabase
                .from("exam_schedules")
                .select(EXAM_SCHEDULE_COLUMNS)
                .order("exam_date")
                .order("start_time")
                .order("id", { ascending: true })
                .range(from, to);

            if (examId) query = query.eq("exam_id", examId);
            if (classId) query = query.eq("class_id", classId);
            if (subjectId) query = query.eq("subject_id", subjectId);

            return query as unknown as PromiseLike<{
                data: Record<string, unknown>[] | null;
                error: PostgrestError | null;
            }>;
        });

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to load exam schedules") },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, data });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = examScheduleUpsertSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { id, exam_id, class_id, subject_id, exam_date, start_time, end_time, room_id, invigilator_id } =
            parsed.data;

        // Verify subject belongs to class_id
        const { data: subjectRow, error: subErr } = await supabase
            .from("subjects")
            .select("id, class_id")
            .eq("id", subject_id)
            .maybeSingle();
        if (subErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(subErr, "Failed to verify subject") },
                { status: 500 }
            );
        }
        if (!subjectRow || subjectRow.class_id !== class_id) {
            return NextResponse.json(
                { success: false, error: "Selected subject does not belong to the chosen class" },
                { status: 400 }
            );
        }

        // Prevent duplicate (exam_id, class_id, subject_id, exam_date) slots
        let dupQuery = supabase
            .from("exam_schedules")
            .select("id")
            .eq("exam_id", exam_id)
            .eq("class_id", class_id)
            .eq("subject_id", subject_id)
            .eq("exam_date", exam_date)
            .limit(1);
        if (id) {
            dupQuery = dupQuery.neq("id", id);
        }
        const { data: dupRows, error: dupErr } = await dupQuery;
        if (dupErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(dupErr, "Failed to check schedule duplicates") },
                { status: 500 }
            );
        }
        if (dupRows && dupRows.length > 0) {
            return NextResponse.json(
                { success: false, error: "This subject is already scheduled for this class on the selected date" },
                { status: 409 }
            );
        }

        if (id) {
            const { data, error } = await supabase
                .from("exam_schedules")
                .update({
                    exam_id,
                    class_id,
                    subject_id,
                    exam_date,
                    start_time,
                    end_time,
                    room_id: room_id || null,
                    invigilator_id: invigilator_id || null,
                })
                .eq("id", id)
                .select(EXAM_SCHEDULE_COLUMNS)
                .maybeSingle();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to update exam schedule") },
                    { status: 500 }
                );
            }
            if (!data) {
                return NextResponse.json(
                    { success: false, error: "Exam schedule entry not found" },
                    { status: 404 }
                );
            }
            return NextResponse.json({ success: true, data });
        } else {
            const { data, error } = await supabase
                .from("exam_schedules")
                .insert({
                    exam_id,
                    class_id,
                    subject_id,
                    exam_date,
                    start_time,
                    end_time,
                    room_id: room_id || null,
                    invigilator_id: invigilator_id || null,
                })
                .select(EXAM_SCHEDULE_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to create exam schedule") },
                    { status: 500 }
                );
            }
            return NextResponse.json({ success: true, data }, { status: 201 });
        }
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const id = searchParams.get("id");

        if (!id || !isUuid(id)) {
            return NextResponse.json({ success: false, error: "Valid id parameter is required" }, { status: 400 });
        }

        const { error } = await supabase.from("exam_schedules").delete().eq("id", id);

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to delete exam schedule") },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, data: { id } });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

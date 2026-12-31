// API route: GET teacher schedule — fetches all routine entries for a specific teacher
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { TEACHER_COLUMNS } from "@/lib/supabase/select-columns";
import { isUuid } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const teacherId = searchParams.get("teacher_id");

        if (!teacherId) {
            return NextResponse.json({ success: false, error: "Missing teacher_id parameter" }, { status: 400 });
        }
        if (!isUuid(teacherId)) {
            return NextResponse.json({ success: false, error: "Invalid teacher_id" }, { status: 400 });
        }

        // Get teacher info
        const { data: teacher, error: teacherError } = await supabase
            .from("teachers")
            .select(TEACHER_COLUMNS)
            .eq("id", teacherId)
            .maybeSingle();

        if (teacherError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(teacherError, "Failed to load teacher") },
                { status: 500 }
            );
        }
        if (!teacher) {
            return NextResponse.json({ success: false, error: "Teacher not found" }, { status: 404 });
        }

        // Get all routine entries for this teacher
        const { data: entries, error: entriesError } = await fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase
                .from("class_routines")
                .select(`
                    id, day_of_week, start_time, end_time, room_id,
                    classes!class_routines_class_id_fkey(id, name),
                    sections!class_routines_section_id_fkey(id, name),
                    subjects!class_routines_subject_id_fkey(id, name),
                    rooms!class_routines_room_id_fkey(id, name)
                `)
                .eq("teacher_id", teacherId)
                .order("day_of_week")
                .order("start_time")
                .range(from, to) as unknown as PromiseLike<{
                data: Record<string, unknown>[] | null;
                error: PostgrestError | null;
            }>
        );

        if (entriesError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(entriesError, "Failed to load teacher schedule") },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            data: {
                teacher,
                entries: entries || [],
            },
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

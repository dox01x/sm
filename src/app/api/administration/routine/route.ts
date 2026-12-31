import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { CLASS_ROUTINE_COLUMNS } from "@/lib/supabase/select-columns";
import { timesOverlap } from "@/lib/conflict-detector";
import { formatZodError, routineUpsertSchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const classId = searchParams.get("class_id");
        const sectionId = searchParams.get("section_id");
        const teacherId = searchParams.get("teacher_id");

        if (classId && !isUuid(classId)) {
            return NextResponse.json({ success: false, error: "Invalid class_id" }, { status: 400 });
        }
        if (sectionId && !isUuid(sectionId)) {
            return NextResponse.json({ success: false, error: "Invalid section_id" }, { status: 400 });
        }
        if (teacherId && !isUuid(teacherId)) {
            return NextResponse.json({ success: false, error: "Invalid teacher_id" }, { status: 400 });
        }

        const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) => {
            let query = supabase
                .from("class_routines")
                .select(CLASS_ROUTINE_COLUMNS)
                .order("day_of_week")
                .order("start_time")
                .range(from, to);

            if (classId) query = query.eq("class_id", classId);
            if (sectionId) query = query.eq("section_id", sectionId);
            if (teacherId) query = query.eq("teacher_id", teacherId);

            return query as unknown as PromiseLike<{
                data: Record<string, unknown>[] | null;
                error: PostgrestError | null;
            }>;
        });

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to load routine") },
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
        const auth = await requireRole(["super_admin", "admin"]);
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

        const parsed = routineUpsertSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { id, class_id, section_id, subject_id, teacher_id, room_id, day_of_week, start_time, end_time } =
            parsed.data;

        // 1. Section conflict detection (same section double-booking check)
        const { data: sectionSlots, error: sectionErr } = await supabase
            .from("class_routines")
            .select("id, start_time, end_time")
            .eq("class_id", class_id)
            .eq("section_id", section_id)
            .eq("day_of_week", day_of_week);

        if (sectionErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(sectionErr, "Failed to check section conflicts") },
                { status: 500 }
            );
        }

        if (sectionSlots && sectionSlots.length > 0) {
            for (const slot of sectionSlots) {
                if (id && slot.id === id) continue;
                if (timesOverlap(start_time, end_time, slot.start_time, slot.end_time)) {
                    return NextResponse.json({
                        success: false,
                        error: `Section conflict: This section already has a class scheduled at this time on this day.`,
                    }, { status: 409 });
                }
            }
        }

        // 2. Teacher conflict detection
        const { data: teacherSlots, error: teacherErr } = await supabase
            .from("class_routines")
            .select("id, start_time, end_time, class_id, section_id")
            .eq("teacher_id", teacher_id)
            .eq("day_of_week", day_of_week);

        if (teacherErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(teacherErr, "Failed to check teacher conflicts") },
                { status: 500 }
            );
        }

        if (teacherSlots && teacherSlots.length > 0) {
            for (const slot of teacherSlots) {
                if (id && slot.id === id) continue;
                if (timesOverlap(start_time, end_time, slot.start_time, slot.end_time)) {
                    return NextResponse.json({
                        success: false,
                        error: `Teacher conflict: This teacher is already assigned to another class at this time on this day.`,
                    }, { status: 409 });
                }
            }
        }

        // 3. Room conflict detection
        if (room_id) {
            const { data: roomSlots, error: roomErr } = await supabase
                .from("class_routines")
                .select("id, start_time, end_time, class_id, section_id")
                .eq("room_id", room_id)
                .eq("day_of_week", day_of_week);

            if (roomErr) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(roomErr, "Failed to check room conflicts") },
                    { status: 500 }
                );
            }

            if (roomSlots && roomSlots.length > 0) {
                for (const slot of roomSlots) {
                    if (id && slot.id === id) continue;
                    if (timesOverlap(start_time, end_time, slot.start_time, slot.end_time)) {
                        return NextResponse.json({
                            success: false,
                            error: `Room conflict: This room is already booked for another class at this time on this day.`,
                        }, { status: 409 });
                    }
                }
            }
        }

        // If id exists, update; otherwise insert
        if (id) {
            const { data, error } = await supabase
                .from("class_routines")
                .update({ class_id, section_id, subject_id, teacher_id, room_id: room_id || null, day_of_week, start_time, end_time })
                .eq("id", id)
                .select(CLASS_ROUTINE_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to update routine") },
                    { status: 500 }
                );
            }
            return NextResponse.json({ success: true, data });
        } else {
            const { data, error } = await supabase
                .from("class_routines")
                .insert({ class_id, section_id, subject_id, teacher_id, room_id: room_id || null, day_of_week, start_time, end_time })
                .select(CLASS_ROUTINE_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to create routine") },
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
        const auth = await requireRole(["super_admin", "admin"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const id = searchParams.get("id");

        if (!id || !isUuid(id)) {
            return NextResponse.json({ success: false, error: "Valid id parameter is required" }, { status: 400 });
        }

        const { error } = await supabase.from("class_routines").delete().eq("id", id);

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to delete routine") },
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

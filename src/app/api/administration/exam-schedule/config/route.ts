import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import type { Database, ExamRoutineConfig } from "@/lib/database.types";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { EXAM_ROUTINE_CONFIG_COLUMNS, EXAM_SCHEDULE_COLUMNS } from "@/lib/supabase/select-columns";
import { examScheduleConfigSchema, formatZodError } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface ShiftConfigItem {
    id?: string;
    name?: string;
    start_time?: string;
    end_time?: string;
    class_ids?: string[];
    [key: string]: unknown;
}

interface ExamScheduleBasicRow {
    exam_date: string;
    start_time: string;
    end_time: string;
    class_id: string;
}

type ExamRoutineConfigInsert = Database["public"]["Tables"]["exam_routine_configs"]["Insert"];

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const examId = searchParams.get("exam_id");

        if (!examId || !isUuid(examId)) {
            return NextResponse.json({ success: false, error: "Valid exam_id parameter is required" }, { status: 400 });
        }

        // 1. Try reading from exam_routine_configs
        try {
            let configRow: Partial<ExamRoutineConfig> | null = null;
            const { data: primaryRow, error: primaryErr } = await supabase
                .from("exam_routine_configs")
                .select(EXAM_ROUTINE_CONFIG_COLUMNS)
                .eq("exam_id", examId)
                .maybeSingle();

            if (!primaryErr && primaryRow) {
                configRow = primaryRow;
            } else {
                const { data: fallbackRow } = await supabase
                    .from("exam_routine_configs")
                    .select("id,exam_id,shifts,dates,instructions,selected_shift_id,created_at,updated_at")
                    .eq("exam_id", examId)
                    .maybeSingle();
                configRow = fallbackRow;
            }

            if (configRow) {
                const shifts = Array.isArray(configRow.shifts) ? (configRow.shifts as ShiftConfigItem[]) : [];
                const dates = Array.isArray(configRow.dates) ? configRow.dates : [];
                const instructions = Array.isArray(configRow.instructions) ? configRow.instructions : [];
                const tempTeachers = Array.isArray(configRow.temp_teachers) ? configRow.temp_teachers : [];
                const selectedShiftId =
                    configRow.selected_shift_id || (shifts.length > 0 ? shifts[0]?.id || "" : "");

                return NextResponse.json({
                    success: true,
                    data: {
                        id: configRow.id,
                        exam_id: configRow.exam_id,
                        shifts,
                        dates,
                        instructions,
                        temp_teachers: tempTeachers,
                        selectedShiftId,
                    },
                });
            }
        } catch {
            // If table does not exist or fails, proceed to read-only fallback inference
        }

        // 2. Read-only fallback inference from exam_schedules if no config row exists yet (no GET DB writes)
        const { data: schedules, error: schedError } = await fetchAllPages<ExamScheduleBasicRow>((from, to) =>
            supabase
                .from("exam_schedules")
                .select(EXAM_SCHEDULE_COLUMNS)
                .eq("exam_id", examId)
                .order("exam_date")
                .range(from, to) as unknown as PromiseLike<{
                data: ExamScheduleBasicRow[] | null;
                error: PostgrestError | null;
            }>
        );

        if (schedError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(schedError, "Failed to load exam schedule config") },
                { status: 500 }
            );
        }

        if (schedules && schedules.length > 0) {
            // Extract distinct dates sorted chronologically
            const dates = Array.from(new Set(schedules.map((s) => s.exam_date))).sort();

            // Group by distinct (start_time, end_time) to form shifts
            const shiftMap = new Map<string, { start_time: string; end_time: string; class_ids: Set<string> }>();
            for (const s of schedules) {
                const key = `${s.start_time}||${s.end_time}`;
                if (!shiftMap.has(key)) {
                    shiftMap.set(key, {
                        start_time: s.start_time,
                        end_time: s.end_time,
                        class_ids: new Set<string>(),
                    });
                }
                shiftMap.get(key)!.class_ids.add(s.class_id);
            }

            const shifts = Array.from(shiftMap.entries()).map(([, info], idx) => ({
                id: `shift_${idx + 1}`,
                name: `Shift ${idx + 1}`,
                start_time: info.start_time,
                end_time: info.end_time,
                class_ids: Array.from(info.class_ids),
            }));

            return NextResponse.json({
                success: true,
                data: {
                    exam_id: examId,
                    shifts,
                    dates,
                    instructions: [] as unknown[],
                    temp_teachers: [] as unknown[],
                    selectedShiftId: shifts.length > 0 ? shifts[0].id : "",
                },
                inferred: true,
            });
        }

        // 3. No config and no schedules found
        return NextResponse.json({
            success: true,
            data: {
                exam_id: examId,
                shifts: [],
                dates: [],
                instructions: [],
                temp_teachers: [],
                selectedShiftId: "",
            },
        });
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

        const parsed = examScheduleConfigSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { exam_id, shifts, dates, instructions, temp_teachers, selectedShiftId } = parsed.data;

        const payload: ExamRoutineConfigInsert = {
            exam_id,
            shifts,
            dates,
            instructions,
            selected_shift_id: selectedShiftId || "",
            updated_at: new Date().toISOString(),
        };

        if (temp_teachers !== undefined) {
            payload.temp_teachers = temp_teachers;
        }

        let savedData: Partial<ExamRoutineConfig> | null = null;
        const { data, error } = await supabase
            .from("exam_routine_configs")
            .upsert(payload, { onConflict: "exam_id" })
            .select(EXAM_ROUTINE_CONFIG_COLUMNS)
            .single();

        if (!error && data) {
            savedData = data;
        } else if (
            payload.temp_teachers &&
            error &&
            (error.code === "42703" || error.code === "PGRST204" || /temp_teachers/i.test(error.message || ""))
        ) {
            // Fallback ONLY when temp_teachers column does not exist yet
            const fallbackPayload: ExamRoutineConfigInsert = {
                exam_id: payload.exam_id,
                shifts: payload.shifts,
                dates: payload.dates,
                instructions: payload.instructions,
                selected_shift_id: payload.selected_shift_id,
                updated_at: payload.updated_at,
            };
            const { data: fbData, error: fbErr } = await supabase
                .from("exam_routine_configs")
                .upsert(fallbackPayload, { onConflict: "exam_id" })
                .select("id,exam_id,shifts,dates,instructions,selected_shift_id,created_at,updated_at")
                .single();
            if (fbErr) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(fbErr, "Failed to save config") },
                    { status: 500 }
                );
            }
            return NextResponse.json({
                success: true,
                warning: "Temporary teachers could not be persisted until the latest database migration is applied.",
                temp_teachers_persisted: false,
                data: {
                    id: fbData.id,
                    exam_id: fbData.exam_id,
                    shifts: fbData.shifts,
                    dates: fbData.dates,
                    instructions: fbData.instructions,
                    temp_teachers: [],
                    selectedShiftId: fbData.selected_shift_id,
                },
            });
        } else {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to save config") },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            data: {
                id: savedData.id,
                exam_id: savedData.exam_id,
                shifts: savedData.shifts,
                dates: savedData.dates,
                instructions: savedData.instructions,
                temp_teachers: savedData.temp_teachers || [],
                selectedShiftId: savedData.selected_shift_id,
            },
        });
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
        const examId = searchParams.get("exam_id");

        if (!examId || !isUuid(examId)) {
            return NextResponse.json({ success: false, error: "Valid exam_id parameter is required" }, { status: 400 });
        }

        const { error } = await supabase
            .from("exam_routine_configs")
            .delete()
            .eq("exam_id", examId);

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to delete exam schedule config") },
                { status: 500 }
            );
        }

        return NextResponse.json({ success: true, data: { exam_id: examId } });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

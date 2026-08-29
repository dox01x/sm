import { requireAuth, requireRole } from "@/lib/api-auth";
import { EXAM_ROUTINE_CONFIG_COLUMNS, EXAM_SCHEDULE_COLUMNS } from "@/lib/supabase/select-columns";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const auth = await requireAuth();
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const examId = searchParams.get("exam_id");

        if (!examId) {
            return NextResponse.json({ success: false, error: "Missing exam_id parameter" }, { status: 400 });
        }

        // 1. Try reading from exam_routine_configs
        try {
            let configRow: any = null;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { data: primaryRow, error: primaryErr } = await (supabase as any)
                .from("exam_routine_configs")
                .select(EXAM_ROUTINE_CONFIG_COLUMNS)
                .eq("exam_id", examId)
                .maybeSingle();

            if (!primaryErr && primaryRow) {
                configRow = primaryRow;
            } else {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const { data: fallbackRow } = await (supabase as any)
                    .from("exam_routine_configs")
                    .select("id,exam_id,shifts,dates,instructions,selected_shift_id,created_at,updated_at")
                    .eq("exam_id", examId)
                    .maybeSingle();
                configRow = fallbackRow;
            }

            if (configRow) {
                const shifts = Array.isArray(configRow.shifts) ? configRow.shifts : [];
                const dates = Array.isArray(configRow.dates) ? configRow.dates : [];
                const instructions = Array.isArray(configRow.instructions) ? configRow.instructions : [];
                const tempTeachers = Array.isArray(configRow.temp_teachers) ? configRow.temp_teachers : [];
                const selectedShiftId = configRow.selected_shift_id || (shifts.length > 0 ? shifts[0].id : "");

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
            // If table does not exist or fails, proceed to fallback inference
        }

        // 2. Auto-infer fallback from exam_schedules if no config row exists yet
        const { data: schedules, error: schedError } = await supabase
            .from("exam_schedules")
            .select(EXAM_SCHEDULE_COLUMNS)
            .eq("exam_id", examId)
            .order("exam_date");

        if (schedError) {
            return NextResponse.json({ success: false, error: schedError.message }, { status: 500 });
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

            const shifts = Array.from(shiftMap.entries()).map(([_, info], idx) => ({
                id: `shift_${idx + 1}_${Date.now()}`,
                name: `Shift ${idx + 1}`,
                start_time: info.start_time,
                end_time: info.end_time,
                class_ids: Array.from(info.class_ids),
            }));

            const inferredData = {
                exam_id: examId,
                shifts,
                dates,
                instructions: [],
                temp_teachers: [],
                selectedShiftId: shifts.length > 0 ? shifts[0].id : "",
            };

            // Attempt to persist the inferred config into the database
            try {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                await (supabase as any).from("exam_routine_configs").upsert({
                    exam_id: examId,
                    shifts,
                    dates,
                    instructions: [],
                    temp_teachers: [],
                    selected_shift_id: inferredData.selectedShiftId,
                    updated_at: new Date().toISOString(),
                }, { onConflict: "exam_id" });
            } catch {}

            return NextResponse.json({
                success: true,
                data: inferredData,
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
        const message = err instanceof Error ? err.message : "Internal server error";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const body = await request.json();
        const { exam_id, shifts, dates, instructions, temp_teachers, selectedShiftId } = body;

        if (!exam_id) {
            return NextResponse.json({ success: false, error: "Missing exam_id in request body" }, { status: 400 });
        }

        const payload: Record<string, any> = {
            exam_id,
            shifts: Array.isArray(shifts) ? shifts : [],
            dates: Array.isArray(dates) ? dates : [],
            instructions: Array.isArray(instructions) ? instructions : [],
            selected_shift_id: selectedShiftId || "",
            updated_at: new Date().toISOString(),
        };

        if (temp_teachers !== undefined) {
            payload.temp_teachers = Array.isArray(temp_teachers) ? temp_teachers : [];
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let savedData: any = null;
        const { data, error } = await (supabase as any)
            .from("exam_routine_configs")
            .upsert(payload, { onConflict: "exam_id" })
            .select(EXAM_ROUTINE_CONFIG_COLUMNS)
            .single();

        if (!error && data) {
            savedData = data;
        } else if (payload.temp_teachers) {
            // Fallback: if temp_teachers column doesn't exist yet, save without it
            const fallbackPayload = { ...payload };
            delete fallbackPayload.temp_teachers;
            const { data: fbData, error: fbErr } = await (supabase as any)
                .from("exam_routine_configs")
                .upsert(fallbackPayload, { onConflict: "exam_id" })
                .select("id,exam_id,shifts,dates,instructions,selected_shift_id,created_at,updated_at")
                .single();
            if (fbErr) {
                return NextResponse.json({ success: false, error: fbErr.message }, { status: 500 });
            }
            savedData = { ...fbData, temp_teachers: payload.temp_teachers || [] };
        } else {
            return NextResponse.json({ success: false, error: error.message }, { status: 500 });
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
        const message = err instanceof Error ? err.message : "Internal server error";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const examId = searchParams.get("exam_id");

        if (!examId) {
            return NextResponse.json({ success: false, error: "Missing exam_id parameter" }, { status: 400 });
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error } = await (supabase as any)
            .from("exam_routine_configs")
            .delete()
            .eq("exam_id", examId);

        if (error) {
            return NextResponse.json({ success: false, error: error.message }, { status: 500 });
        }

        return NextResponse.json({ success: true, data: { exam_id: examId } });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Internal server error";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}

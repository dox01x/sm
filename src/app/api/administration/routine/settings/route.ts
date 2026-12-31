// API route: GET/PUT routine_settings — manage working days, periods, and timing configuration
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { invalidatePublicHomepageCache } from "@/lib/supabase/public-homepage";
import { ROUTINE_SETTINGS_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, routineSettingsUpdateSchema } from "@/lib/schemas/api";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { data, error } = await supabase
            .from("routine_settings")
            .select(ROUTINE_SETTINGS_COLUMNS)
            .limit(1)
            .maybeSingle();

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to load routine settings") },
                { status: 500 }
            );
        }

        if (!data) {
            return NextResponse.json({
                success: true,
                data: {
                    working_days: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
                    periods_per_day: 7,
                    period_duration_minutes: 45,
                    period_durations: [45, 45, 45, 45, 45, 45, 45],
                    break_after_period: 3,
                    break_duration_minutes: 20,
                    class_start_time: "08:00",
                },
            });
        }

        return NextResponse.json({ success: true, data });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function PUT(request: NextRequest) {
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

        const parsed = routineSettingsUpdateSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const {
            working_days,
            periods_per_day,
            period_duration_minutes,
            period_durations,
            break_after_period,
            break_duration_minutes,
            class_start_time,
        } = parsed.data;

        // Check if a settings row exists
        const { data: existing, error: existingErr } = await supabase
            .from("routine_settings")
            .select("id")
            .limit(1)
            .maybeSingle();

        if (existingErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(existingErr, "Failed to query routine settings") },
                { status: 500 }
            );
        }

        const updateData = {
            ...(working_days !== undefined && { working_days }),
            ...(periods_per_day !== undefined && { periods_per_day }),
            ...(period_duration_minutes !== undefined && { period_duration_minutes }),
            ...(period_durations !== undefined && { period_durations }),
            ...(break_after_period !== undefined && { break_after_period }),
            ...(break_duration_minutes !== undefined && { break_duration_minutes }),
            ...(class_start_time !== undefined && { class_start_time }),
            updated_at: new Date().toISOString(),
        };

        let result;
        if (existing) {
            const { data, error } = await supabase
                .from("routine_settings")
                .update(updateData)
                .eq("id", existing.id)
                .select(ROUTINE_SETTINGS_COLUMNS)
                .single();
            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to save routine settings") },
                    { status: 500 }
                );
            }
            result = data;
        } else {
            const { data, error } = await supabase
                .from("routine_settings")
                .insert(updateData)
                .select(ROUTINE_SETTINGS_COLUMNS)
                .single();
            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to save routine settings") },
                    { status: 500 }
                );
            }
            result = data;
        }

        invalidatePublicHomepageCache();
        revalidatePath("/");
        revalidatePath("/admission");
        return NextResponse.json({ success: true, data: result });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

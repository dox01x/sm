import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError, yearlyPromotionSchema } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    try {
        const rawBody: unknown = await request.json().catch(() => ({}));
        const parsed = yearlyPromotionSchema.safeParse(rawBody ?? {});
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const targetYear = parsed.data.target_academic_year ?? undefined;
        const holdbackIds = parsed.data.holdback_student_ids ?? [];

        const { data, error } = await supabase.rpc("perform_yearly_promotion", {
            p_target_year: targetYear,
            ...(holdbackIds.length > 0 ? { p_holdback_student_ids: holdbackIds } : {}),
        });

        if (error) {
            const msg = error.message || "";
            if (msg.includes("already completed")) {
                return NextResponse.json(
                    { success: false, error: "Yearly promotion has already been completed for this academic year." },
                    { status: 409 }
                );
            }
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Promotion failed") },
                { status: 500 }
            );
        }

        const result = (data || {}) as Record<string, unknown>;

        return NextResponse.json({
            success: true,
            data: {
                promoted: result.promoted ?? 0,
                archived: result.archived ?? 0,
                new_examinee: result.new_examinee ?? 0,
                held_back: result.held_back ?? 0,
                academic_year_from: result.academic_year_from ?? null,
                academic_year_to: result.academic_year_to ?? null,
                promotion_log_id: result.promotion_log_id ?? null,
            },
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Promotion failed") },
            { status: 500 }
        );
    }
}

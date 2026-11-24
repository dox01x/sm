import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError, promotionUndoSchema } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    try {
        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = promotionUndoSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { promotion_log_id: logId } = parsed.data;

        const { data, error } = await supabase.rpc("undo_yearly_promotion", {
            p_log_id: logId,
        });

        if (error) {
            const msg = error.message || "";
            if (msg.includes("already been undone")) {
                return NextResponse.json(
                    { success: false, error: "This promotion has already been undone" },
                    { status: 409 }
                );
            }
            if (msg.includes("window expired")) {
                return NextResponse.json(
                    { success: false, error: "Undo window expired for this promotion" },
                    { status: 410 }
                );
            }
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to undo promotion") },
                { status: 500 }
            );
        }

        const result = (data || {}) as Record<string, unknown>;

        return NextResponse.json({
            success: true,
            data: {
                restored: result.restored ?? 0,
                academic_year_restored: result.academic_year_restored ?? null,
            },
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Undo failed") },
            { status: 500 }
        );
    }
}

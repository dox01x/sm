import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchGoogleSheetValues } from "@/lib/google-sheets";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { formatZodError, sheetsFetchSchema } from "@/lib/schemas/api";

export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { user, role, supabase } = auth;

        const rl = await checkDistributedRateLimit({
            key: `sheets_fetch:user:${user.id}`,
            maxAttempts: 30,
            windowSeconds: 60,
        });
        if (!rl.allowed) {
            return NextResponse.json(
                { error: "Too many sheet fetch requests. Please try again shortly." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
            );
        }

        let rawBody: unknown;
        try {
            rawBody = await req.json();
        } catch {
            return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
        }

        const parsed = sheetsFetchSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
        }

        const { sheetId, range } = parsed.data;

        if (role === "class_teacher") {
            const { data: registered } = await supabase
                .from("sheet_configs")
                .select("id")
                .eq("sheet_id", sheetId)
                .limit(1)
                .maybeSingle();

            if (!registered) {
                return NextResponse.json(
                    { error: "Forbidden: sheet is not registered in institutional sheet_configs" },
                    { status: 403 }
                );
            }
        }

        const result = await fetchGoogleSheetValues(sheetId, range);
        if (!result.success) {
            return NextResponse.json(
                { error: result.error || "Failed to fetch Google Sheet data" },
                { status: result.status || 500 }
            );
        }

        return NextResponse.json({ data: result.data || [] });
    } catch (err: unknown) {
        return NextResponse.json(
            { error: sanitizeApiError(err, "Failed to fetch Google Sheet data") },
            { status: 500 }
        );
    }
}

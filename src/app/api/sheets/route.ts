import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchGoogleSheetValues } from "@/lib/google-sheets";
import { formatZodError, sheetsFetchSchema } from "@/lib/schemas/api";

export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
        if (auth instanceof NextResponse) return auth;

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

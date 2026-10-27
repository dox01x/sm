import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { fetchGoogleSheetValues } from "@/lib/google-sheets";

export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
        if (auth instanceof NextResponse) return auth;

        const { sheetId, range } = await req.json();

        const result = await fetchGoogleSheetValues(sheetId, range);
        if (!result.success) {
            return NextResponse.json(
                { error: result.error || "Failed to fetch Google Sheet data" },
                { status: result.status || 500 }
            );
        }

        return NextResponse.json({ data: result.data || [] });
    } catch (err: unknown) {
        return NextResponse.json({ error: err instanceof Error ? err.message : "Internal error" }, { status: 500 });
    }
}

import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import type { PromotionStudentLocation } from "@/lib/promotion/preview-calculator";

export const dynamic = "force-dynamic";

interface StudentLocationRow {
    id: string;
    gender: string | null;
    classes: { name: string } | null;
    sections: { name: string } | null;
}

export async function GET() {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    try {
        const [{ data, error }, studentsRes] = await Promise.all([
            supabase.rpc("preview_yearly_promotion"),
            fetchAllPages<StudentLocationRow>((from, to) =>
                supabase
                    .from("students")
                    .select("id, gender, classes(name), sections(name)")
                    .order("id", { ascending: true })
                    .range(from, to) as unknown as PromiseLike<{
                    data: StudentLocationRow[] | null;
                    error: PostgrestError | null;
                }>
            ),
        ]);

        if (error) {
            console.error("preview_yearly_promotion RPC failed:", error);
            return NextResponse.json(
                { success: false, error: "Failed to load promotion preview" },
                { status: 500 }
            );
        }

        const result = (data || {}) as Record<string, unknown>;

        if (result?.error) {
            return NextResponse.json(
                { success: false, error: String(result.error) },
                { status: 400 }
            );
        }

        const studentLocations: Record<string, PromotionStudentLocation> = {};
        if (!studentsRes.error && studentsRes.data) {
            for (const row of studentsRes.data) {
                if (row.classes?.name && row.sections?.name) {
                    studentLocations[row.id] = {
                        from_class: row.classes.name,
                        from_section: row.sections.name,
                        gender: row.gender ?? null,
                    };
                }
            }
        }

        return NextResponse.json({
            success: true,
            data: {
                ...result,
                student_locations: studentLocations,
            },
        });
    } catch (err: unknown) {
        console.error("GET /api/promotion/preview error:", err);
        return NextResponse.json(
            { success: false, error: "Preview failed" },
            { status: 500 }
        );
    }
}

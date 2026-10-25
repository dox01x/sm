import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const classId = searchParams.get("class_id");
    const sectionId = searchParams.get("section_id");

    if (classId && classId !== "_all" && !isUuid(classId)) {
      return NextResponse.json({ error: "Invalid class_id" }, { status: 400 });
    }
    if (sectionId && sectionId !== "_all" && !isUuid(sectionId)) {
      return NextResponse.json({ error: "Invalid section_id" }, { status: 400 });
    }

    let query = supabase
      .from("students")
      .select("*, classes(id, name), sections(id, name)")
      .order("roll", { ascending: true });

    if (classId) query = query.eq("class_id", classId);
    if (sectionId) query = query.eq("section_id", sectionId);

    const { data, error } = await query;
    if (error) {
      console.error("GET /api/students failed:", error);
      return NextResponse.json({ error: "Failed to load students" }, { status: 500 });
    }

    const sortedData = (data || []).slice().sort((a: { roll?: string | number | null }, b: { roll?: string | number | null }) => {
      const rA = parseInt(String(a.roll || "").replace(/\D/g, ""), 10);
      const rB = parseInt(String(b.roll || "").replace(/\D/g, ""), 10);
      if (!isNaN(rA) && !isNaN(rB) && rA !== rB) {
        return rA - rB;
      }
      return String(a.roll || "").localeCompare(String(b.roll || ""), undefined, { numeric: true });
    });

    return NextResponse.json({ data: sortedData });
  } catch (err: unknown) {
    console.error("GET /api/students error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

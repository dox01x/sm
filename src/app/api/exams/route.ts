import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { data, error } = await supabase
      .from("exams")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("GET /api/exams failed:", error);
      return NextResponse.json({ error: "Failed to load exams" }, { status: 500 });
    }
    return NextResponse.json({ data });
  } catch (err: unknown) {
    console.error("GET /api/exams error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

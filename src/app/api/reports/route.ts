import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getSchoolSummaryMetrics } from "@/features/reports/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller", "accountant", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;

    const includeFinance = ["super_admin", "admin", "accountant"].includes(auth.role);
    const metrics = await getSchoolSummaryMetrics({ includeFinance });
    return NextResponse.json({ data: metrics });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load school summary metrics") },
      { status: 500 }
    );
  }
}

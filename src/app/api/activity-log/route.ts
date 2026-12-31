import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanSearchQuery, buildLikePattern } from "@/lib/search-utils";

export const dynamic = "force-dynamic";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const clearSchema = z.object({
  confirm: z.literal("CLEAR LOG"),
});

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const page = Math.min(10000, Math.max(1, Number.parseInt(url.searchParams.get("page") || "1", 10) || 1));
  const pageSize = 50;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const dateFrom = url.searchParams.get("from")?.trim() || "";
  const dateTo = url.searchParams.get("to")?.trim() || "";
  const moduleFilter = url.searchParams.get("module")?.trim() || "";
  const roleFilter = url.searchParams.get("role")?.trim() || "";
  const search = url.searchParams.get("q")?.trim() || "";

  if (dateFrom && !ISO_DATE_RE.test(dateFrom)) {
    return NextResponse.json({ error: "Invalid 'from' date (YYYY-MM-DD required)" }, { status: 400 });
  }
  if (dateTo && !ISO_DATE_RE.test(dateTo)) {
    return NextResponse.json({ error: "Invalid 'to' date (YYYY-MM-DD required)" }, { status: 400 });
  }

  // Enforce 3-month rolling window by default
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

  let query = (auth.supabase as unknown as {
    from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  })
    .from("security_audit_logs")
    .select("*", { count: "exact" })
    .gte("created_at", dateFrom ? `${dateFrom}T00:00:00.000Z` : ninetyDaysAgo)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (dateTo) query = query.lte("created_at", `${dateTo}T23:59:59.999Z`);
  if (moduleFilter && moduleFilter !== "all") query = query.eq("module", moduleFilter);
  if (roleFilter && roleFilter !== "all") query = query.eq("actor_role", roleFilter);
  if (search) {
    const cleaned = cleanSearchQuery(search);
    if (cleaned) {
      const pat = buildLikePattern(cleaned);
      query = query.or(`action.ilike.${pat},summary.ilike.${pat},actor_name.ilike.${pat},target_table.ilike.${pat}`);
    }
  }

  const { data, count, error } = await query;
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to load activity log") }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    rows: data ?? [],
    total: count ?? 0,
    page,
    pageSize,
  });
}

export async function DELETE(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = clearSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Type "CLEAR LOG" to confirm clearing the activity log.' }, { status: 400 });
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Server admin credentials not configured" }, { status: 503 });
  }

  const adminDb = admin as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { error } = await adminDb.from("security_audit_logs").delete().neq("id", "00000000-0000-0000-0000-000000000000");
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to clear activity log") }, { status: 500 });
  }

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "CLEAR_LOG",
    p_module: "activity_log",
    p_target_table: "security_audit_logs",
    p_target_id: "all",
    p_summary: "Super Admin cleared the activity log.",
  } as never);

  return NextResponse.json({ success: true });
}

import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { LEAVE_REQUEST_COLUMNS, TEACHER_SHIFT_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, teacherShiftPostSchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface TeacherProxyRow {
    id: string;
    proxy_count: number | null;
}

function isMissingRpcError(err: { code?: string; message?: string } | null | undefined): boolean {
    if (!err) return false;
    const code = err.code || "";
    const msg = (err.message || "").toLowerCase();
    return (
        code === "42883" ||
        code === "PGRST202" ||
        msg.includes("could not find the function") ||
        msg.includes("does not exist") ||
        msg.includes("unknown rpc")
    );
}

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const type = searchParams.get("type");

        if (type === "leave") {
            const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
                supabase
                    .from("leave_requests")
                    .select(LEAVE_REQUEST_COLUMNS)
                    .order("created_at", { ascending: false })
                    .range(from, to) as unknown as PromiseLike<{
                    data: Record<string, unknown>[] | null;
                    error: PostgrestError | null;
                }>
            );

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to load leave requests") },
                    { status: 500 }
                );
            }
            return NextResponse.json({ success: true, data });
        }

        // Default: return teacher shifts
        const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
            supabase
                .from("teacher_shifts")
                .select(TEACHER_SHIFT_COLUMNS)
                .order("shift_date")
                .order("start_time")
                .range(from, to) as unknown as PromiseLike<{
                data: Record<string, unknown>[] | null;
                error: PostgrestError | null;
            }>
        );

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to load teacher shifts") },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, data });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function POST(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        let rawBody: unknown;
        try {
            rawBody = await request.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = teacherShiftPostSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const payload = parsed.data;

        if (payload.type === "leave") {
            const { teacher_id, start_date, end_date, reason, proxies } = payload;

            // Preferred path: atomic Postgres RPC handling leave + proxies + proxy_count
            const { data: rpcData, error: rpcError } = await supabase.rpc(
                "create_leave_request_with_proxies",
                {
                    p_teacher_id: teacher_id,
                    p_start_date: start_date,
                    p_end_date: end_date,
                    p_reason: reason,
                    p_proxies: proxies,
                }
            );

            if (!rpcError && rpcData) {
                return NextResponse.json({ success: true, data: rpcData }, { status: 201 });
            }

            if (rpcError && !isMissingRpcError(rpcError)) {
                const status = rpcError.code === "23505" ? 409 : 500;
                const fallback =
                    status === 409
                        ? "Proxy assignment conflict: a substitute is already assigned for one of those slots"
                        : "Failed to create leave request";
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(rpcError, fallback) },
                    { status }
                );
            }

            // Compensating fallback for pre-migration databases
            const { data, error } = await supabase
                .from("leave_requests")
                .insert({ teacher_id, start_date, end_date, reason })
                .select(LEAVE_REQUEST_COLUMNS)
                .single();

            if (error || !data) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to create leave request") },
                    { status: 500 }
                );
            }

            if (proxies.length > 0) {
                const proxyRecords = proxies.map((p) => ({
                    leave_request_id: data.id,
                    routine_id: p.routine_id,
                    assignment_date: p.date,
                    original_teacher_id: teacher_id,
                    proxy_teacher_id: p.proxy_teacher_id,
                }));

                const { error: proxyError } = await supabase
                    .from("proxy_assignments")
                    .insert(proxyRecords);

                if (proxyError) {
                    // Roll back leave request so partial state is not persisted
                    await supabase.from("leave_requests").delete().eq("id", data.id);
                    const status = proxyError.code === "23505" ? 409 : 500;
                    const msg =
                        status === 409
                            ? "Proxy assignment conflict: a substitute is already assigned for one of those slots"
                            : "Failed to assign proxy teachers";
                    return NextResponse.json(
                        { success: false, error: sanitizeApiError(proxyError, msg) },
                        { status }
                    );
                }

                const proxyCounts = new Map<string, number>();
                for (const p of proxies) {
                    proxyCounts.set(p.proxy_teacher_id, (proxyCounts.get(p.proxy_teacher_id) || 0) + 1);
                }

                const teacherIds = Array.from(proxyCounts.keys());
                if (teacherIds.length > 0) {
                    const { data: teacherRows, error: fetchErr } = await supabase
                        .from("teachers")
                        .select("id, proxy_count")
                        .in("id", teacherIds);

                    if (fetchErr) {
                        await supabase.from("leave_requests").delete().eq("id", data.id);
                        return NextResponse.json(
                            { success: false, error: sanitizeApiError(fetchErr, "Failed to update teacher proxy count") },
                            { status: 500 }
                        );
                    }

                    const typedTeachers = (teacherRows || []) as unknown as TeacherProxyRow[];
                    const updateResults = await Promise.all(
                        typedTeachers.map((t) => {
                            const increment = proxyCounts.get(t.id) || 0;
                            return supabase
                                .from("teachers")
                                .update({ proxy_count: (t.proxy_count || 0) + increment })
                                .eq("id", t.id);
                        })
                    );
                    const failedUpdate = updateResults.find((r) => r.error);
                    if (failedUpdate?.error) {
                        await supabase.from("leave_requests").delete().eq("id", data.id);
                        return NextResponse.json(
                            { success: false, error: sanitizeApiError(failedUpdate.error, "Failed to update teacher proxy count") },
                            { status: 500 }
                        );
                    }
                }
            }

            return NextResponse.json({ success: true, data }, { status: 201 });
        }

        if (payload.type === "leave_update") {
            const { id, status } = payload;

            const { data, error } = await supabase
                .from("leave_requests")
                .update({ status })
                .eq("id", id)
                .select(LEAVE_REQUEST_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to update leave status") },
                    { status: 500 }
                );
            }
            return NextResponse.json({ success: true, data });
        }

        // Default: create or update teacher shift
        const { id: shiftId, teacher_id, shift_date, start_time, end_time, duty_type, notes } = payload;

        if (shiftId) {
            const { data, error } = await supabase
                .from("teacher_shifts")
                .update({
                    teacher_id,
                    shift_date,
                    start_time,
                    end_time,
                    duty_type,
                    notes,
                })
                .eq("id", shiftId)
                .select(TEACHER_SHIFT_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to update teacher shift") },
                    { status: 500 }
                );
            }
            return NextResponse.json({ success: true, data });
        }

        const { data, error } = await supabase
            .from("teacher_shifts")
            .insert({
                teacher_id,
                shift_date,
                start_time,
                end_time,
                duty_type,
                notes,
            })
            .select(TEACHER_SHIFT_COLUMNS)
            .single();

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to create teacher shift") },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, data }, { status: 201 });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function DELETE(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        const { searchParams } = new URL(request.url);
        const id = searchParams.get("id");
        const type = searchParams.get("type");

        if (!id || !isUuid(id)) {
            return NextResponse.json({ success: false, error: "Valid id parameter is required" }, { status: 400 });
        }

        const table = type === "leave" ? "leave_requests" : "teacher_shifts";
        const { error } = await supabase.from(table).delete().eq("id", id);

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to delete record") },
                { status: 500 }
            );
        }
        return NextResponse.json({ success: true, data: { id } });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

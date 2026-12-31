import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { NOTICE_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, noticeUpsertSchema } from "@/lib/schemas/api";
import { invalidatePublicNoticesCache } from "@/lib/supabase/public-notices";
import { isUuid } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const DISALLOWED_NOTICE_SCRIPT_REGEX = /[\u0980-\u09FF\u09F3]/;
const ENGLISH_ONLY_NOTICE_ERROR =
    "Notice title and content must be written in English only (use BDT/Tk for currency).";

async function logNoticeActivity(
    supabase: { rpc: (...args: never[]) => unknown },
    params: {
        action: string;
        targetId: string;
        summary: string;
        metadata?: Record<string, unknown>;
    }
): Promise<void> {
    try {
        await (supabase.rpc as (fn: string, args: Record<string, unknown>) => Promise<unknown>)(
            "write_activity_log",
            {
                p_action: params.action,
                p_module: "notices",
                p_target_table: "notices",
                p_target_id: params.targetId,
                p_summary: params.summary,
                p_metadata: params.metadata ?? {},
            }
        );
    } catch {
        // Best-effort audit logging
    }
}

export async function GET(request: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "class_teacher", "subject_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase, role } = auth;
        const isTeacherViewer = role === "class_teacher" || role === "subject_teacher";

        const { searchParams } = new URL(request.url);
        const audience = searchParams.get("audience");
        const isPublishedParam = searchParams.get("is_published");

        const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) => {
            let query = supabase
                .from("notices")
                .select(NOTICE_COLUMNS)
                .order("created_at", { ascending: false })
                .range(from, to);

            if (audience && audience !== "all") {
                if (["students", "parents", "teachers"].includes(audience)) {
                    query = query.or(`audience.eq.${audience},audience.eq.all`);
                }
            }

            if (isTeacherViewer) {
                query = query.eq("is_published", true);
            } else if (isPublishedParam !== null) {
                query = query.eq("is_published", isPublishedParam === "true");
            }

            return query as unknown as PromiseLike<{
                data: Record<string, unknown>[] | null;
                error: PostgrestError | null;
            }>;
        });

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to load notices") },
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

        const parsed = noticeUpsertSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { id, title, content, audience, priority, is_published } = parsed.data;

        if (
            DISALLOWED_NOTICE_SCRIPT_REGEX.test(title) ||
            DISALLOWED_NOTICE_SCRIPT_REGEX.test(content)
        ) {
            return NextResponse.json(
                { success: false, error: ENGLISH_ONLY_NOTICE_ERROR },
                { status: 400 }
            );
        }

        if (id) {
            const updatePayload: Record<string, unknown> = {
                title,
                content,
                audience,
                priority,
            };
            if (is_published !== undefined) {
                updatePayload.is_published = is_published;
            }

            const { data, error } = await supabase
                .from("notices")
                .update(updatePayload)
                .eq("id", id)
                .select(NOTICE_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to update notice") },
                    { status: 500 }
                );
            }
            await invalidatePublicNoticesCache();
            revalidatePath("/");
            revalidatePath("/notices");
            await logNoticeActivity(supabase, {
                action: "UPDATE",
                targetId: id,
                summary: `Updated notice "${title}".`,
                metadata: { audience, priority, is_published: data?.is_published ?? is_published },
            });
            return NextResponse.json({ success: true, data });
        } else {
            const { data, error } = await supabase
                .from("notices")
                .insert({
                    title,
                    content,
                    audience,
                    priority,
                    is_published: is_published !== false,
                })
                .select(NOTICE_COLUMNS)
                .single();

            if (error) {
                return NextResponse.json(
                    { success: false, error: sanitizeApiError(error, "Failed to create notice") },
                    { status: 500 }
                );
            }
            await invalidatePublicNoticesCache();
            revalidatePath("/");
            revalidatePath("/notices");
            await logNoticeActivity(supabase, {
                action: "CREATE",
                targetId: String(data?.id ?? ""),
                summary: `Published notice "${title}".`,
                metadata: { audience, priority, is_published: is_published !== false },
            });
            return NextResponse.json({ success: true, data }, { status: 201 });
        }
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

export async function PATCH(request: NextRequest) {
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

        const parsed = noticeUpsertSchema.safeParse(rawBody);
        if (!parsed.success || !parsed.data.id) {
            return NextResponse.json(
                {
                    success: false,
                    error: !parsed.success ? formatZodError(parsed.error) : "Valid notice id is required",
                },
                { status: 400 }
            );
        }

        const { id, title, content, audience, priority, is_published } = parsed.data;

        if (
            DISALLOWED_NOTICE_SCRIPT_REGEX.test(title) ||
            DISALLOWED_NOTICE_SCRIPT_REGEX.test(content)
        ) {
            return NextResponse.json(
                { success: false, error: ENGLISH_ONLY_NOTICE_ERROR },
                { status: 400 }
            );
        }

        const updatePayload: Record<string, unknown> = {
            title,
            content,
            audience,
            priority,
        };
        if (is_published !== undefined) {
            updatePayload.is_published = is_published;
        }

        const { data, error } = await supabase
            .from("notices")
            .update(updatePayload)
            .eq("id", id)
            .select(NOTICE_COLUMNS)
            .maybeSingle();

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to update notice") },
                { status: 500 }
            );
        }
        if (!data) {
            return NextResponse.json(
                { success: false, error: "Notice not found" },
                { status: 404 }
            );
        }

        await invalidatePublicNoticesCache();
        revalidatePath("/");
        revalidatePath("/notices");
        await logNoticeActivity(supabase, {
            action: "UPDATE",
            targetId: id,
            summary: `Updated notice "${title}".`,
            metadata: { audience, priority, is_published: data.is_published },
        });
        return NextResponse.json({ success: true, data });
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

        if (!id || !isUuid(id)) {
            return NextResponse.json({ success: false, error: "Valid id parameter is required" }, { status: 400 });
        }

        const { error } = await supabase.from("notices").delete().eq("id", id);

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to delete notice") },
                { status: 500 }
            );
        }
        await invalidatePublicNoticesCache();
        revalidatePath("/");
        revalidatePath("/notices");
        await logNoticeActivity(supabase, {
            action: "DELETE",
            targetId: id,
            summary: `Deleted notice ${id}.`,
        });
        return NextResponse.json({ success: true, data: { id } });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

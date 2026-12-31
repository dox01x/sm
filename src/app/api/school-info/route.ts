import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isDevAuthDisabled, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { isValidRole } from "@/lib/rbac";
import {
    getPublicSchoolBranding,
    invalidatePublicBrandingCache,
} from "@/lib/supabase/public-branding";
import { checkMemoryRateLimit, extractClientIp } from "@/lib/rate-limit";
import { SCHOOL_INFO_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, schoolInfoUpdateSchema } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
    try {
        const hasSupabaseCookie =
            typeof request?.cookies?.getAll === "function"
                ? request.cookies.getAll().some((c) => c.name.startsWith("sb-") && Boolean(c.value))
                : true;

        if (!hasSupabaseCookie && !isDevAuthDisabled()) {
            if (request?.headers) {
                const ip = extractClientIp(request.headers);
                const limit = checkMemoryRateLimit(`public_school_info:ip:${ip}`, 60, 60);
                if (!limit.allowed) {
                    return NextResponse.json(
                        { success: false, error: "Too many requests. Please try again later." },
                        { status: 429, headers: { "Retry-After": String(limit.retryAfter || 60) } }
                    );
                }
            }
            const branding = await getPublicSchoolBranding();
            return NextResponse.json({ success: true, data: branding });
        }

        const supabase = await createServerSupabaseClient();
        const {
            data: { user },
        } = await supabase.auth.getUser();

        if (!user && !isDevAuthDisabled()) {
            if (request?.headers) {
                const ip = extractClientIp(request.headers);
                const limit = checkMemoryRateLimit(`public_school_info:ip:${ip}`, 60, 60);
                if (!limit.allowed) {
                    return NextResponse.json(
                        { success: false, error: "Too many requests. Please try again later." },
                        { status: 429, headers: { "Retry-After": String(limit.retryAfter || 60) } }
                    );
                }
            }
            const branding = await getPublicSchoolBranding();
            return NextResponse.json({ success: true, data: branding });
        }

        let role: string | undefined;
        if (user) {
            const dbDyn = supabase as unknown as {
                from: (t: string) => {
                    select: (c: string) => {
                        eq: (col: string, val: string) => {
                            maybeSingle: () => Promise<{
                                data: { role?: string | null; status?: string | null } | null;
                                error: { code?: string; message?: string } | null;
                            }>;
                        };
                    };
                };
            };
            const initialProfileRes = await dbDyn
                .from("profiles")
                .select("role, status")
                .eq("id", user.id)
                .maybeSingle();
            let profile = initialProfileRes.data;
            const profErr = initialProfileRes.error;
            if (
                profErr &&
                (profErr.code === "42703" ||
                    profErr.code === "PGRST204" ||
                    (profErr.message ?? "").toLowerCase().includes("status"))
            ) {
                const fb = await dbDyn
                    .from("profiles")
                    .select("role")
                    .eq("id", user.id)
                    .maybeSingle();
                profile = fb.data;
            }
            role = profile?.role ?? undefined;
            if (!role || profile?.status === "inactive" || !isValidRole(role)) {
                return NextResponse.json(
                    { success: false, error: "Forbidden — no valid active role assigned" },
                    { status: 403 }
                );
            }
        } else if (isDevAuthDisabled()) {
            role = "super_admin";
        }

        const { data, error } = await supabase
            .from("school_info")
            .select(SCHOOL_INFO_COLUMNS)
            .limit(1)
            .maybeSingle();

        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to fetch school settings") },
                { status: 500 }
            );
        }

        if (data && role && !["super_admin", "admin", "exam_controller"].includes(role)) {
            const {
                paper_checking_rate: _pcr,
                exam_duty_rate: _edr,
                guest_invigilators: _gi,
                ...safeData
            } = data as Record<string, unknown>;
            return NextResponse.json({ success: true, data: safeData });
        }

        return NextResponse.json({ success: true, data });
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to fetch school settings") },
            { status: 500 }
        );
    }
}

export async function PUT(request: Request) {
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

        const parsed = schoolInfoUpdateSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const {
            name,
            address,
            phone,
            email,
            logo_url,
            website,
            admission_url,
            eiin,
            school_code,
            government_text,
            principal_name,
            established_year,
            current_academic_year,
            detailed_marks,
            gender_split_class_id,
            paper_checking_rate,
            exam_duty_rate,
            guest_invigilators,
        } = parsed.data;

        const { data: existing } = await supabase
            .from("school_info")
            .select("id")
            .limit(1)
            .maybeSingle();

        const payload: Record<string, unknown> = {
            name,
            ...(address !== undefined ? { address: address ?? "" } : {}),
            ...(phone !== undefined ? { phone: phone ?? "" } : {}),
            ...(email !== undefined ? { email: email ?? "" } : {}),
            ...(logo_url !== undefined ? { logo_url: logo_url ?? "" } : {}),
            ...(website !== undefined ? { website: website || null } : {}),
            ...(admission_url !== undefined ? { admission_url: admission_url || null } : {}),
            ...(eiin !== undefined ? { eiin: eiin || null } : {}),
            ...(school_code !== undefined ? { school_code: school_code || null } : {}),
            ...(government_text !== undefined ? { government_text: government_text || null } : {}),
            ...(principal_name !== undefined ? { principal_name: principal_name ?? "" } : {}),
            ...(established_year !== undefined ? { established_year: established_year ?? "" } : {}),
            ...(current_academic_year !== undefined
                ? { current_academic_year: current_academic_year ?? "" }
                : {}),
            ...(detailed_marks !== undefined ? { detailed_marks } : {}),
            ...(gender_split_class_id !== undefined ? { gender_split_class_id } : {}),
            ...(paper_checking_rate !== undefined ? { paper_checking_rate } : {}),
            ...(exam_duty_rate !== undefined ? { exam_duty_rate } : {}),
            ...(guest_invigilators !== undefined ? { guest_invigilators } : {}),
        };

        let result: unknown;
        if (existing?.id) {
            const { data, error } = await supabase
                .from("school_info")
                .update(payload as never)
                .eq("id", existing.id)
                .select(SCHOOL_INFO_COLUMNS)
                .single();
            if (error) throw error;
            result = data;
        } else {
            const insertPayload: Record<string, unknown> = {
                ...payload,
                paper_checking_rate: paper_checking_rate ?? 0,
                exam_duty_rate: exam_duty_rate ?? 0,
                guest_invigilators: guest_invigilators ?? [],
            };
            const { data, error } = await supabase
                .from("school_info")
                .insert(insertPayload as never)
                .select(SCHOOL_INFO_COLUMNS)
                .single();
            if (error) throw error;
            result = data;
        }

        invalidatePublicBrandingCache();
        revalidatePath("/", "layout");
        return NextResponse.json({ success: true, data: result });
    } catch (error: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(error, "Failed to update school settings") },
            { status: 500 }
        );
    }
}

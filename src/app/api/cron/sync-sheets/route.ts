import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual, createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SHEET_CONFIG_COLUMNS } from "@/lib/supabase/select-columns";
import { isDevAuthDisabled, sanitizeApiError } from "@/lib/api-auth";
import { getValidatedEnv } from "@/lib/env";
import type { Database } from "@/lib/database.types";

export const dynamic = "force-dynamic";

const SYNC_CONCURRENCY = 5;

interface SheetConfigRecord {
    id: string;
    class_id: string;
    section_id: string;
    sheet_id: string;
    sheet_range: string;
    type: string;
}

interface StudentGroupRecord {
    roll: string;
    group_name: string | null;
}

interface SyncResultItem {
    config_id: string;
    success: boolean;
    count?: number;
    error?: string;
}

interface GoogleSheetValuesResponse {
    values?: string[][];
}

function normRoll(r: string): string {
    return (r || "").toString().trim().replace(/^0+/, "") || "0";
}

function normalizeGroupName(val: string): string | null {
    const s = (val || "").toString().trim().toLowerCase();
    if (!s) return null;

    if (s === "science") return "Science";
    if (s === "arts" || s === "humanities") return "Arts";
    if (s === "commerce" || s === "business") return "Commerce";

    return null;
}

async function syncSingleSheetConfig(
    supabase: SupabaseClient<Database>,
    config: SheetConfigRecord,
    apiKey: string
): Promise<SyncResultItem> {
    try {
        const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.sheet_id)}/values/${encodeURIComponent(config.sheet_range)}?key=${encodeURIComponent(apiKey)}`;
        const res = await fetch(url, {
            signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
            return {
                config_id: config.id,
                success: false,
                error: `Failed to fetch Google Sheet: status ${res.status}`,
            };
        }

        const json = (await res.json()) as GoogleSheetValuesResponse;
        const rows: string[][] = json.values || [];
        if (rows.length < 2) {
            return { config_id: config.id, success: false, error: "No data rows found" };
        }

        const headers = rows[0].map((h) => h.toLowerCase().trim());
        const rollIdx = headers.findIndex((h) => h === "roll");
        const nameIdx = headers.findIndex((h) => h === "name" || h === "student name");
        const grpIdx = headers.findIndex(
            (h) => h === "group" || h === "group_name" || h === "group name"
        );

        if (rollIdx < 0 || nameIdx < 0) {
            return {
                config_id: config.id,
                success: false,
                error: "Missing 'roll' or 'name' columns in headers",
            };
        }

        // Fetch existing groups for this section to preserve them
        const { data: rawExistingStudents } = await supabase
            .from("students")
            .select("roll, group_name")
            .eq("class_id", config.class_id)
            .eq("section_id", config.section_id);

        const existingStudents = (rawExistingStudents || []) as StudentGroupRecord[];
        const existingGroups = new Map<string, string | null>(
            existingStudents.map((s) => [normRoll(s.roll), s.group_name])
        );

        const toUpsertMap = new Map<
            string,
            {
                class_id: string;
                section_id: string;
                roll: string;
                name: string;
                group_name: string | null;
            }
        >();

        for (let i = 1; i < rows.length; i++) {
            const rawRoll = (rows[i][rollIdx] || "").toString().trim();
            const name = (rows[i][nameIdx] || "").toString().trim();

            if (!rawRoll || !name) continue;

            let group_name: string | null = null;
            if (grpIdx >= 0 && rows[i][grpIdx]) {
                group_name = normalizeGroupName(rows[i][grpIdx]);
            }

            if (!group_name && existingGroups.has(normRoll(rawRoll))) {
                group_name = existingGroups.get(normRoll(rawRoll)) || null;
            }

            toUpsertMap.set(normRoll(rawRoll), {
                class_id: config.class_id,
                section_id: config.section_id,
                roll: rawRoll,
                name,
                group_name,
            });
        }

        const toUpsert = Array.from(toUpsertMap.values());

        if (toUpsert.length === 0) {
            return { config_id: config.id, success: true, count: 0 };
        }

        const { error } = await supabase
            .from("students")
            .upsert(toUpsert, { onConflict: "class_id,section_id,roll" });

        if (error) {
            return {
                config_id: config.id,
                success: false,
                error: sanitizeApiError(error, "Database upsert failed"),
            };
        }

        return { config_id: config.id, success: true, count: toUpsert.length };
    } catch (err: unknown) {
        return {
            config_id: config.id,
            success: false,
            error: sanitizeApiError(err, "Sheet sync failed"),
        };
    }
}

export async function GET(req: NextRequest) {
    // Secret validation (Bearer token or x-cron-secret header). Query-parameter
    // secrets are accepted ONLY outside production because URLs leak into access logs.
    const { searchParams } = new URL(req.url);
    const authHeader = req.headers.get("authorization");
    const bearerSecret = authHeader?.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : null;
    const headerSecret = req.headers.get("x-cron-secret");
    const querySecret = process.env.NODE_ENV !== "production" ? searchParams.get("secret") : null;
    const providedSecret = bearerSecret || headerSecret || querySecret;
    const expectedSecret = process.env.CRON_SECRET?.trim();

    if (expectedSecret) {
        // Constant-time comparison to prevent timing attacks.
        const a = createHash("sha256").update(providedSecret || "").digest();
        const b = createHash("sha256").update(expectedSecret).digest();
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
            return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
        }
    } else if (process.env.NODE_ENV === "production") {
        return NextResponse.json(
            { success: false, error: "CRON_SECRET is not configured on this server" },
            { status: 503 }
        );
    } else if (!isDevAuthDisabled()) {
        const sessionClient = await createServerSupabaseClient();
        const {
            data: { user },
        } = await sessionClient.auth.getUser();
        if (!user) {
            return NextResponse.json(
                { success: false, error: "Unauthorized - CRON_SECRET or Admin session required" },
                { status: 401 }
            );
        }
        const { data: profile } = await sessionClient
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .maybeSingle();

        if (profile?.role !== "super_admin" && profile?.role !== "admin") {
            return NextResponse.json(
                { success: false, error: "Forbidden - Admin role required" },
                { status: 403 }
            );
        }
    }

    // After verifying CRON_SECRET / admin authorization, use createAdminClient() so RLS
    // does not block server-to-server cron syncs without a user session.
    const supabase = createAdminClient();

    try {
        // Fetch all student sheet configurations
        const { data: rawConfigs, error: configError } = await supabase
            .from("sheet_configs")
            .select(SHEET_CONFIG_COLUMNS)
            .eq("type", "students");

        if (configError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(configError, "Failed to load sheet configurations") },
                { status: 500 }
            );
        }

        const configs = (rawConfigs || []) as unknown as SheetConfigRecord[];

        if (configs.length === 0) {
            return NextResponse.json({
                success: true,
                message: "No active sheet configurations found",
            });
        }

        const apiKey = getValidatedEnv().GOOGLE_SHEETS_API_KEY;
        if (!apiKey) {
            return NextResponse.json(
                { success: false, error: "GOOGLE_SHEETS_API_KEY is not configured" },
                { status: 500 }
            );
        }

        let totalUpserted = 0;
        const syncResults: SyncResultItem[] = [];

        // Bounded concurrency (batches of 5) using Promise.allSettled
        for (let i = 0; i < configs.length; i += SYNC_CONCURRENCY) {
            const batch = configs.slice(i, i + SYNC_CONCURRENCY);
            const outcomes = await Promise.allSettled(
                batch.map((config) => syncSingleSheetConfig(supabase, config, apiKey))
            );

            outcomes.forEach((outcome, idx) => {
                const config = batch[idx];
                if (outcome.status === "fulfilled") {
                    const item = outcome.value;
                    syncResults.push(item);
                    if (item.success && item.count) {
                        totalUpserted += item.count;
                    }
                } else {
                    syncResults.push({
                        config_id: config.id,
                        success: false,
                        error: sanitizeApiError(outcome.reason, "Sheet sync failed"),
                    });
                }
            });
        }

        return NextResponse.json({
            success: true,
            total_upserted: totalUpserted,
            results: syncResults,
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal error") },
            { status: 500 }
        );
    }
}

export async function POST(req: NextRequest) {
    return GET(req);
}

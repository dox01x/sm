import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import {
  formatZodError,
  overdueBulkRemindSchema,
  overdueRemindSchema,
} from "@/lib/schemas/api";
import { sendOverdueReminderSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "accountant"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase, user } = auth;

        const rl = await checkDistributedRateLimit({
            key: `overdue_remind:user:${user.id}`,
            maxAttempts: 40,
            windowSeconds: 60,
        });
        if (!rl.allowed) {
            return NextResponse.json(
                { success: false, error: "Too many SMS reminder requests. Please wait before retrying." },
                { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
            );
        }

        let rawBody: unknown;
        try {
            rawBody = await req.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const isBulk =
            typeof rawBody === "object" &&
            rawBody !== null &&
            "reminders" in rawBody &&
            Array.isArray((rawBody as { reminders?: unknown }).reminders);

        const items = (() => {
            if (isBulk) {
                const parsedBulk = overdueBulkRemindSchema.safeParse(rawBody);
                if (!parsedBulk.success) {
                    return { error: formatZodError(parsedBulk.error) };
                }
                return { list: parsedBulk.data.reminders };
            }
            const parsedSingle = overdueRemindSchema.safeParse(rawBody);
            if (!parsedSingle.success) {
                return { error: formatZodError(parsedSingle.error) };
            }
            return { list: [parsedSingle.data] };
        })();

        if ("error" in items) {
            return NextResponse.json({ success: false, error: items.error }, { status: 400 });
        }

        const studentIds = Array.from(new Set(items.list.map((r) => r.studentId)));
        const { data: students, error: stdError } = await supabase
            .from("students")
            .select("id, name, phone")
            .in("id", studentIds);

        if (stdError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(stdError, "Failed to load student contacts") },
                { status: 500 }
            );
        }

        const studentMap = new Map(
            (students || []).map((s) => [s.id, s])
        );

        const todayBD = getBangladeshLocalDateString();
        const cooldownSet = new Set<string>();
        try {
            const { data: sentToday, error: cooldownErr } = await (supabase as unknown as {
                from: (t: string) => {
                    select: (c: string) => {
                        eq: (c: string, v: string) => {
                            eq: (c: string, v: string) => {
                                in: (c: string, v: string[]) => Promise<{
                                    data: Array<{ student_id: string }> | null;
                                    error: { code?: string; message?: string } | null;
                                }>;
                            };
                        };
                    };
                };
            })
                .from("sms_logs")
                .select("student_id")
                .eq("sms_type", "overdue")
                .eq("sent_date", todayBD)
                .in("student_id", studentIds);

            if (cooldownErr) {
                const isMissingTable =
                    cooldownErr.code === "42P01" ||
                    cooldownErr.code === "PGRST205" ||
                    String(cooldownErr.message || "").includes("sms_logs");
                if (!isMissingTable && process.env.NODE_ENV === "production") {
                    console.error("[OverdueRemind] sms_logs cooldown query failed:", cooldownErr);
                    return NextResponse.json(
                        { success: false, error: "Unable to verify SMS reminder cooldown right now. Please try again." },
                        { status: 503 }
                    );
                }
            }

            for (const row of sentToday || []) {
                if (row.student_id) cooldownSet.add(row.student_id);
            }
        } catch (err) {
            if (process.env.NODE_ENV === "production") {
                console.error("[OverdueRemind] sms_logs cooldown exception:", err);
                return NextResponse.json(
                    { success: false, error: "Unable to verify SMS reminder cooldown right now. Please try again." },
                    { status: 503 }
                );
            }
        }

        const { data: schoolInfo } = await supabase
            .from("school_info")
            .select("name")
            .limit(1)
            .maybeSingle();
        const schoolName = schoolInfo?.name || "School";

        if (!isBulk) {
            const item = items.list[0];
            const student = studentMap.get(item.studentId);
            if (!student || !student.phone) {
                return NextResponse.json(
                    { success: false, error: "Student or parent contact phone number not found" },
                    { status: 404 }
                );
            }
            if (cooldownSet.has(item.studentId)) {
                return NextResponse.json(
                    { success: false, error: "An overdue reminder SMS was already sent to this student today" },
                    { status: 429 }
                );
            }

            const res = await sendOverdueReminderSms({
                phone: student.phone,
                studentName: student.name,
                outstanding: Number(item.outstanding),
                monthName: item.monthName,
                schoolName,
            });

            if (res.success) {
                try {
                    await (supabase as unknown as {
                        from: (t: string) => { insert: (row: unknown) => Promise<unknown> };
                    })
                        .from("sms_logs")
                        .insert({
                            student_id: item.studentId,
                            phone: student.phone,
                            sms_type: "overdue",
                            message: `Overdue reminder BDT ${item.outstanding} (${item.monthName})`,
                            status: "sent",
                            gateway: res.gateway || null,
                            actor_id: user.id,
                            sent_date: todayBD,
                        });
                } catch {
                    // ignore if sms_logs table unavailable
                }
                return NextResponse.json({ success: true, message: res.message });
            }
            console.error("[OverdueRemind] SMS dispatch failed:", res.message);
            return NextResponse.json(
                { success: false, error: "Failed to dispatch overdue reminder SMS" },
                { status: 502 }
            );
        }

        // Bulk reminder dispatch
        let sentCount = 0;
        let skippedCooldown = 0;
        let skippedNoPhone = 0;
        let failedCount = 0;
        const smsLogRows: Array<Record<string, unknown>> = [];

        for (const item of items.list) {
            const student = studentMap.get(item.studentId);
            if (!student || !student.phone || student.phone.trim().length < 8) {
                skippedNoPhone++;
                continue;
            }
            if (cooldownSet.has(item.studentId)) {
                skippedCooldown++;
                continue;
            }

            cooldownSet.add(item.studentId);
            const res = await sendOverdueReminderSms({
                phone: student.phone,
                studentName: student.name,
                outstanding: Number(item.outstanding),
                monthName: item.monthName,
                schoolName,
            });

            if (res.success) {
                sentCount++;
                smsLogRows.push({
                    student_id: item.studentId,
                    phone: student.phone,
                    sms_type: "overdue",
                    message: `Overdue reminder BDT ${item.outstanding} (${item.monthName})`,
                    status: "sent",
                    gateway: res.gateway || null,
                    actor_id: user.id,
                    sent_date: todayBD,
                });
            } else {
                failedCount++;
            }
        }

        if (smsLogRows.length > 0) {
            try {
                await (supabase as unknown as {
                    from: (t: string) => { insert: (rows: unknown) => Promise<unknown> };
                })
                    .from("sms_logs")
                    .insert(smsLogRows);
            } catch {
                // ignore if sms_logs table unavailable
            }
        }

        return NextResponse.json({
            success: true,
            data: { sentCount, skippedCooldown, skippedNoPhone, failedCount },
            message: `Sent ${sentCount} reminder(s)${skippedCooldown > 0 ? `, ${skippedCooldown} skipped (already reminded today)` : ""}${skippedNoPhone > 0 ? `, ${skippedNoPhone} missing phone` : ""}`,
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

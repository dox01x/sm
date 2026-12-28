import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { sendAbsenceAlertSms } from "@/lib/sms-gateway";
import { getBangladeshLocalDateString } from "@/lib/finance-utils";
import { runInBackground } from "@/lib/cloudflare-runtime";
import { attendanceBatchSchema, formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

const DELETE_BATCH_SIZE = 200;

export async function POST(req: NextRequest) {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const rl = await checkDistributedRateLimit({
        key: `att_batch:user:${user.id}`,
        maxAttempts: 30,
        windowSeconds: 60,
    });
    if (!rl.allowed) {
        return NextResponse.json(
            { success: false, error: "Too many attendance submissions. Please wait a moment." },
            { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
        );
    }

    let rawBody: unknown;
    try {
        rawBody = await req.json();
    } catch {
        return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = attendanceBatchSchema.safeParse(rawBody);
    if (!parsed.success) {
        return NextResponse.json(
            { success: false, error: formatZodError(parsed.error) },
            { status: 400 }
        );
    }

    const { records, deleted, sendAbsenceSms } = parsed.data as typeof parsed.data & {
        sendAbsenceSms?: boolean;
    };

    // Role-based validation first: verify class_teacher assignments BEFORE querying students
    // so unassigned class/section payloads and RLS-hidden students consistently return 403 Forbidden.
    let assignedSet: Set<string> | null = null;
    if (role === "class_teacher") {
        const { data: assignments, error: assignErr } = await getAssignedClasses(supabase, user.id);
        if (assignErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(assignErr, "Failed to verify class assignments") },
                { status: 500 }
            );
        }

        if (assignments.length === 0) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Forbidden: No class assignments found for your account",
                },
                { status: 403 }
            );
        }

        assignedSet = new Set(
            assignments.map((a) => `${a.class_id}:${a.section_id}`)
        );

        const hasUnauthorizedPayloadClass = records.some(
            (r) => !assignedSet!.has(`${r.class_id}:${r.section_id}`)
        );
        if (hasUnauthorizedPayloadClass) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Unauthorized: You can only manage attendance for your assigned class and section",
                },
                { status: 403 }
            );
        }
    }

    // Verify all referenced students exist and match their declared (class_id, section_id)
    const allStudentIds = Array.from(
        new Set([...records.map((r) => r.student_id), ...deleted.map((d) => d.student_id)])
    );
    const studentMap = new Map<string, { class_id: string; section_id: string }>();

    for (let i = 0; i < allStudentIds.length; i += DELETE_BATCH_SIZE) {
        const batchIds = allStudentIds.slice(i, i + DELETE_BATCH_SIZE);
        const { data: studentRows, error: studentErr } = await supabase
            .from("students")
            .select("id, class_id, section_id")
            .in("id", batchIds);

        if (studentErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(studentErr, "Failed to verify student records") },
                { status: 500 }
            );
        }

        for (const s of studentRows || []) {
            studentMap.set(s.id, { class_id: s.class_id, section_id: s.section_id });
        }
    }

    if (role === "class_teacher") {
        const hasUnauthorizedRecord = records.some((r) => {
            const stu = studentMap.get(r.student_id);
            return (
                !stu ||
                !assignedSet!.has(`${r.class_id}:${r.section_id}`) ||
                !assignedSet!.has(`${stu.class_id}:${stu.section_id}`)
            );
        });

        const hasUnauthorizedDelete = deleted.some((d) => {
            const stu = studentMap.get(d.student_id);
            return !stu || !assignedSet!.has(`${stu.class_id}:${stu.section_id}`);
        });

        if (hasUnauthorizedRecord || hasUnauthorizedDelete) {
            return NextResponse.json(
                {
                    success: false,
                    error: "Unauthorized: You can only manage attendance for your assigned class and section",
                },
                { status: 403 }
            );
        }
    }

    for (const r of records) {
        const stu = studentMap.get(r.student_id);
        if (!stu) {
            return NextResponse.json(
                { success: false, error: `Student not found: ${r.student_id}` },
                { status: 400 }
            );
        }
    }

    for (const d of deleted) {
        if (!studentMap.has(d.student_id)) {
            return NextResponse.json(
                { success: false, error: `Student not found: ${d.student_id}` },
                { status: 400 }
            );
        }
    }

    for (const r of records) {
        const stu = studentMap.get(r.student_id)!;
        if (stu.class_id !== r.class_id || stu.section_id !== r.section_id) {
            return NextResponse.json(
                { success: false, error: "Student does not belong to the specified class and section" },
                { status: 400 }
            );
        }
    }

    // Reject attendance upserts for future dates (Asia/Dhaka institutional calendar)
    const todayBD = getBangladeshLocalDateString();
    const futureDates = Array.from(
        new Set(records.filter((r) => r.att_date > todayBD).map((r) => r.att_date))
    ).sort();
    if (futureDates.length > 0) {
        return NextResponse.json(
            {
                success: false,
                error: `Cannot save attendance for future dates (${futureDates.slice(0, 5).join(", ")}). Attendance can only be recorded up to today (${todayBD}).`,
            },
            { status: 400 }
        );
    }

    // Protect approved leave-locked rows from manual overwrite or deletion
    const allDates = Array.from(
        new Set([...records.map((r) => r.att_date), ...deleted.map((d) => d.att_date)])
    );
    const lockedKeys = new Set<string>();
    if (allDates.length > 0 && allStudentIds.length > 0) {
        const { data: lockedRows } = await (supabase as unknown as {
            from: (t: string) => {
                select: (c: string) => {
                    in: (c: string, v: string[]) => {
                        in: (c: string, v: string[]) => {
                            not: (c: string, op: string, v: null) => Promise<{
                                data: Array<{ student_id: string; att_date: string }> | null;
                            }>;
                        };
                    };
                };
            };
        })
            .from("attendance_records")
            .select("student_id, att_date")
            .in("att_date", allDates)
            .in("student_id", allStudentIds)
            .not("locked_by_leave_id", "is", null);

        for (const lr of lockedRows ?? []) {
            lockedKeys.add(`${lr.student_id}:${lr.att_date}`);
        }
    }

    const unlockedRecords = records.filter((r) => !lockedKeys.has(`${r.student_id}:${r.att_date}`));
    const unlockedDeleted = deleted.filter((d) => !lockedKeys.has(`${d.student_id}:${d.att_date}`));

    // Upsert in chunks
    const chunkSize = 500;
    let total = 0;
    for (let i = 0; i < unlockedRecords.length; i += chunkSize) {
        const chunk = unlockedRecords.slice(i, i + chunkSize).map((r) => ({
            student_id: r.student_id,
            class_id: r.class_id,
            section_id: r.section_id,
            att_date: r.att_date,
            status: r.status,
            source: "manual",
        }));
        const { error } = await supabase
            .from("attendance_records")
            .upsert(chunk, { onConflict: "student_id,att_date" });
        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to save attendance records") },
                { status: 500 }
            );
        }
        total += chunk.length;
    }

    // Batch deletions grouped by att_date with .in("student_id", ids) instead of N+1 deletes
    if (unlockedDeleted.length > 0) {
        const deletedByDate = new Map<string, Set<string>>();
        for (const item of unlockedDeleted) {
            const set = deletedByDate.get(item.att_date) ?? new Set<string>();
            set.add(item.student_id);
            deletedByDate.set(item.att_date, set);
        }

        for (const [attDate, studentIdSet] of deletedByDate.entries()) {
            const studentIds = Array.from(studentIdSet);
            for (let i = 0; i < studentIds.length; i += DELETE_BATCH_SIZE) {
                const batchIds = studentIds.slice(i, i + DELETE_BATCH_SIZE);
                const { error: deleteErr } = await supabase
                    .from("attendance_records")
                    .delete()
                    .eq("att_date", attDate)
                    .in("student_id", batchIds);
                if (deleteErr) {
                    return NextResponse.json(
                        { success: false, error: sanitizeApiError(deleteErr, "Failed to delete attendance records") },
                        { status: 500 }
                    );
                }
            }
        }
    }

    // Asynchronously send absence SMS alerts ONLY for today's date (Asia/Dhaka) when enabled,
    // wrapped in runInBackground() so Cloudflare Workers waits for SMS dispatch via ctx.waitUntil().
    const shouldSendSms = sendAbsenceSms === true;
    const absentRecords = shouldSendSms
        ? records.filter((r) => r.status === "A" && r.att_date === todayBD)
        : [];
    if (absentRecords.length > 0) {
        runInBackground((async () => {
            try {
                const { data: schoolInfo } = await supabase
                    .from("school_info")
                    .select("name")
                    .limit(1)
                    .maybeSingle();
                const schoolName = schoolInfo?.name || "School";

                const absentStudentIds = Array.from(new Set(absentRecords.map((r) => r.student_id)));
                const absentStudentMap = new Map<string, { name: string; phone: string | null }>();

                for (let i = 0; i < absentStudentIds.length; i += DELETE_BATCH_SIZE) {
                    const batchIds = absentStudentIds.slice(i, i + DELETE_BATCH_SIZE);
                    const { data: students } = await supabase
                        .from("students")
                        .select("id, name, phone")
                        .in("id", batchIds);

                    for (const s of (students || []) as Array<{
                        id: string;
                        name: string;
                        phone: string | null;
                    }>) {
                        absentStudentMap.set(s.id, { name: s.name, phone: s.phone });
                    }
                }

                // Skip students who already received an absence SMS today
                const alreadySentSet = new Set<string>();
                try {
                    const { data: sentToday } = await (supabase as unknown as {
                        from: (t: string) => {
                            select: (c: string) => {
                                in: (c: string, v: string[]) => {
                                    eq: (c: string, v: string) => {
                                        in: (c: string, v: string[]) => Promise<{ data: Array<{ student_id: string }> | null }>;
                                    };
                                };
                            };
                        };
                    })
                        .from("sms_logs")
                        .select("student_id")
                        .in("sms_type", ["absence_alert", "absence"])
                        .eq("sent_date", todayBD)
                        .in("student_id", absentStudentIds);
                    for (const row of sentToday || []) {
                        if (row.student_id) alreadySentSet.add(row.student_id);
                    }
                } catch {
                    // sms_logs table may not exist in older/mock DBs
                }

                const smsLogRows: Array<Record<string, unknown>> = [];
                for (const r of absentRecords) {
                    if (alreadySentSet.has(r.student_id)) continue;
                    const s = absentStudentMap.get(r.student_id);
                    if (s?.phone && s.phone.trim().length >= 8) {
                        alreadySentSet.add(r.student_id);
                        const smsRes = await sendAbsenceAlertSms({
                            phone: s.phone,
                            studentName: s.name,
                            date: r.att_date,
                            schoolName,
                        });
                        smsLogRows.push({
                            student_id: r.student_id,
                            phone: s.phone,
                            sms_type: "absence_alert",
                            message: `Absence alert for ${s.name} on ${r.att_date}`,
                            status: smsRes.success ? "sent" : "failed",
                            gateway: smsRes.gateway || null,
                            actor_id: user.id,
                            sent_date: todayBD,
                        });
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
                        // Ignore logging error if sms_logs absent
                    }
                }
            } catch (err) {
                console.error("[Absence SMS Send Error]", err);
            }
        })());
    }

    return NextResponse.json({ success: true, data: { upserted: total, deleted: deleted.length } });
}

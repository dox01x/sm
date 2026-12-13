import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { sendAbsenceAlertSms } from "@/lib/sms-gateway";
import { getDhakaDateString, getDhakaYearMonth } from "@/lib/date-utils";
import { runInBackground } from "@/lib/cloudflare-runtime";
import { fetchGoogleSheetValues } from "@/lib/google-sheets";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { attendanceImportSchema, formatZodError } from "@/lib/schemas/api";

export const dynamic = "force-dynamic";

type WarningItem = { row?: number; message: string };

function normalizeHeader(h: string): string {
    return (h || "").toString().trim().toLowerCase().replace(/\s+/g, " ");
}

function normRoll(r: string): string {
    return (r || "").toString().trim().replace(/^0+/, "") || "0";
}

function normPA(v: string): "P" | "A" | null {
    const raw = (v || "").toString().trim().toLowerCase();
    if (!raw) return null;
    // Remove punctuation/symbol noise like ".", "/", "-", "_" and spaces.
    const t = raw.replace(/[\s._\-\/\\]+/g, "");

    // Present variants
    if (
        t === "p" ||
        t === "present" ||
        t === "uposthit" ||
        t === "presente" ||
        t === "1" ||
        t === "yes" ||
        t === "y"
    ) return "P";

    // Absent variants
    if (
        t === "a" ||
        t === "absent" ||
        t === "onuposthit" ||
        t === "0" ||
        t === "no" ||
        t === "n"
    ) return "A";

    return null;
}

function pad2(n: number): string {
    return n.toString().padStart(2, "0");
}

function parseDateHeader(
    raw: string,
    defaults: { year?: number; month?: number }
): string | null {
    const s = (raw || "").toString().trim();
    if (!s) return null;

    const { year: currentYear, month: currentMonth } = getDhakaYearMonth();

    // ISO yyyy-mm-dd
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    // dd/mm/yyyy or dd-mm-yyyy
    const m1 = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m1) {
        const d = Number(m1[1]);
        const mo = Number(m1[2]);
        const y = Number(m1[3]);
        if (y >= 1900 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad2(mo)}-${pad2(d)}`;
    }

    // dd/mm or dd-mm (use provided year/month or assume current year)
    const m2 = s.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
    if (m2) {
        const d = Number(m2[1]);
        const mo = Number(m2[2]);
        const y = defaults.year || currentYear;
        if (y && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${pad2(mo)}-${pad2(d)}`;
    }

    // plain day number header e.g. "1".."31" (use defaults.year+defaults.month or current)
    if (/^\d{1,2}$/.test(s)) {
        const d = Number(s);
        const y = defaults.year || currentYear;
        const mo = defaults.month || currentMonth;
        if (y && mo && d >= 1 && d <= 31) return `${y}-${pad2(mo)}-${pad2(d)}`;
    }

    return null;
}

export async function POST(req: NextRequest) {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const rl = await checkDistributedRateLimit({
        key: `attendance_import:user:${user.id}`,
        maxAttempts: 20,
        windowSeconds: 300,
    });
    if (!rl.allowed) {
        return NextResponse.json(
            { success: false, error: "Too many import requests. Please wait a moment and try again." },
            { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
        );
    }

    let rawBody: unknown;
    try {
        rawBody = await req.json();
    } catch {
        return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = attendanceImportSchema.safeParse(rawBody);
    if (!parsed.success) {
        return NextResponse.json(
            { success: false, error: formatZodError(parsed.error) },
            { status: 400 }
        );
    }

    const { class_id, section_id, sheet_id, range, year, month } = parsed.data;

    // Role-based validation: class_teacher can only import attendance for assigned class/section
    if (role === "class_teacher") {
        const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
        if (assignErr) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(assignErr, "Failed to verify class permissions") },
                { status: 500 }
            );
        }

        const isAssigned = assigned.some(
            (a) => a.class_id === class_id && a.section_id === section_id
        );

        if (!isAssigned) {
            return NextResponse.json(
                { success: false, error: "Unauthorized: You can only import attendance for your assigned class and section" },
                { status: 403 }
            );
        }

        // Prevent class_teacher from probing arbitrary external Google Sheets via server API key
        const { data: registeredSheet } = await supabase
            .from("sheet_configs")
            .select("id")
            .eq("sheet_id", sheet_id.trim())
            .eq("class_id", class_id)
            .eq("section_id", section_id)
            .maybeSingle();

        if (!registeredSheet) {
            return NextResponse.json(
                { success: false, error: "Forbidden: This Google Sheet is not configured for your assigned class and section" },
                { status: 403 }
            );
        }
    }

    // Fetch sheet values directly via Google Sheets service (no HTTP loopback)
    const sheetResult = await fetchGoogleSheetValues(sheet_id, range);
    if (!sheetResult.success) {
        return NextResponse.json(
            { success: false, error: sheetResult.error || "Failed to fetch Google Sheet" },
            { status: sheetResult.status || 500 }
        );
    }

    const rows: string[][] = sheetResult.data || [];
    if (rows.length < 2) {
        return NextResponse.json({ success: false, error: "No data rows found in sheet" }, { status: 400 });
    }

    const header = rows[0].map((h) => normalizeHeader(h));
    const rollIdx = header.findIndex((h) => h === "roll");
    const nameIdx = header.findIndex((h) => h === "name" || h === "student name");
    const studentIdIdx = header.findIndex((h) => h === "student_id" || h === "student id" || h === "id");

    if (rollIdx < 0) {
        return NextResponse.json({ success: false, error: "Sheet must include a 'roll' column" }, { status: 400 });
    }

    // Determine date columns (anything that looks like a date, excluding known id/name columns)
    const dateCols: { idx: number; date: string }[] = [];
    for (let i = 0; i < header.length; i++) {
        if (i === rollIdx || i === nameIdx || i === studentIdIdx) continue;
        const raw = (rows[0][i] || "").toString().trim();
        const d = parseDateHeader(raw, { year, month });
        if (d) dateCols.push({ idx: i, date: d });
    }

    if (dateCols.length === 0) {
        return NextResponse.json(
            {
                success: false,
                error:
                    "No date columns detected. Use date headers like YYYY-MM-DD or DD/MM/YYYY (or day numbers with year+month provided).",
            },
            { status: 400 }
        );
    }

    const todayBD = getDhakaDateString();
    const warnings: WarningItem[] = [];
    const validDateCols = dateCols.filter((dc) => dc.date <= todayBD);
    const futureDateCols = dateCols.filter((dc) => dc.date > todayBD);

    for (const dc of futureDateCols) {
        warnings.push({
            message: `Skipped future date column '${dc.date}' (attendance cannot be recorded ahead of today, ${todayBD})`,
        });
    }

    if (validDateCols.length === 0) {
        return NextResponse.json(
            {
                success: false,
                error: `All detected date columns are in the future (after ${todayBD}). Attendance cannot be imported for future dates.`,
                data: {
                    detected_dates: [],
                    matched_students_rows: 0,
                    imported_records: 0,
                    skipped_rows: 0,
                    warnings: warnings.slice(0, 50),
                },
            },
            { status: 400 }
        );
    }

    // Load students for this class/section for roll matching (fast map with roll normalization)
    type StudentRow = { id: string; roll: string; student_id: string | null; name: string };
    const { data: rawStudents, error: stuErr } = await fetchAllPages<StudentRow>((from, to) =>
        supabase
            .from("students")
            .select("id, roll, student_id, name")
            .eq("class_id", class_id)
            .eq("section_id", section_id)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: StudentRow[] | null;
            error: PostgrestError | null;
        }>
    );
    if (stuErr) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(stuErr, "Failed to load students") },
            { status: 500 }
        );
    }

    const students = rawStudents || [];

    const byRoll = new Map<string, { id: string; name: string; roll: string; student_id: string | null }>();
    const byStudentId = new Map<string, { id: string; name: string; roll: string }>();
    students.forEach((s) => {
        byRoll.set(normRoll(String(s.roll)), { id: s.id, name: s.name, roll: s.roll, student_id: s.student_id });
        if (s.student_id) byStudentId.set(String(s.student_id).trim(), { id: s.id, name: s.name, roll: s.roll });
    });

    const records: {
        student_id: string;
        class_id: string;
        section_id: string;
        att_date: string;
        status: "P" | "A";
        source: string;
    }[] = [];

    let skipped = 0;
    let matchedStudents = 0;

    for (let r = 1; r < rows.length; r++) {
        const row = rows[r] || [];
        const rawRoll = (row[rollIdx] || "").toString().trim();
        const rollNormalized = normRoll(rawRoll);
        const sheetName = nameIdx >= 0 ? (row[nameIdx] || "").toString().trim() : "";
        const sheetStudentId = studentIdIdx >= 0 ? (row[studentIdIdx] || "").toString().trim() : "";

        if (!rawRoll && !sheetStudentId) {
            skipped++;
            continue;
        }

        let student: { id: string; name: string; roll?: string } | null = null;
        if (sheetStudentId && byStudentId.has(sheetStudentId)) {
            const s = byStudentId.get(sheetStudentId)!;
            student = { id: s.id, name: s.name, roll: s.roll };
        } else if (rawRoll && byRoll.has(rollNormalized)) {
            const s = byRoll.get(rollNormalized)!;
            student = { id: s.id, name: s.name, roll: s.roll || rawRoll };
        }

        if (!student) {
            skipped++;
            warnings.push({ row: r + 1, message: `Student not found for roll '${rawRoll}'${sheetStudentId ? ` / student_id '${sheetStudentId}'` : ""}` });
            continue;
        }

        matchedStudents++;
        if (sheetName && student.name && normalizeHeader(sheetName) !== normalizeHeader(student.name)) {
            warnings.push({ row: r + 1, message: `Name mismatch for roll '${rawRoll}': sheet '${sheetName}' vs DB '${student.name}'` });
        }

        for (const dc of validDateCols) {
            const cell = row[dc.idx];
            const status = normPA(cell || "");
            if (!status) continue; // blank/unknown -> ignore
            records.push({
                student_id: student.id,
                class_id,
                section_id,
                att_date: dc.date,
                status,
                source: "google_sheets",
            });
        }
    }

    if (records.length === 0) {
        return NextResponse.json({
            success: true,
            data: {
                detected_dates: validDateCols.map((d) => d.date),
                matched_students_rows: matchedStudents,
                imported_records: 0,
                skipped_rows: skipped,
                warnings: warnings.slice(0, 50),
                message: "Sheet configuration saved. No attendance values (P/A) found yet.",
            },
        });
    }

    // Upsert in chunks (avoid payload limits)
    let insertedOrUpdated = 0;
    const chunkSize = 1000;
    for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize);
        const { error } = await supabase
            .from("attendance_records")
            .upsert(chunk, { onConflict: "student_id,att_date" });
        if (error) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(error, "Failed to save attendance records"), warnings },
                { status: 500 }
            );
        }
        insertedOrUpdated += chunk.length;
    }

    // Asynchronously send absence SMS alerts ONLY for today's date via ctx.waitUntil()
    const absentRecords = records.filter((r) => r.status === "A" && r.att_date === todayBD);
    if (absentRecords.length > 0) {
        runInBackground((async () => {
            try {
                const { data: schoolInfo } = await supabase.from("school_info").select("name").limit(1).maybeSingle();
                const schoolName = schoolInfo?.name || "School";
                
                const uniqueAbsentStudentIds = Array.from(new Set(absentRecords.map(r => r.student_id)));
                const { data: rawStudentsList } = await supabase
                    .from("students")
                    .select("id, name, phone")
                    .in("id", uniqueAbsentStudentIds);
                
                if (rawStudentsList) {
                    const studentMap = new Map<string, { name: string; phone: string | null }>(
                        (rawStudentsList as { id: string; name: string; phone: string | null }[]).map((s) => [s.id, { name: s.name, phone: s.phone }])
                    );

                    // Respect daily sms_logs cooldown so repeated re-imports don't spam parents
                    const cooldownSet = new Set<string>();
                    try {
                        const { data: existingLogs } = await (supabase as unknown as {
                            from: (t: string) => {
                                select: (c: string) => {
                                    eq: (c: string, v: string) => {
                                        eq: (c: string, v: string) => {
                                            in: (c: string, v: string[]) => Promise<{ data: Array<{ student_id: string }> | null }>;
                                        };
                                    };
                                };
                            };
                        })
                            .from("sms_logs")
                            .select("student_id")
                            .eq("sms_type", "absence_alert")
                            .eq("sent_date", todayBD)
                            .in("student_id", uniqueAbsentStudentIds);
                        for (const row of existingLogs || []) {
                            if (row.student_id) cooldownSet.add(row.student_id);
                        }
                    } catch {
                        // sms_logs table may not exist pre-migration
                    }

                    const sentKeys = new Set<string>();
                    const smsLogRows: Array<Record<string, unknown>> = [];
                    for (const r of absentRecords) {
                        const key = `${r.student_id}__${r.att_date}`;
                        if (sentKeys.has(key) || cooldownSet.has(r.student_id)) continue;
                        sentKeys.add(key);

                        const s = studentMap.get(r.student_id);
                        if (s?.phone && s.phone.trim().length >= 8) {
                            const smsRes = await sendAbsenceAlertSms({
                                phone: s.phone,
                                studentName: s.name,
                                date: r.att_date,
                                schoolName
                            });
                            if (smsRes.success) {
                                cooldownSet.add(r.student_id);
                                smsLogRows.push({
                                    student_id: r.student_id,
                                    phone: s.phone.trim(),
                                    sms_type: "absence_alert",
                                    message: `${schoolName}: ${s.name} was marked absent on ${r.att_date}.`,
                                    status: "sent",
                                    gateway: smsRes.gateway || null,
                                    actor_id: user.id,
                                    sent_date: todayBD,
                                });
                            }
                        }
                    }
                    if (smsLogRows.length > 0) {
                        try {
                            await (supabase as unknown as {
                                from: (t: string) => { insert: (rows: unknown) => Promise<unknown> };
                            }).from("sms_logs").insert(smsLogRows);
                        } catch {
                            // ignore if sms_logs table unavailable
                        }
                    }
                }
            } catch (err) {
                console.error("[Import Absence SMS Send Error]", err);
            }
        })());
    }

    return NextResponse.json({
        success: true,
        data: {
            detected_dates: validDateCols.map((d) => d.date),
            matched_students_rows: matchedStudents,
            imported_records: insertedOrUpdated,
            skipped_rows: skipped,
            warnings: warnings.slice(0, 50),
        },
    });
}


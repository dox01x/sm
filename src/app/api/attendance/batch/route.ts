import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/api-auth";
import { sendAbsenceAlertSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

type BatchRecord = {
    student_id: string;
    class_id: string;
    section_id: string;
    att_date: string;
    status: "P" | "A";
};

export async function POST(req: NextRequest) {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    let body: { records: BatchRecord[] };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
    }

    const { records } = body;
    if (!Array.isArray(records) || records.length === 0) {
        return NextResponse.json({ success: false, error: "records array is required" }, { status: 400 });
    }

    // Role-based validation: class_teacher can only submit records for assigned class/section
    if (role === "class_teacher") {
        const { data: assignments } = await supabase
            .from("class_teacher_assignments")
            .select("class_id, section_id")
            .eq("user_id", user.id);

        const assignedSet = new Set(
            (assignments || []).map((a) => `${a.class_id}:${a.section_id}`)
        );

        const hasUnauthorized = records.some(
            (r) => !assignedSet.has(`${r.class_id}:${r.section_id}`)
        );

        if (hasUnauthorized) {
            return NextResponse.json(
                { success: false, error: "Unauthorized: You can only submit attendance for your assigned class and section" },
                { status: 403 }
            );
        }
    }

    // Validate each record
    for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (!r.student_id || !r.class_id || !r.section_id || !r.att_date || !r.status) {
            return NextResponse.json(
                { success: false, error: `Record ${i}: missing required fields` },
                { status: 400 }
            );
        }
        if (r.status !== "P" && r.status !== "A") {
            return NextResponse.json(
                { success: false, error: `Record ${i}: status must be 'P' or 'A'` },
                { status: 400 }
            );
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.att_date)) {
            return NextResponse.json(
                { success: false, error: `Record ${i}: att_date must be in YYYY-MM-DD format` },
                { status: 400 }
            );
        }
    }

    // Upsert in chunks
    const chunkSize = 500;
    let total = 0;
    for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize).map((r) => ({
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
            return NextResponse.json({ success: false, error: error.message }, { status: 500 });
        }
        total += chunk.length;
    }

    // Asynchronously fetch and send absence SMS alerts in background using correct individual record dates
    const absentRecords = records.filter((r) => r.status === "A");
    if (absentRecords.length > 0) {
        void (async () => {
            try {
                const { data: schoolInfo } = await supabase.from("school_info").select("name").limit(1).maybeSingle();
                const schoolName = schoolInfo?.name || "School";

                const absentStudentIds = Array.from(new Set(absentRecords.map((r) => r.student_id)));
                const { data: students } = await supabase
                    .from("students")
                    .select("id, name, phone")
                    .in("id", absentStudentIds);

                if (students) {
                    const studentMap = new Map<string, { name: string; phone: string | null }>(
                        students.map((s: { id: string; name: string; phone: string | null }) => [s.id, { name: s.name, phone: s.phone }])
                    );
                    for (const r of absentRecords) {
                        const s = studentMap.get(r.student_id);
                        if (s?.phone && s.phone.trim().length >= 8) {
                            await sendAbsenceAlertSms({
                                phone: s.phone,
                                studentName: s.name,
                                date: r.att_date,
                                schoolName,
                            });
                        }
                    }
                }
            } catch (err) {
                console.error("[Absence SMS Send Error]", err);
            }
        })();
    }

    return NextResponse.json({ success: true, data: { upserted: total } });
}

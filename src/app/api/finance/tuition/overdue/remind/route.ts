import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError, overdueRemindSchema } from "@/lib/schemas/api";
import { sendOverdueReminderSms } from "@/lib/sms-gateway";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(['super_admin', 'admin', 'accountant']);
        if (auth instanceof NextResponse) return auth;
        const { supabase } = auth;

        let rawBody: unknown;
        try {
            rawBody = await req.json();
        } catch {
            return NextResponse.json(
                { success: false, error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = overdueRemindSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { studentId, outstanding, monthName } = parsed.data;

        // Fetch student contact details
        const { data: student, error: stdError } = await supabase
            .from("students")
            .select("name, phone")
            .eq("id", studentId)
            .maybeSingle();

        if (stdError) {
            return NextResponse.json(
                { success: false, error: sanitizeApiError(stdError, "Failed to load student contact") },
                { status: 500 }
            );
        }
        if (!student || !student.phone) {
            return NextResponse.json(
                { success: false, error: "Student or parent contact phone number not found" },
                { status: 404 }
            );
        }

        const { data: schoolInfo } = await supabase
            .from("school_info")
            .select("name")
            .limit(1)
            .maybeSingle();
        const schoolName = schoolInfo?.name || "School";

        const res = await sendOverdueReminderSms({
            phone: student.phone,
            studentName: student.name,
            outstanding: Number(outstanding),
            monthName,
            schoolName,
        });

        if (res.success) {
            return NextResponse.json({ success: true, message: res.message });
        } else {
            return NextResponse.json({ success: false, error: res.message });
        }
    } catch (err: unknown) {
        return NextResponse.json(
            { success: false, error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

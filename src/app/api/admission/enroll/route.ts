import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatZodError } from "@/lib/schemas/api";
import { getTodayDhakaIso } from "@/lib/admission";

export const dynamic = "force-dynamic";

const enrollSchema = z.object({
  application_id: z.string().uuid("Valid application ID is required"),
  class_id: z.string().uuid("Class is required"),
  section_id: z.string().uuid("Section is required"),
  roll: z.string().trim().min(1, "Roll number is required").max(24),
  academic_year: z.string().trim().min(4).max(16).optional(),
  residence_type: z
    .enum(["non_residential", "residential", "day_care"])
    .default("non_residential"),
  uses_transport: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().nullable(),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/**
 * 1-Click Enrollment: converts an online admission application into an active
 * student record and marks the application as `admitted`.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    const parsed = enrollSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const input = parsed.data;
    let db: DynamicDb;
    try {
      db = createAdminClient() as unknown as DynamicDb;
    } catch {
      db = auth.supabase as unknown as DynamicDb;
    }

    const { data: app, error: appErr } = await db
      .from("admission_applications")
      .select("*")
      .eq("id", input.application_id)
      .maybeSingle();

    if (appErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(appErr, "Failed to load application") },
        { status: 500 }
      );
    }
    if (!app) {
      return NextResponse.json(
        { success: false, error: "Admission application not found" },
        { status: 404 }
      );
    }
    if (app.status === "admitted") {
      return NextResponse.json(
        { success: false, error: "This applicant has already been enrolled as a student" },
        { status: 409 }
      );
    }

    // Check roll conflict in target class + section
    const { data: conflict } = await db
      .from("students")
      .select("id, name")
      .eq("class_id", input.class_id)
      .eq("section_id", input.section_id)
      .eq("roll", input.roll)
      .maybeSingle();

    if (conflict) {
      return NextResponse.json(
        {
          success: false,
          error: `Roll ${input.roll} is already assigned to ${conflict.name} in this section.`,
        },
        { status: 409 }
      );
    }

    const academicYear =
      input.academic_year || app.academic_year || getTodayDhakaIso().slice(0, 4);
    const groupName =
      app.academic_group && app.academic_group !== "General"
        ? app.academic_group
        : "None";

    const studentPayload: Record<string, unknown> = {
      class_id: input.class_id,
      section_id: input.section_id,
      roll: input.roll,
      name: app.student_name,
      student_name_bangla: app.student_name_bangla || null,
      gender: app.gender || "Male",
      date_of_birth: app.date_of_birth || "2015-01-01",
      birth_certificate_no: app.birth_certificate_no || null,
      religion: app.religion || "Islam",
      blood_group: app.blood_group || "Unknown",
      nationality: app.nationality || "Bangladeshi",
      father_name: app.father_name || app.guardian_name || "",
      father_nid: app.father_nid || null,
      mother_name: app.mother_name || "",
      mother_nid: app.mother_nid || null,
      phone: app.guardian_phone || "",
      guardian_email: app.guardian_email || null,
      address: app.present_address || app.address || "",
      permanent_address: app.permanent_address || app.present_address || app.address || null,
      group_name: groupName,
      academic_year: academicYear,
      programme: app.programme || null,
      shift: app.shift || null,
      admission_date: getTodayDhakaIso(),
      previous_institution: app.previous_institution || null,
      secondary_guardian_name: app.secondary_guardian_name || null,
      secondary_guardian_relation: app.secondary_guardian_relation || null,
      secondary_guardian_phone: app.secondary_guardian_phone || null,
      quotas: Array.isArray(app.quotas) ? app.quotas : [],
      other_quota_name: app.other_quota_name || null,
      birth_certificate_path: app.birth_certificate_path || null,
      other_document_path: app.other_document_path || null,
      residence_type: input.residence_type,
      uses_transport: input.uses_transport,
      status: "active",
      notes: [app.message, input.notes, `Enrolled from application ${app.reference}`]
        .filter(Boolean)
        .join(" | "),
    };

    // Atomically claim the application for admission before creating the student
    // so concurrent clicks cannot create duplicate student records.
    const { data: claimed, error: claimErr } = await db
      .from("admission_applications")
      .update({
        status: "admitted",
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.application_id)
      .neq("status", "admitted")
      .select("id")
      .maybeSingle();

    if (claimErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(claimErr, "Failed to lock application for enrollment") },
        { status: 500 }
      );
    }
    if (!claimed) {
      return NextResponse.json(
        { success: false, error: "This applicant has already been enrolled as a student" },
        { status: 409 }
      );
    }

    const { data: createdStudent, error: insertErr } = await db
      .from("students")
      .insert(studentPayload)
      .select("id, student_id, name, roll, class_id, section_id")
      .single();

    if (insertErr || !createdStudent) {
      // Roll back application status if student creation failed
      await db
        .from("admission_applications")
        .update({ status: app.status, updated_at: new Date().toISOString() })
        .eq("id", input.application_id);
      return NextResponse.json(
        {
          success: false,
          error: sanitizeApiError(insertErr, "Failed to create student record from application"),
        },
        { status: 500 }
      );
    }

    const updatedNotes = [
      app.notes,
      input.notes,
      `Enrolled as Student (${createdStudent.student_id || createdStudent.roll}) on ${getTodayDhakaIso()}.`,
    ]
      .filter(Boolean)
      .join("\n");

    await db
      .from("admission_applications")
      .update({
        notes: updatedNotes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.application_id);

    try {
      await auth.supabase.rpc(
        "write_activity_log" as never,
        {
          p_action: "CREATE",
          p_module: "admissions",
          p_target_table: "students",
          p_target_id: createdStudent.id,
          p_summary: `Enrolled applicant ${app.student_name} (${app.reference}) as student roll ${input.roll}.`,
          p_metadata: {
            application_id: app.id,
            reference: app.reference,
            student_id: createdStudent.id,
            class_id: input.class_id,
            section_id: input.section_id,
            roll: input.roll,
          },
        } as never
      );
    } catch {
      // Best-effort audit logging
    }

    return NextResponse.json(
      {
        success: true,
        student: createdStudent,
        message: `${app.student_name} has been enrolled successfully.`,
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to enroll applicant") },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { formatZodError } from "@/lib/schemas/api";
import { checkDistributedRateLimit } from "@/lib/rate-limit";

import { generateDocumentCode, isNonSequentialRandomCode } from "@/lib/document-codes";
import { loadAdmitEligibilityBatch, type AdmitStudentRow } from "@/lib/exams/admit-card-server";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const CERTIFICATE_PREFIX_MAP = {
  TC: "TC",
  TESTIMONIAL: "TEST",
  MERIT: "MERIT",
  CHARACTER: "CHAR",
  ADMIT: "ADM",
  MARKSHEET: "MR",
} as const;

const issueCertificateSchema = z.object({
  certificate_type: z.enum(["TC", "TESTIMONIAL", "MERIT", "CHARACTER", "ADMIT", "MARKSHEET"]),
  student_id: z.uuid("Invalid student_id").optional().nullable(),
  student_name: z.string().trim().min(1, "student_name is required").max(200),
  student_roll: z.string().trim().max(40).optional().nullable(),
  class_name: z.string().trim().max(80).optional().nullable(),
  academic_year: z.string().trim().max(20).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

interface StudentLookupRow {
  id: string;
  name: string;
  roll: string;
  class_id: string;
  section_id: string;
  classes: { name?: string | null } | { name?: string | null }[] | null;
}

export async function POST(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;

    const rateLimit = await checkDistributedRateLimit({
      key: `cert_issue:user:${auth.user.id}`,
      maxAttempts: 30,
      windowSeconds: 60,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many certificate requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter || 60) } }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON request body" },
        { status: 400 }
      );
    }

    if (
      auth.role === "class_teacher" &&
      rawBody &&
      typeof rawBody === "object" &&
      "certificate_type" in rawBody &&
      (rawBody as { certificate_type?: unknown }).certificate_type !== "ADMIT"
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Forbidden: class teachers can only issue Examination Admit Cards for their assigned students",
        },
        { status: 403 }
      );
    }

    const parsed = issueCertificateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const {
      certificate_type,
      student_id,
      student_name,
      student_roll,
      class_name,
      academic_year,
      metadata,
    } = parsed.data;

    if (auth.role === "class_teacher" && certificate_type !== "ADMIT") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Forbidden: class teachers can only issue Examination Admit Cards for their assigned students",
        },
        { status: 403 }
      );
    }

    const restrictedCertificateTypes = new Set(["TC", "CHARACTER", "TESTIMONIAL"]);
    if (
      restrictedCertificateTypes.has(certificate_type) &&
      auth.role !== "super_admin" &&
      auth.role !== "admin"
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "Forbidden: only administrators can issue official Transfer, Character, or Testimonial certificates",
        },
        { status: 403 }
      );
    }

    if ((auth.role === "class_teacher" || auth.role === "exam_controller") && !student_id) {
      return NextResponse.json(
        { success: false, error: "Forbidden: student_id is required to issue a certificate" },
        { status: 403 }
      );
    }

    if (
      Object.keys(metadata).length > 50 ||
      JSON.stringify(metadata).length > 16_384
    ) {
      return NextResponse.json(
        { success: false, error: "Certificate metadata exceeds allowed size limit" },
        { status: 400 }
      );
    }

    const db = auth.supabase;

    let resolvedStudentName = student_name;
    let resolvedStudentRoll = student_roll ?? null;
    let resolvedClassName = class_name ?? null;

    if (student_id) {
      let assignedSet: Set<string> | null = null;
      if (auth.role === "class_teacher") {
        const { data: assigned, error: assignErr } = await getAssignedClasses(db, auth.user.id);
        if (assignErr) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
            { status: 500 }
          );
        }
        if (assigned.length === 0) {
          return NextResponse.json(
            { success: false, error: "Forbidden: You can only issue certificates for your assigned students" },
            { status: 403 }
          );
        }
        assignedSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      }

      const { data: studentRow, error: studentErr } = await db
        .from("students")
        .select("id, name, roll, class_id, section_id, classes(name)")
        .eq("id", student_id)
        .maybeSingle();

      if (studentErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(studentErr, "Failed to verify student record") },
          { status: 500 }
        );
      }

      if (!studentRow) {
        if (auth.role === "class_teacher") {
          return NextResponse.json(
            { success: false, error: "Forbidden: You can only issue certificates for your assigned students" },
            { status: 403 }
          );
        }
        return NextResponse.json(
          { success: false, error: "Student not found" },
          { status: 404 }
        );
      }

      const stu = studentRow as unknown as StudentLookupRow;

      if (auth.role === "class_teacher") {
        if (!assignedSet || !assignedSet.has(`${stu.class_id}:${stu.section_id}`)) {
          return NextResponse.json(
            { success: false, error: "Forbidden: You can only issue certificates for your assigned students" },
            { status: 403 }
          );
        }
      }

      resolvedStudentName = stu.name;
      resolvedStudentRoll = stu.roll ?? resolvedStudentRoll;
      const clsRel = Array.isArray(stu.classes) ? stu.classes[0] : stu.classes;
      resolvedClassName = clsRel?.name ?? resolvedClassName;

      // Enforce exam fee payment / Super Admin override gate on ADMIT issuance
      if (certificate_type === "ADMIT") {
        const metaExamId =
          typeof metadata.exam_id === "string" ? metadata.exam_id.trim() : "";
        if (!metaExamId || !isUuid(metaExamId)) {
          return NextResponse.json(
            {
              success: false,
              code: "EXAM_FEE_UNPAID",
              error:
                "Exam selection (metadata.exam_id) is required to issue an Examination Admit Card.",
            },
            { status: 400 }
          );
        }
        const admitStudentRow: AdmitStudentRow = {
          id: stu.id,
          student_id: null,
          name: stu.name,
          roll: stu.roll,
          class_id: stu.class_id,
          section_id: stu.section_id,
          father_name: null,
          mother_name: null,
          date_of_birth: null,
          group_name: null,
          photo_url: null,
          classes: stu.classes,
          sections: null,
        };
        const { exam, eligibilityByStudentId } = await loadAdmitEligibilityBatch({
          supabase: db,
          examId: metaExamId,
          students: [admitStudentRow],
          academicYearOverride: academic_year ?? null,
        });
        const elig = eligibilityByStudentId.get(stu.id);
        if (!exam || !elig || !elig.eligible) {
          return NextResponse.json(
            {
              success: false,
              code: "EXAM_FEE_UNPAID",
              error: `Admit card blocked: fee for ${exam?.name || "this examination"} is unpaid and no Super Admin override has been approved.`,
            },
            { status: 403 }
          );
        }
      }
    } else if (certificate_type === "ADMIT") {
      return NextResponse.json(
        {
          success: false,
          code: "EXAM_FEE_UNPAID",
          error: "student_id and metadata.exam_id are required to issue an Examination Admit Card.",
        },
        { status: 400 }
      );
    }

    const prefix = CERTIFICATE_PREFIX_MAP[certificate_type];
    const parsedYear = academic_year ? Number.parseInt(academic_year.slice(0, 4), 10) : NaN;
    const sequenceYear =
      Number.isFinite(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
        ? parsedYear
        : new Date().getFullYear();

    let serialNumber = "";
    try {
      const { data: seqData, error: seqError } = await db.rpc("next_document_number", {
        p_prefix: prefix,
        p_year: sequenceYear,
        p_pad: 8,
      });
      if (
        !seqError &&
        typeof seqData === "string" &&
        isNonSequentialRandomCode(seqData.trim())
      ) {
        serialNumber = seqData.trim();
      }
    } catch {
      // Fall back to CSPRNG mixed-alphanumeric serial below if RPC is unavailable
    }

    if (!serialNumber) {
      serialNumber = generateDocumentCode(prefix, { year: sequenceYear, length: 8 });
    }

    let inserted: { id: string; serial_number: string } | null = null;
    let insertErr: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      const attemptSerial =
        attempt === 0
          ? serialNumber
          : generateDocumentCode(prefix, { year: sequenceYear, length: 8 });

      const result = await db
        .from("issued_certificates")
        .insert({
          serial_number: attemptSerial,
          certificate_type,
          student_id: student_id ?? null,
          student_name: resolvedStudentName,
          student_roll: resolvedStudentRoll,
          class_name: resolvedClassName,
          academic_year: academic_year ?? String(sequenceYear),
          metadata,
          issued_by: auth.synthetic ? null : auth.user.id,
        })
        .select("id, serial_number")
        .single();

      if (!result.error && result.data) {
        inserted = result.data;
        serialNumber = attemptSerial;
        insertErr = null;
        break;
      }

      insertErr = result.error;
      if (result.error?.code !== "23505") {
        break;
      }
    }

    if (insertErr || !inserted) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(insertErr, "Failed to issue certificate") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: inserted.id,
        serial_number: serialNumber,
        verify_url: `/verify/${encodeURIComponent(serialNumber)}`,
        persisted: true,
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to issue certificate serial") },
      { status: 500 }
    );
  }
}

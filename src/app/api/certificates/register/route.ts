import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { generateDocumentCode } from "@/lib/document-codes";
import { fetchAllPages } from "@/lib/supabase/fetch-all";

export const dynamic = "force-dynamic";

const REGISTER_CERT_TYPES = [
  "MERIT",
  "TESTIMONIAL",
  "CHARACTER",
  "MIGRATION",
  "TC",
  "CLEARANCE",
] as const;

type RegisterCertType = (typeof REGISTER_CERT_TYPES)[number];

const SERIAL_PREFIX_MAP: Record<RegisterCertType, string> = {
  MERIT: "MERIT",
  TESTIMONIAL: "TEST",
  CHARACTER: "CHAR",
  MIGRATION: "MIG",
  TC: "TC",
  CLEARANCE: "CLR",
};

const checklistItemSchema = z.object({
  department: z.string().trim().min(1).max(120),
  status: z.enum(["cleared", "pending", "not_applicable"]),
  note: z.string().trim().max(200).optional(),
});

const certificateDetailsSchema = z
  .object({
    category_title: z.string().trim().max(200).optional(),
    confirmation_line: z.string().trim().max(240).optional(),
    highlight_title: z.string().trim().max(240).optional(),
    body_text: z.string().trim().max(1500).optional(),
    badge_line_1: z.string().trim().max(40).optional(),
    badge_line_2: z.string().trim().max(40).optional(),
    exam_id: z.string().trim().max(64).optional().nullable(),
    exam_name: z.string().trim().max(160).optional(),
    merit_position: z.number().int().min(1).max(9999).optional().nullable(),
    gpa: z.number().min(0).max(5).optional().nullable(),
    grade: z.string().trim().max(20).optional(),
    total_marks: z.number().min(0).optional().nullable(),
    total_full_marks: z.number().min(0).optional().nullable(),
    conduct: z.string().trim().max(120).optional(),
    reason_for_leaving: z.string().trim().max(240).optional(),
    dues_cleared: z.boolean().optional(),
    left_signatory_name: z.string().trim().max(120).optional(),
    left_signatory_title: z.string().trim().max(120).optional(),
    right_signatory_name: z.string().trim().max(120).optional(),
    right_signatory_title: z.string().trim().max(120).optional(),
  })
  .optional();

const singleIssueSchema = z.object({
  certificate_type: z.enum(REGISTER_CERT_TYPES),
  student_id: z.string().uuid(),
  academic_year: z.string().trim().min(4).max(16).optional(),
  remarks: z.string().trim().max(1200).optional(),
  clearance_checklist: z.array(checklistItemSchema).max(50).optional(),
  details: certificateDetailsSchema,
});

const batchIssueSchema = z.object({
  items: z.array(singleIssueSchema).min(1).max(50),
});

interface CertificateDbRow {
  id: string;
  serial_number: string;
  certificate_type: RegisterCertType;
  student_id: string | null;
  student_name: string;
  student_roll: string | null;
  class_name: string | null;
  academic_year: string | null;
  issued_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  snapshot?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

interface StudentJoinRow {
  id: string;
  student_id: string | null;
  name: string;
  gender: string | null;
  father_name: string | null;
  mother_name: string | null;
  date_of_birth: string | null;
  address: string | null;
  roll: string | null;
  academic_year: string | null;
  photo_url: string | null;
  classes: { name?: string | null } | { name?: string | null }[] | null;
  sections: { name?: string | null } | { name?: string | null }[] | null;
}

interface SchoolInfoRow {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  eiin?: string | null;
  school_code?: string | null;
  principal_name?: string | null;
  established_year?: string | number | null;
  logo_url?: string | null;
  website?: string | null;
  current_academic_year?: string | null;
}

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const certType = (url.searchParams.get("type") || "ALL").toUpperCase();
  const statusFilter = (url.searchParams.get("status") || "all").toLowerCase();
  const classFilter = (url.searchParams.get("class_name") || "").trim();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  const { data, error } = await fetchAllPages<CertificateDbRow>(
    (from, to) =>
      db
        .from("issued_certificates")
        .select("*")
        .in("certificate_type", [...REGISTER_CERT_TYPES])
        .order("issued_at", { ascending: false })
        .range(from, to) as PromiseLike<{
        data: CertificateDbRow[] | null;
        error: PostgrestError | null;
      }>
  );

  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to load certificates") },
      { status: 500 }
    );
  }

  const allRows = (data ?? []) as CertificateDbRow[];

  const counts: Record<string, number> = {
    ALL: allRows.length,
    MERIT: 0,
    TESTIMONIAL: 0,
    CHARACTER: 0,
    MIGRATION: 0,
    TC: 0,
    CLEARANCE: 0,
    active: 0,
    cancelled: 0,
  };

  for (const row of allRows) {
    if (row.certificate_type in counts) {
      counts[row.certificate_type] += 1;
    }
    if (row.revoked_at) {
      counts.cancelled += 1;
    } else {
      counts.active += 1;
    }
  }

  let filtered = allRows;
  if (certType && certType !== "ALL") {
    filtered = filtered.filter((r) => r.certificate_type === certType);
  }
  if (statusFilter === "active") {
    filtered = filtered.filter((r) => !r.revoked_at);
  } else if (statusFilter === "cancelled") {
    filtered = filtered.filter((r) => Boolean(r.revoked_at));
  }
  if (classFilter && classFilter !== "ALL") {
    const normalizedClass = classFilter.toLowerCase();
    filtered = filtered.filter(
      (r) => (r.class_name || "").trim().toLowerCase() === normalizedClass
    );
  }
  if (q) {
    filtered = filtered.filter((r) => {
      const snapStudent = (r.snapshot as { student?: { student_id?: string; father_name?: string } } | undefined)
        ?.student;
      const haystack = [
        r.serial_number,
        r.student_name,
        r.student_roll,
        r.class_name,
        r.certificate_type,
        r.academic_year,
        snapStudent?.student_id,
        snapStudent?.father_name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }

  return NextResponse.json({
    success: true,
    certificates: filtered,
    counts,
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `cert_register:user:${auth.user.id}`,
    maxAttempts: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many certificate issuance requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object") {
    return NextResponse.json({ error: "Invalid certificate request body" }, { status: 400 });
  }

  const isBatch = "items" in raw && Array.isArray((raw as { items?: unknown }).items);
  let itemsToIssue: Array<z.infer<typeof singleIssueSchema>> = [];

  if (isBatch) {
    const parsedBatch = batchIssueSchema.safeParse(raw);
    if (!parsedBatch.success) {
      return NextResponse.json({ error: "Invalid batch certificate request" }, { status: 400 });
    }
    itemsToIssue = parsedBatch.data.items;
  } else {
    const parsedSingle = singleIssueSchema.safeParse(raw);
    if (!parsedSingle.success) {
      return NextResponse.json({ error: "Invalid certificate request" }, { status: 400 });
    }
    itemsToIssue = [parsedSingle.data];
  }

  // Only super_admin / admin may issue non-MERIT official certificates
  if (auth.role === "exam_controller") {
    const hasRestricted = itemsToIssue.some((item) => item.certificate_type !== "MERIT");
    if (hasRestricted) {
      return NextResponse.json(
        {
          error:
            "Only administrators can issue Testimonial, Character, Transfer, Migration, or Clearance certificates.",
        },
        { status: 403 }
      );
    }
  }

  // Validate Clearance hard rule before any DB writes
  for (const item of itemsToIssue) {
    if (item.certificate_type === "CLEARANCE") {
      const checklist = item.clearance_checklist ?? [];
      if (checklist.length === 0) {
        return NextResponse.json(
          { error: "Department clearance checklist is required." },
          { status: 400 }
        );
      }
      const pendingDept = checklist.find((c) => c.status === "pending");
      if (pendingDept) {
        return NextResponse.json(
          {
            error: `Cannot issue Clearance Certificate: ${pendingDept.department} clearance is still Pending.`,
          },
          { status: 409 }
        );
      }
    }
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const uniqueStudentIds = Array.from(new Set(itemsToIssue.map((i) => i.student_id)));

  const [stuRes, schoolRes] = await Promise.all([
    db
      .from("students")
      .select(
        "id, student_id, name, gender, father_name, mother_name, date_of_birth, address, roll, academic_year, photo_url, classes(name), sections(name)"
      )
      .in("id", uniqueStudentIds),
    db
      .from("school_info")
      .select(
        "name, address, phone, email, eiin, school_code, principal_name, established_year, logo_url, website, current_academic_year"
      )
      .limit(1)
      .maybeSingle(),
  ]);

  if (stuRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(stuRes.error, "Failed to fetch student records") },
      { status: 500 }
    );
  }

  const studentMap = new Map<string, StudentJoinRow>();
  for (const s of (stuRes.data ?? []) as StudentJoinRow[]) {
    studentMap.set(s.id, s);
  }

  for (const item of itemsToIssue) {
    if (!studentMap.has(item.student_id)) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }
  }

  const school = (schoolRes.data ?? {}) as SchoolInfoRow;
  const nowIso = new Date().toISOString();

  const rowsToInsert = itemsToIssue.map((item) => {
    const stu = studentMap.get(item.student_id)!;
    const classRel = Array.isArray(stu.classes) ? stu.classes[0] : stu.classes;
    const sectionRel = Array.isArray(stu.sections) ? stu.sections[0] : stu.sections;
    const className = classRel?.name || "";
    const sectionName = sectionRel?.name || "";
    const year =
      item.academic_year ||
      stu.academic_year ||
      school.current_academic_year ||
      String(new Date().getFullYear());
    const prefix = SERIAL_PREFIX_MAP[item.certificate_type];
    const serial = generateDocumentCode(prefix, {
      year: Number.parseInt(year.slice(0, 4), 10) || new Date().getFullYear(),
      length: 8,
    });

    const details = item.details ?? {};
    const snapshot = {
      issued_at: nowIso,
      student: {
        id: stu.id,
        student_id: stu.student_id,
        name: stu.name,
        gender: stu.gender,
        father_name: stu.father_name,
        mother_name: stu.mother_name,
        date_of_birth: stu.date_of_birth,
        address: stu.address,
        roll: stu.roll,
        class_name: className,
        section_name: sectionName,
        academic_year: year,
        photo_url: stu.photo_url,
      },
      institution: {
        name: school.name || "Basurhat Model Madrasah",
        address: school.address || "",
        phone: school.phone || "",
        email: school.email || "",
        eiin: school.eiin || "",
        school_code: school.school_code || "",
        principal_name: school.principal_name || "",
        established_year: school.established_year ? String(school.established_year) : "",
        logo_url: school.logo_url || "",
        website: school.website || "",
      },
      details: {
        category_title: details.category_title || "",
        confirmation_line: details.confirmation_line || "",
        highlight_title: details.highlight_title || "",
        body_text: details.body_text || "",
        badge_line_1: details.badge_line_1 || "",
        badge_line_2: details.badge_line_2 || "",
        exam_id: details.exam_id || null,
        exam_name: details.exam_name || "",
        merit_position: details.merit_position ?? null,
        gpa: details.gpa ?? null,
        grade: details.grade || "",
        total_marks: details.total_marks ?? null,
        total_full_marks: details.total_full_marks ?? null,
        conduct: details.conduct || "",
        reason_for_leaving: details.reason_for_leaving || "",
        dues_cleared: details.dues_cleared ?? true,
        left_signatory_name: details.left_signatory_name || "",
        left_signatory_title: details.left_signatory_title || "",
        right_signatory_name: details.right_signatory_name || school.principal_name || "",
        right_signatory_title: details.right_signatory_title || "Principal",
      },
      remarks: item.remarks || details.body_text || "",
      clearance_checklist:
        item.certificate_type === "CLEARANCE" ? item.clearance_checklist ?? null : null,
    };

    return {
      serial_number: serial,
      certificate_type: item.certificate_type,
      student_id: stu.id,
      student_name: stu.name,
      student_roll: stu.roll,
      class_name: className,
      academic_year: year,
      metadata: {
        remarks: item.remarks || details.body_text || "",
        exam_id: details.exam_id || null,
        exam_name: details.exam_name || null,
        merit_position: details.merit_position ?? null,
        gpa: details.gpa ?? null,
      },
      snapshot,
      clearance_checklist:
        item.certificate_type === "CLEARANCE" ? item.clearance_checklist ?? null : null,
      language: "en",
      issued_by: auth.synthetic ? null : auth.user.id,
    };
  });

  const { data: insertedRows, error } = await db
    .from("issued_certificates")
    .insert(rowsToInsert)
    .select("*");

  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to issue certificate") },
      { status: 400 }
    );
  }

  const created = (insertedRows ?? []) as CertificateDbRow[];

  if (isBatch) {
    return NextResponse.json(
      { success: true, certificates: created, count: created.length },
      { status: 201 }
    );
  }

  return NextResponse.json(
    { success: true, certificate: created[0] },
    { status: 201 }
  );
}

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { formatZodError } from "@/lib/schemas/api";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  admissionSchema,
  collectCrossFieldErrors,
  getTodayDhakaIso,
  inspectAdmissionFileMagicBytes,
  isGroupSelectable,
  validateAdmissionFile,
} from "@/lib/admission";

export const dynamic = "force-dynamic";

const ALLOWED_FILTER_STATUSES = new Set([
  "new",
  "contacted",
  "admitted",
  "declined",
  "pending",
  "reviewed",
  "approved",
  "rejected",
]);

const admissionPatchSchema = z.object({
  id: z.uuid("Valid application id is required"),
  status: z.enum(["pending", "reviewed", "approved", "rejected"]),
  notes: z.string().trim().max(2000).optional().nullable(),
});

interface AdmissionDbClient {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/**
 * Admin review endpoint: list online admission applications.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.trim().toLowerCase() ?? "";
    if (statusParam && statusParam !== "all" && !ALLOWED_FILTER_STATUSES.has(statusParam)) {
      return NextResponse.json(
        { success: false, error: "Invalid admission status filter" },
        { status: 400 }
      );
    }

    let db: AdmissionDbClient;
    try {
      db = createAdminClient() as unknown as AdmissionDbClient;
    } catch {
      db = auth.supabase as unknown as AdmissionDbClient;
    }

    let query = db
      .from("admission_applications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);

    if (statusParam && statusParam !== "all") {
      query = query.eq("status", statusParam);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to load admission applications") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      data: data ?? [],
      applications: data ?? [],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load admission applications") },
      { status: 500 }
    );
  }
}

/**
 * Admin review endpoint: update online admission application status & review notes.
 */
export async function PATCH(request: NextRequest) {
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

    const parsed = admissionPatchSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { id, status, notes } = parsed.data;

    let db: AdmissionDbClient;
    try {
      db = createAdminClient() as unknown as AdmissionDbClient;
    } catch {
      db = auth.supabase as unknown as AdmissionDbClient;
    }

    const updatePayload: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (notes !== undefined) {
      updatePayload.notes = notes || null;
    }

    let { data: updated, error } = await db
      .from("admission_applications")
      .update(updatePayload)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    // Graceful fallback if notes column is not yet migrated in an older database
    if (
      error &&
      "notes" in updatePayload &&
      (error.code === "42703" || String(error.message || "").includes("notes"))
    ) {
      const { notes: _omitted, ...fallbackPayload } = updatePayload;
      void _omitted;
      const retry = await db
        .from("admission_applications")
        .update(fallbackPayload)
        .eq("id", id)
        .select("*")
        .maybeSingle();
      updated = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to update admission application") },
        { status: 500 }
      );
    }
    if (!updated) {
      return NextResponse.json(
        { success: false, error: "Admission application not found" },
        { status: 404 }
      );
    }

    try {
      await auth.supabase.rpc("write_activity_log" as never, {
        p_action: "UPDATE",
        p_module: "admissions",
        p_target_table: "admission_applications",
        p_target_id: id,
        p_summary: `Updated admission application ${updated.reference || id} status to ${status}.`,
        p_metadata: { status, notes: notes ?? null },
      } as never);
    } catch {
      // Best-effort audit logging
    }

    return NextResponse.json({
      success: true,
      data: updated,
      application: updated,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to update admission application") },
      { status: 500 }
    );
  }
}

interface InsertCapableClient {
  from: (table: string) => {
    insert: (values: Record<string, unknown>) => Promise<{
      error: { code?: string; message: string } | null;
    }>;
  };
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        body: Uint8Array,
        options?: { contentType?: string; upsert?: boolean }
      ) => Promise<{ error: { message: string } | null }>;
      remove: (paths: string[]) => Promise<{ error: { message: string } | null }>;
    };
  };
}

function makeReference(): string {
  return generateDocumentCode("ADM", {
    year: getTodayDhakaIso().slice(0, 4),
    length: 8,
  });
}

function asNonEmptyFile(entry: FormDataEntryValue | null): File | null {
  if (typeof File !== "undefined" && entry instanceof File && entry.size > 0) {
    return entry;
  }
  return null;
}

/**
 * Public online admission application.
 * Accepts multipart/form-data (with photo/document uploads) or JSON.
 * Rate limited, Turnstile protected, honeypot checked, stored with the service role.
 */
export async function POST(request: NextRequest) {
  const ip = extractClientIp(request.headers);
  const limit = await checkDistributedRateLimit({
    key: `admission_apply:ip:${ip}`,
    maxAttempts: 5,
    windowSeconds: 600,
    failClosed: true,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many applications from this connection. Please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter || 600) } }
    );
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  const isMultipart = contentType.includes("multipart/form-data");
  const maxBytes = isMultipart ? 15 * 1024 * 1024 : 256 * 1024;
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return NextResponse.json(
      { error: "Uploaded application payload is too large." },
      { status: 413 }
    );
  }

  let rawPayload: Record<string, unknown> = {};
  let studentPhoto: File | null = null;
  let birthCertFile: File | null = null;
  let otherDocFile: File | null = null;

  try {
    if (isMultipart) {
      const formData = await request.formData();
      const obj: Record<string, unknown> = {};
      for (const [key, value] of formData.entries()) {
        if (key === "quotas") continue;
        if (typeof value === "string") {
          obj[key] = value;
        }
      }
      obj.quotas = formData
        .getAll("quotas")
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0);
      rawPayload = obj;
      studentPhoto = asNonEmptyFile(formData.get("student_photo"));
      birthCertFile = asNonEmptyFile(formData.get("birth_certificate_file"));
      otherDocFile = asNonEmptyFile(formData.get("other_document_file"));
    } else {
      const jsonBody: unknown = await request.json();
      if (!jsonBody || typeof jsonBody !== "object" || Array.isArray(jsonBody)) {
        return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
      }
      rawPayload = jsonBody as Record<string, unknown>;
    }
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  if (
    typeof rawPayload.website === "string" &&
    rawPayload.website.trim().length > 0
  ) {
    return NextResponse.json({ error: "Could not process this submission." }, { status: 400 });
  }

  const parsed = admissionSchema.safeParse(rawPayload);
  const fields: Record<string, string> = {};

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      if (!fields[key]) fields[key] = issue.message;
    }
  }

  for (const [k, msg] of Object.entries(collectCrossFieldErrors(rawPayload))) {
    if (!fields[k]) fields[k] = msg;
  }

  const photoErr = validateAdmissionFile(studentPhoto, "photo", true);
  if (photoErr) fields.student_photo = photoErr;

  const birthCertErr = validateAdmissionFile(birthCertFile, "document", false);
  if (birthCertErr) fields.birth_certificate_file = birthCertErr;

  const otherDocErr = validateAdmissionFile(otherDocFile, "document", false);
  if (otherDocErr) fields.other_document_file = otherDocErr;

  if (!parsed.success || Object.keys(fields).length > 0) {
    return NextResponse.json(
      { error: "Please correct the highlighted fields.", fields },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const resolvedGroup = isGroupSelectable(data.programme, data.applying_class)
    ? data.academic_group
    : "General";

  const turnstile = await verifyTurnstileToken({
    token: data.turnstile_token,
    expectedAction: "admission_apply",
    clientIp: ip,
  });
  if (!turnstile.ok) {
    return NextResponse.json(
      { error: turnstile.error || "Security verification failed." },
      { status: 403 }
    );
  }

  let client: InsertCapableClient;
  try {
    client = createAdminClient() as unknown as InsertCapableClient;
  } catch {
    return NextResponse.json(
      { error: "Online applications are temporarily unavailable. Please contact the office." },
      { status: 503 }
    );
  }

  const reference = makeReference();
  const uploadedPaths: string[] = [];

  const uploadAttachment = async (
    file: File | null,
    key: "student_photo" | "birth_certificate" | "other_document",
    kind: "photo" | "document"
  ): Promise<string | null> => {
    if (!file) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const detected = inspectAdmissionFileMagicBytes(bytes, kind);
    if (!detected) {
      throw new Error(`INVALID_FILE_CONTENT:${key}`);
    }
    const storagePath = `admissions/${reference}/${key}.${detected.ext}`;
    const { error: uploadError } = await client.storage
      .from("attachments")
      .upload(storagePath, bytes, {
        contentType: detected.mime,
        upsert: false,
      });
    if (uploadError) {
      throw new Error(uploadError.message);
    }
    uploadedPaths.push(storagePath);
    return storagePath;
  };

  let studentPhotoPath: string | null = null;
  let birthCertPath: string | null = null;
  let otherDocPath: string | null = null;

  try {
    studentPhotoPath = await uploadAttachment(studentPhoto, "student_photo", "photo");
    birthCertPath = await uploadAttachment(birthCertFile, "birth_certificate", "document");
    otherDocPath = await uploadAttachment(otherDocFile, "other_document", "document");
  } catch (err) {
    console.error("[Admission] file upload failed:", err);
    if (uploadedPaths.length > 0) {
      await client.storage.from("attachments").remove(uploadedPaths).catch(() => undefined);
    }
    if (err instanceof Error && err.message.startsWith("INVALID_FILE_CONTENT:")) {
      const fieldKey = err.message.split(":")[1];
      const fieldName =
        fieldKey === "student_photo"
          ? "student_photo"
          : fieldKey === "birth_certificate"
            ? "birth_certificate_file"
            : "other_document_file";
      return NextResponse.json(
        {
          error: "Please upload a valid image or PDF file.",
          fields: { [fieldName]: "File content does not match an allowed format." },
        },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "We could not upload the attached files. Please try again." },
      { status: 500 }
    );
  }

  const insertPayload = {
    student_name: data.student_name,
    student_name_bangla: data.student_name_bangla ?? null,
    date_of_birth: data.date_of_birth,
    birth_certificate_no: data.birth_certificate_no ?? null,
    gender: data.gender,
    religion: data.religion,
    blood_group: data.blood_group,
    nationality: data.nationality,
    father_name: data.father_name,
    father_nid: data.father_nid,
    mother_name: data.mother_name,
    mother_nid: data.mother_nid,
    present_address: data.present_address,
    permanent_address: data.permanent_address,
    address: data.present_address,
    academic_year: data.academic_year,
    programme: data.programme,
    applying_class: data.applying_class,
    shift: data.shift,
    academic_group: resolvedGroup,
    application_date: data.application_date,
    previous_institution: data.previous_institution ?? null,
    guardian_name: data.father_name,
    guardian_relation: "Father",
    guardian_phone: data.guardian_phone,
    guardian_email: data.guardian_email ?? null,
    secondary_guardian_name: data.secondary_guardian_name ?? null,
    secondary_guardian_relation: data.secondary_guardian_relation ?? null,
    secondary_guardian_phone: data.secondary_guardian_phone ?? null,
    quotas: data.quotas,
    other_quota_name: data.quotas.includes("Other") ? (data.other_quota_name ?? null) : null,
    student_photo_path: studentPhotoPath,
    birth_certificate_path: birthCertPath,
    other_document_path: otherDocPath,
    message: data.message ?? null,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const attemptRef = attempt === 0 ? reference : makeReference();
    const { error } = await client.from("admission_applications").insert({
      reference: attemptRef,
      ...insertPayload,
    });

    if (!error) {
      return NextResponse.json({ reference: attemptRef }, { status: 201 });
    }
    if (error.code !== "23505") {
      console.error("[Admission] insert failed:", error.message);
      break;
    }
  }

  if (uploadedPaths.length > 0) {
    await client.storage.from("attachments").remove(uploadedPaths).catch(() => undefined);
  }

  return NextResponse.json(
    { error: "We could not save the application. Please try again or contact the office." },
    { status: 500 }
  );
}

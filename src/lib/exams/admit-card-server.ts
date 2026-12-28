/**
 * Server-side data loader & verification helper for Admit Card fee gating,
 * Super Admin override lookup, exam schedule resolution, and certificate serial issuance.
 */

import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { tryCreateAdminClient } from "@/lib/supabase/admin";
import { generateDocumentCode, isNonSequentialRandomCode } from "@/lib/document-codes";
import {
  evaluateAdmitCardEligibility,
  type AdmitCardEligibilityResult,
  type AdmitExamDescriptor,
  type AdmitFeeStructureRow,
  type AdmitOverrideRequestRow,
} from "./admit-card-eligibility";
import type { PaymentRecord } from "@/lib/finance/due-calculator";

const STUDENT_ID_IN_CHUNK_SIZE = 80;

export interface AdmitStudentRow {
  id: string;
  student_id: string | null;
  name: string;
  roll: string;
  class_id: string;
  section_id: string | null;
  father_name: string | null;
  mother_name: string | null;
  date_of_birth: string | null;
  group_name: string | null;
  photo_url: string | null;
  status?: string | null;
  classes: { id?: string; name?: string | null } | { id?: string; name?: string | null }[] | null;
  sections: { id?: string; name?: string | null } | { id?: string; name?: string | null }[] | null;
}

export function extractRelName(
  rel: { name?: string | null } | { name?: string | null }[] | null | undefined
): string | null {
  if (!rel) return null;
  if (Array.isArray(rel)) return rel[0]?.name ?? null;
  return rel.name ?? null;
}

export function isMissingOverrideTableError(
  err: { code?: string; message?: string } | null | undefined
): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    /admit_card_override_requests.*does not exist|schema cache/i.test(err.message || "")
  );
}

async function fetchPaymentsChunked(
  client: SupabaseClient<Database>,
  studentIds: string[]
): Promise<{
  data: (PaymentRecord & { receipt_number?: string | null })[];
  error: PostgrestError | null;
}> {
  if (studentIds.length === 0) return { data: [], error: null };

  const chunks: string[][] = [];
  for (let i = 0; i < studentIds.length; i += STUDENT_ID_IN_CHUNK_SIZE) {
    chunks.push(studentIds.slice(i, i + STUDENT_ID_IN_CHUNK_SIZE));
  }

  const results = await Promise.all(
    chunks.map((chunk) =>
      fetchAllPages<PaymentRecord & { receipt_number?: string | null }>((from, to) =>
        client
          .from("tuition_payments")
          .select(
            "id, receipt_number, student_id, year, month, fee_type, payment_date, amount_due, amount_paid, fine, discount, status, note, void_reason, fee_details"
          )
          .in("student_id", chunk)
          .order("payment_date", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: (PaymentRecord & { receipt_number?: string | null })[] | null;
            error: PostgrestError | null;
          }>
      )
    )
  );

  const combined: (PaymentRecord & { receipt_number?: string | null })[] = [];
  for (const res of results) {
    if (res.error) return { data: [], error: res.error };
    combined.push(...(res.data || []));
  }
  return { data: combined, error: null };
}

/**
 * Loads exam, school academic year, active fee structures, student payments, and
 * scoped override requests for a set of students and evaluates eligibility for each.
 *
 * Uses the server-side admin client (when configured) strictly for fee/payment lookup
 * so non-finance roles (exam_controller, class_teacher) receive accurate clearance
 * checks without loosening tuition_payments RLS for direct client queries.
 */
export async function loadAdmitEligibilityBatch(params: {
  supabase: SupabaseClient<Database>;
  examId: string;
  students: AdmitStudentRow[];
  academicYearOverride?: string | null;
}): Promise<{
  exam: AdmitExamDescriptor | null;
  academicYear: string;
  eligibilityByStudentId: Map<string, AdmitCardEligibilityResult>;
  overrideTableMissing: boolean;
}> {
  const { supabase, examId, students, academicYearOverride } = params;
  const studentIds = students.map((s) => s.id);
  const financeReadClient = tryCreateAdminClient(supabase);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const untyped = financeReadClient as unknown as { from: (t: string) => any };

  const [examRes, schoolRes, feeRes, paymentsRes, overridesRes] = await Promise.all([
    supabase
      .from("exams")
      .select("id, name, exam_type, term")
      .eq("id", examId)
      .maybeSingle(),
    supabase
      .from("school_info")
      .select("current_academic_year")
      .limit(1)
      .maybeSingle(),
    financeReadClient
      .from("fee_structure")
      .select("class_name, fee_type, amount, academic_year, is_active")
      .eq("is_active", true),
    fetchPaymentsChunked(financeReadClient, studentIds),
    studentIds.length > 0
      ? fetchAllPages<AdmitOverrideRequestRow>((from, to) =>
          untyped
            .from("admit_card_override_requests")
            .select(
              "id, student_id, exam_id, academic_year, status, reason, requested_by, requested_by_name, requested_at, reviewed_by, reviewed_by_name, reviewed_at, review_note"
            )
            .eq("exam_id", examId)
            .order("id", { ascending: true })
            .range(from, to)
        )
      : Promise.resolve({ data: [] as AdmitOverrideRequestRow[], error: null }),
  ]);

  if (examRes.error) {
    throw examRes.error;
  }
  if (feeRes.error) {
    throw feeRes.error;
  }
  if (paymentsRes.error) {
    throw paymentsRes.error;
  }

  const exam = (examRes.data as AdmitExamDescriptor | null) ?? null;
  const academicYear =
    (academicYearOverride && academicYearOverride.trim()) ||
    schoolRes.data?.current_academic_year?.trim() ||
    String(new Date().getFullYear());

  const overrideTableMissing = isMissingOverrideTableError(overridesRes.error);
  if (overridesRes.error && !overrideTableMissing) {
    throw overridesRes.error;
  }

  const feeStructures = (feeRes.data || []) as AdmitFeeStructureRow[];
  const allPayments = paymentsRes.data || [];
  const allOverrides = (
    overrideTableMissing ? [] : overridesRes.data || []
  ) as AdmitOverrideRequestRow[];

  const paymentsByStudent = new Map<
    string,
    (PaymentRecord & { receipt_number?: string | null })[]
  >();
  for (const p of allPayments) {
    if (!p.student_id) continue;
    const list = paymentsByStudent.get(p.student_id) || [];
    list.push(p);
    paymentsByStudent.set(p.student_id, list);
  }

  const overrideByStudent = new Map<string, AdmitOverrideRequestRow>();
  for (const ov of allOverrides) {
    if (ov.student_id && ov.exam_id === examId) {
      overrideByStudent.set(ov.student_id, ov);
    }
  }

  const eligibilityByStudentId = new Map<string, AdmitCardEligibilityResult>();
  if (exam) {
    for (const st of students) {
      const className = extractRelName(st.classes);
      const result = evaluateAdmitCardEligibility({
        studentId: st.id,
        className,
        exam,
        academicYear,
        feeStructures,
        payments: paymentsByStudent.get(st.id) || [],
        overrideRequest: overrideByStudent.get(st.id) || null,
      });
      eligibilityByStudentId.set(st.id, result);
    }
  }

  return {
    exam,
    academicYear,
    eligibilityByStudentId,
    overrideTableMissing,
  };
}

/**
 * Issues or reuses a persisted ADMIT certificate serial in `issued_certificates`
 * so the Admit Card QR code verifies against the live public registry for all
 * authorized callers (including accountant / cashier and student portal).
 */
export async function issueOrReuseAdmitSerial(params: {
  supabase: SupabaseClient<Database>;
  studentId: string;
  studentName: string;
  studentRoll: string | null;
  className: string | null;
  sectionName: string | null;
  studentCode: string | null;
  examId: string;
  examName: string;
  academicYear: string;
  eligibilityReason: "fee_paid" | "super_admin_override";
  overrideRequestId?: string | null;
  issuedByUserId?: string | null;
}): Promise<string> {
  const certDb = tryCreateAdminClient(params.supabase);
  const parsedYear = Number.parseInt(params.academicYear.slice(0, 4), 10);
  const sequenceYear =
    Number.isFinite(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100
      ? parsedYear
      : new Date().getFullYear();

  // Reuse an active (non-revoked) ADMIT serial already issued for this exact student + exam + academic year
  try {
    const { data: existing } = await certDb
      .from("issued_certificates")
      .select("serial_number, metadata, academic_year, revoked_at")
      .eq("certificate_type", "ADMIT")
      .eq("student_id", params.studentId)
      .eq("academic_year", params.academicYear)
      .is("revoked_at", null)
      .order("issued_at", { ascending: false })
      .limit(20);

    const matched = (existing || []).find((row) => {
      const meta = row.metadata as Record<string, unknown> | null;
      return meta && meta.exam_id === params.examId;
    });
    if (matched?.serial_number) {
      return matched.serial_number;
    }
  } catch {
    // Proceed to issue a fresh serial
  }

  let serialNumber = "";
  try {
    const { data: seqData, error: seqError } = await certDb.rpc(
      "next_document_number",
      {
        p_prefix: "ADM",
        p_year: sequenceYear,
        p_pad: 8,
      }
    );
    if (
      !seqError &&
      typeof seqData === "string" &&
      isNonSequentialRandomCode(seqData.trim())
    ) {
      serialNumber = seqData.trim();
    }
  } catch {
    // Fallback below
  }

  if (!serialNumber) {
    serialNumber = generateDocumentCode("ADM", { year: sequenceYear, length: 8 });
  }

  const metadata: Record<string, unknown> = {
    exam_id: params.examId,
    exam_name: params.examName,
    roll: params.studentRoll,
    section_name: params.sectionName,
    student_code: params.studentCode,
    eligibility: params.eligibilityReason,
    ...(params.overrideRequestId
      ? { override_request_id: params.overrideRequestId }
      : {}),
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const attemptSerial =
      attempt === 0
        ? serialNumber
        : generateDocumentCode("ADM", { year: sequenceYear, length: 8 });

    const { data, error } = await certDb
      .from("issued_certificates")
      .insert({
        serial_number: attemptSerial,
        certificate_type: "ADMIT",
        student_id: params.studentId,
        student_name: params.studentName,
        student_roll: params.studentRoll,
        class_name: params.className,
        academic_year: params.academicYear,
        metadata: metadata as unknown as Database["public"]["Tables"]["issued_certificates"]["Insert"]["metadata"],
        issued_by: params.issuedByUserId || null,
      })
      .select("serial_number")
      .single();

    if (!error && data?.serial_number) {
      return data.serial_number;
    }
    if (error?.code !== "23505") {
      break;
    }
  }

  return serialNumber;
}

/**
 * Resolves a human-readable actor name from profiles (falling back to email/role).
 */
export async function resolveActorDisplayName(
  supabase: SupabaseClient<Database>,
  userId: string,
  fallbackEmail?: string
): Promise<string> {
  try {
    const { data } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();
    const name = data?.full_name?.trim();
    if (name) return name;
  } catch {
    // Fallback below
  }
  return fallbackEmail || "Staff";
}

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import type { Database } from "@/lib/database.types";
import type { StudentStatus } from "@/lib/students/status";
import type {
  SaveStudentInput,
  QuickAddStudentInput,
  TransferStudentInput,
  ImportedRow,
} from "./schema";

type StudentRow = Database["public"]["Tables"]["students"]["Row"];
type StudentInsert = Database["public"]["Tables"]["students"]["Insert"];
type StudentUpdate = Database["public"]["Tables"]["students"]["Update"];

/** Generates a unique student ID using crypto-safe randomness. */
function generateStudentId(): string {
  const uuid = globalThis.crypto
    .randomUUID()
    .replace(/-/g, "")
    .slice(0, 8)
    .toUpperCase();
  return `STU-${uuid}`;
}

function isMissingColumnError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const msg =
    "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /column .* does not exist/i.test(msg) ||
    /could not find the .* column/i.test(msg) ||
    /schema cache/i.test(msg)
  );
}

function isDuplicateRollError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String((err as { code?: unknown }).code ?? "") : "";
  const msg =
    "message" in err ? String((err as { message?: unknown }).message ?? "") : "";
  return code === "23505" && /roll|students_class_id_section_id_roll/i.test(msg);
}

function inferGenderFromSectionName(sectionName?: string | null): string {
  if (!sectionName) return "";
  if (/\b(girls?|female)\b/i.test(sectionName)) return "Female";
  if (/\b(boys?|male)\b/i.test(sectionName)) return "Male";
  return "";
}

function toCoreInsertPayload(input: SaveStudentInput): StudentInsert {
  const isResidential = input.residence_type === "residential";
  return {
    class_id: input.class_id,
    section_id: input.section_id,
    roll: input.roll,
    name: input.name,
    student_id: input.student_id || generateStudentId(),
    gender: input.gender || "",
    father_name: input.father_name || "",
    mother_name: input.mother_name || "",
    date_of_birth: input.date_of_birth || "",
    phone: input.phone?.trim() || "",
    guardian_email: input.guardian_email?.trim().toLowerCase() || null,
    address: input.address || "",
    blood_group: input.blood_group || "",
    group_name: input.group_name ?? null,
    ...(input.photo_url !== undefined ? { photo_url: input.photo_url || null } : {}),
    residence_type: input.residence_type || "non_residential",
    uses_transport: isResidential ? false : (input.uses_transport ?? false),
    transport_route: isResidential ? "" : (input.transport_route || ""),
    pickup_point: isResidential ? "" : (input.pickup_point || ""),
    vehicle_no: isResidential ? "" : (input.vehicle_no || ""),
    dormitory_info: isResidential ? (input.dormitory_info || "") : "",
  };
}

function toExtendedInsertFields(input: SaveStudentInput): Partial<StudentInsert> {
  return {
    status: input.status || "active",
    ...(input.fees_start_month !== undefined
      ? { fees_start_month: input.fees_start_month }
      : {}),
    student_name_bangla: input.student_name_bangla || null,
    birth_certificate_no: input.birth_certificate_no || null,
    religion: input.religion || null,
    nationality: input.nationality || "Bangladeshi",
    father_nid: input.father_nid || null,
    mother_nid: input.mother_nid || null,
    permanent_address: input.permanent_address || null,
    academic_year: input.academic_year || null,
    programme: input.programme || null,
    shift: input.shift || null,
    admission_date: input.admission_date || null,
    previous_institution: input.previous_institution || null,
    secondary_guardian_name: input.secondary_guardian_name || null,
    secondary_guardian_relation: input.secondary_guardian_relation || null,
    secondary_guardian_phone: input.secondary_guardian_phone || null,
    quotas: input.quotas ?? [],
    other_quota_name: input.quotas?.includes("Other")
      ? input.other_quota_name || null
      : null,
    birth_certificate_path: input.birth_certificate_path || null,
    other_document_path: input.other_document_path || null,
    notes: input.notes || null,
  };
}

export function toCoreUpdatePayload(input: Partial<SaveStudentInput>): StudentUpdate {
  const dbPayload: StudentUpdate = {};
  if (input.class_id !== undefined) dbPayload.class_id = input.class_id;
  if (input.section_id !== undefined) dbPayload.section_id = input.section_id;
  if (input.roll !== undefined) dbPayload.roll = input.roll;
  if (input.name !== undefined) dbPayload.name = input.name;
  if (input.student_id !== undefined) dbPayload.student_id = input.student_id || null;
  if (input.gender !== undefined) dbPayload.gender = input.gender || "";
  if (input.father_name !== undefined) dbPayload.father_name = input.father_name || "";
  if (input.mother_name !== undefined) dbPayload.mother_name = input.mother_name || "";
  if (input.date_of_birth !== undefined) dbPayload.date_of_birth = input.date_of_birth || "";
  if (input.phone !== undefined) dbPayload.phone = input.phone?.trim() || "";
  if (input.guardian_email !== undefined) {
    dbPayload.guardian_email = input.guardian_email?.trim().toLowerCase() || null;
  }
  if (input.address !== undefined) dbPayload.address = input.address || "";
  if (input.blood_group !== undefined) dbPayload.blood_group = input.blood_group || "";
  if (input.group_name !== undefined) dbPayload.group_name = input.group_name;
  if (input.photo_url !== undefined) dbPayload.photo_url = input.photo_url || null;
  if (input.residence_type !== undefined) {
    dbPayload.residence_type = input.residence_type || "non_residential";
  }
  const isResidential = input.residence_type === "residential";
  if (isResidential) {
    dbPayload.uses_transport = false;
    dbPayload.transport_route = "";
    dbPayload.pickup_point = "";
    dbPayload.vehicle_no = "";
    if (input.dormitory_info !== undefined) {
      dbPayload.dormitory_info = input.dormitory_info || "";
    }
  } else {
    if (input.uses_transport !== undefined) dbPayload.uses_transport = input.uses_transport;
    if (input.uses_transport === false) {
      dbPayload.transport_route = "";
      dbPayload.pickup_point = "";
      dbPayload.vehicle_no = "";
    } else {
      if (input.transport_route !== undefined) dbPayload.transport_route = input.transport_route || "";
      if (input.pickup_point !== undefined) dbPayload.pickup_point = input.pickup_point || "";
      if (input.vehicle_no !== undefined) dbPayload.vehicle_no = input.vehicle_no || "";
    }
    if (input.residence_type !== undefined) {
      dbPayload.dormitory_info = "";
    } else if (input.dormitory_info !== undefined) {
      dbPayload.dormitory_info = input.dormitory_info || "";
    }
  }
  return dbPayload;
}

export function toExtendedUpdateFields(input: Partial<SaveStudentInput>): Partial<StudentUpdate> {
  const ext: Partial<StudentUpdate> = {};
  if (input.status !== undefined) {
    ext.status = input.status;
  }
  if (input.fees_start_month !== undefined) {
    ext.fees_start_month = input.fees_start_month;
  }
  if (input.student_name_bangla !== undefined) {
    ext.student_name_bangla = input.student_name_bangla || null;
  }
  if (input.birth_certificate_no !== undefined) {
    ext.birth_certificate_no = input.birth_certificate_no || null;
  }
  if (input.religion !== undefined) ext.religion = input.religion || null;
  if (input.nationality !== undefined) {
    ext.nationality = input.nationality || null;
  }
  if (input.father_nid !== undefined) ext.father_nid = input.father_nid || null;
  if (input.mother_nid !== undefined) ext.mother_nid = input.mother_nid || null;
  if (input.permanent_address !== undefined) {
    ext.permanent_address = input.permanent_address || null;
  }
  if (input.academic_year !== undefined) {
    ext.academic_year = input.academic_year || null;
  }
  if (input.programme !== undefined) ext.programme = input.programme || null;
  if (input.shift !== undefined) ext.shift = input.shift || null;
  if (input.admission_date !== undefined) {
    ext.admission_date = input.admission_date || null;
  }
  if (input.previous_institution !== undefined) {
    ext.previous_institution = input.previous_institution || null;
  }
  if (input.secondary_guardian_name !== undefined) {
    ext.secondary_guardian_name = input.secondary_guardian_name || null;
  }
  if (input.secondary_guardian_relation !== undefined) {
    ext.secondary_guardian_relation = input.secondary_guardian_relation || null;
  }
  if (input.secondary_guardian_phone !== undefined) {
    ext.secondary_guardian_phone = input.secondary_guardian_phone || null;
  }
  if (input.quotas !== undefined) {
    ext.quotas = input.quotas;
    ext.other_quota_name = input.quotas.includes("Other")
      ? input.other_quota_name || null
      : null;
  } else if (input.other_quota_name !== undefined) {
    ext.other_quota_name = input.other_quota_name || null;
  }
  if (input.birth_certificate_path !== undefined) {
    ext.birth_certificate_path = input.birth_certificate_path || null;
  }
  if (input.other_document_path !== undefined) {
    ext.other_document_path = input.other_document_path || null;
  }
  if (input.notes !== undefined) ext.notes = input.notes || null;
  return ext;
}

export async function createStudent(input: SaveStudentInput): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();

  const { data: dupRoll } = await supabase
    .from("students")
    .select("id")
    .eq("class_id", input.class_id)
    .eq("section_id", input.section_id)
    .eq("roll", input.roll)
    .maybeSingle();

  if (dupRoll) {
    throw new Error("Roll number already exists in target class and section");
  }

  const corePayload = toCoreInsertPayload(input);
  const fullPayload: StudentInsert = {
    ...corePayload,
    ...toExtendedInsertFields(input),
  };

  let { data, error } = await supabase
    .from("students")
    .insert(fullPayload)
    .select()
    .single();

  if (error && isMissingColumnError(error)) {
    console.warn(
      "[Students] Extended admission columns not yet present; falling back to core student insert."
    );
    const retry = await supabase
      .from("students")
      .insert(corePayload)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isDuplicateRollError(error)) {
      throw new Error("Roll number already exists in target class and section");
    }
    throw error;
  }
  return data!;
}

export async function quickAddStudent(
  input: QuickAddStudentInput
): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();

  const [{ data: dupRoll }, { data: sectionRow }] = await Promise.all([
    supabase
      .from("students")
      .select("id")
      .eq("class_id", input.class_id)
      .eq("section_id", input.section_id)
      .eq("roll", input.roll)
      .maybeSingle(),
    supabase
      .from("sections")
      .select("name")
      .eq("id", input.section_id)
      .maybeSingle(),
  ]);

  if (dupRoll) {
    throw new Error("Roll number already exists in target class and section");
  }

  const inferredGender = inferGenderFromSectionName(sectionRow?.name);
  const coreInsert: StudentInsert = {
    class_id: input.class_id,
    section_id: input.section_id,
    roll: input.roll,
    name: input.name,
    student_id: generateStudentId(),
    gender: inferredGender,
    father_name: "",
    mother_name: "",
    date_of_birth: "",
    phone: "",
    address: "",
    blood_group: "",
    group_name: null,
    residence_type: "non_residential",
    uses_transport: false,
    transport_route: "",
    pickup_point: "",
    vehicle_no: "",
    dormitory_info: "",
  };

  let { data, error } = await supabase
    .from("students")
    .insert({ ...coreInsert, status: "active" })
    .select()
    .single();

  if (error && isMissingColumnError(error)) {
    const retry = await supabase
      .from("students")
      .insert(coreInsert)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isDuplicateRollError(error)) {
      throw new Error("Roll number already exists in target class and section");
    }
    throw error;
  }
  return data!;
}

export async function updateStudent(
  id: string,
  input: Partial<SaveStudentInput>
): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();

  if (input.class_id && input.section_id && input.roll) {
    const { data: dupRoll } = await supabase
      .from("students")
      .select("id")
      .eq("class_id", input.class_id)
      .eq("section_id", input.section_id)
      .eq("roll", input.roll)
      .neq("id", id)
      .maybeSingle();

    if (dupRoll) {
      throw new Error("Roll number already exists in target class and section");
    }
  }

  const corePayload = toCoreUpdatePayload(input);
  const fullPayload: StudentUpdate = {
    ...corePayload,
    ...toExtendedUpdateFields(input),
  };

  let previousPhone: string | null | undefined;
  let previousEmail: string | null | undefined;
  if (input.phone !== undefined || input.guardian_email !== undefined) {
    const { data: existingContactRow } = await supabase
      .from("students")
      .select("phone, guardian_email")
      .eq("id", id)
      .maybeSingle();
    previousPhone = existingContactRow?.phone ?? "";
    previousEmail = (existingContactRow?.guardian_email ?? "")
      .trim()
      .toLowerCase();
  }

  let { data, error } = await supabase
    .from("students")
    .update(fullPayload)
    .eq("id", id)
    .select()
    .single();

  if (error && isMissingColumnError(error)) {
    console.warn(
      "[Students] Extended admission columns not yet present; falling back to core student update."
    );
    const retry = await supabase
      .from("students")
      .update(corePayload)
      .eq("id", id)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isDuplicateRollError(error)) {
      throw new Error("Roll number already exists in target class and section");
    }
    throw error;
  }

  // Revoke existing portal sessions if guardian phone/email changed or student was deactivated.
  const prevNormPhone = normalizePhoneNumber(previousPhone || "");
  const nextNormPhone = normalizePhoneNumber(corePayload.phone || "");
  const phoneChanged =
    input.phone !== undefined &&
    previousPhone !== undefined &&
    prevNormPhone !== nextNormPhone;
  const emailChanged =
    input.guardian_email !== undefined &&
    previousEmail !== undefined &&
    previousEmail !== (corePayload.guardian_email || "");
  const deactivated =
    input.status !== undefined && input.status !== "active";

  if (phoneChanged || emailChanged || deactivated) {
    await bumpPortalTokenVersion(supabase, [id]);
  }

  return data!;
}

async function bumpPortalTokenVersion(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  studentIds: string[]
): Promise<void> {
  if (studentIds.length === 0) return;
  try {
    let versionClient: unknown = supabase;
    try {
      versionClient = createAdminClient();
    } catch {
      versionClient = supabase;
    }

    const typedVersionClient = versionClient as {
      from: (t: string) => {
        select: (c: string) => {
          in: (col: string, vals: string[]) => Promise<{
            data: Array<{ id: string; portal_token_version?: number | null }> | null;
            error: { code?: string; message?: string } | null;
          }>;
        };
        update: (vals: Record<string, unknown>) => {
          eq: (col: string, val: string) => Promise<{ error: unknown }>;
        };
      };
    };

    const { data: verRows, error: verReadErr } = await typedVersionClient
      .from("students")
      .select("id, portal_token_version")
      .in("id", studentIds);

    if (!verReadErr && verRows) {
      await Promise.all(
        verRows.map((row) => {
          if (row.portal_token_version === undefined) return Promise.resolve();
          const nextVersion = (Number(row.portal_token_version) || 1) + 1;
          return typedVersionClient
            .from("students")
            .update({ portal_token_version: nextVersion })
            .eq("id", row.id);
        })
      );
    }
  } catch {
    // Ignore cleanly on pre-migration databases without portal_token_version
  }
}

export async function updateStudentStatus(
  id: string,
  status: StudentStatus
): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("students")
    .update({ status })
    .eq("id", id)
    .select()
    .single();

  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        "Student status column is not available yet. Run the latest database migration first."
      );
    }
    throw error;
  }

  if (status !== "active") {
    await bumpPortalTokenVersion(supabase, [id]);
  }

  return data!;
}

export async function bulkUpdateStudentStatus(
  ids: string[],
  status: StudentStatus
): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("students")
    .update({ status })
    .in("id", ids)
    .select("id");

  if (error) {
    if (isMissingColumnError(error)) {
      throw new Error(
        "Student status column is not available yet. Run the latest database migration first."
      );
    }
    throw error;
  }

  const updatedIds = (data ?? []).map((row) => row.id);
  if (status !== "active" && updatedIds.length > 0) {
    await bumpPortalTokenVersion(supabase, updatedIds);
  }

  return updatedIds.length;
}

export async function deleteStudent(id: string): Promise<boolean> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("students").delete().eq("id", id);
  if (error) throw error;
  return true;
}

/**
 * Moves a student to another class/section with a new roll.
 * Throws a descriptive error when the target roll is already taken.
 */
export async function transferStudent(
  input: TransferStudentInput
): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();
  const roll = input.new_roll;

  const { data: existing, error: existingErr } = await supabase
    .from("students")
    .select("id")
    .eq("class_id", input.target_class_id)
    .eq("section_id", input.target_section_id)
    .eq("roll", roll)
    .neq("id", input.student_id)
    .maybeSingle();

  if (existingErr) throw existingErr;

  if (existing) {
    throw new Error("Roll number already exists in target class and section");
  }

  const { data, error } = await supabase
    .from("students")
    .update({
      class_id: input.target_class_id,
      section_id: input.target_section_id,
      roll,
    })
    .eq("id", input.student_id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function bulkCreateStudents(
  classId: string,
  sectionId: string,
  rows: ImportedRow[]
): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const { data: sectionRow } = await supabase
    .from("sections")
    .select("name")
    .eq("id", sectionId)
    .maybeSingle();
  const fallbackGender = inferGenderFromSectionName(sectionRow?.name);

  const corePayload: StudentInsert[] = rows.map((r) => ({
    class_id: classId,
    section_id: sectionId,
    roll: r.roll,
    name: r.name,
    student_id: generateStudentId(),
    gender: r.gender || fallbackGender,
    father_name: r.father_name || "",
    mother_name: r.mother_name || "",
    date_of_birth: "",
    phone: r.phone || "",
    address: "",
    blood_group: "",
    group_name: r.group_name,
  }));

  let { error } = await supabase
    .from("students")
    .insert(corePayload.map((row) => ({ ...row, status: "active" })));

  if (error && isMissingColumnError(error)) {
    const retry = await supabase.from("students").insert(corePayload);
    error = retry.error;
  }

  if (error) {
    if (isDuplicateRollError(error)) {
      throw new Error("One or more roll numbers already exist in this section");
    }
    throw error;
  }
  return corePayload.length;
}

/**
 * Upserts Google Sheets rows keyed on (class_id, section_id, roll).
 * Existing students keep their stored group when the sheet does not provide one.
 * Optionally persists the sheet config for scheduled auto-sync.
 */
export async function importSheetStudents(input: {
  classId: string;
  sectionId: string;
  sheetId: string;
  sheetRange: string;
  rows: ImportedRow[];
  persistConfig: boolean;
}): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const { classId, sectionId, sheetId, sheetRange, rows, persistConfig } =
    input;

  if (rows.length > 0) {
    // Preserve existing groups for rolls that already exist in this section.
    const { data: existingStudents, error: existingErr } = await supabase
      .from("students")
      .select("roll, group_name")
      .eq("class_id", classId)
      .eq("section_id", sectionId);

    if (existingErr) throw new Error("Failed to load existing student groups");

    const normRollKey = (r: string) =>
      String(r || "")
        .trim()
        .replace(/^0+/, "") || "0";
    const existingGroups = new Map(
      (existingStudents ?? []).map((s) => [normRollKey(s.roll), s.group_name])
    );

    // Deduplicate sheet rows by roll and omit optional profile/guardian columns so
    // Postgres ON CONFLICT DO UPDATE never wipes existing phone, parents, DOB, or address.
    const dedupedByRoll = new Map<string, StudentInsert>();
    for (const r of rows) {
      const cleanRoll = String(r.roll || "").trim();
      if (!cleanRoll) continue;
      dedupedByRoll.set(normRollKey(cleanRoll), {
        class_id: classId,
        section_id: sectionId,
        roll: cleanRoll,
        name: r.name,
        group_name:
          r.group_name ?? existingGroups.get(normRollKey(cleanRoll)) ?? null,
      });
    }
    const toUpsert = Array.from(dedupedByRoll.values());

    if (toUpsert.length > 0) {
      const { error } = await supabase
        .from("students")
        .upsert(toUpsert, { onConflict: "class_id,section_id,roll" });
      if (error) throw new Error("Database upsert failed");
    }
  }

  if (persistConfig) {
    const { data: existingCfg, error: cfgLookupErr } = await supabase
      .from("sheet_configs")
      .select("id")
      .eq("type", "students")
      .eq("class_id", classId)
      .eq("section_id", sectionId)
      .limit(1)
      .maybeSingle();

    if (cfgLookupErr) {
      throw new Error("Failed to check existing sheet configuration");
    }

    if (existingCfg?.id) {
      const { error: cfgUpdateErr } = await supabase
        .from("sheet_configs")
        .update({
          sheet_id: sheetId,
          sheet_range: sheetRange,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingCfg.id);

      if (cfgUpdateErr) {
        throw new Error("Failed to update sheet configuration");
      }
    } else {
      const { error: cfgInsertErr } = await supabase
        .from("sheet_configs")
        .insert({
          type: "students",
          class_id: classId,
          section_id: sectionId,
          sheet_id: sheetId,
          sheet_range: sheetRange,
        });

      if (cfgInsertErr) {
        throw new Error("Failed to save sheet configuration");
      }
    }
  }

  return rows.length;
}

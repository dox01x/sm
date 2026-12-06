import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneNumber } from "@/lib/portal-utils";
import type { Database } from "@/lib/database.types";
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
  const uuid = globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  return `STU-${uuid}`;
}

function toInsertPayload(input: SaveStudentInput): StudentInsert {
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
    group_name: input.group_name,
    residence_type: input.residence_type || "non_residential",
    uses_transport: input.uses_transport ?? false,
    transport_route: input.transport_route || "",
    pickup_point: input.pickup_point || "",
    vehicle_no: input.vehicle_no || "",
    dormitory_info: input.dormitory_info || "",
  };
}

export async function createStudent(input: SaveStudentInput): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("students")
    .insert(toInsertPayload(input))
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function quickAddStudent(input: QuickAddStudentInput): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("students")
    .insert({
      class_id: input.class_id,
      section_id: input.section_id,
      roll: input.roll,
      name: input.name,
      gender: "",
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
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateStudent(id: string, input: Partial<SaveStudentInput>): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();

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
  if (input.residence_type !== undefined) dbPayload.residence_type = input.residence_type || "non_residential";
  if (input.uses_transport !== undefined) dbPayload.uses_transport = input.uses_transport;
  if (input.transport_route !== undefined) dbPayload.transport_route = input.transport_route || "";
  if (input.pickup_point !== undefined) dbPayload.pickup_point = input.pickup_point || "";
  if (input.vehicle_no !== undefined) dbPayload.vehicle_no = input.vehicle_no || "";
  if (input.dormitory_info !== undefined) dbPayload.dormitory_info = input.dormitory_info || "";

  let previousPhone: string | null | undefined;
  let previousEmail: string | null | undefined;
  if (input.phone !== undefined || input.guardian_email !== undefined) {
    const { data: existingContactRow } = await supabase
      .from("students")
      .select("phone, guardian_email")
      .eq("id", id)
      .maybeSingle();
    previousPhone = existingContactRow?.phone ?? "";
    previousEmail = (existingContactRow?.guardian_email ?? "").trim().toLowerCase();
  }

  const { data, error } = await supabase
    .from("students")
    .update(dbPayload)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;

  // Revoke existing portal sessions if normalized guardian phone or email changed (migration-safe).
  const prevNormPhone = normalizePhoneNumber(previousPhone || "");
  const nextNormPhone = normalizePhoneNumber(dbPayload.phone || "");
  const phoneChanged =
    input.phone !== undefined &&
    previousPhone !== undefined &&
    prevNormPhone !== nextNormPhone;
  const emailChanged =
    input.guardian_email !== undefined &&
    previousEmail !== undefined &&
    previousEmail !== (dbPayload.guardian_email || "");

  if (phoneChanged || emailChanged) {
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
            eq: (col: string, val: string) => {
              maybeSingle: () => Promise<{
                data: { portal_token_version?: number | null } | null;
                error: { code?: string; message?: string } | null;
              }>;
            };
          };
          update: (vals: Record<string, unknown>) => {
            eq: (col: string, val: string) => Promise<{ error: unknown }>;
          };
        };
      };

      const { data: verRow, error: verReadErr } = await typedVersionClient
        .from("students")
        .select("portal_token_version")
        .eq("id", id)
        .maybeSingle();

      if (!verReadErr && verRow && verRow.portal_token_version !== undefined) {
        const nextVersion = (Number(verRow.portal_token_version) || 1) + 1;
        await typedVersionClient
          .from("students")
          .update({ portal_token_version: nextVersion })
          .eq("id", id);
      }
    } catch {
      // Ignore cleanly on pre-migration databases without portal_token_version
    }
  }

  return data;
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
export async function transferStudent(input: TransferStudentInput): Promise<StudentRow> {
  const supabase = await createServerSupabaseClient();
  const roll = input.new_roll;

  const { data: existing, error: existingErr } = await supabase
    .from("students")
    .select("id")
    .eq("class_id", input.target_class_id)
    .eq("section_id", input.target_section_id)
    .eq("roll", roll)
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
  rows: ImportedRow[],
): Promise<number> {
  const supabase = await createServerSupabaseClient();
  const payload: StudentInsert[] = rows.map((r) => ({
    class_id: classId,
    section_id: sectionId,
    roll: r.roll,
    name: r.name,
    gender: "",
    father_name: "",
    mother_name: "",
    date_of_birth: "",
    phone: "",
    address: "",
    blood_group: "",
    group_name: r.group_name,
  }));

  const { error } = await supabase.from("students").insert(payload);
  if (error) throw error;
  return payload.length;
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
  const { classId, sectionId, sheetId, sheetRange, rows, persistConfig } = input;

  if (rows.length > 0) {
    // Preserve existing groups for rolls that already exist in this section.
    const { data: existingStudents, error: existingErr } = await supabase
      .from("students")
      .select("roll, group_name")
      .eq("class_id", classId)
      .eq("section_id", sectionId);

    if (existingErr) throw new Error("Failed to load existing student groups");

    const normRollKey = (r: string) => String(r || "").trim().replace(/^0+/, "") || "0";
    const existingGroups = new Map(
      (existingStudents ?? []).map((s) => [normRollKey(s.roll), s.group_name]),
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
        group_name: r.group_name ?? existingGroups.get(normRollKey(cleanRoll)) ?? null,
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
      const { error: cfgInsertErr } = await supabase.from("sheet_configs").insert({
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

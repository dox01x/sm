import { saveStudentSchema, flattenIssues, type SaveStudentInput } from "./schema";

/**
 * @deprecated Kept for backwards compatibility with existing callers.
 * New code should use `saveStudentSchema` (Zod) directly.
 */
export interface StudentInput {
  name: string;
  roll?: string | number;
  roll_number?: string | number;
  class_id: string;
  section_id: string;
  student_id?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  guardian_name?: string | null;
  phone?: string | null;
  guardian_phone?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  address?: string | null;
  group_name?: string | null;
  status?: string | null;
}

/** Zod-backed validation. Returns a flat { field: message } error map. */
export function validateStudentInput(input: Partial<StudentInput>): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const candidate = {
    class_id: input.class_id ?? "",
    section_id: input.section_id ?? "",
    roll:
      input.roll !== undefined
        ? String(input.roll)
        : input.roll_number !== undefined
          ? String(input.roll_number)
          : "",
    name: input.name ?? "",
    student_id: input.student_id ?? undefined,
    gender: input.gender ?? undefined,
    father_name: input.father_name ?? input.guardian_name ?? undefined,
    mother_name: input.mother_name ?? undefined,
    phone: input.phone ?? input.guardian_phone ?? undefined,
    date_of_birth: input.date_of_birth ?? undefined,
    blood_group: input.blood_group ?? undefined,
    address: input.address ?? undefined,
    group_name: input.group_name ?? undefined,
  };

  const result = saveStudentSchema.safeParse(candidate);
  if (result.success) {
    return { valid: true, errors: {} };
  }
  return { valid: false, errors: flattenIssues(result.error) };
}

export type { SaveStudentInput };

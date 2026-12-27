import {
  getTodayDhakaIso,
  type AdmissionProgramme,
} from "@/lib/admission";
import type { StudentStatus } from "@/lib/students/status";

export interface StudentFormValues {
  roll: string;
  name: string;
  student_name_bangla: string;
  student_id: string;
  status: StudentStatus;
  fees_start_month: number;
  gender: string;
  date_of_birth: string;
  birth_certificate_no: string;
  religion: string;
  blood_group: string;
  nationality: string;
  father_name: string;
  father_nid: string;
  mother_name: string;
  mother_nid: string;
  phone: string;
  guardian_email: string;
  address: string;
  permanent_address: string;
  academic_year: string;
  programme: string;
  shift: string;
  group_name: string;
  admission_date: string;
  previous_institution: string;
  secondary_guardian_name: string;
  secondary_guardian_relation: string;
  secondary_guardian_phone: string;
  quotas: string[];
  other_quota_name: string;
  notes: string;
  residence_type: string;
  uses_transport: boolean;
  transport_route: string;
  pickup_point: string;
  vehicle_no: string;
  dormitory_info: string;
}

export function createEmptyStudentForm(
  academicYear = "",
  admissionDate = getTodayDhakaIso()
): StudentFormValues {
  return {
    roll: "",
    name: "",
    student_name_bangla: "",
    student_id: "",
    status: "active",
    fees_start_month: 1,
    gender: "",
    date_of_birth: "",
    birth_certificate_no: "",
    religion: "",
    blood_group: "",
    nationality: "Bangladeshi",
    father_name: "",
    father_nid: "",
    mother_name: "",
    mother_nid: "",
    phone: "",
    guardian_email: "",
    address: "",
    permanent_address: "",
    academic_year: academicYear,
    programme: "",
    shift: "",
    group_name: "None",
    admission_date: admissionDate,
    previous_institution: "",
    secondary_guardian_name: "",
    secondary_guardian_relation: "",
    secondary_guardian_phone: "",
    quotas: [],
    other_quota_name: "",
    notes: "",
    residence_type: "non_residential",
    uses_transport: false,
    transport_route: "",
    pickup_point: "",
    vehicle_no: "",
    dormitory_info: "",
  };
}

export function inferGenderFromSectionName(
  sectionName?: string | null
): "" | "Male" | "Female" {
  if (!sectionName) return "";
  if (/\b(girls?|female)\b/i.test(sectionName)) return "Female";
  if (/\b(boys?|male)\b/i.test(sectionName)) return "Male";
  return "";
}

export function inferProgrammeFromClassName(
  className?: string | null
): AdmissionProgramme | "" {
  const raw = (className ?? "").trim().toLowerCase();
  if (!raw) return "";
  if (/\bhifz\b/.test(raw)) return "Hifz ul-Quran";
  if (/\b(play|nursery|kg)\b/.test(raw)) return "Noorani";
  if (/\b([1-5]|one|two|three|four|five)\b/.test(raw)) return "Ebtedayee";
  if (/\b(6|7|8|9|10|six|seven|eight|nine|ten)\b/.test(raw)) return "Dakhil";
  return "";
}

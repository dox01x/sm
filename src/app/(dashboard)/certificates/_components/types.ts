import type {
  ClassicCertificateData,
  ClassicCertificateType,
} from "@/lib/print/templates/certificate-classic";
import { formatDhakaDate } from "@/lib/date-utils";

export type CertType = ClassicCertificateType;
export type CertTabFilter = "ALL" | CertType;
export type ClearanceStatus = "cleared" | "pending" | "not_applicable";

export interface CertSnapshotDetails {
  category_title?: string;
  confirmation_line?: string;
  highlight_title?: string;
  body_text?: string;
  badge_line_1?: string;
  badge_line_2?: string;
  exam_id?: string | null;
  exam_name?: string;
  merit_position?: number | null;
  gpa?: number | null;
  grade?: string;
  total_marks?: number | null;
  total_full_marks?: number | null;
  conduct?: string;
  reason_for_leaving?: string;
  dues_cleared?: boolean;
  left_signatory_name?: string;
  left_signatory_title?: string;
  right_signatory_name?: string;
  right_signatory_title?: string;
}

export interface CertRow {
  id: string;
  serial_number: string;
  certificate_type: CertType;
  student_id: string | null;
  student_name: string;
  student_roll: string | null;
  class_name: string | null;
  academic_year: string | null;
  issued_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  snapshot?: {
    issued_at?: string;
    student?: {
      id?: string;
      student_id?: string | null;
      name?: string;
      gender?: string | null;
      father_name?: string | null;
      mother_name?: string | null;
      date_of_birth?: string | null;
      address?: string | null;
      roll?: string | null;
      class_name?: string | null;
      section_name?: string | null;
      academic_year?: string | null;
    };
    institution?: {
      name?: string | null;
      address?: string | null;
      principal_name?: string | null;
      established_year?: string | null;
      logo_url?: string | null;
      eiin?: string | null;
    };
    details?: CertSnapshotDetails;
    remarks?: string;
    clearance_checklist?: Array<{ department: string; status: string }> | null;
  };
}

export interface CertCounts {
  ALL: number;
  MERIT: number;
  TESTIMONIAL: number;
  CHARACTER: number;
  MIGRATION: number;
  TC: number;
  CLEARANCE: number;
  active: number;
  cancelled: number;
}

export interface DirectoryStudent {
  id: string;
  student_id: string | null;
  name: string;
  roll: string;
  phone: string | null;
  father_name: string | null;
  mother_name: string | null;
  gender: string | null;
  class_id: string;
  class_name: string;
  section_id: string | null;
  section_name: string;
  academic_year: string | null;
}

export interface StudentExamResultSummary {
  id: string;
  exam_id: string;
  exam_name: string;
  academic_year: string;
  total_marks: number;
  total_full_marks: number;
  percentage: number;
  gpa: number;
  grade: string;
  merit_position: number | null;
  class_size: number | null;
}

export interface StudentContextResponse {
  success: boolean;
  student: {
    id: string;
    student_id: string | null;
    name: string;
    gender: string | null;
    father_name: string | null;
    mother_name: string | null;
    date_of_birth: string | null;
    address: string | null;
    phone: string | null;
    roll: string | null;
    class_id: string;
    class_name: string;
    section_id: string | null;
    section_name: string;
    academic_year: string;
    status: string;
    photo_url: string | null;
  };
  exam_results: StudentExamResultSummary[];
  dues: {
    has_pending_dues: boolean;
    pending_amount: number;
    status_label: string;
  };
  existing_certificates: Array<{
    id: string;
    serial_number: string;
    certificate_type: string;
    issued_at: string;
    revoked_at: string | null;
  }>;
}

export interface MeritCandidateRow {
  student_id: string;
  student_code: string | null;
  student_name: string;
  roll: string;
  gender: string | null;
  father_name: string | null;
  mother_name: string | null;
  class_name: string;
  section_name: string;
  academic_year: string;
  merit_position: number;
  total_marks: number;
  total_full_marks: number;
  percentage: number;
  gpa: number;
  grade: string;
  already_issued_serial: string | null;
}

export interface InstitutionProfile {
  name: string;
  address: string;
  established_year: string;
  principal_name: string;
  logo_url: string;
  eiin: string;
  current_academic_year: string;
}

export const CERT_META: Record<
  CertType,
  {
    label: string;
    shortLabel: string;
    description: string;
    badgeTone: "accent" | "success" | "warning" | "neutral" | "info";
  }
> = {
  MERIT: {
    label: "Merit Certificate",
    shortLabel: "Merit",
    description: "Academic rank, GPA excellence, Hifz, or special distinction awards",
    badgeTone: "warning",
  },
  TESTIMONIAL: {
    label: "Testimonial",
    shortLabel: "Testimonial",
    description: "Official attestation of academic standing and moral conduct",
    badgeTone: "accent",
  },
  CHARACTER: {
    label: "Character Certificate",
    shortLabel: "Character",
    description: "Formal verification of discipline and good moral character",
    badgeTone: "success",
  },
  TC: {
    label: "Transfer Certificate",
    shortLabel: "Transfer (TC)",
    description: "Institutional release and fee clearance record for transfer",
    badgeTone: "info",
  },
  MIGRATION: {
    label: "Migration Certificate",
    shortLabel: "Migration",
    description: "No-objection certificate for admission to another institution",
    badgeTone: "neutral",
  },
  CLEARANCE: {
    label: "Clearance Certificate",
    shortLabel: "Clearance",
    description: "Departmental no-dues sign-off across Library, Accounts, and Hostel",
    badgeTone: "success",
  },
};

export const CERT_TYPE_ORDER: CertType[] = [
  "MERIT",
  "TESTIMONIAL",
  "CHARACTER",
  "TC",
  "MIGRATION",
  "CLEARANCE",
];

export const DEFAULT_DEPARTMENTS = [
  "Library",
  "Accounts / Fees",
  "Hostel",
  "Academic Office",
];

export const MERIT_PRESETS = [
  {
    id: "academic",
    label: "Academic excellence",
    category: "Outstanding Academic Performance & Scholastic Excellence",
    highlight: "Distinguished Academic Merit Award",
    badgeLine1: "MERIT",
    badgeLine2: "EXCELLENCE",
  },
  {
    id: "hifz",
    label: "Hifz distinction",
    category: "Exemplary Dedication in Hifz ul-Quran",
    highlight: "Certificate of Hifz Distinction",
    badgeLine1: "HIFZ",
    badgeLine2: "HONOUR",
  },
  {
    id: "attendance",
    label: "Perfect attendance",
    category: "Exemplary Punctuality & Regularity",
    highlight: "100% Attendance Honour Award",
    badgeLine1: "ATTENDANCE",
    badgeLine2: "AWARD",
  },
  {
    id: "cocurricular",
    label: "Co-curricular award",
    category: "Best Performance in Co-Curricular & Cultural Competition",
    highlight: "First Prize — Institutional Competition",
    badgeLine1: "BEST",
    badgeLine2: "PERFORMER",
  },
] as const;

export function certRowToClassicData(
  cert: CertRow,
  fallbackInstitution?: InstitutionProfile | null
): ClassicCertificateData {
  const stu = cert.snapshot?.student;
  const inst = cert.snapshot?.institution;
  const d = cert.snapshot?.details;

  return {
    serialNumber: cert.serial_number,
    certificateType: cert.certificate_type,
    issuedDate: formatDhakaDate(new Date(cert.issued_at), {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    revokedAt: cert.revoked_at,
    revokeReason: cert.revoke_reason,
    student: {
      name: stu?.name || cert.student_name,
      studentId: stu?.student_id || null,
      gender: stu?.gender || null,
      fatherName: stu?.father_name || null,
      motherName: stu?.mother_name || null,
      dateOfBirth: stu?.date_of_birth || null,
      address: stu?.address || null,
      roll: stu?.roll || cert.student_roll || null,
      className: stu?.class_name || cert.class_name || null,
      sectionName: stu?.section_name || null,
      academicYear:
        stu?.academic_year ||
        cert.academic_year ||
        fallbackInstitution?.current_academic_year ||
        String(new Date().getFullYear()),
    },
    institution: {
      name: inst?.name || fallbackInstitution?.name || "Basurhat Model Madrasah",
      address: inst?.address || fallbackInstitution?.address || "",
      establishedYear:
        inst?.established_year || fallbackInstitution?.established_year || "2012",
      principalName:
        inst?.principal_name || fallbackInstitution?.principal_name || "",
      logoUrl: inst?.logo_url || fallbackInstitution?.logo_url || "",
      eiin: inst?.eiin || fallbackInstitution?.eiin || "",
    },
    details: {
      categoryTitle: d?.category_title || null,
      confirmationLine: d?.confirmation_line || null,
      highlightTitle: d?.highlight_title || null,
      bodyText: d?.body_text || cert.snapshot?.remarks || null,
      badgeLine1: d?.badge_line_1 || null,
      badgeLine2: d?.badge_line_2 || null,
      examName: d?.exam_name || null,
      meritPosition: d?.merit_position ?? null,
      gpa: d?.gpa ?? null,
      grade: d?.grade || null,
      conduct: d?.conduct || null,
      reasonForLeaving: d?.reason_for_leaving || null,
      duesCleared: d?.dues_cleared ?? true,
      leftSignatoryName: d?.left_signatory_name || null,
      leftSignatoryTitle: d?.left_signatory_title || null,
      rightSignatoryName: d?.right_signatory_name || null,
      rightSignatoryTitle: d?.right_signatory_title || null,
    },
    clearanceChecklist: cert.snapshot?.clearance_checklist || null,
    remarks: cert.snapshot?.remarks || null,
  };
}

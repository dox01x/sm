export const STUDENT_STATUSES = [
  "active",
  "inactive",
  "transferred",
  "graduated",
] as const;

export type StudentStatus = (typeof STUDENT_STATUSES)[number];
export type StudentStatusFilter = "all" | StudentStatus;

export interface StudentStatusMeta {
  value: StudentStatus;
  label: string;
  shortLabel: string;
  badgeVariant: "success" | "warning" | "info" | "neutral";
  description: string;
  printColor: string;
}

export const STUDENT_STATUS_META: Record<StudentStatus, StudentStatusMeta> = {
  active: {
    value: "active",
    label: "Active",
    shortLabel: "Active",
    badgeVariant: "success",
    description:
      "Currently enrolled in regular classes, daily attendance, examinations, and fee billing.",
    printColor: "#157A4A",
  },
  inactive: {
    value: "inactive",
    label: "Inactive",
    shortLabel: "Inactive",
    badgeVariant: "warning",
    description:
      "Temporarily paused or withdrawn. Excluded from daily roll call and new fee due generation while preserving all past marks, attendance, and receipts.",
    printColor: "#B45309",
  },
  transferred: {
    value: "transferred",
    label: "Transferred",
    shortLabel: "Transferred",
    badgeVariant: "info",
    description:
      "Left the institution via Transfer Certificate (TC). Excluded from active rosters and future billing while retaining archival records.",
    printColor: "#2563EB",
  },
  graduated: {
    value: "graduated",
    label: "Graduated",
    shortLabel: "Graduated",
    badgeVariant: "neutral",
    description:
      "Completed their academic programme. Preserved in alumni and archival history.",
    printColor: "#475569",
  },
};

export function normalizeStudentStatus(raw?: string | null): StudentStatus {
  const val = (raw ?? "").trim().toLowerCase();
  if (
    val === "active" ||
    val === "inactive" ||
    val === "transferred" ||
    val === "graduated"
  ) {
    return val;
  }
  return "active";
}

export function normalizeStudentStatusFilter(
  raw?: string | null,
  fallback: StudentStatusFilter = "active"
): StudentStatusFilter {
  const val = (raw ?? "").trim().toLowerCase();
  if (
    val === "all" ||
    val === "active" ||
    val === "inactive" ||
    val === "transferred" ||
    val === "graduated"
  ) {
    return val;
  }
  return fallback;
}

export function getStudentStatusMeta(raw?: string | null): StudentStatusMeta {
  return STUDENT_STATUS_META[normalizeStudentStatus(raw)];
}

export function isStudentActive(raw?: string | null): boolean {
  return normalizeStudentStatus(raw) === "active";
}

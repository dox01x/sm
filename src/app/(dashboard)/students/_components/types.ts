import type { Class, Section, Student } from "@/lib/database.types";
import type { StudentStatus, StudentStatusFilter } from "@/lib/students/status";

export type { StudentStatus, StudentStatusFilter };

export type StudentGenderFilter = "all" | "male" | "female";

export type StudentResidenceFilter =
  | "all"
  | "non_residential"
  | "residential"
  | "day_care"
  | "transport";

export interface StudentStatusCounts {
  all: number;
  active: number;
  inactive: number;
  transferred: number;
  graduated: number;
}

export interface StudentSchoolStats {
  totalStudents: number;
  activeStudents: number;
  inactiveStudents: number;
  transferredStudents: number;
  graduatedStudents: number;
  boys: number;
  girls: number;
  unspecifiedGender: number;
  activeClassCount: number;
  activeSectionCount: number;
}

export interface StudentScopeStats {
  total: number;
  boys: number;
  girls: number;
  residential: number;
  nonResidential: number;
  dayCare: number;
  transportCount: number;
  withPhone: number;
}

export interface StudentSchoolMeta {
  name: string | null;
  current_academic_year: string | null;
}

export type UrlParamKey =
  | "classId"
  | "sectionId"
  | "status"
  | "page"
  | "q"
  | "gender"
  | "residence"
  | "studentId";

export interface StudentsViewProps {
  classes: Class[];
  sections: Section[];
  allSections: Section[];
  classCounts: Record<string, number>;
  sectionCounts: Record<string, number>;
  statusCounts: StudentStatusCounts;
  nextRollBySection: Record<string, string>;
  selectedClassId: string;
  selectedSectionId: string;
  statusFilter: StudentStatusFilter;
  searchQuery: string;
  genderFilter: StudentGenderFilter;
  residenceFilter: StudentResidenceFilter;
  page: number;
  pageSize: number;
  totalCount: number;
  students: Student[];
  schoolInfo: StudentSchoolMeta;
  schoolStats: StudentSchoolStats;
  scopeStats: StudentScopeStats;
  initialProfileStudentId: string | null;
  loadError?: string | null;
}

import type { Class, Section, Student } from "@/lib/database.types";

export type StudentGenderFilter = "all" | "male" | "female";

export type StudentResidenceFilter =
  | "all"
  | "non_residential"
  | "residential"
  | "day_care"
  | "transport";

export interface StudentSchoolStats {
  totalStudents: number;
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
  selectedClassId: string;
  selectedSectionId: string;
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

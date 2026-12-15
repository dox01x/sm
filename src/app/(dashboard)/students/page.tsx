import type { Metadata } from "next";
import type { PostgrestError } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import {
  CLASS_COLUMNS,
  SECTION_COLUMNS,
  STUDENT_COLUMNS,
  STUDENT_EXTENDED_COLUMNS,
} from "@/lib/supabase/select-columns";
import {
  compareStudentRoll,
  filterDisplayClasses,
} from "@/lib/class-normalization";
import { buildLikePattern, cleanSearchQuery } from "@/lib/search-utils";
import { isUuid } from "@/lib/validation";
import type { Class, Section, Student } from "@/lib/database.types";
import { StudentsView } from "./_components/students-view";
import type {
  StudentGenderFilter,
  StudentResidenceFilter,
  StudentSchoolMeta,
  StudentSchoolStats,
  StudentScopeStats,
} from "./_components/types";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/students"].title,
};

export const revalidate = 0;

const PAGE_SIZE = 50;

interface StudentsPageProps {
  searchParams: Promise<{
    classId?: string;
    sectionId?: string;
    page?: string;
    q?: string;
    search?: string;
    gender?: string;
    residence?: string;
    studentId?: string;
  }>;
}

interface StudentCountRow {
  class_id: string;
  section_id: string | null;
  gender: string | null;
  residence_type: string | null;
  uses_transport: boolean | null;
  phone: string | null;
}

/** Escapes user input before embedding into PostgREST `or(...)` filters. */
function sanitizeSearchTerm(raw: string): string {
  return cleanSearchQuery(raw);
}

function normalizeGenderFilter(raw?: string): StudentGenderFilter {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "male" || val === "female") return val;
  return "all";
}

function normalizeResidenceFilter(raw?: string): StudentResidenceFilter {
  const val = (raw ?? "").trim().toLowerCase();
  if (
    val === "non_residential" ||
    val === "residential" ||
    val === "day_care" ||
    val === "transport"
  ) {
    return val;
  }
  return "all";
}

function isMissingColumnError(err: PostgrestError | null): boolean {
  if (!err) return false;
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    /column .* does not exist/i.test(err.message) ||
    /could not find the .* column/i.test(err.message) ||
    /schema cache/i.test(err.message)
  );
}

function normalizeGenderCategory(raw?: string | null): "male" | "female" | "other" {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "male" || val === "boy" || val === "boys") return "male";
  if (val === "female" || val === "girl" || val === "girls") return "female";
  return "other";
}

function normalizeResidenceCategory(
  raw?: string | null
): "residential" | "day_care" | "non_residential" {
  if (raw === "residential" || raw === "day_care") return raw;
  return "non_residential";
}

/**
 * Server-first student directory.
 * Supports "All sections" mode, deduplicates empty seeded classes against populated
 * real classes, computes school & class/section metrics, sorts rolls numerically across
 * page boundaries, and surfaces query errors cleanly.
 */
export default async function StudentsPage({ searchParams }: StudentsPageProps) {
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();

  const searchTerm = sanitizeSearchTerm(sp.q ?? sp.search ?? "");
  const genderFilter = normalizeGenderFilter(sp.gender);
  const residenceFilter = normalizeResidenceFilter(sp.residence);
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [classesRes, sectionsRes, countsRes, schoolInfoRes, profileRes] =
    await Promise.all([
      supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
      supabase.from("sections").select(SECTION_COLUMNS).order("name"),
      fetchAllPages<StudentCountRow>((from, to) =>
        supabase
          .from("students")
          .select("class_id, section_id, gender, residence_type, uses_transport, phone")
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: StudentCountRow[] | null;
          error: PostgrestError | null;
        }>
      ),
      supabase
        .from("school_info")
        .select("name, current_academic_year")
        .limit(1)
        .maybeSingle(),
      sp.studentId && isUuid(sp.studentId)
        ? supabase
            .from("students")
            .select(STUDENT_COLUMNS)
            .eq("id", sp.studentId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

  const errors: string[] = [];
  if (classesRes.error) errors.push(`Classes: ${classesRes.error.message}`);
  if (sectionsRes.error) errors.push(`Sections: ${sectionsRes.error.message}`);
  if (countsRes.error) errors.push(`Roster counts: ${countsRes.error.message}`);

  const allStudentRows = countsRes.data ?? [];
  const classCountMap = new Map<string, number>();
  const sectionCountMap = new Map<string, number>();

  let totalBoys = 0;
  let totalGirls = 0;
  let totalUnspecified = 0;
  const activeSectionIds = new Set<string>();

  for (const row of allStudentRows) {
    if (row.class_id) {
      classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
    }
    if (row.section_id) {
      sectionCountMap.set(
        row.section_id,
        (sectionCountMap.get(row.section_id) ?? 0) + 1
      );
      activeSectionIds.add(row.section_id);
    }
    const g = normalizeGenderCategory(row.gender);
    if (g === "male") totalBoys += 1;
    else if (g === "female") totalGirls += 1;
    else totalUnspecified += 1;
  }

  const rawClasses = (classesRes.data ?? []) as Class[];
  const classes = filterDisplayClasses(rawClasses, classCountMap);
  const allSections = (sectionsRes.data ?? []) as Section[];

  const defaultClass =
    classes.find((c) => (classCountMap.get(c.id) ?? 0) > 0) ?? classes[0] ?? null;

  const selectedClass = sp.classId
    ? classes.find((c) => c.id === sp.classId) ??
      rawClasses.find((c) => c.id === sp.classId) ??
      defaultClass
    : defaultClass;

  const sections = selectedClass
    ? allSections
        .filter((s) => s.class_id === selectedClass.id)
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  // Default to "all" sections so classes with single or split sections always show students immediately
  const selectedSectionId =
    sp.sectionId && sp.sectionId !== "all" && sections.some((s) => s.id === sp.sectionId)
      ? sp.sectionId
      : "all";

  const schoolStats: StudentSchoolStats = {
    totalStudents: allStudentRows.length,
    boys: totalBoys,
    girls: totalGirls,
    unspecifiedGender: totalUnspecified,
    activeClassCount: classes.filter((c) => (classCountMap.get(c.id) ?? 0) > 0).length || classes.length,
    activeSectionCount: activeSectionIds.size || allSections.length,
  };

  const scopeRows = selectedClass
    ? allStudentRows.filter(
        (row) =>
          row.class_id === selectedClass.id &&
          (selectedSectionId === "all" || row.section_id === selectedSectionId)
      )
    : [];

  const scopeStats: StudentScopeStats = {
    total: scopeRows.length,
    boys: 0,
    girls: 0,
    residential: 0,
    nonResidential: 0,
    dayCare: 0,
    transportCount: 0,
    withPhone: 0,
  };

  for (const row of scopeRows) {
    const g = normalizeGenderCategory(row.gender);
    if (g === "male") scopeStats.boys += 1;
    else if (g === "female") scopeStats.girls += 1;

    const r = normalizeResidenceCategory(row.residence_type);
    if (r === "residential") scopeStats.residential += 1;
    else if (r === "day_care") scopeStats.dayCare += 1;
    else scopeStats.nonResidential += 1;

    if (row.uses_transport) scopeStats.transportCount += 1;
    if (row.phone && row.phone.trim().length > 0) scopeStats.withPhone += 1;
  }

  let students: Student[] = [];
  let totalCount = 0;
  let currentPage = requestedPage;

  if (selectedClass) {
    const runStudentQuery = (selectCols: string) =>
      fetchAllPages<Student>((from, to) => {
        let q = supabase
          .from("students")
          .select(selectCols)
          .eq("class_id", selectedClass.id);

        if (selectedSectionId !== "all") {
          q = q.eq("section_id", selectedSectionId);
        }

        if (genderFilter === "male") {
          q = q.ilike("gender", "Male");
        } else if (genderFilter === "female") {
          q = q.ilike("gender", "Female");
        }

        if (residenceFilter === "transport") {
          q = q.eq("uses_transport", true);
        } else if (residenceFilter === "residential") {
          q = q.eq("residence_type", "residential");
        } else if (residenceFilter === "day_care") {
          q = q.eq("residence_type", "day_care");
        } else if (residenceFilter === "non_residential") {
          q = q.or("residence_type.eq.non_residential,residence_type.is.null");
        }

        if (searchTerm) {
          const pat = buildLikePattern(searchTerm);
          q = q.or(
            `name.ilike.${pat},roll.ilike.${pat},student_id.ilike.${pat},phone.ilike.${pat}`
          );
        }

        return q.order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{
          data: Student[] | null;
          error: PostgrestError | null;
        }>;
      });

    let buildStudentsRes = await runStudentQuery(STUDENT_EXTENDED_COLUMNS);
    if (buildStudentsRes.error && isMissingColumnError(buildStudentsRes.error)) {
      buildStudentsRes = await runStudentQuery(STUDENT_COLUMNS);
    }

    if (buildStudentsRes.error) {
      errors.push(`Students: ${buildStudentsRes.error.message}`);
    } else {
      const sorted = (buildStudentsRes.data ?? []).sort((a, b) =>
        compareStudentRoll(a.roll, b.roll)
      );
      totalCount = sorted.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
      if (currentPage > totalPages) {
        currentPage = totalPages;
      }
      const start = (currentPage - 1) * PAGE_SIZE;
      students = sorted.slice(start, start + PAGE_SIZE);
    }
  }

  const classCounts: Record<string, number> = {};
  classCountMap.forEach((v, k) => {
    classCounts[k] = v;
  });

  const sectionCounts: Record<string, number> = {};
  sectionCountMap.forEach((v, k) => {
    sectionCounts[k] = v;
  });

  const schoolMeta: StudentSchoolMeta = {
    name: schoolInfoRes.data?.name ?? null,
    current_academic_year: schoolInfoRes.data?.current_academic_year ?? null,
  };

  if (errors.length > 0) {
    console.error("[StudentsPage] Query issues:", errors.join(" | "));
  }

  return (
    <StudentsView
      classes={classes}
      sections={sections}
      allSections={allSections}
      classCounts={classCounts}
      sectionCounts={sectionCounts}
      selectedClassId={selectedClass?.id ?? ""}
      selectedSectionId={selectedSectionId}
      searchQuery={searchTerm}
      genderFilter={genderFilter}
      residenceFilter={residenceFilter}
      page={currentPage}
      pageSize={PAGE_SIZE}
      totalCount={totalCount}
      students={students}
      schoolInfo={schoolMeta}
      schoolStats={schoolStats}
      scopeStats={scopeStats}
      initialProfileStudentId={
        sp.studentId && profileRes.data ? sp.studentId : null
      }
      loadError={errors.length > 0 ? errors.join(" • ") : null}
    />
  );
}

import type { Metadata } from "next";
import type { PostgrestError } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { getAssignedClasses } from "@/lib/api-auth";
import { getAuthenticatedUserRoleContext } from "@/lib/supabase/user-context";
import {
  CLASS_COLUMNS,
  SECTION_COLUMNS,
  STUDENT_COLUMNS,
  STUDENT_EXTENDED_COLUMNS,
  STUDENT_WITH_STATUS_COLUMNS,
} from "@/lib/supabase/select-columns";
import {
  compareStudentRoll,
  filterDisplayClasses,
} from "@/lib/class-normalization";
import { cleanSearchQuery } from "@/lib/search-utils";
import {
  normalizeStudentStatus,
  normalizeStudentStatusFilter,
} from "@/lib/students/status";
import { isUuid } from "@/lib/validation";
import type { Class, Section, Student } from "@/lib/database.types";
import { StudentsView } from "./_components/students-view";
import type {
  StudentGenderFilter,
  StudentResidenceFilter,
  StudentSchoolMeta,
  StudentSchoolStats,
  StudentScopeStats,
  StudentStatusCounts,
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
    status?: string;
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
  roll: string | null;
  gender: string | null;
  residence_type: string | null;
  uses_transport: boolean | null;
  phone: string | null;
  status?: string | null;
}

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

function normalizeGenderCategory(
  raw?: string | null,
  sectionName?: string | null
): "male" | "female" | "other" {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "male" || val === "boy" || val === "boys") return "male";
  if (val === "female" || val === "girl" || val === "girls") return "female";
  if (val === "other") return "other";
  const sec = (sectionName ?? "").trim().toLowerCase();
  if (sec.includes("boy")) return "male";
  if (sec.includes("girl")) return "female";
  return "other";
}

function normalizeResidenceCategory(
  raw?: string | null
): "residential" | "day_care" | "non_residential" {
  if (raw === "residential" || raw === "day_care") return raw;
  return "non_residential";
}

function formatNextRoll(maxRoll: number): string {
  return String(maxRoll + 1).padStart(2, "0");
}

/**
 * Server-first student directory.
 * Supports Active / Inactive / Transferred / Graduated / All enrollment status views,
 * deduplicates empty seeded classes against populated real classes, computes school &
 * class/section metrics, suggests collision-free roll numbers across all pages, sorts
 * rolls numerically across page boundaries, and surfaces query errors cleanly.
 */
export default async function StudentsPage({
  searchParams,
}: StudentsPageProps) {
  const sp = await searchParams;
  const [supabase, ctx] = await Promise.all([
    createServerSupabaseClient(),
    getAuthenticatedUserRoleContext(),
  ]);
  const role = ctx.profile ? ctx.role : null;
  const isAdmin = role === "super_admin" || role === "admin";
  let assignedClassIds: Set<string> | null = null;
  let assignedSectionKeys: Set<string> | null = null;
  if (role === "class_teacher") {
    const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, ctx.userId);
    if (assignErr) {
      assignedClassIds = new Set();
      assignedSectionKeys = new Set();
    } else {
      assignedClassIds = new Set(assigned.map((a) => a.class_id));
      assignedSectionKeys = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    }
  } else if (!isAdmin) {
    assignedClassIds = new Set();
    assignedSectionKeys = new Set();
  }

  const searchTerm = sanitizeSearchTerm(sp.q ?? sp.search ?? "");
  const statusFilter = normalizeStudentStatusFilter(sp.status, "active");
  const genderFilter = normalizeGenderFilter(sp.gender);
  const residenceFilter = normalizeResidenceFilter(sp.residence);
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const requestedPage =
    Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const fetchCounts = (cols: string) =>
    fetchAllPages<StudentCountRow>((from, to) =>
      supabase
        .from("students")
        .select(cols)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: StudentCountRow[] | null;
        error: PostgrestError | null;
      }>
    );

  const runStudentQueryForClass = (
    targetClassId: string,
    targetSectionId: string,
    selectCols: string
  ) =>
    fetchAllPages<Student>((from, to) => {
      let q = supabase
        .from("students")
        .select(selectCols)
        .eq("class_id", targetClassId);

      if (targetSectionId !== "all") {
        q = q.eq("section_id", targetSectionId);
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

      return q
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: Student[] | null;
        error: PostgrestError | null;
      }>;
    });

  const rawPrefetchedClassId = sp.classId && isUuid(sp.classId) ? sp.classId : null;
  const prefetchedClassId =
    rawPrefetchedClassId && (!assignedClassIds || assignedClassIds.has(rawPrefetchedClassId))
      ? rawPrefetchedClassId
      : null;
  const rawPrefetchedSectionId =
    sp.sectionId && sp.sectionId !== "all" && isUuid(sp.sectionId)
      ? sp.sectionId
      : "all";
  const prefetchedSectionId =
    rawPrefetchedSectionId !== "all" &&
    prefetchedClassId &&
    (!assignedSectionKeys || assignedSectionKeys.has(`${prefetchedClassId}:${rawPrefetchedSectionId}`))
      ? rawPrefetchedSectionId
      : "all";

  const [
    classesRes,
    sectionsRes,
    initialCountsRes,
    schoolBranding,
    profileRes,
    prefetchedStudentsRes,
  ] = await Promise.all([
    supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
    supabase.from("sections").select(SECTION_COLUMNS).order("name"),
    fetchCounts(
      "class_id, section_id, roll, gender, residence_type, uses_transport, phone, status"
    ),
    getPublicSchoolBranding(),
    sp.studentId && isUuid(sp.studentId)
      ? supabase
          .from("students")
          .select(STUDENT_COLUMNS)
          .eq("id", sp.studentId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    prefetchedClassId
      ? runStudentQueryForClass(
          prefetchedClassId,
          prefetchedSectionId,
          STUDENT_EXTENDED_COLUMNS
        )
      : Promise.resolve(null),
  ]);

  let countsRes = initialCountsRes;
  if (countsRes.error && isMissingColumnError(countsRes.error)) {
    countsRes = await fetchCounts(
      "class_id, section_id, roll, gender, residence_type, uses_transport, phone"
    );
  }

  const errors: string[] = [];
  if (classesRes.error) errors.push(`Classes: ${classesRes.error.message}`);
  if (sectionsRes.error) errors.push(`Sections: ${sectionsRes.error.message}`);
  if (countsRes.error) errors.push(`Roster counts: ${countsRes.error.message}`);

  const allStudentRows = countsRes.data ?? [];
  const allClassCountMap = new Map<string, number>();
  const filteredClassCountMap = new Map<string, number>();
  const filteredSectionCountMap = new Map<string, number>();
  const activeClassIds = new Set<string>();
  const activeSectionIds = new Set<string>();

  let activeStudents = 0;
  let inactiveStudents = 0;
  let transferredStudents = 0;
  let graduatedStudents = 0;
  let activeBoys = 0;
  let activeGirls = 0;
  let activeUnspecified = 0;

  const rawAllSections = (sectionsRes.data ?? []) as Section[];
  const sectionNameById = new Map<string, string>();
  for (const sec of rawAllSections) {
    sectionNameById.set(sec.id, sec.name);
  }

  for (const row of allStudentRows) {
    const status = normalizeStudentStatus(row.status);
    if (status === "active") activeStudents += 1;
    else if (status === "inactive") inactiveStudents += 1;
    else if (status === "transferred") transferredStudents += 1;
    else if (status === "graduated") graduatedStudents += 1;

    if (row.class_id) {
      allClassCountMap.set(
        row.class_id,
        (allClassCountMap.get(row.class_id) ?? 0) + 1
      );
      if (status === "active") {
        activeClassIds.add(row.class_id);
      }
    }

    if (status === "active") {
      if (row.section_id) {
        activeSectionIds.add(row.section_id);
      }
      const g = normalizeGenderCategory(
        row.gender,
        row.section_id ? sectionNameById.get(row.section_id) : null
      );
      if (g === "male") activeBoys += 1;
      else if (g === "female") activeGirls += 1;
      else activeUnspecified += 1;
    }

    if (statusFilter === "all" || status === statusFilter) {
      if (row.class_id) {
        filteredClassCountMap.set(
          row.class_id,
          (filteredClassCountMap.get(row.class_id) ?? 0) + 1
        );
      }
      if (row.section_id) {
        filteredSectionCountMap.set(
          row.section_id,
          (filteredSectionCountMap.get(row.section_id) ?? 0) + 1
        );
      }
    }
  }

  const rawClasses = (classesRes.data ?? []) as Class[];
  const scopedRawClasses = assignedClassIds
    ? rawClasses.filter((c) => assignedClassIds!.has(c.id))
    : rawClasses;
  const classes = filterDisplayClasses(scopedRawClasses, allClassCountMap);
  const allSections = assignedSectionKeys
    ? rawAllSections.filter((s) => assignedSectionKeys!.has(`${s.class_id}:${s.id}`))
    : rawAllSections;

  const defaultClass =
    classes.find((c) => (filteredClassCountMap.get(c.id) ?? 0) > 0) ??
    classes.find((c) => (allClassCountMap.get(c.id) ?? 0) > 0) ??
    classes[0] ??
    null;

  const selectedClass = sp.classId
    ? classes.find((c) => c.id === sp.classId) ??
      (assignedClassIds ? null : rawClasses.find((c) => c.id === sp.classId)) ??
      defaultClass
    : defaultClass;

  const sections = selectedClass
    ? allSections
        .filter((s) => s.class_id === selectedClass.id)
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];

  const selectedSectionId =
    sp.sectionId &&
    sp.sectionId !== "all" &&
    sections.some((s) => s.id === sp.sectionId)
      ? sp.sectionId
      : "all";

  const schoolStats: StudentSchoolStats = {
    totalStudents: allStudentRows.length,
    activeStudents,
    inactiveStudents,
    transferredStudents,
    graduatedStudents,
    boys: activeBoys,
    girls: activeGirls,
    unspecifiedGender: activeUnspecified,
    activeClassCount: activeClassIds.size || classes.length,
    activeSectionCount: activeSectionIds.size || allSections.length,
  };

  // Compute collision-free next roll per section in the selected class (across all statuses & pages)
  const maxRollBySection = new Map<string, number>();
  let maxClassRoll = 0;
  const classAllStatusRows = selectedClass
    ? allStudentRows.filter((row) => row.class_id === selectedClass.id)
    : [];

  for (const row of classAllStatusRows) {
    const num = Number.parseInt(String(row.roll ?? ""), 10);
    if (Number.isFinite(num) && num > 0) {
      if (num > maxClassRoll) maxClassRoll = num;
      if (row.section_id) {
        const prev = maxRollBySection.get(row.section_id) ?? 0;
        if (num > prev) maxRollBySection.set(row.section_id, num);
      }
    }
  }

  const nextRollBySection: Record<string, string> = {
    all: formatNextRoll(maxClassRoll),
  };
  for (const sec of sections) {
    nextRollBySection[sec.id] = formatNextRoll(
      maxRollBySection.get(sec.id) ?? 0
    );
  }

  const scopeAllStatusRows = classAllStatusRows.filter(
    (row) => selectedSectionId === "all" || row.section_id === selectedSectionId
  );

  const statusCounts: StudentStatusCounts = {
    all: scopeAllStatusRows.length,
    active: 0,
    inactive: 0,
    transferred: 0,
    graduated: 0,
  };

  for (const row of scopeAllStatusRows) {
    const st = normalizeStudentStatus(row.status);
    statusCounts[st] += 1;
  }

  const scopeRows = scopeAllStatusRows.filter(
    (row) =>
      statusFilter === "all" || normalizeStudentStatus(row.status) === statusFilter
  );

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
    const g = normalizeGenderCategory(
      row.gender,
      row.section_id ? sectionNameById.get(row.section_id) : null
    );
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
      runStudentQueryForClass(selectedClass.id, selectedSectionId, selectCols);

    const canReusePrefetch =
      prefetchedStudentsRes !== null &&
      prefetchedClassId === selectedClass.id &&
      prefetchedSectionId === selectedSectionId;

    let buildStudentsRes = canReusePrefetch
      ? prefetchedStudentsRes
      : await runStudentQuery(STUDENT_EXTENDED_COLUMNS);
    if (
      buildStudentsRes.error &&
      isMissingColumnError(buildStudentsRes.error)
    ) {
      buildStudentsRes = await runStudentQuery(STUDENT_WITH_STATUS_COLUMNS);
    }
    if (
      buildStudentsRes.error &&
      isMissingColumnError(buildStudentsRes.error)
    ) {
      buildStudentsRes = await runStudentQuery(STUDENT_COLUMNS);
    }

    if (buildStudentsRes.error) {
      errors.push(`Students: ${buildStudentsRes.error.message}`);
    } else {
      const loweredSearch = searchTerm.trim().toLowerCase();
      const filtered = (buildStudentsRes.data ?? []).filter((stu) => {
        if (
          statusFilter !== "all" &&
          normalizeStudentStatus(stu.status) !== statusFilter
        ) {
          return false;
        }
        if (genderFilter !== "all") {
          if (normalizeGenderCategory(stu.gender) !== genderFilter) {
            return false;
          }
        }
        if (loweredSearch) {
          const haystacks = [
            stu.name,
            stu.roll,
            stu.student_id,
            stu.phone,
            stu.father_name,
            stu.mother_name,
          ];
          const matched = haystacks.some((val) =>
            String(val ?? "")
              .toLowerCase()
              .includes(loweredSearch)
          );
          if (!matched) return false;
        }
        return true;
      });

      const sorted = filtered.sort((a, b) => compareStudentRoll(a.roll, b.roll));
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
  filteredClassCountMap.forEach((v, k) => {
    classCounts[k] = v;
  });

  const sectionCounts: Record<string, number> = {};
  filteredSectionCountMap.forEach((v, k) => {
    sectionCounts[k] = v;
  });

  const schoolMeta: StudentSchoolMeta = {
    name: schoolBranding.name ?? null,
    current_academic_year: schoolBranding.current_academic_year ?? null,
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
      statusCounts={statusCounts}
      nextRollBySection={nextRollBySection}
      selectedClassId={selectedClass?.id ?? ""}
      selectedSectionId={selectedSectionId}
      statusFilter={statusFilter}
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
      loadError={errors.length > 0 ? errors.join(" · ") : null}
    />
  );
}

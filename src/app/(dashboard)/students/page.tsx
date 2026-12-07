import type { Metadata } from "next";
import type { PostgrestError } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import {
  CLASS_COLUMNS,
  SECTION_COLUMNS,
  STUDENT_COLUMNS,
} from "@/lib/supabase/select-columns";
import {
  compareStudentRoll,
  filterDisplayClasses,
} from "@/lib/class-normalization";
import type { Class, Section, Student } from "@/lib/database.types";
import { StudentsView } from "./_components/students-view";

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
    studentId?: string;
  }>;
}

interface StudentCountRow {
  class_id: string;
  section_id: string | null;
}

/** Escapes user input before embedding into PostgREST `or(...)` filters. */
function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()"\\]/g, "").trim();
}

/**
 * Server-first student directory.
 * Supports "All Sections" mode, deduplicates empty seeded classes against populated
 * real classes, sorts rolls numerically across page boundaries, and surfaces errors.
 */
export default async function StudentsPage({ searchParams }: StudentsPageProps) {
  const sp = await searchParams;
  const supabase = await createServerSupabaseClient();

  const searchTerm = sanitizeSearchTerm(sp.q ?? "");
  const parsedPage = Number.parseInt(sp.page ?? "1", 10);
  const requestedPage = Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const [classesRes, sectionsRes, countsRes, profileRes] = await Promise.all([
    supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
    supabase.from("sections").select(SECTION_COLUMNS).order("name"),
    fetchAllPages<StudentCountRow>((from, to) =>
      supabase
        .from("students")
        .select("class_id, section_id")
        .range(from, to) as unknown as PromiseLike<{
        data: StudentCountRow[] | null;
        error: PostgrestError | null;
      }>
    ),
    sp.studentId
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

  const classCountMap = new Map<string, number>();
  const sectionCountMap = new Map<string, number>();
  for (const row of countsRes.data ?? []) {
    if (row.class_id) {
      classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
    }
    if (row.section_id) {
      sectionCountMap.set(
        row.section_id,
        (sectionCountMap.get(row.section_id) ?? 0) + 1
      );
    }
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

  // Default to "all" sections so classes like Six (Girls only) always show students immediately
  const selectedSectionId =
    sp.sectionId && sp.sectionId !== "all" && sections.some((s) => s.id === sp.sectionId)
      ? sp.sectionId
      : "all";

  let students: Student[] = [];
  let totalCount = 0;
  let currentPage = requestedPage;

  if (selectedClass) {
    const buildStudentsRes = await fetchAllPages<Student>((from, to) => {
      let q = supabase
        .from("students")
        .select(STUDENT_COLUMNS)
        .eq("class_id", selectedClass.id);

      if (selectedSectionId !== "all") {
        q = q.eq("section_id", selectedSectionId);
      }

      if (searchTerm) {
        q = q.or(
          `name.ilike.%${searchTerm}%,roll.ilike.%${searchTerm}%,student_id.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%`
        );
      }

      return q.order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{
        data: Student[] | null;
        error: PostgrestError | null;
      }>;
    });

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
      page={currentPage}
      pageSize={PAGE_SIZE}
      totalCount={totalCount}
      students={students}
      initialProfileStudentId={
        sp.studentId && profileRes.data ? sp.studentId : null
      }
      loadError={errors.length > 0 ? errors.join(" • ") : null}
    />
  );
}

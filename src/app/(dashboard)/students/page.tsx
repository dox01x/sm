import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
    CLASS_COLUMNS,
    SECTION_COLUMNS,
    STUDENT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Student } from "@/lib/database.types";
import { StudentsView } from "./_components/students-view";

export const revalidate = 0;

const STUDENTS_PAGE_SIZE = 25;

interface StudentsPageProps {
    searchParams: Promise<{
        classId?: string;
        sectionId?: string;
        page?: string;
        q?: string;
        studentId?: string;
    }>;
}

/** Escapes user input before embedding into PostgREST `or(...)` filters. */
function sanitizeSearchTerm(raw: string): string {
    return raw.replace(/[,()"\\]/g, "").trim();
}

/**
 * Server-first student directory.
 * All reads happen here (parallel master-data fetch + paginated roster query);
 * mutations go through Server Actions in @/features/students/actions.
 */
export default async function StudentsPage({ searchParams }: StudentsPageProps) {
    const sp = await searchParams;
    const supabase = await createServerSupabaseClient();

    const requestedPage = Number.parseInt(sp.page ?? "1", 10);
    const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const searchTerm = sanitizeSearchTerm(sp.q ?? "");

    const [classesRes, sectionsRes, profileRes] = await Promise.all([
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        supabase.from("sections").select(SECTION_COLUMNS).order("name"),
        sp.studentId
            ? supabase.from("students").select(STUDENT_COLUMNS).eq("id", sp.studentId).maybeSingle()
            : Promise.resolve({ data: null }),
    ]);

  const classes = (classesRes.data ?? []) as Class[];
  const allSections = (sectionsRes.data ?? []) as Section[];

  const needsSmartDefault = !sp.classId || !sp.sectionId;
  const enrollments = needsSmartDefault
    ? (((await supabase.from("students").select("class_id, section_id")).data ?? []) as {
        class_id: string | null;
        section_id: string | null;
      }[])
    : [];

  const defaultClass =
    classes.find((c) => enrollments.some((e) => e.class_id === c.id)) ?? classes[0] ?? null;
  const selectedClass = sp.classId
    ? classes.find((c) => c.id === sp.classId) ?? defaultClass
    : defaultClass;
  const sections = selectedClass
    ? allSections.filter((s) => s.class_id === selectedClass.id)
    : [];
  const defaultSection =
    sections.find((s) =>
      enrollments.some((e) => e.class_id === selectedClass?.id && e.section_id === s.id),
    ) ?? sections[0] ?? null;
  const selectedSection = sp.sectionId
    ? sections.find((s) => s.id === sp.sectionId) ?? defaultSection
    : defaultSection;

    let students: Student[] = [];
    let totalCount = 0;

    if (selectedClass && selectedSection) {
        let query = supabase
            .from("students")
            .select(STUDENT_COLUMNS, { count: "exact" })
            .eq("class_id", selectedClass.id)
            .eq("section_id", selectedSection.id);

        if (searchTerm) {
            query = query.or(
                `name.ilike.%${searchTerm}%,roll.ilike.%${searchTerm}%,student_id.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%`,
            );
        }

        const from = (page - 1) * STUDENTS_PAGE_SIZE;
        const { data, count } = await query
            .order("roll")
            .range(from, from + STUDENTS_PAGE_SIZE - 1);

        students = (data ?? []) as Student[];
        totalCount = count ?? 0;
    }

    return (
        <StudentsView
            classes={classes}
            sections={sections}
            allSections={allSections}
            selectedClassId={selectedClass?.id ?? ""}
            selectedSectionId={selectedSection?.id ?? ""}
            searchQuery={searchTerm}
            page={page}
            pageSize={STUDENTS_PAGE_SIZE}
            totalCount={totalCount}
            students={students}
            initialProfileStudentId={
                sp.studentId && profileRes.data ? sp.studentId : null
            }
        />
    );
}

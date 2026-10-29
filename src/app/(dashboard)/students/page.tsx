import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
    CLASS_COLUMNS,
    SECTION_COLUMNS,
    STUDENT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Student } from "@/lib/database.types";
import { StudentsView } from "./_components/students-view";

export const revalidate = 0;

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

    const searchTerm = sanitizeSearchTerm(sp.q ?? "");

    const [classesRes, sectionsRes, profileRes] = await Promise.all([
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        supabase.from("sections").select(SECTION_COLUMNS).order("name"),
        sp.studentId
            ? supabase.from("students").select(STUDENT_COLUMNS).eq("id", sp.studentId).maybeSingle()
            : Promise.resolve({ data: null }),
    ]);

    const classes = ((classesRes.data ?? []) as Class[]).sort((a, b) => {
        const aVal = typeof a.numeric_value === "number" ? a.numeric_value : 999;
        const bVal = typeof b.numeric_value === "number" ? b.numeric_value : 999;
        return aVal - bVal;
    });
    const allSections = (sectionsRes.data ?? []) as Section[];

    const defaultClass = classes[0] ?? null;
    const selectedClass = sp.classId
        ? classes.find((c) => c.id === sp.classId) ?? defaultClass
        : defaultClass;
    const sections = selectedClass
        ? allSections
            .filter((s) => s.class_id === selectedClass.id)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [];
    const defaultSection = sections[0] ?? null;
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

        const { data, count } = await query.limit(1000);

        const rawStudents = (data ?? []) as Student[];
        students = rawStudents.sort((a, b) => {
            const na = Number.parseInt(a.roll || "", 10);
            const nb = Number.parseInt(b.roll || "", 10);
            if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
            return (a.roll || "").localeCompare(b.roll || "", undefined, { numeric: true });
        });
        totalCount = count ?? students.length;
    }

    return (
        <StudentsView
            classes={classes}
            sections={sections}
            allSections={allSections}
            selectedClassId={selectedClass?.id ?? ""}
            selectedSectionId={selectedSection?.id ?? ""}
            searchQuery={searchTerm}
            page={1}
            pageSize={Math.max(totalCount, 1)}
            totalCount={totalCount}
            students={students}
            initialProfileStudentId={
                sp.studentId && profileRes.data ? sp.studentId : null
            }
        />
    );
}

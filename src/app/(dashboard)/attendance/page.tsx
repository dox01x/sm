import type { Metadata } from "next";
import type { PostgrestError } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { getDhakaYearMonth } from "@/lib/date-utils";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { getAssignedClasses } from "@/lib/api-auth";
import {
    CLASS_COLUMNS,
    SECTION_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section } from "@/lib/database.types";
import { AttendanceClient } from "./_components/attendance-client";

export const metadata: Metadata = {
    title: ROUTE_TERMINOLOGY["/attendance"].title,
};

export const revalidate = 0;

interface StudentCountRow {
    class_id: string;
    section_id: string | null;
}

/**
 * Server-first attendance workspace. Classes, sections, school academic year,
 * and paginated student counts are fetched on the server in parallel; empty
 * duplicate seeded classes are suppressed and the first populated class/section
 * are chosen as defaults.
 */
export default async function AttendancePage() {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    let assignedClassIds: Set<string> | null = null;
    let assignedSectionKeys: Set<string> | null = null;

    if (user) {
        const { data: profile } = await supabase
            .from("profiles")
            .select("role")
            .eq("id", user.id)
            .maybeSingle();
        if (profile?.role === "class_teacher") {
            const { data: assigned } = await getAssignedClasses(supabase, user.id);
            assignedClassIds = new Set(assigned.map((a) => a.class_id));
            assignedSectionKeys = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
        }
    }

    const [classesRes, sectionsRes, countsRes, schoolBranding] = await Promise.all([
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        supabase.from("sections").select(SECTION_COLUMNS).order("name"),
        fetchAllPages<StudentCountRow>((from, to) =>
            supabase
                .from("students")
                .select("class_id, section_id")
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                data: StudentCountRow[] | null;
                error: PostgrestError | null;
            }>
        ),
        getPublicSchoolBranding(),
    ]);

    const errors: string[] = [];
    if (classesRes.error) errors.push(`Classes: ${classesRes.error.message}`);
    if (sectionsRes.error) errors.push(`Sections: ${sectionsRes.error.message}`);
    if (countsRes.error) errors.push(`Roster counts: ${countsRes.error.message}`);

    if (errors.length > 0) {
        console.error("[AttendancePage] Query issues:", errors.join(" | "));
    }

    const classCountMap = new Map<string, number>();
    const sectionCountMap = new Map<string, number>();
    for (const row of countsRes.data ?? []) {
        if (row.class_id) {
            classCountMap.set(row.class_id, (classCountMap.get(row.class_id) ?? 0) + 1);
        }
        if (row.section_id) {
            sectionCountMap.set(row.section_id, (sectionCountMap.get(row.section_id) ?? 0) + 1);
        }
    }

    const rawClasses = (classesRes.data ?? []) as Class[];
    const scopedRawClasses = assignedClassIds
        ? rawClasses.filter((c) => assignedClassIds!.has(c.id))
        : rawClasses;
    const displayClasses = filterDisplayClasses(scopedRawClasses, classCountMap);
    const rawSections = (sectionsRes.data ?? []) as Section[];
    const allSections = assignedSectionKeys
        ? rawSections.filter((s) => assignedSectionKeys!.has(`${s.class_id}:${s.id}`))
        : rawSections;

    const firstPopulatedClass =
        displayClasses.find((c) => (classCountMap.get(c.id) ?? 0) > 0) ??
        displayClasses[0] ??
        null;

    const firstClassSections = firstPopulatedClass
        ? allSections.filter((s) => s.class_id === firstPopulatedClass.id)
        : [];
    const firstPopulatedSection =
        firstClassSections.find((s) => (sectionCountMap.get(s.id) ?? 0) > 0) ??
        firstClassSections[0] ??
        null;

    const classCounts: Record<string, number> = {};
    classCountMap.forEach((v, k) => {
        classCounts[k] = v;
    });

    const sectionCounts: Record<string, number> = {};
    sectionCountMap.forEach((v, k) => {
        sectionCounts[k] = v;
    });

    const academicYear =
        schoolBranding.current_academic_year?.trim() ||
        String(getDhakaYearMonth().year);

    return (
        <AttendanceClient
            classes={displayClasses}
            allSections={allSections}
            classCounts={classCounts}
            sectionCounts={sectionCounts}
            initialClassId={firstPopulatedClass?.id ?? null}
            initialSectionId={firstPopulatedSection?.id ?? null}
            academicYear={academicYear}
            loadError={errors.length > 0 ? errors.join(" • ") : null}
        />
    );
}

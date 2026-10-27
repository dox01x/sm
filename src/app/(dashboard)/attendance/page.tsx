import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
    CLASS_COLUMNS,
    SECTION_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section } from "@/lib/database.types";
import { AttendanceClient } from "./_components/attendance-client";

export const revalidate = 0;

/**
 * Server-first attendance workspace. Classes and sections are fetched on
 * the server in one parallel pass; the client shell only owns tab state,
 * filter selections and localStorage persistence.
 */
export default async function AttendancePage() {
    const supabase = await createServerSupabaseClient();

    const [classesRes, sectionsRes] = await Promise.all([
        supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
        supabase.from("sections").select(SECTION_COLUMNS).order("name"),
    ]);

    return (
        <AttendanceClient
            classes={(classesRes.data ?? []) as Class[]}
            allSections={(sectionsRes.data ?? []) as Section[]}
        />
    );
}

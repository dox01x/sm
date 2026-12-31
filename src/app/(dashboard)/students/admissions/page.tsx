import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { CLASS_COLUMNS, SECTION_COLUMNS } from "@/lib/supabase/select-columns";
import type { Class, Section } from "@/lib/database.types";
import { AdmissionsReviewClient } from "./_components/admissions-review-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/students/admissions"]?.title || "Online Admissions",
};

export const revalidate = 0;

export default async function OnlineAdmissionsPage() {
  await requirePageRole(["super_admin", "admin"], "/students/admissions");

  const supabase = await createServerSupabaseClient();
  const [classesRes, sectionsRes, branding] = await Promise.all([
    supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
    supabase.from("sections").select(SECTION_COLUMNS).order("name"),
    getPublicSchoolBranding(),
  ]);

  return (
    <AdmissionsReviewClient
      classes={(classesRes.data ?? []) as Class[]}
      sections={(sectionsRes.data ?? []) as Section[]}
      currentAcademicYear={branding?.current_academic_year || String(new Date().getFullYear())}
    />
  );
}

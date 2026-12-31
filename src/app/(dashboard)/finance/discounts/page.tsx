import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { compareStudentRoll } from "@/lib/class-normalization";
import { DiscountsClient } from "./_components/discounts-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/finance/discounts"]?.title || "Fee Discounts & Waivers",
};

export const revalidate = 0;

export default async function FeeDiscountsPage() {
  await requirePageRole(["super_admin", "admin", "accountant"], "/finance/discounts");

  const supabase = await createServerSupabaseClient();
  const [studentsRes, branding] = await Promise.all([
    supabase
      .from("students")
      .select("id, name, roll, student_id, classes(name), sections(name)")
      .order("name")
      .limit(1000),
    getPublicSchoolBranding(),
  ]);

  const students = (studentsRes.data ?? [])
    .map((s) => {
      const rec = s as unknown as {
        id: string;
        name: string;
        roll: string;
        student_id?: string | null;
        classes?: { name?: string } | null;
        sections?: { name?: string } | null;
      };
      return {
        id: rec.id,
        name: rec.name,
        roll: rec.roll,
        student_code: rec.student_id || "",
        class_name: rec.classes?.name || "",
        section_name: rec.sections?.name || "",
      };
    })
    .sort((a, b) => compareStudentRoll(a.roll, b.roll));

  return (
    <DiscountsClient
      students={students}
      currentAcademicYear={branding?.current_academic_year || String(new Date().getFullYear())}
    />
  );
}

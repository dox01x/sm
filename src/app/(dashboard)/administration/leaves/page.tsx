import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedUserRoleContext } from "@/lib/supabase/user-context";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { compareStudentRoll } from "@/lib/class-normalization";
import { sortByEnglishName } from "@/lib/utils";
import { LeavesManagementClient } from "./_components/leaves-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/administration/leaves"]?.title || "Leave & Proxy Management",
};

export const revalidate = 0;

export default async function LeavesManagementPage() {
  await requirePageRole(
    ["super_admin", "admin", "class_teacher", "subject_teacher"],
    "/administration/leaves"
  );

  const [supabase, ctx] = await Promise.all([
    createServerSupabaseClient(),
    getAuthenticatedUserRoleContext(),
  ]);

  const role = ctx.profile ? ctx.role : null;
  const isAdmin = role === "super_admin" || role === "admin";
  const canCreate = isAdmin || role === "class_teacher";

  const [teachersRes, staffsRes, studentsRes] = await Promise.all([
    isAdmin
      ? supabase.from("teachers").select("id, name, designation").order("name")
      : Promise.resolve({ data: [] }),
    isAdmin
      ? supabase.from("staffs").select("id, name, designation").order("name")
      : Promise.resolve({ data: [] }),
    supabase
      .from("students")
      .select("id, name, roll, classes(name), sections(name)")
      .order("name")
      .limit(500),
  ]);

  return (
    <LeavesManagementClient
      isAdmin={isAdmin}
      canCreate={canCreate}
      teachers={sortByEnglishName((teachersRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null }>)}
      staffs={sortByEnglishName((staffsRes.data ?? []) as Array<{ id: string; name: string; designation?: string | null }>)}
      students={
        (studentsRes.data ?? [])
          .map((s) => {
            const rec = s as unknown as {
              id: string;
              name: string;
              roll: string;
              classes?: { name?: string } | null;
              sections?: { name?: string } | null;
            };
            return {
              id: rec.id,
              name: rec.name,
              roll: rec.roll,
              class_name: rec.classes?.name || "",
              section_name: rec.sections?.name || "",
            };
          })
          .sort((a, b) => compareStudentRoll(a.roll, b.roll))
      }
    />
  );
}

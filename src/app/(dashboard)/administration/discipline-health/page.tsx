import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { DisciplineHealthClient } from "./_components/discipline-health-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/administration/discipline-health"]?.title || "Discipline & Health",
};

export const revalidate = 0;

export default async function DisciplineHealthPage() {
  await requirePageRole(
    ["super_admin", "admin", "class_teacher"],
    "/administration/discipline-health"
  );
  return <DisciplineHealthClient />;
}

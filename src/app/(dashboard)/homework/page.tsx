import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { HomeworkClient } from "./_components/homework-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/homework"]?.title || "Homework & Syllabus",
};

export const revalidate = 0;

export default async function HomeworkPage() {
  await requirePageRole(
    ["super_admin", "admin", "class_teacher", "subject_teacher"],
    "/homework"
  );
  return <HomeworkClient />;
}

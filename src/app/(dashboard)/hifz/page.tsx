import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { HifzTrackerClient } from "./_components/hifz-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/hifz"]?.title || "Hifz & Nazera Tracker",
};

export const revalidate = 0;

export default async function HifzPage() {
  await requirePageRole(
    ["super_admin", "admin", "class_teacher", "subject_teacher"],
    "/hifz"
  );
  return <HifzTrackerClient />;
}

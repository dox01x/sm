import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { LibraryClient } from "./_components/library-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/library"]?.title || "Library",
};

export const revalidate = 0;

export default async function LibraryPage() {
  await requirePageRole(["super_admin", "admin", "class_teacher"], "/library");
  return <LibraryClient />;
}

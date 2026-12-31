import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { HostelClient } from "./_components/hostel-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/hostel"]?.title || "Hostel & Boarding",
};

export const revalidate = 0;

export default async function HostelPage() {
  await requirePageRole(["super_admin", "admin", "accountant"], "/hostel");
  return <HostelClient />;
}

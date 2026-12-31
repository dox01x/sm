import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { TransportClient } from "./_components/transport-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/transport"]?.title || "Transport Management",
};

export const revalidate = 0;

export default async function TransportPage() {
  await requirePageRole(["super_admin", "admin", "accountant"], "/transport");
  return <TransportClient />;
}

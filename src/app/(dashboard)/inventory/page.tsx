import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { InventoryClient } from "./_components/inventory-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/inventory"]?.title || "Inventory & Store",
};

export const revalidate = 0;

export default async function InventoryPage() {
  await requirePageRole(["super_admin", "admin", "accountant"], "/inventory");
  return <InventoryClient />;
}

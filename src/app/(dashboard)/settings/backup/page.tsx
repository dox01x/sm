import type { Metadata } from "next";
import { requirePageRole } from "@/lib/api-auth";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { BackupClient } from "./_components/backup-client";

export const metadata: Metadata = {
  title: ROUTE_TERMINOLOGY["/settings/backup"]?.title || "Database Backup & Export",
};

export const revalidate = 0;

export default async function BackupPage() {
  await requirePageRole(["super_admin"], "/settings/backup");
  return <BackupClient />;
}

import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function StudentReportsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/reports/students");
  return <>{children}</>;
}

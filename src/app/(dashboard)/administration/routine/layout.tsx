import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function RoutineLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/administration/routine");
  return <>{children}</>;
}

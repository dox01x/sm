import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function RoutineSettingsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/administration/routine/settings");
  return <>{children}</>;
}

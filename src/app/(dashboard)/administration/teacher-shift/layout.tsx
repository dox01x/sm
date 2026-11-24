import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function TeacherShiftLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/administration/teacher-shift");
  return <>{children}</>;
}

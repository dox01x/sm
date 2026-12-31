import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function CalendarLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher", "accountant"],
    "/administration/calendar"
  );
  return <>{children}</>;
}

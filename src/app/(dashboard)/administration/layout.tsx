import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

// Child routes under /administration/* have distinct role policies (e.g. calendar is
// accessible to all staff roles, messages to class_teacher, exam-schedule to exam_controller).
// Each child segment enforces its own stricter layout/page role guard.
export default async function AdministrationLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher", "accountant"],
    "/administration"
  );
  return <>{children}</>;
}

import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function ResultsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"],
    "/results"
  );
  return <>{children}</>;
}

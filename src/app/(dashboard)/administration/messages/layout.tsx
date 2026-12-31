import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function MessagesLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "accountant", "exam_controller", "class_teacher", "subject_teacher"],
    "/administration/messages"
  );
  return <>{children}</>;
}

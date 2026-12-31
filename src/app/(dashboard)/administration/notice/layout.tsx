import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function NoticeLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "class_teacher", "subject_teacher"],
    "/administration/notice"
  );
  return <>{children}</>;
}

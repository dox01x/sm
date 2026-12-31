import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function StudentsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin", "class_teacher"], "/students");
  return <>{children}</>;
}

import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function AdministrationLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin", "exam_controller"], "/administration");
  return <>{children}</>;
}

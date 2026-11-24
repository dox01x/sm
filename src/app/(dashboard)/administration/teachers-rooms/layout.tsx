import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function TeachersRoomsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/administration/teachers-rooms");
  return <>{children}</>;
}

import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function TeachersLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/teachers");
  return <>{children}</>;
}

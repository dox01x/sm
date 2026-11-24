import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function UsersSettingsLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin"], "/settings/users");
  return <>{children}</>;
}

import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function PromotionLayout({ children }: { children: ReactNode }) {
  await requirePageRole(["super_admin", "admin"], "/promotion");
  return <>{children}</>;
}

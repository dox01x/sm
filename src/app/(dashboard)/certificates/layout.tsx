import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function CertificatesLayout({ children }: { children: ReactNode }) {
  await requirePageRole(
    ["super_admin", "admin", "exam_controller"],
    "/certificates"
  );
  return <>{children}</>;
}

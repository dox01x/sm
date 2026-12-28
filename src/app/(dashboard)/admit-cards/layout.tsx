import type { ReactNode } from "react";
import { requirePageRole } from "@/lib/api-auth";

export default async function AdmitCardsLayout({
  children,
}: {
  children: ReactNode;
}) {
  await requirePageRole(
    ["super_admin", "admin", "exam_controller", "accountant", "class_teacher"],
    "/admit-cards"
  );
  return <>{children}</>;
}

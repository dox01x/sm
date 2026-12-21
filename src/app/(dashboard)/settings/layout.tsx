import { requirePageRole } from "@/lib/api-auth";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageRole(["super_admin", "admin"], "/settings");
  return <>{children}</>;
}

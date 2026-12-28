import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  PORTAL_SESSION_COOKIE,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { PortalWorkspace } from "./_components/portal-workspace";

export const dynamic = "force-dynamic";

export default async function StudentPortalDashboard() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PORTAL_SESSION_COOKIE)?.value;
  let payload: ReturnType<typeof verifyPortalSessionPayload> = null;
  try {
    payload = verifyPortalSessionPayload(rawToken);
  } catch {
    payload = null;
  }

  if (!payload) {
    redirect("/portal/login");
  }

  return <PortalWorkspace />;
}

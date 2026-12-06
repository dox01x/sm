import type { Metadata } from "next";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicNotices } from "@/lib/supabase/public-notices";
import { InstitutionalGateway } from "@/components/landing/institutional-gateway";

export const metadata: Metadata = {
  title: "Institutional Portal & ERP",
};

export const dynamic = "force-dynamic";

const AUTH_DISABLED =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DISABLED === "true";

export default async function HomePage() {
  const [branding, publicNotices] = await Promise.all([
    getPublicSchoolBranding(),
    getPublicNotices(5),
  ]);

  let isStaffSignedIn = AUTH_DISABLED;
  if (
    !isStaffSignedIn &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    try {
      const cookieStore = await cookies();
      const hasSupabaseSessionCookie = cookieStore
        .getAll()
        .some((c) => c.name.startsWith("sb-"));
      if (hasSupabaseSessionCookie) {
        const supabase = await createServerSupabaseClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        isStaffSignedIn = Boolean(user);
      }
    } catch {
      isStaffSignedIn = false;
    }
  }

  return (
    <InstitutionalGateway
      branding={branding}
      publicNotices={publicNotices}
      isStaffSignedIn={isStaffSignedIn}
    />
  );
}

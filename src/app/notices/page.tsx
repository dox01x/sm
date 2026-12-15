import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicNotices } from "@/lib/supabase/public-notices";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { PublicNoticesPageClient } from "@/components/landing/public-notices-page";

export const metadata: Metadata = {
  title: "Official Notice Board",
  description: "Public announcements and official circulars from Basurhat Model Madrasah.",
};

export const dynamic = "force-dynamic";

export default async function PublicNoticesPage() {
  const [branding, notices, isStaffSignedIn] = await Promise.all([
    getPublicSchoolBranding(),
    getPublicNotices(50),
    getPublicStaffSignedIn(),
  ]);

  return (
    <PublicNoticesPageClient
      branding={branding}
      notices={notices}
      isStaffSignedIn={isStaffSignedIn}
    />
  );
}

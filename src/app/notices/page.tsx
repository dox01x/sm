import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicNotices } from "@/lib/supabase/public-notices";
import { PublicNoticesPageClient } from "@/components/landing/public-notices-page";

export const metadata: Metadata = {
  title: "Official Notice Board",
  description: "Public announcements and official circulars from Basurhat Model Madrasah.",
};

export const dynamic = "force-dynamic";

export default async function PublicNoticesPage() {
  const [branding, notices] = await Promise.all([
    getPublicSchoolBranding(),
    getPublicNotices(50),
  ]);

  return <PublicNoticesPageClient branding={branding} notices={notices} />;
}

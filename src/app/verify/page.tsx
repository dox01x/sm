import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { VerifyPageClient } from "@/components/landing/verify-page-client";

export const metadata: Metadata = {
  title: "Document Verification Registry",
  description:
    "Verify official transfer certificates, marksheets, tuition fee receipts, and salary payslips issued by Basurhat Model Madrasah.",
};

export const dynamic = "force-dynamic";

export default async function VerifyIndexPage() {
  const [branding, isStaffSignedIn] = await Promise.all([
    getPublicSchoolBranding(),
    getPublicStaffSignedIn(),
  ]);
  return <VerifyPageClient branding={branding} isStaffSignedIn={isStaffSignedIn} />;
}

import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { VerifyPageClient } from "@/components/landing/verify-page-client";

export const metadata: Metadata = {
  title: "Document Verification Registry",
  description:
    "Verify official transfer certificates, marksheets, tuition fee receipts, and salary payslips issued by Basurhat Model Madrasah.",
};

export const dynamic = "force-dynamic";

export default async function VerifyIndexPage() {
  const branding = await getPublicSchoolBranding();
  return <VerifyPageClient branding={branding} />;
}

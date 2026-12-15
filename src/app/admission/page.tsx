import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { ADMISSION_PROGRAMMES, type AdmissionProgramme } from "@/lib/admission";
import { PublicAdmissionPage } from "@/components/landing/public-admission-page";

export const metadata: Metadata = {
  title: "Online Admission",
  description:
    "Submit an online admission application for Basurhat Model Madrasah in Basurhat, Companiganj, Noakhali.",
};

export const dynamic = "force-dynamic";

export default async function AdmissionPage({
  searchParams,
}: {
  searchParams: Promise<{ programme?: string }>;
}) {
  const [branding, resolvedSearchParams, isStaffSignedIn] = await Promise.all([
    getPublicSchoolBranding(),
    searchParams,
    getPublicStaffSignedIn(),
  ]);

  const rawProgramme = (resolvedSearchParams.programme ?? "").trim();
  const initialProgramme = (ADMISSION_PROGRAMMES as readonly string[]).includes(
    rawProgramme
  )
    ? (rawProgramme as AdmissionProgramme)
    : undefined;

  return (
    <PublicAdmissionPage
      branding={branding}
      isStaffSignedIn={isStaffSignedIn}
      initialProgramme={initialProgramme}
    />
  );
}

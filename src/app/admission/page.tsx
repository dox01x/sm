import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicHomepageReferenceData } from "@/lib/supabase/public-homepage";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { ADMISSION_PROGRAMMES, type AdmissionProgramme } from "@/lib/admission";
import { PublicAdmissionPage } from "@/components/landing/public-admission-page";
import { formatInstitutionName } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicSchoolBranding();
  const schoolName = formatInstitutionName(branding.name, "");
  const address = branding.address?.trim() || "";
  return {
    title: "Online Admission",
    description: schoolName
      ? `Submit an online admission application for ${schoolName}${address ? ` (${address})` : ""}.`
      : "Submit an online admission application.",
  };
}

export default async function AdmissionPage({
  searchParams,
}: {
  searchParams: Promise<{ programme?: string }>;
}) {
  const [branding, homepageRef, resolvedSearchParams, isStaffSignedIn] =
    await Promise.all([
      getPublicSchoolBranding(),
      getPublicHomepageReferenceData(),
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
      workingDays={homepageRef.workingDays}
      isStaffSignedIn={isStaffSignedIn}
      initialProgramme={initialProgramme}
    />
  );
}

import type { Metadata } from "next";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicNotices } from "@/lib/supabase/public-notices";
import { getPublicHomepageReferenceData } from "@/lib/supabase/public-homepage";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { formatInstitutionName, sanitizeInstitutionalPhone } from "@/lib/utils";
import { getDhakaYear } from "@/lib/date-utils";
import { InstitutionalGateway } from "@/components/landing/institutional-gateway";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicSchoolBranding();
  const schoolName = formatInstitutionName(branding.name, "");
  const suffix = "Academic Portal & Campus Office";
  const absoluteTitle = schoolName ? `${schoolName} — ${suffix}` : suffix;

  return {
    title: {
      absolute: absoluteTitle,
    },
  };
}

export default async function HomePage() {
  const [branding, publicNotices, homepageRef, isStaffSignedIn] =
    await Promise.all([
      getPublicSchoolBranding(),
      getPublicNotices(5),
      getPublicHomepageReferenceData(),
      getPublicStaffSignedIn(),
    ]);

  const currentYear = getDhakaYear();

  const schoolName = formatInstitutionName(branding.name, "");
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const address = branding.address?.trim() || "";

  const orgJsonLd = schoolName
    ? {
        "@context": "https://schema.org",
        "@type": "EducationalOrganization",
        name: schoolName,
        ...(address
          ? {
              address: {
                "@type": "PostalAddress",
                streetAddress: address,
              },
            }
          : {}),
        ...(safePhone ? { telephone: safePhone } : {}),
        ...(branding.email?.trim() ? { email: branding.email.trim() } : {}),
        ...(branding.established_year?.trim()
          ? {
              foundingDate: branding.established_year
                .trim()
                .replace(/^est\.?\s*/i, ""),
            }
          : {}),
      }
    : null;

  const safeOrgJsonLd = orgJsonLd
    ? JSON.stringify(orgJsonLd)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029")
    : null;

  return (
    <>
      {safeOrgJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeOrgJsonLd }}
        />
      )}
      <InstitutionalGateway
        branding={branding}
        publicNotices={publicNotices}
        gradingScale={homepageRef.gradingScale}
        workingDays={homepageRef.workingDays}
        isStaffSignedIn={isStaffSignedIn}
        currentYear={currentYear}
      />
    </>
  );
}

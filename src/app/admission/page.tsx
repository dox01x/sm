import type { Metadata } from "next";
import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isDevAuthDisabled } from "@/lib/api-auth";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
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
  const [branding, resolvedSearchParams] = await Promise.all([
    getPublicSchoolBranding(),
    searchParams,
  ]);

  const rawProgramme = (resolvedSearchParams.programme ?? "").trim();
  const initialProgramme = (ADMISSION_PROGRAMMES as readonly string[]).includes(
    rawProgramme
  )
    ? (rawProgramme as AdmissionProgramme)
    : undefined;

  let isStaffSignedIn = isDevAuthDisabled();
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
    <PublicAdmissionPage
      branding={branding}
      isStaffSignedIn={isStaffSignedIn}
      initialProgramme={initialProgramme}
    />
  );
}

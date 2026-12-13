import type { Metadata } from "next";
import { Suspense } from "react";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import {
  AuthPageFallback,
  StaffLoginForm,
} from "@/components/auth/interactive-auth-shell";

export const metadata: Metadata = {
  title: "Staff Sign In",
};

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const branding = await getPublicSchoolBranding();

  return (
    <Suspense fallback={<AuthPageFallback />}>
      <StaffLoginForm branding={branding} />
    </Suspense>
  );
}

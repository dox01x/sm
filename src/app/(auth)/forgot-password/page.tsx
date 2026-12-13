import type { Metadata } from "next";
import { Suspense } from "react";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import {
  AuthPageFallback,
  ForgotPasswordShell,
} from "@/components/auth/interactive-auth-shell";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage() {
  const branding = await getPublicSchoolBranding();

  return (
    <Suspense fallback={<AuthPageFallback />}>
      <ForgotPasswordShell branding={branding} />
    </Suspense>
  );
}

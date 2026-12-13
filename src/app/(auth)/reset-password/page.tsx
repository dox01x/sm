import type { Metadata } from "next";
import { Suspense } from "react";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import {
  AuthPageFallback,
  ResetPasswordShell,
} from "@/components/auth/interactive-auth-shell";

export const metadata: Metadata = {
  title: "Reset Password",
};

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const branding = await getPublicSchoolBranding();

  return (
    <Suspense fallback={<AuthPageFallback />}>
      <ResetPasswordShell branding={branding} />
    </Suspense>
  );
}

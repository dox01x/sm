import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isDevAuthDisabled } from "@/lib/api-auth";

const ALLOWED_FINANCE_ROLES = new Set(["super_admin", "admin", "accountant"]);

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  if (!isDevAuthDisabled()) {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      redirect("/login?next=/finance");
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const role = profile?.role;
    if (!role || !ALLOWED_FINANCE_ROLES.has(role)) {
      redirect("/dashboard?access=denied");
    }
  }

  return <>{children}</>;
}

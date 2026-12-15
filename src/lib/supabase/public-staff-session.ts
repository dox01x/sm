import { cookies } from "next/headers";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isDevAuthDisabled } from "@/lib/api-auth";

/**
 * Checks whether a staff member currently has an active Supabase session cookie
 * (or dev auth bypass) so public route chrome can show "Dashboard" vs "Staff Sign In".
 */
export async function getPublicStaffSignedIn(): Promise<boolean> {
  if (isDevAuthDisabled()) {
    return true;
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return false;
  }

  try {
    const cookieStore = await cookies();
    const hasSupabaseSessionCookie = cookieStore
      .getAll()
      .some((c) => c.name.startsWith("sb-"));
    if (!hasSupabaseSessionCookie) {
      return false;
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

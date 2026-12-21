import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Create a Supabase admin client using the service_role key.
 * ONLY use this server-side — never expose service_role key to the browser.
 * Used for: creating users, deleting users, managing auth, and server-side
 * writes to RLS-locked system tables after explicit authorization checks.
 */
export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY. Add it to .env.local from Supabase Dashboard → Settings → API."
    );
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Returns a service_role admin client when configured, falling back to the
 * provided client only when SUPABASE_SERVICE_ROLE_KEY is unavailable (e.g.,
 * isolated unit tests with mock clients).
 */
export function tryCreateAdminClient(
  fallback: SupabaseClient<Database>
): SupabaseClient<Database> {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createAdminClient();
  }
  return fallback;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

export interface FinanceAuditEntry {
  actor_id?: string | null;
  actor_name?: string | null;
  action: string;
  target_table: string;
  target_id?: string | null;
  details?: Record<string, unknown> | null;
}

const SYNTHETIC_DEV_USER_ID = "00000000-0000-0000-0000-000000000000";

/**
 * Writes an entry to `finance_audit_logs` using the server-side admin client so
 * browser/authenticated RLS restrictions on direct INSERT never drop server-verified
 * audit entries. Falls back to the provided client when SUPABASE_SERVICE_ROLE_KEY
 * is not configured (e.g., local test harnesses).
 */
export async function writeFinanceAuditLog(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fallbackSupabase: SupabaseClient<any>,
  entry: FinanceAuditEntry,
  contextTag = "finance"
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let client: SupabaseClient<any> = fallbackSupabase;
  try {
    client = createAdminClient();
  } catch {
    client = fallbackSupabase;
  }

  const normalizedActorId =
    entry.actor_id && entry.actor_id !== SYNTHETIC_DEV_USER_ID ? entry.actor_id : null;

  try {
    const { error } = await client.from("finance_audit_logs").insert({
      actor_id: normalizedActorId,
      actor_name: entry.actor_name ?? null,
      action: entry.action,
      target_table: entry.target_table,
      target_id: entry.target_id ?? null,
      details: entry.details ?? null,
    });

    if (error) {
      console.warn(`[${contextTag}] finance_audit_logs insert warning:`, error.message);
    }
  } catch (err: unknown) {
    console.warn(`[${contextTag}] finance_audit_logs insert exception:`, err);
  }
}

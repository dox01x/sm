import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

const ALLOWED_KEYS = ["biometric", "sms", "smtp", "payment_gateways", "id_card_themes", "storage"] as const;
const SECRET_MASK = "••••••••";
const SECRET_FIELD_RE = /(secret|password|token|api_key|apikey|private_key|pass)$/i;

const saveSchema = z.object({
  key: z.enum(ALLOWED_KEYS),
  config: z.record(z.string().max(80), z.unknown()).refine(
    (obj) => Buffer.byteLength(JSON.stringify(obj), "utf8") <= 32_768,
    { message: "Integration configuration payload is too large" }
  ),
});

function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_FIELD_RE.test(k) && typeof v === "string" && v.trim().length > 0) {
        out[k] = SECRET_MASK;
      } else {
        out[k] = maskSecrets(v);
      }
    }
    return out;
  }
  return value;
}

function mergePreservedSecrets(incoming: unknown, existing: unknown): unknown {
  if (Array.isArray(incoming)) return incoming;
  if (incoming && typeof incoming === "object") {
    const prevObj = existing && typeof existing === "object" && !Array.isArray(existing)
      ? (existing as Record<string, unknown>)
      : {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
      if (SECRET_FIELD_RE.test(k) && typeof v === "string" && (v === SECRET_MASK || v.trim() === "")) {
        out[k] = typeof prevObj[k] === "string" ? prevObj[k] : "";
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        out[k] = mergePreservedSecrets(v, prevObj[k]);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return incoming;
}

function validateUrlsSafe(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const err = validateUrlsSafe(item);
      if (err) return err;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (/url$/i.test(k) && typeof v === "string" && v.trim().length > 0) {
        try {
          const parsed = new URL(v.trim());
          if (parsed.protocol !== "https:") {
            return `Field "${k}" must use https://`;
          }
          const host = parsed.hostname.toLowerCase();
          if (
            host === "localhost" ||
            host === "127.0.0.1" ||
            host === "::1" ||
            host.startsWith("10.") ||
            host.startsWith("192.168.") ||
            host.startsWith("169.254.")
          ) {
            return `Field "${k}" cannot target private or loopback addresses`;
          }
        } catch {
          return `Field "${k}" must be a valid HTTPS URL`;
        }
      } else if (v && typeof v === "object") {
        const err = validateUrlsSafe(v);
        if (err) return err;
      }
    }
  }
  return null;
}

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const key = url.searchParams.get("key") || "";
  if (key && !(ALLOWED_KEYS as readonly string[]).includes(key)) {
    return NextResponse.json({ error: "Invalid integration key" }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  let q = db.from("integration_settings").select("*");
  if (key) q = q.eq("key", key);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to load integration settings") }, { status: 500 });

  const masked = ((data ?? []) as Array<{ key: string; config: unknown; [k: string]: unknown }>).map((row) => ({
    ...row,
    config: maskSecrets(row.config),
  }));

  if (key) {
    return NextResponse.json({ success: true, setting: masked[0] ?? null });
  }
  return NextResponse.json({ success: true, settings: masked });
}

export async function PUT(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const parsed = saveSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid integration setting payload" }, { status: 400 });
  }

  const urlError = validateUrlsSafe(parsed.data.config);
  if (urlError) {
    return NextResponse.json({ error: urlError }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const { data: existingRow } = await db
    .from("integration_settings")
    .select("config")
    .eq("key", parsed.data.key)
    .maybeSingle();

  const mergedConfig = mergePreservedSecrets(parsed.data.config, existingRow?.config);

  const { data, error } = await db
    .from("integration_settings")
    .upsert(
      {
        key: parsed.data.key,
        config: mergedConfig,
        updated_by: auth.synthetic ? null : auth.user.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" }
    )
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: sanitizeApiError(error, "Failed to save integration setting") }, { status: 500 });

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "UPDATE",
    p_module: "settings",
    p_target_table: "integration_settings",
    p_target_id: parsed.data.key,
    p_summary: `Updated "${parsed.data.key}" integration settings.`,
  } as never);

  return NextResponse.json({
    success: true,
    setting: data ? { ...data, config: maskSecrets(data.config) } : null,
  });
}

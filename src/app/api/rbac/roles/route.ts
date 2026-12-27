import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LOCKED_SYSTEM_ROLES, slugifyRoleName } from "@/lib/rbac";
import { DYNAMIC_PERMISSION_MODULES } from "@/lib/rbac/permissions-map";

export const dynamic = "force-dynamic";

const ALLOWED_MODULE_KEYS = new Set(DYNAMIC_PERMISSION_MODULES.map((m) => m.moduleKey));
const RESTRICTED_PRIVILEGED_MODULES = new Set(["users", "roles"]);

const permItemSchema = z.object({
  module_key: z.string().trim().refine((k) => ALLOWED_MODULE_KEYS.has(k), {
    message: "Unknown permission module key",
  }),
  can_view: z.boolean(),
  can_add: z.boolean(),
  can_edit: z.boolean(),
  can_delete: z.boolean(),
});

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).optional().default(""),
  copy_from_role: z.string().trim().optional(),
});

const updateRoleSchema = z.object({
  slug: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(60).optional(),
  description: z.string().trim().max(240).optional(),
  permissions: z.array(permItemSchema).optional(),
});

const deleteRoleSchema = z.object({
  slug: z.string().trim().min(1).max(60),
});

function db() {
  try {
    return createAdminClient() as unknown as {
      from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
      rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
    };
  } catch {
    return null;
  }
}

export async function GET() {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const client = db() ?? (auth.supabase as unknown as ReturnType<typeof db>);
  if (!client) {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }

  try {
    const [rolesRes, permsRes, profilesRes] = await Promise.all([
      client.from("rbac_roles").select("*").order("is_system", { ascending: false }).order("name", { ascending: true }),
      client.from("rbac_role_permissions").select("*"),
      client.from("profiles").select("role"),
    ]);

    if (rolesRes.error) {
      return NextResponse.json({ error: sanitizeApiError(rolesRes.error, "Failed to load roles") }, { status: 500 });
    }

    const userCountMap: Record<string, number> = {};
    for (const p of (profilesRes.data ?? []) as Array<{ role: string }>) {
      userCountMap[p.role] = (userCountMap[p.role] || 0) + 1;
    }

    return NextResponse.json({
      success: true,
      roles: (rolesRes.data ?? []).map((r: { slug: string }) => ({
        ...r,
        user_count: userCountMap[r.slug] || 0,
      })),
      permissions: permsRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeApiError(err, "Failed to load RBAC configuration") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Server admin credentials not configured" }, { status: 503 });
  }

  const parsed = createRoleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid role name (2-60 chars) is required" }, { status: 400 });
  }

  const slug = slugifyRoleName(parsed.data.name);
  if (!slug || LOCKED_SYSTEM_ROLES.includes(slug)) {
    return NextResponse.json({ error: "Reserved or invalid role name" }, { status: 400 });
  }

  const { data: created, error } = await client
    .from("rbac_roles")
    .insert({
      slug,
      name: parsed.data.name,
      description: parsed.data.description,
      is_system: false,
      is_locked: false,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: error.code === "23505" ? "A role with this name already exists" : sanitizeApiError(error, "Failed to create role") },
      { status: error.code === "23505" ? 409 : 500 }
    );
  }

  if (parsed.data.copy_from_role) {
    if (parsed.data.copy_from_role === "super_admin") {
      return NextResponse.json(
        { error: "Cannot clone permissions from super_admin." },
        { status: 403 }
      );
    }
    const { data: sourcePerms } = await client
      .from("rbac_role_permissions")
      .select("module_key, can_view, can_add, can_edit, can_delete")
      .eq("role_slug", parsed.data.copy_from_role);
    if (Array.isArray(sourcePerms) && sourcePerms.length > 0) {
      const safePerms = (
        sourcePerms as Array<{
          module_key: string;
          can_view: boolean;
          can_add: boolean;
          can_edit: boolean;
          can_delete: boolean;
        }>
      ).filter((sp) => ALLOWED_MODULE_KEYS.has(sp.module_key) && !RESTRICTED_PRIVILEGED_MODULES.has(sp.module_key));
      if (safePerms.length > 0) {
        await client.from("rbac_role_permissions").upsert(
          safePerms.map((sp) => ({
            role_slug: slug,
            module_key: sp.module_key,
            can_view: sp.can_view || sp.can_add || sp.can_edit || sp.can_delete,
            can_add: sp.can_add,
            can_edit: sp.can_edit,
            can_delete: sp.can_delete,
          })),
          { onConflict: "role_slug,module_key" }
        );
      }
    }
  }

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "CREATE",
    p_module: "roles",
    p_target_table: "rbac_roles",
    p_target_id: slug,
    p_summary: `Created custom role "${parsed.data.name}"${parsed.data.copy_from_role ? ` (copied from ${parsed.data.copy_from_role})` : ""}.`,
  } as never);

  return NextResponse.json({ success: true, role: created }, { status: 201 });
}

export async function PUT(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Server admin credentials not configured" }, { status: 503 });
  }

  const parsed = updateRoleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role update payload" }, { status: 400 });
  }

  const { slug, name, description, permissions } = parsed.data;
  if (LOCKED_SYSTEM_ROLES.includes(slug)) {
    return NextResponse.json({ error: `System role "${slug}" is locked and cannot be modified.` }, { status: 403 });
  }

  if (name !== undefined || description !== undefined) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (name !== undefined) patch.name = name;
    if (description !== undefined) patch.description = description;
    const { error } = await client.from("rbac_roles").update(patch).eq("slug", slug);
    if (error) {
      return NextResponse.json({ error: sanitizeApiError(error, "Failed to update role") }, { status: 500 });
    }
  }

  if (Array.isArray(permissions)) {
    const triesPrivileged = permissions.some(
      (p) =>
        RESTRICTED_PRIVILEGED_MODULES.has(p.module_key) &&
        (p.can_add || p.can_edit || p.can_delete || (p.module_key === "users" && p.can_view))
    );
    if (triesPrivileged) {
      return NextResponse.json(
        { error: "User management and role administration permissions are restricted to Super Admin." },
        { status: 403 }
      );
    }
    // Enforce rule: Add / Edit / Delete automatically implies View
    const normalized = permissions.map((p) => ({
      role_slug: slug,
      module_key: p.module_key,
      can_view: Boolean(p.can_view || p.can_add || p.can_edit || p.can_delete),
      can_add: Boolean(p.can_add),
      can_edit: Boolean(p.can_edit),
      can_delete: Boolean(p.can_delete),
      updated_at: new Date().toISOString(),
    }));
    const { error } = await client
      .from("rbac_role_permissions")
      .upsert(normalized, { onConflict: "role_slug,module_key" });
    if (error) {
      return NextResponse.json({ error: sanitizeApiError(error, "Failed to save permissions") }, { status: 500 });
    }
  }

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "UPDATE",
    p_module: "roles",
    p_target_table: "rbac_role_permissions",
    p_target_id: slug,
    p_summary: `Updated permissions for role "${slug}".`,
  } as never);

  return NextResponse.json({ success: true });
}

export async function DELETE(req: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const client = db();
  if (!client) {
    return NextResponse.json({ error: "Server admin credentials not configured" }, { status: 503 });
  }

  const parsed = deleteRoleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Role slug is required" }, { status: 400 });
  }

  const { slug } = parsed.data;
  const { data: roleRow } = await client.from("rbac_roles").select("is_system, is_locked, name").eq("slug", slug).maybeSingle();
  if (!roleRow) {
    return NextResponse.json({ error: "Role not found" }, { status: 404 });
  }
  if (roleRow.is_system || roleRow.is_locked || LOCKED_SYSTEM_ROLES.includes(slug)) {
    return NextResponse.json({ error: "System roles cannot be deleted." }, { status: 403 });
  }

  const { count } = await client.from("profiles").select("id", { count: "exact", head: true }).eq("role", slug);
  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: `Cannot delete role "${roleRow.name}": ${count} user(s) are still assigned to it.` },
      { status: 409 }
    );
  }

  const { error } = await client.from("rbac_roles").delete().eq("slug", slug);
  if (error) {
    return NextResponse.json({ error: sanitizeApiError(error, "Failed to delete role") }, { status: 500 });
  }

  await auth.supabase.rpc("write_activity_log" as never, {
    p_action: "DELETE",
    p_module: "roles",
    p_target_table: "rbac_roles",
    p_target_id: slug,
    p_summary: `Deleted custom role "${roleRow.name}".`,
  } as never);

  return NextResponse.json({ success: true });
}

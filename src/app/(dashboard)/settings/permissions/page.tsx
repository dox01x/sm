"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  Copy,
  Lock,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { SURFACE_CARD } from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { DYNAMIC_PERMISSION_MODULES } from "@/lib/rbac/permissions-map";
import { LOCKED_SYSTEM_ROLES } from "@/lib/rbac";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { cn } from "@/lib/utils";

interface RoleRow {
  slug: string;
  name: string;
  description: string | null;
  is_system: boolean;
  is_locked: boolean;
  user_count: number;
}

interface PermRow {
  role_slug: string;
  module_key: string;
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

type PermFlags = {
  can_view: boolean;
  can_add: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

const EMPTY_PERM: PermFlags = { can_view: false, can_add: false, can_edit: false, can_delete: false };

export default function PermissionsMatrixPage() {
  const { role: currentRole } = useUserRole();
  const isSuperAdmin = currentRole === "super_admin";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [allPerms, setAllPerms] = useState<PermRow[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("accountant");
  const [draftPerms, setDraftPerms] = useState<Record<string, PermFlags>>({});
  const [dirty, setDirty] = useState(false);

  // Create Role Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [copyFromSlug, setCopyFromSlug] = useState<string>("none");
  const [creating, setCreating] = useState(false);

  // Delete Confirm
  const [deleteTarget, setDeleteTarget] = useState<RoleRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/rbac/roles");
      const json = (await res.json()) as {
        success?: boolean;
        roles?: RoleRow[];
        permissions?: PermRow[];
        error?: string;
      };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load roles");
      }
      const fetchedRoles = (json.roles ?? []).filter((r) => r.slug !== "pending");
      setRoles(fetchedRoles);
      setAllPerms(json.permissions ?? []);
      setSelectedSlug((prev) =>
        fetchedRoles.some((r) => r.slug === prev)
          ? prev
          : fetchedRoles.find((r) => !r.is_locked)?.slug ?? fetchedRoles[0]?.slug ?? "super_admin"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load roles");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const map: Record<string, PermFlags> = {};
    for (const mod of DYNAMIC_PERMISSION_MODULES) {
      const found = allPerms.find(
        (p) => p.role_slug === selectedSlug && p.module_key === mod.moduleKey
      );
      map[mod.moduleKey] = found
        ? {
            can_view: found.can_view,
            can_add: found.can_add,
            can_edit: found.can_edit,
            can_delete: found.can_delete,
          }
        : { ...EMPTY_PERM };
    }
    setDraftPerms(map);
    setDirty(false);
  }, [selectedSlug, allPerms]);

  const activeRole = roles.find((r) => r.slug === selectedSlug) ?? null;
  const isLocked = !isSuperAdmin || !activeRole || activeRole.is_locked || LOCKED_SYSTEM_ROLES.includes(activeRole.slug);

  const modulesByCategory = useMemo(() => {
    const groups = new Map<string, typeof DYNAMIC_PERMISSION_MODULES[number][]>();
    for (const mod of DYNAMIC_PERMISSION_MODULES) {
      if (!groups.has(mod.category)) groups.set(mod.category, []);
      groups.get(mod.category)!.push(mod);
    }
    return Array.from(groups.entries());
  }, []);

  const updatePerm = (moduleKey: string, field: keyof PermFlags, checked: boolean) => {
    if (isLocked) return;
    setDraftPerms((prev) => {
      const cur = prev[moduleKey] ?? { ...EMPTY_PERM };
      const next = { ...cur, [field]: checked };
      // Business rule: Add / Edit / Delete automatically checks View
      if ((field === "can_add" || field === "can_edit" || field === "can_delete") && checked) {
        next.can_view = true;
      }
      // Unchecking View clears Add / Edit / Delete
      if (field === "can_view" && !checked) {
        next.can_add = false;
        next.can_edit = false;
        next.can_delete = false;
      }
      return { ...prev, [moduleKey]: next };
    });
    setDirty(true);
  };

  const toggleAllForRow = (moduleKey: string, checked: boolean) => {
    if (isLocked) return;
    setDraftPerms((prev) => ({
      ...prev,
      [moduleKey]: {
        can_view: checked,
        can_add: checked,
        can_edit: checked,
        can_delete: checked,
      },
    }));
    setDirty(true);
  };

  const toggleAllForCategory = (categoryMods: readonly { moduleKey: string }[], checked: boolean) => {
    if (isLocked) return;
    setDraftPerms((prev) => {
      const next = { ...prev };
      for (const m of categoryMods) {
        next[m.moduleKey] = {
          can_view: checked,
          can_add: checked,
          can_edit: checked,
          can_delete: checked,
        };
      }
      return next;
    });
    setDirty(true);
  };

  const handleCopyFromRole = (sourceSlug: string) => {
    if (isLocked || !sourceSlug || sourceSlug === "none") return;
    const next: Record<string, PermFlags> = {};
    for (const mod of DYNAMIC_PERMISSION_MODULES) {
      const found = allPerms.find(
        (p) => p.role_slug === sourceSlug && p.module_key === mod.moduleKey
      );
      next[mod.moduleKey] = found
        ? {
            can_view: found.can_view,
            can_add: found.can_add,
            can_edit: found.can_edit,
            can_delete: found.can_delete,
          }
        : { ...EMPTY_PERM };
    }
    setDraftPerms(next);
    setDirty(true);
    toast.info(`Copied permissions from ${roles.find((r) => r.slug === sourceSlug)?.name ?? sourceSlug}. Click Save Changes to apply.`);
  };

  const handleSave = async () => {
    if (!activeRole || isLocked) return;
    setSaving(true);
    try {
      const payload = DYNAMIC_PERMISSION_MODULES.map((m) => ({
        module_key: m.moduleKey,
        ...(draftPerms[m.moduleKey] ?? EMPTY_PERM),
      }));
      const res = await fetch("/api/rbac/roles", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: activeRole.slug, permissions: payload }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save permissions");
      }
      toast.success(`Saved permissions for ${activeRole.name}`);
      setDirty(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save permissions");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async () => {
    if (!newRoleName.trim()) {
      toast.error("Role name is required");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/rbac/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
          copy_from_role: copyFromSlug !== "none" ? copyFromSlug : undefined,
        }),
      });
      const json = (await res.json()) as { success?: boolean; role?: RoleRow; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to create role");
      }
      toast.success(`Created role "${newRoleName.trim()}"`);
      setCreateOpen(false);
      setNewRoleName("");
      setNewRoleDesc("");
      setCopyFromSlug("none");
      await loadData();
      if (json.role?.slug) setSelectedSlug(json.role.slug);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create role");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch("/api/rbac/roles", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: deleteTarget.slug }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete role");
      }
      toast.success(`Deleted role "${deleteTarget.name}"`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete role");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title={ROUTE_TERMINOLOGY["/settings/permissions"].title}
        subtitle="Create custom roles and configure module-level View, Add, Edit, and Delete access."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <Button type="button" onClick={() => setCreateOpen(true)} className="gap-1.5 min-h-11 sm:min-h-0">
                <Plus className="size-4" /> Create role
              </Button>
            )}
            <Button asChild variant="outline" size="sm" className="min-h-11 sm:min-h-0 gap-1.5">
              <Link href="/settings">
                <ArrowLeft className="size-4" /> All settings
              </Link>
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6">
          <Skeleton className="h-80 w-full rounded-2xl" />
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-6 items-start">
          {/* Role List Sidebar */}
          <div className={cn(SURFACE_CARD, "p-3 space-y-1.5")}>
            <p className="px-2.5 py-1.5 text-xs font-semibold text-text-muted">Roles ({roles.length})</p>
            {roles.map((r) => {
              const selected = r.slug === selectedSlug;
              return (
                <button
                  key={r.slug}
                  type="button"
                  onClick={() => setSelectedSlug(r.slug)}
                  className={cn(
                    "w-full text-left rounded-xl px-3 py-2.5 transition-colors flex items-center justify-between gap-2",
                    selected
                      ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                      : "hover:bg-[var(--primary-pale)] text-foreground"
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold truncate">{r.name}</span>
                      {r.is_locked && <Lock className="size-3.5 shrink-0 opacity-70" />}
                    </div>
                    <p className="text-xs text-text-muted tabular-nums">
                      {r.user_count} user{r.user_count === 1 ? "" : "s"}
                      {r.is_system ? " · System" : " · Custom"}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Permission Matrix */}
          <div className={cn(SURFACE_CARD, "overflow-hidden")}>
            <div className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">
                    {activeRole?.name ?? "Select a role"}
                  </h2>
                  {activeRole?.is_locked && (
                    <Badge variant="outline" className="gap-1">
                      <ShieldCheck className="size-3.5" /> Locked system role
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-text-muted mt-0.5">
                  {activeRole?.description || "Custom role permissions enforced by route guards and database RLS."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isLocked && (
                  <>
                    <Select onValueChange={handleCopyFromRole}>
                      <SelectTrigger className="w-48 h-9" aria-label="Copy permissions from another role">
                        <Copy className="size-3.5 mr-1.5 text-text-muted" />
                        <SelectValue placeholder="Copy permissions..." />
                      </SelectTrigger>
                      <SelectContent>
                        {roles
                          .filter((r) => r.slug !== selectedSlug)
                          .map((r) => (
                            <SelectItem key={r.slug} value={r.slug}>
                              {r.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <Button type="button" onClick={handleSave} disabled={saving || !dirty} className="gap-1.5 h-9">
                      <Save className="size-4" /> {saving ? "Saving..." : "Save changes"}
                    </Button>
                  </>
                )}
                {isSuperAdmin && activeRole && !activeRole.is_system && !activeRole.is_locked && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDeleteTarget(activeRole)}
                    className="gap-1.5 h-9 text-destructive border-destructive/30 hover:bg-destructive/10"
                  >
                    <Trash2 className="size-4" /> Delete
                  </Button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table containerClassName="border-0 rounded-none shadow-none bg-transparent">
                <TableHeader>
                  <TableRow>
                    <TableHead>Module</TableHead>
                    <TableHead className="text-center w-20">View</TableHead>
                    <TableHead className="text-center w-20">Add</TableHead>
                    <TableHead className="text-center w-20">Edit</TableHead>
                    <TableHead className="text-center w-20">Delete</TableHead>
                    <TableHead className="text-center w-20">All</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {modulesByCategory.map(([category, mods]) => {
                    const allCategoryChecked = mods.every((m) => {
                      const p = draftPerms[m.moduleKey] ?? EMPTY_PERM;
                      return p.can_view && p.can_add && p.can_edit && p.can_delete;
                    });
                    return (
                      <Fragment key={category}>
                        <TableRow className="bg-surface-sunken/70 hover:bg-surface-sunken/70">
                          <TableCell colSpan={5} className="py-2 text-xs font-semibold text-text-secondary">
                            {category}
                          </TableCell>
                          <TableCell className="py-2 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <Checkbox
                                checked={allCategoryChecked}
                                disabled={isLocked}
                                aria-label={`Select all in ${category}`}
                                onCheckedChange={(v) => toggleAllForCategory(mods, v === true)}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                        {mods.map((mod) => {
                          const p = draftPerms[mod.moduleKey] ?? EMPTY_PERM;
                          const rowAll = p.can_view && p.can_add && p.can_edit && p.can_delete;
                          return (
                            <TableRow key={mod.moduleKey}>
                              <TableCell>
                                <p className="text-sm font-medium text-foreground">{mod.label}</p>
                                <p className="text-xs text-text-muted">{mod.pathPrefix}</p>
                              </TableCell>
                              {(["can_view", "can_add", "can_edit", "can_delete"] as const).map((field) => (
                                <TableCell key={field} className="text-center">
                                  <div className="flex justify-center">
                                    <Checkbox
                                      checked={activeRole?.slug === "super_admin" ? true : p[field]}
                                      disabled={isLocked}
                                      aria-label={`${mod.label} ${field.replace("can_", "")}`}
                                      onCheckedChange={(v) => updatePerm(mod.moduleKey, field, v === true)}
                                    />
                                  </div>
                                </TableCell>
                              ))}
                              <TableCell className="text-center">
                                <div className="flex justify-center">
                                  <Checkbox
                                    checked={activeRole?.slug === "super_admin" ? true : rowAll}
                                    disabled={isLocked}
                                    aria-label={`All permissions for ${mod.label}`}
                                    onCheckedChange={(v) => toggleAllForRow(mod.moduleKey, v === true)}
                                  />
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </div>
      )}

      {/* Create Role Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create custom role</DialogTitle>
            <DialogDescription>
              Define a new institutional role and optionally start from an existing role&apos;s permissions.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="role-name">Role name</Label>
              <Input
                id="role-name"
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                placeholder="e.g. Front Desk, Librarian"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-desc">Description</Label>
              <Input
                id="role-desc"
                value={newRoleDesc}
                onChange={(e) => setNewRoleDesc(e.target.value)}
                placeholder="Brief summary of responsibilities"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-copy">Start from another role</Label>
              <Select value={copyFromSlug} onValueChange={setCopyFromSlug}>
                <SelectTrigger id="role-copy">
                  <SelectValue placeholder="Start blank" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Start blank</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r.slug} value={r.slug}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleCreateRole} disabled={creating}>
              {creating ? "Creating..." : "Create role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={`Delete role "${deleteTarget?.name ?? ""}"?`}
        description="Custom roles can only be deleted when no user accounts are assigned to them."
        confirmLabel={deleting ? "Deleting..." : "Delete role"}
        variant="destructive"
        onConfirm={handleDeleteRole}
      />
    </div>
  );
}

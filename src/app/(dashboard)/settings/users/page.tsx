"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { ALL_ROLES, ROLE_LABELS_EN, ROLE_COLORS, isSuperAdmin } from "@/lib/rbac";
import type { UserRole } from "@/lib/rbac";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
    Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
    Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
    Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import {
    Shield, Plus, Trash2, UserCog, Loader2, Mail, KeyRound,
    Users, AlertTriangle, CheckCircle2, Search
} from "lucide-react";

type UserData = {
    id: string;
    email: string;
    role: UserRole;
    full_name: string;
    created_at: string;
    last_sign_in_at: string | null;
    assignments: { class_id: string; section_id: string; class_name: string; section_name: string }[];
    subject_assignments?: { class_id: string; subject_id: string; section_id: string | null; class_name: string; subject_name: string }[];
};

type ClassSection = {
    class_id: string;
    class_name: string;
    section_id: string;
    section_name: string;
};

type ClassSubjectOption = {
    class_id: string;
    class_name: string;
    subject_id: string;
    subject_name: string;
};

export default function UsersPage() {
    const { role } = useUserRole();
    const [users, setUsers] = useState<UserData[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [showCreateDialog, setShowCreateDialog] = useState(false);
    const [showEditDialog, setShowEditDialog] = useState(false);
    const [showDeleteDialog, setShowDeleteDialog] = useState(false);
    const [editUser, setEditUser] = useState<UserData | null>(null);
    const [deleteUser, setDeleteUser] = useState<UserData | null>(null);
    const [classSections, setClassSections] = useState<ClassSection[]>([]);
    const [classSubjects, setClassSubjects] = useState<ClassSubjectOption[]>([]);
    const [actionLoading, setActionLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [roleFilter, setRoleFilter] = useState<string>("all");

    // Create form state
    const [createEmail, setCreateEmail] = useState("");
    const [createPassword, setCreatePassword] = useState("");
    const [createRole, setCreateRole] = useState<UserRole>("admin");
    const [createFullName, setCreateFullName] = useState("");
    const [createAssignments, setCreateAssignments] = useState<{ class_id: string; section_id: string }[]>([]);
    const [createSubjectAssignments, setCreateSubjectAssignments] = useState<{ class_id: string; subject_id: string }[]>([]);

    // Edit form state
    const [editRole, setEditRole] = useState<UserRole>("admin");
    const [editFullName, setEditFullName] = useState("");
    const [editAssignments, setEditAssignments] = useState<{ class_id: string; section_id: string }[]>([]);
    const [editSubjectAssignments, setEditSubjectAssignments] = useState<{ class_id: string; subject_id: string }[]>([]);

    const supabase = useMemo(() => createClient(), []);

    const filteredUsers = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return users.filter((u) => {
            if (roleFilter !== "all" && u.role !== roleFilter) return false;
            if (!q) return true;
            return (
                (u.full_name || "").toLowerCase().includes(q) ||
                (u.email || "").toLowerCase().includes(q)
            );
        });
    }, [users, searchQuery, roleFilter]);

    const fetchUsers = useCallback(async () => {
        setLoading(true);
        setLoadError(null);
        try {
            const res = await fetch("/api/users");
            const data = await res.json().catch(() => null);
            if (res.ok && Array.isArray(data)) {
                setUsers(data);
            } else {
                const msg = data?.error || "Failed to load users";
                setLoadError(msg);
                toast.error(msg);
            }
        } catch {
            const msg = "Failed to load users";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    const fetchClassSections = useCallback(async () => {
        const [{ data: classes }, { data: sections }, { data: subjects }] = await Promise.all([
            supabase.from("classes").select("id, name").order("numeric_value"),
            supabase.from("sections").select("id, name, class_id").order("name"),
            supabase.from("subjects").select("id, name, class_id").order("name"),
        ]);

        if (classes && sections) {
            const classMap = new Map(classes.map((c) => [c.id, c.name]));
            const result: ClassSection[] = sections.map((s) => ({
                class_id: s.class_id,
                class_name: classMap.get(s.class_id) || "",
                section_id: s.id,
                section_name: s.name,
            }));
            setClassSections(result);
            if (subjects) {
                setClassSubjects(
                    subjects.map((sub) => ({
                        class_id: sub.class_id,
                        class_name: classMap.get(sub.class_id) || "",
                        subject_id: sub.id,
                        subject_name: sub.name,
                    }))
                );
            }
        }
    }, [supabase]);

    useEffect(() => {
        void fetchUsers();
        void fetchClassSections();
    }, [fetchUsers, fetchClassSections]);

    async function handleCreateUser(e: React.FormEvent) {
        e.preventDefault();
        setActionLoading(true);
        try {
            const res = await fetch("/api/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    email: createEmail.trim(),
                    password: createPassword,
                    role: createRole,
                    full_name: createFullName.trim(),
                    assignments: createRole === "class_teacher" ? createAssignments : [],
                    subject_assignments: createRole === "subject_teacher" ? createSubjectAssignments : [],
                }),
            });
            const data = await res.json().catch(() => null);
            if (res.ok) {
                toast.success(`User ${data?.email || createEmail.trim()} created successfully`);
                setShowCreateDialog(false);
                resetCreateForm();
                void fetchUsers();
            } else {
                toast.error(data?.error || "Failed to create user");
            }
        } catch {
            toast.error("Failed to create user");
        } finally {
            setActionLoading(false);
        }
    }

    async function handleUpdateUser(e: React.FormEvent) {
        e.preventDefault();
        if (!editUser) return;
        setActionLoading(true);
        try {
            const res = await fetch("/api/users", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    user_id: editUser.id,
                    role: editRole,
                    full_name: editFullName.trim(),
                    assignments: editRole === "class_teacher" ? editAssignments : [],
                    subject_assignments: editRole === "subject_teacher" ? editSubjectAssignments : [],
                }),
            });
            const data = await res.json().catch(() => null);
            if (res.ok) {
                toast.success("User updated successfully");
                setShowEditDialog(false);
                void fetchUsers();
            } else {
                toast.error(data?.error || "Failed to update user");
            }
        } catch {
            toast.error("Failed to update user");
        } finally {
            setActionLoading(false);
        }
    }

    async function handleDeleteUser() {
        if (!deleteUser) return;
        setActionLoading(true);
        try {
            const res = await fetch("/api/users", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_id: deleteUser.id }),
            });
            const data = await res.json().catch(() => null);
            if (res.ok) {
                toast.success("User deleted");
                setShowDeleteDialog(false);
                setDeleteUser(null);
                void fetchUsers();
            } else {
                toast.error(data?.error || "Failed to delete user");
            }
        } catch {
            toast.error("Failed to delete user");
        } finally {
            setActionLoading(false);
        }
    }

    function resetCreateForm() {
        setCreateEmail("");
        setCreatePassword("");
        setCreateRole("admin");
        setCreateFullName("");
        setCreateAssignments([]);
        setCreateSubjectAssignments([]);
    }

    function openEdit(user: UserData) {
        setEditUser(user);
        setEditRole(user.role);
        setEditFullName(user.full_name);
        setEditAssignments(user.assignments.map(a => ({ class_id: a.class_id, section_id: a.section_id })));
        setEditSubjectAssignments(
            (user.subject_assignments || []).map(sa => ({ class_id: sa.class_id, subject_id: sa.subject_id }))
        );
        setShowEditDialog(true);
    }

    function toggleAssignment(list: { class_id: string; section_id: string }[], cs: ClassSection) {
        const exists = list.find(a => a.class_id === cs.class_id && a.section_id === cs.section_id);
        if (exists) return list.filter(a => !(a.class_id === cs.class_id && a.section_id === cs.section_id));
        return [...list, { class_id: cs.class_id, section_id: cs.section_id }];
    }

    function toggleSubjectAssignment(list: { class_id: string; subject_id: string }[], item: ClassSubjectOption) {
        const exists = list.find(a => a.class_id === item.class_id && a.subject_id === item.subject_id);
        if (exists) return list.filter(a => !(a.class_id === item.class_id && a.subject_id === item.subject_id));
        return [...list, { class_id: item.class_id, subject_id: item.subject_id }];
    }

    if (!isSuperAdmin(role)) {
        return (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
                <div className="h-16 w-16 rounded-lg bg-[var(--danger-bg)] flex items-center justify-center">
                    <AlertTriangle size={32} strokeWidth={1.5} className="text-[var(--danger-text)]" />
                </div>
                <h2 className="text-xl font-medium text-foreground">Access Denied</h2>
                <p className="text-muted-foreground text-sm">Only Super Admin can access User Management.</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-6">
            <PageHeader
                icon={Shield}
                title="User Management"
                badge={
                    <Badge variant="secondary" className="tabular-nums">
                        {filteredUsers.length === users.length
                            ? `${users.length} users`
                            : `${filteredUsers.length} of ${users.length} users`}
                    </Badge>
                }
                actions={
                    <Button
                        type="button"
                        onClick={() => { resetCreateForm(); setShowCreateDialog(true); }}
                        className="bg-primary text-primary-foreground hover:bg-primary-hover shadow-none transition-colors duration-200"
                    >
                        <Plus size={16} strokeWidth={2} className="mr-1.5" />
                        Add User
                    </Button>
                }
            />

            {/* Search & Role Filter */}
            {!loading && !loadError && users.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
                    <div className="relative flex-1 min-w-[200px] sm:max-w-xs">
                        <Search className="size-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                            id="users-search"
                            name="users_search"
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by name or email..."
                            aria-label="Search users by name or email"
                            className="pl-9 text-sm"
                        />
                    </div>
                    <Select name="users_role_filter" value={roleFilter} onValueChange={setRoleFilter}>
                        <SelectTrigger
                            id="users-role-filter"
                            aria-label="Filter users by role"
                            className="w-full sm:w-[190px]"
                        >
                            <SelectValue placeholder="All Roles" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">All Roles</SelectItem>
                            {ALL_ROLES.map((r) => (
                                <SelectItem key={r} value={r}>
                                    {ROLE_LABELS_EN[r]}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                    {(searchQuery || roleFilter !== "all") && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="self-start sm:self-auto"
                            onClick={() => {
                                setSearchQuery("");
                                setRoleFilter("all");
                            }}
                        >
                            Reset
                        </Button>
                    )}
                </div>
            )}

            {/* Users Table */}
            {loading ? (
                <div className="bg-card rounded-[var(--r-lg)] border border-border flex items-center justify-center py-20">
                    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
            ) : loadError ? (
                <div className="bg-card rounded-[var(--r-lg)] border border-border flex flex-col items-center justify-center py-20 gap-3 px-4 text-center">
                    <AlertTriangle size={36} strokeWidth={1.5} className="text-destructive" />
                    <p className="text-sm font-medium text-foreground">{loadError}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void fetchUsers()}>
                        Retry
                    </Button>
                </div>
            ) : users.length === 0 ? (
                <div className="bg-card rounded-[var(--r-lg)] border border-border flex flex-col items-center justify-center py-20 gap-3">
                    <Users size={40} strokeWidth={1.5} className="text-text-muted" />
                    <p className="text-sm text-muted-foreground">No users found</p>
                </div>
            ) : filteredUsers.length === 0 ? (
                <div className="bg-card rounded-[var(--r-lg)] border border-border flex flex-col items-center justify-center py-16 gap-3 px-4 text-center">
                    <Users size={36} strokeWidth={1.5} className="text-text-muted" />
                    <p className="text-sm font-medium text-foreground">No matching users</p>
                    <p className="text-xs text-muted-foreground">Try adjusting your search query or role filter.</p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            setSearchQuery("");
                            setRoleFilter("all");
                        }}
                    >
                        Reset Filters
                    </Button>
                </div>
            ) : (
                <>
                <div className="md:hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-card)] divide-y divide-border overflow-hidden">
                    {filteredUsers.map(user => (
                        <div key={user.id} className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                    <div className="size-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-primary text-[14px] font-medium">
                                        {(user.full_name || user.email)?.charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[15px] font-medium text-foreground truncate">
                                            {user.full_name || "—"}
                                        </p>
                                        <p className="text-[13px] text-muted-foreground truncate">{user.email}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() => openEdit(user)}
                                        aria-label={`Edit ${user.full_name || user.email}`}
                                    >
                                        <UserCog className="size-4 text-muted-foreground" strokeWidth={1.75} />
                                    </Button>
                                    {user.role !== "super_admin" && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-sm"
                                            className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                            onClick={() => { setDeleteUser(user); setShowDeleteDialog(true); }}
                                            aria-label={`Delete ${user.full_name || user.email}`}
                                        >
                                            <Trash2 className="size-4" strokeWidth={1.75} />
                                        </Button>
                                    )}
                                </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                                <span className={cn(
                                    "inline-flex items-center text-[13px] font-medium px-2.5 py-1 rounded-[var(--r-sm)]",
                                    ROLE_COLORS[user.role]
                                )}>
                                    {ROLE_LABELS_EN[user.role]}
                                </span>
                                <span className="text-[13px] text-muted-foreground tabular-nums">
                                    {user.last_sign_in_at
                                        ? `Last sign in: ${new Date(user.last_sign_in_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
                                        : "Never signed in"}
                                </span>
                            </div>
                        </div>
                    ))}
                </div>
                <div className="hidden md:block">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>User</TableHead>
                            <TableHead>Role</TableHead>
                            <TableHead className="hidden md:table-cell">Last Sign In</TableHead>
                            <TableHead className="hidden lg:table-cell">Assignments</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filteredUsers.map(user => (
                            <TableRow key={user.id} className="group">
                                <TableCell>
                                    <div className="flex items-center gap-3">
                                        <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-primary text-xs font-semibold">
                                            {(user.full_name || user.email)?.charAt(0).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-foreground truncate">
                                                {user.full_name || "—"}
                                            </p>
                                            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                                        </div>
                                    </div>
                                </TableCell>
                                <TableCell>
                                    <span className={cn(
                                        "inline-flex items-center text-[13px] font-semibold px-2.5 py-1 rounded-[var(--r-sm)]",
                                        ROLE_COLORS[user.role]
                                    )}>
                                        {ROLE_LABELS_EN[user.role]}
                                    </span>
                                </TableCell>
                                <TableCell className="hidden md:table-cell">
                                    <span className="text-xs text-muted-foreground">
                                        {user.last_sign_in_at
                                            ? new Date(user.last_sign_in_at).toLocaleDateString("en-GB", {
                                                day: "2-digit", month: "short", year: "numeric",
                                                hour: "2-digit", minute: "2-digit",
                                            })
                                            : "Never"}
                                    </span>
                                </TableCell>
                                <TableCell className="hidden lg:table-cell">
                                    {user.role === "class_teacher" && user.assignments.length > 0 ? (
                                        <div className="flex flex-wrap gap-1">
                                            {user.assignments.map((a, i) => (
                                                <span key={i} className="text-[13px] font-semibold text-muted-foreground px-1 py-0.5">
                                                    {a.class_name} - {a.section_name}
                                                </span>
                                            ))}
                                        </div>
                                    ) : (
                                        <span className="text-xs text-text-muted">—</span>
                                    )}
                                </TableCell>
                                <TableCell className="text-right">
                                    <div className="flex items-center justify-end gap-1">
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon-xs"
                                            onClick={() => openEdit(user)}
                                            title="Edit user"
                                            aria-label={`Edit ${user.full_name || user.email}`}
                                        >
                                            <UserCog className="h-3.5 w-3.5 text-muted-foreground hover:text-foreground" strokeWidth={1.75} />
                                        </Button>
                                        {user.role !== "super_admin" ? (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon-xs"
                                                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                                onClick={() => { setDeleteUser(user); setShowDeleteDialog(true); }}
                                                title="Delete user"
                                                aria-label={`Delete ${user.full_name || user.email}`}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                                            </Button>
                                        ) : (
                                            <span className="inline-block size-9.5 sm:size-8 shrink-0" aria-hidden="true" />
                                        )}
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                </div>
                </>
            )}

            {/* Create User Dialog */}
            <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
                <DialogContent className="sm:max-w-[480px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <Plus size={20} strokeWidth={2} className="text-primary" />
                            Create New User
                        </DialogTitle>
                        <DialogDescription>
                            Add a new user to the system. They can sign in with these credentials.
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateUser} autoComplete="off" className="space-y-4 mt-2">
                        <div className="space-y-2">
                            <Label htmlFor="create-name">Full Name</Label>
                            <Input id="create-name" name="new-user-name" autoComplete="off" value={createFullName} onChange={(e) => setCreateFullName(e.target.value)}
 placeholder="Muhammad Ali"
 
 />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="create-email">
                                <span className="flex items-center gap-1.5"><Mail size={14} /> Email</span>
                            </Label>
                            <Input id="create-email" name="new-user-email" type="email" autoComplete="off" required value={createEmail} onChange={(e) => setCreateEmail(e.target.value)}
 placeholder="Enter user email address"
 
 />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="create-password">
                                <span className="flex items-center gap-1.5"><KeyRound size={14} /> Password</span>
                            </Label>
                            <Input id="create-password" name="new-user-password" type="password" autoComplete="new-password" required minLength={8} value={createPassword} onChange={(e) => setCreatePassword(e.target.value)}
 placeholder="Min 8 characters"
 
 />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="create-role">Role</Label>
                            <Select value={createRole} onValueChange={(v) => setCreateRole(v as UserRole)}>
                                <SelectTrigger id="create-role" aria-label="Role">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ALL_ROLES.map(r => (
                                        <SelectItem key={r} value={r}>
                                            <span className="flex items-center gap-2">
                                                <span className={cn("text-[13px] font-semibold px-1.5 py-0.5 rounded", ROLE_COLORS[r])}>
                                                    {ROLE_LABELS_EN[r]}
                                                </span>
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {createRole === "class_teacher" && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium leading-none">Class Assignments</p>
                                <p className="text-xs text-muted-foreground">Select which class/section this teacher manages</p>
                                <div className="max-h-[200px] overflow-y-auto border border-border rounded-lg p-2 space-y-1">
                                    {classSections.length === 0 ? (
                                        <p className="text-xs text-muted-foreground text-center py-4">No classes found. Create classes first.</p>
                                    ) : classSections.map(cs => {
                                        const selected = createAssignments.some(a => a.class_id === cs.class_id && a.section_id === cs.section_id);
                                        return (
                                            <button
                                                key={cs.section_id}
                                                type="button"
                                                onClick={() => setCreateAssignments(toggleAssignment(createAssignments, cs))}
                                                className={cn(
                                                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors",
                                                    selected
                                                        ? "bg-primary/10 text-primary font-semibold"
                                                        : "hover:bg-surface-hover text-muted-foreground"
                                                )}
                                            >
                                                <span>{cs.class_name} — {cs.section_name}</span>
                                                {selected && <CheckCircle2 size={16} strokeWidth={2.5} />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {createRole === "subject_teacher" && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium leading-none">Subject Assignments</p>
                                <p className="text-xs text-muted-foreground">Select which subjects across classes this teacher can enter marks for</p>
                                <div className="max-h-[200px] overflow-y-auto border border-border rounded-lg p-2 space-y-1">
                                    {classSubjects.length === 0 ? (
                                        <p className="text-xs text-muted-foreground text-center py-4">No subjects found. Create subjects first.</p>
                                    ) : classSubjects.map(item => {
                                        const selected = createSubjectAssignments.some(a => a.class_id === item.class_id && a.subject_id === item.subject_id);
                                        return (
                                            <button
                                                key={`${item.class_id}:${item.subject_id}`}
                                                type="button"
                                                onClick={() => setCreateSubjectAssignments(toggleSubjectAssignment(createSubjectAssignments, item))}
                                                className={cn(
                                                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors",
                                                    selected
                                                        ? "bg-primary/10 text-primary font-semibold"
                                                        : "hover:bg-surface-hover text-muted-foreground"
                                                )}
                                            >
                                                <span>{item.class_name} — {item.subject_name}</span>
                                                {selected && <CheckCircle2 size={16} strokeWidth={2.5} />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setShowCreateDialog(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={actionLoading} className="gap-2">
                                {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus size={16} />}
                                Create User
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Edit User Dialog */}
            <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
                <DialogContent className="sm:max-w-[480px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            <UserCog size={20} strokeWidth={2} className="text-primary" />
                            Edit User
                        </DialogTitle>
                        <DialogDescription>
                            {editUser?.email}
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleUpdateUser} className="space-y-4 mt-2">
                        <div className="space-y-2">
                            <Label htmlFor="edit-name">Full Name</Label>
                            <Input id="edit-name" name="edit-user-name" value={editFullName} onChange={(e) => setEditFullName(e.target.value)}
 
 />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="edit-role">Role</Label>
                            <Select value={editRole} onValueChange={(v) => setEditRole(v as UserRole)}>
                                <SelectTrigger id="edit-role" aria-label="Role">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {ALL_ROLES.map(r => (
                                        <SelectItem key={r} value={r}>
                                            <span className="flex items-center gap-2">
                                                <span className={cn("text-[13px] font-semibold px-1.5 py-0.5 rounded", ROLE_COLORS[r])}>
                                                    {ROLE_LABELS_EN[r]}
                                                </span>
                                            </span>
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {editRole === "class_teacher" && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium leading-none">Class Assignments</p>
                                <div className="max-h-[200px] overflow-y-auto border border-border rounded-lg p-2 space-y-1">
                                    {classSections.map(cs => {
                                        const selected = editAssignments.some(a => a.class_id === cs.class_id && a.section_id === cs.section_id);
                                        return (
                                            <button
                                                key={cs.section_id}
                                                type="button"
                                                onClick={() => setEditAssignments(toggleAssignment(editAssignments, cs))}
                                                className={cn(
                                                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors",
                                                    selected
                                                        ? "bg-primary/10 text-primary font-semibold"
                                                        : "hover:bg-surface-hover text-muted-foreground"
                                                )}
                                            >
                                                <span>{cs.class_name} — {cs.section_name}</span>
                                                {selected && <CheckCircle2 size={16} strokeWidth={2.5} />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {editRole === "subject_teacher" && (
                            <div className="space-y-2">
                                <p className="text-sm font-medium leading-none">Subject Assignments</p>
                                <div className="max-h-[200px] overflow-y-auto border border-border rounded-lg p-2 space-y-1">
                                    {classSubjects.map(item => {
                                        const selected = editSubjectAssignments.some(a => a.class_id === item.class_id && a.subject_id === item.subject_id);
                                        return (
                                            <button
                                                key={`${item.class_id}:${item.subject_id}`}
                                                type="button"
                                                onClick={() => setEditSubjectAssignments(toggleSubjectAssignment(editSubjectAssignments, item))}
                                                className={cn(
                                                    "w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors",
                                                    selected
                                                        ? "bg-primary/10 text-primary font-semibold"
                                                        : "hover:bg-surface-hover text-muted-foreground"
                                                )}
                                            >
                                                <span>{item.class_name} — {item.subject_name}</span>
                                                {selected && <CheckCircle2 size={16} strokeWidth={2.5} />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setShowEditDialog(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={actionLoading} className="gap-2">
                                {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                                Save Changes
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
                <DialogContent className="sm:max-w-[400px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-lg text-[var(--danger-text)]">
                            <AlertTriangle size={20} strokeWidth={2} />
                            Delete User
                        </DialogTitle>
                        <DialogDescription>
                            Are you sure you want to delete <strong>{deleteUser?.email}</strong>?
                            This action cannot be undone.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="mt-4">
                        <Button type="button" variant="outline" onClick={() => setShowDeleteDialog(false)}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={() => void handleDeleteUser()}
 disabled={actionLoading}
 className="gap-2"
 >
                            {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 size={16} />}
                            Delete
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

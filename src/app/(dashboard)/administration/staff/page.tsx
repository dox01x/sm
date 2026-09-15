"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { STAFF_COLUMNS } from "@/lib/supabase/select-columns";
import type { Staff } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Briefcase, Plus, Search, Eye, Pencil, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/feedback/empty-state";
import { AddressPicker } from "@/components/common/address-picker";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import dynamic from "next/dynamic";
const StaffProfileSheet = dynamic(
    () => import("@/components/staff/staff-profile-sheet").then((m) => m.StaffProfileSheet),
    { ssr: false }
);

export default function StaffPage() {
    const supabase = useMemo(() => createClient(), []);

    const [staffList, setStaffList] = useState<Staff[]>([]);
    const [loading, setLoading] = useState(true);

    const [staffDialogOpen, setStaffDialogOpen] = useState(false);
    const [profileDialogOpen, setProfileDialogOpen] = useState(false);
    const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({ open: false, title: "", description: "", onConfirm: () => {} });

    const [staffForm, setStaffForm] = useState({ id: "", name: "", phone: "", email: "", designation: "", address: "" });

    const loadData = useCallback(async () => {
        const { data } = await supabase.from("staffs").select("id,name,phone,email,designation,address,created_at").order("name");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setStaffList((data as any) || []);
        setLoading(false);
    }, [supabase]);

    useEffect(() => { loadData(); }, [loadData]);

    const filteredStaff = useMemo(() => {
        return staffList.filter(s =>
            (s.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
            (s.phone || "").includes(searchQuery)
        );
    }, [staffList, searchQuery]);

    const handleSaveStaff = async () => {
        if (!staffForm.name.trim()) { toast.error("Staff name is required"); return; }
        setSubmitting(true);
        try {
            if (staffForm.id) {
                const { error } = await supabase.from("staffs").update({
                    name: staffForm.name, phone: staffForm.phone, email: staffForm.email,
                    designation: staffForm.designation, address: staffForm.address,
                }).eq("id", staffForm.id);
                if (error) { toast.error(error.message); return; }
                toast.success("Staff updated");
            } else {
                const { error } = await supabase.from("staffs").insert({
                    name: staffForm.name, phone: staffForm.phone, email: staffForm.email,
                    designation: staffForm.designation, address: staffForm.address,
                });
                if (error) { toast.error(error.message); return; }
                toast.success("Staff added");
            }
            setStaffDialogOpen(false);
            loadData();
        } catch { toast.error("Failed to save staff"); }
        finally { setSubmitting(false); }
    };

    const handleDeleteStaff = async (id: string) => {
        const { error } = await supabase.from("staffs").delete().eq("id", id);
        if (error) { toast.error(error.message); return; }
        toast.success("Staff deleted");
        loadData();
    };

    if (loading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-64" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            <PageHeader
                icon={Briefcase}
                title="Administrative Staff"
                subtitle="Manage administrative and non-teaching staff members."
            />

            <div className="flex justify-between items-center flex-wrap gap-2">
                <div className="relative w-full max-w-xs sm:w-56">
                    <Search size={16} strokeWidth={1.75} className="absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                        type="search"
                        placeholder="Search staff..."
                        className="pl-8 h-9 text-sm"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <Button className="font-semibold shadow-xs" onClick={() => { setStaffForm({ id: "", name: "", phone: "", email: "", designation: "", address: "" }); setStaffDialogOpen(true); }}>
                    <Plus size={16} strokeWidth={1.75} className="mr-1" /> Add Staff
                </Button>
            </div>

            {filteredStaff.length === 0 ? (
                <EmptyState
                    icon={Briefcase}
                    title="No Staff Added"
                    description="Register an administrative staff member to manage school operations."
                    actionLabel="Add Staff"
                    onAction={() => { setStaffForm({ id: "", name: "", phone: "", email: "", designation: "", address: "" }); setStaffDialogOpen(true); }}
                />
            ) : (
                <Card className="rounded-lg border shadow-xs overflow-hidden">
                    <CardHeader className="py-3 px-4 border-b border-border/60">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                            <Briefcase size={16} strokeWidth={1.5} className="text-muted-foreground" /> Staff List ({filteredStaff.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table containerClassName="border-0 rounded-none bg-transparent">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Staff Name</TableHead>
                                    <TableHead>Designation</TableHead>
                                    <TableHead>Phone Number</TableHead>
                                    <TableHead>Email</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredStaff.map((s) => (
                                    <TableRow key={s.id} className="hover:bg-muted/50">
                                        <TableCell
                                            className="font-medium text-foreground cursor-pointer"
                                            onClick={() => { setSelectedStaffId(s.id); setProfileDialogOpen(true); }}
                                        >
                                            {s.name}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground text-xs cursor-pointer"
                                            onClick={() => { setSelectedStaffId(s.id); setProfileDialogOpen(true); }}
                                        >
                                            {s.designation || "—"}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground tabular-nums text-xs cursor-pointer"
                                            onClick={() => { setSelectedStaffId(s.id); setProfileDialogOpen(true); }}
                                        >
                                            {s.phone || "—"}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground text-xs cursor-pointer"
                                            onClick={() => { setSelectedStaffId(s.id); setProfileDialogOpen(true); }}
                                        >
                                            {s.email || "—"}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    onClick={() => { setSelectedStaffId(s.id); setProfileDialogOpen(true); }}
                                                    aria-label={`View profile for ${s.name}`}
                                                >
                                                    <Eye className="h-3.5 w-3.5" strokeWidth={1.8} />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    onClick={() => {
                                                        setStaffForm({
                                                            id: s.id,
                                                            name: s.name || "",
                                                            phone: s.phone || "",
                                                            email: s.email || "",
                                                            designation: s.designation || "",
                                                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                                            address: (s as any).address || "",
                                                        });
                                                        setStaffDialogOpen(true);
                                                    }}
                                                    aria-label={`Edit ${s.name}`}
                                                >
                                                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                    onClick={() => {
                                                        setConfirmState({
                                                            open: true,
                                                            title: `Delete ${s.name}?`,
                                                            description: "Are you sure you want to delete this staff member? This action cannot be undone.",
                                                            onConfirm: () => handleDeleteStaff(s.id),
                                                        });
                                                    }}
                                                    aria-label={`Delete ${s.name}`}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {/* Staff Dialog */}
            <Dialog open={staffDialogOpen} onOpenChange={setStaffDialogOpen}>
                <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg sm:text-xl font-bold">{staffForm.id ? "Edit" : "Add"} Staff</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Name *</Label>
                                <Input value={staffForm.name} onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))} placeholder="Staff member name" />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Designation / Role</Label>
                                <Input value={staffForm.designation} onChange={(e) => setStaffForm((p) => ({ ...p, designation: e.target.value }))} placeholder="e.g. Accountant, Guard, Peon" />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Phone</Label>
                                <Input value={staffForm.phone} onChange={(e) => setStaffForm((p) => ({ ...p, phone: e.target.value }))} placeholder="01XXXXXXXXX" />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Email</Label>
                                <Input value={staffForm.email} onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
                            </div>
                        </div>

                        {/* Cascading Address Picker */}
                        <AddressPicker
                            value={staffForm.address}
                            onChange={(formatted) => setStaffForm((p) => ({ ...p, address: formatted }))}
                            idPrefix="staff-reg"
                            label="Staff Address"
                        />

                        <Button onClick={handleSaveStaff} disabled={submitting} className="mt-2 font-semibold shadow-xs">
                            {submitting ? "Saving..." : staffForm.id ? "Update" : "Save"}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <StaffProfileSheet
                open={profileDialogOpen}
                onOpenChange={setProfileDialogOpen}
                staffId={selectedStaffId}
                onStaffUpdated={loadData}
                onRequestEdit={(s) => {
                    setStaffForm({
                        id: s.id,
                        name: s.name || "",
                        phone: s.phone || "",
                        email: s.email || "",
                        designation: s.designation || "",
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        address: (s as any).address || "",
                    });
                    setStaffDialogOpen(true);
                }}
                onRequestDelete={(s) => handleDeleteStaff(s.id)}
            />

            <ConfirmDialog
                open={confirmState.open}
                onOpenChange={(open) => setConfirmState(prev => ({ ...prev, open }))}
                title={confirmState.title}
                description={confirmState.description}
                confirmLabel="Delete"
                variant="destructive"
                onConfirm={confirmState.onConfirm}
            />
        </div>
    );
}

"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { TEACHER_COLUMNS } from "@/lib/supabase/select-columns";
import type { Teacher } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Plus, Search, Eye, Pencil, Trash2 } from "lucide-react";
import { AddressPicker } from "@/components/common/address-picker";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "sonner";
import dynamic from "next/dynamic";
import { prefetchTeacherProfile } from "@/components/teachers/teacher-profile-sheet";
const TeacherProfileSheet = dynamic(
    () => import("@/components/teachers/teacher-profile-sheet").then((m) => m.TeacherProfileSheet),
    { ssr: false }
);

export default function TeachersPage() {
    const supabase = useMemo(() => createClient(), []);

    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [loading, setLoading] = useState(true);

    const [teacherDialogOpen, setTeacherDialogOpen] = useState(false);
    const [profileDialogOpen, setProfileDialogOpen] = useState(false);
    const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; onConfirm: () => void }>({ open: false, title: "", description: "", onConfirm: () => {} });

    const [teacherForm, setTeacherForm] = useState({ id: "", name: "", phone: "", email: "", subject_specialty: "", designation: "", address: "" });

    const loadData = useCallback(async () => {
        const { data } = await supabase.from("teachers").select("id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at").order("name");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        setTeachers((data as any) || []);
        setLoading(false);
    }, [supabase]);

    useEffect(() => { loadData(); }, [loadData]);

    const filteredTeachers = useMemo(() => {
        return teachers.filter(t =>
            (t.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
            (t.phone || "").includes(searchQuery)
        );
    }, [teachers, searchQuery]);

    const handleSaveTeacher = async () => {
        if (!teacherForm.name.trim()) { toast.error("Teacher name is required"); return; }
        setSubmitting(true);
        try {
            if (teacherForm.id) {
                const { error } = await supabase.from("teachers").update({
                    name: teacherForm.name, phone: teacherForm.phone, email: teacherForm.email,
                    subject_specialty: teacherForm.subject_specialty, designation: teacherForm.designation,
                    address: teacherForm.address,
                }).eq("id", teacherForm.id);
                if (error) { toast.error(error.message); return; }
                toast.success("Teacher updated");
            } else {
                const { error } = await supabase.from("teachers").insert({
                    name: teacherForm.name, phone: teacherForm.phone, email: teacherForm.email,
                    subject_specialty: teacherForm.subject_specialty, designation: teacherForm.designation,
                    address: teacherForm.address,
                });
                if (error) { toast.error(error.message); return; }
                toast.success("Teacher added");
            }
            setTeacherDialogOpen(false);
            loadData();
        } catch { toast.error("Failed to save teacher"); }
        finally { setSubmitting(false); }
    };

    const handleDeleteTeacher = async (id: string) => {
        const { error } = await supabase.from("teachers").delete().eq("id", id);
        if (error) { toast.error(error.message); return; }
        toast.success("Teacher deleted");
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
                icon={Users}
                title="Faculty & Teachers"
                subtitle="Manage teacher profiles and faculty information."
            />

            <div className="flex justify-between items-center flex-wrap gap-2">
                <div className="relative w-full max-w-xs sm:w-56">
                    <Search size={16} strokeWidth={1.75} className="absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                        type="search"
                        placeholder="Search teachers..."
                        className="pl-8 h-9 text-sm"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                <Button className="font-semibold shadow-xs" onClick={() => { setTeacherForm({ id: "", name: "", phone: "", email: "", subject_specialty: "", designation: "", address: "" }); setTeacherDialogOpen(true); }}>
                    <Plus size={16} strokeWidth={1.75} className="mr-1" /> Add Teacher
                </Button>
            </div>

            {filteredTeachers.length === 0 ? (
                <Card className="border-dashed border-border bg-transparent shadow-none rounded-lg">
                    <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                        <Users size={48} strokeWidth={1.2} className="text-muted-foreground/40 mb-4" />
                        <h3 className="font-semibold text-lg mb-1">No Teachers Added</h3>
                        <p className="text-sm text-muted-foreground max-w-sm">Click &quot;Add Teacher&quot; to register a teacher.</p>
                    </CardContent>
                </Card>
            ) : (
                <Card className="rounded-lg border shadow-xs overflow-hidden">
                    <CardHeader className="py-3 px-4 border-b border-border/60">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
                            <Users size={16} strokeWidth={1.5} className="text-muted-foreground" /> Teacher List ({filteredTeachers.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="p-0">
                        <Table containerClassName="border-0 rounded-none bg-transparent">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Teacher Name</TableHead>
                                    <TableHead>Designation</TableHead>
                                    <TableHead>Subject Specialty</TableHead>
                                    <TableHead>Phone Number</TableHead>
                                    <TableHead>Email</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredTeachers.map((t) => (
                                    <TableRow
                                        key={t.id}
                                        className="hover:bg-muted/50"
                                        onMouseEnter={() => prefetchTeacherProfile(t.id)}
                                    >
                                        <TableCell
                                            className="font-medium text-foreground cursor-pointer"
                                            onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                        >
                                            {t.name}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground text-xs cursor-pointer"
                                            onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                        >
                                            {t.designation || "—"}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground text-xs cursor-pointer"
                                            onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                        >
                                            {t.subject_specialty || "—"}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground tabular-nums text-xs cursor-pointer"
                                            onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                        >
                                            {t.phone || "—"}
                                        </TableCell>
                                        <TableCell
                                            className="text-muted-foreground text-xs cursor-pointer"
                                            onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                        >
                                            {t.email || "—"}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex items-center justify-end gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    onClick={() => { setSelectedTeacherId(t.id); setProfileDialogOpen(true); }}
                                                    aria-label={`View profile for ${t.name}`}
                                                >
                                                    <Eye className="h-3.5 w-3.5" strokeWidth={1.8} />
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon-xs"
                                                    onClick={() => {
                                                        setTeacherForm({
                                                            id: t.id,
                                                            name: t.name || "",
                                                            phone: t.phone || "",
                                                            email: t.email || "",
                                                            subject_specialty: t.subject_specialty || "",
                                                            designation: t.designation || "",
                                                            // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                                            address: (t as any).address || "",
                                                        });
                                                        setTeacherDialogOpen(true);
                                                    }}
                                                    aria-label={`Edit ${t.name}`}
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
                                                            title: `Delete ${t.name}?`,
                                                            description: "Are you sure you want to delete this teacher? This action cannot be undone.",
                                                            onConfirm: () => handleDeleteTeacher(t.id),
                                                        });
                                                    }}
                                                    aria-label={`Delete ${t.name}`}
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

            {/* Teacher Dialog */}
            <Dialog open={teacherDialogOpen} onOpenChange={setTeacherDialogOpen}>
                <DialogContent className="w-[95vw] sm:max-w-2xl md:max-w-3xl max-h-[92vh] overflow-y-auto rounded-lg p-4 sm:p-6">
                    <DialogHeader>
                        <DialogTitle className="text-lg sm:text-xl font-bold">{teacherForm.id ? "Edit" : "Add"} Teacher</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Name *</Label>
                                <Input value={teacherForm.name} onChange={(e) => setTeacherForm((p) => ({ ...p, name: e.target.value }))} placeholder="Teacher name" />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Designation / Role</Label>
                                <Input value={teacherForm.designation} onChange={(e) => setTeacherForm((p) => ({ ...p, designation: e.target.value }))} placeholder="e.g. Senior Teacher" />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Subject Specialty</Label>
                                <Input value={teacherForm.subject_specialty} onChange={(e) => setTeacherForm((p) => ({ ...p, subject_specialty: e.target.value }))} placeholder="e.g. Mathematics" />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Phone</Label>
                                <Input value={teacherForm.phone} onChange={(e) => setTeacherForm((p) => ({ ...p, phone: e.target.value }))} placeholder="01XXXXXXXXX" />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>Email</Label>
                                <Input value={teacherForm.email} onChange={(e) => setTeacherForm((p) => ({ ...p, email: e.target.value }))} placeholder="email@example.com" />
                            </div>
                        </div>

                        {/* Cascading Address Picker */}
                        <AddressPicker
                            value={teacherForm.address}
                            onChange={(formatted) => setTeacherForm((p) => ({ ...p, address: formatted }))}
                            idPrefix="teacher-reg"
                            label="Teacher Address"
                        />

                        <Button onClick={handleSaveTeacher} disabled={submitting} className="mt-2 font-semibold shadow-xs">
                            {submitting ? "Saving..." : teacherForm.id ? "Update" : "Save"}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <TeacherProfileSheet
                open={profileDialogOpen}
                onOpenChange={setProfileDialogOpen}
                teacherId={selectedTeacherId}
                onTeacherUpdated={loadData}
                onRequestEdit={(t) => {
                    setTeacherForm({
                        id: t.id,
                        name: t.name || "",
                        phone: t.phone || "",
                        email: t.email || "",
                        subject_specialty: t.subject_specialty || "",
                        designation: t.designation || "",
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        address: (t as any).address || "",
                    });
                    setTeacherDialogOpen(true);
                }}
                onRequestDelete={(t) => handleDeleteTeacher(t.id)}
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

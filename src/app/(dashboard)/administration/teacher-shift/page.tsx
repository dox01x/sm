"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { TEACHER_COLUMNS } from "@/lib/supabase/select-columns";
import type { Teacher, TeacherShift, LeaveRequest } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/page-header";
import { UserCog, Plus, Trash2, CheckCircle, XCircle, Calendar, Clock, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface RoutineSlotRow {
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    classes: { name: string } | { name: string }[] | null;
    sections: { name: string } | { name: string }[] | null;
    subjects: { name: string } | { name: string }[] | null;
}

interface ClassToCoverItem {
    date: string;
    routine: RoutineSlotRow;
}

function getNamedRelation(rel: { name: string } | { name: string }[] | null | undefined, fallback: string): string {
    if (!rel) return fallback;
    if (Array.isArray(rel)) return rel[0]?.name || fallback;
    return rel.name || fallback;
}

export default function TeacherShiftPage() {
    const supabase = useMemo(() => createClient(), []);

    const [teachers, setTeachers] = useState<Teacher[]>([]);
    const [shifts, setShifts] = useState<TeacherShift[]>([]);
    const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
    const [loading, setLoading] = useState(true);
    const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
    const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [shiftForm, setShiftForm] = useState({
        id: "",
        teacher_id: "",
        shift_date: "",
        start_time: "08:00",
        end_time: "14:00",
        duty_type: "regular",
        notes: "",
    });

    const [leaveForm, setLeaveForm] = useState({
        teacher_id: "",
        start_date: "",
        end_date: "",
        reason: "",
    });

    const [classesToCover, setClassesToCover] = useState<ClassToCoverItem[]>([]);
    const [allRoutines, setAllRoutines] = useState<{ teacher_id: string | null; day_of_week: number; start_time: string; end_time: string }[]>([]);
    const [proxyAssignments, setProxyAssignments] = useState<Record<string, string>>({}); // "date_routineId" -> proxyTeacherId
    const [deleteShiftConfirm, setDeleteShiftConfirm] = useState<{ open: boolean; id: string | null; loading: boolean }>({
        open: false,
        id: null,
        loading: false,
    });

    const getDatesInRange = useCallback((start: string, end: string) => {
        const dates = [];
        const current = new Date(start + "T00:00:00");
        const endDate = new Date(end + "T00:00:00");
        while (current <= endDate) {
            dates.push(new Date(current));
            current.setDate(current.getDate() + 1);
        }
        return dates;
    }, []);

    const dateToSchoolDay = (date: Date) => {
        const map = { 6: 0, 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: -1 };
        return map[date.getDay() as keyof typeof map];
    };

    useEffect(() => {
        if (leaveForm.teacher_id && leaveForm.start_date && leaveForm.end_date && new Date(leaveForm.end_date + "T00:00:00") >= new Date(leaveForm.start_date + "T00:00:00")) {
            const fetchRoutines = async () => {
                const dates = getDatesInRange(leaveForm.start_date, leaveForm.end_date);
                const daysToFetch = [...new Set(dates.map(dateToSchoolDay).filter(d => d !== -1))];
                if (daysToFetch.length === 0) {
                    setClassesToCover([]);
                    return;
                }
                const { data } = await supabase
                    .from("class_routines")
                    .select(`
                        id, day_of_week, start_time, end_time,
                        classes(name), sections(name), subjects(name)
                    `)
                    .eq("teacher_id", leaveForm.teacher_id)
                    .in("day_of_week", daysToFetch);

                if (data) {
                    const typedData = data as RoutineSlotRow[];
                    const cover: ClassToCoverItem[] = [];
                    for (const d of dates) {
                        const day = dateToSchoolDay(d);
                        const routinesForDay = typedData.filter((r) => r.day_of_week === day);
                        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                        for (const r of routinesForDay) {
                            cover.push({
                                date: dateStr,
                                routine: r,
                            });
                        }
                    }
                    setClassesToCover(cover);
                }
            };
            void fetchRoutines();
        } else {
            setClassesToCover([]);
        }
    }, [leaveForm.teacher_id, leaveForm.start_date, leaveForm.end_date, supabase, getDatesInRange]);

    useEffect(() => {
        (async () => {
            const [teachersRes, routinesRes] = await Promise.all([
                supabase.from("teachers").select(TEACHER_COLUMNS).order("name"),
                supabase.from("class_routines").select("teacher_id, day_of_week, start_time, end_time"),
            ]);
            setTeachers(teachersRes.data || []);
            setAllRoutines(routinesRes.data || []);
            setLoading(false);
        })();
    }, [supabase]);

    const getSuggestedSubstitutes = useCallback(
        (dayOfWeek: number, startTime: string, endTime: string, subjectName: string) => {
            const busyTeachers = new Set<string>();
            allRoutines.forEach((r) => {
                if (!r.teacher_id || r.day_of_week !== dayOfWeek) return;
                if (r.start_time < endTime && startTime < r.end_time) {
                    busyTeachers.add(r.teacher_id);
                }
            });
            const subjLower = subjectName.toLowerCase();
            return teachers
                .filter((t) => t.id !== leaveForm.teacher_id)
                .map((t) => ({
                    teacher: t,
                    isFree: !busyTeachers.has(t.id),
                    subjectMatch: Boolean(
                        t.subject_specialty && subjLower && t.subject_specialty.toLowerCase().includes(subjLower)
                    ),
                    proxyCount: Number(t.proxy_count || 0),
                }))
                .sort((a, b) => {
                    if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
                    if (a.subjectMatch !== b.subjectMatch) return a.subjectMatch ? -1 : 1;
                    return a.proxyCount - b.proxyCount;
                });
        },
        [allRoutines, teachers, leaveForm.teacher_id]
    );

    const handleAutoSuggestProxies = () => {
        const next: Record<string, string> = { ...proxyAssignments };
        let assignedCount = 0;
        classesToCover.forEach((c) => {
            const key = `${c.date}_${c.routine.id}`;
            const subjectName = getNamedRelation(c.routine.subjects, "");
            const ranked = getSuggestedSubstitutes(
                c.routine.day_of_week,
                c.routine.start_time,
                c.routine.end_time,
                subjectName
            );
            const best = ranked.find((r) => r.isFree) || ranked[0];
            if (best) {
                next[key] = best.teacher.id;
                assignedCount++;
            }
        });
        setProxyAssignments(next);
        if (assignedCount > 0) {
            toast.success(`Suggested substitutes for ${assignedCount} class slot(s) based on availability & load.`);
        }
    };

    const loadShifts = useCallback(async () => {
        const res = await fetch("/api/administration/teacher-shift");
        const result = await res.json();
        if (result.success) setShifts(result.data || []);
    }, []);

    const loadLeaves = useCallback(async () => {
        const res = await fetch("/api/administration/teacher-shift?type=leave");
        const result = await res.json();
        if (result.success) setLeaveRequests(result.data || []);
    }, []);

    useEffect(() => { loadShifts(); loadLeaves(); }, [loadShifts, loadLeaves]);

    const getTeacherName = (id: string) => teachers.find((t) => t.id === id)?.name || "—";

    const handleSaveShift = async () => {
        if (!shiftForm.teacher_id || !shiftForm.shift_date || !shiftForm.start_time || !shiftForm.end_time) {
            toast.error("Please fill in all required fields");
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch("/api/administration/teacher-shift", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(shiftForm),
            });
            const result = await res.json();
            if (!result.success) { toast.error(result.error); return; }
            toast.success(shiftForm.id ? "Shift updated" : "Shift added");
            setShiftDialogOpen(false);
            loadShifts();
        } catch {
            toast.error("Failed to save shift");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSaveLeave = async () => {
        if (!leaveForm.teacher_id || !leaveForm.start_date || !leaveForm.end_date) {
            toast.error("Please fill in all required fields");
            return;
        }

        const proxies = Object.entries(proxyAssignments).map(([key, proxy_teacher_id]) => {
            const [date, routine_id] = key.split("_");
            return { date, routine_id, proxy_teacher_id };
        });

        setSubmitting(true);
        try {
            const res = await fetch("/api/administration/teacher-shift", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: "leave", ...leaveForm, proxies }),
            });
            const result = await res.json();
            if (!result.success) { toast.error(result.error); return; }
            toast.success("Leave request submitted");
            setLeaveDialogOpen(false);
            loadLeaves();
        } catch {
            toast.error("Failed to submit leave request");
        } finally {
            setSubmitting(false);
        }
    };

    const handleLeaveAction = async (id: string, status: "approved" | "rejected") => {
        try {
            const res = await fetch("/api/administration/teacher-shift", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: "leave_update", id, status }),
            });
            const result = await res.json();
            if (!result.success) { toast.error(result.error); return; }
            toast.success(`Leave ${status}`);
            loadLeaves();
        } catch {
            toast.error("Failed to update leave");
        }
    };

    const confirmDeleteShift = async () => {
        if (!deleteShiftConfirm.id) return;
        setDeleteShiftConfirm((prev) => ({ ...prev, loading: true }));
        try {
            const res = await fetch(`/api/administration/teacher-shift?id=${deleteShiftConfirm.id}`, { method: "DELETE" });
            const result = await res.json();
            if (!result.success) {
                toast.error(result.error);
                setDeleteShiftConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            toast.success("Shift deleted");
            setDeleteShiftConfirm({ open: false, id: null, loading: false });
            loadShifts();
        } catch {
            toast.error("Failed to delete shift");
            setDeleteShiftConfirm((prev) => ({ ...prev, loading: false }));
        }
    };

    const dutyTypeVariant = (type: string): "secondary" | "default" | "info" => {
        const map: Record<string, "secondary" | "default" | "info"> = {
            regular: "secondary",
            exam_duty: "info",
            extra: "default",
        };
        return map[type] || "secondary";
    };

    const statusVariant = (status: string): "warning" | "success" | "destructive" | "secondary" => {
        const map: Record<string, "warning" | "success" | "destructive"> = {
            pending: "warning",
            approved: "success",
            rejected: "destructive",
        };
        return map[status] || "secondary";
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
                icon={UserCog}
                title="Teacher Shifts & Duty"
            />

            <Tabs defaultValue="shifts" className="space-y-6">
                <div className="w-full overflow-x-auto no-scrollbar">
                    <TabsList className="w-max md:w-full justify-start">
                        <TabsTrigger value="shifts" className="gap-2">
                            <Calendar className="h-4 w-4" strokeWidth={1.5} />
                            Duty Roster
                        </TabsTrigger>
                        <TabsTrigger value="leaves" className="gap-2">
                            <Clock className="h-4 w-4" strokeWidth={1.5} />
                            Leave Requests
                            {leaveRequests.filter((l) => l.status === "pending").length > 0 && (
                                <Badge variant="secondary" className="ml-1.5 h-5 px-1.5 text-[10px] bg-primary/10 text-primary border-0 font-mono">
                                    {leaveRequests.filter((l) => l.status === "pending").length}
                                </Badge>
                            )}
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="shifts" className="space-y-4">
                    <div className="flex justify-end">
                        <Button className="bg-primary text-primary-foreground hover:bg-primary/90 transition-all duration-200 " onClick={() => {
 setShiftForm({ id: "", teacher_id: "", shift_date: "", start_time: "08:00", end_time: "14:00", duty_type: "regular", notes: "" });
 setShiftDialogOpen(true);
 }}>
                            <Plus size={16} strokeWidth={1.75} className=" mr-1" /> Add Shift
                        </Button>
                    </div>

                    {shifts.length === 0 ? (
                        <Card className="border-dashed border-2 border-border bg-transparent shadow-none">
                            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                                <UserCog className="h-12 w-12 text-muted-foreground/40 mb-4" strokeWidth={1.75} />
                                <h3 className="font-semibold text-lg text-foreground mb-1">No Shifts Assigned</h3>
                                <p className="text-sm text-muted-foreground max-w-sm">Click &quot;Add Shift&quot; to assign a duty shift to a teacher.</p>
                            </CardContent>
                        </Card>
                    ) : (
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm flex items-center gap-2 text-foreground">
                                    <UserCog className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
                                    Duty Roster
                                    <Badge variant="secondary" className="text-[10px] px-1.5 bg-muted text-muted-foreground border-0">{shifts.length}</Badge>
                                </CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Teacher</TableHead>
                                                <TableHead>Date</TableHead>
                                                <TableHead>Time</TableHead>
                                                <TableHead>Type</TableHead>
                                                <TableHead>Notes</TableHead>
                                                <TableHead className="w-[60px]">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {shifts.map((s) => (
                                                <TableRow key={s.id}>
                                                    <TableCell className="font-medium">{getTeacherName(s.teacher_id)}</TableCell>
                                                    <TableCell>{s.shift_date}</TableCell>
                                                    <TableCell className="text-muted-foreground">{s.start_time} — {s.end_time}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={dutyTypeVariant(s.duty_type)} className="capitalize">{s.duty_type.replace("_", " ")}</Badge>
                                                    </TableCell>
                                                    <TableCell className="text-muted-foreground text-sm max-w-[150px] truncate">{s.notes || "—"}</TableCell>
                                                    <TableCell>
                                                        <Button size="icon-xs" variant="ghost" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors" onClick={() => setDeleteShiftConfirm({ open: true, id: s.id, loading: false })} aria-label="Delete Shift">
                                                            <Trash2 size={14} strokeWidth={1.75} />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>

                <TabsContent value="leaves" className="space-y-4">
                    <div className="flex justify-end">
                        <Button className="bg-primary text-primary-foreground hover:bg-primary/90 transition-all duration-200 " onClick={() => {
 setLeaveForm({ teacher_id: "", start_date: "", end_date: "", reason: "" });
 setProxyAssignments({});
 setLeaveDialogOpen(true);
 }}>
                            <Plus size={16} strokeWidth={1.75} className=" mr-1" /> Request Leave
                        </Button>
                    </div>

                    {leaveRequests.length === 0 ? (
                        <Card className="border-dashed border-2 border-border bg-transparent shadow-none">
                            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                                <UserCog className="h-12 w-12 text-muted-foreground/40 mb-4" strokeWidth={1.75} />
                                <h3 className="font-semibold text-lg text-foreground mb-1">No Leave Requests</h3>
                                <p className="text-sm text-muted-foreground max-w-sm">No leave requests have been submitted.</p>
                            </CardContent>
                        </Card>
                    ) : (
                        <Card>
                            <CardContent className="pt-4">
                                <div className="overflow-x-auto">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Teacher</TableHead>
                                                <TableHead>From</TableHead>
                                                <TableHead>To</TableHead>
                                                <TableHead>Reason</TableHead>
                                                <TableHead>Status</TableHead>
                                                <TableHead className="w-[100px]">Actions</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {leaveRequests.map((l) => (
                                                <TableRow key={l.id}>
                                                    <TableCell className="font-medium">{getTeacherName(l.teacher_id)}</TableCell>
                                                    <TableCell>{l.start_date}</TableCell>
                                                    <TableCell>{l.end_date}</TableCell>
                                                    <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">{l.reason || "—"}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={statusVariant(l.status)} className="capitalize">{l.status}</Badge>
                                                    </TableCell>
                                                    <TableCell>
                                                        {l.status === "pending" && (
                                                            <div className="flex items-center gap-1">
                                                                <Button
                                                                    size="icon-xs"
                                                                    variant="ghost"
                                                                    aria-label={`Approve leave request for ${getTeacherName(l.teacher_id)}`}
                                                                    title="Approve leave"
                                                                    className="text-[var(--success-text)] hover:bg-[var(--success-bg)] hover:text-[var(--success-text)]"
                                                                    onClick={() => handleLeaveAction(l.id, "approved")}
                                                                >
                                                                    <CheckCircle className="h-4 w-4" strokeWidth={1.5} />
                                                                </Button>
                                                                <Button
                                                                    size="icon-xs"
                                                                    variant="ghost"
                                                                    aria-label={`Reject leave request for ${getTeacherName(l.teacher_id)}`}
                                                                    title="Reject leave"
                                                                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                    onClick={() => handleLeaveAction(l.id, "rejected")}
                                                                >
                                                                    <XCircle className="h-4 w-4 transition-colors" strokeWidth={1.5} />
                                                                </Button>
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    )}
                </TabsContent>
            </Tabs>

            {/* Shift Dialog */}
            <Dialog open={shiftDialogOpen} onOpenChange={(open) => { setShiftDialogOpen(open); if (open) setTimeout(() => document.getElementById("shift-date")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{shiftForm.id ? "Edit" : "Add"} Duty Shift</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSaveShift(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label>Teacher *</Label>
                            <Select value={shiftForm.teacher_id} onValueChange={(v) => setShiftForm((p) => ({ ...p, teacher_id: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select Teacher" /></SelectTrigger>
                                <SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Date *</Label>
                            <Input id="shift-date" type="date" value={shiftForm.shift_date} onChange={(e) => setShiftForm((p) => ({ ...p, shift_date: e.target.value }))} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>Start Time *</Label>
                                <Input id="shift-start-time" type="time" value={shiftForm.start_time} onChange={(e) => setShiftForm((p) => ({ ...p, start_time: e.target.value }))} />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>End Time *</Label>
                                <Input type="time" value={shiftForm.end_time} onChange={(e) => setShiftForm((p) => ({ ...p, end_time: e.target.value }))} />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Duty Type</Label>
                            <Select value={shiftForm.duty_type} onValueChange={(v) => setShiftForm((p) => ({ ...p, duty_type: v }))}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="regular">Regular</SelectItem>
                                    <SelectItem value="exam_duty">Exam Duty</SelectItem>
                                    <SelectItem value="extra">Extra</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Notes</Label>
                            <Textarea value={shiftForm.notes} onChange={(e) => setShiftForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional notes..." rows={2} />
                        </div>
                        <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-border/50">
                            <Button type="button" variant="outline" onClick={() => setShiftDialogOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={submitting}>
                                {submitting ? "Saving..." : shiftForm.id ? "Update" : "Add Shift"}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Leave Dialog */}
            <Dialog open={leaveDialogOpen} onOpenChange={(open) => { setLeaveDialogOpen(open); if (open) setTimeout(() => document.getElementById("leave-start-date")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Request Leave</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); handleSaveLeave(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label>Teacher *</Label>
                            <Select value={leaveForm.teacher_id} onValueChange={(v) => setLeaveForm((p) => ({ ...p, teacher_id: v }))}>
                                <SelectTrigger><SelectValue placeholder="Select Teacher" /></SelectTrigger>
                                <SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label>From Date *</Label>
                                <Input id="leave-start-date" type="date" value={leaveForm.start_date} onChange={(e) => setLeaveForm((p) => ({ ...p, start_date: e.target.value }))} />
                            </div>
                            <div className="grid gap-1.5">
                                <Label>To Date *</Label>
                                <Input id="leave-end-date" type="date" value={leaveForm.end_date} onChange={(e) => setLeaveForm((p) => ({ ...p, end_date: e.target.value }))} />
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label>Reason</Label>
                            <Textarea value={leaveForm.reason} onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Reason for leave..." rows={2} />
                        </div>

                        {classesToCover.length > 0 && (
                            <div className="grid gap-2 border-t border-border pt-3 mt-2 max-h-[250px] overflow-y-auto pr-2">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <Label className="text-sm font-semibold text-foreground">Proxy Assignments</Label>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={handleAutoSuggestProxies}
                                        className="gap-1 text-xs h-7"
                                    >
                                        <UserCheck className="h-3 w-3 text-primary" /> Suggest Substitutes
                                    </Button>
                                </div>
                                {classesToCover.map((c, i) => {
                                    const key = `${c.date}_${c.routine.id}`;
                                    const classItem = getNamedRelation(c.routine.classes, "Class");
                                    const subjectItem = getNamedRelation(c.routine.subjects, "Subject");
                                    const rankedSubs = getSuggestedSubstitutes(
                                        c.routine.day_of_week,
                                        c.routine.start_time,
                                        c.routine.end_time,
                                        subjectItem
                                    );
                                    return (
                                        <div key={i} className="flex flex-col gap-2 p-3 rounded-lg bg-muted/50 border-0">
                                            <div className="flex justify-between items-center text-xs text-muted-foreground font-medium">
                                                <span>{c.date} ({c.routine.start_time} - {c.routine.end_time})</span>
                                                <Badge variant="outline" className="text-[10px] bg-card border border-border text-foreground">{classItem} - {subjectItem}</Badge>
                                            </div>
                                            <Select value={proxyAssignments[key] || "unassigned"} onValueChange={(v) => setProxyAssignments(p => ({ ...p, [key]: v }))}>
                                                <SelectTrigger className="h-9 text-xs border border-border bg-card shadow-xs font-medium"><SelectValue placeholder="Select Proxy Teacher" /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="unassigned" disabled>Select Proxy Teacher</SelectItem>
                                                    {rankedSubs.map(({ teacher: t, isFree, subjectMatch, proxyCount }) => (
                                                        <SelectItem key={t.id} value={t.id}>
                                                            {t.name}{isFree ? " (Free)" : " (Busy)"}{subjectMatch ? " ★" : ""}{proxyCount > 0 ? ` [${proxyCount}x]` : ""}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <Button type="submit" disabled={submitting} className="mt-2">
                            {submitting ? "Submitting..." : "Submit Leave Request"}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>

            <ConfirmDialog
                open={deleteShiftConfirm.open}
                onOpenChange={(open) => setDeleteShiftConfirm((prev) => ({ ...prev, open }))}
                title="Delete Teacher Shift?"
                description="Are you sure you want to delete this shift assignment? This action cannot be undone."
                confirmLabel="Delete Shift"
                variant="destructive"
                loading={deleteShiftConfirm.loading}
                onConfirm={confirmDeleteShift}
            />
        </div>
    );
}

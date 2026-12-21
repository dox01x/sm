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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/page-header";
import { UserCog, Plus, Trash2, CheckCircle, XCircle, Calendar, Clock, UserCheck, Search, AlertCircle, RotateCcw } from "lucide-react";
import { formatDhakaDate } from "@/lib/date-utils";
import { compareEnglishNames, sortByEnglishName } from "@/lib/utils";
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
    const [loadError, setLoadError] = useState<string | null>(null);
    const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
    const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [shiftErrors, setShiftErrors] = useState<{ teacher_id?: string; shift_date?: string; start_time?: string; end_time?: string }>({});
    const [leaveErrors, setLeaveErrors] = useState<{ teacher_id?: string; start_date?: string; end_date?: string }>({});
    const [shiftSearch, setShiftSearch] = useState("");
    const [shiftTypeFilter, setShiftTypeFilter] = useState("all");
    const [shiftDateFilter, setShiftDateFilter] = useState("");
    const [leaveSearch, setLeaveSearch] = useState("");
    const [leaveStatusFilter, setLeaveStatusFilter] = useState("all");
    const [leaveDateFilter, setLeaveDateFilter] = useState("");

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
                const { data, error } = await supabase
                    .from("class_routines")
                    .select(`
                        id, day_of_week, start_time, end_time,
                        classes(name), sections(name), subjects(name)
                    `)
                    .eq("teacher_id", leaveForm.teacher_id)
                    .in("day_of_week", daysToFetch);

                if (error) {
                    toast.error(`Failed to load teacher classes: ${error.message}`);
                    setClassesToCover([]);
                    return;
                }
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

    const loadTeachersAndRoutines = useCallback(async () => {
        const [teachersRes, routinesRes] = await Promise.all([
            supabase.from("teachers").select(TEACHER_COLUMNS).order("name"),
            supabase.from("class_routines").select("teacher_id, day_of_week, start_time, end_time"),
        ]);
        if (teachersRes.error) {
            throw new Error(teachersRes.error.message || "Failed to load teachers.");
        }
        if (routinesRes.error) {
            throw new Error(routinesRes.error.message || "Failed to load class routines.");
        }
        setTeachers(sortByEnglishName(teachersRes.data || []));
        setAllRoutines(routinesRes.data || []);
    }, [supabase]);

    const loadShifts = useCallback(async () => {
        const res = await fetch("/api/administration/teacher-shift");
        if (!res.ok) {
            let errMsg = `Failed to load duty shifts (${res.status})`;
            try {
                const errJson = (await res.json()) as { error?: string };
                if (errJson?.error) errMsg = errJson.error;
            } catch { /* non-JSON */ }
            throw new Error(errMsg);
        }
        const result = await res.json();
        if (!result.success) {
            throw new Error(result.error || "Failed to load duty shifts.");
        }
        setShifts(result.data || []);
    }, []);

    const loadLeaves = useCallback(async () => {
        const res = await fetch("/api/administration/teacher-shift?type=leave");
        if (!res.ok) {
            let errMsg = `Failed to load leave requests (${res.status})`;
            try {
                const errJson = (await res.json()) as { error?: string };
                if (errJson?.error) errMsg = errJson.error;
            } catch { /* non-JSON */ }
            throw new Error(errMsg);
        }
        const result = await res.json();
        if (!result.success) {
            throw new Error(result.error || "Failed to load leave requests.");
        }
        setLeaveRequests(result.data || []);
    }, []);

    const loadAllData = useCallback(async () => {
        setLoadError(null);
        setLoading(true);
        try {
            await Promise.all([
                loadTeachersAndRoutines(),
                loadShifts(),
                loadLeaves(),
            ]);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to load shift and leave data.";
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, [loadTeachersAndRoutines, loadShifts, loadLeaves]);

    useEffect(() => {
        void loadAllData();
    }, [loadAllData]);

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
                    return (
                        a.proxyCount - b.proxyCount ||
                        compareEnglishNames(a.teacher.name, b.teacher.name)
                    );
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

    const getTeacherName = useCallback(
        (id: string) => teachers.find((t) => t.id === id)?.name || "—",
        [teachers]
    );

    const filteredShifts = useMemo(() => {
        const q = shiftSearch.trim().toLowerCase();
        return shifts.filter((s) => {
            if (shiftTypeFilter !== "all" && s.duty_type !== shiftTypeFilter) return false;
            if (shiftDateFilter && s.shift_date !== shiftDateFilter) return false;
            if (!q) return true;
            return (
                getTeacherName(s.teacher_id).toLowerCase().includes(q) ||
                (s.notes || "").toLowerCase().includes(q) ||
                s.duty_type.toLowerCase().includes(q)
            );
        });
    }, [shifts, shiftSearch, shiftTypeFilter, shiftDateFilter, getTeacherName]);

    const filteredLeaves = useMemo(() => {
        const q = leaveSearch.trim().toLowerCase();
        return leaveRequests.filter((l) => {
            if (leaveStatusFilter !== "all" && l.status !== leaveStatusFilter) return false;
            if (leaveDateFilter && (l.start_date > leaveDateFilter || l.end_date < leaveDateFilter)) {
                return false;
            }
            if (!q) return true;
            return (
                getTeacherName(l.teacher_id).toLowerCase().includes(q) ||
                (l.reason || "").toLowerCase().includes(q)
            );
        });
    }, [leaveRequests, leaveSearch, leaveStatusFilter, leaveDateFilter, getTeacherName]);

    const handleSaveShift = async () => {
        const nextErrors: { teacher_id?: string; shift_date?: string; start_time?: string; end_time?: string } = {};
        if (!shiftForm.teacher_id) nextErrors.teacher_id = "Please select a teacher.";
        if (!shiftForm.shift_date) nextErrors.shift_date = "Shift date is required.";
        if (!shiftForm.start_time) nextErrors.start_time = "Start time is required.";
        if (!shiftForm.end_time) nextErrors.end_time = "End time is required.";
        else if (shiftForm.start_time && shiftForm.end_time <= shiftForm.start_time) {
            nextErrors.end_time = "End time must be after start time.";
        }
        if (Object.keys(nextErrors).length > 0) {
            setShiftErrors(nextErrors);
            toast.error("Please complete all required shift fields.");
            return;
        }
        setShiftErrors({});

        setSubmitting(true);
        try {
            const res = await fetch("/api/administration/teacher-shift", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(shiftForm),
            });
            if (!res.ok) {
                let errMsg = `Failed to save shift (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const result = await res.json();
            if (!result.success) { toast.error(result.error || "Failed to save shift"); return; }
            toast.success(shiftForm.id ? "Shift updated" : "Shift added");
            setShiftDialogOpen(false);
            await loadShifts().catch((e) => toast.error(e instanceof Error ? e.message : "Failed to refresh shifts"));
        } catch {
            toast.error("Failed to save shift");
        } finally {
            setSubmitting(false);
        }
    };

    const handleSaveLeave = async () => {
        const nextErrors: { teacher_id?: string; start_date?: string; end_date?: string } = {};
        if (!leaveForm.teacher_id) nextErrors.teacher_id = "Please select a teacher.";
        if (!leaveForm.start_date) nextErrors.start_date = "Start date is required.";
        if (!leaveForm.end_date) nextErrors.end_date = "End date is required.";
        else if (leaveForm.start_date && leaveForm.end_date < leaveForm.start_date) {
            nextErrors.end_date = "End date cannot be earlier than start date.";
        }
        if (Object.keys(nextErrors).length > 0) {
            setLeaveErrors(nextErrors);
            toast.error("Please complete all required leave fields.");
            return;
        }
        setLeaveErrors({});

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
            if (!res.ok) {
                let errMsg = `Failed to submit leave request (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const result = await res.json();
            if (!result.success) { toast.error(result.error || "Failed to submit leave request"); return; }
            toast.success("Leave request submitted");
            setLeaveDialogOpen(false);
            await loadLeaves().catch((e) => toast.error(e instanceof Error ? e.message : "Failed to refresh leaves"));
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
            if (!res.ok) {
                let errMsg = `Failed to update leave (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                return;
            }
            const result = await res.json();
            if (!result.success) { toast.error(result.error || "Failed to update leave"); return; }
            toast.success(`Leave ${status}`);
            await loadLeaves().catch((e) => toast.error(e instanceof Error ? e.message : "Failed to refresh leaves"));
        } catch {
            toast.error("Failed to update leave");
        }
    };

    const confirmDeleteShift = async () => {
        if (!deleteShiftConfirm.id) return;
        setDeleteShiftConfirm((prev) => ({ ...prev, loading: true }));
        try {
            const res = await fetch(`/api/administration/teacher-shift?id=${deleteShiftConfirm.id}`, { method: "DELETE" });
            if (!res.ok) {
                let errMsg = `Failed to delete shift (${res.status})`;
                try {
                    const errJson = (await res.json()) as { error?: string };
                    if (errJson?.error) errMsg = errJson.error;
                } catch { /* non-JSON */ }
                toast.error(errMsg);
                setDeleteShiftConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            const result = await res.json();
            if (!result.success) {
                toast.error(result.error || "Failed to delete shift");
                setDeleteShiftConfirm((prev) => ({ ...prev, loading: false }));
                return;
            }
            toast.success("Shift deleted");
            setDeleteShiftConfirm({ open: false, id: null, loading: false });
            await loadShifts().catch((e) => toast.error(e instanceof Error ? e.message : "Failed to refresh shifts"));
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

            {loadError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2.5 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>{loadError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadAllData()}
                        className="shrink-0"
                    >
                        <RotateCcw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}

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
                                <Badge variant="secondary" className="ml-1.5 h-6 px-1.5 text-[13px] bg-primary/10 text-primary border-0 font-mono">
                                    {leaveRequests.filter((l) => l.status === "pending").length}
                                </Badge>
                            )}
                        </TabsTrigger>
                    </TabsList>
                </div>

                <TabsContent value="shifts" className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 flex-wrap">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                            <div className="relative flex-1 min-w-[180px] sm:max-w-[240px]">
                                <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <Input
                                    id="shift-search"
                                    name="shift_search"
                                    type="search"
                                    value={shiftSearch}
                                    onChange={(e) => setShiftSearch(e.target.value)}
                                    placeholder="Search teacher or notes..."
                                    aria-label="Search duty shifts"
                                    className="pl-8"
                                />
                            </div>
                            <Select name="shift_type_filter" value={shiftTypeFilter} onValueChange={setShiftTypeFilter}>
                                <SelectTrigger id="shift-type-filter" aria-label="Filter shifts by duty type" className="w-[140px]">
                                    <SelectValue placeholder="All Types" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Duty Types</SelectItem>
                                    <SelectItem value="regular">Regular</SelectItem>
                                    <SelectItem value="exam_duty">Exam Duty</SelectItem>
                                    <SelectItem value="extra">Extra</SelectItem>
                                </SelectContent>
                            </Select>
                            <Input
                                id="shift-date-filter"
                                name="shift_date_filter"
                                type="date"
                                value={shiftDateFilter}
                                onChange={(e) => setShiftDateFilter(e.target.value)}
                                aria-label="Filter shifts by date"
                                className="w-[150px]"
                            />
                            {(shiftSearch || shiftTypeFilter !== "all" || shiftDateFilter) && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    
                                    onClick={() => {
                                        setShiftSearch("");
                                        setShiftTypeFilter("all");
                                        setShiftDateFilter("");
                                    }}
                                >
                                    Reset
                                </Button>
                            )}
                        </div>
                        <Button
                            type="button"
                            className="bg-primary text-primary-foreground hover:bg-primary-hover transition-all duration-200 shrink-0"
                            onClick={() => {
                                setShiftErrors({});
                                setShiftForm({ id: "", teacher_id: "", shift_date: "", start_time: "08:00", end_time: "14:00", duty_type: "regular", notes: "" });
                                setShiftDialogOpen(true);
                            }}
                        >
                            <Plus size={16} strokeWidth={1.75} className="mr-1" /> Add Shift
                        </Button>
                    </div>

                    {filteredShifts.length === 0 ? (
                        <Card className="border-dashed border-2 border-border bg-transparent">
                            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                                <UserCog className="h-12 w-12 text-text-muted mb-4" strokeWidth={1.75} />
                                <h2 className="font-semibold text-lg text-foreground mb-1">
                                    {shifts.length === 0 ? "No Shifts Assigned" : "No Matching Shifts"}
                                </h2>
                                <p className="text-sm text-muted-foreground max-w-sm">
                                    {shifts.length === 0
                                        ? 'Click "Add Shift" to assign a duty shift to a teacher.'
                                        : "Try adjusting your search, duty type, or date filter."}
                                </p>
                            </CardContent>
                        </Card>
                    ) : (
                        <Card>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm flex items-center gap-2 text-foreground">
                                    <UserCog className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
                                    Duty Roster
                                    <Badge variant="secondary" className="text-[13px] px-1.5 bg-surface-sunken text-muted-foreground border-0">{filteredShifts.length}</Badge>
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
                                            {filteredShifts.map((s) => (
                                                <TableRow key={s.id}>
                                                    <TableCell className="font-medium">{getTeacherName(s.teacher_id)}</TableCell>
                                                    <TableCell>{formatDhakaDate(s.shift_date)}</TableCell>
                                                    <TableCell className="text-muted-foreground">{s.start_time} — {s.end_time}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={dutyTypeVariant(s.duty_type)} className="capitalize">{s.duty_type.replace("_", " ")}</Badge>
                                                    </TableCell>
                                                    <TableCell className="text-muted-foreground text-sm max-w-[150px] truncate">{s.notes || "—"}</TableCell>
                                                    <TableCell>
                                                        <Button
                                                            type="button"
                                                            size="icon-xs"
                                                            variant="ghost"
                                                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                                                            onClick={() => setDeleteShiftConfirm({ open: true, id: s.id, loading: false })}
                                                            aria-label={`Delete shift for ${getTeacherName(s.teacher_id)} on ${formatDhakaDate(s.shift_date)}`}
                                                        >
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
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 flex-wrap">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                            <div className="relative flex-1 min-w-[180px] sm:max-w-[240px]">
                                <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <Input
                                    id="leave-search"
                                    name="leave_search"
                                    type="search"
                                    value={leaveSearch}
                                    onChange={(e) => setLeaveSearch(e.target.value)}
                                    placeholder="Search teacher or reason..."
                                    aria-label="Search leave requests"
                                    className="pl-8"
                                />
                            </div>
                            <Select name="leave_status_filter" value={leaveStatusFilter} onValueChange={setLeaveStatusFilter}>
                                <SelectTrigger id="leave-status-filter" aria-label="Filter leave requests by status" className="w-[140px]">
                                    <SelectValue placeholder="All Statuses" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All Statuses</SelectItem>
                                    <SelectItem value="pending">Pending</SelectItem>
                                    <SelectItem value="approved">Approved</SelectItem>
                                    <SelectItem value="rejected">Rejected</SelectItem>
                                </SelectContent>
                            </Select>
                            <Input
                                id="leave-date-filter"
                                name="leave_date_filter"
                                type="date"
                                value={leaveDateFilter}
                                onChange={(e) => setLeaveDateFilter(e.target.value)}
                                aria-label="Filter leaves by date"
                                className="w-[150px]"
                            />
                            {(leaveSearch || leaveStatusFilter !== "all" || leaveDateFilter) && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    
                                    onClick={() => {
                                        setLeaveSearch("");
                                        setLeaveStatusFilter("all");
                                        setLeaveDateFilter("");
                                    }}
                                >
                                    Reset
                                </Button>
                            )}
                        </div>
                        <Button
                            type="button"
                            className="bg-primary text-primary-foreground hover:bg-primary-hover transition-all duration-200 shrink-0"
                            onClick={() => {
                                setLeaveErrors({});
                                setLeaveForm({ teacher_id: "", start_date: "", end_date: "", reason: "" });
                                setProxyAssignments({});
                                setLeaveDialogOpen(true);
                            }}
                        >
                            <Plus size={16} strokeWidth={1.75} className="mr-1" /> Request Leave
                        </Button>
                    </div>

                    {filteredLeaves.length === 0 ? (
                        <Card className="border-dashed border-2 border-border bg-transparent">
                            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                                <UserCog className="h-12 w-12 text-text-muted mb-4" strokeWidth={1.75} />
                                <h2 className="font-semibold text-lg text-foreground mb-1">
                                    {leaveRequests.length === 0 ? "No Leave Requests" : "No Matching Leave Requests"}
                                </h2>
                                <p className="text-sm text-muted-foreground max-w-sm">
                                    {leaveRequests.length === 0
                                        ? "No leave requests have been submitted."
                                        : "Try adjusting your search, status, or date filter."}
                                </p>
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
                                            {filteredLeaves.map((l) => (
                                                <TableRow key={l.id}>
                                                    <TableCell className="font-medium">{getTeacherName(l.teacher_id)}</TableCell>
                                                    <TableCell>{formatDhakaDate(l.start_date)}</TableCell>
                                                    <TableCell>{formatDhakaDate(l.end_date)}</TableCell>
                                                    <TableCell className="text-muted-foreground text-sm max-w-[200px] truncate">{l.reason || "—"}</TableCell>
                                                    <TableCell>
                                                        <Badge variant={statusVariant(l.status)} className="capitalize">{l.status}</Badge>
                                                    </TableCell>
                                                    <TableCell>
                                                        {l.status === "pending" && (
                                                            <div className="flex items-center gap-1">
                                                                <Button
                                                                    type="button"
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
                                                                    type="button"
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
            <Dialog open={shiftDialogOpen} onOpenChange={(open) => { setShiftDialogOpen(open); if (!open) setShiftErrors({}); if (open) setTimeout(() => document.getElementById("shift-date")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>{shiftForm.id ? "Edit" : "Add"} Duty Shift</DialogTitle>
                        <DialogDescription className="sr-only">
                            Assign or update a teacher duty shift schedule.
                        </DialogDescription>
                    </DialogHeader>
                    <form noValidate onSubmit={(e) => { e.preventDefault(); void handleSaveShift(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="shift-teacher">Teacher *</Label>
                            <Select
                                value={shiftForm.teacher_id}
                                onValueChange={(v) => {
                                    if (shiftErrors.teacher_id) setShiftErrors((p) => ({ ...p, teacher_id: undefined }));
                                    setShiftForm((p) => ({ ...p, teacher_id: v }));
                                }}
                            >
                                <SelectTrigger
                                    id="shift-teacher"
                                    aria-invalid={Boolean(shiftErrors.teacher_id)}
                                    className={shiftErrors.teacher_id ? "border-[var(--danger-border)]" : undefined}
                                >
                                    <SelectValue placeholder="Select Teacher" />
                                </SelectTrigger>
                                <SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent>
                            </Select>
                            {shiftErrors.teacher_id && (
                                <p role="alert" className="text-xs text-[var(--danger-text)]">{shiftErrors.teacher_id}</p>
                            )}
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="shift-date">Date *</Label>
                            <Input
                                id="shift-date"
                                name="shift_date"
                                type="date"
                                value={shiftForm.shift_date}
                                aria-invalid={Boolean(shiftErrors.shift_date)}
                                className={shiftErrors.shift_date ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                onChange={(e) => {
                                    if (shiftErrors.shift_date) setShiftErrors((p) => ({ ...p, shift_date: undefined }));
                                    setShiftForm((p) => ({ ...p, shift_date: e.target.value }));
                                }}
                            />
                            {shiftErrors.shift_date && (
                                <p role="alert" className="text-xs text-[var(--danger-text)]">{shiftErrors.shift_date}</p>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="shift-start-time">Start Time *</Label>
                                <Input
                                    id="shift-start-time"
                                    name="start_time"
                                    type="time"
                                    value={shiftForm.start_time}
                                    aria-invalid={Boolean(shiftErrors.start_time)}
                                    className={shiftErrors.start_time ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                    onChange={(e) => {
                                        if (shiftErrors.start_time) setShiftErrors((p) => ({ ...p, start_time: undefined }));
                                        setShiftForm((p) => ({ ...p, start_time: e.target.value }));
                                    }}
                                />
                                {shiftErrors.start_time && (
                                    <p role="alert" className="text-xs text-[var(--danger-text)]">{shiftErrors.start_time}</p>
                                )}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="shift-end-time">End Time *</Label>
                                <Input
                                    id="shift-end-time"
                                    name="end_time"
                                    type="time"
                                    value={shiftForm.end_time}
                                    aria-invalid={Boolean(shiftErrors.end_time)}
                                    className={shiftErrors.end_time ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                    onChange={(e) => {
                                        if (shiftErrors.end_time) setShiftErrors((p) => ({ ...p, end_time: undefined }));
                                        setShiftForm((p) => ({ ...p, end_time: e.target.value }));
                                    }}
                                />
                                {shiftErrors.end_time && (
                                    <p role="alert" className="text-xs text-[var(--danger-text)]">{shiftErrors.end_time}</p>
                                )}
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="shift-duty-type">Duty Type</Label>
                            <Select name="duty_type" value={shiftForm.duty_type} onValueChange={(v) => setShiftForm((p) => ({ ...p, duty_type: v }))}>
                                <SelectTrigger id="shift-duty-type"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="regular">Regular</SelectItem>
                                    <SelectItem value="exam_duty">Exam Duty</SelectItem>
                                    <SelectItem value="extra">Extra</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="shift-notes">Notes</Label>
                            <Textarea id="shift-notes" name="notes" value={shiftForm.notes} onChange={(e) => setShiftForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Optional notes..." rows={2} />
                        </div>
                        <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-border">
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
            <Dialog open={leaveDialogOpen} onOpenChange={(open) => { setLeaveDialogOpen(open); if (!open) setLeaveErrors({}); if (open) setTimeout(() => document.getElementById("leave-start-date")?.focus(), 100); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Request Leave</DialogTitle>
                        <DialogDescription className="sr-only">
                            Submit a teacher leave request for review.
                        </DialogDescription>
                    </DialogHeader>
                    <form noValidate onSubmit={(e) => { e.preventDefault(); void handleSaveLeave(); }} className="grid gap-4 py-2">
                        <div className="grid gap-1.5">
                            <Label htmlFor="leave-teacher">Teacher *</Label>
                            <Select
                                value={leaveForm.teacher_id}
                                onValueChange={(v) => {
                                    if (leaveErrors.teacher_id) setLeaveErrors((p) => ({ ...p, teacher_id: undefined }));
                                    setLeaveForm((p) => ({ ...p, teacher_id: v }));
                                }}
                            >
                                <SelectTrigger
                                    id="leave-teacher"
                                    aria-invalid={Boolean(leaveErrors.teacher_id)}
                                    className={leaveErrors.teacher_id ? "border-[var(--danger-border)]" : undefined}
                                >
                                    <SelectValue placeholder="Select Teacher" />
                                </SelectTrigger>
                                <SelectContent>{teachers.map((t) => (<SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>))}</SelectContent>
                            </Select>
                            {leaveErrors.teacher_id && (
                                <p role="alert" className="text-xs text-[var(--danger-text)]">{leaveErrors.teacher_id}</p>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="leave-start-date">From Date *</Label>
                                <Input
                                    id="leave-start-date"
                                    name="start_date"
                                    type="date"
                                    value={leaveForm.start_date}
                                    aria-invalid={Boolean(leaveErrors.start_date)}
                                    className={leaveErrors.start_date ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                    onChange={(e) => {
                                        if (leaveErrors.start_date) setLeaveErrors((p) => ({ ...p, start_date: undefined }));
                                        setLeaveForm((p) => ({ ...p, start_date: e.target.value }));
                                    }}
                                />
                                {leaveErrors.start_date && (
                                    <p role="alert" className="text-xs text-[var(--danger-text)]">{leaveErrors.start_date}</p>
                                )}
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="leave-end-date">To Date *</Label>
                                <Input
                                    id="leave-end-date"
                                    name="end_date"
                                    type="date"
                                    value={leaveForm.end_date}
                                    aria-invalid={Boolean(leaveErrors.end_date)}
                                    className={leaveErrors.end_date ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                    onChange={(e) => {
                                        if (leaveErrors.end_date) setLeaveErrors((p) => ({ ...p, end_date: undefined }));
                                        setLeaveForm((p) => ({ ...p, end_date: e.target.value }));
                                    }}
                                />
                                {leaveErrors.end_date && (
                                    <p role="alert" className="text-xs text-[var(--danger-text)]">{leaveErrors.end_date}</p>
                                )}
                            </div>
                        </div>
                        <div className="grid gap-1.5">
                            <Label htmlFor="leave-reason">Reason</Label>
                            <Textarea id="leave-reason" name="reason" value={leaveForm.reason} onChange={(e) => setLeaveForm((p) => ({ ...p, reason: e.target.value }))} placeholder="Reason for leave..." rows={2} />
                        </div>

                        {classesToCover.length > 0 && (
                            <div className="grid gap-2 border-t border-border pt-3 mt-2 max-h-[250px] overflow-y-auto pr-2">
                                <div className="flex items-center justify-between gap-2 mb-1">
                                    <p className="text-sm font-semibold text-foreground">Proxy Assignments</p>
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
                                        <div key={i} className="flex flex-col gap-2 p-3 rounded-lg bg-surface-sunken border-0">
                                            <div className="flex justify-between items-center text-xs text-muted-foreground font-medium">
                                                <span>{c.date} ({c.routine.start_time} - {c.routine.end_time})</span>
                                                <Badge variant="outline" className="text-[13px] bg-card border border-border text-foreground">{classItem} - {subjectItem}</Badge>
                                            </div>
                                            <Select name={`proxy_${key}`} value={proxyAssignments[key] || "unassigned"} onValueChange={(v) => setProxyAssignments(p => ({ ...p, [key]: v }))}>
                                                <SelectTrigger id={`proxy-teacher-${key}`} aria-label={`Select proxy teacher for ${classItem} ${subjectItem} on ${c.date}`} className="border font-medium"><SelectValue placeholder="Select Proxy Teacher" /></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="unassigned" disabled>Select Proxy Teacher</SelectItem>
                                                    {[...rankedSubs]
                                                        .sort((a, b) => compareEnglishNames(a.teacher.name, b.teacher.name))
                                                        .map(({ teacher: t, isFree, subjectMatch, proxyCount }) => (
                                                        <SelectItem key={t.id} value={t.id}>
                                                            {t.name}{isFree ? " (Free)" : " (Busy)"}{subjectMatch ? " (Subject match)" : ""}{proxyCount > 0 ? ` [${proxyCount}x]` : ""}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <div className="flex items-center justify-end gap-2 mt-2 pt-2 border-t border-border">
                            <Button type="button" variant="outline" onClick={() => setLeaveDialogOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={submitting}>
                                {submitting ? "Submitting..." : "Submit Leave Request"}
                            </Button>
                        </div>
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

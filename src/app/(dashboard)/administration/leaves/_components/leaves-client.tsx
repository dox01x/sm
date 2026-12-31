"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { getDhakaDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

interface LeaveRecord {
  id: string;
  person_type: "teacher" | "staff" | "student";
  teacher_id?: string | null;
  staff_id?: string | null;
  student_id?: string | null;
  start_date: string;
  end_date: string;
  days_count?: number | null;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  cancel_reason?: string | null;
  created_at: string;
  teachers?: { name?: string | null } | null;
  staffs?: { name?: string | null } | null;
  students?: { name?: string | null; roll?: string | null; student_id?: string | null } | null;
}

interface ProxySlot {
  routine_id: string;
  assignment_date: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  class_name: string;
  section_name: string;
  subject_name: string;
  busy_teacher_ids: string[];
  existing_proxy_id: string | null;
  assigned_proxy_teacher_id: string | null;
}

interface ProxyTeacherOption {
  id: string;
  name: string;
  designation?: string | null;
  proxy_count?: number | null;
}

interface LeavesManagementClientProps {
  isAdmin: boolean;
  canCreate?: boolean;
  teachers: Array<{ id: string; name: string; designation?: string | null }>;
  staffs: Array<{ id: string; name: string; designation?: string | null }>;
  students: Array<{ id: string; name: string; roll: string; class_name: string; section_name: string }>;
}

const STATUS_BADGE_VARIANT: Record<string, "warning" | "success" | "destructive" | "neutral"> = {
  pending: "warning",
  approved: "success",
  rejected: "destructive",
  cancelled: "neutral",
};

function resolvePersonName(leave: LeaveRecord): string {
  if (leave.person_type === "teacher") return leave.teachers?.name || "Teacher";
  if (leave.person_type === "staff") return leave.staffs?.name || "Office Staff";
  if (leave.students?.name) {
    return leave.students.roll ? `${leave.students.name} (Roll ${leave.students.roll})` : leave.students.name;
  }
  return "Student";
}

export function LeavesManagementClient({
  isAdmin,
  canCreate = true,
  teachers,
  staffs,
  students,
}: LeavesManagementClientProps) {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<"all" | "teacher" | "staff" | "student">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected" | "cancelled">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Create Leave Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newPersonType, setNewPersonType] = useState<"teacher" | "staff" | "student">(
    isAdmin ? "teacher" : "student"
  );
  const [newPersonId, setNewPersonId] = useState("");
  const [newStartDate, setNewStartDate] = useState(todayIso);
  const [newEndDate, setNewEndDate] = useState(todayIso);
  const [newReason, setNewReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Cancel Approved Leave Dialog
  const [cancelTarget, setCancelTarget] = useState<LeaveRecord | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  // Proxy Assignment Dialog
  const [proxyTarget, setProxyTarget] = useState<LeaveRecord | null>(null);
  const [proxySlots, setProxySlots] = useState<ProxySlot[]>([]);
  const [proxyTeachers, setProxyTeachers] = useState<ProxyTeacherOption[]>([]);
  const [proxySelections, setProxySelections] = useState<Record<string, string>>({});
  const [loadingProxies, setLoadingProxies] = useState(false);
  const [savingProxies, setSavingProxies] = useState(false);

  const loadLeaves = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leaves", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load leave requests");
      }
      setLeaves((json.leaves ?? []) as LeaveRecord[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load leave requests");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
  }, [loadLeaves]);

  const filteredLeaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return leaves.filter((l) => {
      if (typeFilter !== "all" && l.person_type !== typeFilter) return false;
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        resolvePersonName(l).toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q) ||
        l.start_date.includes(q)
      );
    });
  }, [leaves, typeFilter, statusFilter, searchQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonId) {
      toast.error("Please select a person for this leave request");
      return;
    }
    if (newEndDate < newStartDate) {
      toast.error("End date must be on or after start date");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        person_type: newPersonType,
        teacher_id: newPersonType === "teacher" ? newPersonId : null,
        staff_id: newPersonType === "staff" ? newPersonId : null,
        student_id: newPersonType === "student" ? newPersonId : null,
        start_date: newStartDate,
        end_date: newEndDate,
        reason: newReason.trim(),
      };
      const res = await fetch("/api/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to submit leave request");
      }
      toast.success("Leave request submitted");
      setCreateOpen(false);
      setNewPersonId("");
      setNewReason("");
      await loadLeaves();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit leave request");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveAction = async (
    leave: LeaveRecord,
    action: "approve" | "reject" | "cancel",
    reasonText?: string
  ) => {
    setActionBusyId(leave.id);
    try {
      const res = await fetch("/api/leaves", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: leave.id,
          action,
          cancel_reason: reasonText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to ${action} leave`);
      }
      const label =
        action === "approve"
          ? "Leave approved and synced to attendance"
          : action === "reject"
            ? "Leave request rejected"
            : "Approved leave cancelled and attendance unlocked";
      toast.success(label);
      setCancelTarget(null);
      setCancelReason("");
      await loadLeaves();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Leave update failed");
    } finally {
      setActionBusyId(null);
    }
  };

  const openProxyModal = async (leave: LeaveRecord) => {
    if (!leave.teacher_id) return;
    setProxyTarget(leave);
    setLoadingProxies(true);
    setProxySlots([]);
    setProxySelections({});

    try {
      const qs = new URLSearchParams({
        teacher_id: leave.teacher_id,
        start_date: leave.start_date,
        end_date: leave.end_date,
        leave_request_id: leave.id,
      });
      const res = await fetch(`/api/leaves/proxies?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load affected routine slots");
      }
      const loadedSlots = (json.slots ?? []) as ProxySlot[];
      setProxySlots(loadedSlots);
      setProxyTeachers((json.teachers ?? []) as ProxyTeacherOption[]);

      const initialSelections: Record<string, string> = {};
      for (const s of loadedSlots) {
        if (s.assigned_proxy_teacher_id) {
          initialSelections[`${s.routine_id}:${s.assignment_date}`] = s.assigned_proxy_teacher_id;
        }
      }
      setProxySelections(initialSelections);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load proxy slots");
    } finally {
      setLoadingProxies(false);
    }
  };

  const handleSaveProxies = async () => {
    if (!proxyTarget || !proxyTarget.teacher_id) return;
    const toDeleteIds = proxySlots
      .filter((s) => s.existing_proxy_id && !proxySelections[`${s.routine_id}:${s.assignment_date}`])
      .map((s) => s.existing_proxy_id as string);

    const assignments = proxySlots
      .map((s) => {
        const chosen = proxySelections[`${s.routine_id}:${s.assignment_date}`];
        if (!chosen) return null;
        return {
          routine_id: s.routine_id,
          assignment_date: s.assignment_date,
          proxy_teacher_id: chosen,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (assignments.length === 0 && toDeleteIds.length === 0) {
      toast.error("Select at least one proxy teacher before saving");
      return;
    }

    setSavingProxies(true);
    try {
      for (const delId of toDeleteIds) {
        await fetch(`/api/leaves/proxies?id=${encodeURIComponent(delId)}`, { method: "DELETE" });
      }
      if (assignments.length > 0) {
        const res = await fetch("/api/leaves/proxies", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leave_request_id: proxyTarget.id,
            original_teacher_id: proxyTarget.teacher_id,
            assignments,
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Failed to save proxy assignments");
        }
      }
      toast.success("Proxy assignments updated");
      setProxyTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save proxy assignments");
    } finally {
      setSavingProxies(false);
    }
  };

  const personOptions = useMemo(() => {
    if (newPersonType === "teacher") {
      return teachers.map((t) => ({
        id: t.id,
        label: t.designation ? `${t.name} — ${t.designation}` : t.name,
      }));
    }
    if (newPersonType === "staff") {
      return staffs.map((s) => ({
        id: s.id,
        label: s.designation ? `${s.name} — ${s.designation}` : s.name,
      }));
    }
    return students.map((s) => ({
      id: s.id,
      label: `${s.name} (Roll ${s.roll}${s.class_name ? ` · ${s.class_name}` : ""})`,
    }));
  }, [newPersonType, teachers, staffs, students]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/administration/leaves"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadLeaves}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            {canCreate && (
              <Button
                type="button"
                size="sm"
                onClick={() => setCreateOpen(true)}
                className={SURFACE_MASTHEAD_PRIMARY}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>New leave request</span>
              </Button>
            )}
          </>
        }
      />

      {/* Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {isAdmin && (
              <Select
                value={typeFilter}
                onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}
              >
                <SelectTrigger size="sm" aria-label="Filter by person type" className="w-[165px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  <SelectItem value="teacher">Teachers</SelectItem>
                  <SelectItem value="staff">Office Staff</SelectItem>
                  <SelectItem value="student">Students</SelectItem>
                </SelectContent>
              </Select>
            )}

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as typeof statusFilter)}
            >
              <SelectTrigger size="sm" aria-label="Filter by status" className="w-[155px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, reason, date"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Leave Requests Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={6} />
            </div>
          ) : filteredLeaves.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <CalendarClock className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No leave requests found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {filteredLeaves.map((leave) => {
                    const busy = actionBusyId === leave.id;
                    return (
                      <tr key={leave.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{resolvePersonName(leave)}</div>
                          <div className="text-[12.5px] text-text-secondary capitalize">
                            {leave.person_type === "staff" ? "Office Staff" : leave.person_type}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                          <div className="text-foreground">
                            {leave.start_date} to {leave.end_date}
                          </div>
                          <div className="text-[12.5px] text-text-muted">
                            {leave.days_count ?? 1} {(leave.days_count ?? 1) === 1 ? "day" : "days"}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <p className="text-foreground line-clamp-2">{leave.reason}</p>
                          {leave.cancel_reason && (
                            <p className="text-[12px] text-text-muted mt-0.5">
                              Cancelled: {leave.cancel_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={STATUS_BADGE_VARIANT[leave.status] ?? "warning"}
                            className="capitalize"
                          >
                            {leave.status}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {isAdmin ? (
                            <div className="inline-flex items-center gap-1.5">
                              {leave.person_type === "teacher" &&
                                leave.teacher_id &&
                                (leave.status === "pending" || leave.status === "approved") && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openProxyModal(leave)}
                                  >
                                    <UserCheck className="size-3.5" aria-hidden="true" />
                                    <span>Proxies</span>
                                  </Button>
                                )}
                              {leave.status === "pending" && (
                                <>
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => handleLeaveAction(leave, "approve")}
                                  >
                                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                                    <span>Approve</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="danger-secondary"
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => handleLeaveAction(leave, "reject")}
                                  >
                                    <XCircle className="size-3.5" aria-hidden="true" />
                                    <span>Reject</span>
                                  </Button>
                                </>
                              )}
                              {leave.status === "approved" && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => {
                                    setCancelTarget(leave);
                                    setCancelReason("");
                                  }}
                                >
                                  <Ban className="size-3.5" aria-hidden="true" />
                                  <span>Cancel</span>
                                </Button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[12.5px] text-text-muted">Submitted</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Leave Request Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New leave request</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateSubmit} className="space-y-4 py-1">
            {isAdmin && (
              <div className="space-y-1.5">
                <Label htmlFor="leave-person-type">Category</Label>
                <Select
                  value={newPersonType}
                  onValueChange={(v) => {
                    setNewPersonType(v as "teacher" | "staff" | "student");
                    setNewPersonId("");
                  }}
                >
                  <SelectTrigger id="leave-person-type" aria-label="Category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="teacher">Teacher</SelectItem>
                    <SelectItem value="staff">Office Staff</SelectItem>
                    <SelectItem value="student">Student</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="leave-person">Select {newPersonType === "staff" ? "Office Staff" : newPersonType}</Label>
              <Select
                value={newPersonId || undefined}
                onValueChange={setNewPersonId}
              >
                <SelectTrigger id="leave-person" aria-label="Select person">
                  <SelectValue placeholder="Choose person" />
                </SelectTrigger>
                <SelectContent>
                  {personOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="leave-start">Start date</Label>
                <DatePicker
                  id="leave-start"
                  value={newStartDate}
                  onChange={(val) => {
                    setNewStartDate(val);
                    if (newEndDate < val) setNewEndDate(val);
                  }}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="leave-end">End date</Label>
                <DatePicker
                  id="leave-end"
                  min={newStartDate}
                  value={newEndDate}
                  onChange={setNewEndDate}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="leave-reason">Reason</Label>
              <Textarea
                id="leave-reason"
                rows={3}
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                required
                minLength={2}
                placeholder="Medical leave, family obligation, or official duty"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Submit request</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Cancel Approved Leave Dialog */}
      <Dialog open={!!cancelTarget} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel Approved Leave</DialogTitle>
            <DialogDescription>
              Cancelling unlocks the attendance dates previously marked as Leave (LV). A cancellation reason is required for audit records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="leave-cancel-reason">Cancellation Reason</Label>
            <Input
              id="leave-cancel-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g. Teacher returned early and resumed classes"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Approved
            </Button>
            <Button
              variant="destructive"
              disabled={!cancelReason.trim() || actionBusyId === cancelTarget?.id}
              onClick={() => cancelTarget && handleLeaveAction(cancelTarget, "cancel", cancelReason.trim())}
            >
              Confirm Cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Proxy Teacher Assignment Dialog */}
      <Dialog open={!!proxyTarget} onOpenChange={(open) => !open && setProxyTarget(null)}>
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          {proxyTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Assign Proxy Teachers</DialogTitle>
                <DialogDescription>
                  Affected routine periods for {resolvePersonName(proxyTarget)} ({proxyTarget.start_date} to{" "}
                  {proxyTarget.end_date}). Teachers already scheduled for a period are marked Busy.
                </DialogDescription>
              </DialogHeader>

              <div className="py-2">
                {loadingProxies ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-text-secondary">
                    <Loader2 className="size-4 animate-spin" />
                    Checking class routine conflicts
                  </div>
                ) : proxySlots.length === 0 ? (
                  <div className="py-8 text-center text-text-secondary text-[14px]">
                    No scheduled class routine periods found for this teacher during the selected leave dates.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {proxySlots.map((slot) => {
                      const key = `${slot.routine_id}:${slot.assignment_date}`;
                      const busySet = new Set(slot.busy_teacher_ids);
                      return (
                        <div
                          key={key}
                          className="p-3 rounded-lg border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-foreground text-[14px]">
                              {slot.class_name}
                              {slot.section_name ? ` (${slot.section_name})` : ""} — {slot.subject_name}
                            </div>
                            <div className="text-[12.5px] text-text-secondary tabular-nums">
                              {slot.assignment_date} ({slot.day_of_week}) · {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                            </div>
                          </div>
                          <Select
                            value={proxySelections[key] || "_none"}
                            onValueChange={(v) =>
                              setProxySelections((prev) => ({
                                ...prev,
                                [key]: v === "_none" ? "" : v,
                              }))
                            }
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Proxy teacher for ${slot.class_name} at ${slot.start_time.slice(0, 5)}`}
                              className="w-full sm:w-64"
                            >
                              <SelectValue placeholder="Unassigned" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="_none">Unassigned</SelectItem>
                              {proxyTeachers.map((t) => {
                                const isBusy = busySet.has(t.id);
                                return (
                                  <SelectItem key={t.id} value={t.id}>
                                    {t.name}
                                    {isBusy ? " [Busy in Routine]" : ` (Proxies: ${t.proxy_count ?? 0})`}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setProxyTarget(null)} disabled={savingProxies}>
                  Close
                </Button>
                {proxySlots.length > 0 && (
                  <Button type="button" onClick={handleSaveProxies} disabled={savingProxies}>
                    {savingProxies && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                    <span>Save proxy assignments</span>
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  HeartPulse,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_MASTHEAD_PRIMARY,
} from "@/components/ui/surface";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { SegmentedControl } from "@/components/ui/segmented-control";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { getDhakaDateString } from "@/lib/date-utils";
import { cn } from "@/lib/utils";

interface StudentLog {
  id: string;
  student_id: string;
  record_type: "merit" | "discipline" | "health";
  severity: "low" | "normal" | "high" | "critical";
  title: string;
  details: string;
  action_taken?: string;
  record_date: string;
  guardian_notified: boolean;
  recorded_by_name?: string;
  students?: {
    id: string;
    name: string;
    roll: string;
    classes?: { name?: string } | null;
    sections?: { name?: string } | null;
  } | null;
}

interface StudentOption {
  id: string;
  name: string;
  roll: string;
  classes?: { name?: string } | null;
}

const TYPE_BADGE_VARIANT: Record<string, "success" | "warning" | "destructive"> = {
  merit: "success",
  discipline: "warning",
  health: "destructive",
};

export function DisciplineHealthClient() {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const [typeFilter, setTypeFilter] = useState<"all" | "merit" | "discipline" | "health">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<StudentLog[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);

  const [createOpen, setCreateOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [recordType, setRecordType] = useState<"merit" | "discipline" | "health">("health");
  const [severity, setSeverity] = useState<"low" | "normal" | "high" | "critical">("normal");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [actionTaken, setActionTaken] = useState("");
  const [recordDate, setRecordDate] = useState(todayIso);
  const [guardianNotified, setGuardianNotified] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/discipline-health", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to load records");
      setLogs((json.logs ?? []) as StudentLog[]);
      setStudents((json.students ?? []) as StudentOption[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load records");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (typeFilter !== "all" && l.record_type !== typeFilter) return false;
      if (!q) return true;
      return (
        (l.students?.name || "").toLowerCase().includes(q) ||
        l.title.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q)
      );
    });
  }, [logs, typeFilter, search]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      toast.error("Please select a student");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/discipline-health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId,
          record_type: recordType,
          severity,
          title: title.trim(),
          details: details.trim(),
          action_taken: actionTaken.trim(),
          record_date: recordDate,
          guardian_notified: guardianNotified,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save record");
      toast.success("Student record saved");
      setCreateOpen(false);
      setTitle("");
      setDetails("");
      setActionTaken("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save record");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/discipline-health?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete");
      toast.success("Record deleted");
      setLogs((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/administration/discipline-health"].title}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              disabled={loading}
              className={SURFACE_MASTHEAD_OUTLINE}
            >
              <RefreshCw className={cn("size-4", loading && "animate-spin")} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setCreateOpen(true)}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add record</span>
            </Button>
          </>
        }
      />

      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <SegmentedControl<"all" | "merit" | "discipline" | "health">
            ariaLabel="Filter records by type"
            size="sm"
            value={typeFilter}
            onValueChange={setTypeFilter}
            options={[
              { value: "all", label: "All" },
              { value: "merit", label: "Merits" },
              { value: "discipline", label: "Discipline" },
              { value: "health", label: "Health" },
            ]}
          />

          <div className="relative w-full sm:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or summary"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <HeartPulse className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No discipline or health records logged</p>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((l) => (
                <div key={l.id} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                      <Badge
                        variant={TYPE_BADGE_VARIANT[l.record_type] ?? "neutral"}
                        className="capitalize"
                      >
                        {l.record_type}
                      </Badge>
                      <span className="font-medium text-foreground">
                        {l.students?.name || "Student"} ({l.students?.classes?.name || "Class"} · Roll {l.students?.roll || "—"})
                      </span>
                      <span className="text-text-muted tabular-nums">{l.record_date}</span>
                      {l.guardian_notified && (
                        <span className="text-[var(--success-text)] font-medium">
                          Guardian notified
                        </span>
                      )}
                    </div>
                    <p className="text-[15px] font-semibold text-foreground">{l.title}</p>
                    <p className="text-[13.5px] text-text-secondary whitespace-pre-wrap">{l.details}</p>
                    {l.action_taken && (
                      <p className="text-[13px] text-foreground">
                        <span className="text-text-muted">Action Taken:</span> {l.action_taken}
                      </p>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(l.id)}
                    aria-label="Delete record"
                  >
                    <Trash2 className="size-4 text-text-muted hover:text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add discipline or health record</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="dh-student">Student</Label>
              <Select
                value={studentId || undefined}
                onValueChange={setStudentId}
              >
                <SelectTrigger id="dh-student" aria-label="Student">
                  <SelectValue placeholder="Select student" />
                </SelectTrigger>
                <SelectContent>
                  {students.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} ({s.classes?.name || "Class"} · Roll {s.roll})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="dh-type">Type</Label>
                <Select
                  value={recordType}
                  onValueChange={(v) => setRecordType(v as typeof recordType)}
                >
                  <SelectTrigger id="dh-type" aria-label="Type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="health">Health / Medical</SelectItem>
                    <SelectItem value="discipline">Discipline</SelectItem>
                    <SelectItem value="merit">Merit / Award</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dh-sev">Severity</Label>
                <Select
                  value={severity}
                  onValueChange={(v) => setSeverity(v as typeof severity)}
                >
                  <SelectTrigger id="dh-sev" aria-label="Severity">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="critical">Critical</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dh-date">Date</Label>
                <DatePicker
                  id="dh-date"
                  value={recordDate}
                  max={todayIso}
                  onChange={setRecordDate}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dh-title">Summary Title</Label>
              <Input
                id="dh-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fever treatment at clinic or Best Attendance Award"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dh-details">Details</Label>
              <Textarea
                id="dh-details"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dh-action">Action Taken (Optional)</Label>
              <Input
                id="dh-action"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder="e.g. First aid provided and parents called"
              />
            </div>
            <div className="flex items-center gap-2.5">
              <Checkbox
                id="dh-guardian-notified"
                checked={guardianNotified}
                onCheckedChange={(checked) => setGuardianNotified(checked === true)}
              />
              <Label htmlFor="dh-guardian-notified" className="font-normal cursor-pointer">
                Guardian has been notified
              </Label>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                <span>Save record</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

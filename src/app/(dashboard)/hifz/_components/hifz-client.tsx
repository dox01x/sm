"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpenCheck,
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

interface HifzLog {
  id: string;
  student_id: string;
  teacher_id?: string | null;
  log_date: string;
  track_type: "hifz" | "nazera" | "qaida";
  para_number?: number | null;
  surah_name?: string;
  sabaq?: string;
  sabqi?: string;
  amukhta?: string;
  lines_memorized: number;
  quality_rating: "excellent" | "good" | "needs_practice";
  completed_paras: number;
  remarks?: string;
  students?: {
    id: string;
    name: string;
    roll: string;
    programme?: string | null;
    classes?: { name?: string } | null;
    sections?: { name?: string } | null;
  } | null;
  teachers?: { id: string; name: string } | null;
}

interface StudentOption {
  id: string;
  name: string;
  roll: string;
  programme?: string | null;
  classes?: { name?: string } | null;
  sections?: { name?: string } | null;
}

interface TeacherOption {
  id: string;
  name: string;
  designation?: string | null;
}

const QUALITY_BADGE: Record<
  string,
  { label: string; variant: "success" | "secondary" | "warning" }
> = {
  excellent: { label: "Excellent", variant: "success" },
  good: { label: "Good", variant: "secondary" },
  needs_practice: { label: "Needs Practice", variant: "warning" },
};

export function HifzTrackerClient() {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const [viewTab, setViewTab] = useState<"logs" | "progress">("logs");
  const [trackFilter, setTrackFilter] = useState<"all" | "hifz" | "nazera" | "qaida">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [logs, setLogs] = useState<HifzLog[]>([]);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);

  // Create modal
  const [modalOpen, setModalOpen] = useState(false);
  const [studentId, setStudentId] = useState("");
  const [teacherId, setTeacherId] = useState("");
  const [logDate, setLogDate] = useState(todayIso);
  const [trackType, setTrackType] = useState<"hifz" | "nazera" | "qaida">("hifz");
  const [paraNumber, setParaNumber] = useState("1");
  const [surahName, setSurahName] = useState("");
  const [sabaq, setSabaq] = useState("");
  const [sabqi, setSabqi] = useState("");
  const [amukhta, setAmukhta] = useState("");
  const [linesMemorized, setLinesMemorized] = useState("15");
  const [completedParas, setCompletedParas] = useState("0");
  const [qualityRating, setQualityRating] = useState<"excellent" | "good" | "needs_practice">("good");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/hifz", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load Hifz progress");
      }
      setLogs((json.logs ?? []) as HifzLog[]);
      setStudents((json.students ?? []) as StudentOption[]);
      setTeachers((json.teachers ?? []) as TeacherOption[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Hifz progress");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (trackFilter !== "all" && l.track_type !== trackFilter) return false;
      if (!q) return true;
      return (
        (l.students?.name || "").toLowerCase().includes(q) ||
        (l.surah_name || "").toLowerCase().includes(q) ||
        (l.sabaq || "").toLowerCase().includes(q) ||
        (l.teachers?.name || "").toLowerCase().includes(q)
      );
    });
  }, [logs, trackFilter, searchQuery]);

  // Latest progress snapshot per student
  const studentProgressList = useMemo(() => {
    const byStudent = new Map<
      string,
      {
        studentName: string;
        className: string;
        roll: string;
        track: string;
        currentPara: number | null;
        completedParas: number;
        totalLines: number;
        entriesCount: number;
        lastDate: string;
        lastSabaq: string;
      }
    >();

    for (const l of filteredLogs) {
      const existing = byStudent.get(l.student_id);
      if (!existing) {
        byStudent.set(l.student_id, {
          studentName: l.students?.name || "Student",
          className: l.students?.classes?.name || "",
          roll: l.students?.roll || "",
          track: l.track_type,
          currentPara: l.para_number ?? null,
          completedParas: l.completed_paras ?? 0,
          totalLines: l.lines_memorized ?? 0,
          entriesCount: 1,
          lastDate: l.log_date,
          lastSabaq: l.sabaq || l.surah_name || "—",
        });
      } else {
        existing.totalLines += l.lines_memorized ?? 0;
        existing.entriesCount += 1;
        if ((l.completed_paras ?? 0) > existing.completedParas) {
          existing.completedParas = l.completed_paras;
        }
      }
    }
    return Array.from(byStudent.entries()).map(([id, data]) => ({ id, ...data }));
  }, [filteredLogs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      toast.error("Please select a student");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/hifz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_id: studentId,
          teacher_id: teacherId || null,
          log_date: logDate,
          track_type: trackType,
          para_number: paraNumber ? Number(paraNumber) : null,
          surah_name: surahName.trim(),
          sabaq: sabaq.trim(),
          sabqi: sabqi.trim(),
          amukhta: amukhta.trim(),
          lines_memorized: Number(linesMemorized || 0),
          completed_paras: Number(completedParas || 0),
          quality_rating: qualityRating,
          remarks: remarks.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to save Hifz entry");
      toast.success("Daily Hifz/Nazera progress recorded");
      setModalOpen(false);
      setSabaq("");
      setSabqi("");
      setAmukhta("");
      setRemarks("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save entry");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/hifz?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Delete failed");
      toast.success("Entry deleted");
      setLogs((prev) => prev.filter((l) => l.id !== id));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={ROUTE_TERMINOLOGY["/hifz"].title}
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
              onClick={() => setModalOpen(true)}
              className={SURFACE_MASTHEAD_PRIMARY}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Log daily Sabaq</span>
            </Button>
          </>
        }
      />

      {/* Controls */}
      <Card>
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl<"logs" | "progress">
              ariaLabel="Hifz tracker view"
              size="sm"
              value={viewTab}
              onValueChange={setViewTab}
              options={[
                { value: "logs", label: "Daily Sabaq Logs" },
                { value: "progress", label: "Student Para Progress" },
              ]}
            />

            <Select
              value={trackFilter}
              onValueChange={(v) => setTrackFilter(v as typeof trackFilter)}
            >
              <SelectTrigger size="sm" aria-label="Filter by track" className="w-[165px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Tracks</SelectItem>
                <SelectItem value="hifz">Hifz ul-Quran</SelectItem>
                <SelectItem value="nazera">Nazera</SelectItem>
                <SelectItem value="qaida">Noorani Qaida</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, Surah, Sabaq"
              className="pl-9 h-9"
            />
          </div>
        </CardContent>
      </Card>

      {/* Main Content */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={6} />
            </div>
          ) : viewTab === "logs" ? (
            filteredLogs.length === 0 ? (
              <div className="py-14 px-6 text-center">
                <BookOpenCheck className="size-8 text-text-muted mx-auto mb-3" strokeWidth={1.5} />
                <p className="text-[15px] font-medium text-foreground">No Hifz or Nazera records yet</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                      <th className="py-3 px-4">Date & Student</th>
                      <th className="py-3 px-4">Track / Para</th>
                      <th className="py-3 px-4">Sabaq (New)</th>
                      <th className="py-3 px-4">Sabqi & Amukhta</th>
                      <th className="py-3 px-4 text-right">Lines</th>
                      <th className="py-3 px-4">Quality</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border text-[14px]">
                    {filteredLogs.map((l) => {
                      const qBadge = QUALITY_BADGE[l.quality_rating] || QUALITY_BADGE.good;
                      return (
                        <tr key={l.id} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-medium text-foreground">{l.students?.name || "Student"}</div>
                            <div className="text-[12.5px] text-text-muted tabular-nums">
                              {l.log_date}
                              {l.students?.classes?.name ? ` · ${l.students.classes.name}` : ""}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="capitalize font-medium text-foreground">
                              {l.track_type}
                              {l.para_number ? ` · Para ${l.para_number}` : ""}
                            </div>
                            <div className="text-[12.5px] text-text-secondary">
                              {l.surah_name || `Completed: ${l.completed_paras}/30 Paras`}
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-[200px]">
                            <div className="text-foreground line-clamp-2">{l.sabaq || "—"}</div>
                          </td>
                          <td className="py-3 px-4 max-w-[220px] text-[13px]">
                            {l.sabqi && (
                              <div className="text-foreground truncate">
                                <span className="text-text-muted">Sabqi:</span> {l.sabqi}
                              </div>
                            )}
                            {l.amukhta && (
                              <div className="text-text-secondary truncate">
                                <span className="text-text-muted">Amukhta:</span> {l.amukhta}
                              </div>
                            )}
                            {!l.sabqi && !l.amukhta && <span className="text-text-muted">—</span>}
                          </td>
                          <td className="py-3 px-4 text-right font-medium tabular-nums">
                            {l.lines_memorized}
                          </td>
                          <td className="py-3 px-4">
                            <Badge variant={qBadge.variant}>{qBadge.label}</Badge>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDelete(l.id)}
                              aria-label="Delete Hifz entry"
                            >
                              <Trash2 className="size-4 text-text-muted hover:text-destructive" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : studentProgressList.length === 0 ? (
            <div className="py-14 text-center text-text-secondary text-[14px]">
              No student memorization summaries available yet.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {studentProgressList.map((s) => {
                const pct = Math.min(100, Math.round((s.completedParas / 30) * 100));
                return (
                  <div
                    key={s.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">
                        {s.studentName}
                        <span className="ml-2 text-[12.5px] font-normal text-text-secondary capitalize">
                          ({s.track} · {s.className} Roll {s.roll})
                        </span>
                      </div>
                      <div className="text-[13px] text-text-secondary mt-0.5">
                        Current: {s.currentPara ? `Para ${s.currentPara}` : "—"} · Latest Sabaq: {s.lastSabaq} · Total Lines Logged:{" "}
                        <span className="font-medium text-foreground tabular-nums">{s.totalLines}</span>
                      </div>
                    </div>
                    <div className="w-full sm:w-56 shrink-0">
                      <div className="flex justify-between text-[12.5px] mb-1 tabular-nums">
                        <span className="text-text-secondary">Completed Paras</span>
                        <span className="font-semibold text-foreground">
                          {s.completedParas} / 30 ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Log Daily Sabaq Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent aria-describedby={undefined} className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Log daily Hifz / Nazera progress</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hifz-student">Student</Label>
                <Select
                  value={studentId || undefined}
                  onValueChange={setStudentId}
                >
                  <SelectTrigger id="hifz-student" aria-label="Student">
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
              <div className="space-y-1.5">
                <Label htmlFor="hifz-teacher">Hifz Teacher (Ustad)</Label>
                <Select
                  value={teacherId || "_none"}
                  onValueChange={(v) => setTeacherId(v === "_none" ? "" : v)}
                >
                  <SelectTrigger id="hifz-teacher" aria-label="Hifz Teacher">
                    <SelectValue placeholder="Optional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_none">Optional</SelectItem>
                    {teachers.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hifz-date">Date</Label>
                <DatePicker
                  id="hifz-date"
                  value={logDate}
                  max={todayIso}
                  onChange={setLogDate}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-track">Track</Label>
                <Select
                  value={trackType}
                  onValueChange={(v) => setTrackType(v as typeof trackType)}
                >
                  <SelectTrigger id="hifz-track" aria-label="Track">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hifz">Hifz</SelectItem>
                    <SelectItem value="nazera">Nazera</SelectItem>
                    <SelectItem value="qaida">Qaida</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-para">Current Para (1–30)</Label>
                <Input
                  id="hifz-para"
                  type="number"
                  min="1"
                  max="30"
                  value={paraNumber}
                  onChange={(e) => setParaNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-completed">Completed Paras</Label>
                <Input
                  id="hifz-completed"
                  type="number"
                  min="0"
                  max="30"
                  value={completedParas}
                  onChange={(e) => setCompletedParas(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hifz-surah">Surah Name</Label>
                <Input
                  id="hifz-surah"
                  value={surahName}
                  onChange={(e) => setSurahName(e.target.value)}
                  placeholder="e.g. Surah Al-Baqarah"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-lines">Lines Memorized / Recited</Label>
                <Input
                  id="hifz-lines"
                  type="number"
                  min="0"
                  max="500"
                  value={linesMemorized}
                  onChange={(e) => setLinesMemorized(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="hifz-sabaq">Sabaq (Today&apos;s New Lesson)</Label>
              <Input
                id="hifz-sabaq"
                value={sabaq}
                onChange={(e) => setSabaq(e.target.value)}
                placeholder="e.g. Page 14, Ayah 1–12"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hifz-sabqi">Sabqi (Recent Revision)</Label>
                <Input
                  id="hifz-sabqi"
                  value={sabqi}
                  onChange={(e) => setSabqi(e.target.value)}
                  placeholder="e.g. Last 5 pages of Para 3"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-amukhta">Amukhta / Manzil (Old Revision)</Label>
                <Input
                  id="hifz-amukhta"
                  value={amukhta}
                  onChange={(e) => setAmukhta(e.target.value)}
                  placeholder="e.g. Half Para 1"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hifz-quality">Recitation Quality</Label>
                <Select
                  value={qualityRating}
                  onValueChange={(v) => setQualityRating(v as typeof qualityRating)}
                >
                  <SelectTrigger id="hifz-quality" aria-label="Recitation Quality">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="excellent">Excellent (Tajweed & Fluency)</SelectItem>
                    <SelectItem value="good">Good</SelectItem>
                    <SelectItem value="needs_practice">Needs Practice</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hifz-remarks">Teacher Remarks</Label>
                <Input
                  id="hifz-remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional observation"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="size-4 mr-1.5 animate-spin" />}
                Save Entry
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

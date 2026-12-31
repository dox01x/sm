"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { csvEscape } from "@/lib/csv";
import {
  CheckCheck,
  Download,
  Loader2,
  Lock,
  Printer,
  Save,
  Search,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import { TableSkeleton } from "@/components/feedback/table-skeleton";
import { getDhakaDateString } from "@/lib/date-utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn } from "@/lib/utils";

type StaffStatus = "P" | "L" | "A" | "LV";

interface PersonRow {
  id: string;
  name: string;
  designation?: string | null;
  phone?: string | null;
  person_type: "teacher" | "staff";
}

interface StaffAttendanceRecord {
  id: string;
  person_type: "teacher" | "staff";
  teacher_id: string | null;
  staff_id: string | null;
  att_date: string;
  status: StaffStatus;
  note?: string | null;
  locked_by_leave_id?: string | null;
}

const STATUS_OPTIONS: { code: StaffStatus; label: string; activeClass: string }[] = [
  {
    code: "P",
    label: "Present",
    activeClass: "bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-slate-950",
  },
  {
    code: "L",
    label: "Late",
    activeClass: "bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:text-slate-950",
  },
  {
    code: "A",
    label: "Absent",
    activeClass: "bg-red-600 text-white border-red-600 dark:bg-red-500 dark:text-white",
  },
  {
    code: "LV",
    label: "Leave",
    activeClass: "bg-primary text-primary-foreground border-primary",
  },
];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeCsvField(raw: string): string {
  return csvEscape(raw);
}

export function AttendanceStaffTab() {
  const todayIso = useMemo(() => getDhakaDateString(), []);
  const [viewMode, setViewMode] = useState<"daily" | "monthly">("daily");
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedMonth, setSelectedMonth] = useState(todayIso.slice(0, 7));
  const [categoryFilter, setCategoryFilter] = useState<"all" | "teacher" | "staff">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [people, setPeople] = useState<PersonRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Daily state: map key = `${person_type}:${id}`
  const [statusMap, setStatusMap] = useState<Record<string, StaffStatus>>({});
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [lockedMap, setLockedMap] = useState<Record<string, boolean>>({});

  // Monthly state
  const [monthlyRecords, setMonthlyRecords] = useState<StaffAttendanceRecord[]>([]);
  const [printPreviewHtml, setPrintPreviewHtml] = useState<string | null>(null);

  const loadDaily = useCallback(async (dateStr: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/attendance/staff?date=${encodeURIComponent(dateStr)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load staff attendance");
      }

      const teachers: PersonRow[] = (json.teachers ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        name: String(t.name || ""),
        designation: (t.designation as string) || "Teacher",
        phone: (t.phone as string) || null,
        person_type: "teacher" as const,
      }));
      const staffs: PersonRow[] = (json.staffs ?? []).map((s: Record<string, unknown>) => ({
        id: String(s.id),
        name: String(s.name || ""),
        designation: (s.designation as string) || "Office Staff",
        phone: (s.phone as string) || null,
        person_type: "staff" as const,
      }));
      const combined = [...teachers, ...staffs];
      setPeople(combined);

      const nextStatus: Record<string, StaffStatus> = {};
      const nextNotes: Record<string, string> = {};
      const nextLocked: Record<string, boolean> = {};

      for (const rec of (json.records ?? []) as StaffAttendanceRecord[]) {
        const pid = rec.person_type === "teacher" ? rec.teacher_id : rec.staff_id;
        if (!pid) continue;
        const key = `${rec.person_type}:${pid}`;
        nextStatus[key] = rec.status;
        if (rec.note) nextNotes[key] = rec.note;
        if (rec.locked_by_leave_id) nextLocked[key] = true;
      }

      setStatusMap(nextStatus);
      setNoteMap(nextNotes);
      setLockedMap(nextLocked);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load staff attendance");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMonthly = useCallback(async (monthStr: string) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/attendance/staff?month=${encodeURIComponent(monthStr)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load monthly staff report");
      }

      const teachers: PersonRow[] = (json.teachers ?? []).map((t: Record<string, unknown>) => ({
        id: String(t.id),
        name: String(t.name || ""),
        designation: (t.designation as string) || "Teacher",
        phone: (t.phone as string) || null,
        person_type: "teacher" as const,
      }));
      const staffs: PersonRow[] = (json.staffs ?? []).map((s: Record<string, unknown>) => ({
        id: String(s.id),
        name: String(s.name || ""),
        designation: (s.designation as string) || "Office Staff",
        phone: (s.phone as string) || null,
        person_type: "staff" as const,
      }));
      setPeople([...teachers, ...staffs]);
      setMonthlyRecords((json.records ?? []) as StaffAttendanceRecord[]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load monthly staff report");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode === "daily") {
      loadDaily(selectedDate);
    } else {
      loadMonthly(selectedMonth);
    }
  }, [viewMode, selectedDate, selectedMonth, loadDaily, loadMonthly]);

  const filteredPeople = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return people.filter((p) => {
      if (categoryFilter !== "all" && p.person_type !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.designation || "").toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q)
      );
    });
  }, [people, categoryFilter, searchQuery]);

  const dailySummary = useMemo(() => {
    let p = 0;
    let l = 0;
    let a = 0;
    let lv = 0;
    for (const person of filteredPeople) {
      const st = statusMap[`${person.person_type}:${person.id}`];
      if (st === "P") p++;
      else if (st === "L") l++;
      else if (st === "A") a++;
      else if (st === "LV") lv++;
    }
    return { total: filteredPeople.length, p, l, a, lv };
  }, [filteredPeople, statusMap]);

  const monthlySummaryRows = useMemo(() => {
    const statsByKey = new Map<string, { P: number; L: number; A: number; LV: number }>();
    for (const rec of monthlyRecords) {
      const pid = rec.person_type === "teacher" ? rec.teacher_id : rec.staff_id;
      if (!pid) continue;
      const key = `${rec.person_type}:${pid}`;
      const curr = statsByKey.get(key) ?? { P: 0, L: 0, A: 0, LV: 0 };
      if (rec.status in curr) {
        curr[rec.status]++;
      }
      statsByKey.set(key, curr);
    }
    return filteredPeople.map((person) => {
      const key = `${person.person_type}:${person.id}`;
      const s = statsByKey.get(key) ?? { P: 0, L: 0, A: 0, LV: 0 };
      const marked = s.P + s.L + s.A + s.LV;
      const rate = marked > 0 ? Math.round(((s.P + s.L) / marked) * 100) : 0;
      return { person, ...s, marked, rate };
    });
  }, [filteredPeople, monthlyRecords]);

  const handleMarkAllPresent = () => {
    setStatusMap((prev) => {
      const next = { ...prev };
      for (const person of filteredPeople) {
        const key = `${person.person_type}:${person.id}`;
        if (!lockedMap[key]) {
          next[key] = "P";
        }
      }
      return next;
    });
  };

  const handleSaveDaily = async () => {
    const records = people
      .map((person) => {
        const key = `${person.person_type}:${person.id}`;
        const status = statusMap[key];
        if (!status || lockedMap[key]) return null;
        return {
          person_type: person.person_type,
          person_id: person.id,
          status,
          note: noteMap[key]?.trim() || undefined,
        };
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);

    if (records.length === 0) {
      toast.error("Select attendance status for at least one teacher or staff member before saving");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/attendance/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ att_date: selectedDate, records }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save staff attendance");
      }
      const lockedNote =
        json.skipped_locked > 0 ? ` (${json.skipped_locked} leave-locked skipped)` : "";
      toast.success(`Saved ${json.saved} staff attendance records${lockedNote}`);
      await loadDaily(selectedDate);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save staff attendance");
    } finally {
      setSaving(false);
    }
  };

  const handleExportMonthlyCsv = () => {
    const header = ["Name", "Category", "Designation", "Present", "Late", "Absent", "Leave", "Marked Days", "Attendance %"];
    const lines = monthlySummaryRows.map((row) =>
      [
        escapeCsvField(row.person.name),
        row.person.person_type === "teacher" ? "Teacher" : "Office Staff",
        escapeCsvField(row.person.designation || ""),
        row.P,
        row.L,
        row.A,
        row.LV,
        row.marked,
        `${row.rate}%`,
      ].join(",")
    );
    const csv = [header.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `staff-attendance-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenPrintPreview = () => {
    const safeMonth = escapeHtml(selectedMonth);
    const rowsHtml = monthlySummaryRows
      .map(
        (r, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td><strong>${escapeHtml(r.person.name)}</strong></td>
            <td>${r.person.person_type === "teacher" ? "Teacher" : "Office Staff"}</td>
            <td>${escapeHtml(r.person.designation || "—")}</td>
            <td style="text-align:center;">${r.P}</td>
            <td style="text-align:center;">${r.L}</td>
            <td style="text-align:center;">${r.A}</td>
            <td style="text-align:center;">${r.LV}</td>
            <td style="text-align:center;font-weight:600;">${r.rate}%</td>
          </tr>`
      )
      .join("");

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Staff Attendance Report — ${safeMonth}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: "Google Sans", system-ui, -apple-system, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #ffffff; }
    h1 { font-size: 20px; font-weight: 600; margin: 0 0 4px; letter-spacing: -0.015em; }
    p { font-size: 12.5px; color: #475569; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: middle; }
    th { background: #f1f5f9; text-align: left; font-weight: 600; color: #334155; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(INSTITUTION_DEFAULTS.name)}</h1>
  <p>Teacher &amp; Office Staff Monthly Attendance Summary — ${safeMonth}</p>
  <table>
    <thead>
      <tr>
        <th style="text-align:center;width:36px;">#</th>
        <th>Name</th>
        <th style="width:92px;">Category</th>
        <th>Designation</th>
        <th style="text-align:center;width:58px;">Present</th>
        <th style="text-align:center;width:48px;">Late</th>
        <th style="text-align:center;width:56px;">Absent</th>
        <th style="text-align:center;width:50px;">Leave</th>
        <th style="text-align:center;width:56px;">Rate</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`;
    setPrintPreviewHtml(html);
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <Card>
        <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SegmentedControl<"daily" | "monthly">
              ariaLabel="Staff attendance view mode"
              size="sm"
              value={viewMode}
              onValueChange={setViewMode}
              options={[
                { value: "daily", label: "Daily Roll Call" },
                { value: "monthly", label: "Monthly Summary" },
              ]}
            />

            {viewMode === "daily" ? (
              <DatePicker
                value={selectedDate}
                max={todayIso}
                onChange={setSelectedDate}
                aria-label="Attendance date"
                inputSize="sm"
                required
                className="w-44"
              />
            ) : (
              <Input
                type="month"
                value={selectedMonth}
                max={todayIso.slice(0, 7)}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Attendance month"
                className="w-40 h-9 tabular-nums"
              />
            )}

            <Select
              value={categoryFilter}
              onValueChange={(v) => setCategoryFilter(v as "all" | "teacher" | "staff")}
            >
              <SelectTrigger
                size="sm"
                aria-label="Filter by staff category"
                className="w-[185px]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Teachers & Staff</SelectItem>
                <SelectItem value="teacher">Teachers Only</SelectItem>
                <SelectItem value="staff">Office Staff Only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="size-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or designation"
                className="pl-9 h-9"
              />
            </div>

            {viewMode === "daily" ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={handleMarkAllPresent} disabled={loading}>
                  <CheckCheck className="size-4" aria-hidden="true" />
                  <span>Mark all present</span>
                </Button>
                <Button type="button" size="sm" onClick={handleSaveDaily} disabled={saving || loading}>
                  {saving ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
                  <span>Save attendance</span>
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportMonthlyCsv}
                  disabled={loading || monthlySummaryRows.length === 0}
                >
                  <Download className="size-4" aria-hidden="true" />
                  <span>Export CSV</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleOpenPrintPreview}
                  disabled={loading || monthlySummaryRows.length === 0}
                >
                  <Printer className="size-4" aria-hidden="true" />
                  <span>Print preview</span>
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Daily Summary Bar */}
      {viewMode === "daily" && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[12.5px] text-text-secondary">Total Roster</p>
              <p className="text-[22px] font-medium text-foreground tabular-nums">{dailySummary.total}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[12.5px] text-text-secondary">Present</p>
              <p className="text-[22px] font-medium text-[var(--success-text)] tabular-nums">
                {dailySummary.p}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[12.5px] text-text-secondary">Late</p>
              <p className="text-[22px] font-medium text-[var(--warning-text)] tabular-nums">
                {dailySummary.l}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[12.5px] text-text-secondary">Absent</p>
              <p className="text-[22px] font-medium text-[var(--danger-text)] tabular-nums">
                {dailySummary.a}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3.5">
              <p className="text-[12.5px] text-text-secondary">On Leave</p>
              <p className="text-[22px] font-medium text-primary tabular-nums">{dailySummary.lv}</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Table Content */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={5} />
            </div>
          ) : filteredPeople.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <Users className="size-8 text-text-muted mx-auto mb-2.5" strokeWidth={1.5} />
              <p className="text-[15px] font-medium text-foreground">No teachers or office staff found</p>
            </div>
          ) : viewMode === "daily" ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Category & Designation</th>
                    <th className="py-3 px-4">Attendance Status</th>
                    <th className="py-3 px-4">Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {filteredPeople.map((person) => {
                    const key = `${person.person_type}:${person.id}`;
                    const current = statusMap[key];
                    const isLocked = Boolean(lockedMap[key]);
                    return (
                      <tr key={key} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-foreground">{person.name}</div>
                          {person.phone && (
                            <div className="text-[12.5px] text-text-muted tabular-nums">{person.phone}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-foreground">
                            {person.person_type === "teacher" ? "Teacher" : "Office Staff"}
                          </div>
                          <div className="text-[12.5px] text-text-secondary">{person.designation || "—"}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {STATUS_OPTIONS.map((opt) => (
                              <button
                                key={opt.code}
                                type="button"
                                disabled={isLocked}
                                onClick={() =>
                                  setStatusMap((prev) => ({ ...prev, [key]: opt.code }))
                                }
                                className={cn(
                                  "px-2.5 py-1 rounded-md text-[12.5px] font-medium border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
                                  current === opt.code
                                    ? opt.activeClass
                                    : "bg-card text-text-secondary border-border-strong hover:bg-surface-hover"
                                )}
                              >
                                {opt.label}
                              </button>
                            ))}
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 text-[12px] text-text-muted ml-1">
                                <Lock className="size-3.5" />
                                Approved leave
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <Input
                            value={noteMap[key] || ""}
                            disabled={isLocked}
                            onChange={(e) =>
                              setNoteMap((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            placeholder="Optional note"
                            className="h-8 text-[13px] max-w-xs"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-sunken/85 text-[13px] font-semibold text-text-muted">
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Present</th>
                    <th className="py-3 px-4 text-right">Late</th>
                    <th className="py-3 px-4 text-right">Absent</th>
                    <th className="py-3 px-4 text-right">Leave</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-[14px]">
                  {monthlySummaryRows.map((row) => (
                    <tr key={`${row.person.person_type}:${row.person.id}`} className="hover:bg-[var(--primary-pale)]/55 dark:hover:bg-[var(--accent)]/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-foreground">{row.person.name}</div>
                        <div className="text-[12.5px] text-text-secondary">{row.person.designation || "—"}</div>
                      </td>
                      <td className="py-3 px-4 text-text-secondary">
                        {row.person.person_type === "teacher" ? "Teacher" : "Office Staff"}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[var(--success-text)] font-medium">
                        {row.P}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[var(--warning-text)]">
                        {row.L}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[var(--danger-text)]">
                        {row.A}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-primary">{row.LV}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-foreground">
                        {row.marked > 0 ? `${row.rate}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* In-App Print Preview Modal */}
      <PrintPreviewModal
        open={Boolean(printPreviewHtml)}
        onOpenChange={(open) => {
          if (!open) setPrintPreviewHtml(null);
        }}
        title={`Staff attendance report preview (${selectedMonth})`}
        html={printPreviewHtml ?? ""}
      />
    </div>
  );
}

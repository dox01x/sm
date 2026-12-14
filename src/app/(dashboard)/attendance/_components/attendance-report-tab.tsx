




















































































































































"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import type { SchoolInfo } from "@/lib/database.types";
import type { AttendanceFilterState } from "./attendance-filters";
import { ATTENDANCE_COLUMNS } from "@/lib/supabase/select-columns";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, CalendarCheck, AlertTriangle, Printer, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { printHtml } from "@/lib/print-utils";
import {
    renderCompactHeader,
    renderDocTitle,
    renderSignatureBlocks,
    renderDocFooter,
    wrapInPrintHtml
} from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { getDaysInMonth, calculateAttendanceRate } from "@/lib/attendance/attendance-calculator";

type AttRow = {
    id: string;
    student_id: string;
    att_date: string;
    status: string;
    students?: { name: string; roll: string } | null;
};

type StudentSummary = {
    id: string;
    name: string;
    roll: string;
    days: Map<number, "P" | "A">;
    present: number;
    absent: number;
    rate: number;
};

type Props = {
    filters: AttendanceFilterState;
};

function rateColor(rate: number): string {
    if (rate >= 90) return "text-muted-foreground";
    if (rate >= 75) return "text-muted-foreground";
    return"text-[var(--danger-text)]";
}

function rateBg(rate: number): string {
    if (rate >= 90) return "bg-surface-sunken text-foreground";
    if (rate >= 75) return "bg-surface-sunken text-foreground";
    return"bg-[var(--danger-bg)] text-[var(--danger-text)]";
}

export function AttendanceReportTab({ filters }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const [rows, setRows] = useState<AttRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const debouncedSearch = useDebounce(searchQuery, 300);
    const [classMeta, setClassMeta] = useState<{ className: string; sectionName: string }>({ className: "", sectionName: "" });

    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);

    const fetchData = useCallback(async () => {
        if (!selectedClass || !selectedSection) return;
        setLoading(true);
        try {
            const monthStr = String(month).padStart(2, "0");
            const start = `${year}-${monthStr}-01`;
            const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
            const end = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;
            const todayDhaka = getDhakaDateString();
            const cappedEnd = end > todayDhaka ? todayDhaka : end;

            const buildAttendanceQuery = () =>
                supabase
                    .from("attendance_records")
                    .select(`${ATTENDANCE_COLUMNS},students(name,roll)`)
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .gte("att_date", start)
                    .lte("att_date", cappedEnd)
                    .order("att_date")
                    .order("id");

            const [attRes, cRes, sRes] = await Promise.all([
                start > todayDhaka
                    ? Promise.resolve({ data: [] as AttRow[], error: null })
                    : fetchAllPages<AttRow>((from, to) => buildAttendanceQuery().range(from, to)),
                supabase.from("classes").select("name").eq("id", selectedClass).maybeSingle(),
                supabase.from("sections").select("name").eq("id", selectedSection).maybeSingle()
            ]);

            if (attRes.error) throw attRes.error;
            setRows(attRes.data || []);
            setClassMeta({
                className: cRes.data?.name || "Class",
                sectionName: sRes.data?.name || "Section"
            });
        } catch {
            setRows([]);
        } finally {
            setLoading(false);
        }
    }, [supabase, selectedClass, selectedSection, year, month]);

    useEffect(() => {
        void fetchData();
    }, [fetchData]);

    const studentSummaries = useMemo<StudentSummary[]>(() => {
        const map = new Map<string, StudentSummary>();
        for (const row of rows) {
            let s = map.get(row.student_id);
            if (!s) {
                s = {
                    id: row.student_id,
                    name: row.students?.name || "Student",
                    roll: row.students?.roll || "—",
                    days: new Map(),
                    present: 0,
                    absent: 0,
                    rate: 0,
                };
                map.set(row.student_id, s);
            }
            const day = parseInt(row.att_date.split("-")[2], 10);
            const status = row.status as "P" | "A";
            s.days.set(day, status);
            if (status === "P") s.present++;
            else if (status === "A") s.absent++;
        }
        for (const s of map.values()) {
            s.rate = calculateAttendanceRate(s.present, s.present + s.absent, 0);
        }
        return Array.from(map.values()).sort((a, b) =>
            a.roll.localeCompare(b.roll, undefined, { numeric: true })
        );
    }, [rows]);

    const filtered = useMemo(() => {
        const q = debouncedSearch.trim().toLowerCase();
        if (!q) return studentSummaries;
        return studentSummaries.filter(
            (s) => s.name.toLowerCase().includes(q) || s.roll.toLowerCase().includes(q)
        );
    }, [studentSummaries, debouncedSearch]);

    // Stats
    const stats = useMemo(() => {
        const totalStudents = studentSummaries.length;
        const totalDays = new Set(rows.map((r) => r.att_date)).size;
        const avgRate = totalStudents > 0
            ? Math.round(studentSummaries.reduce((a, s) => a + s.rate, 0) / totalStudents)
            : 0;
        const perfect = studentSummaries.filter((s) => s.present + s.absent > 0 && s.rate === 100).length;
        const below75 = studentSummaries.filter((s) => s.rate < 75 && s.present + s.absent > 0).length;
        return { totalStudents, totalDays, avgRate, perfect, below75 };
    }, [studentSummaries, rows]);

    const handlePrintRegister = async () => {
        if (studentSummaries.length === 0) return;

        let schoolInfo: SchoolInfo | null = null;
        try {
            schoolInfo = await getCachedSchoolInfo();
        } catch (err) {
            console.warn("[AttendanceReportTab] Failed to fetch cached school info for print header:", err);
        }

        const monthNames = [
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"
        ];
        const monthName = monthNames[month - 1] || `Month ${month}`;
        const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

        const dayHeadersHtml = days.map((d) => {
            const dayOfWeek = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
            const isWeekend = dayOfWeek === 5; // Friday is the weekly institutional holiday
            const shortDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
            const dayName = shortDays[dayOfWeek] || "";
            return `
                <th style="width: 6.1mm; text-align: center; padding: 1.5px 0; font-size: 6.8pt; ${isWeekend ? 'background: var(--p-fill-2); color: var(--p-ink-3);' : ''}">
                    <div>${d}</div>
                    <div style="font-size: 5.5pt; font-weight: 500;">${dayName}</div>
                </th>
            `;
        }).join('');

        const studentRowsHtml = studentSummaries.map((s) => {
            const dayCells = days.map((d) => {
                const dayOfWeek = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
                const isWeekend = dayOfWeek === 5; // Friday only
                const status = s.days.get(d);
                if (isWeekend) {
                    return `<td style="background: var(--p-fill-2); text-align: center; color: var(--p-ink-3); font-size: 6.8pt; padding: 1.5px 0;">—</td>`;
                }
                const mark = status === "P" ? "P" : status === "A" ? "A" : "";
                const isAbsent = status === "A";
                return `
                    <td style="text-align: center; font-size: 7pt; font-weight: 600; padding: 1.5px 0; ${isAbsent ? 'color: #991b1b;' : 'color: var(--p-ink);'}">
                        ${mark}
                    </td>
                `;
            }).join('');

            return `
                <tr>
                    <td style="text-align: center; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 7.5pt; color: var(--p-ink);">${escapeHtml(s.roll)}</td>
                    <td style="font-size: 7.5pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 34mm;">${escapeHtml(s.name)}</td>
                    ${dayCells}
                    <td class="pd-num" style="text-align: center; font-weight: 600; font-size: 7.5pt;">${s.present}</td>
                    <td class="pd-num" style="text-align: center; font-size: 7.5pt; color: var(--p-ink-3);">${s.absent}</td>
                    <td class="pd-num" style="text-align: center; font-weight: 600; font-size: 7.5pt;">${s.rate}%</td>
                </tr>
            `;
        }).join('');

        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle("MONTHLY ATTENDANCE REGISTER", undefined, { hideAccent: true });
        const sigHtml = renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Principal", name: schoolInfo?.principal_name || undefined }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `ATT-${classMeta.className}-${year}${String(month).padStart(2, '0')}`,
            timestamp: formatDhakaDate(new Date()),
            website: schoolInfo?.website
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row" style="margin-bottom: 3mm;">
                    <div><strong>CLASS:</strong> ${escapeHtml(classMeta.className)} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(classMeta.sectionName)}</div>
                    <div><strong>MONTH &amp; YEAR:</strong> ${escapeHtml(monthName)} ${year}</div>
                    <div><strong>TOTAL ENROLLED:</strong> ${studentSummaries.length} Candidates</div>
                    <div><strong>WORKING DAYS:</strong> ${stats.totalDays} Days</div>
                </div>

                <table class="pd-table pd-table-dense" style="table-layout: fixed; width: 100%; margin-bottom: 2.5mm; font-size: 7.2pt;">
                    <thead>
                        <tr>
                            <th style="width: 10mm; text-align: center;">Roll</th>
                            <th style="width: 34mm; text-align: left;">Student Name</th>
                            ${dayHeadersHtml}
                            <th style="width: 9mm; text-align: center;">Pres</th>
                            <th style="width: 9mm; text-align: center;">Abs</th>
                            <th style="width: 11mm; text-align: center;">Rate</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${studentRowsHtml}
                    </tbody>
                </table>

                <div style="display: flex; justify-content: space-between; align-items: center; font-size: 7.5pt; color: var(--p-ink-2); margin-bottom: 3mm;">
                    <div><strong>Legend:</strong> P = Present &nbsp;&bull;&nbsp; A = Absent &nbsp;&bull;&nbsp; &mdash; = Weekly Holiday (Friday)</div>
                    <div>Class Average Rate: <strong class="pd-num" data-emphasis="true">${stats.avgRate}%</strong></div>
                </div>

                <div style="margin-top: 2mm;">
                    ${sigHtml}
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Attendance Register - ${classMeta.className} ${monthName} ${year}`,
            orientation: "landscape",
            theme: "minimal",
            minimalVariant: "landscape",
            school: schoolInfo || undefined,
            body: bodyHtml
        });
        printHtml(fullHtml);
    };

    if (!selectedClass || !selectedSection) {
        return (
            <div className="rounded-xl bg-card shadow-[var(--shadow-card)] border border-border p-12 text-center">
                <CalendarCheck className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground font-medium">Select a class and section to view attendance</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="space-y-4">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="h-20 rounded-lg bg-skeleton animate-pulse" />
                    ))}
                </div>
                <div className="h-64 rounded-lg bg-skeleton animate-pulse" />
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* Number Strip */}
            <div className="bg-card rounded-xl border border-border shadow-none overflow-hidden grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border">
                {[
                    { label: stats.totalDays === 1 ? "School Day" : "School Days", value: stats.totalDays },
                    { label: "Avg. Attendance", value: stats.totalDays > 0 ? `${stats.avgRate}%` : "—" },
                    { label: "100% Attendance", value: stats.perfect },
                    { label: "Below 75%", value: stats.below75 },
                ].map((c) => (
                    <div key={c.label} className="py-5 px-6 flex flex-col justify-center">
                        <p className="kpi-value font-sans text-2xl md:text-3xl font-medium text-foreground tabular-nums leading-tight">{c.value}</p>
                        <p className="text-[13px] text-muted-foreground font-semibold mt-1">{c.label}</p>
                    </div>
                ))}
            </div>

            {/* Actions Bar: Search + Print Register Button */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="relative max-w-xs flex-1">
                    <Search size={16} strokeWidth={2} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                    <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by name or roll..."
                        className="pl-9 border border-input text-sm text-foreground"
                    />
                </div>
                <Button onClick={handlePrintRegister} variant="outline" size="sm" className="gap-2 border-border" disabled={studentSummaries.length === 0} >
                    <Printer className="h-4 w-4" />
                    Print Register
                </Button>
            </div>

            {/* Calendar Grid */}
            {filtered.length === 0 ? (
                <div className="rounded-xl bg-card shadow-[var(--shadow-card)] border border-border p-8 text-center">
                    <p className="text-sm text-muted-foreground">
                        {studentSummaries.length === 0
                            ? "No attendance data for this month"
                            : "No students match your search"}
                    </p>
                </div>
            ) : (
                <>
                    <div className="md:hidden space-y-2">
                        {filtered.map((student) => (
                            <div key={student.id} className="rounded-xl border border-border bg-card p-3 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-foreground truncate">{student.name}</p>
                                    <p className="text-xs text-muted-foreground font-mono">
                                        Roll {student.roll} • Present: {student.present} • Absent: {student.absent}
                                    </p>
                                </div>
                                <span className={`text-sm font-semibold tabular-nums shrink-0 ${rateColor(student.rate)}`}>
                                    {student.present + student.absent > 0 ? `${student.rate}%` : "—"}
                                </span>
                            </div>
                        ))}
                    </div>

                    <div className="hidden md:block bg-card rounded-xl border border-border shadow-[var(--shadow-card)] overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-[13px]">
                                <thead>
                                    <tr className="bg-surface-sunken border-b border-border">
                                        <th className="sticky left-0 z-20 bg-surface-sunken text-left py-3 px-3 font-medium text-text-muted text-[13px] w-14 min-w-[56px] max-w-[56px] border-r border-border">
                                            Roll
                                        </th>
                                        <th className="sticky left-14 z-20 bg-surface-sunken text-left py-3 px-3 font-medium text-text-muted text-[13px] min-w-[120px] max-w-[140px] border-r border-border">
                                            Student
                                        </th>
                                        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                            const dayOfWeek = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
                                            const isFriday = dayOfWeek === 5;
                                            const shortDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
                                            const dayName = shortDays[dayOfWeek] || "";
                                            return (
                                                <th
                                                    key={d}
                                                    className={`text-center py-2 px-0 font-medium w-[32px] min-w-[32px] ${isFriday ? "bg-destructive/10 text-destructive" : "text-text-muted"
                                                        }`}
                                                    title={isFriday ? `Day ${d} (${dayName} - Friday Off)` : `Day ${d} (${dayName})`}
                                                >
                                                    <div>{d}</div>
                                                    <div className={`text-[13px] font-medium ${isFriday ? "text-destructive" : "text-text-muted"}`}>{dayName}</div>
                                                </th>
                                            );
                                        })}
                                        <th className="sticky right-0 z-20 bg-surface-sunken text-center py-3 px-4 font-medium text-text-muted text-[13px] min-w-[52px] border-l border-border">
                                            Rate
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filtered.map((student, idx) => (
                                        <tr
                                            key={student.id}
                                            className={`group border-t border-border hover:bg-[var(--surface-hover)] transition-colors ${idx % 2 === 0 ? "bg-card" : "bg-card"}`}
                                        >
                                            <td className="sticky left-0 z-10 bg-card group-hover:bg-[var(--surface-hover)] py-2.5 px-3 font-mono font-semibold text-muted-foreground group-hover:text-primary transition-colors border-r border-border text-[13px] w-14 min-w-[56px] max-w-[56px]">
                                                {student.roll}
                                            </td>
                                            <td className="sticky left-14 z-10 bg-card group-hover:bg-[var(--surface-hover)] py-2.5 px-3 font-semibold text-foreground group-hover:text-primary transition-colors truncate min-w-[120px] max-w-[140px] border-r border-border text-[13px]">
                                                {student.name}
                                            </td>
                                            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                                const status = student.days.get(d);
                                                return (
                                                    <td key={d} className="text-center py-2.5 px-0">
                                                        {status === "P" ? (
                                                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[var(--success-bg)] text-[var(--success-text)] font-semibold text-[13px]" title={`Day ${d}: Present`}>
                                                                P
                                                            </span>
                                                        ) : status === "A" ? (
                                                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[var(--danger-bg)] text-[var(--danger-text)] font-semibold text-[13px]" title={`Day ${d}: Absent`}>
                                                                A
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex h-5 w-5 items-center justify-center text-muted-foreground/40 text-xs">
                                                                ·
                                                            </span>
                                                        )}
                                                    </td>
                                                );
                                            })}
                                            <td className={`sticky right-0 z-10 bg-card text-center py-2.5 px-4 font-semibold tabular-nums border-l border-border ${rateColor(student.rate)}`}>
                                                {student.present + student.absent > 0 ? `${student.rate}%` : "—"}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Footer summary */}
                        <div className="border-t border-border bg-surface-sunken px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-semibold">
                            <span className="text-muted-foreground tracking-tight">
                                {filtered.length} student{filtered.length !== 1 ? "s" : ""} • {stats.totalDays} school day{stats.totalDays !== 1 ? "s" : ""}
                            </span>
                            <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
                                <span className="flex items-center gap-1.5">
                                    <span className="inline-block h-2 w-2 rounded-full bg-primary" />
                                    Present
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="inline-block h-2 w-2 rounded-full bg-destructive" />
                                    Absent
                                </span>
                                <span className="flex items-center gap-1.5">
                                    <span className="inline-block h-1 w-2.5 rounded bg-muted-foreground/30" />
                                    No Data
                                </span>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* Below 75% Alert */}
            {stats.below75 > 0 && (() => {
                const lowList = studentSummaries.filter((s) => s.rate < 75 && s.present + s.absent > 0);
                const handleNotifyLowAttendance = async () => {
                    try {
                        const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
                        const monthLabel = `${monthNames[month - 1] || `Month ${month}`} ${year}`;
                        const res = await fetch("/api/attendance/low-attendance/notify", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                className: classMeta.className || "Class",
                                monthLabel,
                                students: lowList.map((s) => ({ studentId: s.id, rate: s.rate })),
                            }),
                        });
                        const json = (await res.json()) as { success?: boolean; sentCount?: number; skippedCount?: number; error?: string };
                        if (!res.ok || !json.success) {
                            throw new Error(json.error || "Failed to send SMS");
                        }
                        toast.success(
                            `Sent low-attendance SMS to ${json.sentCount ?? 0} guardian(s)` +
                            (json.skippedCount ? ` (${json.skippedCount} skipped)` : "")
                        );
                    } catch (err: unknown) {
                        toast.error(err instanceof Error ? err.message : "Failed to send low-attendance SMS");
                    }
                };
                return (
                    <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 shadow-none">
                        <div className="flex items-start gap-3">
                            <AlertTriangle size={18} strokeWidth={2} className="text-destructive mt-0.5 shrink-0" />
                            <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-semibold text-destructive tracking-tight">Low Attendance Alert</p>
                                    <Button
                                        type="button"
                                        size="xs"
                                        variant="outline"
                                        onClick={() => void handleNotifyLowAttendance()}
                                        className="gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 h-7 text-xs"
                                    >
                                        <MessageSquare className="h-3.5 w-3.5" />
                                        Notify Guardians (&lt;75%)
                                    </Button>
                                </div>
                                <p className="text-xs font-semibold text-destructive/80 mt-1">
                                    {stats.below75} student{stats.below75 !== 1 ? "s have" : " has"} attendance below 75% this month:
                                </p>
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                    {lowList.map((s) => (
                                        <span
                                            key={s.id}
                                            className={`inline-flex items-center gap-1 text-[13px] font-semibold px-2 py-1 rounded-md border-0 ${rateBg(s.rate)}`}
                                        >
                                            {s.name} ({s.rate}%)
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
}

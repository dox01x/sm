"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { AttendanceFilterState } from "./attendance-filters";
import { ATTENDANCE_COLUMNS } from "@/lib/supabase/select-columns";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Search, Users, CalendarCheck, AlertTriangle, TrendingUp, Printer } from "lucide-react";
import { printHtml } from "@/lib/print-utils";
import {
    renderCompactHeader,
    renderDocTitle,
    renderDocFooter,
    renderSignatureBlocks,
    wrapInPrintHtml
} from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";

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

function getDaysInMonth(year: number, month: number): number {
    return new Date(year, month, 0).getDate();
}

function rateColor(rate: number): string {
    if (rate >= 90) return "text-muted-foreground";
    if (rate >= 75) return "text-muted-foreground";
    return "text-red-500";
}

function rateBg(rate: number): string {
    if (rate >= 90) return "bg-muted/50 text-foreground";
    if (rate >= 75) return "bg-muted text-foreground";
    return "bg-red-50 dark:bg-red-950/20 text-red-700 dark:text-red-400";
}

export function AttendanceReportTab({ filters }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const [rows, setRows] = useState<AttRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [classMeta, setClassMeta] = useState<{ className: string; sectionName: string }>({ className: "", sectionName: "" });

    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);

    const fetchData = useCallback(async () => {
        if (!selectedClass || !selectedSection) return;
        setLoading(true);
        try {
            const monthStr = String(month).padStart(2, "0");
            const start = `${year}-${monthStr}-01`;
            const lastDay = getDaysInMonth(year, month);
            const end = `${year}-${monthStr}-${String(lastDay).padStart(2, "0")}`;

            const buildAttendanceQuery = () =>
                supabase
                    .from("attendance_records")
                    .select(`${ATTENDANCE_COLUMNS},students(name,roll)`)
                    .eq("class_id", selectedClass)
                    .eq("section_id", selectedSection)
                    .gte("att_date", start)
                    .lte("att_date", end)
                    .order("att_date")
                    .order("id");

            const [attRes, cRes, sRes] = await Promise.all([
                fetchAllPages<AttRow>((from, to) => buildAttendanceQuery().range(from, to)),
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
            const total = s.present + s.absent;
            s.rate = total > 0 ? Math.round((s.present / total) * 100) : 0;
        }
        return Array.from(map.values()).sort((a, b) =>
            a.roll.localeCompare(b.roll, undefined, { numeric: true })
        );
    }, [rows]);

    const filtered = useMemo(() => {
        if (!searchQuery.trim()) return studentSummaries;
        const q = searchQuery.toLowerCase();
        return studentSummaries.filter(
            (s) => s.name.toLowerCase().includes(q) || s.roll.toLowerCase().includes(q)
        );
    }, [studentSummaries, searchQuery]);

    // Stats
    const stats = useMemo(() => {
        const totalStudents = studentSummaries.length;
        const totalDays = new Set(rows.map((r) => r.att_date)).size;
        const avgRate = totalStudents > 0
            ? Math.round(studentSummaries.reduce((a, s) => a + s.rate, 0) / totalStudents)
            : 0;
        const perfect = studentSummaries.filter((s) => s.rate === 100).length;
        const below75 = studentSummaries.filter((s) => s.rate < 75 && s.present + s.absent > 0).length;
        return { totalStudents, totalDays, avgRate, perfect, below75 };
    }, [studentSummaries, rows]);

    const handlePrintRegister = async () => {
        if (studentSummaries.length === 0) return;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let schoolInfo: any = null;
        try {
            const res = await fetch("/api/school-info");
            const json = await res.json();
            if (json?.success && json.data) schoolInfo = json.data;
        } catch {}

        const monthNames = [
            "January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"
        ];
        const monthName = monthNames[month - 1] || `Month ${month}`;
        const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

        const dayHeadersHtml = days.map((d) => {
            const dObj = new Date(year, month - 1, d);
            const dayOfWeek = dObj.getDay();
            const isWeekend = dayOfWeek === 5 || dayOfWeek === 6; // Friday & Saturday in BD
            const shortDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
            const dayName = shortDays[dayOfWeek] || "";
            return `
                <th style="width: 22px; text-align: center; padding: 2px 1px; font-size: 7pt; ${isWeekend ? 'background: var(--p-fill-2); color: var(--p-ink-3);' : ''}">
                    <div>${d}</div>
                    <div style="font-size: 6pt; font-weight: 500;">${dayName}</div>
                </th>
            `;
        }).join('');

        const studentRowsHtml = studentSummaries.map((s, idx) => {
            const dayCells = days.map((d) => {
                const dObj = new Date(year, month - 1, d);
                const dayOfWeek = dObj.getDay();
                const isWeekend = dayOfWeek === 5 || dayOfWeek === 6;
                const status = s.days.get(d);
                if (isWeekend) {
                    return `<td style="background: var(--p-fill-2); text-align: center; color: var(--p-ink-3); font-size: 7pt;">—</td>`;
                }
                const mark = status === "P" ? "P" : status === "A" ? "A" : "";
                const isAbsent = status === "A";
                return `
                    <td style="text-align: center; font-size: 7.5pt; font-weight: 700; ${isAbsent ? 'color: #991b1b;' : 'color: var(--p-ink);'}">
                        ${mark}
                    </td>
                `;
            }).join('');

            return `
                <tr>
                    <td style="text-align: center; font-family: var(--p-font-sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-size: 7.5pt;">${idx + 1}</td>
                    <td style="text-align: center; font-family: var(--p-font-sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 8pt; color: var(--p-ink);">${escapeHtml(s.roll)}</td>
                    <td style="font-weight: 600; font-size: 8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 140px;">${escapeHtml(s.name)}</td>
                    ${dayCells}
                    <td style="text-align: center; font-family: var(--p-font-sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 8pt;">${s.present}</td>
                    <td style="text-align: center; font-family: var(--p-font-sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-size: 8pt; color: var(--p-ink-3);">${s.absent}</td>
                    <td style="text-align: center; font-family: var(--p-font-sans, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700; font-size: 8pt;">${s.rate}%</td>
                </tr>
            `;
        }).join('');

        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle("MONTHLY ATTENDANCE REGISTER", `${classMeta.className} • Section: ${classMeta.sectionName} • ${monthName} ${year}`);
        const sigHtml = renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Head Teacher / Principal", showSealCircle: true }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `ATT-${classMeta.className}-${year}${String(month).padStart(2, '0')}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website
        });

        const bodyHtml = `
            <div class="pd-page">
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row" style="margin-bottom: 10px;">
                    <div><strong>CLASS:</strong> ${escapeHtml(classMeta.className)} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(classMeta.sectionName)}</div>
                    <div><strong>MONTH & YEAR:</strong> ${escapeHtml(monthName)} ${year}</div>
                    <div><strong>TOTAL ENROLLED:</strong> ${studentSummaries.length} Candidates</div>
                    <div><strong>WORKING DAYS:</strong> ${stats.totalDays} Days</div>
                </div>

                <table class="pd-table pd-table-dense" style="margin-bottom: 12px; font-size: 7.5pt;">
                    <thead>
                        <tr>
                            <th style="width: 25px; text-align: center;">Sl.</th>
                            <th style="width: 35px; text-align: center;">Roll</th>
                            <th style="width: 130px; text-align: left;">Student Name</th>
                            ${dayHeadersHtml}
                            <th style="width: 30px; text-align: center;">Pres</th>
                            <th style="width: 30px; text-align: center;">Abs</th>
                            <th style="width: 35px; text-align: center;">Rate</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${studentRowsHtml}
                    </tbody>
                </table>

                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px; font-size: 7.5pt; color: var(--p-ink-2); background: var(--p-fill); padding: 4px 10px; border: 0.5pt solid var(--p-hair); border-radius: 4px;">
                    <div>
                        <strong>Key / Legend:</strong> &nbsp;
                        <span style="font-weight: 700; color: var(--p-ink);">P</span> = Present &nbsp;|&nbsp;
                        <span style="font-weight: 700; color: #991b1b;">A</span> = Absent &nbsp;|&nbsp;
                        <span style="color: var(--p-ink-3);">—</span> = Weekend / Institutional Holiday
                    </div>
                    <div>
                        Average Attendance: <strong>${stats.avgRate}%</strong> &nbsp;|&nbsp;
                        100% Attendance: <strong>${stats.perfect}</strong>
                    </div>
                </div>

                <div style="margin-top: 28px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 12px;">
                    ${footerHtml}
                </div>
            </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Attendance Register - ${classMeta.className} ${monthName} ${year}`,
            orientation: "landscape",
            body: bodyHtml
        });
        printHtml(fullHtml);
    };

    if (!selectedClass || !selectedSection) {
        return (
            <div className="rounded-lg border-2 border-dashed border-border p-12 text-center">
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
                        <div key={i} className="h-20 rounded-lg bg-muted animate-pulse" />
                    ))}
                </div>
                <div className="h-64 rounded-lg bg-muted animate-pulse" />
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* Number Strip */}
            <div className="bg-card rounded-lg border border-border shadow-none overflow-hidden grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-border">
                {[
                    { label: "School Days", value: stats.totalDays },
                    { label: "Avg. Attendance", value: `${stats.avgRate}%` },
                    { label: "100% Attendance", value: stats.perfect },
                    { label: "Below 75%", value: stats.below75 },
                ].map((c) => (
                    <div key={c.label} className="py-5 px-6 flex flex-col justify-center">
                        <p className="font-display text-2xl md:text-3xl font-bold text-foreground tabular-nums leading-tight">{c.value}</p>
                        <p className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider mt-1">{c.label}</p>
                    </div>
                ))}
            </div>

            {/* Actions Bar: Search + Print Register Button */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="relative max-w-xs flex-1">
                    <Search size={16} strokeWidth={2} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                    <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
 placeholder="Search by name or roll..."
 className="pl-9 h-9 border border-input bg-card text-sm text-foreground shadow-xs"
 />
                </div>
                <Button onClick={handlePrintRegister} variant="outline" size="sm" className="gap-2 h-9 rounded-md text-xs border-border" disabled={studentSummaries.length === 0} >
                    <Printer className="h-4 w-4" />
                    Print Register
                </Button>
            </div>

            {/* Calendar Grid */}
            {filtered.length === 0 ? (
                <div className="rounded-lg border-2 border-dashed border-border p-8 text-center">
                    <p className="text-sm text-muted-foreground">
                        {studentSummaries.length === 0
                            ? "No attendance data for this month"
                            : "No students match your search"}
                    </p>
                </div>
            ) : (
                <div className="bg-card rounded-lg border border-border shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead>
                                <tr className="bg-muted">
                                    <th className="sticky left-0 z-20 bg-muted text-left py-3 px-3 font-bold text-muted-foreground uppercase tracking-widest text-[10px] w-14 min-w-[56px] max-w-[56px] border-r border-border">
                                        Roll
                                    </th>
                                    <th className="sticky left-14 z-20 bg-muted text-left py-3 px-3 font-bold text-muted-foreground uppercase tracking-widest text-[10px] min-w-[120px] max-w-[140px] border-r border-border">
                                        Student
                                    </th>
                                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
                                        <th
                                            key={d}
                                            className="text-center py-3 px-0 font-bold text-muted-foreground/60 w-[30px] min-w-[30px]"
                                        >
                                            {d}
                                        </th>
                                    ))}
                                    <th className="sticky right-0 z-20 bg-muted text-center py-3 px-4 font-bold text-muted-foreground uppercase tracking-widest text-[10px] min-w-[52px] border-l border-border">
                                        Rate
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {filtered.map((student, idx) => (
                                    <tr
                                        key={student.id}
                                        className={`border-t border-border hover:bg-muted/40 transition-colors ${idx % 2 === 0 ? "bg-card" : "bg-card"}`}
                                    >
                                        <td className="sticky left-0 z-10 bg-card py-2.5 px-3 font-mono font-bold text-muted-foreground border-r border-border text-[11px] w-14 min-w-[56px] max-w-[56px]">
                                            {student.roll}
                                        </td>
                                        <td className="sticky left-14 z-10 bg-card py-2.5 px-3 font-bold text-foreground truncate min-w-[120px] max-w-[140px] border-r border-border text-[11px]">
                                            {student.name}
                                        </td>
                                        {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                                            const status = student.days.get(d);
                                            return (
                                                <td key={d} className="text-center py-2.5 px-0">
                                                    {status === "P" ? (
                                                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[var(--success-bg)] text-[var(--success-text)] font-semibold text-[10px]" title={`Day ${d}: Present`}>
                                                            P
                                                        </span>
                                                    ) : status === "A" ? (
                                                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[var(--danger-bg)] text-[var(--danger-text)] font-semibold text-[10px]" title={`Day ${d}: Absent`}>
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
                                        <td className={`sticky right-0 z-10 bg-card text-center py-2.5 px-4 font-bold tabular-nums border-l border-border ${rateColor(student.rate)}`}>
                                            {student.present + student.absent > 0 ? `${student.rate}%` : "—"}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer summary */}
                    <div className="border-t border-border bg-muted/50 px-4 py-3 flex items-center justify-between text-[11px] font-bold">
                        <span className="text-muted-foreground tracking-tight">
                            {filtered.length} student{filtered.length !== 1 ? "s" : ""} • {stats.totalDays} school day{stats.totalDays !== 1 ? "s" : ""}
                        </span>
                        <div className="flex items-center gap-4 text-muted-foreground">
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
            )}

            {/* Below 75% Alert */}
            {stats.below75 > 0 && (
                <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 shadow-none">
                    <div className="flex items-start gap-3">
                        <AlertTriangle size={18} strokeWidth={2} className="text-destructive mt-0.5 shrink-0" />
                        <div>
                            <p className="text-sm font-bold text-destructive tracking-tight">Low Attendance Alert</p>
                            <p className="text-xs font-semibold text-destructive/80 mt-1">
                                {stats.below75} student{stats.below75 !== 1 ? "s have" : " has"} attendance below 75% this month:
                            </p>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                {studentSummaries
                                    .filter((s) => s.rate < 75 && s.present + s.absent > 0)
                                    .map((s) => (
                                        <span
                                            key={s.id}
                                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md border-0 shadow-xs ${rateBg(s.rate)}`}
                                        >
                                            {s.name} ({s.rate}%)
                                        </span>
                                    ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

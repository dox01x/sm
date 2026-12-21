"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { compareStudentRoll } from "@/lib/class-normalization";
import { useDebounce } from "@/lib/hooks/use-debounce";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { generateDocumentCode } from "@/lib/document-codes";
import type { SchoolInfo } from "@/lib/database.types";
import { ATTENDANCE_COLUMNS } from "@/lib/supabase/select-columns";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
    ATTENDANCE_MONTHS,
    type AttendanceFilterState,
} from "./attendance-filters";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { KpiStrip } from "@/components/ui/kpi-strip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
    SURFACE_ALERT_DANGER,
    SURFACE_CARD,
    SURFACE_MASTHEAD_OUTLINE,
} from "@/components/ui/surface";
import {
    AlertCircle,
    AlertTriangle,
    CalendarCheck,
    Loader2,
    MessageSquare,
    Printer,
    RotateCcw,
    Search,
    X,
} from "lucide-react";
import { toast } from "sonner";
import { printHtml } from "@/lib/print-utils";
import {
    renderCompactHeader,
    renderDocTitle,
    renderSignatureBlocks,
    renderDocFooter,
    wrapInPrintHtml,
} from "@/lib/print-document-builder";
import { cn, escapeHtml } from "@/lib/utils";
import {
    formatDhakaDate,
    getDhakaDateString,
    getDhakaYearMonth,
} from "@/lib/date-utils";
import {
    getDaysInMonth,
    calculateAttendanceRate,
} from "@/lib/attendance/attendance-calculator";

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
    days: Map<number, "P" | "A" | "L">;
    present: number;
    absent: number;
    late: number;
    rate: number;
};

type ReportFilter = "all" | "perfect" | "low";

type Props = {
    filters: AttendanceFilterState;
    onYearMonthChange: (year: number, month: number) => void;
};

function rateColorClass(rate: number): string {
    if (rate >= 90) return "text-[var(--success-text)]";
    if (rate >= 75) return "text-[var(--info-text)]";
    return "text-[var(--danger-text)]";
}

function rateBadgeClass(rate: number): string {
    if (rate >= 90) {
        return "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]";
    }
    if (rate >= 75) {
        return "bg-[var(--info-bg)] text-[var(--info-text)] border-[var(--info-border)]";
    }
    return "bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border-[var(--badge-error-border)]";
}

function rateBarClass(rate: number): string {
    if (rate >= 90) return "bg-[var(--success)]";
    if (rate >= 75) return "bg-primary";
    return "bg-[var(--danger)]";
}

export function AttendanceReportTab({ filters, onYearMonthChange }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const [rows, setRows] = useState<AttRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [fetchError, setFetchError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState("");
    const debouncedSearch = useDebounce(searchQuery, 250);
    const [reportFilter, setReportFilter] = useState<ReportFilter>("all");
    const [notifyingLow, setNotifyingLow] = useState(false);
    const fetchReqIdRef = useRef(0);
    const [classMeta, setClassMeta] = useState<{
        className: string;
        sectionName: string;
    }>({ className: "", sectionName: "" });

    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);
    const { year: currentYear, month: currentMonth } = getDhakaYearMonth();

    const fetchData = useCallback(async () => {
        const reqId = ++fetchReqIdRef.current;
        if (!selectedClass || !selectedSection) return;
        setLoading(true);
        setFetchError(null);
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
                    : fetchAllPages<AttRow>((from, to) =>
                          buildAttendanceQuery().range(from, to)
                      ),
                supabase
                    .from("classes")
                    .select("name")
                    .eq("id", selectedClass)
                    .maybeSingle(),
                supabase
                    .from("sections")
                    .select("name")
                    .eq("id", selectedSection)
                    .maybeSingle(),
            ]);

            if (reqId !== fetchReqIdRef.current) return;
            if (attRes.error) throw attRes.error;
            setRows(attRes.data || []);
            setClassMeta({
                className: cRes.data?.name || "Class",
                sectionName: sRes.data?.name || "Section",
            });
        } catch (err: unknown) {
            if (reqId !== fetchReqIdRef.current) return;
            setRows([]);
            setFetchError(
                err instanceof Error
                    ? err.message
                    : "Failed to load monthly attendance register"
            );
        } finally {
            if (reqId === fetchReqIdRef.current) {
                setLoading(false);
            }
        }
    }, [supabase, selectedClass, selectedSection, year, month]);

    useEffect(() => {
        void fetchData();
    }, [fetchData]);

    useEffect(() => {
        setReportFilter("all");
    }, [selectedClass, selectedSection, year, month]);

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
                    late: 0,
                    rate: 0,
                };
                map.set(row.student_id, s);
            }
            const day = parseInt(row.att_date.split("-")[2] ?? "", 10);
            if (!Number.isFinite(day)) continue;
            const normStatus = (row.status || "").toUpperCase().trim();
            const isPresent = normStatus === "P" || normStatus === "PRESENT";
            const isLate = normStatus === "L" || normStatus === "LATE";
            const isAbsent = normStatus === "A" || normStatus === "ABSENT";
            if (!isPresent && !isLate && !isAbsent) continue;
            s.days.set(day, isPresent ? "P" : isLate ? "L" : "A");
            if (isPresent) s.present++;
            else if (isLate) s.late++;
            else s.absent++;
        }
        for (const s of map.values()) {
            s.rate = calculateAttendanceRate(s.present, s.present + s.absent + s.late, 0);
        }
        return Array.from(map.values()).sort((a, b) =>
            compareStudentRoll(a.roll, b.roll)
        );
    }, [rows]);

    const stats = useMemo(() => {
        const totalStudents = studentSummaries.length;
        const totalDays = new Set(rows.map((r) => r.att_date)).size;
        const avgRate =
            totalStudents > 0
                ? Math.round(
                      studentSummaries.reduce((a, s) => a + s.rate, 0) /
                          totalStudents
                  )
                : 0;
        const perfect = studentSummaries.filter(
            (s) => s.present + s.absent > 0 && s.rate === 100
        ).length;
        const below75 = studentSummaries.filter(
            (s) => s.rate < 75 && s.present + s.absent > 0
        ).length;
        return { totalStudents, totalDays, avgRate, perfect, below75 };
    }, [studentSummaries, rows]);

    const filtered = useMemo(() => {
        const q = debouncedSearch.trim().toLowerCase();
        return studentSummaries.filter((s) => {
            if (
                q &&
                !s.name.toLowerCase().includes(q) &&
                !s.roll.toLowerCase().includes(q)
            ) {
                return false;
            }
            if (reportFilter === "perfect") {
                return s.present + s.absent > 0 && s.rate === 100;
            }
            if (reportFilter === "low") {
                return s.present + s.absent > 0 && s.rate < 75;
            }
            return true;
        });
    }, [studentSummaries, debouncedSearch, reportFilter]);

    const lowList = useMemo(
        () =>
            studentSummaries.filter(
                (s) => s.rate < 75 && s.present + s.absent > 0
            ),
        [studentSummaries]
    );

    const handleNotifyLowAttendance = async () => {
        if (lowList.length === 0 || notifyingLow) return;
        setNotifyingLow(true);
        try {
            const monthLabel = `${
                ATTENDANCE_MONTHS[month - 1]?.l || `Month ${month}`
            } ${year}`;
            const res = await fetch("/api/attendance/low-attendance/notify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    className: classMeta.className || "Class",
                    monthLabel,
                    students: lowList.map((s) => ({
                        studentId: s.id,
                        rate: s.rate,
                    })),
                }),
            });
            const json = (await res.json()) as {
                success?: boolean;
                sentCount?: number;
                skippedCount?: number;
                error?: string;
            };
            if (!res.ok || !json.success) {
                throw new Error(json.error || "Failed to send SMS");
            }
            toast.success(
                `Sent low-attendance SMS to ${json.sentCount ?? 0} guardian(s)` +
                    (json.skippedCount ? ` (${json.skippedCount} skipped)` : "")
            );
        } catch (err: unknown) {
            toast.error(
                err instanceof Error
                    ? err.message
                    : "Failed to send low-attendance SMS"
            );
        } finally {
            setNotifyingLow(false);
        }
    };

    const handlePrintRegister = async () => {
        if (studentSummaries.length === 0) return;

        let schoolInfo: SchoolInfo | null = null;
        try {
            schoolInfo = await getCachedSchoolInfo();
        } catch (err) {
            console.warn(
                "[AttendanceReportTab] Failed to fetch cached school info for print header:",
                err
            );
        }

        const monthName =
            ATTENDANCE_MONTHS[month - 1]?.l || `Month ${month}`;
        const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

        const dayHeadersHtml = days
            .map((d) => {
                const dayOfWeek = new Date(
                    Date.UTC(year, month - 1, d)
                ).getUTCDay();
                const isWeekend = dayOfWeek === 5;
                const shortDays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
                const dayName = shortDays[dayOfWeek] || "";
                return `
                <th style="width: 6.1mm; text-align: center; padding: 1.5px 0; font-size: 6.8pt; ${
                    isWeekend
                        ? "background: var(--p-fill-2); color: var(--p-ink-3);"
                        : ""
                }">
                    <div>${d}</div>
                    <div style="font-size: 5.5pt; font-weight: 500;">${dayName}</div>
                </th>
            `;
            })
            .join("");

        const studentRowsHtml = studentSummaries
            .map((s) => {
                const dayCells = days
                    .map((d) => {
                        const dayOfWeek = new Date(
                            Date.UTC(year, month - 1, d)
                        ).getUTCDay();
                        const isWeekend = dayOfWeek === 5;
                        const status = s.days.get(d);
                        if (isWeekend) {
                            return `<td style="background: var(--p-fill-2); text-align: center; color: var(--p-ink-3); font-size: 6.8pt; padding: 1.5px 0;">—</td>`;
                        }
                        const mark =
                            status === "P" ? "P" : status === "L" ? "L" : status === "A" ? "A" : "";
                        const colorStyle =
                            status === "A"
                                ? "color: #991b1b;"
                                : status === "L"
                                  ? "color: #92400e;"
                                  : "color: var(--p-ink);";
                        return `
                    <td style="text-align: center; font-size: 7pt; font-weight: 600; padding: 1.5px 0; ${colorStyle}">
                        ${mark}
                    </td>
                `;
                    })
                    .join("");

                return `
                <tr>
                    <td style="text-align: center; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 7.5pt; color: var(--p-ink);">${escapeHtml(
                        s.roll
                    )}</td>
                    <td style="font-size: 7.5pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 34mm;">${escapeHtml(
                        s.name
                    )}</td>
                    ${dayCells}
                    <td class="pd-num" style="text-align: center; font-weight: 600; font-size: 7.5pt;">${
                        s.present
                    }</td>
                    <td class="pd-num" style="text-align: center; font-size: 7.5pt; color: var(--p-ink-3);">${
                        s.absent
                    }</td>
                    <td class="pd-num" style="text-align: center; font-weight: 600; font-size: 7.5pt;">${
                        s.rate
                    }%</td>
                </tr>
            `;
            })
            .join("");

        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle(
            "MONTHLY ATTENDANCE REGISTER",
            undefined,
            { hideAccent: true }
        );
        const sigHtml = renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Principal", name: schoolInfo?.principal_name || undefined },
        ]);
        const footerHtml = renderDocFooter({
            docNo: generateDocumentCode("ATT", { year }),
            timestamp: formatDhakaDate(new Date()),
            website: schoolInfo?.website,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row" style="margin-bottom: 3mm;">
                    <div><strong>CLASS:</strong> ${escapeHtml(
                        classMeta.className
                    )} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(
            classMeta.sectionName
        )}</div>
                    <div><strong>MONTH &amp; YEAR:</strong> ${escapeHtml(
                        monthName
                    )} ${year}</div>
                    <div><strong>TOTAL ENROLLED:</strong> ${
                        studentSummaries.length
                    } Candidates</div>
                    <div><strong>WORKING DAYS:</strong> ${
                        stats.totalDays
                    } Days</div>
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
                    <div>Class Average Rate: <strong class="pd-num" data-emphasis="true">${
                        stats.avgRate
                    }%</strong></div>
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
            body: bodyHtml,
        });
        printHtml(fullHtml);
    };

    if (!selectedClass || !selectedSection) {
        return (
            <EmptyState
                icon={CalendarCheck}
                title="Select a class and section"
                description="Choose a class and section from the header above to view the monthly attendance register."
            />
        );
    }

    const baseYears = [currentYear - 2, currentYear - 1, currentYear];
    const yearOptions = baseYears.includes(year)
        ? baseYears
        : [...baseYears, year].sort((a, b) => a - b);
    const isViewingCurrentMonth =
        year === currentYear && month === currentMonth;

    if (loading) {
        return (
            <div className="space-y-5">
                <Skeleton className="h-[74px] w-full rounded-2xl" />
                <Skeleton className="h-[136px] w-full rounded-2xl" />
                <div className={`${SURFACE_CARD} p-5 space-y-3`}>
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <Skeleton className="h-12 w-full rounded-lg" />
                    <Skeleton className="h-12 w-full rounded-lg" />
                    <Skeleton className="h-12 w-full rounded-lg" />
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {/* Month / Year & Print Register Bar */}
            <section
                aria-label="Report period and print controls"
                className={`${SURFACE_CARD} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5`}
            >
                <div className="flex flex-wrap items-center gap-2.5">
                    <Select
                        value={String(month)}
                        onValueChange={(v) =>
                            onYearMonthChange(year, Number(v))
                        }
                    >
                        <SelectTrigger
                            id="attendance-report-month"
                            aria-label="Report month"
                            className="h-11 sm:h-10 w-[145px] rounded-lg border-border-strong bg-card text-[13.5px] font-medium"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {ATTENDANCE_MONTHS.map((m) => {
                                const isFutureMonth =
                                    year > currentYear ||
                                    (year === currentYear &&
                                        m.v > currentMonth);
                                return (
                                    <SelectItem
                                        key={m.v}
                                        value={String(m.v)}
                                        disabled={isFutureMonth}
                                    >
                                        {m.l}
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>

                    <Select
                        value={String(year)}
                        onValueChange={(v) =>
                            onYearMonthChange(Number(v), month)
                        }
                    >
                        <SelectTrigger
                            id="attendance-report-year"
                            aria-label="Report year"
                            className="h-11 sm:h-10 w-[108px] rounded-lg border-border-strong bg-card text-[13.5px] font-medium tabular-nums"
                        >
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {yearOptions.map((y) => (
                                <SelectItem key={y} value={String(y)}>
                                    {y}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {!isViewingCurrentMonth && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                onYearMonthChange(currentYear, currentMonth)
                            }
                            className="h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium"
                        >
                            This month
                        </Button>
                    )}
                </div>

                <Button
                    type="button"
                    variant="outline"
                    onClick={handlePrintRegister}
                    disabled={studentSummaries.length === 0}
                    className={SURFACE_MASTHEAD_OUTLINE}
                >
                    <Printer className="size-4" />
                    <span>Print register</span>
                </Button>
            </section>

            {fetchError && (
                <div
                    role="alert"
                    className={`${SURFACE_ALERT_DANGER} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                    <div className="flex items-start gap-2.5 text-sm">
                        <AlertCircle className="size-4.5 shrink-0 mt-0.5" />
                        <span>{fetchError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void fetchData()}
                        className={`${SURFACE_MASTHEAD_OUTLINE} shrink-0`}
                    >
                        <RotateCcw className="size-3.5" />
                        Retry
                    </Button>
                </div>
            )}

            {/* 4-Column Hairline KPI Strip */}
            <KpiStrip
                columns={4}
                ariaLabel="Monthly attendance overview"
                items={[
                    {
                        id: "school-days",
                        label:
                            stats.totalDays === 1
                                ? "School day"
                                : "School days",
                        value: stats.totalDays,
                        primaryFact: "Days with recorded roll call",
                        active: reportFilter === "all",
                        onClick: () => setReportFilter("all"),
                    },
                    {
                        id: "average-rate",
                        label: "Average attendance",
                        value:
                            stats.totalDays > 0 ? `${stats.avgRate}%` : "—",
                        progressPct:
                            stats.totalDays > 0 ? stats.avgRate : 0,
                        primaryFact:
                            stats.totalStudents > 0
                                ? `Across ${stats.totalStudents} students`
                                : "No recorded sessions",
                    },
                    {
                        id: "perfect",
                        label: "Perfect attendance",
                        value: stats.perfect,
                        badge: {
                            text: "100%",
                            tone: stats.perfect > 0 ? "success" : "neutral",
                        },
                        primaryFact: "Zero absences this month",
                        secondaryFact: "Click to filter",
                        active: reportFilter === "perfect",
                        onClick: () =>
                            setReportFilter((prev) =>
                                prev === "perfect" ? "all" : "perfect"
                            ),
                    },
                    {
                        id: "below-75",
                        label: "Below 75%",
                        value: stats.below75,
                        badge: {
                            text: stats.below75 > 0 ? "Attention" : "Clear",
                            tone: stats.below75 > 0 ? "danger" : "success",
                        },
                        primaryFact: "Students needing follow-up",
                        secondaryFact: "Click to filter",
                        active: reportFilter === "low",
                        onClick: () =>
                            setReportFilter((prev) =>
                                prev === "low" ? "all" : "low"
                            ),
                    },
                ]}
            />

            {/* Main Register Card */}
            {studentSummaries.length === 0 ? (
                <EmptyState
                    icon={CalendarCheck}
                    title="No attendance data for this month"
                    description="Record daily roll call in Take attendance to populate the monthly register."
                />
            ) : (
                <section
                    aria-label="Monthly attendance register"
                    className={`${SURFACE_CARD} overflow-hidden`}
                >
                    <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-3">
                        <div className="relative flex-1 min-w-[200px] max-w-xs">
                            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                            <Input
                                id="attendance-report-search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search by name or roll..."
                                aria-label="Search monthly report"
                                className="h-11 sm:h-10 pl-9 pr-9 rounded-lg border-border-strong bg-card text-sm text-foreground"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => setSearchQuery("")}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 size-6 rounded-md inline-flex items-center justify-center text-text-muted hover:text-foreground hover:bg-surface-hover cursor-pointer"
                                >
                                    <X className="size-3.5" />
                                </button>
                            )}
                        </div>

                        <SegmentedControl<ReportFilter>
                            ariaLabel="Filter students by attendance rate"
                            size="sm"
                            value={reportFilter}
                            onValueChange={setReportFilter}
                            options={[
                                {
                                    value: "all",
                                    label: "All",
                                    badge: studentSummaries.length,
                                },
                                {
                                    value: "perfect",
                                    label: "100%",
                                    badge: stats.perfect,
                                },
                                {
                                    value: "low",
                                    label: "Below 75%",
                                    badge: stats.below75,
                                },
                            ]}
                        />
                    </div>

                    {filtered.length === 0 ? (
                        <div className="p-8 text-center space-y-3">
                            <p className="text-sm font-medium text-text-secondary">
                                No students match your current filter.
                            </p>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                    setSearchQuery("");
                                    setReportFilter("all");
                                }}
                                className={SURFACE_MASTHEAD_OUTLINE}
                            >
                                Clear filters
                            </Button>
                        </div>
                    ) : (
                        <>
                            {/* Mobile summary cards */}
                            <ul
                                role="list"
                                aria-label="Student monthly attendance summary"
                                className="md:hidden divide-y divide-border"
                            >
                                {filtered.map((student) => {
                                    const hasMarks =
                                        student.present + student.absent > 0;
                                    return (
                                        <li
                                            key={student.id}
                                            className="p-4 space-y-2.5"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-[14.5px] font-semibold text-foreground truncate">
                                                        {student.name}
                                                    </p>
                                                    <p className="text-[12.5px] text-text-muted tabular-nums mt-0.5">
                                                        Roll {student.roll} ·{" "}
                                                        {student.present}P ·{" "}
                                                        {student.absent}A
                                                    </p>
                                                </div>
                                                <span
                                                    className={cn(
                                                        "inline-flex items-center rounded-md border px-2 py-0.5 text-[12.5px] font-semibold tabular-nums shrink-0",
                                                        hasMarks
                                                            ? rateBadgeClass(
                                                                  student.rate
                                                              )
                                                            : "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]"
                                                    )}
                                                >
                                                    {hasMarks
                                                        ? `${student.rate}%`
                                                        : "—"}
                                                </span>
                                            </div>
                                            {hasMarks && (
                                                <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                                                    <div
                                                        className={cn(
                                                            "h-full rounded-full transition-[width] duration-300",
                                                            rateBarClass(
                                                                student.rate
                                                            )
                                                        )}
                                                        style={{
                                                            width: `${student.rate}%`,
                                                        }}
                                                    />
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>

                            {/* Desktop register matrix */}
                            <div className="hidden md:block overflow-x-auto thin-scrollbar">
                                <table className="w-full text-[13px] border-collapse">
                                    <thead>
                                        <tr className="bg-surface-sunken/85 border-b border-border">
                                            <th className="sticky left-0 z-20 bg-surface-sunken text-left py-3 px-3 font-semibold text-text-muted text-[13px] w-16 min-w-[64px] border-r border-border">
                                                Roll
                                            </th>
                                            <th className="sticky left-16 z-20 bg-surface-sunken text-left py-3 px-3 font-semibold text-text-muted text-[13px] min-w-[160px] max-w-[200px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]">
                                                Student
                                            </th>
                                            {Array.from(
                                                { length: daysInMonth },
                                                (_, i) => i + 1
                                            ).map((d) => {
                                                const dayOfWeek = new Date(
                                                    Date.UTC(year, month - 1, d)
                                                ).getUTCDay();
                                                const isFriday =
                                                    dayOfWeek === 5;
                                                const shortDays = [
                                                    "Su",
                                                    "Mo",
                                                    "Tu",
                                                    "We",
                                                    "Th",
                                                    "Fr",
                                                    "Sa",
                                                ];
                                                const dayName =
                                                    shortDays[dayOfWeek] || "";
                                                return (
                                                    <th
                                                        key={d}
                                                        className={cn(
                                                            "text-center py-2 px-0 font-semibold w-[32px] min-w-[32px] tabular-nums",
                                                            isFriday
                                                                ? "bg-[var(--danger-bg)]/70 text-[var(--danger-text)]"
                                                                : "text-text-muted"
                                                        )}
                                                        title={
                                                            isFriday
                                                                ? `Day ${d} (${dayName} · Friday Off)`
                                                                : `Day ${d} (${dayName})`
                                                        }
                                                    >
                                                        <div>{d}</div>
                                                        <div
                                                            className={cn(
                                                                "text-[11px] font-medium",
                                                                isFriday
                                                                    ? "text-[var(--danger-text)]"
                                                                    : "text-text-muted"
                                                            )}
                                                        >
                                                            {dayName}
                                                        </div>
                                                    </th>
                                                );
                                            })}
                                            <th className="sticky right-0 z-20 bg-surface-sunken text-center py-3 px-3 font-semibold text-text-muted text-[13px] min-w-[68px] border-l border-border">
                                                Rate
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filtered.map((student) => {
                                            const hasMarks =
                                                student.present +
                                                    student.absent >
                                                0;
                                            return (
                                                <tr
                                                    key={student.id}
                                                    className="group border-t border-border bg-card hover:bg-[var(--primary-pale)] dark:hover:bg-secondary transition-colors"
                                                >
                                                    <td className="sticky left-0 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary py-2.5 px-3 font-semibold text-text-secondary tabular-nums border-r border-border text-[13px] w-16 min-w-[64px]">
                                                        {student.roll}
                                                    </td>
                                                    <td
                                                        title={student.name}
                                                        className="sticky left-16 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary py-2.5 px-3 font-semibold text-foreground truncate min-w-[160px] max-w-[200px] border-r border-border shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] text-[13.5px]"
                                                    >
                                                        {student.name}
                                                    </td>
                                                    {Array.from(
                                                        { length: daysInMonth },
                                                        (_, i) => i + 1
                                                    ).map((d) => {
                                                        const dayOfWeek =
                                                            new Date(
                                                                Date.UTC(
                                                                    year,
                                                                    month - 1,
                                                                    d
                                                                )
                                                            ).getUTCDay();
                                                        const isFriday =
                                                            dayOfWeek === 5;
                                                        const status =
                                                            student.days.get(d);
                                                        return (
                                                            <td
                                                                key={d}
                                                                className={cn(
                                                                    "text-center py-2 px-0",
                                                                    isFriday &&
                                                                        !status &&
                                                                        "bg-surface-sunken/70"
                                                                )}
                                                            >
                                                                {status ===
                                                                "P" ? (
                                                                    <span
                                                                        className="inline-flex size-[22px] items-center justify-center rounded-md bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border border-[var(--badge-success-border)] font-semibold text-[12px]"
                                                                        title={`Day ${d}: Present`}
                                                                    >
                                                                        P
                                                                    </span>
                                                                ) : status ===
                                                                  "L" ? (
                                                                    <span
                                                                        className="inline-flex size-[22px] items-center justify-center rounded-md bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border border-[var(--badge-warning-border)] font-semibold text-[12px]"
                                                                        title={`Day ${d}: Late`}
                                                                    >
                                                                        L
                                                                    </span>
                                                                ) : status ===
                                                                  "A" ? (
                                                                    <span
                                                                        className="inline-flex size-[22px] items-center justify-center rounded-md bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border border-[var(--badge-error-border)] font-semibold text-[12px]"
                                                                        title={`Day ${d}: Absent`}
                                                                    >
                                                                        A
                                                                    </span>
                                                                ) : (
                                                                    <span className="inline-flex size-[22px] items-center justify-center text-text-muted/50 text-xs">
                                                                        ·
                                                                    </span>
                                                                )}
                                                            </td>
                                                        );
                                                    })}
                                                    <td
                                                        className={cn(
                                                            "sticky right-0 z-10 bg-card group-hover:bg-[var(--primary-pale)] dark:group-hover:bg-secondary text-center py-2.5 px-3 font-semibold tabular-nums border-l border-border",
                                                            hasMarks
                                                                ? rateColorClass(
                                                                      student.rate
                                                                  )
                                                                : "text-text-muted"
                                                        )}
                                                    >
                                                        {hasMarks
                                                            ? `${student.rate}%`
                                                            : "—"}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Footer summary */}
                            <div className="border-t border-border bg-surface-sunken/70 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px] font-medium text-text-secondary tabular-nums">
                                <span>
                                    {filtered.length}{" "}
                                    {filtered.length === 1
                                        ? "student"
                                        : "students"}{" "}
                                    · {stats.totalDays} school{" "}
                                    {stats.totalDays === 1 ? "day" : "days"}
                                </span>
                                <div className="flex flex-wrap items-center gap-4">
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="size-2 rounded-full bg-[var(--success)]" />
                                        Present
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="size-2 rounded-full bg-[var(--danger)]" />
                                        Absent
                                    </span>
                                    <span className="inline-flex items-center gap-1.5">
                                        <span className="h-1 w-2.5 rounded bg-border-strong" />
                                        No data
                                    </span>
                                </div>
                            </div>
                        </>
                    )}
                </section>
            )}

            {/* Below 75% Alert */}
            {lowList.length > 0 && (
                <section
                    aria-label="Low attendance alert"
                    className={`${SURFACE_ALERT_DANGER} p-5`}
                >
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="size-5 shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <p className="text-[15px] font-semibold">
                                        Low attendance alert
                                    </p>
                                    <p className="text-[13px] opacity-90 mt-0.5 tabular-nums">
                                        {lowList.length}{" "}
                                        {lowList.length === 1
                                            ? "student has"
                                            : "students have"}{" "}
                                        attendance below 75% this month.
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={notifyingLow}
                                    onClick={() =>
                                        void handleNotifyLowAttendance()
                                    }
                                    className="h-9 rounded-lg border-[var(--badge-error-border)] bg-card text-[var(--danger-text)] hover:bg-[var(--badge-error-bg)] gap-1.5"
                                >
                                    {notifyingLow ? (
                                        <>
                                            <Loader2 className="size-3.5 animate-spin" />
                                            <span>Sending...</span>
                                        </>
                                    ) : (
                                        <>
                                            <MessageSquare className="size-3.5" />
                                            <span>
                                                Notify guardians (&lt;75%)
                                            </span>
                                        </>
                                    )}
                                </Button>
                            </div>
                            <div className="mt-3.5 flex flex-wrap gap-2">
                                {lowList.map((s) => (
                                    <span
                                        key={s.id}
                                        className={cn(
                                            "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[13px] font-semibold tabular-nums",
                                            rateBadgeClass(s.rate)
                                        )}
                                    >
                                        <span>{s.name}</span>
                                        <span className="opacity-80">
                                            {s.rate}%
                                        </span>
                                    </span>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>
            )}
        </div>
    );
}

// Teacher-specific weekly routine view page
"use client";

import { useEffect, useState, useMemo, use } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Teacher } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { CalendarCheck, Printer, ArrowLeft, AlertTriangle as Warning } from "lucide-react";
import Link from "next/link";
import { printHtml } from "@/lib/print-utils";
import {
    renderCompactHeader,
    renderDocTitle,
    renderSignatureBlocks,
    renderDocFooter,
    wrapInPrintHtml,
} from "@/lib/print-document-builder";

const DAY_NAMES_EN = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"];

interface TeacherRoutineEntry {
    id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    room_id: string | null;
    classes: { id: string; name: string } | null;
    sections: { id: string; name: string } | null;
    subjects: { id: string; name: string } | null;
    rooms: { id: string; name: string } | null;
}

function timeToMinutes(t: string): number {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
}

function formatTime12(t: string): string {
    try {
        const [h, m] = t.split(":").map(Number);
        const ampm = h >= 12 ? "PM" : "AM";
        const h12 = h % 12 || 12;
        return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
    } catch { return t; }
}

export default function TeacherRoutinePage({ params }: { params: Promise<{ teacherId: string }> }) {
    const { teacherId } = use(params);
    const supabase = useMemo(() => createClient(), []);

    const [teacher, setTeacher] = useState<Teacher | null>(null);
    const [entries, setEntries] = useState<TeacherRoutineEntry[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        (async () => {
            const res = await fetch(`/api/administration/routine/by-teacher?teacher_id=${teacherId}`);
            const result = await res.json();
            if (result.success) {
                setTeacher(result.data.teacher);
                setEntries(result.data.entries || []);
            }
            setLoading(false);
        })();
    }, [teacherId, supabase]);

    // Detect conflicts and warnings within this teacher's schedule
    const { conflicts, warnings } = useMemo(() => {
        const conflictsSet: Set<string> = new Set();
        const warningsSet: Set<string> = new Set();
        for (let i = 0; i < entries.length; i++) {
            for (let j = i + 1; j < entries.length; j++) {
                if (entries[i].day_of_week !== entries[j].day_of_week) continue;
                const aS = timeToMinutes(entries[i].start_time), aE = timeToMinutes(entries[i].end_time);
                const bS = timeToMinutes(entries[j].start_time), bE = timeToMinutes(entries[j].end_time);
                if (aS < bE && bS < aE) {
                    if (entries[i].classes?.id === entries[j].classes?.id) {
                        warningsSet.add(entries[i].id);
                        warningsSet.add(entries[j].id);
                    } else {
                        conflictsSet.add(entries[i].id);
                        conflictsSet.add(entries[j].id);
                    }
                }
            }
        }
        return { conflicts: conflictsSet, warnings: warningsSet };
    }, [entries]);

    if (loading) {
        return (
            <div className="space-y-6">
                <Skeleton className="h-8 w-48" />
                <div className="grid gap-4"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
            </div>
        );
    }

    if (!teacher) {
        return (
            <div className="text-center py-16">
                <p className="text-muted-foreground">Teacher not found</p>
                <Link href="/administration/routine">
                    <Button variant="outline" className="mt-4">Back to Routine</Button>
                </Link>
            </div>
        );
    }

    const handlePrint = async () => {
        if (!teacher) return;
        let schoolInfo: any = null;
        try {
            const { data } = await supabase.from("school_info").select("*").limit(1).maybeSingle();
            schoolInfo = data;
        } catch {
            // ignore
        }

        const headerHtml = renderCompactHeader(schoolInfo, {
            centered: true,
            noBorder: true
        });
        const titleHtml = renderDocTitle(
            "Faculty Weekly Class Schedule",
            `Faculty Member: ${teacher.name} (${teacher.designation || "Teacher"})${teacher.subject_specialty ? ` • Subject: ${teacher.subject_specialty}` : ""}`
        );

        const rowsHtml = DAY_NAMES_EN.map((dayName, dayIndex) => {
            const dayEntries = entries
                .filter((e) => e.day_of_week === dayIndex)
                .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));

            if (dayEntries.length === 0) {
                return `
                    <tr>
                        <td class="pd-text-center" style="font-weight: 700; width: 28mm; background-color: var(--p-fill);">${dayName}</td>
                        <td colspan="5" class="pd-text-center" style="color: var(--p-ink-3); font-style: italic;">No classes scheduled</td>
                    </tr>
                `;
            }

            return dayEntries.map((e, idx) => `
                <tr>
                    ${idx === 0 ? `<td rowspan="${dayEntries.length}" class="pd-text-center" style="font-weight: 700; width: 28mm; background-color: var(--p-fill); vertical-align: middle;">${dayName}</td>` : ""}
                    <td class="pd-text-center" style="font-family: monospace; font-weight: 600; width: 35mm;">
                        ${formatTime12(e.start_time)} – ${formatTime12(e.end_time)}
                    </td>
                    <td style="font-weight: 700; width: 40mm;">
                        ${e.classes?.name || "—"} (${e.sections?.name || "—"})
                    </td>
                    <td style="font-weight: 600;">
                        ${e.subjects?.name || "—"}
                    </td>
                    <td class="pd-text-center" style="width: 30mm;">
                        ${e.rooms?.name || "—"}
                    </td>
                    <td class="pd-text-center" style="width: 25mm; font-size: 8.5pt; color: var(--p-ink-2);">
                        ${conflicts.has(e.id) ? '<span style="font-weight: 700;">Conflict</span>' : 'Regular'}
                    </td>
                </tr>
            `).join("");
        }).join("");

        const tableHtml = `
            <table class="pd-table" style="margin-top: 4mm; margin-bottom: 5mm;">
                <thead>
                    <tr>
                        <th class="pd-text-center" style="width: 28mm;">Day</th>
                        <th class="pd-text-center" style="width: 35mm;">Time Period</th>
                        <th style="width: 40mm;">Class & Section</th>
                        <th>Subject Name</th>
                        <th class="pd-text-center" style="width: 30mm;">Room No</th>
                        <th class="pd-text-center" style="width: 25mm;">Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
        `;

        const sigsHtml = renderSignatureBlocks([
            { title: "Teacher's Signature" },
            { title: "Academic In-Charge" },
            { title: "Principal / Headmaster", showSealCircle: true }
        ]);

        const footerHtml = renderDocFooter({
            hideDocNo: true,
            hidePageText: true,
            website: "Official Institutional Faculty Weekly Routine • Valid Without Physical Signature"
        });

        const bodyContent = `
            ${headerHtml}
            ${titleHtml}
            ${tableHtml}
            ${sigsHtml}
            ${footerHtml}
        `;

        const html = wrapInPrintHtml({
            title: `Routine_${teacher.name.replace(/\s+/g, "_")}`,
            body: bodyContent,
            orientation: "landscape"
        });

        printHtml(html);
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2 mb-1 print:hidden">
                        <Link href="/administration/routine">
                            <Button variant="ghost" size="icon" className="h-7 w-7">
                                <ArrowLeft className="h-4 w-4" />
                            </Button>
                        </Link>
                        <span className="text-sm text-muted-foreground">Teacher Routine</span>
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground font-heading mb-1">{teacher.name}</h1>
                    <p className="text-muted-foreground mt-0.5 text-sm">
                        {teacher.designation || "Teacher"}
                        {teacher.subject_specialty && ` · ${teacher.subject_specialty}`}
                        {teacher.phone && ` · ${teacher.phone}`}
                    </p>
                </div>
                <div className="flex items-center gap-2 no-print">
                    <Badge variant="secondary">{entries.length} classes/week</Badge>
                    {conflicts.size > 0 && (
                        <Badge variant="destructive" className="gap-1">
                            <Warning size={12} strokeWidth={1.5} className=" " />
                            {conflicts.size} conflicts
                        </Badge>
                    )}
                    {warnings.size > 0 && (
                        <Badge variant="secondary" className="gap-1 bg-amber-500 text-white hover:bg-amber-600 border-none">
                            <Warning size={12} strokeWidth={1.5} className=" " />
                            {warnings.size} warnings
                        </Badge>
                    )}
                    <Button variant="outline" size="sm" onClick={handlePrint} className="gap-1.5">
                        <Printer size={16} strokeWidth={1.5} className=" " />
                        Print
                    </Button>
                </div>
            </div>

            {/* Day-by-day schedule */}
            <div className="space-y-3">
                {DAY_NAMES_EN.map((dayName, dayIndex) => {
                    const dayEntries = entries.filter((e) => e.day_of_week === dayIndex);
                    if (dayEntries.length === 0) return null;
                    return (
                        <Card key={dayIndex}>
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm flex items-center gap-2">
                                    <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                                    {dayName}
                                    <Badge variant="secondary" className="text-[10px] px-1.5">{dayEntries.length} classes</Badge>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pb-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                                    {dayEntries.map((e) => {
                                        const hasConflict = conflicts.has(e.id);
                                        const hasWarning = !hasConflict && warnings.has(e.id);
                                        return (
                                            <div
                                                key={e.id}
                                                className={`rounded-lg p-2.5 transition-colors ${
                                                    hasConflict
                                                        ? "bg-destructive/10 dark:bg-destructive/100/10 border border-red-200 dark:border-red-500/30"
                                                        : hasWarning
                                                        ? "bg-amber-500/10 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30"
                                                        : "bg-accent/50"
                                                }`}
                                            >
                                                {hasConflict && (
                                                    <div className="flex items-center gap-1 mb-1">
                                                        <Warning size={12} strokeWidth={1.5} className=" text-red-500" />
                                                        <span className="text-[10px] text-destructive dark:text-red-400 font-medium">Time Conflict</span>
                                                    </div>
                                                )}
                                                {hasWarning && (
                                                    <div className="flex items-center gap-1 mb-1">
                                                        <Warning size={12} strokeWidth={1.5} className=" text-amber-500" />
                                                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">Schedule Warning</span>
                                                    </div>
                                                )}
                                                <div className="text-[11px] text-muted-foreground font-medium">
                                                    {formatTime12(e.start_time)} — {formatTime12(e.end_time)}
                                                </div>
                                                <div className="text-[13px] font-medium mt-0.5 truncate">
                                                    {e.classes?.name || "—"} — {e.sections?.name || "—"}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground truncate">
                                                    {e.subjects?.name || "—"}
                                                    {e.rooms?.name && ` · ${e.rooms.name}`}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}

                {entries.length === 0 && (
                    <Card className="border-dashed border-2">
                        <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                            <CalendarCheck className="h-12 w-12 text-muted-foreground mb-4" />
                            <h3 className="font-semibold text-lg mb-1">No Schedule</h3>
                            <p className="text-sm text-muted-foreground max-w-sm">This teacher has no classes assigned yet.</p>
                        </CardContent>
                    </Card>
                )}
            </div>


        </div>
    );
}

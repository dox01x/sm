"use client";

import React from "react";
import type { Class, Section, Subject, Exam } from "@/lib/database.types";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";

interface MarksSelectorProps {
    classes: Class[];
    sections: Section[];
    subjects: Subject[];
    exams: Exam[];
    academicYearOptions: string[];
    classCounts?: Record<string, number>;
    sectionCounts?: Record<string, number>;
    subjectCompletionById?: Record<string, { entered: number; total: number }>;
    selectedClass: string;
    selectedSection: string;
    selectedSubject: string;
    selectedExam: string;
    academicYear: string;
    onClassChange: (value: string) => void;
    onSectionChange: (value: string) => void;
    onSubjectChange: (value: string) => void;
    onExamChange: (value: string) => void;
    onAcademicYearChange: (value: string) => void;
}

/**
 * Funnels selector row for the marks entry page.
 * Renders 5 dropdowns: Class, Section, Exam, Subject, Academic Year.
 */
const MarksSelectors = React.memo(function MarksSelectors({
    classes,
    sections,
    subjects,
    exams,
    academicYearOptions,
    subjectCompletionById,
    selectedClass,
    selectedSection,
    selectedSubject,
    selectedExam,
    academicYear,
    onClassChange,
    onSectionChange,
    onSubjectChange,
    onExamChange,
    onAcademicYearChange,
}: MarksSelectorProps) {
    return (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="space-y-1.5">
                <Label htmlFor="marks-filter-class" className="text-[13px] text-muted-foreground">Class</Label>
                <Select value={selectedClass} onValueChange={onClassChange}>
                    <SelectTrigger id="marks-filter-class" className="w-full sm:text-sm font-medium">
                        <SelectValue placeholder="Select class" />
                    </SelectTrigger>
                    <SelectContent>
                        {classes.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                                {c.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="marks-filter-section" className="text-[13px] text-muted-foreground">Section</Label>
                <Select value={selectedSection} onValueChange={onSectionChange}>
                    <SelectTrigger id="marks-filter-section" className="w-full sm:text-sm font-medium">
                        <SelectValue placeholder="Select section" />
                    </SelectTrigger>
                    <SelectContent>
                        {sections.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                                {s.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            <div className="space-y-1.5">
                <Label htmlFor="marks-filter-exam" className="text-[13px] text-muted-foreground">Exam</Label>
                <Select value={selectedExam} onValueChange={onExamChange}>
                    <SelectTrigger id="marks-filter-exam" className="w-full sm:text-sm font-medium">
                        <SelectValue placeholder="Select exam" />
                    </SelectTrigger>
                    <SelectContent>
                        {exams.map((e) => (
                            <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="marks-filter-subject" className="text-[13px] text-muted-foreground">Subject</Label>
                    {subjectCompletionById && subjects.length > 0 && (() => {
                        const tracked = subjects.filter((s) => (subjectCompletionById[s.id]?.total ?? 0) > 0);
                        if (tracked.length === 0) return null;
                        const doneCount = tracked.filter((s) => {
                            const c = subjectCompletionById[s.id];
                            return c && c.entered >= c.total;
                        }).length;
                        return (
                            <span className="text-xs font-medium tabular-nums text-muted-foreground">
                                {doneCount}/{tracked.length} done
                            </span>
                        );
                    })()}
                </div>
                <Select value={selectedSubject} onValueChange={onSubjectChange}>
                    <SelectTrigger id="marks-filter-subject" className="w-full sm:text-sm font-medium">
                        <SelectValue placeholder="Select subject" />
                    </SelectTrigger>
                    <SelectContent>
                        {subjects.map((s) => {
                            const comp = subjectCompletionById?.[s.id];
                            const hasComp = Boolean(comp && comp.total > 0);
                            const isComplete = Boolean(comp && comp.total > 0 && comp.entered >= comp.total);
                            const isPartial = Boolean(comp && comp.entered > 0 && comp.entered < comp.total);
                            return (
                                <SelectItem key={s.id} value={s.id}>
                                    <span>{s.name}</span>
                                    {hasComp && comp && (
                                        <span
                                            className={`ml-2 text-xs font-medium tabular-nums ${
                                                isComplete
                                                    ? "text-[var(--success-text)]"
                                                    : isPartial
                                                      ? "text-[var(--warning-text)]"
                                                      : "text-muted-foreground"
                                            }`}
                                        >
                                            {isComplete ? `${comp.entered}/${comp.total} · Done` : `${comp.entered}/${comp.total}`}
                                        </span>
                                    )}
                                </SelectItem>
                            );
                        })}
                    </SelectContent>
                </Select>
            </div>

            <div className="space-y-1.5 col-span-2 sm:col-span-1">
                <Label htmlFor="marks-filter-session" className="text-[13px] text-muted-foreground">Session</Label>
                <Select value={academicYear} onValueChange={onAcademicYearChange}>
                    <SelectTrigger id="marks-filter-session" className="w-full sm:text-sm font-medium">
                        <SelectValue placeholder="Session" />
                    </SelectTrigger>
                    <SelectContent>
                        {academicYearOptions.map((y) => (
                            <SelectItem key={y} value={y}>
                                {y === "all" ? "All sessions" : y}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>
        </div>
    );
});

MarksSelectors.displayName = "MarksSelectors";

export default MarksSelectors;

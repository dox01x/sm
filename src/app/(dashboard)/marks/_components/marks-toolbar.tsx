"use client";

import React from "react";
import Link from "next/link";
import { formatTwoDecimals } from "@/lib/academic-calculator";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Save, Loader2, CheckCircle2 } from "lucide-react";

interface MarksToolbarProps {
  subjectName?: string;
  examName?: string;
  fullMarks?: number;
  passMarks?: number;
  isMctUsingDefault?: boolean;
  studentCount?: number;
  enteredCount?: number;
  saving: boolean;
  autoSaving?: boolean;
  hasErrors?: boolean;
  hasUnsaved?: boolean;
  hasSaved?: boolean;
  hasNextSubject?: boolean;
  nextSubjectName?: string;
  onSave: () => void;
  onNextSubject?: () => void;
}

/**
 * Institutional toolbar above the marks table containing subject scope, completion progress, and authoritative save action.
 */
const MarksToolbar = React.memo(function MarksToolbar({
    subjectName,
    fullMarks,
    passMarks,
    isMctUsingDefault = false,
    studentCount,
    enteredCount,
    saving,
    autoSaving,
    hasErrors = false,
    hasUnsaved = false,
    hasSaved = false,
    hasNextSubject = false,
    nextSubjectName,
    onSave,
    onNextSubject,
}: MarksToolbarProps) {
    return (
        <div className="flex items-center justify-between flex-wrap gap-2.5 px-3.5 sm:px-5 py-2.5 border-b border-border bg-surface-sunken">
            <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                {subjectName && (
                    <span className="font-semibold text-foreground">{subjectName}</span>
                )}
                {studentCount !== undefined && enteredCount !== undefined ? (
                    <Badge
                        variant={enteredCount === studentCount && studentCount > 0 ? "success" : "secondary"}
                        className="text-[13px] font-semibold tabular-nums"
                    >
                        {enteredCount} / {studentCount} Entered
                    </Badge>
                ) : studentCount !== undefined ? (
                    <Badge variant="outline" className="bg-background text-[13px] font-semibold text-foreground tabular-nums">
                        {studentCount} {studentCount === 1 ? "Student" : "Students"}
                    </Badge>
                ) : null}
                {fullMarks !== undefined && (
                    <span className="text-[13px] font-medium tabular-nums">
                        Full Marks: <strong className="text-foreground">{formatTwoDecimals(fullMarks)}</strong>
                        {passMarks !== undefined && (
                            <>
                                {" · "}Pass: <strong className="text-foreground">{formatTwoDecimals(passMarks)}</strong>
                            </>
                        )}
                    </span>
                )}
                {isMctUsingDefault && (
                    <Link
                        href="/exams?tab=subjectConfig"
                        className="inline-flex items-center rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[13px] font-medium text-[var(--warning-text)] hover:bg-[var(--warning-bg)]"
                    >
                        Set MCT marks in Subjects &amp; marks
                    </Link>
                )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
                {autoSaving && (
                    <span className="text-xs text-primary flex items-center gap-1 font-medium">
                        <Loader2 size={12} className="animate-spin" /> Saving…
                    </span>
                )}
                {!saving && !autoSaving && !hasUnsaved && hasSaved && (
                    <span className="text-xs text-[var(--success-text)] flex items-center gap-1 font-medium">
                        <CheckCircle2 size={12} /> All changes saved
                    </span>
                )}
                {hasUnsaved && !saving && !autoSaving && (
                    <span className="text-xs text-[var(--warning-text)] font-medium">
                        Unsaved edits
                    </span>
                )}
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <Button type="button" onClick={onSave} disabled={saving || hasErrors} size="sm" className="flex-auto sm:flex-none min-w-fit min-h-0 h-10 sm:h-8.5 px-3.5">
                        {saving ? (
                            <Loader2 size={13} className="mr-1.5 animate-spin" />
                        ) : (
                            <Save size={13} className="mr-1.5" />
                        )}
                        {saving ? "Saving…" : "Save All"}
                    </Button>
                    {onNextSubject && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onNextSubject}
                            disabled={saving || !hasNextSubject}
                            title={hasNextSubject && nextSubjectName ? `Save & switch to ${nextSubjectName}` : "Last subject in list"}
                            className={`flex-auto sm:flex-none min-w-fit min-h-0 h-10 sm:h-8.5 px-3.5 ${ hasNextSubject ? "border-primary/40 text-primary hover:bg-primary/5 font-semibold" : "" }`}
                        >
                            {hasNextSubject ? "Save & Next Subject" : "Next Subject"}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
});

MarksToolbar.displayName = "MarksToolbar";

export default MarksToolbar;

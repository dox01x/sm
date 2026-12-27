"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Save, Loader2, CheckCircle2 } from "lucide-react";

interface MarksToolbarProps {
  subjectName?: string;
  examName?: string;
  /** When paired MCT + Semester exist for the term */
  hasPairedTerm?: boolean;
  sheetMode?: "combined" | "single";
  onSheetModeChange?: (mode: "combined" | "single") => void;
  mctExamName?: string;
  semesterExamName?: string;
  studentCount?: number;
  enteredCount?: number;
  saving: boolean;
  autoSaving?: boolean;
  hasErrors?: boolean;
  hasUnsaved?: boolean;
  hasSaved?: boolean;
  hasNextSubject?: boolean;
  nextSubjectName?: string;
  readOnly?: boolean;
  onSave: () => void;
  onNextSubject?: () => void;
}

/**
 * Institutional toolbar above the marks Excel sheet containing subject scope,
 * MCT + Semester sheet mode toggle, completion progress, and save actions.
 */
const MarksToolbar = React.memo(function MarksToolbar({
    subjectName,
    hasPairedTerm = false,
    sheetMode = "combined",
    onSheetModeChange,
    mctExamName,
    semesterExamName,
    studentCount,
    enteredCount,
    saving,
    autoSaving,
    hasErrors = false,
    hasUnsaved = false,
    hasSaved = false,
    hasNextSubject = false,
    nextSubjectName,
    readOnly = false,
    onSave,
    onNextSubject,
}: MarksToolbarProps) {
    const isCombined = hasPairedTerm && sheetMode === "combined";

    return (
        <div className="flex items-center justify-between flex-wrap gap-2.5 px-3.5 sm:px-5 py-3 border-b border-border bg-surface-sunken">
            <div className="flex items-center gap-2 flex-wrap text-xs text-text-secondary">
                {subjectName && (
                    <span className="text-sm font-semibold text-foreground">{subjectName}</span>
                )}

                {isCombined && mctExamName && semesterExamName && (
                    <Badge variant="info" className="text-xs font-semibold">
                        {mctExamName} + {semesterExamName}
                    </Badge>
                )}

                {studentCount !== undefined && enteredCount !== undefined ? (
                    <Badge
                        variant={enteredCount === studentCount && studentCount > 0 ? "success" : "secondary"}
                        className="text-xs font-semibold tabular-nums"
                    >
                        {enteredCount} / {studentCount} entered
                    </Badge>
                ) : studentCount !== undefined ? (
                    <Badge variant="outline" className="bg-background text-xs font-semibold text-foreground tabular-nums">
                        {studentCount} {studentCount === 1 ? "student" : "students"}
                    </Badge>
                ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto lg:justify-end">
                {hasPairedTerm && onSheetModeChange && (
                    <SegmentedControl
                        ariaLabel="Marks sheet view mode"
                        size="sm"
                        value={sheetMode}
                        onValueChange={(v) => onSheetModeChange(v as "combined" | "single")}
                        options={[
                            { value: "combined", label: "MCT + Sem" },
                            { value: "single", label: "Single exam" },
                        ]}
                    />
                )}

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
                    <Button
                        type="button"
                        onClick={onSave}
                        disabled={readOnly || saving || hasErrors}
                        size="sm"
                        className="flex-auto sm:flex-none min-w-fit min-h-0 h-10 sm:h-8.5 px-3.5"
                    >
                        {saving ? (
                            <Loader2 size={13} className="mr-1.5 animate-spin" />
                        ) : (
                            <Save size={13} className="mr-1.5" />
                        )}
                        {saving ? "Saving…" : "Save all"}
                    </Button>
                    {onNextSubject && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onNextSubject}
                            disabled={saving || !hasNextSubject}
                            title={
                                hasNextSubject && nextSubjectName
                                    ? `Save & switch to ${nextSubjectName}`
                                    : "Last subject in list"
                            }
                            className={`flex-auto sm:flex-none min-w-fit min-h-0 h-10 sm:h-8.5 px-3.5 ${
                                hasNextSubject
                                    ? "border-primary/40 text-primary hover:bg-primary/5 font-semibold"
                                    : ""
                            }`}
                        >
                            {hasNextSubject ? "Save & next subject" : "Next subject"}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
});

MarksToolbar.displayName = "MarksToolbar";

export default MarksToolbar;

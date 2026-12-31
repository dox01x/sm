"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Save, Loader2, CheckCircle2, AlertCircle, Info } from "lucide-react";

interface MarksToolbarProps {
  subjectName?: string;
  examName?: string;
  /** When paired MCT + Semester exist for the term */
  hasPairedTerm?: boolean;
  sheetMode?: "combined" | "single";
  onSheetModeChange?: (mode: "combined" | "single") => void;
  mctExamName?: string;
  semesterExamName?: string;
  mctWeightPercent?: number;
  primaryWeightPercent?: number;
  evaluatedFullMarks?: number;
  evaluatedPassMarks?: number;
  studentCount?: number;
  enteredCount?: number;
  saving: boolean;
  autoSaving?: boolean;
  hasErrors?: boolean;
  hasUnsaved?: boolean;
  hasSaved?: boolean;
  saveError?: boolean;
  hideSaveButton?: boolean;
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
    mctWeightPercent,
    primaryWeightPercent,
    evaluatedFullMarks,
    evaluatedPassMarks,
    studentCount,
    enteredCount,
    saving,
    autoSaving,
    hasErrors = false,
    hasUnsaved = false,
    hasSaved = false,
    saveError = false,
    hideSaveButton = false,
    hasNextSubject = false,
    nextSubjectName,
    readOnly = false,
    onSave,
    onNextSubject,
}: MarksToolbarProps) {
    const isCombined = hasPairedTerm && sheetMode === "combined";
    const isBusy = saving || Boolean(autoSaving);
    const needsManualSaveHighlight = (hasUnsaved || saveError) && !isBusy;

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

                <Popover>
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            aria-label="How marks and grades are calculated"
                            title="How marks and grades are calculated"
                            className="inline-flex items-center justify-center min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 rounded-md text-text-muted hover:text-foreground hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <Info className="size-4 sm:size-3.5" strokeWidth={1.75} />
                        </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-80 text-xs space-y-2.5">
                        <p className="text-[13px] font-semibold text-foreground">
                            Marks calculation &amp; shortcuts
                        </p>
                        <div className="space-y-1.5 text-text-secondary leading-relaxed">
                            <p className="tabular-nums">
                                <strong className="text-foreground">MCT &amp; Semester weighting:</strong>{" "}
                                {isCombined
                                    ? `Combined total sums ${mctWeightPercent ?? 100}% of ${mctExamName || "MCT"} and ${primaryWeightPercent ?? 100}% of ${semesterExamName || "Semester"}.`
                                    : "Scores follow this examination's configured subject weight and grading scale."}
                            </p>
                            <p className="tabular-nums">
                                <strong className="text-foreground">Pass marks:</strong>{" "}
                                {evaluatedFullMarks && evaluatedFullMarks > 0
                                    ? `${evaluatedPassMarks ?? 0} of ${evaluatedFullMarks} marks (set per exam and subject).`
                                    : "Resolved per exam term and subject configuration."}
                            </p>
                            <p>
                                <strong className="text-foreground">Sheet shortcuts:</strong>{" "}
                                Paste from Excel (<kbd className="font-mono font-semibold text-foreground">Ctrl+V</kbd>), fill down from row above (<kbd className="font-mono font-semibold text-foreground">Ctrl+D</kbd>), and undo (<kbd className="font-mono font-semibold text-foreground">Ctrl+Z</kbd>).
                            </p>
                        </div>
                    </PopoverContent>
                </Popover>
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

                <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs font-medium"
                >
                    {isBusy ? (
                        <span className="text-primary inline-flex items-center gap-1">
                            <Loader2 size={12} className="animate-spin" />
                            {autoSaving ? "Auto-saving..." : "Saving..."}
                        </span>
                    ) : saveError ? (
                        <span className="text-[var(--danger-text)] inline-flex items-center gap-1">
                            <AlertCircle size={12} /> Save failed
                        </span>
                    ) : hasUnsaved ? (
                        <span className="text-[var(--warning-text)]">
                            Unsaved edits
                        </span>
                    ) : hasSaved ? (
                        <span className="text-[var(--success-text)] inline-flex items-center gap-1">
                            <CheckCircle2 size={12} /> All changes saved
                        </span>
                    ) : null}
                </span>

                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    {!hideSaveButton && (
                        <Button
                            type="button"
                            variant={needsManualSaveHighlight ? "default" : "outline"}
                            onClick={onSave}
                            disabled={readOnly || isBusy || hasErrors || (!hasUnsaved && !saveError)}
                            size="sm"
                            className={`flex-auto sm:flex-none min-w-fit min-h-0 h-10 sm:h-8.5 px-3.5 ${
                                !needsManualSaveHighlight ? "border-border-strong bg-card" : ""
                            }`}
                        >
                            {isBusy ? (
                                <Loader2 size={13} className="mr-1.5 animate-spin" />
                            ) : (
                                <Save size={13} className="mr-1.5" />
                            )}
                            {isBusy ? "Saving..." : "Save now"}
                        </Button>
                    )}
                    {onNextSubject && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onNextSubject}
                            disabled={isBusy || !hasNextSubject}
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

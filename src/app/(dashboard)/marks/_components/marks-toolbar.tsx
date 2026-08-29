"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Save, Loader2, CheckCircle2 } from "lucide-react";

interface MarksToolbarProps {
    subjectName?: string;
    examName?: string;
    fullMarks?: number;
    studentCount?: number;
    saving: boolean;
    autoSaving?: boolean;
    hasErrors?: boolean;
    hasUnsaved?: boolean;
    onSave: () => void;
}

/**
 * Institutional toolbar above the marks table containing subject scope and authoritative save action.
 */
const MarksToolbar = React.memo(function MarksToolbar({
    fullMarks,
    studentCount,
    saving,
    autoSaving,
    hasErrors = false,
    hasUnsaved = false,
    onSave,
}: MarksToolbarProps) {
    return (
        <div className="flex items-center justify-between px-4 sm:px-5 py-2.5 border-b border-border bg-muted/30">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                {studentCount !== undefined && (
                    <Badge variant="outline" className="bg-background text-[11px] font-semibold text-foreground">
                        {studentCount} {studentCount === 1 ? "Student" : "Students"}
                    </Badge>
                )}
                {fullMarks !== undefined && (
                    <span className="text-[11px] font-medium">
                        Full Marks: <strong className="text-foreground">{fullMarks}</strong>
                    </span>
                )}
            </div>

            <div className="flex items-center gap-3">
                {autoSaving && (
                    <span className="text-xs text-primary flex items-center gap-1 font-medium">
                        <Loader2 size={12} className="animate-spin" /> Saving…
                    </span>
                )}
                {!autoSaving && !hasUnsaved && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium">
                        <CheckCircle2 size={12} /> All changes saved
                    </span>
                )}
                {hasUnsaved && !autoSaving && (
                    <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                        Unsaved edits
                    </span>
                )}
                <Button
                    type="button"
                    onClick={onSave}
                    disabled={saving || hasErrors}
                    size="sm"
                    className="h-8 px-3.5 text-xs font-semibold rounded-lg shadow-xs"
                >
                    {saving ? (
                        <Loader2 size={13} className="mr-1.5 animate-spin" />
                    ) : (
                        <Save size={13} className="mr-1.5" />
                    )}
                    {saving ? "Saving…" : "Save All"}
                </Button>
            </div>
        </div>
    );
});

MarksToolbar.displayName = "MarksToolbar";

export default MarksToolbar;

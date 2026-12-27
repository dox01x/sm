"use client";

import React, { useCallback } from "react";
import type { Student } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Upload, Download as DownloadSimple, RefreshCw as ArrowsClockwise } from "lucide-react";
import { csvEscape } from "@/lib/csv";
import { matchImportedMarkColumn } from "./marks-sheet-utils";
import { toast } from "sonner";
import {
    Credenza,
    CredenzaClose,
    CredenzaContent,
    CredenzaHeader,
    CredenzaTitle,
} from "@/components/ui/credenza";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Mark entry shape for import matching */
interface MarkImportEntry {
    mct: string;
    marks: string;
    theory: string;
    mcq: string;
    practical: string;
}

interface ImportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    students: Student[];
    isCombinedMode?: boolean;
    isSingleMct?: boolean;
    useDetailed: boolean;
    showTheory?: boolean;
    showMcq?: boolean;
    showPractical?: boolean;
    currentSubjectName: string;
    /** Called with a map of studentId → updated fields */
    onImport: (updates: Record<string, Partial<MarkImportEntry>>) => void;
    /** Sheets config persistence */
    sheetsForm: { sheetId: string; range: string };
    onSheetsFormChange: (form: { sheetId: string; range: string }) => void;
    /** Auto-sync controls */
    autoSyncEnabled: boolean;
    onToggleAutoSync: () => void;
    syncIntervalSec: number;
    onSyncIntervalChange: (sec: number) => void;
    /** Fetch from Google Sheets */
    onFetchSheets: () => Promise<void>;
    sheetsLoading: boolean;
}

/**
 * Import dialog supporting CSV file upload (including MCT + Semester columns) and Google Sheets integration.
 */
const ImportDialog = React.memo(function ImportDialog({
    open,
    onOpenChange,
    students,
    isCombinedMode = false,
    isSingleMct = false,
    useDetailed,
    showTheory = true,
    showMcq = true,
    showPractical = true,
    currentSubjectName,
    onImport,
    sheetsForm,
    onSheetsFormChange,
    autoSyncEnabled,
    onToggleAutoSync,
    syncIntervalSec,
    onSyncIntervalChange,
    onFetchSheets,
    sheetsLoading,
}: ImportDialogProps) {

    /** Parse and match CSV rows against student rolls */
    const handleCSVImport = useCallback(
        async (e: React.ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;

            try {
                const Papa = (await import("papaparse")).default;
                Papa.parse<Record<string, string>>(file, {
                    header: true,
                    skipEmptyLines: true,
                    complete: (results) => {
                        const rows = results.data;
                        const updates: Record<string, Partial<MarkImportEntry>> = {};
                        let matched = 0;

                        rows.forEach((row) => {
                            // Strip UTF-8 BOM and normalize header names case-insensitively
                            const normalizedRow: Record<string, string> = {};
                            for (const [key, val] of Object.entries(row)) {
                                const cleanKey = key.replace(/^\uFEFF/, "").toLowerCase().trim();
                                normalizedRow[cleanKey] = (val ?? "").toString().trim();
                            }

                            const roll = normalizedRow.roll || "";
                            const student = students.find((s) => s.roll === roll);
                            if (!student) return;

                            const entry: Partial<MarkImportEntry> = {};

                            for (const [headerKey, rawVal] of Object.entries(normalizedRow)) {
                                if (!rawVal) continue;
                                const field = matchImportedMarkColumn(headerKey);
                                if (!field) continue;

                                if (field === "mct") {
                                    if (isCombinedMode) entry.mct = rawVal;
                                    else if (isSingleMct && !useDetailed) entry.marks = rawVal;
                                } else if (field === "marks") {
                                    if (!useDetailed) entry.marks = rawVal;
                                } else if (useDetailed) {
                                    if (field === "theory" && showTheory) entry.theory = rawVal;
                                    else if (field === "mcq" && showMcq) entry.mcq = rawVal;
                                    else if (field === "practical" && showPractical) entry.practical = rawVal;
                                }
                            }

                            if (Object.keys(entry).length > 0) {
                                updates[student.id] = entry;
                                matched++;
                            }
                        });

                        onImport(updates);
                        toast.success(`${matched} students matched from CSV`);
                        onOpenChange(false);
                    },
                    error: () => {
                        toast.error("Failed to parse CSV file");
                    },
                });
            } catch {
                toast.error("Failed to load CSV parser");
            }
        },
        [students, isCombinedMode, isSingleMct, useDetailed, showTheory, showMcq, showPractical, onImport, onOpenChange]
    );

    /** Download full class roster CSV template */
    const downloadSampleCSV = useCallback(() => {
        const detailedCols: string[] = [];
        if (useDetailed) {
            if (showTheory) detailedCols.push("theory");
            if (showMcq) detailedCols.push("mcq");
            if (showPractical) detailedCols.push("practical");
        }
        const markCols = isCombinedMode
            ? useDetailed
                ? ["mct", ...detailedCols]
                : ["mct", "semester"]
            : useDetailed
                ? detailedCols
                : ["marks"];

        const header = ["roll", "student_id", "name", ...markCols].join(",");
        const trailingCommas = ",".repeat(markCols.length);

        const rows = students.map(
            (s) =>
                `${csvEscape(String(s.roll || ""))},${csvEscape(String(s.student_id || ""))},${csvEscape(s.name || "")}${trailingCommas}`
        );
        const csv = `\uFEFF${[header, ...rows].join("\r\n")}`;
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `marks_template_${currentSubjectName || "subject"}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Downloaded template with ${students.length} student row(s)`);
    }, [students, isCombinedMode, useDetailed, showTheory, showMcq, showPractical, currentSubjectName]);

    const expectedDetailedCols: string[] = [];
    if (useDetailed) {
        if (showTheory) expectedDetailedCols.push("theory");
        if (showMcq) expectedDetailedCols.push("mcq");
        if (showPractical) expectedDetailedCols.push("practical");
    }
    const expectedColumnsLabel = (
        isCombinedMode
            ? useDetailed
                ? ["mct", ...expectedDetailedCols]
                : ["mct", "semester"]
            : useDetailed
                ? expectedDetailedCols
                : ["marks"]
    ).join(", ");

    return (
        <Credenza open={open} onOpenChange={onOpenChange}>
            <CredenzaContent className="bg-card border-border sm:max-w-[500px]">
                <CredenzaHeader>
                    <CredenzaTitle>Import marks</CredenzaTitle>
                </CredenzaHeader>
                <Tabs defaultValue="csv" className="w-full space-y-4">
                    <TabsList className="w-full justify-start border-b border-border">
                        <TabsTrigger value="csv" className="gap-2">
                            <Upload className="h-4 w-4" strokeWidth={1.5} />
                            CSV file
                        </TabsTrigger>
                        <TabsTrigger value="sheets" className="gap-2">
                            <DownloadSimple className="h-4 w-4" strokeWidth={1.5} />
                            Google Sheets
                        </TabsTrigger>
                    </TabsList>

                    {/* ── CSV Tab ── */}
                    <TabsContent value="csv" className="space-y-6 pt-4 pb-2 min-h-[280px] flex flex-col">
                        <p className="text-sm text-muted-foreground">
                            Upload a CSV file with marks data. Required headers:{" "}
                            <strong className="font-mono bg-surface-sunken px-1 py-0.5 rounded">roll</strong>,{" "}
                            <strong className="font-mono bg-surface-sunken px-1 py-0.5 rounded">name</strong>, and{" "}
                            <strong className="font-mono bg-surface-sunken px-1 py-0.5 rounded">
                                {expectedColumnsLabel}
                            </strong>.
                        </p>
                        <div className="flex-1 flex justify-center items-center border-2 border-dashed rounded-xl p-8 hover:bg-surface-hover transition-colors relative">
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={downloadSampleCSV}
                                className="absolute top-4 right-4 bg-surface-sunken border-0 hover:bg-surface-hover"
                                title="Download a sample CSV with student rolls"
                            >
                                <DownloadSimple size={14} strokeWidth={1.5} className="mr-1" />
                                Sample CSV
                            </Button>
                            <label className="flex flex-col items-center cursor-pointer w-full text-center mt-6">
                                <Upload size={40} strokeWidth={1.2} className="text-muted-foreground/40 mb-4 mx-auto" />
                                <span className="font-medium text-sm text-foreground">Click to select CSV file</span>
                                <input
                                    type="file"
                                    accept=".csv"
                                    className="hidden"
                                    onChange={handleCSVImport}
                                />
                            </label>
                        </div>
                    </TabsContent>

                    {/* ── Google Sheets Tab ── */}
                    <TabsContent value="sheets" className="space-y-4 pt-4 min-h-[280px] flex flex-col">
                        <div className="space-y-3 flex-1">
                            <Input
                                placeholder="Sheet ID or Link (e.g. docs.google.com/...)"
                                value={sheetsForm.sheetId}
                                onChange={(e) => {
                                    let val = e.target.value;
                                    const match = val.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
                                    if (match) val = match[1];
                                    onSheetsFormChange({ ...sheetsForm, sheetId: val });
                                }}
                                className="border border-border-strong px-3 text-sm"
                            />
                            <Input
                                placeholder="Range (e.g. A1:E50)"
                                value={sheetsForm.range}
                                onChange={(e) =>
                                    onSheetsFormChange({ ...sheetsForm, range: e.target.value })
                                }
                                className="border border-border-strong px-3 text-sm"
                            />

                            {/* Auto-sync toggle */}
                            <div className="flex items-center justify-between bg-surface-sunken border border-border rounded-lg p-2.5 mt-4">
                                <div className="flex flex-col">
                                    <span className="text-xs font-medium">Auto-sync</span>
                                    {autoSyncEnabled && (
                                        <div className="flex items-center gap-2 mt-1">
                                            <input
                                                id="marks-autosync-interval"
                                                aria-label="Auto-sync interval in seconds"
                                                type="range"
                                                min={5}
                                                max={10}
                                                value={syncIntervalSec}
                                                onChange={(e) => onSyncIntervalChange(parseInt(e.target.value))}
                                                className="w-20 h-1 bg-surface-sunken rounded-full appearance-none cursor-pointer accent-[var(--success)]"
                                            />
                                            <span className="text-[13px] text-muted-foreground tabular-nums">
                                                {syncIntervalSec}s
                                            </span>
                                        </div>
                                    )}
                                </div>
                                <Button
                                    type="button"
                                    variant={autoSyncEnabled ? "secondary" : "outline"}
                                    size="sm"
                                    className={`h-7 px-2 ${autoSyncEnabled
                                        ? "bg-[var(--success-bg)] text-[var(--success-text)] hover:opacity-90 border-[var(--success-border)]"
                                        : ""
                                        }`}
                                    onClick={onToggleAutoSync}
                                >
                                    <ArrowsClockwise
                                        className={`h-3 w-3 mr-1 ${autoSyncEnabled
                                            ? "animate-spin text-[var(--success-text)]"
                                            : "text-muted-foreground"
                                            }`}
                                    />
                                    {autoSyncEnabled ? "ON" : "OFF"}
                                </Button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-dashed border-border mt-auto">
                            <div className="text-xs text-muted-foreground flex gap-1.5 items-center">
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                                Columns: roll, {expectedColumnsLabel}
                            </div>
                            <div className="flex gap-2">
                                <CredenzaClose asChild>
                                    <Button type="button" variant="ghost" size="sm">Cancel</Button>
                                </CredenzaClose>
                                <Button type="button" size="sm" onClick={onFetchSheets} disabled={sheetsLoading}>
                                    {sheetsLoading ? "Importing…" : "Import now"}
                                </Button>
                            </div>
                        </div>
                    </TabsContent>
                </Tabs>
            </CredenzaContent>
        </Credenza>
    );
});

ImportDialog.displayName = "ImportDialog";

export default ImportDialog;

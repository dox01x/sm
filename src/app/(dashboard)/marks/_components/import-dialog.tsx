"use client";

import React, { useCallback } from "react";
import type { Student } from "@/lib/database.types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Upload, Download as DownloadSimple, RefreshCw as ArrowsClockwise } from "lucide-react";
import { csvEscape } from "@/lib/csv";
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
    marks: string;
    theory: string;
    mcq: string;
    practical: string;
}

interface ImportDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    students: Student[];
    useDetailed: boolean;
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
 * Import dialog supporting CSV file upload and Google Sheets integration.
 * Extracted from the monolithic marks page for modularity.
 */
const ImportDialog = React.memo(function ImportDialog({
    open,
    onOpenChange,
    students,
    useDetailed,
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
                            const roll = (row.roll || row.Roll || "").toString().trim();
                            const student = students.find((s) => s.roll === roll);
                            if (!student) return;

                            const entry: Partial<MarkImportEntry> = {};
                            const marksVal = (row.marks || row.Marks || row.number || row.Number || "").trim();
                            if (marksVal) entry.marks = marksVal;

                            if (useDetailed) {
                                if (row.theory || row.Theory) entry.theory = (row.theory || row.Theory || "").trim();
                                if (row.mcq || row.MCQ) entry.mcq = (row.mcq || row.MCQ || "").trim();
                                if (row.practical || row.Practical) entry.practical = (row.practical || row.Practical || "").trim();
                            }

                            updates[student.id] = entry;
                            matched++;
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
        [students, useDetailed, onImport, onOpenChange]
    );

    /** Download full class roster CSV template */
    const downloadSampleCSV = useCallback(() => {
        const header = useDetailed ? "roll,student_id,name,theory,mcq,practical" : "roll,student_id,name,marks";
        const rows = students.map((s) =>
            useDetailed
                ? `${csvEscape(String(s.roll || ""))},${csvEscape(String(s.student_id || ""))},${csvEscape(s.name || "")},,,`
                : `${csvEscape(String(s.roll || ""))},${csvEscape(String(s.student_id || ""))},${csvEscape(s.name || "")},`
        );
        const csv = [header, ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `marks_template_${currentSubjectName || "subject"}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success(`Downloaded template with ${students.length} student row(s)`);
    }, [students, useDetailed, currentSubjectName]);

    return (
        <Credenza open={open} onOpenChange={onOpenChange}>
            <CredenzaContent className="bg-card border-border sm:max-w-[500px]">
                <CredenzaHeader>
                    <CredenzaTitle>Import Marks</CredenzaTitle>
                </CredenzaHeader>
                <Tabs defaultValue="csv" className="w-full space-y-4">
                    <TabsList className="w-full justify-start border-b border-border">
                        <TabsTrigger value="csv" className="gap-2">
                            <Upload className="h-4 w-4" strokeWidth={1.5} />
                            CSV File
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
                            <strong className="font-mono bg-muted px-1 py-0.5 rounded">roll</strong>,{" "}
                            <strong className="font-mono bg-muted px-1 py-0.5 rounded">name</strong>, and{" "}
                            <strong className="font-mono bg-muted px-1 py-0.5 rounded">
                                {useDetailed ? "theory, mcq, practical" : "marks"}
                            </strong>.
                        </p>
                        <div className="flex-1 flex justify-center items-center border-2 border-dashed rounded-lg p-8 hover:bg-muted/50 transition-colors relative">
                            <Button variant="outline" size="sm" onClick={downloadSampleCSV} className="absolute top-4 right-4 rounded-md bg-muted border-0 hover:bg-muted/80" title="Download a sample CSV with student rolls" >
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
                            <Input placeholder="Sheet ID or Link (e.g. docs.google.com/...)" value={sheetsForm.sheetId} onChange={(e) => {
 let val = e.target.value;
 const match = val.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
 if (match) val = match[1];
 onSheetsFormChange({ ...sheetsForm, sheetId: val });
 }}
 className="h-9 bg-background border border-input px-3 text-sm"
 />
                            <Input placeholder="Range (e.g. A1:C50)" value={sheetsForm.range} onChange={(e) =>
 onSheetsFormChange({ ...sheetsForm, range: e.target.value })
 }
 className="h-9 bg-background border border-input px-3 text-sm"
 />

                            {/* Auto-sync toggle */}
                            <div className="flex items-center justify-between bg-muted/30 border rounded-md p-2 mt-4">
                                <div className="flex flex-col">
                                    <span className="text-xs font-medium">Auto-Sync</span>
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
                                                className="w-20 h-1 bg-muted rounded-full appearance-none cursor-pointer accent-[var(--success)]"
                                            />
                                            <span className="text-[10px] text-muted-foreground">
                                                {syncIntervalSec}s
                                            </span>
                                        </div>
                                    )}
                                </div>
                                <Button variant={autoSyncEnabled ? "secondary" : "outline"} size="sm" className={`h-7 px-2 text-xs rounded-md ${ autoSyncEnabled ? "bg-[var(--success-bg)] text-[var(--success-text)] hover:opacity-90 border-[var(--success-border)]" : "" }`} onClick={onToggleAutoSync} >
                                    <ArrowsClockwise
                                        className={`h-3 w-3 mr-1 ${
                                            autoSyncEnabled
                                                ? "animate-spin text-[var(--success-text)]"
                                                : "text-muted-foreground"
                                        }`}
                                    />
                                    {autoSyncEnabled ? "ON" : "OFF"}
                                </Button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-dashed border-border mt-auto">
                            <div className="text-xs text-muted-foreground flex gap-1 items-center">
                                <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                                need: roll, name, {useDetailed ? "theory, mcq…" : "marks"}
                            </div>
                            <div className="flex gap-2">
                                <CredenzaClose asChild>
                                    <Button variant="ghost" size="sm" className="rounded-md">Cancel</Button>
                                </CredenzaClose>
                                <Button size="sm" onClick={onFetchSheets} disabled={sheetsLoading} className="rounded-md ">
                                    {sheetsLoading ? "…" : "Import Now"}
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

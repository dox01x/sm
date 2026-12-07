"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SheetConfig } from "@/lib/database.types";
import { SHEET_CONFIG_COLUMNS } from "@/lib/supabase/select-columns";
import type { AttendanceFilterState } from "./attendance-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Download, Loader2, RefreshCw, Check, AlertCircle, FileSpreadsheet } from "lucide-react";

type PreviewInfo = {
    detected_dates: string[];
    matched_students_rows: number;
    imported_records: number;
    skipped_rows: number;
    warnings: { row?: number; message: string }[];
    message?: string;
};

type Props = {
    filters: AttendanceFilterState;
    onImportComplete?: () => void;
};

function extractGoogleSheetId(input: string): string {
    const v = (input || "").trim();
    if (!v) return "";
    if (!v.includes("http")) return v;
    try {
        const url = new URL(v);
        const m = url.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
        if (m?.[1]) return m[1];
        const key = url.searchParams.get("key");
        if (key) return key;
    } catch {
        return v;
    }
    return v;
}

export function AttendanceImportTab({ filters, onImportComplete }: Props) {
    const supabase = useMemo(() => createClient(), []);
    const { selectedClass, selectedSection, year, month } = filters;

    const [sheetId, setSheetId] = useState("");
    const [range, setRange] = useState("");
    const [importing, setImporting] = useState(false);
    const [lastImport, setLastImport] = useState<PreviewInfo | null>(null);
    const [configLoaded, setConfigLoaded] = useState(false);
    const [configError, setConfigError] = useState<string | null>(null);

    // Auto-sync
    const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
    const [syncIntervalSec, setSyncIntervalSec] = useState(30);
    const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
    const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
    const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const loadSheetConfig = useCallback(async () => {
        if (!selectedClass || !selectedSection) {
            setSheetId("");
            setRange("");
            setConfigLoaded(false);
            setConfigError(null);
            return;
        }
        setConfigLoaded(false);
        setConfigError(null);
        const { data, error } = await supabase
            .from("sheet_configs")
            .select(SHEET_CONFIG_COLUMNS)
            .eq("type", "attendance")
            .eq("class_id", selectedClass)
            .eq("section_id", selectedSection)
            .maybeSingle();
        if (error) {
            const msg = `Failed to load saved sheet configuration: ${error.message}`;
            setConfigError(msg);
            toast.error(msg);
            return;
        }
        if (data) {
            const cfg = data as unknown as SheetConfig;
            setSheetId(cfg.sheet_id);
            setRange(cfg.sheet_range);
        } else {
            setSheetId("");
            setRange("");
        }
        setConfigLoaded(true);
    }, [supabase, selectedClass, selectedSection]);

    // Load saved config from DB
    useEffect(() => {
        void loadSheetConfig();
    }, [loadSheetConfig]);

    // Stop auto-sync when filters change
    useEffect(() => {
        setAutoSyncEnabled(false);
        setLastImport(null);
    }, [selectedClass, selectedSection]);

    // Core import function — wrapped in useCallback with all deps
    const handleImport = useCallback(async (silent = false) => {
        if (!selectedClass || !selectedSection) {
            if (!silent) toast.error("Please select class and section");
            return;
        }
        if (!sheetId.trim() || !range.trim()) {
            if (!silent) toast.error("Sheet ID and Range are required");
            return;
        }
        if (!silent) {
            setImporting(true);
            setLastImport(null);
        } else {
            setSyncStatus("syncing");
        }
        try {
            const res = await fetch("/api/attendance/import", {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    class_id: selectedClass,
                    section_id: selectedSection,
                    sheet_id: sheetId.trim(),
                    range: range.trim(),
                    year,
                    month,
                }),
            });
            if (!res.ok) {
                let errMsg = `Import failed (${res.status})`;
                let errPreview: PreviewInfo | null = null;
                try {
                    const errJson = (await res.json()) as { error?: string; data?: PreviewInfo };
                    if (errJson?.error) errMsg = errJson.error;
                    if (errJson?.data && Array.isArray(errJson.data.detected_dates)) {
                        errPreview = errJson.data;
                    }
                } catch {
                    // Non-JSON error body
                }
                if (!silent) {
                    toast.error(errMsg);
                    if (errPreview) setLastImport(errPreview);
                } else {
                    setSyncStatus("error");
                }
                return;
            }
            const json = await res.json();
            if (!json.success) {
                if (!silent) {
                    toast.error(json.error || `Import failed (${res.status})`);
                    if (json?.data && Array.isArray(json.data.detected_dates)) {
                        setLastImport(json.data as PreviewInfo);
                    }
                } else {
                    setSyncStatus("error");
                }
                return;
            }
            const info = json.data as PreviewInfo;
            if (!silent) {
                setLastImport(info);
                toast.success(`Imported ${info.imported_records} attendance records`);
                onImportComplete?.();
            } else {
                setLastSyncTime(new Date());
                setSyncStatus("idle");
            }

            // Save config — UPSERT pattern (fix race condition)
            const { error: upsertErr } = await supabase
                .from("sheet_configs")
                .upsert(
                    {
                        type: "attendance",
                        class_id: selectedClass,
                        section_id: selectedSection,
                        subject_id: null,
                        exam_id: null,
                        sheet_id: sheetId.trim(),
                        sheet_range: range.trim(),
                    },
                    { onConflict: "type,class_id,section_id,subject_id,exam_id" }
                );
            if (upsertErr && !silent) {
                toast.warning(`Attendance imported, but saving sheet configuration failed: ${upsertErr.message}`);
            }
        } catch (err: unknown) {
            if (!silent) toast.error(err instanceof Error ? err.message : "Import failed");
            else setSyncStatus("error");
        } finally {
            if (!silent) setImporting(false);
        }
    }, [supabase, selectedClass, selectedSection, sheetId, range, year, month, onImportComplete]);

    // Auto-sync interval — handleImport is now in deps (Bug #3 fix)
    useEffect(() => {
        if (!autoSyncEnabled) {
            if (autoSyncRef.current) clearInterval(autoSyncRef.current);
            autoSyncRef.current = null;
            setSyncStatus("idle");
            return;
        }
        if (autoSyncRef.current) clearInterval(autoSyncRef.current);
        autoSyncRef.current = setInterval(() => {
            void handleImport(true);
        }, Math.max(10, syncIntervalSec) * 1000);
        return () => {
            if (autoSyncRef.current) clearInterval(autoSyncRef.current);
            autoSyncRef.current = null;
        };
    }, [autoSyncEnabled, syncIntervalSec, handleImport]);

    if (!selectedClass || !selectedSection) {
        return (
            <div className="rounded-lg border-2 border-dashed border-border p-12 text-center">
                <FileSpreadsheet className="h-10 w-10 text-text-muted mx-auto mb-3" />
                <p className="text-sm text-muted-foreground font-medium">Select a class and section to import attendance</p>
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {configError && (
                <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start sm:items-center gap-2 text-sm text-destructive">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
                        <span>{configError}</span>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => void loadSheetConfig()} className="shrink-0">
                        <RefreshCw size={14} className="mr-1.5" />
                        Retry
                    </Button>
                </div>
            )}
            {/* Sheet Format Guide */}
            <div className="rounded-lg border border-border bg-card p-4 shadow-xs">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                            <FileSpreadsheet size={16} strokeWidth={1.75} className="text-muted-foreground" />
                            Sheet Format Guide
                        </p>
                    </div>
                    <a
                        href="/templates/attendance-sheet-sample.csv"
                        download
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted/80 transition-colors shadow-xs"
                    >
                        <Download size={14} strokeWidth={1.75} />
                        Sample CSV
                    </a>
                </div>
            </div>

            {/* Sheet Config */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                    <Label htmlFor="attendance-sheet-id" className="text-xs uppercase font-bold text-text-muted tracking-wider px-1">Google Sheet ID or URL</Label>
                    <Input
                        id="attendance-sheet-id"
                        name="sheet_id"
                        value={sheetId}
                        onChange={(e) => setSheetId(extractGoogleSheetId(e.target.value))}
                        placeholder="Paste Sheet URL or ID..."
                        className="h-9 bg-background border border-input text-sm text-foreground shadow-xs"
                    />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="attendance-sheet-range" className="text-xs uppercase font-bold text-text-muted tracking-wider px-1">Range</Label>
                    <Input
                        id="attendance-sheet-range"
                        name="sheet_range"
                        value={range}
                        onChange={(e) => setRange(e.target.value)}
                        placeholder="e.g. Sheet1!A1:AG60"
                        className="h-9 bg-background border border-input text-sm text-foreground shadow-xs"
                    />
                </div>
            </div>

            {/* Import Button */}
            <div className="flex items-center gap-3">
                <Button
                    type="button"
                    onClick={() => void handleImport(false)}
                    disabled={importing || !sheetId.trim() || !range.trim()}
                    className="h-9 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs px-5"
                >
                    {importing ? (
                        <>
                            <Loader2 size={15} strokeWidth={2} className="mr-1.5 animate-spin" />
                            Importing…
                        </>
                    ) : (
                        <>
                            <Download size={15} strokeWidth={1.75} className="mr-1.5" />
                            Import Attendance
                        </>
                    )}
                </Button>
                {configLoaded && sheetId && (
                    <span className="text-xs text-text-muted font-bold uppercase tracking-wider flex items-center gap-1 bg-muted px-3 py-1.5 rounded-md">
                        <Check size={14} strokeWidth={2} className="text-text-muted" />
                        Config loaded
                    </span>
                )}
            </div>

            {/* Auto Sync */}
            <div className="rounded-lg border border-border bg-card p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-3">
                    <div>
                        <p className="text-sm font-semibold text-foreground">Auto Sync</p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setAutoSyncEnabled((v) => !v)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${autoSyncEnabled ? "bg-primary" : "bg-muted"
                            }`}
                        role="switch"
                        aria-checked={autoSyncEnabled}
                        aria-label="Toggle auto sync"
                    >
                        <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-200 shadow-xs ${autoSyncEnabled ? "translate-x-6" : "translate-x-1"
                                }`}
                        />
                    </button>
                </div>

                {autoSyncEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                        <div className="space-y-1.5">
                            <Label htmlFor="attendance-sync-interval" className="text-xs uppercase font-bold text-text-muted tracking-wider px-1">Interval (sec)</Label>
                            <Input
                                id="attendance-sync-interval"
                                name="sync_interval_sec"
                                type="number"
                                value={syncIntervalSec}
                                onChange={(e) => setSyncIntervalSec(Math.max(10, Number(e.target.value)))}
                                min={10}
                                className="h-9 bg-background border border-input text-sm text-foreground shadow-xs"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <p className="text-xs uppercase font-bold text-text-muted tracking-wider px-1">Status</p>
                            <div className="h-9 rounded-md border-0 bg-muted px-3 flex items-center gap-2 text-xs font-semibold">
                                {syncStatus === "syncing" ? (
                                    <>
                                        <RefreshCw size={14} strokeWidth={2} className="animate-spin text-muted-foreground" />
                                        <span className="text-foreground">Syncing…</span>
                                    </>
                                ) : syncStatus === "error" ? (
                                    <>
                                        <AlertCircle size={14} strokeWidth={2} className="text-destructive" />
                                        <span className="text-destructive">Error</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="relative flex h-2 w-2">
                                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                                        </span>
                                        <span className="text-emerald-700 dark:text-emerald-400">Active</span>
                                    </>
                                )}
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <p className="text-xs uppercase font-bold text-text-muted tracking-wider px-1">Last Sync</p>
                            <div className="h-9 rounded-md border-0 bg-muted px-3 flex items-center text-xs font-medium text-text-muted">
                                {lastSyncTime ? lastSyncTime.toLocaleTimeString() : "—"}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Import Results */}
            {lastImport && (
                <div className="rounded-lg border border-border bg-card p-4 space-y-3 shadow-none">
                    <p className="text-sm font-semibold text-foreground tracking-tight">Import Results</p>
                    <div className="grid grid-cols-3 gap-3">
                        <div className="rounded-md border border-border bg-muted/40 p-3 text-center">
                            <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{lastImport.imported_records}</p>
                            <p className="text-xs text-text-muted font-semibold uppercase tracking-wider mt-0.5">Imported</p>
                        </div>
                        <div className="rounded-md border border-border bg-muted/40 p-3 text-center">
                            <p className="kpi-value text-xl font-sans font-semibold text-foreground tabular-nums">{lastImport.matched_students_rows}</p>
                            <p className="text-xs text-text-muted font-semibold uppercase tracking-wider mt-0.5">Matched</p>
                        </div>
                        <div className="rounded-md border border-border bg-muted/40 p-3 text-center">
                            <p className="kpi-value text-xl font-sans font-semibold text-text-muted tabular-nums">{lastImport.skipped_rows}</p>
                            <p className="text-xs text-text-muted font-semibold uppercase tracking-wider mt-0.5">Skipped</p>
                        </div>
                    </div>
                    <div className="text-xs font-bold text-muted-foreground px-1">
                        Detected dates: {(lastImport.detected_dates || []).slice(0, 10).join(", ")}
                        {(lastImport.detected_dates || []).length > 10 ? "…" : ""}
                    </div>
                    {lastImport.warnings?.length > 0 && (
                        <div className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50/50 dark:bg-red-950/20 p-4 space-y-2 shadow-none">
                            <p className="text-xs font-bold text-red-800 dark:text-red-300 flex items-center gap-2">
                                <AlertCircle size={16} strokeWidth={2} className="text-red-600 dark:text-red-400" />
                                Warnings ({lastImport.warnings.length})
                            </p>
                            <ul className="space-y-1 text-xs font-bold text-red-700 dark:text-red-300 max-h-32 overflow-y-auto pl-1">
                                {lastImport.warnings.slice(0, 10).map((w, i) => (
                                    <li key={i}>
                                        {w.row ? `Row ${w.row}: ` : ""}
                                        {w.message}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                    {lastImport.message && (
                        <p className="text-xs font-bold text-muted-foreground px-1">{lastImport.message}</p>
                    )}
                </div>
            )}
        </div>
    );
}

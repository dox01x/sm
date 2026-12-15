"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { getDhakaYearMonth } from "@/lib/date-utils";
import {
    CLASS_COLUMNS,
    SECTION_COLUMNS,
    SHEET_CONFIG_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, SheetConfig } from "@/lib/database.types";
import {
    AttendanceFilters,
    type AttendanceFilterState,
} from "@/app/(dashboard)/attendance/_components/attendance-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KpiStrip } from "@/components/ui/kpi-strip";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/empty-state";
import {
    SURFACE_ALERT_DANGER,
    SURFACE_ALERT_WARNING,
    SURFACE_CARD,
    SURFACE_CARD_HEADER,
    SURFACE_MASTHEAD_OUTLINE,
    SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { toast } from "sonner";
import {
    AlertCircle,
    ArrowUpRight,
    CheckCircle2,
    Download,
    FileSpreadsheet,
    Loader2,
    Plus,
    RefreshCw,
} from "lucide-react";

type PreviewInfo = {
    detected_dates: string[];
    matched_students_rows: number;
    imported_records: number;
    skipped_rows: number;
    warnings: { row?: number; message: string }[];
    message?: string;
};

interface StudentCountRow {
    class_id: string;
    section_id: string | null;
}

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

export function AttendanceImportSettingsTab() {
    const supabase = useMemo(() => createClient(), []);
    const initialDate = useMemo(() => getDhakaYearMonth(), []);

    const [classes, setClasses] = useState<Class[]>([]);
    const [allSections, setAllSections] = useState<Section[]>([]);
    const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({});
    const [loadingMeta, setLoadingMeta] = useState(true);
    const [metaError, setMetaError] = useState<string | null>(null);

    const [selectedClass, setSelectedClass] = useState("");
    const [selectedSection, setSelectedSection] = useState("");
    const [year, setYear] = useState(initialDate.year);
    const [month, setMonth] = useState(initialDate.month);

    const [sheetId, setSheetId] = useState("");
    const [range, setRange] = useState("");
    const [importing, setImporting] = useState(false);
    const [lastImport, setLastImport] = useState<PreviewInfo | null>(null);
    const [configLoaded, setConfigLoaded] = useState(false);
    const [hasSavedConfig, setHasSavedConfig] = useState(false);
    const [configError, setConfigError] = useState<string | null>(null);

    const [autoSyncEnabled, setAutoSyncEnabled] = useState(false);
    const [syncIntervalSec, setSyncIntervalSec] = useState(30);
    const [syncIntervalDraft, setSyncIntervalDraft] = useState("30");
    const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);
    const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "error">("idle");
    const autoSyncRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const configReqIdRef = useRef(0);

    const loadClassesAndSections = useCallback(async () => {
        setLoadingMeta(true);
        setMetaError(null);
        try {
            const [classesRes, sectionsRes, countsRes] = await Promise.all([
                supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value"),
                supabase.from("sections").select(SECTION_COLUMNS).order("name"),
                fetchAllPages<StudentCountRow>((from, to) =>
                    supabase
                        .from("students")
                        .select("class_id, section_id")
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: StudentCountRow[] | null;
                        error: PostgrestError | null;
                    }>
                ),
            ]);

            if (classesRes.error) throw new Error(classesRes.error.message);
            if (sectionsRes.error) throw new Error(sectionsRes.error.message);
            if (countsRes.error) throw new Error(countsRes.error.message);

            const cMap = new Map<string, number>();
            const sMap = new Map<string, number>();
            for (const row of countsRes.data ?? []) {
                if (row.class_id) cMap.set(row.class_id, (cMap.get(row.class_id) ?? 0) + 1);
                if (row.section_id) sMap.set(row.section_id, (sMap.get(row.section_id) ?? 0) + 1);
            }

            const rawClasses = (classesRes.data ?? []) as Class[];
            const displayClasses = filterDisplayClasses(rawClasses, cMap);
            const loadedSections = (sectionsRes.data ?? []) as Section[];

            const sObj: Record<string, number> = {};
            sMap.forEach((v, k) => {
                sObj[k] = v;
            });

            setClasses(displayClasses);
            setAllSections(loadedSections);
            setSectionCounts(sObj);

            const defaultClass =
                displayClasses.find((c) => (cMap.get(c.id) ?? 0) > 0) ??
                displayClasses[0] ??
                null;
            const defaultClassId = defaultClass?.id ?? "";
            const classSections = defaultClassId
                ? loadedSections.filter((s) => s.class_id === defaultClassId)
                : [];
            const defaultSection =
                classSections.find((s) => (sMap.get(s.id) ?? 0) > 0) ??
                classSections[0] ??
                null;

            setSelectedClass((prev) =>
                prev && displayClasses.some((c) => c.id === prev) ? prev : defaultClassId
            );
            setSelectedSection((prev) =>
                prev && classSections.some((s) => s.id === prev)
                    ? prev
                    : defaultSection?.id ?? ""
            );
        } catch (err: unknown) {
            setMetaError(
                err instanceof Error ? err.message : "Failed to load classes and sections"
            );
        } finally {
            setLoadingMeta(false);
        }
    }, [supabase]);

    useEffect(() => {
        void loadClassesAndSections();
    }, [loadClassesAndSections]);

    const sections = useMemo(
        () => (selectedClass ? allSections.filter((s) => s.class_id === selectedClass) : []),
        [allSections, selectedClass]
    );

    const loadSheetConfig = useCallback(async () => {
        const reqId = ++configReqIdRef.current;
        if (!selectedClass || !selectedSection) {
            setSheetId("");
            setRange("");
            setConfigLoaded(false);
            setHasSavedConfig(false);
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

        if (reqId !== configReqIdRef.current) return;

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
            setHasSavedConfig(Boolean(cfg.sheet_id && cfg.sheet_range));
        } else {
            setSheetId("");
            setRange("");
            setHasSavedConfig(false);
        }
        setConfigLoaded(true);
    }, [supabase, selectedClass, selectedSection]);

    useEffect(() => {
        void loadSheetConfig();
    }, [loadSheetConfig]);

    useEffect(() => {
        setAutoSyncEnabled(false);
        setLastImport(null);
    }, [selectedClass, selectedSection]);

    useEffect(() => {
        if (autoSyncEnabled && (!sheetId.trim() || !range.trim())) {
            setAutoSyncEnabled(false);
        }
    }, [autoSyncEnabled, sheetId, range]);

    const handleClassChange = (classId: string) => {
        setSelectedClass(classId);
        const classSections = allSections.filter((s) => s.class_id === classId);
        const preferred =
            classSections.find((s) => (sectionCounts[s.id] ?? 0) > 0) ??
            classSections[0] ??
            null;
        setSelectedSection(preferred?.id ?? "");
    };

    const handleYearChange = (nextYear: number) => {
        const now = getDhakaYearMonth();
        const safeYear = nextYear > now.year ? now.year : nextYear;
        setYear(safeYear);
        if (safeYear === now.year && month > now.month) {
            setMonth(now.month);
        }
    };

    const handleImport = useCallback(
        async (silent = false) => {
            if (!selectedClass || !selectedSection) {
                if (!silent) toast.error("Select a class and section first");
                return;
            }
            if (!sheetId.trim() || !range.trim()) {
                if (!silent) toast.error("Google Sheet ID and range are required");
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
                    headers: { "Content-Type": "application/json" },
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
                        const errJson = (await res.json()) as {
                            error?: string;
                            data?: PreviewInfo;
                        };
                        if (errJson?.error) errMsg = errJson.error;
                        if (errJson?.data && Array.isArray(errJson.data.detected_dates)) {
                            errPreview = errJson.data;
                        }
                    } catch {
                        // Non-JSON response
                    }
                    if (!silent) {
                        toast.error(errMsg);
                        if (errPreview) setLastImport(errPreview);
                    } else {
                        setSyncStatus("error");
                    }
                    return;
                }
                const json = (await res.json()) as {
                    success?: boolean;
                    error?: string;
                    data?: PreviewInfo;
                };
                if (!json.success || !json.data) {
                    if (!silent) {
                        toast.error(json.error || `Import failed (${res.status})`);
                        if (json.data && Array.isArray(json.data.detected_dates)) {
                            setLastImport(json.data);
                        }
                    } else {
                        setSyncStatus("error");
                    }
                    return;
                }

                const info = json.data;
                if (!silent) {
                    setLastImport(info);
                    toast.success(`Imported ${info.imported_records} attendance records`);
                } else {
                    setLastSyncTime(new Date());
                    setSyncStatus("idle");
                }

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
                if (upsertErr) {
                    if (!silent) {
                        toast.warning(
                            `Attendance imported, but saving sheet configuration failed: ${upsertErr.message}`
                        );
                    }
                } else {
                    setHasSavedConfig(true);
                }
            } catch (err: unknown) {
                if (!silent) {
                    toast.error(err instanceof Error ? err.message : "Import failed");
                } else {
                    setSyncStatus("error");
                }
            } finally {
                if (!silent) setImporting(false);
            }
        },
        [supabase, selectedClass, selectedSection, sheetId, range, year, month]
    );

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

    const filters: AttendanceFilterState = {
        selectedClass,
        selectedSection,
        year,
        month,
    };

    if (loadingMeta) {
        return (
            <div className="space-y-5">
                <Skeleton className="h-32 w-full rounded-2xl" />
                <Skeleton className="h-64 w-full rounded-2xl" />
            </div>
        );
    }

    if (metaError) {
        return (
            <div>
                <div
                    role="alert"
                    className={`${SURFACE_ALERT_DANGER} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                    <div className="flex items-start gap-2.5 text-sm">
                        <AlertCircle className="size-4.5 shrink-0 mt-0.5" />
                        <span>{metaError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadClassesAndSections()}
                        className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto justify-center shrink-0`}
                    >
                        <RefreshCw className="size-3.5" />
                        Retry
                    </Button>
                </div>
            </div>
        );
    }

    if (classes.length === 0) {
        return (
            <div>
                <EmptyState
                    icon={FileSpreadsheet}
                    title="No classes available for sheet import"
                    description="Create at least one class and section before connecting a Google Sheet for attendance."
                    action={{
                        label: "Go to classes",
                        href: "/classes",
                        icon: Plus,
                        variant: "default",
                    }}
                />
            </div>
        );
    }

    return (
        <div className="space-y-5">
            {configError && (
                <div
                    role="alert"
                    className={`${SURFACE_ALERT_DANGER} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                    <div className="flex items-start gap-2.5 text-sm">
                        <AlertCircle className="size-4.5 shrink-0 mt-0.5" />
                        <span>{configError}</span>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void loadSheetConfig()}
                        className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto justify-center shrink-0`}
                    >
                        <RefreshCw className="size-3.5" />
                        Retry
                    </Button>
                </div>
            )}

            {/* Scope Selector Card */}
            <section className={`${SURFACE_CARD} p-5 sm:p-6`}>
                <div className={SURFACE_CARD_HEADER}>
                    <div>
                        <h2 className={SURFACE_SECTION_TITLE}>
                            Google Sheets attendance import
                        </h2>
                        <p className="text-[13.5px] text-text-secondary mt-0.5">
                            Connect a spreadsheet per class and section to sync attendance records into Daily Attendance.
                        </p>
                    </div>
                    <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto justify-center shrink-0`}
                    >
                        <Link href="/attendance">
                            Open Daily Attendance
                            <ArrowUpRight className="size-4" />
                        </Link>
                    </Button>
                </div>

                <AttendanceFilters
                    classes={classes}
                    sections={sections}
                    filters={filters}
                    onClassChange={handleClassChange}
                    onSectionChange={setSelectedSection}
                    onYearChange={handleYearChange}
                    onMonthChange={setMonth}
                />
            </section>

            {/* Sheet Connection & Manual Import */}
            <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-5`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-border">
                    <div className="flex items-center gap-2.5 flex-wrap">
                        <h2 className={SURFACE_SECTION_TITLE}>Sheet connection</h2>
                        {configLoaded && (
                            <Badge
                                variant="outline"
                                className={
                                    hasSavedConfig
                                        ? "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)] gap-1"
                                        : "bg-[var(--neutral-bg)] text-[var(--neutral-text)] border-[var(--neutral-border)]"
                                }
                            >
                                {hasSavedConfig && <CheckCircle2 className="size-3.5" />}
                                {hasSavedConfig ? "Connected" : "Not configured"}
                            </Badge>
                        )}
                    </div>

                    <a
                        href="/templates/attendance-sheet-sample.csv"
                        download
                        className="inline-flex min-h-11 sm:min-h-9 w-full sm:w-auto justify-center items-center gap-1.5 rounded-lg border border-border-strong bg-card px-3 py-1.5 text-[13px] font-medium text-foreground hover:border-primary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] transition-colors shrink-0"
                    >
                        <Download className="size-3.5" />
                        Sample CSV
                    </a>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                        <Label
                            htmlFor="attendance-sheet-id"
                            className="text-[13px] font-semibold text-text-secondary"
                        >
                            Google Sheet URL or ID
                        </Label>
                        <Input
                            id="attendance-sheet-id"
                            name="sheet_id"
                            value={sheetId}
                            onChange={(e) => setSheetId(extractGoogleSheetId(e.target.value))}
                            placeholder="Paste sheet URL or ID..."
                            className="h-11 sm:h-10 rounded-lg border-border-strong bg-card text-base sm:text-sm text-foreground"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label
                            htmlFor="attendance-sheet-range"
                            className="text-[13px] font-semibold text-text-secondary"
                        >
                            Sheet range
                        </Label>
                        <Input
                            id="attendance-sheet-range"
                            name="sheet_range"
                            value={range}
                            onChange={(e) => setRange(e.target.value)}
                            placeholder="e.g. Sheet1!A1:AG60"
                            className="h-11 sm:h-10 rounded-lg border-border-strong bg-card text-base sm:text-sm text-foreground tabular-nums"
                        />
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <p className="text-[13px] text-text-muted">
                        Include a <code className="font-semibold text-foreground">roll</code> column and date headers (<code className="font-semibold text-foreground">YYYY-MM-DD</code>, <code className="font-semibold text-foreground">DD/MM/YYYY</code>, or day numbers). Future dates are skipped automatically.
                    </p>
                    <Button
                        type="button"
                        onClick={() => void handleImport(false)}
                        disabled={
                            importing ||
                            !selectedClass ||
                            !selectedSection ||
                            !sheetId.trim() ||
                            !range.trim()
                        }
                        className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg font-semibold shrink-0"
                    >
                        {importing ? (
                            <>
                                <Loader2 className="size-4 animate-spin" />
                                Importing...
                            </>
                        ) : (
                            <>
                                <Download className="size-4" />
                                Import attendance
                            </>
                        )}
                    </Button>
                </div>
            </section>

            {/* Auto Sync Settings */}
            <section className={`${SURFACE_CARD} p-5 sm:p-6 space-y-4`}>
                <div className="flex items-start sm:items-center justify-between gap-4">
                    <div className="space-y-0.5">
                        <Label
                            htmlFor="attendance-auto-sync-switch"
                            className="text-[15px] font-semibold text-foreground cursor-pointer"
                        >
                            Background auto-sync
                        </Label>
                        <p className="text-[13px] text-text-secondary">
                            Periodically pull updates from the connected Google Sheet while this settings tab stays open.
                        </p>
                    </div>
                    <Switch
                        id="attendance-auto-sync-switch"
                        checked={autoSyncEnabled}
                        onCheckedChange={setAutoSyncEnabled}
                        disabled={!selectedClass || !selectedSection || !sheetId.trim() || !range.trim()}
                        aria-label="Toggle auto sync"
                    />
                </div>

                {autoSyncEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-3 border-t border-border">
                        <div className="space-y-1.5">
                            <Label
                                htmlFor="attendance-sync-interval"
                                className="text-[13px] font-semibold text-text-secondary"
                            >
                                Interval (seconds)
                            </Label>
                            <Input
                                id="attendance-sync-interval"
                                name="sync_interval_sec"
                                type="number"
                                value={syncIntervalDraft}
                                onChange={(e) => {
                                    const raw = e.target.value;
                                    setSyncIntervalDraft(raw);
                                    const parsed = Number.parseInt(raw, 10);
                                    if (Number.isFinite(parsed) && parsed >= 10) {
                                        setSyncIntervalSec(parsed);
                                    }
                                }}
                                onBlur={() => {
                                    const clamped = Math.max(
                                        10,
                                        Number.parseInt(syncIntervalDraft, 10) || 10
                                    );
                                    setSyncIntervalSec(clamped);
                                    setSyncIntervalDraft(String(clamped));
                                }}
                                min={10}
                                className="h-11 sm:h-10 rounded-lg border-border-strong bg-card text-base sm:text-sm text-foreground tabular-nums"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <p className="text-[13px] font-semibold text-text-secondary">
                                Status
                            </p>
                            <div className="h-10 rounded-lg border border-border bg-background px-3 flex items-center gap-2 text-[13px] font-semibold">
                                {syncStatus === "syncing" ? (
                                    <>
                                        <RefreshCw className="size-3.5 animate-spin text-primary" />
                                        <span className="text-foreground">Syncing...</span>
                                    </>
                                ) : syncStatus === "error" ? (
                                    <>
                                        <AlertCircle className="size-3.5 text-[var(--danger-text)]" />
                                        <span className="text-[var(--danger-text)]">Sync error</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="size-2 rounded-full bg-[var(--success)]" />
                                        <span className="text-[var(--success-text)]">Active</span>
                                    </>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <p className="text-[13px] font-semibold text-text-secondary">
                                Last synced
                            </p>
                            <div className="h-10 rounded-lg border border-border bg-background px-3 flex items-center text-[13px] font-medium text-text-secondary tabular-nums">
                                {lastSyncTime ? lastSyncTime.toLocaleTimeString() : "Waiting for first cycle"}
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {/* Import Results */}
            {lastImport && (
                <section aria-label="Import summary" className="space-y-4">
                    <KpiStrip
                        columns={3}
                        ariaLabel="Google Sheets import metrics"
                        items={[
                            {
                                id: "imported",
                                label: "Imported records",
                                value: lastImport.imported_records,
                                badge: {
                                    text: lastImport.imported_records > 0 ? "Synced" : "No updates",
                                    tone: lastImport.imported_records > 0 ? "success" : "neutral",
                                },
                                primaryFact: "Saved to attendance register",
                            },
                            {
                                id: "matched",
                                label: "Matched students",
                                value: lastImport.matched_students_rows,
                                badge: { text: "Roster", tone: "accent" },
                                primaryFact: `${lastImport.detected_dates?.length ?? 0} date column(s) processed`,
                            },
                            {
                                id: "skipped",
                                label: "Skipped rows",
                                value: lastImport.skipped_rows,
                                badge: {
                                    text: lastImport.skipped_rows > 0 ? "Review" : "Clean",
                                    tone: lastImport.skipped_rows > 0 ? "warning" : "success",
                                },
                                primaryFact:
                                    lastImport.detected_dates?.length > 0
                                        ? `Dates: ${lastImport.detected_dates.slice(0, 4).join(", ")}${
                                              lastImport.detected_dates.length > 4 ? "..." : ""
                                          }`
                                        : "No valid dates detected",
                            },
                        ]}
                    />

                    {lastImport.warnings?.length > 0 && (
                        <div className={`${SURFACE_ALERT_WARNING} p-4 space-y-2`}>
                            <p className="text-[13.5px] font-semibold flex items-center gap-2">
                                <AlertCircle className="size-4 shrink-0" />
                                Import warnings ({lastImport.warnings.length})
                            </p>
                            <ul className="space-y-1 text-[13px] max-h-36 overflow-y-auto pl-1 tabular-nums">
                                {lastImport.warnings.slice(0, 12).map((w, i) => (
                                    <li key={i}>
                                        {w.row ? `Row ${w.row}: ` : ""}
                                        {w.message}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {lastImport.message && (
                        <p className="text-[13px] font-medium text-text-secondary px-1">
                            {lastImport.message}
                        </p>
                    )}
                </section>
            )}
        </div>
    );
}

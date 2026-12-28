"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PostgrestError } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { queryKeys } from "@/lib/queries/query-keys";
import { formatTime12, getDhakaDateString } from "@/lib/date-utils";
import {
    DEFAULT_LATE_CUTOFF_TIME,
    formatDhakaTime12,
    getDhakaTimeMinutes,
    parseTimeToMinutes,
    resolveQrAttendanceStatus,
    type QrAttendanceStatus,
    type QrScanMode,
} from "@/lib/attendance/qr-attendance";
import { isStudentActive } from "@/lib/students/status";
import {
    STUDENT_COLUMNS,
    STUDENT_WITH_STATUS_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Student } from "@/lib/database.types";
import type { AttendanceFilterState } from "./attendance-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { KpiStrip } from "@/components/ui/kpi-strip";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import {
    SURFACE_ALERT_DANGER,
    SURFACE_CARD,
    SURFACE_MASTHEAD_OUTLINE,
} from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
    AlertCircle,
    Camera,
    CameraOff,
    Check,
    ChevronLeft,
    ChevronRight,
    Clock,
    Flashlight,
    FlashlightOff,
    Keyboard,
    Loader2,
    QrCode,
    RefreshCw,
    RotateCcw,
    UserCheck,
    UserX,
    Volume2,
    VolumeX,
    X,
} from "lucide-react";

interface ScannedStudentInfo {
    id: string;
    student_id: string | null;
    roll: string;
    name: string;
    class_id: string;
    section_id: string;
    class_name: string;
    section_name: string;
    photo_url: string | null;
}

interface ScanResultItem {
    id: string;
    student: ScannedStudentInfo;
    status: QrAttendanceStatus;
    previousStatus: string | null;
    alreadyMarked: boolean;
    updated: boolean;
    attDate: string;
    checkInTime: string | null;
    scannedAt: number;
}

interface QrScanApiResponse {
    success?: boolean;
    code?: string;
    error?: string;
    alreadyMarked?: boolean;
    updated?: boolean;
    status?: QrAttendanceStatus;
    previousStatus?: string | null;
    attDate?: string;
    checkInTime?: string | null;
    student?: ScannedStudentInfo;
}

interface AttRecordRow {
    id?: string;
    student_id: string;
    att_date: string;
    status: string;
}

interface RosterQueryData {
    students: Student[];
    records: AttRecordRow[];
}

interface BarcodeDetectorLike {
    detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

type Props = {
    filters: AttendanceFilterState;
    selectedDay: number;
    classNameLabel?: string;
    sectionNameLabel?: string;
    onDateSelect: (isoDate: string) => void;
    onDataChange?: () => void;
};

const LATE_CUTOFF_STORAGE_KEY = "attendance:qr:lateCutoff";
const SOUND_STORAGE_KEY = "attendance:qr:soundEnabled";
const SCAN_COOLDOWN_MS = 2600;
const DECODE_INTERVAL_MS = 140;

function pad2(n: number): string {
    return n.toString().padStart(2, "0");
}

function getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function stepIsoDate(isoDate: string, deltaDays: number): string {
    const [y, m, d] = isoDate.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(
        utc.getUTCDate()
    )}`;
}

function statusLabel(status: QrAttendanceStatus): string {
    if (status === "P") return "Present";
    if (status === "L") return "Late";
    return "Absent";
}

function statusBadgeClass(status: QrAttendanceStatus): string {
    if (status === "P") {
        return "bg-[var(--badge-success-bg)] text-[var(--badge-success-text)] border-[var(--badge-success-border)]";
    }
    if (status === "L") {
        return "bg-[var(--badge-warning-bg)] text-[var(--badge-warning-text)] border-[var(--badge-warning-border)]";
    }
    return "bg-[var(--badge-error-bg)] text-[var(--badge-error-text)] border-[var(--badge-error-border)]";
}

function playToneWithContext(
    ctx: AudioContext | null,
    kind: "present" | "late" | "absent" | "duplicate" | "error"
) {
    if (!ctx) return;
    try {
        if (ctx.state === "suspended") {
            void ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;

        const playNote = (
            freq: number,
            startOffset: number,
            duration: number,
            gainVal = 0.08
        ) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq, now + startOffset);
            gain.gain.setValueAtTime(0.001, now + startOffset);
            gain.gain.exponentialRampToValueAtTime(
                gainVal,
                now + startOffset + 0.015
            );
            gain.gain.exponentialRampToValueAtTime(
                0.001,
                now + startOffset + duration
            );
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + startOffset);
            osc.stop(now + startOffset + duration + 0.02);
        };

        if (kind === "present") {
            playNote(740, 0, 0.09);
            playNote(987.77, 0.095, 0.13);
        } else if (kind === "late") {
            playNote(587.33, 0, 0.14);
        } else if (kind === "absent") {
            playNote(440, 0, 0.14);
        } else if (kind === "duplicate") {
            playNote(523.25, 0, 0.07, 0.05);
            playNote(523.25, 0.09, 0.07, 0.05);
        } else {
            playNote(260, 0, 0.18, 0.09);
        }
    } catch {
        // Audio playback is optional
    }
}

export function AttendanceQrScanTab({
    filters,
    selectedDay,
    classNameLabel,
    sectionNameLabel,
    onDateSelect,
    onDataChange,
}: Props) {
    const supabase = useMemo(() => createClient(), []);
    const queryClient = useQueryClient();
    const { role } = useUserRole();
    const isAdminOrSuper = role === "super_admin" || role === "admin";

    const { selectedClass, selectedSection, year, month } = filters;
    const daysInMonth = getDaysInMonth(year, month);
    const effectiveDay = Math.max(1, Math.min(selectedDay, daysInMonth));
    const selectedIsoDate = `${year}-${pad2(month)}-${pad2(effectiveDay)}`;
    const todayDhaka = getDhakaDateString();
    const isViewingToday = selectedIsoDate === todayDhaka;
    const isFutureDate = selectedIsoDate > todayDhaka;

    const [scanMode, setScanMode] = useState<QrScanMode>("auto");
    const [lateCutoff, setLateCutoff] = useState(DEFAULT_LATE_CUTOFF_TIME);
    const [gateScope, setGateScope] = useState<"section" | "all">("section");
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [manualCode, setManualCode] = useState("");

    const [cameraState, setCameraState] = useState<
        "idle" | "starting" | "active" | "error"
    >("idle");
    const [cameraError, setCameraError] = useState<string | null>(null);
    const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
    const [torchAvailable, setTorchAvailable] = useState(false);
    const [torchOn, setTorchOn] = useState(false);

    const [submittingScan, setSubmittingScan] = useState(false);
    const [overrideBusy, setOverrideBusy] = useState(false);
    const [scanFlash, setScanFlash] = useState<
        "idle" | "present" | "late" | "absent" | "error"
    >("idle");
    const [lastScan, setLastScan] = useState<ScanResultItem | null>(null);
    const [lastScanError, setLastScanError] = useState<string | null>(null);
    const [recentScans, setRecentScans] = useState<ScanResultItem[]>([]);

    const [confirmMarkAbsentOpen, setConfirmMarkAbsentOpen] = useState(false);
    const [markingRemaining, setMarkingRemaining] = useState(false);

    // Live Dhaka clock minute ticker (updates every 30s so Auto status preview stays exact)
    const [nowTick, setNowTick] = useState(() => new Date());
    useEffect(() => {
        const id = window.setInterval(() => setNowTick(new Date()), 30000);
        return () => window.clearInterval(id);
    }, []);

    // Restore late cutoff & sound preference from localStorage
    useEffect(() => {
        try {
            const savedCutoff = window.localStorage.getItem(LATE_CUTOFF_STORAGE_KEY);
            if (savedCutoff && parseTimeToMinutes(savedCutoff) !== null) {
                setLateCutoff(savedCutoff);
            }
            const savedSound = window.localStorage.getItem(SOUND_STORAGE_KEY);
            if (savedSound === "false") {
                setSoundEnabled(false);
            }
        } catch {
            // Storage unavailable
        }
    }, []);

    const handleCutoffChange = (next: string) => {
        setLateCutoff(next);
        if (parseTimeToMinutes(next) !== null) {
            try {
                window.localStorage.setItem(LATE_CUTOFF_STORAGE_KEY, next);
            } catch {
                // Ignore storage quota errors
            }
        }
    };

    // Shared AudioContext unlocked on user gesture (required for iOS Safari & prevents AudioContext leaks)
    const audioCtxRef = useRef<AudioContext | null>(null);
    const unlockAudio = useCallback(() => {
        try {
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext?: typeof AudioContext })
                    .webkitAudioContext;
            if (!AudioCtx) return;
            if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
                audioCtxRef.current = new AudioCtx();
            }
            if (audioCtxRef.current.state === "suspended") {
                void audioCtxRef.current.resume().catch(() => {});
            }
        } catch {
            // Audio unavailable
        }
    }, []);

    const handleToggleSound = () => {
        setSoundEnabled((prev) => {
            const next = !prev;
            if (next) unlockAudio();
            try {
                window.localStorage.setItem(SOUND_STORAGE_KEY, String(next));
            } catch {
                // Ignore
            }
            return next;
        });
    };

    // Share the same roster query cache as AttendanceManualTab so counts stay in sync
    const rosterQueryKey = useMemo(
        () => queryKeys.attendanceRoster(selectedClass, selectedSection, year, month),
        [selectedClass, selectedSection, year, month]
    );

    const rosterQuery = useQuery<RosterQueryData>({
        queryKey: rosterQueryKey,
        enabled: Boolean(selectedClass && selectedSection),
        queryFn: async () => {
            const startDate = `${year}-${pad2(month)}-01`;
            const endDate = `${year}-${pad2(month)}-${pad2(daysInMonth)}`;

            const fetchStudents = (cols: string) =>
                fetchAllPages<Student>((from, to) =>
                    supabase
                        .from("students")
                        .select(cols)
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: Student[] | null;
                        error: PostgrestError | null;
                    }>
                );

            const [initialStudentsRes, attRes] = await Promise.all([
                fetchStudents(STUDENT_WITH_STATUS_COLUMNS),
                fetchAllPages<AttRecordRow>((from, to) =>
                    supabase
                        .from("attendance_records")
                        .select("id,student_id,att_date,status")
                        .eq("class_id", selectedClass)
                        .eq("section_id", selectedSection)
                        .gte("att_date", startDate)
                        .lte("att_date", endDate)
                        .order("att_date", { ascending: true })
                        .order("id", { ascending: true })
                        .range(from, to) as unknown as PromiseLike<{
                        data: AttRecordRow[] | null;
                        error: PostgrestError | null;
                    }>
                ),
            ]);

            let studentsRes = initialStudentsRes;
            if (
                studentsRes.error &&
                (studentsRes.error.code === "42703" ||
                    studentsRes.error.code === "PGRST204" ||
                    /column .* does not exist|schema cache/i.test(studentsRes.error.message))
            ) {
                studentsRes = await fetchStudents(STUDENT_COLUMNS);
            }

            if (studentsRes.error) throw new Error(studentsRes.error.message);
            if (attRes.error) throw new Error(attRes.error.message);

            const recordedIds = new Set((attRes.data ?? []).map((r) => r.student_id));
            const eligible = (studentsRes.data ?? []).filter(
                (stu) => isStudentActive(stu.status) || recordedIds.has(stu.id)
            );
            return { students: eligible, records: attRes.data ?? [] };
        },
    });

    const sectionStats = useMemo(() => {
        const list = rosterQuery.data?.students ?? [];
        const dayRecords = new Map<string, string>();
        for (const r of rosterQuery.data?.records ?? []) {
            if (r.att_date === selectedIsoDate) {
                dayRecords.set(r.student_id, (r.status || "").toUpperCase().trim());
            }
        }
        let present = 0;
        let late = 0;
        let absent = 0;
        let unmarked = 0;
        let enrolledActive = 0;
        for (const s of list) {
            const st = dayRecords.get(s.id);
            const active = isStudentActive(s.status);
            if (active || st) {
                enrolledActive++;
            }
            if (st === "P") present++;
            else if (st === "L") late++;
            else if (st === "A") absent++;
            else if (!st && active) unmarked++;
        }
        const marked = Math.max(0, enrolledActive - unmarked);
        const markedPct =
            enrolledActive > 0 ? Math.round((marked / enrolledActive) * 100) : 0;
        return {
            enrolled: enrolledActive,
            present,
            late,
            absent,
            unmarked,
            marked,
            markedPct,
        };
    }, [rosterQuery.data, selectedIsoDate]);

    const effectiveAutoStatus = useMemo(() => {
        const cutoffMinutes =
            parseTimeToMinutes(lateCutoff) ??
            parseTimeToMinutes(DEFAULT_LATE_CUTOFF_TIME) ??
            510;
        return resolveQrAttendanceStatus({
            mode: scanMode,
            attDate: selectedIsoDate,
            todayDhaka,
            nowMinutesDhaka: getDhakaTimeMinutes(nowTick),
            lateAfterMinutes: cutoffMinutes,
        });
    }, [scanMode, selectedIsoDate, todayDhaka, nowTick, lateCutoff]);

    // Camera & decoder refs
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const manualInputRef = useRef<HTMLInputElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const rafRef = useRef<number | null>(null);
    const cameraSessionIdRef = useRef(0);
    const isScanningActiveRef = useRef(false);
    const cameraInFlightRef = useRef(false);
    const requestQueueRef = useRef<Promise<void>>(Promise.resolve());
    const recentCodeTimestampsRef = useRef<Map<string, number>>(new Map());
    const flashTimerRef = useRef<number | null>(null);
    const activeDateRef = useRef(selectedIsoDate);
    useEffect(() => {
        activeDateRef.current = selectedIsoDate;
    }, [selectedIsoDate]);

    // Clear session scan state when the attendance date changes so overrides never hit the wrong date
    useEffect(() => {
        setLastScan(null);
        setLastScanError(null);
        setRecentScans([]);
        recentCodeTimestampsRef.current.clear();
    }, [selectedIsoDate]);

    // Clear cooldown and stale error whenever scope or scan mode changes so re-scanning works immediately
    useEffect(() => {
        setLastScanError(null);
        recentCodeTimestampsRef.current.clear();
    }, [selectedClass, selectedSection, gateScope, scanMode]);

    const triggerFlash = useCallback(
        (kind: "present" | "late" | "absent" | "error") => {
            setScanFlash(kind);
            if (flashTimerRef.current !== null) {
                window.clearTimeout(flashTimerRef.current);
            }
            flashTimerRef.current = window.setTimeout(() => {
                setScanFlash("idle");
            }, 650);
        },
        []
    );

    const stopCamera = useCallback(() => {
        cameraSessionIdRef.current += 1;
        isScanningActiveRef.current = false;
        if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        const stream = streamRef.current;
        if (stream) {
            for (const track of stream.getTracks()) {
                track.stop();
            }
            streamRef.current = null;
        }
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setTorchAvailable(false);
        setTorchOn(false);
        setCameraState("idle");
    }, []);

    // Submit a decoded QR or manual Student ID to POST /api/attendance/qr-scan
    const submitQrCode = useCallback(
        async (
            rawCode: string,
            explicitMode?: QrAttendanceStatus,
            options?: {
                bypassCooldown?: boolean;
                bypassScopeCheck?: boolean;
                overrideDate?: string;
                fromCamera?: boolean;
            }
        ) => {
            const trimmed = rawCode.trim();
            if (!trimmed) return;
            const targetAttDate = options?.overrideDate || selectedIsoDate;
            if (targetAttDate > todayDhaka) {
                setLastScanError("Attendance cannot be recorded for a future date.");
                return;
            }

            const nowMs = Date.now();
            if (!options?.bypassCooldown) {
                const lastSeen = recentCodeTimestampsRef.current.get(trimmed) ?? 0;
                if (nowMs - lastSeen < SCAN_COOLDOWN_MS) {
                    return;
                }
            }

            // Drop overlapping auto-camera frames synchronously before queueing,
            // while never dropping explicit manual submits or 1-tap overrides
            if (options?.fromCamera) {
                if (cameraInFlightRef.current) {
                    return;
                }
                cameraInFlightRef.current = true;
            }
            if (!options?.bypassCooldown) {
                recentCodeTimestampsRef.current.set(trimmed, nowMs);
            }

            const execute = async () => {
                if (explicitMode) {
                    setOverrideBusy(true);
                } else {
                    setSubmittingScan(true);
                }

                try {
                    const restrictToScope = options?.bypassScopeCheck
                        ? false
                        : !isAdminOrSuper || gateScope === "section";
                    const safeCutoff =
                        parseTimeToMinutes(lateCutoff) !== null
                            ? lateCutoff
                            : DEFAULT_LATE_CUTOFF_TIME;

                    const res = await fetch("/api/attendance/qr-scan", {
                        method: "POST",
                        credentials: "include",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            code: trimmed,
                            att_date: targetAttDate,
                            mode: explicitMode ?? scanMode,
                            late_after: safeCutoff,
                            class_id: selectedClass || null,
                            section_id: selectedSection || null,
                            restrict_to_scope: restrictToScope,
                        }),
                    });

                    const json = (await res.json().catch(() => ({}))) as QrScanApiResponse;

                    if (!res.ok || !json.success || !json.student || !json.status) {
                        // Allow immediate re-scan after an error once the operator fixes the issue
                        recentCodeTimestampsRef.current.delete(trimmed);
                        const msg =
                            json.error || "Unable to record attendance from this QR code.";
                        if (activeDateRef.current === targetAttDate) {
                            setLastScanError(msg);
                            triggerFlash("error");
                        }
                        if (soundEnabled) {
                            unlockAudio();
                            playToneWithContext(audioCtxRef.current, "error");
                        }
                        toast.error(msg);
                        return;
                    }

                    const resolvedDate = json.attDate || targetAttDate;
                    const item: ScanResultItem = {
                        id: `${json.student.id}-${nowMs}`,
                        student: json.student,
                        status: json.status,
                        previousStatus: json.previousStatus ?? null,
                        alreadyMarked: Boolean(json.alreadyMarked),
                        updated: Boolean(json.updated),
                        attDate: resolvedDate,
                        checkInTime: json.checkInTime ?? null,
                        scannedAt: nowMs,
                    };

                    // Only mutate visible session feed if the user is still viewing the same date
                    if (activeDateRef.current === resolvedDate) {
                        setLastScanError(null);
                        setLastScan(item);
                        setRecentScans((prev) =>
                            [
                                item,
                                ...prev.filter((p) => p.student.id !== item.student.id),
                            ].slice(0, 30)
                        );
                    }

                    const flashKind =
                        json.status === "P"
                            ? "present"
                            : json.status === "L"
                              ? "late"
                              : "absent";
                    if (activeDateRef.current === resolvedDate) {
                        triggerFlash(flashKind);
                    }

                    if (soundEnabled) {
                        unlockAudio();
                        playToneWithContext(
                            audioCtxRef.current,
                            json.alreadyMarked ? "duplicate" : flashKind
                        );
                    }

                    if (json.alreadyMarked) {
                        toast.info(
                            `${json.student.name} is already marked ${statusLabel(json.status).toLowerCase()}`
                        );
                    } else {
                        const actionWord = json.updated ? "Updated" : "Marked";
                        toast.success(
                            `${actionWord} ${json.student.name} (Roll ${json.student.roll}) as ${statusLabel(json.status)}`
                        );
                    }

                    // Derive year/month directly from resolvedDate so cache invalidation is always exact
                    const [resYStr, resMStr] = resolvedDate.split("-");
                    const resYear = Number.parseInt(resYStr, 10) || year;
                    const resMonth = Number.parseInt(resMStr, 10) || month;
                    const invalidations = [
                        queryClient.invalidateQueries({
                            queryKey: queryKeys.attendanceRoster(
                                selectedClass,
                                selectedSection,
                                resYear,
                                resMonth
                            ),
                        }),
                    ];
                    if (
                        json.student.class_id &&
                        json.student.section_id &&
                        (json.student.class_id !== selectedClass ||
                            json.student.section_id !== selectedSection)
                    ) {
                        invalidations.push(
                            queryClient.invalidateQueries({
                                queryKey: queryKeys.attendanceRoster(
                                    json.student.class_id,
                                    json.student.section_id,
                                    resYear,
                                    resMonth
                                ),
                            })
                        );
                    }
                    await Promise.all(invalidations);
                    onDataChange?.();
                } catch (err: unknown) {
                    recentCodeTimestampsRef.current.delete(trimmed);
                    const msg =
                        err instanceof Error
                            ? err.message
                            : "Network error while recording scan.";
                    if (activeDateRef.current === targetAttDate) {
                        setLastScanError(msg);
                        triggerFlash("error");
                    }
                    if (soundEnabled) {
                        unlockAudio();
                        playToneWithContext(audioCtxRef.current, "error");
                    }
                    toast.error(msg);
                } finally {
                    if (options?.fromCamera) {
                        cameraInFlightRef.current = false;
                    }
                    setSubmittingScan(false);
                    setOverrideBusy(false);
                }
            };

            const next = requestQueueRef.current.then(execute, execute);
            requestQueueRef.current = next;
            return next;
        },
        [
            todayDhaka,
            isAdminOrSuper,
            gateScope,
            lateCutoff,
            selectedIsoDate,
            scanMode,
            selectedClass,
            selectedSection,
            year,
            month,
            soundEnabled,
            unlockAudio,
            triggerFlash,
            queryClient,
            onDataChange,
        ]
    );

    // Keep latest submitQrCode in a ref so the animation loop never restarts camera on mode/cutoff changes
    const submitQrCodeRef = useRef(submitQrCode);
    useEffect(() => {
        submitQrCodeRef.current = submitQrCode;
    }, [submitQrCode]);

    const startCamera = useCallback(
        async (requestedFacing: "environment" | "user" = facingMode) => {
            unlockAudio();
            stopCamera();
            const sessionId = ++cameraSessionIdRef.current;
            setCameraError(null);

            if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
                setCameraState("error");
                setCameraError(
                    "Camera access is unavailable in this browser. Open this page over HTTPS on a device with a camera, or use the Student ID box below."
                );
                return;
            }

            setCameraState("starting");
            let acquiredStream: MediaStream | null = null;
            try {
                acquiredStream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: { ideal: requestedFacing },
                        width: { ideal: 1280 },
                        height: { ideal: 720 },
                    },
                    audio: false,
                });

                // Guard against unmount or stopCamera() while getUserMedia was pending
                if (cameraSessionIdRef.current !== sessionId) {
                    for (const track of acquiredStream.getTracks()) {
                        track.stop();
                    }
                    return;
                }

                streamRef.current = acquiredStream;

                const video = videoRef.current;
                if (!video) {
                    stopCamera();
                    return;
                }

                video.srcObject = acquiredStream;
                video.setAttribute("playsinline", "true");
                await video.play();

                if (cameraSessionIdRef.current !== sessionId) {
                    stopCamera();
                    return;
                }

                // Detect torch capability cleanly
                const track = acquiredStream.getVideoTracks()[0];
                if (track && typeof track.getCapabilities === "function") {
                    const caps = track.getCapabilities() as { torch?: boolean };
                    setTorchAvailable(Boolean(caps?.torch));
                }

                // Initialize native BarcodeDetector if available; otherwise load jsQR dynamically
                let detector: BarcodeDetectorLike | null = null;
                const NativeDetector = (
                    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
                ).BarcodeDetector;
                if (typeof NativeDetector === "function") {
                    try {
                        detector = new NativeDetector({ formats: ["qr_code"] });
                    } catch {
                        detector = null;
                    }
                }

                let jsQrFn:
                    | ((
                          data: Uint8ClampedArray,
                          width: number,
                          height: number,
                          options?: { inversionAttempts?: "dontInvert" | "onlyInvert" | "attemptBoth" | "invertFirst" }
                      ) => { data: string } | null)
                    | null = null;

                if (!detector) {
                    const mod = await import("jsqr");
                    if (cameraSessionIdRef.current !== sessionId) {
                        stopCamera();
                        return;
                    }
                    jsQrFn = mod.default;
                }

                isScanningActiveRef.current = true;
                setCameraState("active");

                let lastDecodeTs = 0;

                const tick = async (timestamp: number) => {
                    if (
                        !isScanningActiveRef.current ||
                        cameraSessionIdRef.current !== sessionId
                    ) {
                        return;
                    }
                    const vid = videoRef.current;
                    if (
                        vid &&
                        vid.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
                        vid.videoWidth > 0 &&
                        timestamp - lastDecodeTs >= DECODE_INTERVAL_MS
                    ) {
                        lastDecodeTs = timestamp;
                        try {
                            if (detector) {
                                const results = await detector.detect(vid);
                                const rawVal = results.find((r) => r.rawValue)?.rawValue;
                                if (rawVal && cameraSessionIdRef.current === sessionId) {
                                    void submitQrCodeRef.current(rawVal, undefined, {
                                        fromCamera: true,
                                    });
                                }
                            } else if (jsQrFn) {
                                const canvas = canvasRef.current;
                                if (canvas) {
                                    const maxDim = Math.max(vid.videoWidth, vid.videoHeight);
                                    const scale = Math.min(1, 640 / maxDim);
                                    const w = Math.max(1, Math.round(vid.videoWidth * scale));
                                    const h = Math.max(1, Math.round(vid.videoHeight * scale));
                                    if (canvas.width !== w || canvas.height !== h) {
                                        canvas.width = w;
                                        canvas.height = h;
                                    }
                                    const ctx = canvas.getContext("2d", {
                                        willReadFrequently: true,
                                    });
                                    if (ctx) {
                                        ctx.drawImage(vid, 0, 0, w, h);
                                        const imageData = ctx.getImageData(0, 0, w, h);
                                        const decoded = jsQrFn(
                                            imageData.data,
                                            imageData.width,
                                            imageData.height,
                                            { inversionAttempts: "dontInvert" }
                                        );
                                        if (decoded?.data && cameraSessionIdRef.current === sessionId) {
                                            void submitQrCodeRef.current(
                                                decoded.data,
                                                undefined,
                                                { fromCamera: true }
                                            );
                                        }
                                    }
                                }
                            }
                        } catch {
                            // Ignore transient single-frame decode errors
                        }
                    }

                    if (
                        isScanningActiveRef.current &&
                        cameraSessionIdRef.current === sessionId
                    ) {
                        rafRef.current = window.requestAnimationFrame((t) => {
                            void tick(t);
                        });
                    }
                };

                rafRef.current = window.requestAnimationFrame((t) => {
                    void tick(t);
                });
            } catch (err: unknown) {
                if (acquiredStream) {
                    for (const track of acquiredStream.getTracks()) {
                        track.stop();
                    }
                }
                if (cameraSessionIdRef.current !== sessionId) return;
                stopCamera();
                setCameraState("error");
                const errName = err instanceof Error ? err.name : "";
                if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
                    setCameraError(
                        "Camera permission was blocked. Allow camera access in your browser settings and retry, or use the Student ID box below."
                    );
                } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
                    setCameraError(
                        "No camera was detected on this device. Connect a webcam, switch to a mobile phone, or use the Student ID box below."
                    );
                } else {
                    setCameraError(
                        err instanceof Error
                            ? err.message
                            : "Could not open camera stream. Verify HTTPS and camera permission."
                    );
                }
            }
        },
        [facingMode, stopCamera, unlockAudio]
    );

    const handleFlipCamera = () => {
        const nextFacing = facingMode === "environment" ? "user" : "environment";
        setFacingMode(nextFacing);
        if (cameraState === "active") {
            void startCamera(nextFacing);
        }
    };

    const handleToggleTorch = async () => {
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || !torchAvailable) return;
        const next = !torchOn;
        try {
            await track.applyConstraints({
                advanced: [{ torch: next } as MediaTrackConstraintSet],
            });
            setTorchOn(next);
        } catch {
            toast.info("Flashlight toggle is not supported on this lens.");
        }
    };

    // Release camera cleanly on unmount or tab backgrounding
    useEffect(() => {
        const onVisibilityChange = () => {
            if (document.hidden && isScanningActiveRef.current) {
                stopCamera();
            }
        };
        document.addEventListener("visibilitychange", onVisibilityChange);
        return () => {
            document.removeEventListener("visibilitychange", onVisibilityChange);
            if (flashTimerRef.current !== null) {
                window.clearTimeout(flashTimerRef.current);
            }
            stopCamera();
            if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
                void audioCtxRef.current.close().catch(() => {});
                audioCtxRef.current = null;
            }
        };
    }, [stopCamera]);

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        unlockAudio();
        const value = manualCode.trim();
        if (!value) return;
        setManualCode("");
        void submitQrCode(value, undefined, { bypassCooldown: true }).finally(() => {
            manualInputRef.current?.focus();
        });
    };

    const handleMarkRemainingAbsent = async () => {
        if (!selectedClass || !selectedSection || isFutureDate) return;
        setMarkingRemaining(true);
        try {
            const res = await fetch("/api/attendance/mark-remaining", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    class_id: selectedClass,
                    section_id: selectedSection,
                    att_date: selectedIsoDate,
                    status: "A",
                    source: "qr",
                }),
            });
            const json = (await res.json().catch(() => ({}))) as {
                success?: boolean;
                error?: string;
                data?: { markedCount: number };
            };
            if (!res.ok || !json.success) {
                toast.error(json.error || "Failed to mark remaining students absent");
                return;
            }
            const count = json.data?.markedCount ?? 0;
            if (count === 0) {
                toast.info("Every active student in this section is already marked.");
            } else {
                toast.success(
                    `Marked ${count} unscanned ${count === 1 ? "student" : "students"} as absent`
                );
            }
            setConfirmMarkAbsentOpen(false);
            await queryClient.invalidateQueries({ queryKey: rosterQueryKey });
            onDataChange?.();
        } catch (err: unknown) {
            toast.error(
                err instanceof Error
                    ? err.message
                    : "Failed to mark remaining students absent"
            );
        } finally {
            setMarkingRemaining(false);
        }
    };

    const scopeLabel = [classNameLabel, sectionNameLabel].filter(Boolean).join(" · ");

    return (
        <div className="space-y-5">
            {/* Date, Mode & Cutoff Controls Bar */}
            <section
                aria-label="QR scanner date and check-in rules"
                className={`${SURFACE_CARD} p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4`}
            >
                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label="Previous day"
                            onClick={() => onDateSelect(stepIsoDate(selectedIsoDate, -1))}
                            className="size-11 sm:size-10 rounded-lg border-border-strong bg-card shrink-0"
                        >
                            <ChevronLeft className="size-4" />
                        </Button>

                        <DatePicker
                            id="attendance-qr-date-picker"
                            value={selectedIsoDate}
                            max={todayDhaka}
                            clearable={false}
                            onChange={(iso) => {
                                if (iso) onDateSelect(iso);
                            }}
                            aria-label="Scan attendance date"
                            className="h-11 sm:h-10 w-[165px] sm:w-[175px] border-border-strong font-medium"
                        />

                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label="Next day"
                            disabled={selectedIsoDate >= todayDhaka}
                            onClick={() => onDateSelect(stepIsoDate(selectedIsoDate, 1))}
                            className="size-11 sm:size-10 rounded-lg border-border-strong bg-card shrink-0"
                        >
                            <ChevronRight className="size-4" />
                        </Button>
                    </div>

                    {!isViewingToday && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => onDateSelect(todayDhaka)}
                            className="h-11 sm:h-10 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium"
                        >
                            Today
                        </Button>
                    )}

                    {scanMode === "auto" && (
                        <div className="flex items-center gap-2 rounded-lg border border-border-strong bg-background px-2.5 h-11 sm:h-10">
                            <Clock className="size-3.5 text-text-muted shrink-0" />
                            <label
                                htmlFor="qr-late-cutoff"
                                className="text-[12.5px] font-medium text-text-secondary whitespace-nowrap"
                            >
                                Late after
                            </label>
                            <input
                                id="qr-late-cutoff"
                                type="time"
                                value={lateCutoff}
                                onChange={(e) => handleCutoffChange(e.target.value)}
                                className="bg-transparent text-[13.5px] font-semibold text-foreground tabular-nums outline-none w-[96px] [color-scheme:light] dark:[color-scheme:dark]"
                            />
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
                    <SegmentedControl<QrScanMode>
                        ariaLabel="QR scan attendance status mode"
                        size="sm"
                        value={scanMode}
                        onValueChange={setScanMode}
                        options={[
                            { value: "auto", label: "Auto" },
                            { value: "P", label: "Present" },
                            { value: "L", label: "Late" },
                            { value: "A", label: "Absent" },
                        ]}
                    />

                    {isAdminOrSuper && (
                        <SegmentedControl<"section" | "all">
                            ariaLabel="QR scanner class scope"
                            size="sm"
                            value={gateScope}
                            onValueChange={setGateScope}
                            options={[
                                { value: "section", label: "This section" },
                                { value: "all", label: "All classes" },
                            ]}
                        />
                    )}
                </div>
            </section>

            {/* Section Daily Tally Strip (with loading & error recovery states) */}
            {selectedClass && selectedSection && (
                rosterQuery.isLoading ? (
                    <Skeleton className="h-[132px] w-full rounded-2xl" />
                ) : rosterQuery.isError ? (
                    <div
                        role="alert"
                        className={`${SURFACE_ALERT_DANGER} p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                    >
                        <div className="flex items-start gap-2.5 text-sm">
                            <AlertCircle className="size-4.5 shrink-0 mt-0.5" />
                            <span>
                                {rosterQuery.error instanceof Error
                                    ? rosterQuery.error.message
                                    : "Failed to load section attendance counts."}
                            </span>
                        </div>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void rosterQuery.refetch()}
                            className={`${SURFACE_MASTHEAD_OUTLINE} shrink-0`}
                        >
                            <RotateCcw className="size-3.5" />
                            <span>Retry</span>
                        </Button>
                    </div>
                ) : (
                    <KpiStrip
                        columns={4}
                        ariaLabel="Section attendance progress"
                        items={[
                            {
                                id: "qr-enrolled",
                                label: "Enrolled",
                                value: sectionStats.enrolled,
                                progressPct: sectionStats.markedPct,
                                primaryFact: `${sectionStats.marked} of ${sectionStats.enrolled} marked`,
                                secondaryFact:
                                    sectionStats.enrolled === 0
                                        ? "No active students"
                                        : sectionStats.unmarked === 0
                                          ? "Roll call complete"
                                          : `${sectionStats.unmarked} remaining`,
                            },
                            {
                                id: "qr-present",
                                label: "Present",
                                value: sectionStats.present,
                                badge: {
                                    text: "On time",
                                    tone: sectionStats.present > 0 ? "success" : "neutral",
                                },
                                primaryFact: scopeLabel || "Selected section",
                            },
                            {
                                id: "qr-late",
                                label: "Late",
                                value: sectionStats.late,
                                badge: {
                                    text: sectionStats.late > 0 ? "After cutoff" : "None",
                                    tone: sectionStats.late > 0 ? "warning" : "neutral",
                                },
                                primaryFact: `Cutoff ${formatTime12(lateCutoff)} Dhaka time`,
                            },
                            {
                                id: "qr-absent",
                                label: "Absent",
                                value: sectionStats.absent,
                                badge: {
                                    text: sectionStats.absent > 0 ? "Marked" : "None",
                                    tone: sectionStats.absent > 0 ? "danger" : "neutral",
                                },
                                primaryFact:
                                    sectionStats.unmarked > 0
                                        ? `${sectionStats.unmarked} not yet scanned`
                                        : "No unmarked students",
                            },
                        ]}
                    />
                )
            )}

            {/* Main Scanner Grid: Optical Camera Stage (Left) + Verification & Finalize Rail (Right) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Camera Stage Card */}
                <section
                    aria-label="Live QR camera scanner"
                    className={`${SURFACE_CARD} lg:col-span-7 overflow-hidden`}
                >
                    <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <QrCode className="size-4.5 text-primary shrink-0" />
                            <div className="min-w-0">
                                <h2 className="text-[16px] font-semibold text-foreground leading-tight">
                                    ID card camera scanner
                                </h2>
                                <p className="text-[12.5px] text-text-muted tabular-nums">
                                    {scanMode === "auto"
                                        ? `${formatDhakaTime12(nowTick)} · Scans now record as ${statusLabel(effectiveAutoStatus)}`
                                        : `Manual mode · Scans record as ${statusLabel(effectiveAutoStatus)}`}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label={soundEnabled ? "Mute scan sound" : "Enable scan sound"}
                                title={soundEnabled ? "Sound on" : "Sound muted"}
                                onClick={handleToggleSound}
                                className="size-10 sm:size-9 rounded-lg border-border-strong bg-card"
                            >
                                {soundEnabled ? (
                                    <Volume2 className="size-4" />
                                ) : (
                                    <VolumeX className="size-4 text-text-muted" />
                                )}
                            </Button>

                            {cameraState === "active" && (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label="Switch camera"
                                        title="Switch front or rear camera"
                                        onClick={handleFlipCamera}
                                        className="size-10 sm:size-9 rounded-lg border-border-strong bg-card"
                                    >
                                        <RefreshCw className="size-4" />
                                    </Button>

                                    {torchAvailable && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            aria-label={torchOn ? "Turn off flashlight" : "Turn on flashlight"}
                                            onClick={() => void handleToggleTorch()}
                                            className="size-10 sm:size-9 rounded-lg border-border-strong bg-card"
                                        >
                                            {torchOn ? (
                                                <Flashlight className="size-4 text-primary" />
                                            ) : (
                                                <FlashlightOff className="size-4" />
                                            )}
                                        </Button>
                                    )}

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={stopCamera}
                                        className="h-10 sm:h-9 px-3 rounded-lg border-border-strong bg-card text-[13px] font-medium gap-1.5"
                                    >
                                        <CameraOff className="size-4" />
                                        <span>Stop</span>
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>

                    {/* Optical Viewfinder */}
                    <div className="p-4 sm:p-5 space-y-4">
                        <div
                            className={cn(
                                "relative w-full aspect-[4/3] sm:aspect-[16/10] rounded-xl overflow-hidden bg-slate-950 border transition-colors duration-200",
                                scanFlash === "present"
                                    ? "border-[var(--success)] ring-2 ring-[var(--success)]/40"
                                    : scanFlash === "late"
                                      ? "border-[var(--warning)] ring-2 ring-[var(--warning)]/40"
                                      : scanFlash === "absent" || scanFlash === "error"
                                        ? "border-[var(--danger)] ring-2 ring-[var(--danger)]/40"
                                        : "border-border"
                            )}
                        >
                            <video
                                ref={videoRef}
                                muted
                                playsInline
                                className={cn(
                                    "w-full h-full object-cover transition-opacity duration-200",
                                    cameraState === "active" ? "opacity-100" : "opacity-0"
                                )}
                            />
                            <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

                            {/* Live Status Pill & Finder Reticle */}
                            {cameraState === "active" && (
                                <>
                                    <div className="absolute top-3 left-3 flex items-center gap-2 rounded-md bg-slate-950/85 border border-white/15 px-2.5 py-1 text-xs font-medium text-slate-100">
                                        <span className="size-2 rounded-full bg-emerald-400" />
                                        <span>Camera live</span>
                                        {submittingScan && (
                                            <Loader2 className="size-3 animate-spin text-slate-300" />
                                        )}
                                    </div>

                                    {/* Geometric corner frame */}
                                    <div
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-0 flex items-center justify-center p-8 sm:p-12"
                                    >
                                        <div className="relative w-52 h-52 sm:w-60 sm:h-60 max-w-full max-h-full">
                                            <span className="absolute top-0 left-0 w-7 h-7 border-t-[3px] border-l-[3px] border-white rounded-tl-md" />
                                            <span className="absolute top-0 right-0 w-7 h-7 border-t-[3px] border-r-[3px] border-white rounded-tr-md" />
                                            <span className="absolute bottom-0 left-0 w-7 h-7 border-b-[3px] border-l-[3px] border-white rounded-bl-md" />
                                            <span className="absolute bottom-0 right-0 w-7 h-7 border-b-[3px] border-r-[3px] border-white rounded-br-md" />
                                        </div>
                                    </div>
                                </>
                            )}

                            {/* Idle / Starting / Error Overlay */}
                            {cameraState !== "active" && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-950 text-slate-100">
                                    {cameraState === "starting" ? (
                                        <div className="space-y-3">
                                            <Loader2 className="size-8 animate-spin text-indigo-400 mx-auto" />
                                            <p className="text-sm font-medium text-slate-200">
                                                Opening camera...
                                            </p>
                                        </div>
                                    ) : cameraState === "error" ? (
                                        <div className="max-w-sm space-y-3.5">
                                            <div className="size-11 rounded-xl bg-red-500/15 border border-red-400/30 text-red-300 flex items-center justify-center mx-auto">
                                                <AlertCircle className="size-5" />
                                            </div>
                                            <div className="space-y-1">
                                                <p className="text-[15px] font-semibold text-white">
                                                    Camera unavailable
                                                </p>
                                                <p className="text-[13px] text-slate-300 leading-relaxed">
                                                    {cameraError}
                                                </p>
                                            </div>
                                            <Button
                                                type="button"
                                                onClick={() => void startCamera(facingMode)}
                                                className="h-11 sm:h-10 px-4 rounded-lg font-semibold gap-2"
                                            >
                                                <Camera className="size-4" />
                                                <span>Retry camera</span>
                                            </Button>
                                        </div>
                                    ) : (
                                        <div className="max-w-sm space-y-4">
                                            <div className="size-12 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center mx-auto">
                                                <Camera className="size-5.5" />
                                            </div>
                                            <div className="space-y-1">
                                                <p className="text-[15.5px] font-semibold text-white">
                                                    Ready to scan student ID cards
                                                </p>
                                                <p className="text-[13px] text-slate-300 leading-relaxed">
                                                    Hold the QR code on the back of a student ID card inside the frame to mark{" "}
                                                    {scanMode === "auto"
                                                        ? `Present or Late (after ${formatTime12(lateCutoff)})`
                                                        : statusLabel(effectiveAutoStatus)}
                                                    .
                                                </p>
                                            </div>
                                            <Button
                                                type="button"
                                                disabled={isFutureDate}
                                                onClick={() => void startCamera(facingMode)}
                                                className="h-11 sm:h-10 px-5 rounded-lg font-semibold gap-2"
                                            >
                                                <Camera className="size-4" />
                                                <span>Start camera</span>
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Manual Student ID / USB Scanner Fallback Bar */}
                        <form
                            onSubmit={handleManualSubmit}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                        >
                            <div className="relative flex-1">
                                <Keyboard className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
                                <Input
                                    ref={manualInputRef}
                                    id="attendance-qr-manual-input"
                                    value={manualCode}
                                    onChange={(e) => setManualCode(e.target.value)}
                                    disabled={isFutureDate || submittingScan}
                                    placeholder="Student ID or QR code"
                                    aria-label="Student ID or QR code"
                                    className="h-11 sm:h-10 pl-9 rounded-lg border-border-strong bg-background text-sm"
                                />
                            </div>
                            <Button
                                type="submit"
                                variant="outline"
                                disabled={!manualCode.trim() || isFutureDate || submittingScan}
                                className="h-11 sm:h-10 px-4 rounded-lg border-border-strong bg-card font-medium gap-1.5 shrink-0"
                            >
                                {submittingScan ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : (
                                    <UserCheck className="size-4 text-primary" />
                                )}
                                <span>Check in</span>
                            </Button>
                        </form>

                        {lastScanError && (
                            <div
                                role="alert"
                                className={`${SURFACE_ALERT_DANGER} px-3.5 py-2.5 flex items-start gap-2.5 text-[13px]`}
                            >
                                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                                <span className="flex-1">{lastScanError}</span>
                                <button
                                    type="button"
                                    aria-label="Dismiss error"
                                    onClick={() => setLastScanError(null)}
                                    className="size-6 rounded-md inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                                >
                                    <X className="size-3.5" />
                                </button>
                            </div>
                        )}
                    </div>
                </section>

                {/* Right Rail: Last Scan Verification + Mark Remaining Absent + Recent Feed */}
                <div className="lg:col-span-5 space-y-5">
                    {/* Instant Last-Scan Confirmation Card */}
                    <section
                        aria-label="Last scanned student"
                        aria-live="polite"
                        className={`${SURFACE_CARD} p-4 sm:p-5 space-y-4`}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="text-[15px] font-semibold text-foreground">
                                Last scan
                            </h3>
                            {lastScan && (
                                <Badge
                                    variant="outline"
                                    className={cn(
                                        "text-[12.5px] font-semibold",
                                        statusBadgeClass(lastScan.status)
                                    )}
                                >
                                    {statusLabel(lastScan.status)}
                                </Badge>
                            )}
                        </div>

                        {lastScan ? (
                            <div className="space-y-4">
                                <div className="flex items-center gap-3.5">
                                    <div className="size-12 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] border border-primary/20 flex items-center justify-center font-semibold text-base shrink-0 overflow-hidden">
                                        {lastScan.student.photo_url ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img
                                                src={lastScan.student.photo_url}
                                                alt={lastScan.student.name}
                                                className="w-full h-full object-cover"
                                            />
                                        ) : (
                                            (lastScan.student.name.trim().charAt(0) || "S").toUpperCase()
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[15.5px] font-semibold text-foreground truncate">
                                            {lastScan.student.name}
                                        </p>
                                        <p className="text-[13px] text-text-secondary tabular-nums truncate">
                                            Roll {lastScan.student.roll} · {lastScan.student.class_name} ·{" "}
                                            {lastScan.student.section_name}
                                        </p>
                                        <p className="text-[12.5px] text-text-muted tabular-nums mt-0.5">
                                            {lastScan.alreadyMarked
                                                ? `Already marked ${statusLabel(lastScan.status).toLowerCase()}`
                                                : lastScan.updated
                                                  ? "Status updated"
                                                  : "Recorded"}
                                            {lastScan.checkInTime
                                                ? ` · ${formatDhakaTime12(lastScan.checkInTime)}`
                                                : ""}
                                        </p>
                                    </div>
                                </div>

                                {/* 1-Tap Override for Last Scanned Student */}
                                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-border">
                                    {(["P", "L", "A"] as const).map((st) => {
                                        const isCurrent = lastScan.status === st;
                                        return (
                                            <button
                                                key={st}
                                                type="button"
                                                disabled={overrideBusy}
                                                aria-pressed={isCurrent}
                                                onClick={() =>
                                                    void submitQrCode(
                                                        `SID-${lastScan.student.id}`,
                                                        st,
                                                        {
                                                            bypassCooldown: true,
                                                            bypassScopeCheck: isAdminOrSuper,
                                                            overrideDate: lastScan.attDate,
                                                        }
                                                    )
                                                }
                                                className={cn(
                                                    "min-h-[42px] sm:min-h-[38px] px-2.5 rounded-lg border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50",
                                                    isCurrent
                                                        ? statusBadgeClass(st)
                                                        : "bg-card text-foreground border-border-strong hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
                                                )}
                                            >
                                                {st === "P" ? (
                                                    <Check className="size-3.5" />
                                                ) : st === "L" ? (
                                                    <Clock className="size-3.5" />
                                                ) : (
                                                    <X className="size-3.5" />
                                                )}
                                                <span>{statusLabel(st)}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ) : (
                            <p className="text-[13.5px] text-text-muted leading-relaxed">
                                No student scanned yet in this session. Start the camera or enter a Student ID to check in.
                            </p>
                        )}
                    </section>

                    {/* Finalize Section Roll Call — Mark Remaining Absent */}
                    {selectedClass && selectedSection && (
                        <section
                            aria-label="Finalize unscanned students"
                            className={`${SURFACE_CARD} p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5`}
                        >
                            <div className="min-w-0">
                                <h3 className="text-[15px] font-semibold text-foreground">
                                    Finish roll call
                                </h3>
                                <p className="text-[13px] text-text-secondary tabular-nums mt-0.5">
                                    {rosterQuery.isLoading
                                        ? "Loading section roster..."
                                        : sectionStats.enrolled === 0
                                          ? `No active students enrolled in ${scopeLabel || "this section"}.`
                                          : sectionStats.unmarked === 0
                                            ? `All ${sectionStats.enrolled} students in ${scopeLabel || "this section"} are marked.`
                                            : `${sectionStats.unmarked} ${sectionStats.unmarked === 1 ? "student has" : "students have"} not scanned in for ${scopeLabel || "this section"}.`}
                                </p>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                disabled={
                                    sectionStats.unmarked === 0 ||
                                    isFutureDate ||
                                    markingRemaining
                                }
                                onClick={() => setConfirmMarkAbsentOpen(true)}
                                className="h-11 sm:h-10 px-3.5 rounded-lg border-[var(--badge-error-border)] bg-card text-[var(--danger-text)] hover:bg-[var(--badge-error-bg)] font-semibold text-[13px] gap-1.5 shrink-0"
                            >
                                <UserX className="size-4" />
                                <span>Mark remaining absent</span>
                            </Button>
                        </section>
                    )}

                    {/* Session Scan History */}
                    <section
                        aria-label="Recent QR scans"
                        className={`${SURFACE_CARD} overflow-hidden`}
                    >
                        <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
                            <h3 className="text-[15px] font-semibold text-foreground">
                                Recent scans
                            </h3>
                            <span className="text-[12.5px] font-medium text-text-muted tabular-nums">
                                {recentScans.length}{" "}
                                {recentScans.length === 1 ? "student" : "students"}
                            </span>
                        </div>

                        {recentScans.length === 0 ? (
                            <div className="px-4 sm:px-5 py-6 text-center">
                                <p className="text-[13.5px] text-text-muted">
                                    Checked-in students will appear here in order.
                                </p>
                            </div>
                        ) : (
                            <ul
                                role="list"
                                className="divide-y divide-border max-h-[340px] overflow-y-auto thin-scrollbar"
                            >
                                {recentScans.map((entry) => {
                                    const isSelected =
                                        lastScan?.student.id === entry.student.id;
                                    return (
                                        <li key={entry.id}>
                                            <button
                                                type="button"
                                                onClick={() => setLastScan(entry)}
                                                className={cn(
                                                    "w-full text-left px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                                                    isSelected
                                                        ? "bg-[var(--primary-pale)]/60 dark:bg-[var(--accent)]/40"
                                                        : "hover:bg-[var(--primary-pale)]/35 dark:hover:bg-[var(--accent)]/25"
                                                )}
                                            >
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <span className="inline-flex h-8 min-w-[38px] px-1.5 items-center justify-center rounded-lg bg-surface-sunken border border-border text-xs font-semibold text-text-secondary tabular-nums shrink-0">
                                                        {entry.student.roll}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-[13.5px] font-semibold text-foreground truncate">
                                                            {entry.student.name}
                                                        </p>
                                                        <p className="text-xs text-text-muted tabular-nums truncate">
                                                            {entry.student.class_name} ·{" "}
                                                            {entry.student.section_name}
                                                            {entry.checkInTime
                                                                ? ` · ${formatDhakaTime12(entry.checkInTime)}`
                                                                : ""}
                                                        </p>
                                                    </div>
                                                </div>

                                                <span
                                                    className={cn(
                                                        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold shrink-0",
                                                        statusBadgeClass(entry.status)
                                                    )}
                                                >
                                                    {statusLabel(entry.status)}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>
                </div>
            </div>

            <ConfirmDialog
                open={confirmMarkAbsentOpen}
                onOpenChange={setConfirmMarkAbsentOpen}
                title="Mark remaining students absent?"
                description={`This will mark ${sectionStats.unmarked} unscanned ${
                    sectionStats.unmarked === 1 ? "student" : "students"
                } in ${scopeLabel || "this section"} as Absent for ${selectedIsoDate}. Students already marked Present, Late, or on approved leave will not be changed.`}
                confirmLabel="Mark remaining absent"
                cancelLabel="Cancel"
                variant="destructive"
                loading={markingRemaining}
                onConfirm={() => void handleMarkRemainingAbsent()}
            />
        </div>
    );
}

/**
 * Canonical Student ID Card QR & Attendance Status Helpers
 * Pure, runtime-safe utilities shared by ID card print templates,
 * QR scanner API routes, and client camera decoders.
 */

import { DHAKA_TIMEZONE } from "@/lib/date-utils";

export type QrAttendanceStatus = "P" | "L" | "A";
export type QrScanMode = "auto" | QrAttendanceStatus;

export type ParsedStudentQr =
    | { kind: "uuid"; uuid: string; raw: string }
    | { kind: "student_code"; code: string; raw: string };

const UUID_EXACT_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_EMBEDDED_RE =
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const STUDENT_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/;

export const DEFAULT_LATE_CUTOFF_TIME = "08:30";

/**
 * Builds the deterministic verification/attendance code embedded inside a Student ID Card QR.
 * `buildVerificationUrl()` turns this into `<origin>/verify/SID-<uuid>`, keeping printed
 * ID cards scannable both by the in-app attendance scanner and standard QR readers.
 */
export function buildStudentIdCardQrCode(studentUuid: string | null | undefined): string {
    const trimmed = (studentUuid || "").trim();
    if (!trimmed) return "";
    if (/^SID-/i.test(trimmed)) return trimmed;
    return `SID-${trimmed}`;
}

/**
 * Extracts a student identifier (UUID or institutional student_id code) from a scanned ID card QR payload
 * or manually typed/USB-scanned code.
 *
 * Accepted formats:
 * - Full verification URL: https://example.org/verify/SID-<uuid> or /verify/SID-<uuid>
 * - Prefixed token: SID-<uuid>, STU:<uuid>, STUDENT:<uuid>
 * - Raw UUID: <uuid>
 * - Verification URL with student_id: /verify/SID-<student_code> or /verify/<student_code>
 * - Direct student_id code: BMM-2026-0042, STU-001, etc.
 */
export function parseStudentIdCardQr(rawValue: string | null | undefined): ParsedStudentQr | null {
    const raw = (rawValue || "").trim();
    if (!raw || raw.length > 512) return null;

    let candidate = raw;

    // 1. Unwrap full HTTP(S) URLs or relative /verify/ paths
    if (/^https?:\/\//i.test(candidate)) {
        try {
            const url = new URL(candidate);
            const paramId =
                url.searchParams.get("student") ||
                url.searchParams.get("student_id") ||
                url.searchParams.get("sid") ||
                url.searchParams.get("code");
            if (paramId && paramId.trim()) {
                candidate = decodeURIComponent(paramId.trim());
            } else {
                const segments = url.pathname.split("/").filter(Boolean);
                const verifyIdx = segments.findIndex(
                    (seg) => seg.toLowerCase() === "verify" || seg.toLowerCase() === "students"
                );
                if (verifyIdx >= 0 && segments[verifyIdx + 1]) {
                    candidate = decodeURIComponent(segments[verifyIdx + 1]).trim();
                } else {
                    return null;
                }
            }
        } catch {
            return null;
        }
    } else if (candidate.startsWith("/verify/")) {
        const tail = (candidate.slice("/verify/".length).split(/[?#]/)[0] || "").replace(
            /\/+$/,
            ""
        );
        try {
            candidate = decodeURIComponent(tail).trim();
        } catch {
            candidate = tail.trim();
        }
    }

    if (!candidate) return null;

    // 2. Reject non-student document serial prefixes (receipts, marksheets, certificates, staff IDs, etc.)
    if (
        /^(RCP|SAL|ADM|MR|NOT|TEST|TC|CHAR|MERIT|MIG|EID|AFM|EXS|DTB|DCL|MFS|AFS|OVR|ATT)-/i.test(
            candidate
        )
    ) {
        return null;
    }

    // 3. Direct or prefixed UUID match (SID-<uuid>, STU:<uuid>, STUDENT:<uuid>, or bare <uuid>)
    const strippedPrefix = candidate.replace(/^(SID-|STU:|STUDENT:|ID:)/i, "").trim();
    if (UUID_EXACT_RE.test(strippedPrefix)) {
        return {
            kind: "uuid",
            uuid: strippedPrefix.toLowerCase(),
            raw,
        };
    }

    // Also allow embedded UUID when prefixed by SID-
    if (/^SID-/i.test(candidate)) {
        const embedded = candidate.match(UUID_EMBEDDED_RE);
        if (embedded) {
            return {
                kind: "uuid",
                uuid: embedded[0].toLowerCase(),
                raw,
            };
        }
    }

    // 4. Institutional student_id code fallback (e.g. "BMM-2026-0042" or "STU-001")
    // Reject random ephemeral legacy SID-YYYY-XXXXXXXX codes only if they match nothing in DB;
    // the API still looks up student_id cleanly.
    const codeCandidate = /^SID-/i.test(candidate)
        ? candidate.slice(4).trim()
        : candidate;
    if (codeCandidate && STUDENT_CODE_RE.test(codeCandidate)) {
        return {
            kind: "student_code",
            code: codeCandidate,
            raw,
        };
    }

    return null;
}

/**
 * Parses a 24-hour "HH:MM" string into minutes since midnight (0..1439).
 */
export function parseTimeToMinutes(timeStr: string | null | undefined): number | null {
    const trimmed = (timeStr || "").trim();
    const match = TIME_HHMM_RE.exec(trimmed);
    if (!match) return null;
    const hours = Number.parseInt(match[1], 10);
    const minutes = Number.parseInt(match[2], 10);
    return hours * 60 + minutes;
}

/**
 * Returns minutes since midnight (0..1439) in Asia/Dhaka timezone (UTC+6).
 */
export function getDhakaTimeMinutes(date: Date = new Date()): number {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: DHAKA_TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    });
    const parts = formatter.formatToParts(date);
    let hour = 0;
    let minute = 0;
    for (const part of parts) {
        if (part.type === "hour") hour = Number.parseInt(part.value, 10) % 24;
        else if (part.type === "minute") minute = Number.parseInt(part.value, 10);
    }
    return hour * 60 + minute;
}

/**
 * Formats a Date or ISO timestamp into a 12-hour Dhaka clock string (e.g. "08:14 AM").
 */
export function formatDhakaTime12(input: Date | string | null | undefined): string {
    if (!input) return "—";
    const parsed = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(parsed.getTime())) return "—";
    return new Intl.DateTimeFormat("en-US", {
        timeZone: DHAKA_TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    }).format(parsed);
}

/**
 * Resolves the attendance status to write for a QR scan.
 * - Explicit mode ("P" | "L" | "A") always records that exact status.
 * - "auto" mode records "L" when scanning for today and current Dhaka time is strictly past `lateAfterMinutes`,
 *   otherwise records "P".
 */
export function resolveQrAttendanceStatus(options: {
    mode: QrScanMode;
    attDate: string;
    todayDhaka: string;
    nowMinutesDhaka: number;
    lateAfterMinutes: number;
}): QrAttendanceStatus {
    const { mode, attDate, todayDhaka, nowMinutesDhaka, lateAfterMinutes } = options;
    if (mode === "P" || mode === "L" || mode === "A") {
        return mode;
    }
    if (attDate === todayDhaka && nowMinutesDhaka > lateAfterMinutes) {
        return "L";
    }
    return "P";
}

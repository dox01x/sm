"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { Student } from "@/lib/database.types";
import MarkInputCell from "./mark-input-cell";

function useIsDesktopViewport(): boolean {
    const [isDesktop, setIsDesktop] = useState(true);

    useEffect(() => {
        const mq = window.matchMedia("(min-width: 768px)");
        const update = () => setIsDesktop(mq.matches);
        update();
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, []);

    return isDesktop;
}

/** Shape of a single student's marks data */
export interface MarkEntryData {
    student_id: string;
    marks: string;
    theory: string;
    mcq: string;
    practical: string;
    existing_id?: string;
}

interface MarksTableProps {
    students: Student[];
    markEntries: Record<string, MarkEntryData>;
    /** Whether we're in detailed mode (theory/mcq/practical breakdown) */
    useDetailed: boolean;
    showTheory: boolean;
    showMcq: boolean;
    showPractical: boolean;
    /** Maximum mark values */
    effectiveFullMarks: number;
    maxTheory: number;
    maxMcq: number;
    maxPractical: number;
    /** Callback when a cell value is committed (on blur or arrow navigation) */
    onCellCommit: (studentId: string, field: "marks" | "theory" | "mcq" | "practical", value: string) => void;
    /** Optional spreadsheet multi-cell paste handler */
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
}

/**
 * Column index mapping for keyboard navigation.
 * Maps field names to sequential column indices.
 */
function buildColumnMap(
    useDetailed: boolean,
    showTheory: boolean,
    showMcq: boolean,
    showPractical: boolean,
): Record<string, number> {
    if (!useDetailed) return { marks: 0 };
    const map: Record<string, number> = {};
    let idx = 0;
    if (showTheory) map.theory = idx++;
    if (showMcq) map.mcq = idx++;
    if (showPractical) map.practical = idx++;
    return map;
}

/**
 * Memoized table row to avoid re-rendering all rows when a single cell changes.
 * Each row creates its own commit callbacks.
 */
const MarksTableRow = React.memo(function MarksTableRow({
    student,
    rowIndex,
    entry,
    useDetailed,
    showTheory,
    showMcq,
    showPractical,
    effectiveFullMarks,
    maxTheory,
    maxMcq,
    maxPractical,
    columnMap,
    totalRows,
    onCellCommit,
    onGridPaste,
}: {
    student: Student;
    rowIndex: number;
    entry: MarkEntryData;
    useDetailed: boolean;
    showTheory: boolean;
    showMcq: boolean;
    showPractical: boolean;
    effectiveFullMarks: number;
    maxTheory: number;
    maxMcq: number;
    maxPractical: number;
    columnMap: Record<string, number>;
    totalRows: number;
    onCellCommit: (studentId: string, field: "marks" | "theory" | "mcq" | "practical", value: string) => void;
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
}) {
    const handleCommitMarks = useCallback(
        (val: string) => onCellCommit(student.id, "marks", val),
        [student.id, onCellCommit]
    );
    const handleCommitTheory = useCallback(
        (val: string) => onCellCommit(student.id, "theory", val),
        [student.id, onCellCommit]
    );
    const handleCommitMcq = useCallback(
        (val: string) => onCellCommit(student.id, "mcq", val),
        [student.id, onCellCommit]
    );
    const handleCommitPractical = useCallback(
        (val: string) => onCellCommit(student.id, "practical", val),
        [student.id, onCellCommit]
    );

    const detailedTotal = useDetailed
        ? (parseFloat(entry.theory) || 0) +
        (showMcq ? (parseFloat(entry.mcq) || 0) : 0) +
        (showPractical ? (parseFloat(entry.practical) || 0) : 0)
        : 0;

    const isEven = rowIndex % 2 === 0;

    return (
        <tr
            className={`group border-b border-border/60 transition-colors ${isEven ? "bg-card" : "bg-muted/15"
                } hover:bg-[var(--surface-hover)]`}
        >
            {/* Roll */}
            <td className="sticky left-0 z-10 bg-card group-hover:bg-[var(--surface-hover)] px-2.5 sm:px-3 py-2 font-mono text-xs text-muted-foreground group-hover:text-primary transition-colors w-14 sm:w-16 text-center border-r border-border/60 tabular-nums">
                {student.roll}
            </td>

            {/* Name (un-stuck below 640px so 375px viewports have generous room for numeric mark inputs) */}
            <td className="sm:sticky sm:left-[64px] sm:z-10 bg-card group-hover:bg-[var(--surface-hover)] px-3 py-2 text-[13px] font-medium text-foreground group-hover:text-primary transition-colors whitespace-nowrap border-r border-border/60 max-w-[140px] sm:max-w-[160px] truncate">
                {student.name}
            </td>

            {/* Simple mode: single marks column */}
            {!useDetailed && (
                <td className="p-1.5 min-w-[96px] w-28">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.marks}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.marks}
                        totalRows={totalRows}
                        maxMarks={effectiveFullMarks}
                        initialValue={entry.marks}
                        onValueCommit={handleCommitMarks}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: theory */}
            {showTheory && (
                <td className="p-1.5 min-w-[84px] w-24">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.theory}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.theory}
                        totalRows={totalRows}
                        maxMarks={maxTheory}
                        initialValue={entry.theory}
                        onValueCommit={handleCommitTheory}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: mcq */}
            {showMcq && (
                <td className="p-1.5 min-w-[84px] w-24">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.mcq}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.mcq}
                        totalRows={totalRows}
                        maxMarks={maxMcq}
                        initialValue={entry.mcq}
                        onValueCommit={handleCommitMcq}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: practical */}
            {showPractical && (
                <td className="p-1.5 min-w-[84px] w-24">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.practical}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.practical}
                        totalRows={totalRows}
                        maxMarks={maxPractical}
                        initialValue={entry.practical}
                        onValueCommit={handleCommitPractical}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: computed total */}
            {useDetailed && (
                <td className="p-2 text-center w-20">
                    <span
                        className={`font-mono text-xs font-semibold tabular-nums ${detailedTotal > effectiveFullMarks
                            ? "text-destructive"
                            : detailedTotal > 0
                                ? "text-foreground"
                                : "text-muted-foreground"
                            }`}
                    >
                        {detailedTotal || "—"}
                    </span>
                </td>
            )}
        </tr>
    );
});

const MarksMobileCard = React.memo(function MarksMobileCard({
    student,
    rowIndex,
    entry,
    useDetailed,
    showTheory,
    showMcq,
    showPractical,
    effectiveFullMarks,
    maxTheory,
    maxMcq,
    maxPractical,
    columnMap,
    totalRows,
    onCellCommit,
    onGridPaste,
}: {
    student: Student;
    rowIndex: number;
    entry: MarkEntryData;
    useDetailed: boolean;
    showTheory: boolean;
    showMcq: boolean;
    showPractical: boolean;
    effectiveFullMarks: number;
    maxTheory: number;
    maxMcq: number;
    maxPractical: number;
    columnMap: Record<string, number>;
    totalRows: number;
    onCellCommit: (studentId: string, field: "marks" | "theory" | "mcq" | "practical", value: string) => void;
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
}) {
    const handleCommitMarks = useCallback(
        (val: string) => onCellCommit(student.id, "marks", val),
        [student.id, onCellCommit]
    );
    const handleCommitTheory = useCallback(
        (val: string) => onCellCommit(student.id, "theory", val),
        [student.id, onCellCommit]
    );
    const handleCommitMcq = useCallback(
        (val: string) => onCellCommit(student.id, "mcq", val),
        [student.id, onCellCommit]
    );
    const handleCommitPractical = useCallback(
        (val: string) => onCellCommit(student.id, "practical", val),
        [student.id, onCellCommit]
    );

    const detailedTotal = useDetailed
        ? (parseFloat(entry.theory) || 0) +
          (showMcq ? parseFloat(entry.mcq) || 0 : 0) +
          (showPractical ? parseFloat(entry.practical) || 0 : 0)
        : parseFloat(entry.marks) || 0;

    return (
        <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex h-7 min-w-[34px] px-1.5 items-center justify-center rounded-md bg-muted font-mono text-xs font-semibold text-muted-foreground shrink-0 tabular-nums">
                        {student.roll}
                    </span>
                    <p className="text-sm font-semibold text-foreground truncate">
                        {student.name}
                    </p>
                </div>
                <span
                    className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        detailedTotal > effectiveFullMarks
                            ? "bg-danger-soft text-danger-text"
                            : detailedTotal > 0
                              ? "bg-[var(--primary-tint)] text-primary"
                              : "bg-muted text-muted-foreground"
                    }`}
                >
                    {detailedTotal > 0 ? `${detailedTotal} / ${effectiveFullMarks}` : "—"}
                </span>
            </div>

            {!useDetailed ? (
                <div className="space-y-1">
                    <span className="block text-[11px] font-medium text-text-muted">
                        Marks (Max {effectiveFullMarks})
                    </span>
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.marks}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.marks}
                        totalRows={totalRows}
                        maxMarks={effectiveFullMarks}
                        initialValue={entry.marks}
                        onValueCommit={handleCommitMarks}
                        onGridPaste={onGridPaste}
                    />
                </div>
            ) : (
                <div className="grid grid-cols-3 gap-2">
                    {showTheory && (
                        <div className="space-y-1">
                            <span className="block text-[11px] font-medium text-text-muted text-center">
                                Theory ({maxTheory})
                            </span>
                            <MarkInputCell
                                inputId={`mark-input-${rowIndex}-${columnMap.theory}`}
                                rowIndex={rowIndex}
                                colIndex={columnMap.theory}
                                totalRows={totalRows}
                                maxMarks={maxTheory}
                                initialValue={entry.theory}
                                onValueCommit={handleCommitTheory}
                                onGridPaste={onGridPaste}
                            />
                        </div>
                    )}
                    {showMcq && (
                        <div className="space-y-1">
                            <span className="block text-[11px] font-medium text-text-muted text-center">
                                MCQ ({maxMcq})
                            </span>
                            <MarkInputCell
                                inputId={`mark-input-${rowIndex}-${columnMap.mcq}`}
                                rowIndex={rowIndex}
                                colIndex={columnMap.mcq}
                                totalRows={totalRows}
                                maxMarks={maxMcq}
                                initialValue={entry.mcq}
                                onValueCommit={handleCommitMcq}
                                onGridPaste={onGridPaste}
                            />
                        </div>
                    )}
                    {showPractical && (
                        <div className="space-y-1">
                            <span className="block text-[11px] font-medium text-text-muted text-center">
                                Prac ({maxPractical})
                            </span>
                            <MarkInputCell
                                inputId={`mark-input-${rowIndex}-${columnMap.practical}`}
                                rowIndex={rowIndex}
                                colIndex={columnMap.practical}
                                totalRows={totalRows}
                                maxMarks={maxPractical}
                                initialValue={entry.practical}
                                onValueCommit={handleCommitPractical}
                                onGridPaste={onGridPaste}
                            />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
});

/**
 * The marks entry table with:
 * - Sticky header for scrolling with many students
 * - Fixed column widths for visual stability
 * - Mobile card stack on <768px viewports (single-branch render avoids duplicate IDs)
 * - Each row is memoized independently
 * - Each cell manages its own local state (zero cross-cell re-renders)
 */
const MarksTable = React.memo(function MarksTable({
    students,
    markEntries,
    useDetailed,
    showTheory,
    showMcq,
    showPractical,
    effectiveFullMarks,
    maxTheory,
    maxMcq,
    maxPractical,
    onCellCommit,
    onGridPaste,
}: MarksTableProps) {
    const isDesktop = useIsDesktopViewport();
    const columnMap = useMemo(
        () => buildColumnMap(useDetailed, showTheory, showMcq, showPractical),
        [useDetailed, showTheory, showMcq, showPractical]
    );

    if (!isDesktop) {
        return (
            <div className="p-3 space-y-2.5">
                {students.map((student, idx) => {
                    const entry = markEntries[student.id];
                    if (!entry) return null;
                    return (
                        <MarksMobileCard
                            key={student.id}
                            student={student}
                            rowIndex={idx}
                            entry={entry}
                            useDetailed={useDetailed}
                            showTheory={showTheory}
                            showMcq={showMcq}
                            showPractical={showPractical}
                            effectiveFullMarks={effectiveFullMarks}
                            maxTheory={maxTheory}
                            maxMcq={maxMcq}
                            maxPractical={maxPractical}
                            columnMap={columnMap}
                            totalRows={students.length}
                            onCellCommit={onCellCommit}
                            onGridPaste={onGridPaste}
                        />
                    );
                })}
            </div>
        );
    }

    return (
        <div className="overflow-x-auto max-h-[calc(100vh-320px)] overflow-y-auto relative">
            <table className="w-full text-sm border-collapse">
                {/* ── Sticky Header ── */}
                <thead className="sticky top-0 z-20 bg-muted border-b border-border">
                    <tr>
                        <th className="sticky left-0 z-30 bg-muted text-center px-2.5 sm:px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-14 sm:w-16 border-r border-border">
                            Roll
                        </th>
                        <th className="sm:sticky sm:left-[64px] sm:z-30 bg-muted text-left px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider whitespace-nowrap border-r border-border">
                            Name
                        </th>
                        {!useDetailed && (
                            <th className="text-center px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-28">
                                Marks{" "}
                                <span className="ml-1 text-[10px] font-mono text-muted-foreground font-normal">
                                    ({effectiveFullMarks})
                                </span>
                            </th>
                        )}
                        {showTheory && (
                            <th className="text-center px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-24">
                                Theory{" "}
                                <span className="ml-1 text-[10px] font-mono text-muted-foreground font-normal">
                                    ({maxTheory})
                                </span>
                            </th>
                        )}
                        {showMcq && (
                            <th className="text-center px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-24">
                                MCQ{" "}
                                <span className="ml-1 text-[10px] font-mono text-muted-foreground font-normal">
                                    ({maxMcq})
                                </span>
                            </th>
                        )}
                        {showPractical && (
                            <th className="text-center px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-24">
                                Practical{" "}
                                <span className="ml-1 text-[10px] font-mono text-muted-foreground font-normal">
                                    ({maxPractical})
                                </span>
                            </th>
                        )}
                        {useDetailed && (
                            <th className="text-center px-3 py-2.5 font-semibold text-[11px] text-muted-foreground uppercase tracking-wider w-20">
                                Total
                            </th>
                        )}
                    </tr>
                </thead>

                {/* ── Body ── */}
                <tbody>
                    {students.map((student, idx) => {
                        const entry = markEntries[student.id];
                        if (!entry) return null;

                        return (
                            <MarksTableRow
                                key={student.id}
                                student={student}
                                rowIndex={idx}
                                entry={entry}
                                useDetailed={useDetailed}
                                showTheory={showTheory}
                                showMcq={showMcq}
                                showPractical={showPractical}
                                effectiveFullMarks={effectiveFullMarks}
                                maxTheory={maxTheory}
                                maxMcq={maxMcq}
                                maxPractical={maxPractical}
                                columnMap={columnMap}
                                totalRows={students.length}
                                onCellCommit={onCellCommit}
                                onGridPaste={onGridPaste}
                            />
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
});

MarksTable.displayName = "MarksTable";

export default MarksTable;

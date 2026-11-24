"use client";

import React, { useCallback, useMemo } from "react";
import type { Student } from "@/lib/database.types";
import MarkInputCell from "./mark-input-cell";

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

/**
 * The marks entry table with:
 * - Sticky header for scrolling with many students
 * - Fixed column widths for visual stability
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
}: MarksTableProps) {
    const columnMap = useMemo(
        () => buildColumnMap(useDetailed, showTheory, showMcq, showPractical),
        [useDetailed, showTheory, showMcq, showPractical]
    );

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

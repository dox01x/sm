"use client";

import React, { useCallback, useMemo } from "react";
import type { Student } from "@/lib/database.types";
import { formatTwoDecimals, roundToTwoDecimals } from "@/lib/academic-calculator";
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

const STICKY_CELL_TINT =
    "group-hover:[background-image:linear-gradient(var(--primary-pale),var(--primary-pale))] group-focus-within:[background-image:linear-gradient(var(--primary-pale),var(--primary-pale))]";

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

    const hasAnyDetailedInput = useDetailed && (
        (showTheory && entry.theory.trim() !== "") ||
        (showMcq && entry.mcq.trim() !== "") ||
        (showPractical && entry.practical.trim() !== "")
    );
    const detailedTotal = useDetailed
        ? roundToTwoDecimals(
              (showTheory ? (parseFloat(entry.theory) || 0) : 0) +
              (showMcq ? (parseFloat(entry.mcq) || 0) : 0) +
              (showPractical ? (parseFloat(entry.practical) || 0) : 0)
          )
        : 0;

    const isEven = rowIndex % 2 === 0;
    const rowBg = isEven ? "bg-card" : "bg-background";

    return (
        <tr
            className={`group border-b border-border transition-colors ${rowBg} ${STICKY_CELL_TINT}`}
        >
            {/* Roll (frozen on all viewports) */}
            <td
                className={`sticky left-0 z-10 ${rowBg} ${STICKY_CELL_TINT} group-focus-within:shadow-[inset_3px_0_0_var(--primary)] group-hover:text-primary group-focus-within:text-primary font-mono text-xs text-text-muted text-center border-r border-border tabular-nums transition-colors ${
                    useDetailed
                        ? "w-11 min-w-[44px] sm:w-16 sm:min-w-[64px] px-1.5 sm:px-3"
                        : "w-12 min-w-[48px] sm:w-16 sm:min-w-[64px] px-2 sm:px-3"
                }`}
            >
                {student.roll}
            </td>

            {/* Name (frozen beside Roll in detailed mode; fluid in simple mode) */}
            <td
                className={`${
                    useDetailed
                        ? `sticky left-11 sm:left-16 z-10 ${rowBg} ${STICKY_CELL_TINT} w-[108px] min-w-[108px] max-w-[108px] min-[390px]:w-[120px] min-[390px]:min-w-[120px] min-[390px]:max-w-[120px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[240px] lg:w-auto lg:max-w-none px-2 sm:px-3.5 border-r border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)]`
                        : "w-full min-w-[132px] px-2.5 sm:px-3.5 border-r border-border"
                } py-0 text-left text-[13px] sm:text-sm font-medium text-foreground group-hover:text-primary group-focus-within:text-primary whitespace-nowrap transition-colors`}
            >
                <span
                    className={`block truncate ${
                        useDetailed ? "" : "max-w-[200px] sm:max-w-none"
                    }`}
                    title={student.name}
                >
                    {student.name}
                </span>
            </td>

            {/* Simple mode: single marks column */}
            {!useDetailed && (
                <td className="p-0 w-[104px] min-w-[104px] sm:w-32 sm:min-w-[128px] border-r border-border last:border-r-0">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.marks}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.marks}
                        totalRows={totalRows}
                        maxMarks={effectiveFullMarks}
                        initialValue={entry.marks}
                        ariaLabel={`${student.name}, Roll ${student.roll}, Marks (max ${effectiveFullMarks})`}
                        onValueCommit={handleCommitMarks}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: theory */}
            {showTheory && (
                <td className="p-0 w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.theory}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.theory}
                        totalRows={totalRows}
                        maxMarks={maxTheory}
                        initialValue={entry.theory}
                        ariaLabel={`${student.name}, Roll ${student.roll}, Theory (max ${maxTheory})`}
                        onValueCommit={handleCommitTheory}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: mcq */}
            {showMcq && (
                <td className="p-0 w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.mcq}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.mcq}
                        totalRows={totalRows}
                        maxMarks={maxMcq}
                        initialValue={entry.mcq}
                        ariaLabel={`${student.name}, Roll ${student.roll}, MCQ (max ${maxMcq})`}
                        onValueCommit={handleCommitMcq}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: practical */}
            {showPractical && (
                <td className="p-0 w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${columnMap.practical}`}
                        rowIndex={rowIndex}
                        colIndex={columnMap.practical}
                        totalRows={totalRows}
                        maxMarks={maxPractical}
                        initialValue={entry.practical}
                        ariaLabel={`${student.name}, Roll ${student.roll}, Practical (max ${maxPractical})`}
                        onValueCommit={handleCommitPractical}
                        onGridPaste={onGridPaste}
                    />
                </td>
            )}

            {/* Detailed mode: computed total */}
            {useDetailed && (
                <td className="px-2 py-0 text-center w-[64px] min-w-[64px] sm:w-24 sm:min-w-[84px] border-r border-border last:border-r-0">
                    <span
                        className={`font-mono text-[13px] font-semibold tabular-nums ${
                            detailedTotal > effectiveFullMarks + 0.005
                                ? "text-destructive"
                                : hasAnyDetailedInput
                                  ? "text-foreground"
                                  : "text-text-disabled"
                        }`}
                    >
                        {hasAnyDetailedInput ? formatTwoDecimals(detailedTotal) : "—"}
                    </span>
                </td>
            )}
        </tr>
    );
});

/**
 * Unified Excel-like marks entry table across mobile and desktop:
 * - Bounded scroll container isolates horizontal scrolling inside the card (0px page overflow)
 * - Sticky header with solid opaque surface-sunken background
 * - Frozen Roll column (and frozen Name column in detailed mode) with opaque backgrounds
 * - Excel-like gridlines, flush 44px mobile touch-target cells, and live detailed totals
 * - Each row is memoized independently and each cell manages its own local state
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
    const columnMap = useMemo(
        () => buildColumnMap(useDetailed, showTheory, showMcq, showPractical),
        [useDetailed, showTheory, showMcq, showPractical]
    );

    return (
        <div className="relative w-full max-w-full overflow-auto max-h-[70dvh] sm:max-h-[calc(100vh-15rem)] thin-scrollbar overscroll-x-contain">
            <table className="w-full text-sm border-collapse">
                {/* ── Sticky Header ── */}
                <thead className="sticky top-0 z-20 bg-surface-sunken border-b border-border-strong/50">
                    <tr>
                        <th
                            className={`sticky left-0 z-30 bg-surface-sunken text-center py-2.5 font-semibold text-[13px] text-text-secondary border-r border-border ${
                                useDetailed
                                    ? "w-11 min-w-[44px] sm:w-16 sm:min-w-[64px] px-1.5 sm:px-3"
                                    : "w-12 min-w-[48px] sm:w-16 sm:min-w-[64px] px-2 sm:px-3"
                            }`}
                        >
                            Roll
                        </th>
                        <th
                            className={`${
                                useDetailed
                                    ? "sticky left-11 sm:left-16 z-30 bg-surface-sunken w-[108px] min-w-[108px] max-w-[108px] min-[390px]:w-[120px] min-[390px]:min-w-[120px] min-[390px]:max-w-[120px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[240px] lg:w-auto lg:max-w-none px-2 sm:px-3.5 border-r border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)]"
                                    : "w-full min-w-[132px] px-2.5 sm:px-3.5 border-r border-border"
                            } text-left py-2.5 font-semibold text-[13px] text-text-secondary whitespace-nowrap`}
                        >
                            Name
                        </th>
                        {!useDetailed && (
                            <th className="text-center px-2 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[104px] min-w-[104px] sm:w-32 sm:min-w-[128px] border-r border-border last:border-r-0 whitespace-nowrap">
                                Marks{" "}
                                <span className="ml-1 text-xs font-mono text-text-muted font-normal tabular-nums">
                                    ({formatTwoDecimals(effectiveFullMarks)})
                                </span>
                            </th>
                        )}
                        {showTheory && (
                            <th className="text-center px-1.5 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0 whitespace-nowrap">
                                Theory
                                <span className="block sm:inline sm:ml-1 font-mono text-xs font-normal text-text-muted tabular-nums">
                                    ({formatTwoDecimals(maxTheory)})
                                </span>
                            </th>
                        )}
                        {showMcq && (
                            <th className="text-center px-1.5 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0 whitespace-nowrap">
                                MCQ
                                <span className="block sm:inline sm:ml-1 font-mono text-xs font-normal text-text-muted tabular-nums">
                                    ({formatTwoDecimals(maxMcq)})
                                </span>
                            </th>
                        )}
                        {showPractical && (
                            <th className="text-center px-1.5 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[78px] min-w-[78px] sm:w-28 sm:min-w-[104px] border-r border-border last:border-r-0 whitespace-nowrap">
                                Practical
                                <span className="block sm:inline sm:ml-1 font-mono text-xs font-normal text-text-muted tabular-nums">
                                    ({formatTwoDecimals(maxPractical)})
                                </span>
                            </th>
                        )}
                        {useDetailed && (
                            <th className="text-center px-1.5 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[64px] min-w-[64px] sm:w-24 sm:min-w-[84px] border-r border-border last:border-r-0 whitespace-nowrap">
                                Total
                                <span className="block sm:inline sm:ml-1 font-mono text-xs font-normal text-text-muted tabular-nums">
                                    ({formatTwoDecimals(effectiveFullMarks)})
                                </span>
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

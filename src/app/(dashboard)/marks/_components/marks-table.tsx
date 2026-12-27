"use client";

import React, { useCallback, useMemo, useState } from "react";
import type { Student } from "@/lib/database.types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Undo2, Redo2, X } from "lucide-react";
import MarkInputCell from "./mark-input-cell";
import {
    buildEditableColumns,
    computeRowResult,
    computeSheetSummary,
    formatSheetMark,
    getGradeBadgeVariant,
    type EditableColumnDef,
    type MarkCellField,
    type MarkEntryData,
    type MarksSheetCalcConfig,
} from "./marks-sheet-utils";

export type { MarkEntryData, MarkCellField, MarksSheetCalcConfig };

interface MarksTableProps {
    students: Student[];
    markEntries: Record<string, MarkEntryData>;
    calcConfig: MarksSheetCalcConfig;
    /** Label for the MCT exam column group (e.g., "1st MCT") */
    mctExamLabel?: string;
    /** Label for the primary exam column group (e.g., "1st Semester") */
    primaryExamLabel?: string;
    /** Callback when a cell value is committed (on blur or navigation) */
    onCellCommit: (studentId: string, field: MarkCellField, value: string) => void;
    /** Spreadsheet multi-cell paste handler scoped to the currently visible student rows */
    onGridPaste?: (
        visibleStudentIds: string[],
        startRow: number,
        startCol: number,
        matrix: string[][]
    ) => void;
    /** Excel Ctrl+D fill-down handler */
    onFillDown?: (targetStudentId: string, sourceStudentId: string, field: MarkCellField) => void;
    /** Sheet-level undo / redo */
    canUndo?: boolean;
    canRedo?: boolean;
    onUndo?: () => void;
    onRedo?: () => void;
    /** Locks all cells when exam is published */
    readOnly?: boolean;
    /** Per-student exam attendance map ("present" | "absent" | "expelled") */
    attendanceByStudent?: Record<string, "present" | "absent" | "expelled">;
    /** Cycles student exam attendance status */
    onToggleAttendance?: (studentId: string) => void;
}

const STICKY_CELL_TINT =
    "group-hover:[background-image:linear-gradient(var(--primary-pale),var(--primary-pale))] group-focus-within:[background-image:linear-gradient(var(--primary-pale),var(--primary-pale))]";

const RESULT_CELL_BG = "bg-surface-sunken/35 dark:bg-surface-sunken/25";

const MarksTableRow = React.memo(function MarksTableRow({
    student,
    rowIndex,
    entry,
    calcConfig,
    editableCols,
    showSemSubtotal,
    showTotalCol,
    totalRows,
    onCellCommit,
    onGridPaste,
    onCellFocus,
    onFillDownAtRow,
    onUndo,
    onRedo,
    readOnly = false,
    attendanceStatus = "present",
    onToggleAttendance,
}: {
    student: Student;
    rowIndex: number;
    entry: MarkEntryData;
    calcConfig: MarksSheetCalcConfig;
    editableCols: EditableColumnDef[];
    showSemSubtotal: boolean;
    showTotalCol: boolean;
    totalRows: number;
    onCellCommit: (studentId: string, field: MarkCellField, value: string) => void;
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
    onCellFocus: (rowIndex: number, colIndex: number) => void;
    onFillDownAtRow: (rowIndex: number, colIndex: number) => void;
    onUndo?: () => void;
    onRedo?: () => void;
    readOnly?: boolean;
    attendanceStatus?: "present" | "absent" | "expelled";
    onToggleAttendance?: (studentId: string) => void;
}) {
    const handleCommitMct = useCallback(
        (val: string) => onCellCommit(student.id, "mct", val),
        [student.id, onCellCommit]
    );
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

    const colIndexByField = useMemo(() => {
        const map: Partial<Record<MarkCellField, number>> = {};
        editableCols.forEach((col, i) => {
            map[col.field] = i;
        });
        return map;
    }, [editableCols]);

    const computed = useMemo(
        () => computeRowResult(entry, calcConfig),
        [entry, calcConfig]
    );

    const totalCols = editableCols.length;
    const isEven = rowIndex % 2 === 0;
    const rowBg = isEven ? "bg-card" : "bg-background";
    const hasWideGrid = calcConfig.isCombinedMode || calcConfig.useDetailed;
    const isNotPresent = attendanceStatus === "absent" || attendanceStatus === "expelled";
    const mctCellDisabled = readOnly || !calcConfig.isCombinedMode || calcConfig.mctMaxMarks <= 0;
    const cellDisabled = readOnly || isNotPresent;
    const cellPlaceholder =
        attendanceStatus === "absent"
            ? "AB"
            : attendanceStatus === "expelled"
              ? "EX"
              : "â€”";

    return (
        <tr
            className={`group border-b border-border transition-colors ${rowBg} ${STICKY_CELL_TINT}`}
        >
            {/* Roll (frozen left on all viewports, fixed max-w prevents overlap with Name) */}
            <td
                className={`sticky left-0 z-10 ${rowBg} ${STICKY_CELL_TINT} group-hover:text-primary group-focus-within:text-primary group-focus-within:font-semibold font-mono text-xs text-text-muted text-center border-r border-border tabular-nums transition-colors w-12 min-w-[48px] max-w-[48px] sm:w-16 sm:min-w-[64px] sm:max-w-[64px] px-1.5 sm:px-2.5`}
            >
                <span className="block truncate" title={String(student.roll ?? "")}>
                    {student.roll}
                </span>
            </td>

            {/* Student Name (frozen beside Roll at exact left-12 / sm:left-16 offset) */}
            <td
                className={`sticky left-12 sm:left-16 ${
                    hasWideGrid
                        ? "w-[116px] min-w-[116px] max-w-[116px] min-[390px]:w-[128px] min-[390px]:min-w-[128px] min-[390px]:max-w-[128px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[240px] lg:w-auto lg:max-w-none px-2 sm:px-3.5"
                        : "w-[140px] min-w-[140px] sm:w-full sm:min-w-[180px] px-2.5 sm:px-3.5"
                } z-10 ${rowBg} ${STICKY_CELL_TINT} border-r border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)] py-0 text-left text-[13px] sm:text-sm font-medium text-foreground group-hover:text-primary group-focus-within:text-primary whitespace-nowrap transition-colors`}
            >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="block truncate" title={student.name}>
                        {student.name}
                    </span>
                    {onToggleAttendance && (
                        <button
                            type="button"
                            disabled={readOnly}
                            onClick={() => onToggleAttendance(student.id)}
                            title={
                                attendanceStatus === "absent"
                                    ? "Marked Absent (AB) â€” click to mark Expelled"
                                    : attendanceStatus === "expelled"
                                      ? "Marked Expelled (EX) â€” click to mark Present"
                                      : "Mark student Absent (AB)"
                            }
                            aria-label={`${student.name} exam status: ${attendanceStatus}. Click to cycle status.`}
                            className={`shrink-0 inline-flex items-center justify-center rounded-md px-2 min-h-8 min-w-8 sm:min-h-6 sm:min-w-6 sm:px-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                                attendanceStatus === "absent"
                                    ? "bg-[var(--warning-bg)] text-[var(--warning-text)] border border-[var(--warning-border)]"
                                    : attendanceStatus === "expelled"
                                      ? "bg-destructive/15 text-destructive border border-destructive/30"
                                      : "text-text-muted opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-surface-hover hover:text-foreground border border-border/60 sm:border-transparent hover:border-border"
                            }`}
                        >
                            {attendanceStatus === "absent"
                                ? "AB"
                                : attendanceStatus === "expelled"
                                  ? "EX"
                                  : "AB"}
                        </button>
                    )}
                </div>
            </td>

            {/* MCT column (combined mode â€” only rendered when subject has MCT configured) */}
            {calcConfig.isCombinedMode && calcConfig.mctMaxMarks > 0 && colIndexByField.mct !== undefined && (
                <td className="p-0 w-[82px] min-w-[82px] sm:w-26 sm:min-w-[100px] border-r border-border">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${colIndexByField.mct}`}
                        rowIndex={rowIndex}
                        colIndex={colIndexByField.mct}
                        totalRows={totalRows}
                        totalCols={totalCols}
                        maxMarks={calcConfig.mctMaxMarks}
                        initialValue={entry.mct}
                        ariaLabel={`${student.name}, Roll ${student.roll}, MCT (max ${calcConfig.mctMaxMarks})`}
                        disabled={mctCellDisabled}
                        placeholder="â€”"
                        onValueCommit={handleCommitMct}
                        onGridPaste={onGridPaste}
                        onCellFocus={onCellFocus}
                        onFillDown={onFillDownAtRow}
                        onUndo={onUndo}
                        onRedo={onRedo}
                    />
                </td>
            )}

            {/* Simple Semester / Marks column */}
            {!calcConfig.useDetailed && colIndexByField.marks !== undefined && (
                <td className="p-0 w-[88px] min-w-[88px] sm:w-28 sm:min-w-[112px] border-r border-border">
                    <MarkInputCell
                        inputId={`mark-input-${rowIndex}-${colIndexByField.marks}`}
                        rowIndex={rowIndex}
                        colIndex={colIndexByField.marks}
                        totalRows={totalRows}
                        totalCols={totalCols}
                        maxMarks={calcConfig.primaryMaxMarks}
                        initialValue={entry.marks}
                        ariaLabel={`${student.name}, Roll ${student.roll}, ${calcConfig.isCombinedMode ? "Semester" : "Marks"} (max ${calcConfig.primaryMaxMarks})`}
                        disabled={cellDisabled}
                        placeholder={cellPlaceholder}
                        onValueCommit={handleCommitMarks}
                        onGridPaste={onGridPaste}
                        onCellFocus={onCellFocus}
                        onFillDown={onFillDownAtRow}
                        onUndo={onUndo}
                        onRedo={onRedo}
                    />
                </td>
            )}

            {/* Detailed Semester: Theory */}
            {calcConfig.useDetailed &&
                calcConfig.showTheory &&
                colIndexByField.theory !== undefined && (
                    <td className="p-0 w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border">
                        <MarkInputCell
                            inputId={`mark-input-${rowIndex}-${colIndexByField.theory}`}
                            rowIndex={rowIndex}
                            colIndex={colIndexByField.theory}
                            totalRows={totalRows}
                            totalCols={totalCols}
                            maxMarks={calcConfig.maxTheory}
                            initialValue={entry.theory}
                            ariaLabel={`${student.name}, Roll ${student.roll}, Theory (max ${calcConfig.maxTheory})`}
                            disabled={cellDisabled}
                            placeholder={cellPlaceholder}
                            onValueCommit={handleCommitTheory}
                            onGridPaste={onGridPaste}
                            onCellFocus={onCellFocus}
                            onFillDown={onFillDownAtRow}
                            onUndo={onUndo}
                            onRedo={onRedo}
                        />
                    </td>
                )}

            {/* Detailed Semester: MCQ */}
            {calcConfig.useDetailed &&
                calcConfig.showMcq &&
                colIndexByField.mcq !== undefined && (
                    <td className="p-0 w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border">
                        <MarkInputCell
                            inputId={`mark-input-${rowIndex}-${colIndexByField.mcq}`}
                            rowIndex={rowIndex}
                            colIndex={colIndexByField.mcq}
                            totalRows={totalRows}
                            totalCols={totalCols}
                            maxMarks={calcConfig.maxMcq}
                            initialValue={entry.mcq}
                            ariaLabel={`${student.name}, Roll ${student.roll}, MCQ (max ${calcConfig.maxMcq})`}
                            disabled={cellDisabled}
                            placeholder={cellPlaceholder}
                            onValueCommit={handleCommitMcq}
                            onGridPaste={onGridPaste}
                            onCellFocus={onCellFocus}
                            onFillDown={onFillDownAtRow}
                            onUndo={onUndo}
                            onRedo={onRedo}
                        />
                    </td>
                )}

            {/* Detailed Semester: Practical */}
            {calcConfig.useDetailed &&
                calcConfig.showPractical &&
                colIndexByField.practical !== undefined && (
                    <td className="p-0 w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border">
                        <MarkInputCell
                            inputId={`mark-input-${rowIndex}-${colIndexByField.practical}`}
                            rowIndex={rowIndex}
                            colIndex={colIndexByField.practical}
                            totalRows={totalRows}
                            totalCols={totalCols}
                            maxMarks={calcConfig.maxPractical}
                            initialValue={entry.practical}
                            ariaLabel={`${student.name}, Roll ${student.roll}, Practical (max ${calcConfig.maxPractical})`}
                            disabled={cellDisabled}
                            placeholder={cellPlaceholder}
                            onValueCommit={handleCommitPractical}
                            onGridPaste={onGridPaste}
                            onCellFocus={onCellFocus}
                            onFillDown={onFillDownAtRow}
                            onUndo={onUndo}
                            onRedo={onRedo}
                        />
                    </td>
                )}

            {/* Detailed Semester subtotal (when 2+ components are active in combined mode) */}
            {showSemSubtotal && (
                <td className={`px-2 py-0 text-center w-[68px] min-w-[68px] sm:w-22 sm:min-w-[84px] border-r border-border ${RESULT_CELL_BG}`}>
                    <span
                        className={`font-mono text-[13px] font-medium tabular-nums ${
                            computed.isPrimaryOverMax
                                ? "text-destructive font-semibold"
                                : computed.hasPrimaryInput
                                  ? "text-text-secondary"
                                  : "text-text-disabled"
                        }`}
                    >
                        {computed.hasPrimaryInput && computed.primaryRaw !== null
                            ? formatSheetMark(computed.primaryRaw)
                            : "â€”"}
                    </span>
                </td>
            )}

            {/* Live calculated Total */}
            {showTotalCol && (
                <td
                    className={`px-2 py-0 text-center w-[76px] min-w-[76px] sm:w-24 sm:min-w-[92px] border-l border-border-strong/45 border-r border-border ${RESULT_CELL_BG}`}
                >
                    <span
                        className={`font-mono text-[13px] sm:text-sm font-semibold tabular-nums ${
                            isNotPresent
                                ? "text-text-disabled font-normal"
                                : computed.isTotalOverMax
                                  ? "text-destructive"
                                  : computed.hasAnyInput
                                    ? "text-foreground"
                                    : "text-text-disabled"
                        }`}
                    >
                        {!isNotPresent && computed.hasAnyInput && computed.totalObtained !== null
                            ? formatSheetMark(computed.totalObtained)
                            : "â€”"}
                    </span>
                </td>
            )}

            {/* Live calculated Grade */}
            <td
                className={`px-2 py-0 text-center w-[66px] min-w-[66px] sm:w-20 sm:min-w-[76px] ${
                    !showTotalCol ? "border-l border-border-strong/45 " : ""
                }border-r border-border ${RESULT_CELL_BG}`}
            >
                {attendanceStatus === "absent" ? (
                    <Badge variant="warning" className="h-6 px-2 text-xs font-semibold">
                        AB
                    </Badge>
                ) : attendanceStatus === "expelled" ? (
                    <Badge variant="destructive" className="h-6 px-2 text-xs font-semibold">
                        EX
                    </Badge>
                ) : computed.hasAnyInput && computed.grade !== "â€”" ? (
                    <div className="inline-flex flex-col items-center justify-center gap-0.5">
                        <Badge
                            variant={getGradeBadgeVariant(computed.grade)}
                            className="h-6 px-2 text-xs font-semibold"
                            title={
                                computed.failedComponents && computed.failedComponents.length > 0
                                    ? `Failed ${computed.failedComponents.join(" & ")} separately (Board standard)`
                                    : undefined
                            }
                        >
                            {computed.grade}
                        </Badge>
                        {computed.failedComponents && computed.failedComponents.length > 0 && (
                            <span className="text-[13px] leading-none font-medium text-destructive">
                                {computed.failedComponents.join("+")}
                            </span>
                        )}
                    </div>
                ) : (
                    <span className="font-mono text-[13px] text-text-disabled">â€”</span>
                )}
            </td>

            {/* Live calculated GPA */}
            <td
                className={`px-2 py-0 text-center w-[68px] min-w-[68px] sm:w-20 sm:min-w-[78px] ${RESULT_CELL_BG}`}
            >
                <span
                    className={`font-mono text-[13px] sm:text-sm font-semibold tabular-nums ${
                        isNotPresent || !computed.hasAnyInput || computed.gradePoint === null
                            ? "text-text-disabled font-normal"
                            : computed.isPass
                              ? "text-foreground"
                              : "text-destructive"
                    }`}
                >
                    {!isNotPresent && computed.hasAnyInput && computed.gradePoint !== null
                        ? computed.gradePoint.toFixed(2)
                        : "â€”"}
                </span>
            </td>
        </tr>
    );
});

/**
 * Excel-style marks entry grid supporting paired MCT + Semester columns
 * alongside live calculated Total, Grade, and GPA plus class summary footer.
 */
const MarksTable = React.memo(function MarksTable({
    students,
    markEntries,
    calcConfig,
    mctExamLabel = "MCT",
    primaryExamLabel = "Semester",
    onCellCommit,
    onGridPaste,
    onFillDown,
    canUndo = false,
    canRedo = false,
    onUndo,
    onRedo,
    readOnly = false,
    attendanceByStudent,
    onToggleAttendance,
}: MarksTableProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);

    const editableCols = useMemo(
        () => buildEditableColumns(calcConfig),
        [calcConfig]
    );

    const visibleStudents = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return students;
        return students.filter(
            (s) =>
                String(s.roll ?? "").toLowerCase().includes(q) ||
                (s.name ?? "").toLowerCase().includes(q) ||
                String(s.student_id ?? "").toLowerCase().includes(q)
        );
    }, [students, searchQuery]);

    const visibleStudentIds = useMemo(
        () => visibleStudents.map((s) => s.id),
        [visibleStudents]
    );

    const handleGridPasteWrapped = useCallback(
        (startRow: number, startCol: number, matrix: string[][]) => {
            onGridPaste?.(visibleStudentIds, startRow, startCol, matrix);
        },
        [onGridPaste, visibleStudentIds]
    );

    const handleCellFocus = useCallback((rowIndex: number, colIndex: number) => {
        setActiveCell({ row: rowIndex, col: colIndex });
    }, []);

    const handleFillDownAtRow = useCallback(
        (rowIndex: number, colIndex: number) => {
            if (!onFillDown || rowIndex <= 0) return;
            const targetId = visibleStudentIds[rowIndex];
            const sourceId = visibleStudentIds[rowIndex - 1];
            const colDef = editableCols[colIndex];
            if (!targetId || !sourceId || !colDef) return;
            onFillDown(targetId, sourceId, colDef.field);
        },
        [onFillDown, visibleStudentIds, editableCols]
    );

    const activeComponentCount =
        (calcConfig.showTheory ? 1 : 0) +
        (calcConfig.showMcq ? 1 : 0) +
        (calcConfig.showPractical ? 1 : 0);
    const showMctCol = calcConfig.isCombinedMode && calcConfig.mctMaxMarks > 0;
    const showSemSubtotal =
        showMctCol && calcConfig.useDetailed && activeComponentCount > 1;
    const showTotalCol =
        showMctCol ||
        calcConfig.useDetailed ||
        calcConfig.primaryWeightPercent !== 100;
    const useGroupedHeader = showMctCol || calcConfig.useDetailed;
    const primaryGroupSpan =
        (calcConfig.useDetailed ? activeComponentCount : 1) + (showSemSubtotal ? 1 : 0);
    const resultGroupSpan = (showTotalCol ? 1 : 0) + 2;
    const hasWideGrid = showMctCol || calcConfig.useDetailed;

    const summary = useMemo(
        () => computeSheetSummary(visibleStudents, markEntries, calcConfig, attendanceByStudent),
        [visibleStudents, markEntries, calcConfig, attendanceByStudent]
    );

    // Formula bar live readout for focused cell
    const activeCellMeta = useMemo(() => {
        if (!activeCell) return null;
        const student = visibleStudents[activeCell.row];
        const col = editableCols[activeCell.col];
        if (!student || !col) return null;
        const entry = markEntries[student.id];
        const result = computeRowResult(entry, calcConfig);
        return { student, col, result };
    }, [activeCell, visibleStudents, editableCols, markEntries, calcConfig]);

    const mctWeightSuffix =
        calcConfig.mctWeightPercent !== 100
            ? ` Â· ${formatSheetMark(calcConfig.mctWeightPercent)}%`
            : "";
    const primaryWeightSuffix =
        calcConfig.primaryWeightPercent !== 100
            ? ` Â· ${formatSheetMark(calcConfig.primaryWeightPercent)}%`
            : "";

    return (
        <div className="min-w-0 max-w-full">
            {/* â”€â”€ Excel Formula & Quick-Filter Strip â”€â”€ */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 sm:px-5 py-2 border-b border-border bg-card">
                <div className="flex items-center gap-2 min-w-0 flex-wrap text-xs">
                    {activeCellMeta && (
                        <>
                            <span className="inline-flex items-center rounded-md border border-border-strong/70 bg-surface-sunken px-2 py-0.5 font-mono text-xs font-semibold text-foreground tabular-nums shrink-0">
                                Roll {activeCellMeta.student.roll} Â· {activeCellMeta.col.shortLabel}
                            </span>
                            <span className="text-foreground font-medium truncate max-w-[180px] sm:max-w-[220px]">
                                {activeCellMeta.student.name}
                            </span>
                            {activeCellMeta.result.hasAnyInput &&
                                activeCellMeta.result.totalObtained !== null && (
                                    <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-xs text-text-secondary tabular-nums">
                                        {calcConfig.isCombinedMode && (
                                            <span>
                                                {formatSheetMark(activeCellMeta.result.mctRaw ?? 0)}
                                                {calcConfig.mctWeightPercent !== 100
                                                    ? `Ã—${formatSheetMark(calcConfig.mctWeightPercent)}%`
                                                    : ""}{" "}
                                                +{" "}
                                                {formatSheetMark(activeCellMeta.result.primaryRaw ?? 0)}
                                                {calcConfig.primaryWeightPercent !== 100
                                                    ? `Ã—${formatSheetMark(calcConfig.primaryWeightPercent)}%`
                                                    : ""}{" "}
                                                =
                                            </span>
                                        )}
                                        <strong className="text-foreground">
                                            {formatSheetMark(activeCellMeta.result.totalObtained)}
                                        </strong>
                                        <span>
                                            ({activeCellMeta.result.grade}
                                            {activeCellMeta.result.gradePoint !== null
                                                ? ` Â· ${activeCellMeta.result.gradePoint.toFixed(2)}`
                                                : ""}
                                            )
                                        </span>
                                    </span>
                                )}
                        </>
                    )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <div className="relative flex-1 sm:w-52">
                        <Search
                            className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                            strokeWidth={1.75}
                        />
                        <Input
                            id="marks-sheet-search"
                            type="text"
                            aria-label="Filter students by roll or name"
                            placeholder="Filter roll or name..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="pl-8.5 pr-9 h-11 sm:h-8.5 text-base sm:text-xs rounded-lg border-border-strong bg-background"
                        />
                        {searchQuery && (
                            <button
                                type="button"
                                onClick={() => setSearchQuery("")}
                                aria-label="Clear student filter"
                                className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center size-8 sm:size-6 rounded-md text-text-muted hover:text-foreground hover:bg-surface-hover"
                            >
                                <X className="size-3.5" />
                            </button>
                        )}
                    </div>

                    {onUndo && (
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            onClick={onUndo}
                            disabled={!canUndo}
                            title="Undo (Ctrl+Z)"
                            aria-label="Undo last mark change"
                            className="h-11 w-11 sm:h-8.5 sm:w-8.5 rounded-lg border-border-strong shrink-0"
                        >
                            <Undo2 className="size-4 sm:size-3.5" strokeWidth={1.75} />
                        </Button>
                    )}
                    {onRedo && (
                        <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            onClick={onRedo}
                            disabled={!canRedo}
                            title="Redo (Ctrl+Y)"
                            aria-label="Redo mark change"
                            className="h-11 w-11 sm:h-8.5 sm:w-8.5 rounded-lg border-border-strong shrink-0"
                        >
                            <Redo2 className="size-4 sm:size-3.5" strokeWidth={1.75} />
                        </Button>
                    )}
                </div>
            </div>

            {visibleStudents.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2.5">
                    <p className="text-sm text-text-muted">
                        No students match &ldquo;{searchQuery.trim()}&rdquo;.
                    </p>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSearchQuery("")}
                    >
                        Clear filter
                    </Button>
                </div>
            ) : (
                <div className="relative w-full max-w-full overflow-auto max-h-[70dvh] sm:max-h-[calc(100vh-17rem)] thin-scrollbar overscroll-x-contain">
                    <table className="w-full text-sm border-collapse">
                        {/* â”€â”€ Sticky Header â”€â”€ */}
                        <thead className="sticky top-0 z-20 bg-surface-sunken">
                            {useGroupedHeader ? (
                                <>
                                    {/* Row 1: Group headers */}
                                    <tr className="border-b border-border">
                                        <th
                                            rowSpan={2}
                                            className="sticky left-0 z-30 bg-surface-sunken text-center py-2 font-semibold text-[13px] text-text-secondary border-r border-border border-b border-border-strong/50 w-12 min-w-[48px] max-w-[48px] sm:w-16 sm:min-w-[64px] sm:max-w-[64px] px-1.5 sm:px-2.5"
                                        >
                                            Roll
                                        </th>
                                        <th
                                            rowSpan={2}
                                            className={`sticky left-12 sm:left-16 ${
                                                hasWideGrid
                                                    ? "w-[116px] min-w-[116px] max-w-[116px] min-[390px]:w-[128px] min-[390px]:min-w-[128px] min-[390px]:max-w-[128px] sm:w-[190px] sm:min-w-[190px] sm:max-w-[240px] lg:w-auto lg:max-w-none px-2 sm:px-3.5"
                                                    : "w-[140px] min-w-[140px] sm:w-full sm:min-w-[180px] px-2.5 sm:px-3.5"
                                            } z-30 bg-surface-sunken text-left py-2 font-semibold text-[13px] text-text-secondary border-r border-border-strong/50 border-b border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)] whitespace-nowrap`}
                                        >
                                            Student name
                                        </th>
                                        {showMctCol && (
                                            <th
                                                colSpan={1}
                                                className="text-center px-2 py-1.5 font-semibold text-xs text-foreground border-r border-border whitespace-nowrap"
                                            >
                                                {mctExamLabel}
                                            </th>
                                        )}
                                        <th
                                            colSpan={primaryGroupSpan}
                                            className="text-center px-2 py-1.5 font-semibold text-xs text-foreground border-r border-border whitespace-nowrap"
                                        >
                                            {primaryExamLabel}
                                        </th>
                                        <th
                                            colSpan={resultGroupSpan}
                                            className="text-center px-2 py-1.5 font-semibold text-xs text-foreground border-l border-border-strong/45 whitespace-nowrap"
                                        >
                                            Live result
                                        </th>
                                    </tr>

                                    {/* Row 2: Column labels & max marks */}
                                    <tr className="border-b border-border-strong/50">
                                        {showMctCol && (
                                            <th className="text-center px-1.5 sm:px-2.5 py-1.5 font-semibold text-xs text-text-secondary w-[82px] min-w-[82px] sm:w-26 sm:min-w-[100px] border-r border-border whitespace-nowrap">
                                                Marks{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.mctMaxMarks)}
                                                    {mctWeightSuffix})
                                                </span>
                                            </th>
                                        )}
                                        {!calcConfig.useDetailed && (
                                            <th className="text-center px-1.5 sm:px-2.5 py-1.5 font-semibold text-xs text-text-secondary w-[88px] min-w-[88px] sm:w-28 sm:min-w-[112px] border-r border-border whitespace-nowrap">
                                                Marks{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.primaryMaxMarks)}
                                                    {primaryWeightSuffix})
                                                </span>
                                            </th>
                                        )}
                                        {calcConfig.useDetailed && calcConfig.showTheory && (
                                            <th className="text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-text-secondary w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border whitespace-nowrap">
                                                Theory{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.maxTheory)})
                                                </span>
                                            </th>
                                        )}
                                        {calcConfig.useDetailed && calcConfig.showMcq && (
                                            <th className="text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-text-secondary w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border whitespace-nowrap">
                                                MCQ{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.maxMcq)})
                                                </span>
                                            </th>
                                        )}
                                        {calcConfig.useDetailed && calcConfig.showPractical && (
                                            <th className="text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-text-secondary w-[76px] min-w-[76px] sm:w-24 sm:min-w-[96px] border-r border-border whitespace-nowrap">
                                                Practical{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.maxPractical)})
                                                </span>
                                            </th>
                                        )}
                                        {showSemSubtotal && (
                                            <th className="text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-text-secondary w-[68px] min-w-[68px] sm:w-22 sm:min-w-[84px] border-r border-border whitespace-nowrap">
                                                Sem{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.primaryMaxMarks)})
                                                </span>
                                            </th>
                                        )}
                                        {showTotalCol && (
                                            <th className="text-center px-1.5 sm:px-2.5 py-1.5 font-semibold text-xs text-foreground w-[76px] min-w-[76px] sm:w-24 sm:min-w-[92px] border-l border-border-strong/45 border-r border-border whitespace-nowrap">
                                                Total{" "}
                                                <span className="font-mono font-normal text-text-muted tabular-nums">
                                                    ({formatSheetMark(calcConfig.evaluatedFullMarks)})
                                                </span>
                                            </th>
                                        )}
                                        <th
                                            className={`text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-foreground w-[66px] min-w-[66px] sm:w-20 sm:min-w-[76px] ${
                                                !showTotalCol ? "border-l border-border-strong/45 " : ""
                                            }border-r border-border whitespace-nowrap`}
                                        >
                                            Grade
                                        </th>
                                        <th className="text-center px-1.5 sm:px-2 py-1.5 font-semibold text-xs text-foreground w-[68px] min-w-[68px] sm:w-20 sm:min-w-[78px] whitespace-nowrap">
                                            GPA
                                        </th>
                                    </tr>
                                </>
                            ) : (
                                <tr className="border-b border-border-strong/50">
                                    <th className="sticky left-0 z-30 bg-surface-sunken text-center py-2.5 font-semibold text-[13px] text-text-secondary w-12 min-w-[48px] max-w-[48px] sm:w-16 sm:min-w-[64px] sm:max-w-[64px] px-1.5 sm:px-2.5 border-r border-border">
                                        Roll
                                    </th>
                                    <th className="sticky left-12 sm:left-16 z-30 bg-surface-sunken text-left py-2.5 font-semibold text-[13px] text-text-secondary w-[140px] min-w-[140px] sm:w-full sm:min-w-[180px] px-2.5 sm:px-3.5 border-r border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)] whitespace-nowrap">
                                        Student name
                                    </th>
                                    <th className="text-center px-2 sm:px-3 py-2.5 font-semibold text-[13px] text-text-secondary w-[88px] min-w-[88px] sm:w-28 sm:min-w-[112px] border-r border-border whitespace-nowrap">
                                        Marks{" "}
                                        <span className="ml-1 text-xs font-mono text-text-muted font-normal tabular-nums">
                                            ({formatSheetMark(calcConfig.primaryMaxMarks)}
                                            {primaryWeightSuffix})
                                        </span>
                                    </th>
                                    {showTotalCol && (
                                        <th className="text-center px-2 py-2.5 font-semibold text-[13px] text-foreground w-[76px] min-w-[76px] sm:w-24 sm:min-w-[92px] border-l border-border-strong/45 border-r border-border whitespace-nowrap">
                                            Total{" "}
                                            <span className="font-mono text-xs font-normal text-text-muted tabular-nums">
                                                ({formatSheetMark(calcConfig.evaluatedFullMarks)})
                                            </span>
                                        </th>
                                    )}
                                    <th
                                        className={`text-center px-2 py-2.5 font-semibold text-[13px] text-foreground w-[66px] min-w-[66px] sm:w-20 sm:min-w-[76px] ${
                                            !showTotalCol ? "border-l border-border-strong/45 " : ""
                                        }border-r border-border whitespace-nowrap`}
                                    >
                                        Grade
                                    </th>
                                    <th className="text-center px-2 py-2.5 font-semibold text-[13px] text-foreground w-[68px] min-w-[68px] sm:w-20 sm:min-w-[78px] whitespace-nowrap">
                                        GPA
                                    </th>
                                </tr>
                            )}
                        </thead>

                        {/* â”€â”€ Body â”€â”€ */}
                        <tbody>
                            {visibleStudents.map((student, idx) => {
                                const entry = markEntries[student.id];
                                if (!entry) return null;

                                return (
                                    <MarksTableRow
                                        key={student.id}
                                        student={student}
                                        rowIndex={idx}
                                        entry={entry}
                                        calcConfig={calcConfig}
                                        editableCols={editableCols}
                                        showSemSubtotal={showSemSubtotal}
                                        showTotalCol={showTotalCol}
                                        totalRows={visibleStudents.length}
                                        onCellCommit={onCellCommit}
                                        onGridPaste={handleGridPasteWrapped}
                                        onCellFocus={handleCellFocus}
                                        onFillDownAtRow={handleFillDownAtRow}
                                        onUndo={onUndo}
                                        onRedo={onRedo}
                                        readOnly={readOnly}
                                        attendanceStatus={attendanceByStudent?.[student.id] ?? "present"}
                                        onToggleAttendance={onToggleAttendance}
                                    />
                                );
                            })}
                        </tbody>

                        {/* â”€â”€ Sticky Class Summary Footer â”€â”€ */}
                        <tfoot className="sticky bottom-0 z-20 bg-surface-sunken border-t border-border-strong/60">
                            <tr className="text-xs font-medium text-text-secondary">
                                <td className="sticky left-0 z-30 bg-surface-sunken py-2.5 text-center font-mono text-xs font-semibold text-text-muted border-r border-border tabular-nums w-12 min-w-[48px] max-w-[48px] sm:w-16 sm:min-w-[64px] sm:max-w-[64px] px-1.5 sm:px-2.5">
                                    Avg
                                </td>
                                <td
                                    className="sticky left-12 sm:left-16 z-30 bg-surface-sunken py-2.5 px-2 sm:px-3.5 text-left border-r border-border-strong/50 shadow-[3px_0_8px_-4px_rgba(15,23,42,0.12)] dark:shadow-[3px_0_10px_-4px_rgba(0,0,0,0.45)] whitespace-nowrap"
                                >
                                    <span className="font-semibold text-foreground">
                                        Class summary
                                    </span>
                                    <span className="hidden sm:inline ml-2 text-text-muted tabular-nums">
                                        ({summary.enteredCount}/{summary.totalStudents} entered)
                                    </span>
                                </td>

                                {showMctCol && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-foreground font-semibold">
                                        {summary.mctAvg !== null ? formatSheetMark(summary.mctAvg) : "â€”"}
                                    </td>
                                )}

                                {!calcConfig.useDetailed && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-foreground font-semibold">
                                        {summary.primaryAvg !== null
                                            ? formatSheetMark(summary.primaryAvg)
                                            : "â€”"}
                                    </td>
                                )}

                                {calcConfig.useDetailed && calcConfig.showTheory && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-foreground font-semibold">
                                        {summary.theoryAvg !== null
                                            ? formatSheetMark(summary.theoryAvg)
                                            : "â€”"}
                                    </td>
                                )}

                                {calcConfig.useDetailed && calcConfig.showMcq && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-foreground font-semibold">
                                        {summary.mcqAvg !== null ? formatSheetMark(summary.mcqAvg) : "â€”"}
                                    </td>
                                )}

                                {calcConfig.useDetailed && calcConfig.showPractical && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-foreground font-semibold">
                                        {summary.practicalAvg !== null
                                            ? formatSheetMark(summary.practicalAvg)
                                            : "â€”"}
                                    </td>
                                )}

                                {showSemSubtotal && (
                                    <td className="py-2.5 px-2 text-center font-mono tabular-nums border-r border-border text-text-secondary font-semibold">
                                        {summary.primaryAvg !== null
                                            ? formatSheetMark(summary.primaryAvg)
                                            : "â€”"}
                                    </td>
                                )}

                                {showTotalCol && (
                                    <td
                                        className="py-2.5 px-2 text-center font-mono tabular-nums border-l border-border-strong/45 border-r border-border text-foreground font-semibold"
                                        title={
                                            summary.highestTotal !== null &&
                                            summary.lowestTotal !== null
                                                ? `Highest: ${formatSheetMark(summary.highestTotal)} Â· Lowest: ${formatSheetMark(summary.lowestTotal)}`
                                                : undefined
                                        }
                                    >
                                        {summary.totalAvg !== null
                                            ? formatSheetMark(summary.totalAvg)
                                            : "â€”"}
                                    </td>
                                )}

                                <td
                                    className={`py-2 px-1.5 text-center ${
                                        !showTotalCol ? "border-l border-border-strong/45 " : ""
                                    }border-r border-border`}
                                >
                                    {summary.passRate !== null ? (
                                        <Badge
                                            variant={
                                                summary.passRate >= 80
                                                    ? "success"
                                                    : summary.passRate >= 50
                                                      ? "warning"
                                                      : "destructive"
                                            }
                                            className="h-6 px-2 text-xs font-semibold tabular-nums"
                                            title={`${summary.passCount} passed, ${summary.failCount} failed`}
                                        >
                                            {summary.passRate}% pass
                                        </Badge>
                                    ) : (
                                        <span className="font-mono text-text-disabled">â€”</span>
                                    )}
                                </td>

                                <td className="py-2.5 px-2 text-center font-mono tabular-nums text-foreground font-semibold">
                                    {summary.avgGpa !== null ? summary.avgGpa.toFixed(2) : "â€”"}
                                </td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            )}
        </div>
    );
});

MarksTable.displayName = "MarksTable";

export default MarksTable;

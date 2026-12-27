"use client";

import React, { useState, useCallback, useRef } from "react";
import { normalizeBengaliDigits } from "@/lib/utils";
import { toast } from "sonner";

interface MarkInputCellProps {
    /** Unique identifier: `mark-input-{rowIndex}-{colIndex}` */
    inputId: string;
    /** Row index in the visible student list (for Excel keyboard navigation) */
    rowIndex: number;
    /** Column index among editable columns (for Excel keyboard navigation) */
    colIndex: number;
    /** Total number of visible rows */
    totalRows: number;
    /** Total number of editable columns */
    totalCols: number;
    /** Maximum allowed marks value */
    maxMarks: number;
    /** Initial value loaded from parent state */
    initialValue: string;
    /** Callback when a committed value changes (on blur or navigation) */
    onValueCommit: (value: string) => void;
    /** Optional callback for multi-row / multi-column Excel/Sheets paste */
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
    /** Optional callback when cell receives focus (updates formula bar) */
    onCellFocus?: (rowIndex: number, colIndex: number) => void;
    /** Optional callback for Excel Ctrl+D fill-down from the row directly above */
    onFillDown?: (rowIndex: number, colIndex: number) => void;
    /** Optional Undo / Redo callbacks triggered via Ctrl+Z / Ctrl+Y */
    onUndo?: () => void;
    onRedo?: () => void;
    /** Accessible label describing student, roll, and field */
    ariaLabel?: string;
    /** Disables editing (e.g. published lock or student marked absent/expelled) */
    disabled?: boolean;
    /** Optional placeholder override (e.g. "AB" or "EX") */
    placeholder?: string;
}

function focusGridCell(row: number, col: number): boolean {
    const el = document.getElementById(`mark-input-${row}-${col}`) as HTMLInputElement | null;
    if (!el) return false;
    el.focus();
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    return true;
}

/**
 * Single marks input cell engineered for Excel-grade keyboard & clipboard speed:
 * - Enter / Shift+Enter move down / up in the same column
 * - Tab / Shift+Tab move right / left across columns (wrapping cleanly between rows)
 * - Arrow keys navigate in 4 directions (seamlessly crossing MCT -> Semester columns)
 * - Ctrl+D fills down the value from the cell directly above
 * - Ctrl+Z / Ctrl+Y trigger sheet-level undo and redo
 * - Multi-cell Ctrl+V pastes rectangular ranges straight from Excel or Google Sheets
 * - Uses type="text" + inputMode="decimal" so selectionStart/End always work and no
 *   browser number-spinner chrome clutters the spreadsheet cell.
 */
const MarkInputCell = React.memo(function MarkInputCell({
    inputId,
    rowIndex,
    colIndex,
    totalRows,
    totalCols,
    maxMarks,
    initialValue,
    onValueCommit,
    onGridPaste,
    onCellFocus,
    onFillDown,
    onUndo,
    onRedo,
    ariaLabel,
    disabled = false,
    placeholder = "—",
}: MarkInputCellProps) {
    const [prevInitial, setPrevInitial] = useState(initialValue);
    const [localValue, setLocalValue] = useState(initialValue);
    const [hasError, setHasError] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    // Sync local state during render when parent updates data (load, paste, undo, fill-down)
    if (initialValue !== prevInitial) {
        setPrevInitial(initialValue);
        setLocalValue(initialValue);
        setHasError(false);
    }

    const inputRef = useRef<HTMLInputElement>(null);

    const commitValue = useCallback(
        (overrideVal?: string) => {
            const val = overrideVal !== undefined ? overrideVal : localValue;
            const normalized = val === "." ? "" : val;
            onValueCommit(normalized);
        },
        [localValue, onValueCommit]
    );

    const sanitizeAndClamp = useCallback(
        (rawInput: string): { value: string; valid: boolean } => {
            const normalized = normalizeBengaliDigits(rawInput).trim();
            if (normalized === "" || normalized === ".") {
                return { value: normalized, valid: true };
            }

            // Allow digits and at most one decimal point with up to 2 decimal places (matches NUMERIC(8,2))
            if (!/^\d*(\.\d{0,2})?$/.test(normalized)) {
                return { value: localValue, valid: false };
            }

            const num = parseFloat(normalized);
            if (!Number.isFinite(num)) {
                return { value: localValue, valid: false };
            }

            if (num > maxMarks) {
                toast.warning(
                    `Maximum mark is ${maxMarks}. Input clamped to ${maxMarks}.`,
                    { id: "marks-max-clamp" }
                );
                return { value: String(maxMarks), valid: true };
            }

            if (num < 0) {
                toast.warning("Minimum mark is 0. Input clamped to 0.", {
                    id: "marks-min-clamp",
                });
                return { value: "0", valid: true };
            }

            return { value: normalized, valid: true };
        },
        [localValue, maxMarks]
    );

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLInputElement>) => {
            const isMod = e.ctrlKey || e.metaKey;

            // Sheet-level Excel shortcuts
            if (isMod) {
                const key = e.key.toLowerCase();
                if (key === "d" && onFillDown) {
                    e.preventDefault();
                    onFillDown(rowIndex, colIndex);
                    return;
                }
                if (key === "z" && !e.shiftKey) {
                    e.preventDefault();
                    // If user edited this cell and hasn't committed yet, revert the cell first
                    if (localValue !== initialValue) {
                        setLocalValue(initialValue);
                        setHasError(false);
                        return;
                    }
                    onUndo?.();
                    return;
                }
                if ((key === "y" || (key === "z" && e.shiftKey)) && onRedo) {
                    e.preventDefault();
                    onRedo();
                    return;
                }
                // Allow native Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+X
                return;
            }

            // Excel Escape: revert cell & blur
            if (e.key === "Escape") {
                e.preventDefault();
                setLocalValue(initialValue);
                setHasError(false);
                inputRef.current?.blur();
                return;
            }

            // Enter -> move down; Shift+Enter -> move up
            if (e.key === "Enter") {
                e.preventDefault();
                commitValue();
                const targetRow = e.shiftKey ? rowIndex - 1 : rowIndex + 1;
                if (targetRow >= 0 && targetRow < totalRows) {
                    focusGridCell(targetRow, colIndex);
                }
                return;
            }

            // Tab -> move right (wrap to next row); Shift+Tab -> move left (wrap to prev row)
            if (e.key === "Tab") {
                commitValue();
                if (!e.shiftKey) {
                    if (colIndex + 1 < totalCols) {
                        e.preventDefault();
                        focusGridCell(rowIndex, colIndex + 1);
                    } else if (rowIndex + 1 < totalRows) {
                        e.preventDefault();
                        focusGridCell(rowIndex + 1, 0);
                    }
                } else {
                    if (colIndex - 1 >= 0) {
                        e.preventDefault();
                        focusGridCell(rowIndex, colIndex - 1);
                    } else if (rowIndex - 1 >= 0) {
                        e.preventDefault();
                        focusGridCell(rowIndex - 1, totalCols - 1);
                    }
                }
                return;
            }

            if (e.key === "ArrowDown") {
                e.preventDefault();
                commitValue();
                if (rowIndex + 1 < totalRows) {
                    focusGridCell(rowIndex + 1, colIndex);
                }
                return;
            }

            if (e.key === "ArrowUp") {
                e.preventDefault();
                commitValue();
                if (rowIndex - 1 >= 0) {
                    focusGridCell(rowIndex - 1, colIndex);
                }
                return;
            }

            if (e.key === "ArrowRight") {
                const input = e.currentTarget;
                const selStart = input.selectionStart ?? input.value.length;
                const selEnd = input.selectionEnd ?? input.value.length;
                const allSelected = selStart === 0 && selEnd === input.value.length;
                if (selEnd === input.value.length || allSelected) {
                    if (colIndex + 1 < totalCols) {
                        e.preventDefault();
                        commitValue();
                        focusGridCell(rowIndex, colIndex + 1);
                    }
                }
                return;
            }

            if (e.key === "ArrowLeft") {
                const input = e.currentTarget;
                const selStart = input.selectionStart ?? 0;
                const selEnd = input.selectionEnd ?? 0;
                const allSelected = selStart === 0 && selEnd === input.value.length;
                if (selStart === 0 || allSelected) {
                    if (colIndex - 1 >= 0) {
                        e.preventDefault();
                        commitValue();
                        focusGridCell(rowIndex, colIndex - 1);
                    }
                }
                return;
            }

            // Allow navigation/edit keys + numeric/decimal characters
            const allowedKeys = [
                "Backspace",
                "Delete",
                "Home",
                "End",
                ".",
            ];
            if (allowedKeys.includes(e.key)) {
                if (e.key === "." && localValue.includes(".")) {
                    const input = e.currentTarget;
                    const selText = input.value.slice(
                        input.selectionStart ?? 0,
                        input.selectionEnd ?? 0
                    );
                    if (!selText.includes(".")) {
                        e.preventDefault();
                    }
                }
                return;
            }

            if (!/^[0-9\u09E6-\u09EF]$/.test(e.key)) {
                e.preventDefault();
            }
        },
        [
            rowIndex,
            colIndex,
            totalRows,
            totalCols,
            localValue,
            initialValue,
            commitValue,
            onFillDown,
            onUndo,
            onRedo,
        ]
    );

    const handleFocus = useCallback(
        (e: React.FocusEvent<HTMLInputElement>) => {
            e.target.select();
            setIsFocused(true);
            onCellFocus?.(rowIndex, colIndex);
        },
        [onCellFocus, rowIndex, colIndex]
    );

    const handleChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            const { value, valid } = sanitizeAndClamp(e.target.value);
            if (!valid) return;
            setLocalValue(value);
            setHasError(false);
        },
        [sanitizeAndClamp]
    );

    const handleBlur = useCallback(() => {
        setIsFocused(false);
        commitValue();
    }, [commitValue]);

    const handlePaste = useCallback(
        (e: React.ClipboardEvent<HTMLInputElement>) => {
            const text = e.clipboardData?.getData("text") || "";
            if (!text) return;

            // Multi-cell Excel/Sheets rectangular paste
            if (onGridPaste && (text.includes("\n") || text.includes("\t"))) {
                e.preventDefault();
                const rows = text
                    .replace(/\r\n/g, "\n")
                    .split("\n")
                    .filter((line, idx, arr) => idx < arr.length - 1 || line.trim() !== "")
                    .map((line) =>
                        line.split("\t").map((cell) => normalizeBengaliDigits(cell.trim()))
                    );
                if (rows.length > 0) {
                    onGridPaste(rowIndex, colIndex, rows);
                }
                return;
            }

            // Single-cell paste: normalize Bengali digits and clamp cleanly
            e.preventDefault();
            const isNegative = text.trim().startsWith("-");
            const cleanedDigits = normalizeBengaliDigits(text).trim().replace(/[^0-9.]/g, "");
            if (!cleanedDigits || cleanedDigits === ".") return;
            const parsed = parseFloat(isNegative ? `-${cleanedDigits}` : cleanedDigits);
            if (!Number.isFinite(parsed)) return;
            const clamped =
                parsed < 0
                    ? "0"
                    : parsed > maxMarks
                      ? String(maxMarks)
                      : String(Math.round(parsed * 100) / 100);
            if (parsed < 0) {
                toast.warning("Minimum mark is 0. Input clamped to 0.", { id: "marks-min-clamp" });
            } else if (parsed > maxMarks) {
                toast.warning(`Maximum mark is ${maxMarks}. Input clamped to ${maxMarks}.`, {
                    id: "marks-max-clamp",
                });
            }
            setLocalValue(clamped);
            setHasError(false);
            commitValue(clamped);
        },
        [onGridPaste, rowIndex, colIndex, maxMarks, commitValue]
    );

    const isDisabled = disabled || maxMarks <= 0;

    return (
        <div className="relative">
            <input
                ref={inputRef}
                id={inputId}
                type="text"
                inputMode="decimal"
                enterKeyHint="next"
                disabled={isDisabled}
                tabIndex={isDisabled ? -1 : undefined}
                data-row={rowIndex}
                data-col={colIndex}
                aria-label={ariaLabel}
                className={`
                    w-full h-11 sm:h-9 px-1.5 sm:px-2 text-center text-base sm:text-sm font-mono tabular-nums
                    rounded-none border-0 outline-none transition-colors duration-150 text-foreground font-medium
                    placeholder:text-text-disabled disabled:cursor-not-allowed disabled:pointer-events-none disabled:select-none disabled:opacity-50
                    ${isFocused
                        ? "bg-card ring-2 ring-inset ring-primary z-10 relative font-semibold"
                        : hasError
                            ? "bg-destructive/10 text-destructive ring-2 ring-inset ring-destructive/50"
                            : "bg-transparent hover:bg-[var(--primary-pale)]/60 dark:hover:bg-[var(--accent)]/50"
                    }
                    ${hasError ? "error-shake" : ""}
                `}
                value={localValue}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                onFocus={handleFocus}
                onBlur={handleBlur}
                placeholder={placeholder}
                autoComplete="off"
                spellCheck={false}
            />
        </div>
    );
});

MarkInputCell.displayName = "MarkInputCell";

export default MarkInputCell;

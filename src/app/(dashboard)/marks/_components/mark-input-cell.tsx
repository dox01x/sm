"use client";

import React, { useState, useCallback, useRef } from "react";
import { normalizeBengaliDigits } from "@/lib/utils";
import { toast } from "sonner";

interface MarkInputCellProps {
    /** Unique identifier: `mark-input-{rowIndex}-{colIndex}` */
    inputId: string;
    /** Row index in the student list (for keyboard navigation) */
    rowIndex: number;
    /** Column index (for keyboard navigation) */
    colIndex: number;
    /** Total number of rows (students) */
    totalRows?: number;
    /** Maximum allowed marks value */
    maxMarks: number;
    /** Initial value loaded from database */
    initialValue: string;
    /** Callback when a committed value changes (on blur) */
    onValueCommit: (value: string) => void;
    /** Optional callback for multi-row / multi-column Excel/Sheets paste */
    onGridPaste?: (startRow: number, startCol: number, matrix: string[][]) => void;
    /** Accessible label describing student, roll, and field */
    ariaLabel?: string;
    /** Optional: enable auto-save mode (flashes on save) */
    autoSaveEnabled?: boolean;
}

/**
 * A single marks input cell with Excel-like UX behaviors:
 * - Arrow Up/Down + Enter navigate between rows
 * - Left/Right arrow navigate between columns (at edges)
 * - Focus auto-selects text
 * - Non-numeric keys are blocked (whitelist)
 * - Values exceeding max are auto-clamped
 * - Green save-flash animation on successful commit
 * - Inline save status indicator (✓ / spinner / error)
 *
 * Wrapped in React.memo to prevent re-renders from parent state changes.
 * Each cell manages its own local state — typing in one cell
 * does NOT re-render any other cell in the table.
 */
const MarkInputCell = React.memo(function MarkInputCell({
    inputId,
    rowIndex,
    colIndex,
    maxMarks,
    initialValue,
    onValueCommit,
    onGridPaste,
    ariaLabel,
}: MarkInputCellProps) {
    const [prevInitial, setPrevInitial] = useState(initialValue);
    const [localValue, setLocalValue] = useState(initialValue);
    const [hasError, setHasError] = useState(false);
    const [isFocused, setIsFocused] = useState(false);

    // Sync state during render when parent resets data
    if (initialValue !== prevInitial) {
        setPrevInitial(initialValue);
        setLocalValue(initialValue);
        setHasError(false);
    }

    const inputRef = useRef<HTMLInputElement>(null);

    /** Commit the current local value to parent state */
    const commitValue = useCallback(() => {
        onValueCommit(localValue);
    }, [localValue, onValueCommit]);

    /**
     * UX: Keyboard navigation (Excel-like)
     * - ArrowDown / Enter → focus next row (same column)
     * - ArrowUp → focus previous row (same column)
     * - ArrowRight → next column (at end of input)
     * - ArrowLeft → prev column (at start of input)
     * - Escape → revert + blur
     */
    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent<HTMLInputElement>) => {
            // Allow Ctrl / Cmd combinations (Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+Z, Ctrl+X, etc.)
            if (e.ctrlKey || e.metaKey) {
                return;
            }

            // Block invalid keys (whitelist approach)
            const allowedKeys = [
                "Backspace",
                "Tab",
                "ArrowLeft",
                "ArrowRight",
                "ArrowUp",
                "ArrowDown",
                "Delete",
                "Enter",
                "Escape",
                ".",
            ];

            if (!allowedKeys.includes(e.key) && !/^[0-9\u09E6-\u09EF]$/.test(e.key)) {
                e.preventDefault();
                return;
            }

            if (e.key === "Escape") {
                e.preventDefault();
                setLocalValue(initialValue);
                setHasError(false);
                inputRef.current?.blur();
                return;
            }

            if (e.key === "ArrowDown" || e.key === "Enter") {
                e.preventDefault();
                commitValue();
                const nextInput = document.getElementById(
                    `mark-input-${rowIndex + 1}-${colIndex}`
                );
                if (nextInput) {
                    nextInput.focus();
                    nextInput.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
                return;
            }

            if (e.key === "ArrowUp") {
                e.preventDefault();
                commitValue();
                const prevInput = document.getElementById(
                    `mark-input-${rowIndex - 1}-${colIndex}`
                );
                if (prevInput) {
                    prevInput.focus();
                    prevInput.scrollIntoView({ block: "nearest", inline: "nearest" });
                }
                return;
            }

            // ArrowRight → next column (only if cursor at end)
            if (e.key === "ArrowRight") {
                const input = e.currentTarget;
                if (input.selectionStart === input.value.length) {
                    e.preventDefault();
                    commitValue();
                    const next = document.getElementById(
                        `mark-input-${rowIndex}-${colIndex + 1}`
                    );
                    if (next) {
                        next.focus();
                        next.scrollIntoView({ block: "nearest", inline: "nearest" });
                    }
                }
                return;
            }

            // ArrowLeft → prev column (only if cursor at start)
            if (e.key === "ArrowLeft") {
                const input = e.currentTarget;
                if (input.selectionStart === 0) {
                    e.preventDefault();
                    commitValue();
                    const prev = document.getElementById(
                        `mark-input-${rowIndex}-${colIndex - 1}`
                    );
                    if (prev) {
                        prev.focus();
                        prev.scrollIntoView({ block: "nearest", inline: "nearest" });
                    }
                }
                return;
            }
        },
        [rowIndex, colIndex, commitValue, initialValue]
    );

    /** Auto-select text on focus */
    const handleFocus = useCallback(
        (e: React.FocusEvent<HTMLInputElement>) => {
            e.target.select();
            setIsFocused(true);
        },
        []
    );

    /** Auto-correct values exceeding max. Clamp silently. */
    const handleChange = useCallback(
        (e: React.ChangeEvent<HTMLInputElement>) => {
            let raw = normalizeBengaliDigits(e.target.value);

            // Allow empty (clearing field)
            if (raw === "" || raw === ".") {
                setLocalValue(raw);
                setHasError(false);
                return;
            }

            const num = parseFloat(raw);

            if (isNaN(num)) {
                return; // blocked by keydown, but safety net
            }

            // Auto-clamp to max with clear feedback toast
            if (num > maxMarks) {
                raw = maxMarks.toString();
                setLocalValue(raw);
                setHasError(false);
                toast.warning(`Maximum mark is ${maxMarks}. Input clamped to ${maxMarks}.`, {
                    id: "marks-max-clamp",
                });
                return;
            }

            // Auto-clamp to 0 with clear feedback toast
            if (num < 0) {
                raw = "0";
                setLocalValue(raw);
                setHasError(false);
                toast.warning("Minimum mark is 0. Input clamped to 0.", {
                    id: "marks-min-clamp",
                });
                return;
            }

            setLocalValue(raw);
            setHasError(false);
        },
        [maxMarks]
    );

    const handleBlur = useCallback(() => {
        setIsFocused(false);
        commitValue();
    }, [commitValue]);

    const handlePaste = useCallback(
        (e: React.ClipboardEvent<HTMLInputElement>) => {
            const text = e.clipboardData?.getData("text") || "";
            if (!onGridPaste || (!text.includes("\n") && !text.includes("\t"))) {
                return;
            }
            e.preventDefault();
            const rows = text
                .replace(/\r\n/g, "\n")
                .split("\n")
                .filter((line, idx, arr) => idx < arr.length - 1 || line.trim() !== "")
                .map((line) => line.split("\t").map((cell) => normalizeBengaliDigits(cell.trim())));
            if (rows.length > 0) {
                onGridPaste(rowIndex, colIndex, rows);
            }
        },
        [onGridPaste, rowIndex, colIndex]
    );

    return (
        <div className="relative">
            <input
                ref={inputRef}
                id={inputId}
                type="number"
                step="any"
                inputMode="decimal"
                enterKeyHint="next"
                data-row={rowIndex}
                data-col={colIndex}
                aria-label={ariaLabel}
                className={`
                    w-full h-11 sm:h-9 px-1.5 sm:px-2 text-center text-base sm:text-sm font-mono tabular-nums
                    rounded-none border-0 outline-none transition-colors duration-150 text-foreground font-medium
                    placeholder:text-text-disabled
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
                min={0}
                max={maxMarks}
                placeholder="—"
                autoComplete="off"
            />
        </div>
    );
});

MarkInputCell.displayName = "MarkInputCell";

export default MarkInputCell;

"use client";

import Link from "next/link";
import { AlertCircle, ArrowUpRight, CheckCircle2, RotateCcw, Save } from "lucide-react";
import {
  getDefaultSemesterWeightPercents,
  type SemesterTermOption,
} from "@/lib/academic-calculator";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SURFACE_ALERT_DANGER,
  SURFACE_CARD,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";

export type SemesterWeightDraft = Record<number, string>;

interface FinalResultWeightsCardProps {
  semesters: SemesterTermOption[];
  draft: SemesterWeightDraft;
  onChange: (next: SemesterWeightDraft) => void;
  isDirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onResetDefault: () => void;
}

const STEPPED_TONES = [
  "bg-primary/40 dark:bg-primary/50",
  "bg-primary/65 dark:bg-primary/70",
  "bg-primary/85 dark:bg-primary/85",
  "bg-primary",
] as const;

function getTermTone(index: number, total: number): string {
  if (total <= 1) return "bg-primary";
  if (total === 2) return index === 0 ? "bg-primary/55 dark:bg-primary/60" : "bg-primary";
  if (total === 3) {
    if (index === 0) return "bg-primary/40 dark:bg-primary/50";
    if (index === 1) return "bg-primary/70 dark:bg-primary/75";
    return "bg-primary";
  }
  return STEPPED_TONES[Math.min(index, STEPPED_TONES.length - 1)];
}

function parseTermPercent(raw: string): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null, error: "Enter a percentage from 0 to 100" };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { value: null, error: "Use a whole number from 0 to 100" };
  }
  const num = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    return { value: null, error: "Must be between 0 and 100" };
  }
  return { value: num, error: null };
}

export function validateSemesterWeightDraft(
  draft: SemesterWeightDraft,
  semesters: ReadonlyArray<SemesterTermOption>
): {
  values: Record<number, number | null>;
  errors: Record<number, string | null>;
  allFieldsValid: boolean;
  total: number;
  isValid: boolean;
} {
  const values: Record<number, number | null> = {};
  const errors: Record<number, string | null> = {};
  let allFieldsValid = semesters.length > 0;
  let total = 0;

  for (const sem of semesters) {
    const res = parseTermPercent(draft[sem.term] ?? "");
    values[sem.term] = res.value;
    errors[sem.term] = res.error;
    if (res.error !== null) {
      allFieldsValid = false;
    } else if (res.value !== null) {
      total += res.value;
    }
  }

  const isValid = allFieldsValid && total === 100;
  return { values, errors, allFieldsValid, total, isValid };
}

export function FinalResultWeightsCard({
  semesters,
  draft,
  onChange,
  isDirty,
  saving,
  onSave,
  onDiscard,
  onResetDefault,
}: FinalResultWeightsCardProps) {
  if (semesters.length === 0) {
    return (
      <section className={SURFACE_CARD} aria-labelledby="final-result-weights-heading">
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
          <h2 id="final-result-weights-heading" className={SURFACE_SECTION_TITLE}>
            Final result weighting
          </h2>
          <Badge variant="neutral">No semesters</Badge>
        </div>
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-[13.5px] text-text-secondary leading-relaxed max-w-xl">
            No semester exams have been created yet. Add your semesters in Examinations to configure how much each contributes to the annual final result.
          </p>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5 shrink-0"
          >
            <Link href="/exams">
              <span>Open Examinations</span>
              <ArrowUpRight className="size-4" />
            </Link>
          </Button>
        </div>
      </section>
    );
  }

  const { values, errors, allFieldsValid, total, isValid } =
    validateSemesterWeightDraft(draft, semesters);

  const defaultPercents = getDefaultSemesterWeightPercents(
    semesters.map((s) => s.term)
  );
  const isDefault = semesters.every(
    (s) => values[s.term] === defaultPercents[s.term]
  );

  const barScaleDenominator = Math.max(total, 100);
  const delta = 100 - total;

  const gridColsClass =
    semesters.length === 1
      ? "grid-cols-1 max-w-xs"
      : semesters.length === 2
        ? "grid-cols-1 sm:grid-cols-2"
        : semesters.length === 3
          ? "grid-cols-1 sm:grid-cols-3"
          : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";

  const barAriaLabel = `Semester weighting distribution: ${semesters
    .map((s) => `${s.name} ${values[s.term] ?? 0}%`)
    .join(", ")}`;

  return (
    <section className={SURFACE_CARD} aria-labelledby="final-result-weights-heading">
      <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 id="final-result-weights-heading" className={SURFACE_SECTION_TITLE}>
            Final result weighting
          </h2>
          <Badge variant="neutral" className="tabular-nums">
            {semesters.length} {semesters.length === 1 ? "semester" : "semesters"}
          </Badge>
        </div>
        <Badge
          variant={isValid ? "success" : "destructive"}
          withIcon
          aria-live="polite"
          className="tabular-nums"
        >
          {allFieldsValid ? `Total: ${total}%` : "Check values"}
        </Badge>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-[13.5px] text-text-secondary leading-relaxed max-w-2xl">
          Set how much each semester from Examinations contributes to the annual final result. Weights must total 100%.
          {semesters.length > 1 ? " Use 0% to exclude a semester." : ""}
        </p>

        {/* Dynamic Semester Weight Inputs */}
        <div className={cn("grid gap-4", gridColsClass)}>
          {semesters.map((sem, idx) => {
            const inputId = `semester-weight-${sem.term}`;
            const errorId = `semester-weight-error-${sem.term}`;
            const fieldError = errors[sem.term];
            const numericVal = values[sem.term];
            const toneClass = getTermTone(idx, semesters.length);

            return (
              <div key={sem.term} className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor={inputId}
                    className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-foreground min-w-0"
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-2.5 rounded-full shrink-0", toneClass)}
                    />
                    <span className="truncate" title={sem.name}>
                      {sem.name}
                    </span>
                  </Label>
                  {numericVal === 0 && !fieldError && (
                    <span className="text-[12px] text-text-muted shrink-0">
                      Excluded
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Input
                    id={inputId}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={draft[sem.term] ?? ""}
                    disabled={saving}
                    aria-invalid={Boolean(fieldError)}
                    aria-describedby={fieldError ? errorId : undefined}
                    onChange={(e) => {
                      const asciiDigits = e.target.value.replace(/[\u09e6-\u09ef]/g, (d) =>
                        String(d.charCodeAt(0) - 0x09e6)
                      );
                      const cleaned = asciiDigits.replace(/[^\d]/g, "").slice(0, 3);
                      onChange({ ...draft, [sem.term]: cleaned });
                    }}
                    className={cn(
                      "h-11 sm:h-10 rounded-lg border-border-strong bg-background pr-9 text-right text-[15px] font-semibold tabular-nums",
                      fieldError && "border-destructive focus-visible:ring-destructive/25"
                    )}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13.5px] font-medium text-text-muted select-none"
                  >
                    %
                  </span>
                </div>

                {fieldError && (
                  <p
                    id={errorId}
                    role="alert"
                    className="text-[12.5px] text-destructive leading-snug"
                  >
                    {fieldError}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Proportional Split Visual */}
        <div className="space-y-2.5 pt-1">
          <div
            role="img"
            aria-label={barAriaLabel}
            className="h-3 w-full rounded-full bg-surface-sunken border border-border overflow-hidden flex gap-0.5 p-0.5"
          >
            {semesters.map((sem, idx) => {
              const val = values[sem.term] ?? 0;
              if (val <= 0) return null;
              const widthPct = (val / barScaleDenominator) * 100;
              const toneClass = getTermTone(idx, semesters.length);
              return (
                <div
                  key={sem.term}
                  style={{ width: `${widthPct}%` }}
                  className={cn("h-full rounded-full", toneClass)}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[13px] text-text-secondary tabular-nums">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {semesters.map((sem, idx) => {
                const val = values[sem.term];
                const toneClass = getTermTone(idx, semesters.length);
                return (
                  <span key={sem.term} className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn("size-2 rounded-full shrink-0", toneClass)}
                    />
                    <span>
                      {sem.name}:{" "}
                      <strong className="font-semibold text-foreground">
                        {val !== null ? `${val}%` : "—"}
                      </strong>
                    </span>
                  </span>
                );
              })}
            </div>
            <span className="text-text-muted">
              Applies to newly generated final results
            </span>
          </div>
        </div>

        {/* Actionable Sum Mismatch Notice */}
        {allFieldsValid && total !== 100 && (
          <div
            role="alert"
            className={cn(
              SURFACE_ALERT_DANGER,
              "px-4 py-3 flex items-start gap-2.5 text-[13.5px]"
            )}
          >
            <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {delta > 0
                ? `Total is ${total}%. Add ${delta}% across semesters so the total equals 100%.`
                : `Total is ${total}%. Reduce by ${Math.abs(delta)}% so the total equals 100%.`}
            </span>
          </div>
        )}
      </div>

      {/* Footer Bar (matches Exam marking rules pattern) */}
      <div className="px-5 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[13.5px]">
          {isDirty ? (
            <>
              <span className="size-2 rounded-full bg-primary shrink-0" />
              <span className="font-medium text-foreground">
                Unsaved changes in semester weights
              </span>
            </>
          ) : (
            <>
              <CheckCircle2
                className="size-4 text-[var(--success)] shrink-0"
                aria-hidden="true"
              />
              <span className="text-text-secondary">
                Semester weights saved
              </span>
            </>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
          {!isDefault && (
            <Button
              type="button"
              variant="outline"
              onClick={onResetDefault}
              disabled={saving}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
            >
              <RotateCcw className="size-4" />
              Reset default
            </Button>
          )}
          {isDirty && (
            <Button
              type="button"
              variant="outline"
              onClick={onDiscard}
              disabled={saving}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
            >
              Discard
            </Button>
          )}
          <Button
            type="button"
            onClick={onSave}
            disabled={!isDirty || !isValid || saving}
            className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
          >
            <Save className="size-4" />
            {saving ? "Saving..." : "Save weights"}
          </Button>
        </div>
      </div>
    </section>
  );
}

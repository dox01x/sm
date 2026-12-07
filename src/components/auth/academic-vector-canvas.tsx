"use client";

import * as React from "react";
import { BookOpen, CalendarCheck, FileCheck2 } from "lucide-react";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn, formatInstitutionName } from "@/lib/utils";

export interface AcademicVectorCanvasProps {
  variant?: "full" | "compact";
  audience?: "staff" | "portal";
  institutionName?: string;
  institutionLogoUrl?: string | null;
  establishedYear?: string | null;
  motto?: string;
  className?: string;
}

/**
 * Calm institutional identity panel for authentication screens.
 * Uses hairline structure and real institutional details without decorative graphics.
 */
export function AcademicVectorCanvas({
  variant = "full",
  audience = "staff",
  institutionName = INSTITUTION_DEFAULTS.name,
  institutionLogoUrl,
  establishedYear,
  motto,
  className,
}: AcademicVectorCanvasProps) {
  const formattedName = formatInstitutionName(
    institutionName,
    INSTITUTION_DEFAULTS.name
  );

  const resolvedMotto =
    motto?.trim() ||
    (audience === "portal"
      ? "Student attendance, results, and fee records"
      : "Faculty and administration office portal");

  const resolvedDescription =
    audience === "portal"
      ? "Students and registered guardians can review daily attendance, published marksheets, admit cards, fee receipts, and official notices."
      : "Authorized faculty and office staff manage daily roll call, examination marksheets, fee collection, and campus administration.";

  const formattedEstablishedYear = React.useMemo(() => {
    const trimmed = establishedYear?.trim();
    if (!trimmed) return null;
    const stripped = trimmed.replace(/^est\.?\s*/i, "").trim();
    return stripped ? `Est. ${stripped}` : null;
  }, [establishedYear]);

  if (variant === "compact") {
    return (
      <div
        className={cn(
          "relative w-full bg-sidebar text-foreground border-b border-border",
          className
        )}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <InstitutionCrest
              logoUrl={institutionLogoUrl}
              institutionName={formattedName}
              size="sm"
            />
            <p
              data-heading="true"
              className="text-sm font-semibold tracking-[-0.015em] text-foreground truncate"
            >
              {formattedName}
            </p>
          </div>

          {formattedEstablishedYear && (
            <span className="shrink-0 text-xs text-text-muted tabular-nums">
              {formattedEstablishedYear}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Institutional overview"
      className={cn(
        "relative flex h-full min-h-dvh w-full flex-col justify-between bg-sidebar text-foreground border-r border-border px-10 py-10 xl:px-14 xl:py-12",
        className
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <InstitutionCrest
            logoUrl={institutionLogoUrl}
            institutionName={formattedName}
            size="md"
          />
          <div className="min-w-0">
            <p
              data-heading="true"
              className="text-[15px] font-semibold tracking-[-0.015em] text-foreground truncate"
            >
              {formattedName}
            </p>
            <p className="text-[12.5px] text-text-muted truncate">
              Basurhat, Companiganj, Noakhali
            </p>
          </div>
        </div>

        {formattedEstablishedYear && (
          <span className="shrink-0 text-[12.5px] text-text-muted tabular-nums">
            {formattedEstablishedYear}
          </span>
        )}
      </div>

      <div className="my-auto py-12 max-w-md space-y-6">
        <div className="space-y-2.5">
          <h2 className="text-[1.625rem] font-semibold tracking-[-0.025em] leading-[1.2] text-foreground text-balance">
            {resolvedMotto}
          </h2>
          <p className="text-[14.5px] text-text-secondary leading-relaxed">
            {resolvedDescription}
          </p>
        </div>

        <div className="divide-y divide-border border-y border-border">
          <div className="flex items-start gap-3 py-3.5">
            <CalendarCheck
              className="size-4 text-primary shrink-0 mt-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13.5px] font-medium text-foreground">
                Attendance &amp; Daily Registers
              </p>
              <p className="text-[12.5px] text-text-muted mt-0.5">
                Class roll call and monthly attendance summaries
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3.5">
            <BookOpen
              className="size-4 text-primary shrink-0 mt-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13.5px] font-medium text-foreground">
                Examinations &amp; Marksheets
              </p>
              <p className="text-[12.5px] text-text-muted mt-0.5">
                Subject marks tabulation, grading, and published results
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-3.5">
            <FileCheck2
              className="size-4 text-primary shrink-0 mt-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div>
              <p className="text-[13.5px] font-medium text-foreground">
                Verified Institutional Documents
              </p>
              <p className="text-[12.5px] text-text-muted mt-0.5">
                Fee receipts, payslips, admit cards, and certificates
              </p>
            </div>
          </div>
        </div>
      </div>

      <p className="text-[12.5px] text-text-muted leading-relaxed">
        {INSTITUTION_DEFAULTS.address}
      </p>
    </aside>
  );
}

"use client";

import * as React from "react";
import { BookOpen, CalendarCheck, FileCheck2, GraduationCap } from "lucide-react";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn } from "@/lib/utils";

export interface AcademicVectorCanvasProps {
  variant?: "full" | "compact";
  audience?: "staff" | "portal";
  institutionName?: string;
  institutionLogoUrl?: string | null;
  establishedYear?: string | null;
  motto?: string;
  className?: string;
}

function CrestMark({
  logoUrl,
  institutionName,
  size = "md",
}: {
  logoUrl?: string | null;
  institutionName: string;
  size?: "sm" | "md";
}) {
  const [failedLogoUrl, setFailedLogoUrl] = React.useState<string | null>(null);
  const trimmedUrl = logoUrl?.trim() || "";
  const showImage = Boolean(trimmedUrl.length > 0 && failedLogoUrl !== trimmedUrl);

  const boxClass = size === "sm" ? "size-9 rounded-lg" : "size-11 rounded-xl";

  return (
    <div
      className={cn(
        boxClass,
        "flex items-center justify-center shrink-0 border border-border bg-card text-primary overflow-hidden"
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={trimmedUrl}
          alt={`${institutionName} crest`}
          onError={() => setFailedLogoUrl(trimmedUrl)}
          className="size-full object-contain p-1"
        />
      ) : (
        <GraduationCap
          className={size === "sm" ? "size-4.5" : "size-5.5"}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

/**
 * Calm institutional identity panel for authentication screens.
 * Uses clean hairline borders and real institutional facts (no abstract radar SVGs or looping animations).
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
  const resolvedMotto =
    motto?.trim() ||
    (audience === "portal"
      ? "Official student and guardian access portal"
      : "Official staff administration portal");

  const resolvedDescription =
    audience === "portal"
      ? "Students and registered guardians can view daily attendance, published marksheets, fee receipts, and official institutional notices."
      : "Authorized staff can access daily attendance registers, examination marksheets, fee receipts, and institutional administration.";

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
            <CrestMark
              logoUrl={institutionLogoUrl}
              institutionName={institutionName}
              size="sm"
            />
            <p
              data-heading="true"
              className="text-sm font-bold tracking-tight text-foreground truncate"
            >
              {institutionName}
            </p>
          </div>

          {formattedEstablishedYear && (
            <span className="shrink-0 text-xs font-mono text-text-muted">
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
        "relative flex h-full min-h-screen w-full flex-col justify-between bg-sidebar text-foreground border-r border-border px-10 py-10 xl:px-14 xl:py-12",
        className
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <CrestMark
            logoUrl={institutionLogoUrl}
            institutionName={institutionName}
            size="md"
          />
          <div className="min-w-0">
            <p
              data-heading="true"
              className="text-[15px] font-bold tracking-tight text-foreground truncate"
            >
              {institutionName}
            </p>
            <p className="text-xs text-text-muted truncate">
              Basurhat, Companiganj, Noakhali
            </p>
          </div>
        </div>

        {formattedEstablishedYear && (
          <span className="shrink-0 text-xs font-mono text-text-muted">
            {formattedEstablishedYear}
          </span>
        )}
      </div>

      <div className="my-auto py-12 max-w-md space-y-6">
        <div className="space-y-2">
          <h2 className="text-2xl font-semibold tracking-[-0.02em] leading-snug text-foreground text-balance">
            {resolvedMotto}
          </h2>
          <p className="text-[14px] text-text-secondary leading-relaxed">
            {resolvedDescription}
          </p>
        </div>

        <div className="divide-y divide-border rounded-xl border border-border bg-card">
          <div className="flex items-start gap-3 p-4">
            <CalendarCheck className="size-4 text-primary shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="text-[13px] font-medium text-foreground">Attendance &amp; Daily Registers</p>
              <p className="text-xs text-text-muted mt-0.5">Class roll call and monthly attendance summaries</p>
            </div>
          </div>
          <div className="flex items-start gap-3 p-4">
            <BookOpen className="size-4 text-primary shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="text-[13px] font-medium text-foreground">Examinations &amp; Marksheets</p>
              <p className="text-xs text-text-muted mt-0.5">Subject marks tabulation, grading, and published results</p>
            </div>
          </div>
          <div className="flex items-start gap-3 p-4">
            <FileCheck2 className="size-4 text-primary shrink-0 mt-0.5" strokeWidth={1.75} />
            <div>
              <p className="text-[13px] font-medium text-foreground">Verified Institutional Documents</p>
              <p className="text-xs text-text-muted mt-0.5">Fee receipts, payslips, admit cards, and certificates</p>
            </div>
          </div>
        </div>
      </div>

      <p className="text-xs text-text-muted">
        {INSTITUTION_DEFAULTS.address}
      </p>
    </aside>
  );
}

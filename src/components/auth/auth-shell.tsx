"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ThemeToggleButton } from "@/components/layout/header";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { AcademicVectorCanvas } from "@/components/auth/academic-vector-canvas";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn, formatInstitutionName, sanitizeLogoUrl } from "@/lib/utils";

export const DEFAULT_INSTITUTION_NAME = INSTITUTION_DEFAULTS.name;

export interface InstitutionBrandingProps {
  institutionName?: string | null;
  institutionLogoUrl?: string | null;
  establishedYear?: string | null;
}

export function AuthInstitutionHeader({
  institutionName,
  institutionLogoUrl,
  className,
}: {
  institutionName: string;
  institutionLogoUrl?: string | null;
  className?: string;
}) {
  const formattedName = formatInstitutionName(institutionName, DEFAULT_INSTITUTION_NAME);

  return (
    <div className={cn("flex items-center gap-2.5 min-w-0", className)}>
      <InstitutionCrest
        logoUrl={institutionLogoUrl}
        institutionName={formattedName}
        size="sm"
      />
      <p
        data-heading="true"
        className="text-[14px] font-semibold tracking-[-0.015em] text-foreground leading-tight truncate"
      >
        {formattedName}
      </p>
    </div>
  );
}

export interface AuthSplitLayoutProps extends InstitutionBrandingProps {
  canvasMotto?: string;
  audience?: "staff" | "portal";
  children: React.ReactNode;
}

/**
 * Calm split-screen authentication frame with unified mobile masthead
 * and zero duplicate institution branding across columns.
 */
export function AuthSplitLayout({
  institutionName,
  institutionLogoUrl,
  establishedYear,
  canvasMotto,
  audience = "staff",
  children,
}: AuthSplitLayoutProps) {
  const resolvedName = formatInstitutionName(
    institutionName,
    DEFAULT_INSTITUTION_NAME
  );

  const safeLogoUrl = sanitizeLogoUrl(institutionLogoUrl);

  return (
    <main
      id="main-content"
      className="flex min-h-dvh w-full flex-col overflow-x-hidden bg-background text-foreground lg:grid lg:grid-cols-[1.05fr_0.95fr]"
    >
      {/* Single unified mobile header bar */}
      <header className="lg:hidden sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-background px-4">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            aria-label="Back to home"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-foreground transition-colors -ml-1"
          >
            <ArrowLeft className="size-4.5" strokeWidth={1.8} />
          </Link>
          <AuthInstitutionHeader
            institutionName={resolvedName}
            institutionLogoUrl={safeLogoUrl}
          />
        </div>
        <ThemeToggleButton className="size-9.5" />
      </header>

      <div className="hidden lg:block lg:min-h-dvh">
        <AcademicVectorCanvas
          variant="full"
          audience={audience}
          institutionName={resolvedName}
          institutionLogoUrl={safeLogoUrl}
          establishedYear={establishedYear}
          motto={canvasMotto}
        />
      </div>

      <section className="flex flex-1 lg:min-h-dvh w-full flex-col justify-between bg-background px-5 py-6 sm:px-8 sm:py-8 lg:px-12 xl:px-16">
        <div className="hidden lg:flex mx-auto w-full max-w-[400px] items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center gap-1.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <ThemeToggleButton />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-start pt-2 sm:pt-6 lg:justify-center lg:pt-0 lg:py-8">
          {children}
        </div>

        <footer className="mx-auto flex w-full max-w-[400px] flex-wrap items-center justify-between gap-2 pt-8 pb-1 text-[12.5px] text-text-muted">
          <span className="truncate">{resolvedName}</span>
          <Link
            href="/verify"
            className="hover:text-foreground transition-colors hover:underline"
          >
            Verify Document
          </Link>
        </footer>
      </section>
    </main>
  );
}

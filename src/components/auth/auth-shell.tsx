"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowLeft, GraduationCap } from "lucide-react";
import { ThemeToggleButton } from "@/components/layout/header";
import { cn, sanitizeLogoUrl } from "@/lib/utils";

const AcademicVectorCanvas = dynamic(
  () =>
    import("@/components/auth/academic-vector-canvas").then(
      (m) => m.AcademicVectorCanvas
    ),
  { ssr: false }
);

export const DEFAULT_INSTITUTION_NAME = "Institutional Portal";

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
  const safeLogoUrl = sanitizeLogoUrl(institutionLogoUrl);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const showLogo = Boolean(safeLogoUrl && failedLogoUrl !== safeLogoUrl);

  return (
    <div className={cn("flex items-center gap-3 min-w-0", className)}>
      <div className="size-9.5 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 border border-primary/20 shadow-xs overflow-hidden">
        {showLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeLogoUrl ?? ""}
            alt={`${institutionName} crest`}
            onError={() => setFailedLogoUrl(safeLogoUrl)}
            className="size-full object-contain bg-white p-1"
          />
        ) : (
          <GraduationCap className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
        )}
      </div>
      <p
        data-heading="true"
        className="text-sm font-bold tracking-tight text-foreground leading-tight truncate"
      >
        {institutionName}
      </p>
    </div>
  );
}

export interface AuthSplitLayoutProps extends InstitutionBrandingProps {
  canvasMotto?: string;
  children: React.ReactNode;
}

/**
 * Seamless split-screen auth frame (`@isaiahbjork/app-sign-in` pattern):
 * eliminates nested card-in-a-box chrome while adding quick Home & Theme controls.
 */
export function AuthSplitLayout({
  institutionName,
  institutionLogoUrl,
  establishedYear,
  canvasMotto,
  children,
}: AuthSplitLayoutProps) {
  const resolvedName =
    institutionName && institutionName.trim().length > 0
      ? institutionName.trim()
      : DEFAULT_INSTITUTION_NAME;

  const safeLogoUrl = sanitizeLogoUrl(institutionLogoUrl);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  return (
    <main
      id="main-content"
      className="flex min-h-screen w-full flex-col overflow-x-hidden bg-background text-foreground lg:grid lg:grid-cols-[1.08fr_0.92fr]"
    >
      {/* Compact mobile institution bar (avoids mounting 432-line animated vector canvas on phones) */}
      <div className="lg:hidden border-b border-border bg-sidebar px-5 py-3.5">
        <AuthInstitutionHeader
          institutionName={resolvedName}
          institutionLogoUrl={safeLogoUrl}
        />
      </div>

      <div className="hidden lg:block lg:min-h-screen">
        {isDesktop && (
          <AcademicVectorCanvas
            variant="full"
            institutionName={resolvedName}
            institutionLogoUrl={safeLogoUrl}
            establishedYear={establishedYear}
            motto={canvasMotto}
          />
        )}
      </div>

      <section className="flex flex-1 lg:min-h-screen w-full flex-col justify-between bg-background px-5 py-4 sm:px-8 sm:py-6 lg:px-10 xl:px-14">
        <div className="mx-auto flex w-full max-w-[400px] items-center justify-between gap-2 pt-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-text-muted hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            <span>Home</span>
          </Link>
          <ThemeToggleButton />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-6">
          <AuthInstitutionHeader
            institutionName={resolvedName}
            institutionLogoUrl={safeLogoUrl}
            className="hidden lg:flex mb-6"
          />
          {children}
        </div>

        <footer className="mx-auto flex w-full max-w-[400px] flex-wrap items-center justify-between gap-2 pb-2 text-xs text-text-muted">
          <span className="truncate">{resolvedName}</span>
          <Link
            href="/verify"
            className="hover:text-foreground transition-colors underline-offset-2 hover:underline"
          >
            Verify Document
          </Link>
        </footer>
      </section>
    </main>
  );
}

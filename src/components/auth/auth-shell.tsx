"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AcademicVectorCanvas } from "@/components/auth/academic-vector-canvas";
import {
  GW_BRAND_TEXT,
  GW_CARD,
  GW_WRAP,
  GatewayThemeSwitch,
  StarLattice,
  getDhakaYear,
} from "@/components/landing/gateway-chrome";
import { landingDisplay } from "@/components/landing/landing-fonts";
import { InstitutionCrest, PublicHeader } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import { cn, formatInstitutionName, sanitizeLogoUrl } from "@/lib/utils";

export const DEFAULT_INSTITUTION_NAME = INSTITUTION_DEFAULTS.name;

export const AUTH_FIELD =
  "h-12 w-full rounded-lg border border-border-strong bg-background px-3.5 text-[16px] text-foreground placeholder:text-text-muted transition-colors duration-150 focus-visible:border-[var(--gw-link)] aria-[invalid=true]:border-[var(--danger-text)] disabled:cursor-not-allowed disabled:opacity-60";

export const AUTH_LABEL = "block text-[14px] font-semibold text-foreground";
export const AUTH_HINT = "text-[13.5px] leading-[1.5] text-text-secondary";
export const AUTH_ERR = "text-[13.5px] font-medium text-[var(--danger-text)]";
export const AUTH_CHECKBOX =
  "data-[state=checked]:border-[var(--gw-btn-bg)] data-[state=checked]:bg-[var(--gw-btn-bg)] data-[state=checked]:text-[var(--gw-btn-fg)]";

export interface InstitutionBrandingProps {
  branding?: Partial<PublicSchoolBranding> | null;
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
  const formattedName = formatInstitutionName(
    institutionName,
    DEFAULT_INSTITUTION_NAME
  );

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 xl:gap-3", className)}>
      <InstitutionCrest
        logoUrl={institutionLogoUrl}
        institutionName={formattedName}
        size="md"
      />
      <span className={GW_BRAND_TEXT}>{formattedName}</span>
    </div>
  );
}

export interface GatewayAuthLayoutProps extends InstitutionBrandingProps {
  audience?: "staff" | "portal";
  eyebrow?: string;
  heading?: string;
  description?: string;
  canvasMotto?: string;
  children: React.ReactNode;
}

export type AuthSplitLayoutProps = GatewayAuthLayoutProps;

/**
 * Editorial Slate & Indigo authentication frame matching DESIGN.md ("The Orderly Academy").
 * Keeps staff and guardian authentication surfaces strictly separated.
 */
export function GatewayAuthLayout({
  branding,
  institutionName,
  institutionLogoUrl,
  establishedYear,
  audience = "staff",
  eyebrow,
  heading,
  description,
  canvasMotto,
  children,
}: GatewayAuthLayoutProps) {
  const resolvedName = formatInstitutionName(
    branding?.name ?? institutionName,
    DEFAULT_INSTITUTION_NAME
  );
  const safeLogoUrl = sanitizeLogoUrl(branding?.logo_url ?? institutionLogoUrl);
  const resolvedEstYear =
    (branding?.established_year ?? establishedYear)
      ?.trim()
      .replace(/^est\.?\s*/i, "")
      .trim() || INSTITUTION_DEFAULTS.establishedYear;
  const currentYear = getDhakaYear();
  const eiin = branding?.eiin?.trim() || "";

  const footerLinks =
    audience === "portal"
      ? [
          { href: "/", label: "Home" },
          { href: "/notices", label: "Notices" },
          { href: "/verify", label: "Verify document" },
          { href: "/admission", label: "Apply online" },
        ]
      : [
          { href: "/", label: "Home" },
          { href: "/verify", label: "Verify document" },
        ];

  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw flex min-h-dvh flex-col bg-background text-foreground"
      )}
    >
      {audience === "portal" ? (
        <PublicHeader branding={branding} />
      ) : (
        <header className="sticky top-0 z-30 border-b border-border bg-background">
          <div
            className={cn(
              GW_WRAP,
              "flex h-[68px] items-center justify-between gap-3"
            )}
          >
            <Link href="/" className="min-w-0 rounded-lg py-1">
              <AuthInstitutionHeader
                institutionName={resolvedName}
                institutionLogoUrl={safeLogoUrl}
              />
            </Link>

            <nav
              aria-label="Authentication navigation"
              className="flex shrink-0 items-center gap-1 sm:gap-2"
            >
              <GatewayThemeSwitch />
              <Link
                href="/"
                className="taste-link min-h-11 px-2 text-[14.5px] font-medium text-text-secondary hover:text-[var(--gw-link)]"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Back to home</span>
                <span className="sm:hidden">Home</span>
              </Link>
            </nav>
          </div>
        </header>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className="relative flex flex-1 items-center overflow-hidden outline-none"
      >
        <StarLattice className="absolute inset-y-0 right-0 hidden w-[56%] opacity-[0.07] [mask-image:linear-gradient(to_left,black,transparent_85%)] lg:block" />

        <div className={cn(GW_WRAP, "relative w-full py-8 sm:py-12 lg:py-14")}>
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
            <div className="taste-hero-rise lg:col-span-6">
              <AcademicVectorCanvas
                audience={audience}
                eyebrow={eyebrow}
                heading={heading}
                description={description}
                motto={canvasMotto}
                branding={branding}
                establishedYear={resolvedEstYear}
              />
            </div>

            <div className="taste-hero-rise-delay-1 lg:col-span-6">
              <div
                className={cn(
                  GW_CARD,
                  "w-full max-w-[480px] p-6 sm:p-8 lg:ml-auto lg:p-9"
                )}
              >
                {children}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-border bg-background">
        <div
          className={cn(
            GW_WRAP,
            "flex flex-col gap-3 py-5 text-[13.5px] text-text-secondary sm:flex-row sm:items-center sm:justify-between"
          )}
        >
          <p className="tabular-nums">
            &copy; {currentYear} {resolvedName} &middot; Established{" "}
            {resolvedEstYear}
            {eiin ? ` · EIIN ${eiin}` : ""}
          </p>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-6 gap-y-1"
          >
            {footerLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

export const AuthSplitLayout = GatewayAuthLayout;

export function AuthPageFallback() {
  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw flex min-h-dvh flex-col bg-background text-foreground"
      )}
    >
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div
          className={cn(
            GW_WRAP,
            "flex h-[68px] items-center justify-between gap-3"
          )}
        >
          <div className="flex items-center gap-3">
            <div className="size-9.5 rounded-lg bg-skeleton animate-pulse" />
            <div className="h-5 w-44 rounded-md bg-skeleton animate-pulse" />
          </div>
          <div className="flex items-center gap-2">
            <div className="size-11 rounded-lg bg-skeleton animate-pulse" />
            <div className="h-5 w-24 rounded-md bg-skeleton animate-pulse" />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 items-center outline-none"
      >
        <div className={cn(GW_WRAP, "w-full py-8 sm:py-12 lg:py-14")}>
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
            <div className="space-y-4 lg:col-span-6">
              <div className="h-4 w-40 rounded-md bg-skeleton animate-pulse" />
              <div className="h-12 w-72 rounded-md bg-skeleton animate-pulse" />
              <div className="h-5 w-full max-w-md rounded-md bg-skeleton animate-pulse" />
              <div className="hidden lg:block pt-4 space-y-3 max-w-md">
                <div className="h-14 w-full rounded-lg bg-skeleton animate-pulse" />
                <div className="h-14 w-full rounded-lg bg-skeleton animate-pulse" />
                <div className="h-14 w-full rounded-lg bg-skeleton animate-pulse" />
              </div>
            </div>

            <div className="lg:col-span-6">
              <div
                className={cn(
                  GW_CARD,
                  "w-full max-w-[480px] space-y-5 p-6 sm:p-8 lg:ml-auto lg:p-9"
                )}
              >
                <div className="h-6 w-48 rounded-md bg-skeleton animate-pulse" />
                <div className="h-4 w-64 rounded-md bg-skeleton animate-pulse" />
                <div className="h-12 w-full rounded-lg bg-skeleton animate-pulse" />
                <div className="h-12 w-full rounded-lg bg-skeleton animate-pulse" />
                <div className="h-12 w-full rounded-lg bg-primary/20 animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

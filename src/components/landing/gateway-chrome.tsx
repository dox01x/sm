"use client";

import * as React from "react";
import { useEffect, useId } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { ExternalLink, Moon, Sun } from "lucide-react";
import { cn, sanitizeLogoUrl } from "@/lib/utils";
import { getDhakaYear } from "@/lib/date-utils";
import { SURFACE_CARD } from "@/components/ui/surface";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";

export { getDhakaYear };

export const GW_WRAP = "mx-auto w-full max-w-[1240px] px-5 sm:px-6 xl:px-12";
export const GW_H2 = "gw-display text-[clamp(1.9rem,3.4vw,2.75rem)] leading-[1.06] text-balance";
export const GW_BRAND_TEXT =
  "gw-display truncate max-w-[232px] text-[15px] leading-none sm:max-w-none sm:text-[17.5px] xl:text-[19px]";

/** Escapes, restores trigger focus, closes on desktop breakpoint, and locks background scroll while mobile nav is open. */
export function useGatewayDrawer(
  open: boolean,
  setOpen: React.Dispatch<React.SetStateAction<boolean>>,
  triggerRef?: React.RefObject<HTMLButtonElement | null>
) {
  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        requestAnimationFrame(() => {
          triggerRef?.current?.focus();
        });
      }
    };
    const mql = window.matchMedia("(min-width: 1024px)");
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    mql.addEventListener("change", onMediaChange);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
      window.removeEventListener("keydown", onKey);
      mql.removeEventListener("change", onMediaChange);
    };
  }, [open, setOpen, triggerRef]);
}

const BTN_BASE =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-6 text-[15px] font-semibold whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 active:translate-y-px motion-reduce:transition-none";
export const GW_BTN_PRIMARY = `${BTN_BASE} bg-[var(--gw-btn-bg)] text-[var(--gw-btn-fg)] hover:bg-[var(--gw-btn-hover)]`;
export const GW_BTN_SECONDARY = `${BTN_BASE} border border-border-strong bg-card text-foreground hover:border-[var(--gw-link)] hover:text-[var(--gw-link)]`;
export const GW_CARD = SURFACE_CARD;

/** Quiet eight-point star lattice, drawn in neutral ink. Decorative only. */
export function StarLattice({ className }: { className?: string }) {
  const patternId = useId();
  return (
    <svg
      aria-hidden="true"
      className={cn("pointer-events-none text-foreground", className)}
      width="100%"
      height="100%"
    >
      <defs>
        <pattern id={patternId} width="72" height="72" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="12" y="12" width="48" height="48" />
            <rect x="12" y="12" width="48" height="48" transform="rotate(45 36 36)" />
            <circle cx="36" cy="36" r="6" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

export function GatewayThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Switch between light and dark theme"
      title="Switch between light and dark theme"
      className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg text-foreground transition-colors hover:bg-[var(--gw-tint)] hover:text-[var(--gw-link)] motion-reduce:transition-none"
    >
      <Sun className="size-[18px] dark:hidden" strokeWidth={1.75} aria-hidden="true" />
      <Moon className="hidden size-[18px] dark:block" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

interface GatewayFooterProps {
  schoolName: string;
  establishedYear?: string;
  currentYear?: string;
  branding?: Partial<PublicSchoolBranding> | null;
  staffHref?: string;
  isStaffSignedIn?: boolean;
}

export function GatewayFooter({
  schoolName,
  establishedYear,
  currentYear,
  branding,
  staffHref = "/login",
  isStaffSignedIn = false,
}: GatewayFooterProps) {
  const mainWebsiteUrl = sanitizeLogoUrl(branding?.website);
  const yearLabel = currentYear || getDhakaYear();
  const estLabel =
    establishedYear?.trim() ||
    branding?.established_year?.trim().replace(/^est\.?\s*/i, "").trim() ||
    "";
  const metaParts = [
    estLabel ? `Established ${estLabel}` : null,
    branding?.school_code?.trim()
      ? `Institution code ${branding.school_code.trim()}`
      : null,
    branding?.eiin?.trim() ? `EIIN ${branding.eiin.trim()}` : null,
  ].filter(Boolean);

  return (
    <footer className="border-t border-border bg-background">
      <div
        className={cn(
          GW_WRAP,
          "flex flex-col gap-8 py-10 md:flex-row md:items-center md:justify-between"
        )}
      >
        {(schoolName || metaParts.length > 0) && (
          <div>
            {schoolName && <p className="gw-display text-[19px] leading-snug">{schoolName}</p>}
            {metaParts.length > 0 && (
              <p className="mt-1.5 text-[14px] text-text-secondary">
                {metaParts.join(" · ")}
              </p>
            )}
          </div>
        )}
        <nav aria-label="Footer" className="flex flex-wrap gap-x-7 gap-y-1 text-[14.5px]">
          <Link
            href="/admission"
            className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
          >
            Apply online
          </Link>
          <Link
            href="/notices"
            className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
          >
            Notices
          </Link>
          <Link
            href="/verify"
            className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
          >
            Verify document
          </Link>
          <Link
            href="/portal/login"
            className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
          >
            Guardian Portal
          </Link>
          <Link
            href={staffHref}
            className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
          >
            {isStaffSignedIn ? "Dashboard" : "Staff Sign In"}
          </Link>
          {mainWebsiteUrl && (
            <a
              href={mainWebsiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="taste-link min-h-11 text-text-secondary hover:text-[var(--gw-link)]"
            >
              <span>Main website</span>
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </nav>
      </div>
      <div className="border-t border-border">
        <div
          className={cn(
            GW_WRAP,
            "flex flex-col gap-2 py-4 text-[13px] text-text-secondary sm:flex-row sm:items-center sm:justify-between"
          )}
        >
          <p>
            &copy; {yearLabel}
            {schoolName ? ` ${schoolName}` : ""}
          </p>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
            <a
              href="https://bmeb.gov.bd"
              target="_blank"
              rel="noopener noreferrer"
              className="taste-link min-h-11 items-center gap-1 hover:text-[var(--gw-link)]"
            >
              <span>Madrasah Education Board</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
            <a
              href="https://dme.gov.bd"
              target="_blank"
              rel="noopener noreferrer"
              className="taste-link min-h-11 items-center gap-1 hover:text-[var(--gw-link)]"
            >
              <span>Directorate of Madrasah Education</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

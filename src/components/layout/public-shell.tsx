"use client";

import * as React from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ExternalLink,
  GraduationCap,
  LayoutGrid,
  Mail,
  MapPin,
  Menu,
  Phone,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import {
  cn,
  formatInstitutionName,
  sanitizeInstitutionalPhone,
  sanitizeLogoUrl,
} from "@/lib/utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";

export function InstitutionCrest({
  logoUrl,
  institutionName,
  size = "md",
  className,
}: {
  logoUrl?: string | null;
  institutionName: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const safeUrl = sanitizeLogoUrl(logoUrl);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(safeUrl && failedUrl !== safeUrl);

  const sizeClass =
    size === "sm"
      ? "size-8.5 rounded-lg"
      : size === "lg"
        ? "size-11 rounded-xl"
        : "size-9.5 rounded-lg";

  const iconClass =
    size === "sm" ? "size-4" : size === "lg" ? "size-5.5" : "size-4.5";

  const imgDimension = size === "sm" ? 34 : size === "lg" ? 44 : 38;

  return (
    <div
      className={cn(
        sizeClass,
        "flex shrink-0 items-center justify-center overflow-hidden border border-border bg-card text-primary shadow-2xs",
        className
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeUrl ?? ""}
          alt={`${institutionName} crest`}
          width={imgDimension}
          height={imgDimension}
          onError={() => setFailedUrl(safeUrl)}
          className="size-full object-contain p-1"
        />
      ) : (
        <GraduationCap className={iconClass} strokeWidth={1.75} aria-hidden="true" />
      )}
    </div>
  );
}

export interface PublicHeaderProps {
  branding?: Partial<PublicSchoolBranding> | null;
  isStaffSignedIn?: boolean;
}

export function PublicHeader({
  branding,
  isStaffSignedIn = false,
}: PublicHeaderProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    const mql = window.matchMedia("(min-width: 768px)");
    const onMediaChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    mql.addEventListener("change", onMediaChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      mql.removeEventListener("change", onMediaChange);
    };
  }, [mobileMenuOpen]);

  const schoolName = formatInstitutionName(branding?.name, INSTITUTION_DEFAULTS.name);
  const establishedYear = branding?.established_year
    ?.trim()
    .replace(/^est\.?\s*/i, "")
    .trim();
  const mainWebsiteUrl = sanitizeLogoUrl(branding?.website);
  const admissionUrl = sanitizeLogoUrl(branding?.admission_url) || mainWebsiteUrl;
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffLabel = isStaffSignedIn ? "Dashboard" : "Staff Sign In";

  const navItems = [
    { href: "/notices", label: "Notices", active: pathname?.startsWith("/notices") },
    { href: "/verify", label: "Verify Document", active: pathname?.startsWith("/verify") },
    {
      href: "/portal/login",
      label: "Guardian Portal",
      active: pathname?.startsWith("/portal"),
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          onClick={() => setMobileMenuOpen(false)}
          className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <InstitutionCrest
            logoUrl={branding?.logo_url}
            institutionName={schoolName}
            size="md"
          />
          <div className="min-w-0">
            <p
              data-heading="true"
              className="truncate text-[14.5px] sm:text-[15px] font-semibold tracking-[-0.015em] text-foreground leading-tight"
            >
              {schoolName}
            </p>
            {establishedYear && (
              <p className="mt-0.5 text-[11.5px] leading-none text-text-muted tabular-nums">
                Est. {establishedYear}
              </p>
            )}
          </div>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
        >
          <div className="hidden md:flex items-center gap-1 mr-1">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-lg px-3 text-[13.5px] transition-colors",
                  item.active
                    ? "bg-surface-sunken font-semibold text-foreground"
                    : "font-medium text-text-secondary hover:bg-surface-hover hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            ))}
            {admissionUrl && (
              <a
                href={admissionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden lg:inline-flex h-9 items-center gap-1 rounded-lg px-3 text-[13.5px] font-medium text-text-secondary hover:bg-surface-hover hover:text-foreground transition-colors"
              >
                <span>Admission</span>
                <ExternalLink className="size-3.5 text-text-muted" aria-hidden="true" />
              </a>
            )}
          </div>

          <ThemeToggleButton className="size-10 md:size-9.5" />

          <Button
            asChild
            size="sm"
            className="hidden sm:inline-flex h-9.5 px-3.5 text-[13.5px]"
          >
            <Link href={staffHref}>
              {isStaffSignedIn && <LayoutGrid className="size-3.5" aria-hidden="true" />}
              <span>{staffLabel}</span>
            </Link>
          </Button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="md:hidden inline-flex size-10 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? (
              <X className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
            ) : (
              <Menu className="size-4.5" strokeWidth={1.8} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      {/* Clean mobile dropdown menu with full 44px touch rows */}
      {mobileMenuOpen && (
        <div
          id="public-mobile-nav"
          className="md:hidden border-t border-border bg-card px-4 py-3 shadow-[var(--shadow-menu)]"
        >
          <div className="flex flex-col gap-1">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              aria-current={pathname === "/" ? "page" : undefined}
              className={cn(
                "flex min-h-[44px] items-center rounded-lg px-3 text-[14px] transition-colors",
                pathname === "/"
                  ? "bg-surface-sunken font-semibold text-foreground"
                  : "font-medium text-text-secondary hover:bg-surface-hover hover:text-foreground"
              )}
            >
              Home
            </Link>
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "flex min-h-[44px] items-center rounded-lg px-3 text-[14px] transition-colors",
                  item.active
                    ? "bg-surface-sunken font-semibold text-foreground"
                    : "font-medium text-text-secondary hover:bg-surface-hover hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            ))}
            {admissionUrl && (
              <a
                href={admissionUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[44px] items-center justify-between rounded-lg px-3 text-[14px] font-medium text-text-secondary hover:bg-surface-hover hover:text-foreground transition-colors"
              >
                <span>Online Admission</span>
                <ExternalLink className="size-4 text-text-muted" aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-border sm:hidden">
            <Button asChild className="w-full h-11 text-[14px]">
              <Link href={staffHref} onClick={() => setMobileMenuOpen(false)}>
                {staffLabel}
              </Link>
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

export interface PublicFooterProps {
  branding?: Partial<PublicSchoolBranding> | null;
}

export function PublicFooter({ branding }: PublicFooterProps) {
  const schoolName = formatInstitutionName(branding?.name, INSTITUTION_DEFAULTS.name);
  const address = branding?.address?.trim() || INSTITUTION_DEFAULTS.address;
  const safePhone = sanitizeInstitutionalPhone(branding?.phone);
  const email = branding?.email?.trim() || "";
  const schoolCode = branding?.school_code?.trim() || "";
  const mainWebsiteUrl = sanitizeLogoUrl(branding?.website);

  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2 max-w-xl">
            <p className="text-[14px] font-semibold text-foreground">
              {schoolName}
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-5 gap-y-1.5 text-[13px] text-text-muted">
              {address && (
                <span className="inline-flex items-start gap-1.5">
                  <MapPin className="size-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{address}</span>
                </span>
              )}
              {safePhone && (
                <a
                  href={`tel:${safePhone}`}
                  className="inline-flex items-center gap-1.5 tabular-nums hover:text-foreground transition-colors"
                >
                  <Phone className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{safePhone}</span>
                </a>
              )}
              {email && (
                <a
                  href={`mailto:${email}`}
                  className="inline-flex items-center gap-1.5 hover:text-foreground transition-colors"
                >
                  <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{email}</span>
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-5 gap-y-2 text-[13px] text-text-muted md:justify-end">
            <Link href="/notices" className="hover:text-foreground transition-colors py-0.5">
              Notices
            </Link>
            <Link href="/verify" className="hover:text-foreground transition-colors py-0.5">
              Verify Document
            </Link>
            <Link href="/portal/login" className="hover:text-foreground transition-colors py-0.5">
              Guardian Portal
            </Link>
            {mainWebsiteUrl && (
              <a
                href={mainWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors py-0.5"
              >
                <span>Main Website</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>

        <div className="mt-6 pt-5 border-t border-border/80 flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-muted">
          <span>
            &copy; {new Date().getFullYear()} {schoolName}
          </span>
          {schoolCode && (
            <span className="tabular-nums">Institution Code {schoolCode}</span>
          )}
        </div>
      </div>
    </footer>
  );
}

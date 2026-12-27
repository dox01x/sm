"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, Menu, X } from "lucide-react";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn, formatInstitutionName, sanitizeLogoUrl } from "@/lib/utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import {
  GW_BRAND_TEXT,
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
  GW_WRAP,
  GatewayFooter,
  GatewayThemeSwitch,
  useGatewayDrawer,
} from "@/components/landing/gateway-chrome";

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
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useGatewayDrawer(mobileMenuOpen, setMobileMenuOpen, menuButtonRef);

  const schoolName = formatInstitutionName(branding?.name, INSTITUTION_DEFAULTS.name);
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffLabel = isStaffSignedIn ? "Dashboard" : "Staff Sign In";
  const isAdmissionActive = Boolean(pathname?.startsWith("/admission"));

  const navItems = [
    { href: "/", label: "Home", active: pathname === "/" },
    { href: "/notices", label: "Notices", active: pathname?.startsWith("/notices") },
    { href: "/verify", label: "Verify", active: pathname?.startsWith("/verify") },
    { href: "/portal/login", label: "Guardian Portal", active: pathname?.startsWith("/portal") },
  ];

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <>
      {mobileMenuOpen && <div aria-hidden="true" className="h-[69px] shrink-0 lg:hidden" />}
      <header
        className={cn(
          mobileMenuOpen ? "fixed inset-x-0 top-0 z-50" : "sticky top-0 z-30",
          "border-b border-border bg-background"
        )}
      >
      <div className={cn(GW_WRAP, "flex h-[68px] items-center justify-between gap-3")}>
        <Link
          href="/"
          onClick={closeMenu}
          className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 xl:gap-3"
        >
          <InstitutionCrest
            logoUrl={branding?.logo_url}
            institutionName={schoolName}
            size="md"
          />
          <span className={GW_BRAND_TEXT}>{schoolName}</span>
        </Link>

        <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1">
          <div className="mr-2 hidden items-center gap-5 lg:flex xl:mr-4 xl:gap-7">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "taste-link whitespace-nowrap py-2 text-[14.5px] font-medium xl:text-[15px]",
                  item.active
                    ? "text-[var(--gw-link)] after:scale-x-100"
                    : "text-text-secondary hover:text-[var(--gw-link)]"
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>

          <GatewayThemeSwitch />

          <Link
            href={staffHref}
            className="hidden min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-[14px] font-semibold text-foreground transition-colors hover:text-[var(--gw-link)] sm:inline-flex xl:px-3 xl:text-[14.5px] motion-reduce:transition-none"
          >
            {staffLabel}
          </Link>

          <Link
            href="/admission"
            aria-current={isAdmissionActive ? "page" : undefined}
            className={cn(
              isAdmissionActive
                ? cn(GW_BTN_SECONDARY, "border-[var(--gw-link)] text-[var(--gw-link)]")
                : GW_BTN_PRIMARY,
              "hidden min-h-11 px-3.5 text-[14px] sm:inline-flex xl:px-4 xl:text-[14.5px]"
            )}
          >
            Apply online
          </Link>

          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-nav"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong lg:hidden"
          >
            {mobileMenuOpen ? (
              <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Menu className="size-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>

      {mobileMenuOpen && (
        <nav
          id="public-mobile-nav"
          aria-label="Mobile navigation"
          className="fixed inset-x-0 top-[69px] bottom-0 z-40 overflow-y-auto overscroll-contain bg-background lg:hidden"
        >
          <div className={cn(GW_WRAP, "flex flex-col py-4")}>
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMenu}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 items-center border-b border-border text-[16px] font-medium last:border-b-0",
                  item.active && "text-[var(--gw-link)]"
                )}
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:hidden">
              <Link
                href="/admission"
                onClick={closeMenu}
                aria-current={isAdmissionActive ? "page" : undefined}
                className={
                  isAdmissionActive
                    ? cn(GW_BTN_SECONDARY, "border-[var(--gw-link)] text-[var(--gw-link)]")
                    : GW_BTN_PRIMARY
                }
              >
                Apply online
              </Link>
              <Link href={staffHref} onClick={closeMenu} className={GW_BTN_SECONDARY}>
                {staffLabel}
              </Link>
            </div>
          </div>
        </nav>
      )}
      </header>
    </>
  );
}

export interface PublicFooterProps {
  branding?: Partial<PublicSchoolBranding> | null;
  isStaffSignedIn?: boolean;
}

export function PublicFooter({
  branding,
  isStaffSignedIn = false,
}: PublicFooterProps) {
  const schoolName = formatInstitutionName(branding?.name, INSTITUTION_DEFAULTS.name);
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";

  return (
    <GatewayFooter
      schoolName={schoolName}
      branding={branding}
      staffHref={staffHref}
      isStaffSignedIn={isStaffSignedIn}
    />
  );
}

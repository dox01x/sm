"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Check,
  Mail,
  MapPin,
  Menu,
  Phone,
  X,
} from "lucide-react";
import { InstitutionCrest } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import type { AdmissionProgramme } from "@/lib/admission";
import {
  cn,
  formatInstitutionName,
  sanitizeInstitutionalPhone,
  sanitizeLogoUrl,
} from "@/lib/utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import { landingDisplay } from "./landing-fonts";
import { AdmissionForm } from "./admission-form";
import {
  GW_BRAND_TEXT,
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
  GW_WRAP,
  GatewayFooter,
  GatewayThemeSwitch,
  getDhakaYear,
  useGatewayDrawer,
} from "./gateway-chrome";

interface PublicAdmissionPageProps {
  branding: PublicSchoolBranding;
  isStaffSignedIn: boolean;
  initialProgramme?: AdmissionProgramme;
}

const ADMISSION_NAV = [
  { href: "/", label: "Home" },
  { href: "/notices", label: "Notices" },
  { href: "/verify", label: "Verify" },
  { href: "/portal/login", label: "Guardian Portal" },
] as const;

const ADMISSION_STEPS = [
  {
    title: "Submit this form",
    text: "Complete the student and guardian details for the current academic session.",
  },
  {
    title: "Office confirmation call",
    text: "Our office contacts the guardian to confirm open seats and the assessment date.",
  },
  {
    title: "Short placement check",
    text: "The student attends a brief oral or written placement check at the campus office.",
  },
  {
    title: "Enrolment and receipt",
    text: "Pay the admission fee, collect the official office receipt, and receive a roll number.",
  },
] as const;

const REQUIRED_DOCUMENTS = [
  "A clear digital photograph of the student (required to upload)",
  "Birth registration or parent NID copy (can be attached now or brought to the office)",
  "Previous school or madrasah transfer certificate, if transferring",
] as const;

export function PublicAdmissionPage({
  branding,
  isStaffSignedIn,
  initialProgramme,
}: PublicAdmissionPageProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);
  const currentYear = getDhakaYear();
  const academicYear = branding.current_academic_year?.trim() || currentYear;
  const establishedYear =
    branding.established_year?.trim().replace(/^est\.?\s*/i, "").trim() ||
    INSTITUTION_DEFAULTS.establishedYear;
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const address = branding.address?.trim() || INSTITUTION_DEFAULTS.address;
  const email = branding.email?.trim() || "";
  const mainWebsiteUrl = sanitizeLogoUrl(branding.website);
  const admissionUrl = sanitizeLogoUrl(branding.admission_url) || mainWebsiteUrl;
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const closeMenu = () => setMenuOpen(false);

  useGatewayDrawer(menuOpen, setMenuOpen);

  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw flex min-h-dvh flex-col bg-background text-foreground"
      )}
    >
      <header
        className={cn(
          menuOpen ? "fixed inset-x-0 top-0 z-50" : "sticky top-0 z-30",
          "border-b border-border bg-background"
        )}
      >
        <div className={cn(GW_WRAP, "flex h-[68px] items-center justify-between gap-3")}>
          <Link href="/" onClick={closeMenu} className="flex min-w-0 items-center gap-2.5 rounded-lg py-1 xl:gap-3">
            <InstitutionCrest
              logoUrl={branding.logo_url}
              institutionName={schoolName}
              size="md"
            />
            <span className={GW_BRAND_TEXT}>{schoolName}</span>
          </Link>

          <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1">
            <div className="mr-2 hidden items-center gap-5 lg:flex xl:mr-4 xl:gap-7">
              {ADMISSION_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="taste-link whitespace-nowrap py-2 text-[14.5px] font-medium text-text-secondary hover:text-[var(--gw-link)] xl:text-[15px]"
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
              {isStaffSignedIn ? "Dashboard" : "Staff Sign In"}
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="gw-admission-mobile-nav"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border-strong lg:hidden"
            >
              {menuOpen ? (
                <X className="size-5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Menu className="size-5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          </nav>
        </div>

        {menuOpen && (
          <nav
            id="gw-admission-mobile-nav"
            aria-label="Mobile navigation"
            className="fixed inset-x-0 top-[69px] bottom-0 z-40 overflow-y-auto overscroll-contain bg-background lg:hidden"
          >
            <div className={cn(GW_WRAP, "flex flex-col py-4")}>
              {ADMISSION_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeMenu}
                  className="flex min-h-12 items-center border-b border-border text-[16px] font-medium last:border-b-0"
                >
                  {item.label}
                </Link>
              ))}
              <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4 sm:hidden">
                <Link href={staffHref} onClick={closeMenu} className={GW_BTN_SECONDARY}>
                  {isStaffSignedIn ? "Dashboard" : "Staff Sign In"}
                </Link>
              </div>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 py-12 sm:py-16 lg:py-20 scroll-mt-20 outline-none">
        <div className={GW_WRAP}>
          <Link
            href="/"
            className="taste-link min-h-11 text-[15px] font-semibold text-[var(--gw-link)]"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to home</span>
          </Link>

          <div className="mt-6 max-w-[64ch]">
            <h1 className="gw-display text-balance text-[clamp(2.25rem,4.8vw,4rem)] leading-[1.03]">
              Online Admission
            </h1>
            <p className="mt-5 text-pretty text-[18px] leading-[1.6] text-text-secondary sm:text-[19px]">
              Apply for the {academicYear} academic session at {schoolName}. A guardian
              should fill in the form below; our office will call to confirm the
              placement check and fee details.
            </p>
          </div>

          <div className="mt-12 grid items-start gap-12 border-t border-border pt-12 lg:grid-cols-12 lg:gap-14">
            <aside className="space-y-10 lg:sticky lg:top-28 lg:col-span-4">
              <div>
                <h2 className="text-[19px] font-semibold">Admission process</h2>
                <ol className="mt-4 space-y-4">
                  {ADMISSION_STEPS.map((step, i) => (
                    <li key={step.title} className="flex items-start gap-3.5">
                      <span className="gw-display mt-0.5 w-5 shrink-0 text-[20px] leading-none text-[var(--gw-link)] tabular-nums">
                        {i + 1}
                      </span>
                      <div>
                        <p className="text-[15.5px] font-semibold leading-snug">{step.title}</p>
                        <p className="mt-1 text-[14.5px] leading-[1.55] text-text-secondary">
                          {step.text}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="border-t border-border pt-8">
                <h2 className="text-[19px] font-semibold">Documents to keep ready</h2>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-[1.55] text-text-secondary">
                  {REQUIRED_DOCUMENTS.map((doc) => (
                    <li key={doc} className="flex items-start gap-2.5">
                      <Check
                        className="mt-1 size-4 shrink-0 text-[var(--gw-link)]"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                      <span>{doc}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-border pt-8">
                <h2 className="text-[19px] font-semibold">Campus office</h2>
                <dl className="mt-4 space-y-3.5 text-[15px]">
                  <div className="flex items-start gap-3">
                    <MapPin
                      className="mt-0.5 size-4.5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="sr-only">Campus address</dt>
                      <dd className="text-text-secondary">{address}</dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <Calendar
                      className="mt-0.5 size-4.5 shrink-0 text-[var(--gw-link)]"
                      aria-hidden="true"
                    />
                    <div>
                      <dt className="sr-only">Office days</dt>
                      <dd className="text-text-secondary">
                        Saturday to Thursday (Closed Friday)
                      </dd>
                    </div>
                  </div>
                  {safePhone && (
                    <div className="flex items-start gap-3">
                      <Phone
                        className="mt-2.5 size-4.5 shrink-0 text-[var(--gw-link)]"
                        aria-hidden="true"
                      />
                      <div>
                        <dt className="sr-only">Office telephone</dt>
                        <dd className="tabular-nums">
                          <a
                            href={`tel:${safePhone}`}
                            className="taste-link min-h-11 items-center hover:text-[var(--gw-link)]"
                          >
                            {safePhone}
                          </a>
                        </dd>
                      </div>
                    </div>
                  )}
                  {email && (
                    <div className="flex items-start gap-3">
                      <Mail
                        className="mt-2.5 size-4.5 shrink-0 text-[var(--gw-link)]"
                        aria-hidden="true"
                      />
                      <div>
                        <dt className="sr-only">Official email</dt>
                        <dd className="break-all">
                          <a
                            href={`mailto:${email}`}
                            className="taste-link min-h-11 items-center hover:text-[var(--gw-link)]"
                          >
                            {email}
                          </a>
                        </dd>
                      </div>
                    </div>
                  )}
                </dl>
                {admissionUrl && (
                  <a
                    href={admissionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="taste-link mt-5 min-h-11 text-[15px] font-semibold text-[var(--gw-link)]"
                  >
                    <span>Prospectus and fee details</span>
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            </aside>

            <div className="lg:col-span-8">
              <AdmissionForm
                schoolName={schoolName}
                academicYear={academicYear}
                initialProgramme={initialProgramme}
                primaryButtonClass={GW_BTN_PRIMARY}
                secondaryButtonClass={GW_BTN_SECONDARY}
              />
            </div>
          </div>
        </div>
      </main>

      <GatewayFooter
        schoolName={schoolName}
        establishedYear={establishedYear}
        currentYear={currentYear}
        branding={branding}
        staffHref={staffHref}
        isStaffSignedIn={isStaffSignedIn}
      />
    </div>
  );
}

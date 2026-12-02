"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  FileSearch,
  GraduationCap,
  LayoutGrid,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";

interface InstitutionalGatewayProps {
  branding: PublicSchoolBranding;
  isStaffSignedIn: boolean;
}

function sanitizeUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("/") && !trimmed.startsWith("//")) ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  ) {
    return trimmed;
  }
  return null;
}

export function InstitutionalGateway({
  branding,
  isStaffSignedIn,
}: InstitutionalGatewayProps) {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [serialError, setSerialError] = useState<string | null>(null);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);

  const schoolName = branding.name?.trim() || INSTITUTION_DEFAULTS.name;
  const logoUrl = sanitizeUrl(branding.logo_url);
  const showLogo = Boolean(logoUrl && logoUrl !== failedLogoUrl);
  const academicYear = branding.current_academic_year?.trim() || "2026";
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffLabel = isStaffSignedIn ? "Open Dashboard" : "Staff Sign In";

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = serial.trim();
    if (!cleaned) {
      setSerialError("Enter a certificate, receipt, or payslip serial number.");
      return;
    }
    setSerialError(null);
    router.push(`/verify/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      {/* Quiet Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card overflow-hidden">
              {showLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoUrl ?? ""}
                  alt={schoolName}
                  onError={() => setFailedLogoUrl(logoUrl)}
                  className="size-full object-contain p-0.5"
                />
              ) : (
                <GraduationCap className="size-5 text-primary" strokeWidth={1.75} />
              )}
            </div>
            <div className="min-w-0">
              <p
                data-heading="true"
                className="truncate text-[14.5px] font-bold text-foreground tracking-[-0.01em]"
              >
                {schoolName}
              </p>
              {branding.established_year && (
                <p className="text-[11px] text-text-muted leading-none mt-0.5 font-mono">
                  Est. {branding.established_year}
                </p>
              )}
            </div>
          </Link>

          <nav
            aria-label="Gateway navigation"
            className="flex items-center gap-2 sm:gap-3 shrink-0"
          >
            <Link
              href="/portal/login"
              className="hidden sm:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Guardian Portal
            </Link>
            <Link
              href="/verify"
              className="hidden sm:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Verify Document
            </Link>
            <ThemeToggleButton />
            <Button asChild size="sm" className="gap-1.5">
              <Link href={staffHref}>
                {isStaffSignedIn && <LayoutGrid className="size-3.5" />}
                <span>{staffLabel}</span>
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Balanced Asymmetric Split Hero + Live Document Verification Card */}
        <section className="border-b border-border bg-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-7">
                <p className="text-xs font-medium text-text-muted tabular-nums mb-3">
                  Academic Session {academicYear}
                  {branding.eiin ? ` · EIIN ${branding.eiin}` : ""}
                  {branding.school_code ? ` · Code ${branding.school_code}` : ""}
                </p>

                <h1 className="text-[clamp(2rem,4vw,3rem)] font-semibold text-foreground leading-[1.12] tracking-[-0.025em]">
                  Academic records, attendance, and fee accounts for {schoolName}
                </h1>

                <p className="mt-4 text-[15.5px] sm:text-[16.5px] text-text-secondary leading-relaxed max-w-2xl">
                  {branding.government_text
                    ? `${branding.government_text}. `
                    : ""}
                  Sign in to the staff office portal, check student attendance and published marksheets, or verify official certificates and fee receipts.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Button asChild size="lg" className="gap-2">
                    <Link href={staffHref}>
                      <ShieldCheck className="size-4.5" />
                      <span>{staffLabel}</span>
                    </Link>
                  </Button>
                  <Button asChild size="lg" variant="outline" className="gap-2">
                    <Link href="/portal/login">
                      <Users className="size-4.5 text-text-muted" />
                      <span>Student &amp; Guardian Portal</span>
                    </Link>
                  </Button>
                </div>

                <div className="mt-10 pt-6 border-t border-border grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div>
                    <p className="text-xs font-medium text-text-muted">
                      Office &amp; Faculty
                    </p>
                    <p className="mt-1 text-[13.5px] font-medium text-foreground">
                      Attendance, exams, and payroll
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-text-muted">
                      Parents &amp; Students
                    </p>
                    <p className="mt-1 text-[13.5px] font-medium text-foreground">
                      Published results and fee receipts
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-text-muted">
                      Public Registry
                    </p>
                    <p className="mt-1 text-[13.5px] font-medium text-foreground">
                      Certificate and receipt lookup
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Instant Document Verification Tool */}
              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-[var(--shadow-card)]">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-sunken text-primary">
                      <FileSearch className="size-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-text-muted">
                        Public Registry
                      </p>
                      <h2 className="text-[17px] font-semibold text-foreground leading-snug">
                        Verify a Certificate or Receipt
                      </h2>
                    </div>
                  </div>

                  <p className="text-[13.5px] text-text-secondary leading-relaxed">
                    Confirm the authenticity of any Transfer Certificate, Testimonial, Marksheet, Fee Receipt, or Payslip issued by {schoolName}.
                  </p>

                  <form
                    onSubmit={handleVerifySubmit}
                    className="pt-5 mt-5 border-t border-border space-y-3"
                  >
                    <label
                      htmlFor="gateway-serial-input"
                      className="text-xs font-medium text-foreground block"
                    >
                      Document Serial or Reference Number
                    </label>
                    <div className="flex gap-2">
                      <Input
                        id="gateway-serial-input"
                        type="text"
                        value={serial}
                        onChange={(e) => {
                          setSerial(e.target.value);
                          if (serialError) setSerialError(null);
                        }}
                        placeholder="TC-2026-0042"
                        className="font-mono text-[13px]"
                      />
                      <Button type="submit" variant="secondary" className="shrink-0">
                        Verify
                      </Button>
                    </div>
                    {serialError && (
                      <p className="text-xs text-[var(--danger-text)]">{serialError}</p>
                    )}
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Institutional Services Overview (No Duplicate CTA Buttons) */}
        <section id="portals" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-foreground tracking-[-0.02em]">
              Institutional Portals
            </h2>
            <p className="mt-1 text-[13.5px] text-text-muted">
              Dedicated access for teachers, office staff, students, and guardians
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-3">
                  <ShieldCheck className="size-4.5 text-primary shrink-0" strokeWidth={1.75} />
                  <h3 className="text-[16px] font-semibold text-foreground">
                    Faculty &amp; Administration Office
                  </h3>
                </div>
                <p className="text-[13.5px] text-text-secondary leading-relaxed">
                  Maintain student rosters, record daily attendance, configure examinations, tabulate subject marks, collect tuition fees, and process monthly payroll.
                </p>
              </div>
              <div className="pt-4 mt-5 border-t border-border">
                <Link
                  href={staffHref}
                  className="text-[13.5px] font-medium text-primary hover:underline"
                >
                  {isStaffSignedIn ? "Go to Administration Dashboard" : "Go to Staff Sign In"}
                </Link>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-3">
                  <Users className="size-4.5 text-primary shrink-0" strokeWidth={1.75} />
                  <h3 className="text-[16px] font-semibold text-foreground">
                    Student &amp; Guardian Portal
                  </h3>
                </div>
                <p className="text-[13.5px] text-text-secondary leading-relaxed">
                  Sign in with Student Roll or ID and registered guardian mobile number to view daily attendance, published marksheets, admit cards, tuition dues, and notices.
                </p>
              </div>
              <div className="pt-4 mt-5 border-t border-border">
                <Link
                  href="/portal/login"
                  className="text-[13.5px] font-medium text-primary hover:underline"
                >
                  Open Student &amp; Guardian Sign In
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Institutional Footer */}
      <footer className="border-t border-border bg-card">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-center justify-between gap-4 text-[12.5px] text-text-muted">
          <div className="space-y-1">
            <p className="font-medium text-foreground flex items-center gap-1.5">
              <Building2 className="size-3.5 text-text-muted" />
              <span>{schoolName}</span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {branding.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3" /> {branding.address}
                </span>
              )}
              {safePhone && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="size-3" /> {safePhone}
                </span>
              )}
              {branding.email && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="size-3" /> {branding.email}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            {branding.school_code && (
              <span className="font-mono">Code: {branding.school_code}</span>
            )}
            <Link href="/verify" className="hover:text-foreground transition-colors">
              Document Verification
            </Link>
            <span>&copy; {new Date().getFullYear()} {schoolName}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

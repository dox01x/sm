"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  ExternalLink,
  FileSearch,
  Globe,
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
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";

interface InstitutionalGatewayProps {
  branding: PublicSchoolBranding;
  publicNotices?: PublicNoticeItem[];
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

function formatNoticeDate(raw: string): string {
  const formatted = formatDhakaDate(raw);
  return formatted === "-" ? "" : formatted;
}

export function InstitutionalGateway({
  branding,
  publicNotices = [],
  isStaffSignedIn,
}: InstitutionalGatewayProps) {
  const router = useRouter();
  const [serial, setSerial] = useState("");
  const [serialError, setSerialError] = useState<string | null>(null);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [activeNotice, setActiveNotice] = useState<PublicNoticeItem | null>(null);

  const schoolName = branding.name?.trim() || INSTITUTION_DEFAULTS.name;
  const logoUrl = sanitizeUrl(branding.logo_url);
  const showLogo = Boolean(logoUrl && logoUrl !== failedLogoUrl);
  const academicYear = branding.current_academic_year?.trim() || "2026";
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const mainWebsiteUrl = sanitizeUrl(branding.website);
  const admissionUrl = sanitizeUrl(branding.admission_url) || mainWebsiteUrl;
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
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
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
                <p className="text-xs text-text-muted leading-none mt-0.5 font-mono">
                  Est. {branding.established_year}
                </p>
              )}
            </div>
          </Link>

          <nav
            aria-label="Gateway navigation"
            className="flex items-center gap-1.5 sm:gap-2.5 shrink-0"
          >
            <Link
              href="/portal/login"
              className="hidden md:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Guardian Portal
            </Link>
            <Link
              href="/verify"
              className="hidden md:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Verify Document
            </Link>
            <Link
              href="/notices"
              className="hidden md:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Notices
            </Link>
            {admissionUrl && (
              <a
                href={admissionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden lg:inline-flex items-center gap-1 text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
              >
                <span>Online Admission</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
            <ThemeToggleButton />
            <Button asChild size="sm" className="gap-1.5">
              <Link href={staffHref}>
                {isStaffSignedIn && <LayoutGrid className="size-3.5" />}
                <span>{staffLabel}</span>
              </Link>
            </Button>
          </nav>
        </div>

        {/* Mobile Quick Links Bar */}
        <div className="md:hidden border-t border-border/60 bg-surface-sunken/50 px-4 py-2 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max text-xs font-medium">
            <Link
              href="/portal/login"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-foreground"
            >
              <Users className="size-3.5 text-primary" />
              <span>Guardian Portal</span>
            </Link>
            <Link
              href="/verify"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-foreground"
            >
              <FileSearch className="size-3.5 text-primary" />
              <span>Verify Document</span>
            </Link>
            <Link
              href="/notices"
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-foreground"
            >
              <Bell className="size-3.5 text-primary" />
              <span>Notices</span>
            </Link>
            {admissionUrl && (
              <a
                href={admissionUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-foreground"
              >
                <Globe className="size-3.5 text-primary" />
                <span>Online Admission</span>
              </a>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Balanced Asymmetric Split Hero + Live Document Verification Card */}
        <section className="border-b border-border bg-background">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-7">
                <h1 className="text-[clamp(2rem,4vw,3rem)] font-semibold text-foreground leading-[1.12] tracking-[-0.025em]">
                  Academic records, attendance, and fee accounts for {schoolName}
                </h1>

                <p className="mt-4 text-[15.5px] sm:text-[16.5px] text-text-secondary leading-relaxed max-w-2xl">
                  {branding.government_text ? `${branding.government_text}. ` : ""}
                  Sign in to the staff office portal, check student attendance and published marksheets, or verify official certificates and fee receipts.
                </p>

                <p className="mt-3 text-xs font-medium text-text-muted tabular-nums">
                  Academic Session {academicYear}
                  {branding.eiin ? ` · EIIN ${branding.eiin}` : ""}
                  {branding.school_code ? ` · Code ${branding.school_code}` : ""}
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
                    <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-sunken text-primary shrink-0">
                      <FileSearch className="size-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <h2 className="text-[17px] font-semibold text-foreground leading-snug">
                        Verify a Certificate or Receipt
                      </h2>
                      <p className="text-xs font-medium text-text-muted mt-0.5">
                        Public Verification Registry
                      </p>
                    </div>
                  </div>

                  <p className="text-[13.5px] text-text-secondary leading-relaxed text-pretty">
                    Verify certificates, marksheets, fee receipts, or payslips issued by {schoolName}.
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
                        placeholder="TC-2026-000042-A1B2C3D4"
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

        {/* Institutional Services Overview */}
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
                  className="text-[13.5px] font-medium text-[var(--link)] hover:underline"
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
                  Sign in with Student Roll or ID, registered guardian phone, and a 6-digit email OTP to view daily attendance, published marksheets, admit cards, tuition dues, and notices.
                </p>
              </div>
              <div className="pt-4 mt-5 border-t border-border">
                <Link
                  href="/portal/login"
                  className="text-[13.5px] font-medium text-[var(--link)] hover:underline"
                >
                  Open Student &amp; Guardian Sign In
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Public Notice Board & Online Admission Section */}
        <section
          id="notices"
          className="border-t border-border bg-surface-sunken/30"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-foreground tracking-[-0.02em] flex items-center gap-2">
                  <Bell className="size-5 text-primary" aria-hidden="true" />
                  <span>Latest Institutional Notices</span>
                </h2>
                <p className="mt-1 text-[13.5px] text-text-muted">
                  Official announcements for students and guardians
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild variant="outline" size="sm" className="gap-1.5">
                  <Link href="/notices">
                    <span>All Notices</span>
                  </Link>
                </Button>
                {admissionUrl && (
                  <Button asChild variant="outline" size="sm" className="gap-1.5">
                    <a href={admissionUrl} target="_blank" rel="noopener noreferrer">
                      <span>Online Admission</span>
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </Button>
                )}
                {mainWebsiteUrl && mainWebsiteUrl !== admissionUrl && (
                  <Button asChild variant="ghost" size="sm" className="gap-1.5">
                    <a href={mainWebsiteUrl} target="_blank" rel="noopener noreferrer">
                      <Globe className="size-3.5" aria-hidden="true" />
                      <span>Main Website</span>
                    </a>
                  </Button>
                )}
              </div>
            </div>

            {publicNotices.length > 0 ? (
              <div
                className={
                  publicNotices.length === 1
                    ? "grid grid-cols-1 max-w-2xl"
                    : "grid grid-cols-1 md:grid-cols-2 gap-4"
                }
              >
                {publicNotices.map((notice) => (
                  <article
                    key={notice.id}
                    className="rounded-xl border border-border bg-card shadow-xs hover:border-border-strong transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveNotice(notice)}
                      className="w-full h-full text-left p-5 space-y-2 rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-[15px] font-semibold text-foreground leading-snug">
                          {notice.title}
                        </h3>
                        {notice.priority === "urgent" || notice.priority === "high" ? (
                          <Badge variant="destructive" className="text-[10.5px] shrink-0">
                            {notice.priority === "urgent" ? "Urgent" : "Important"}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-[13px] text-text-secondary leading-relaxed line-clamp-3 whitespace-pre-line">
                        {notice.content}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11.5px] text-text-muted font-mono">
                          {formatNoticeDate(notice.created_at)}
                        </span>
                        <span className="text-[12px] font-medium text-[var(--link)]">
                          Read notice
                        </span>
                      </div>
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-card/60 p-6 text-center text-[13.5px] text-text-muted">
                No public notices have been published yet.
              </div>
            )}

            <Dialog
              open={activeNotice !== null}
              onOpenChange={(open) => {
                if (!open) setActiveNotice(null);
              }}
            >
              <DialogContent className="max-w-xl">
                {activeNotice && (
                  <>
                    <DialogHeader className="pr-8">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-xs font-mono text-text-muted">
                          {formatNoticeDate(activeNotice.created_at)}
                        </span>
                        {(activeNotice.priority === "urgent" || activeNotice.priority === "high") && (
                          <Badge variant="destructive" className="text-[10.5px]">
                            {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                          </Badge>
                        )}
                      </div>
                      <DialogTitle className="text-lg font-bold leading-snug">
                        {activeNotice.title}
                      </DialogTitle>
                    </DialogHeader>
                    <div className="text-sm text-text-secondary leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto py-2">
                      {activeNotice.content}
                    </div>
                  </>
                )}
              </DialogContent>
            </Dialog>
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
            {mainWebsiteUrl && (
              <a
                href={mainWebsiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              >
                <span>Main Website</span>
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            )}
            <Link href="/verify" className="hover:text-foreground transition-colors">
              Document Verification
            </Link>
            <span>
              &copy; {new Date().getFullYear()} {schoolName}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

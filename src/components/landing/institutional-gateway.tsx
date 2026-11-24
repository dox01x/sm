"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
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
import { Badge } from "@/components/ui/badge";
import { ThemeToggleButton } from "@/components/layout/header";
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

  const schoolName = branding.name?.trim() || "School Management";
  const logoUrl = sanitizeUrl(branding.logo_url);
  const showLogo = Boolean(logoUrl && logoUrl !== failedLogoUrl);
  const academicYear = branding.current_academic_year?.trim() || "2026";
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffLabel = isStaffSignedIn ? "Open Dashboard" : "Faculty & Admin";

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
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Minimal Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card shadow-xs overflow-hidden">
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
            <a
              href="#portals"
              className="hidden sm:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Portals
            </a>
            <Link
              href="/verify"
              className="hidden sm:inline-flex text-[13px] font-medium text-text-secondary hover:text-foreground px-2.5 py-1.5 rounded-md transition-colors"
            >
              Verify Record
            </Link>
            <ThemeToggleButton />
            <Button asChild size="sm" className="gap-1.5">
              <Link href={staffHref}>
                {isStaffSignedIn && <LayoutGrid className="size-3.5" />}
                <span>{staffLabel}</span>
                {!isStaffSignedIn && <ArrowRight className="size-3.5" />}
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Calm Architectural Hero */}
        <section className="relative border-b border-border overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-40 dark:opacity-25"
            style={{
              backgroundImage:
                "linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
              maskImage:
                "radial-gradient(ellipse 70% 70% at 50% 35%, black 35%, transparent 100%)",
            }}
          />

          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 mb-5">
                <Badge variant="default" dot>
                  Academic Session {academicYear}
                </Badge>
                {branding.eiin && (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    EIIN {branding.eiin}
                  </Badge>
                )}
              </div>

              <h1 className="text-[clamp(2rem,4.5vw,3.15rem)] font-semibold text-foreground leading-[1.1] tracking-[-0.03em]">
                Academic operations, attendance, and student records in one unified system.
              </h1>

              <p className="mt-4 text-[16px] sm:text-[17px] text-text-secondary leading-relaxed max-w-2xl">
                {branding.government_text
                  ? `${branding.government_text} — `
                  : ""}
                Welcome to the digital administration and family portal for{" "}
                <span className="font-medium text-foreground">{schoolName}</span>.
                Manage academic operations, view student progress, or verify issued institutional documents.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="gap-2">
                  <Link href={staffHref}>
                    <ShieldCheck className="size-4.5" />
                    <span>{staffLabel}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="gap-2">
                  <Link href="/portal/login">
                    <Users className="size-4.5 text-text-muted" />
                    <span>Student &amp; Guardian Portal</span>
                  </Link>
                </Button>
              </div>

              <div className="mt-10 pt-8 border-t border-border/80 grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-2xl">
                <div>
                  <p className="text-[11.5px] font-medium uppercase tracking-wider text-text-muted">
                    Administration
                  </p>
                  <p className="mt-1 text-[13.5px] font-medium text-foreground">
                    Attendance, Exams &amp; Payroll
                  </p>
                </div>
                <div>
                  <p className="text-[11.5px] font-medium uppercase tracking-wider text-text-muted">
                    Families
                  </p>
                  <p className="mt-1 text-[13.5px] font-medium text-foreground">
                    Live Results &amp; Fee Receipts
                  </p>
                </div>
                <div>
                  <p className="text-[11.5px] font-medium uppercase tracking-wider text-text-muted">
                    Public Trust
                  </p>
                  <p className="mt-1 text-[13.5px] font-medium text-foreground">
                    Instant Serial Verification
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Three Gateway Entry Cards */}
        <section id="portals" className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-[11.5px] font-medium uppercase tracking-wider text-primary">
                Institutional Access
              </p>
              <h2 className="text-xl sm:text-2xl font-semibold text-foreground tracking-[-0.02em] mt-1">
                Choose your workspace
              </h2>
            </div>
            <p className="text-[13.5px] text-text-muted">
              Role-verified sign-in for faculty, students, and public document checks.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 1. Faculty & Admin ERP */}
            <div className="group rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] flex flex-col justify-between transition-[border-color,box-shadow] duration-150 hover:border-border-strong">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-sunken text-primary">
                    <ShieldCheck className="size-5" strokeWidth={1.75} />
                  </div>
                  <Badge variant="secondary" className="text-[11px]">
                    Faculty &amp; Admin
                  </Badge>
                </div>
                <h3 className="text-[17px] font-semibold text-foreground">
                  Faculty &amp; Administration ERP
                </h3>
                <p className="mt-2 text-[13.5px] text-text-secondary leading-relaxed">
                  Manage student rosters, daily class attendance, exam configuration, marks tabulation, fee collection, and staff payroll.
                </p>
                <ul className="mt-4 space-y-1.5 text-[12.5px] text-text-muted">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-[var(--success)] shrink-0" />
                    <span>Role-scoped executive dashboard &amp; analytics</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-[var(--success)] shrink-0" />
                    <span>Spreadsheet-fast marks entry &amp; report printing</span>
                  </li>
                </ul>
              </div>
              <div className="pt-6 mt-6 border-t border-border">
                <Button asChild className="w-full justify-between">
                  <Link href={staffHref}>
                    <span>{staffLabel}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </div>

            {/* 2. Student & Guardian Portal */}
            <div className="group rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] flex flex-col justify-between transition-[border-color,box-shadow] duration-150 hover:border-border-strong">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-sunken text-primary">
                    <Users className="size-5" strokeWidth={1.75} />
                  </div>
                  <Badge variant="secondary" className="text-[11px]">
                    Students &amp; Families
                  </Badge>
                </div>
                <h3 className="text-[17px] font-semibold text-foreground">
                  Student &amp; Guardian Portal
                </h3>
                <p className="mt-2 text-[13.5px] text-text-secondary leading-relaxed">
                  Check daily attendance history, download published marksheets and admit cards, review tuition dues, and read school notices.
                </p>
                <ul className="mt-4 space-y-1.5 text-[12.5px] text-text-muted">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-[var(--success)] shrink-0" />
                    <span>Sign in with Roll / Student ID &amp; guardian phone</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="size-3.5 text-[var(--success)] shrink-0" />
                    <span>Download verified receipts &amp; transcripts</span>
                  </li>
                </ul>
              </div>
              <div className="pt-6 mt-6 border-t border-border">
                <Button asChild variant="outline" className="w-full justify-between">
                  <Link href="/portal/login">
                    <span>Open Student Portal</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </div>

            {/* 3. Public Certificate Verification */}
            <div className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] flex flex-col justify-between transition-[border-color,box-shadow] duration-150 hover:border-border-strong">
              <div>
                <div className="flex items-center justify-between gap-2 mb-4">
                  <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-surface-sunken text-primary">
                    <FileSearch className="size-5" strokeWidth={1.75} />
                  </div>
                  <Badge variant="info" dot className="text-[11px]">
                    Public Registry
                  </Badge>
                </div>
                <h3 className="text-[17px] font-semibold text-foreground">
                  Certificate &amp; Receipt Verification
                </h3>
                <p className="mt-2 text-[13.5px] text-text-secondary leading-relaxed">
                  Verify the authenticity of any Transfer Certificate, Testimonial, Marksheet, Fee Receipt, or Payslip issued by {schoolName}.
                </p>
              </div>

              <form onSubmit={handleVerifySubmit} className="pt-6 mt-6 border-t border-border space-y-2.5">
                <label
                  htmlFor="gateway-serial-input"
                  className="text-[11.5px] font-medium uppercase tracking-wider text-text-muted block"
                >
                  Document Serial / Reference No.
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
                    placeholder="e.g. TC-2026-0042"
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
        </section>
      </main>

      {/* Clean Institutional Footer */}
      <footer className="border-t border-border bg-card/50">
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
              {branding.phone && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="size-3" /> {branding.phone}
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
            <Link href="/portal/login" className="hover:text-foreground transition-colors">
              Guardian Portal
            </Link>
            <span>&copy; {new Date().getFullYear()} {schoolName}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

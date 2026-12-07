"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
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
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import {
  formatInstitutionName,
  sanitizeInstitutionalPhone,
  sanitizeLogoUrl,
} from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import type { PublicNoticeItem } from "@/lib/supabase/public-notices";

interface InstitutionalGatewayProps {
  branding: PublicSchoolBranding;
  publicNotices?: PublicNoticeItem[];
  isStaffSignedIn: boolean;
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
  const [activeNotice, setActiveNotice] = useState<PublicNoticeItem | null>(null);

  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);
  const academicYear =
    branding.current_academic_year?.trim() || String(new Date().getFullYear());
  const establishedYear = branding.established_year
    ?.trim()
    .replace(/^est\.?\s*/i, "")
    .trim();
  const safePhone = sanitizeInstitutionalPhone(branding.phone);
  const address = branding.address?.trim() || INSTITUTION_DEFAULTS.address;
  const email = branding.email?.trim() || "";
  const mainWebsiteUrl = sanitizeLogoUrl(branding.website);
  const admissionUrl = sanitizeLogoUrl(branding.admission_url) || mainWebsiteUrl;
  const staffHref = isStaffSignedIn ? "/dashboard" : "/login";
  const staffLabel = isStaffSignedIn ? "Open Dashboard" : "Staff Sign In";

  const metaParts = [
    establishedYear ? `Est. ${establishedYear}` : null,
    `Academic Session ${academicYear}`,
    branding.eiin ? `EIIN ${branding.eiin}` : null,
    branding.school_code ? `Code ${branding.school_code}` : null,
  ].filter(Boolean);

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
      <PublicHeader branding={branding} isStaffSignedIn={isStaffSignedIn} />

      <main id="main-content" className="flex-1">
        {/* Masthead Hero + Public Document Verification Register */}
        <section className="border-b border-border bg-background">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              <div className="lg:col-span-7 space-y-5">
                {metaParts.length > 0 && (
                  <p className="text-[13px] font-medium text-text-muted tabular-nums">
                    {metaParts.join(" · ")}
                  </p>
                )}

                <h1 className="text-[clamp(2rem,4.2vw,3.125rem)] font-semibold text-foreground leading-[1.08] tracking-[-0.03em]">
                  {schoolName}
                </h1>

                <p className="text-[15.5px] sm:text-[16.5px] text-text-secondary leading-[1.6] max-w-[58ch] text-pretty">
                  {branding.government_text ? `${branding.government_text}. ` : ""}
                  Official academic office, student and guardian portal, and public verification registry for attendance, marksheets, and fee accounts.
                </p>

                <div className="pt-2 grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-3">
                  <Button
                    asChild
                    size="lg"
                    className="w-full sm:w-auto h-11 px-5 text-[14.5px]"
                  >
                    <Link href={staffHref}>{staffLabel}</Link>
                  </Button>
                  <Button
                    asChild
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto h-11 px-5 text-[14.5px]"
                  >
                    <Link href="/portal/login">Student &amp; Guardian Portal</Link>
                  </Button>
                </div>
              </div>

              {/* Right Column: Public Document Verification Register */}
              <div className="lg:col-span-5">
                <div className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)]">
                  <div className="space-y-1">
                    <h2 className="text-[16.5px] font-semibold text-foreground leading-snug tracking-[-0.015em]">
                      Verify an Official Document
                    </h2>
                    <p className="text-[13.5px] text-text-secondary leading-relaxed">
                      Confirm certificates, marksheets, fee receipts, or payslips issued by the office.
                    </p>
                  </div>

                  <form
                    onSubmit={handleVerifySubmit}
                    className="mt-5 pt-4 border-t border-border space-y-3"
                  >
                    <label
                      htmlFor="gateway-serial-input"
                      className="block text-[12.5px] font-medium text-foreground"
                    >
                      Document Serial or Reference Number
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        id="gateway-serial-input"
                        type="text"
                        value={serial}
                        onChange={(e) => {
                          setSerial(e.target.value);
                          if (serialError) setSerialError(null);
                        }}
                        placeholder="e.g. TC-2026-000042"
                        className="h-10 sm:h-9.5 font-mono text-[13.5px]"
                      />
                      <Button
                        type="submit"
                        variant="outline"
                        className="h-10 sm:h-9.5 sm:px-4 shrink-0 font-semibold"
                      >
                        Verify
                      </Button>
                    </div>
                    {serialError && (
                      <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
                        {serialError}
                      </p>
                    )}
                    <div className="pt-1 flex items-center justify-between gap-2 text-[12px] text-text-muted">
                      <span>Printed on certificates &amp; receipts</span>
                      <Link
                        href="/verify"
                        className="font-medium text-[var(--link)] hover:underline shrink-0"
                      >
                        Full lookup
                      </Link>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Official Notice Board & Institutional Directory */}
        <section
          id="notices"
          className="bg-surface-sunken/35"
        >
          <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              {/* Left 7 cols: Official Notice Board */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <h2 className="text-[18px] font-semibold text-foreground tracking-[-0.02em]">
                      Official Notice Board
                    </h2>
                    <p className="mt-0.5 text-[13.5px] text-text-muted">
                      Circulars and announcements from the administration office
                    </p>
                  </div>
                  <Link
                    href="/notices"
                    className="inline-flex min-h-[36px] items-center text-[13px] font-medium text-[var(--link)] hover:underline shrink-0"
                  >
                    All notices
                  </Link>
                </div>

                <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden divide-y divide-border">
                  {publicNotices.length > 0 ? (
                    publicNotices.map((notice) => {
                      const isHighPriority =
                        notice.priority === "urgent" || notice.priority === "high";
                      return (
                        <article key={notice.id}>
                          <button
                            type="button"
                            onClick={() => setActiveNotice(notice)}
                            className="group w-full text-left px-5 py-4 hover:bg-surface-hover transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="text-[14.5px] font-semibold text-foreground group-hover:text-primary transition-colors leading-snug">
                                    {notice.title}
                                  </h3>
                                  {isHighPriority && (
                                    <Badge
                                      variant="destructive"
                                      className="h-5 px-2 text-[10.5px]"
                                    >
                                      {notice.priority === "urgent"
                                        ? "Urgent"
                                        : "Important"}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[13.5px] text-text-secondary leading-relaxed line-clamp-2 whitespace-pre-line">
                                  {notice.content}
                                </p>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                                <span className="text-[12px] text-text-muted tabular-nums whitespace-nowrap">
                                  {formatNoticeDate(notice.created_at)}
                                </span>
                                <ChevronRight
                                  className="size-4 text-text-disabled group-hover:text-primary transition-colors"
                                  aria-hidden="true"
                                />
                              </div>
                            </div>
                          </button>
                        </article>
                      );
                    })
                  ) : (
                    <div className="px-5 py-8 space-y-1">
                      <p className="text-[14px] font-medium text-foreground">
                        No public notices posted right now
                      </p>
                      <p className="text-[13.5px] text-text-muted leading-relaxed">
                        Exam schedules, holiday announcements, and official circulars published by {schoolName} will appear here.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Right 5 cols: Institutional Desk & Quick Access */}
              <div id="portals" className="lg:col-span-5 space-y-4">
                <div>
                  <h2 className="text-[18px] font-semibold text-foreground tracking-[-0.02em]">
                    Portals &amp; Office Desk
                  </h2>
                  <p className="mt-0.5 text-[13.5px] text-text-muted">
                    Direct access by role and campus contact information
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-card)] overflow-hidden divide-y divide-border">
                  <Link
                    href="/portal/login"
                    className="group flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[14.5px] font-semibold text-foreground group-hover:text-primary transition-colors">
                        Student &amp; Guardian Portal
                      </p>
                      <p className="text-[13px] text-text-secondary leading-snug">
                        View daily attendance, published marksheets, admit cards, and fee receipts via email OTP.
                      </p>
                    </div>
                    <ChevronRight
                      className="size-4 shrink-0 text-text-muted group-hover:text-primary transition-colors"
                      aria-hidden="true"
                    />
                  </Link>

                  <Link
                    href={staffHref}
                    className="group flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[14.5px] font-semibold text-foreground group-hover:text-primary transition-colors">
                        {isStaffSignedIn
                          ? "Administration Dashboard"
                          : "Faculty & Office Sign In"}
                      </p>
                      <p className="text-[13px] text-text-secondary leading-snug">
                        Student rosters, roll call, examination setup, marks tabulation, fee collection, and payroll.
                      </p>
                    </div>
                    <ChevronRight
                      className="size-4 shrink-0 text-text-muted group-hover:text-primary transition-colors"
                      aria-hidden="true"
                    />
                  </Link>

                  {admissionUrl && (
                    <a
                      href={admissionUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[14.5px] font-semibold text-foreground group-hover:text-primary transition-colors">
                          Online Admission
                        </p>
                        <p className="text-[13px] text-text-secondary leading-snug">
                          Submit admission inquiries and download prospectus information.
                        </p>
                      </div>
                      <ExternalLink
                        className="size-4 shrink-0 text-text-muted group-hover:text-primary transition-colors"
                        aria-hidden="true"
                      />
                    </a>
                  )}

                  <div className="px-5 py-4 bg-surface-sunken/35 space-y-2">
                    <p className="text-[12.5px] font-semibold text-foreground">
                      Campus Office
                    </p>
                    <div className="space-y-1.5 text-[13px] text-text-secondary">
                      {address && (
                        <p className="flex items-start gap-2">
                          <MapPin
                            className="size-3.5 mt-1 shrink-0 text-text-muted"
                            aria-hidden="true"
                          />
                          <span>{address}</span>
                        </p>
                      )}
                      {safePhone && (
                        <p className="flex items-center gap-2 tabular-nums">
                          <Phone
                            className="size-3.5 shrink-0 text-text-muted"
                            aria-hidden="true"
                          />
                          <a href={`tel:${safePhone}`} className="hover:text-foreground">
                            {safePhone}
                          </a>
                        </p>
                      )}
                      {email && (
                        <p className="flex items-center gap-2">
                          <Mail
                            className="size-3.5 shrink-0 text-text-muted"
                            aria-hidden="true"
                          />
                          <a href={`mailto:${email}`} className="hover:text-foreground">
                            {email}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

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
                    <span className="text-xs text-text-muted tabular-nums">
                      {formatNoticeDate(activeNotice.created_at)}
                    </span>
                    {(activeNotice.priority === "urgent" ||
                      activeNotice.priority === "high") && (
                      <Badge variant="destructive" className="h-5 px-2 text-[10.5px]">
                        {activeNotice.priority === "urgent" ? "Urgent" : "Important"}
                      </Badge>
                    )}
                  </div>
                  <DialogTitle className="text-lg font-semibold leading-snug">
                    {activeNotice.title}
                  </DialogTitle>
                </DialogHeader>
                <div className="text-[14.5px] text-text-secondary leading-relaxed whitespace-pre-line max-h-[60vh] overflow-y-auto py-2">
                  {activeNotice.content}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </main>

      <PublicFooter branding={branding} />
    </div>
  );
}

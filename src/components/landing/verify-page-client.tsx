"use client";

import * as React from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import { landingDisplay } from "@/components/landing/landing-fonts";
import { GW_CARD, GW_WRAP, getDhakaYear } from "@/components/landing/gateway-chrome";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import { cn } from "@/lib/utils";
import { formatDhakaDate } from "@/lib/date-utils";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  TC: "Transfer Certificate (TC)",
  TESTIMONIAL: "Official Testimonial",
  MERIT: "Merit Certificate",
  CHARACTER: "Character Certificate",
  MIGRATION: "Migration Certificate",
  CLEARANCE: "Clearance Certificate",
  ADMIT: "Examination Admit Card",
  MARKSHEET: "Academic Marksheet",
  tuition_receipt: "Tuition Fee Payment Receipt",
  salary_slip: "Teacher Salary Payslip",
  staff_salary_slip: "Staff Salary Payslip",
};

function formatDocumentType(rawType?: string | null): string {
  if (!rawType) return "Official Record";
  return (
    DOCUMENT_TYPE_LABELS[rawType] ??
    rawType
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function formatIssuedDate(raw?: string | null): string {
  if (!raw) return "Not specified";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return formatDhakaDate(parsed, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

interface VerifyResultPayload {
  valid?: boolean;
  revoked?: boolean;
  serial_number?: string | null;
  document_type?: string | null;
  holder_name?: string | null;
  student_roll?: string | null;
  class_name?: string | null;
  exam_name?: string | null;
  academic_year?: string | null;
  issued_at?: string | null;
  institution_name?: string | null;
}

export function VerifyPageClient({
  branding,
  isStaffSignedIn = false,
}: {
  branding: PublicSchoolBranding;
  isStaffSignedIn?: boolean;
}) {
  const router = useRouter();
  const turnstileEnabled = isTurnstileClientEnabled();
  const currentYear = getDhakaYear();

  const [serial, setSerial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [inlineResult, setInlineResult] = useState<VerifyResultPayload | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = serial.trim();
    if (!trimmed) {
      setError("Enter a serial or reference number to check.");
      return;
    }

    if (!turnstileEnabled) {
      setError(null);
      router.push(`/verify/${encodeURIComponent(trimmed)}`);
      return;
    }

    if (!turnstileToken) {
      setError("Complete the security verification check.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serial: trimmed,
          turnstile_token: turnstileToken,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: VerifyResultPayload;
      };
      setTurnstileReset((n) => n + 1);
      if (!res.ok) {
        setError(json.error || "Verification failed.");
        return;
      }
      setInlineResult(json.result ?? null);
    } catch {
      setError("Verification request failed. Please try again.");
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const isValid = Boolean(inlineResult?.valid) && !inlineResult?.revoked;
  const isRevoked = Boolean(inlineResult?.revoked);
  const isFound = Boolean(inlineResult?.document_type);

  return (
    <div
      className={cn(
        landingDisplay.variable,
        "gw min-h-dvh flex flex-col bg-background text-foreground"
      )}
    >
      <PublicHeader branding={branding} isStaffSignedIn={isStaffSignedIn} />

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(GW_WRAP, "flex-1 py-10 sm:py-16 space-y-10 scroll-mt-20 outline-none")}
      >
        <header className="pb-6 border-b border-border space-y-2">
          <h1 className="gw-display text-[clamp(2rem,3.5vw,2.75rem)] font-normal text-foreground leading-[1.12]">
            Verify a document
          </h1>
          <p className="text-[16px] text-text-secondary leading-[1.6] max-w-[62ch]">
            Check a certificate, marksheet, receipt, or payslip.
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <form
            onSubmit={handleSubmit}
            className={cn(GW_CARD, "lg:col-span-6 p-6 sm:p-8 space-y-5")}
          >
            <div className="space-y-2">
              <label
                htmlFor="verify-serial"
                className="text-[14px] font-medium text-foreground block"
              >
                Serial number
              </label>
              <Input
                id="verify-serial"
                type="text"
                autoFocus
                value={serial}
                onChange={(e) => {
                  setSerial(e.target.value);
                  if (error) setError(null);
                  if (inlineResult) setInlineResult(null);
                }}
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "verify-serial-error" : undefined}
                placeholder={`e.g. TC-${currentYear}-K7M4X9P2`}
                className="h-12 font-mono text-[16px]"
              />
              {error && (
                <p
                  id="verify-serial-error"
                  role="alert"
                  className="text-[14px] font-medium text-[var(--danger-text)]"
                >
                  {error}
                </p>
              )}
            </div>

            <TurnstileWidget
              action="document_verify"
              onTokenChange={setTurnstileToken}
              resetSignal={turnstileReset}
            />

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              className="w-full h-12 text-[15px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Checking record...</span>
                </>
              ) : (
                <span>Verify document</span>
              )}
            </Button>

            <p className="text-[14px] text-text-muted leading-relaxed">
              Printed on transfer certificates, testimonials, merit certificates, tuition receipts, and salary payslips.
            </p>
          </form>

          <div className="lg:col-span-6">
            {inlineResult ? (
              <section className={cn(GW_CARD, "overflow-hidden")}>
                <div
                  className={`px-6 py-4 border-b flex items-center gap-3 ${
                    isValid
                      ? "bg-[var(--success-bg)] border-[var(--success-border)] text-[var(--success-text)]"
                      : isRevoked
                        ? "bg-[var(--danger-bg)] border-[var(--danger-border)] text-[var(--danger-text)]"
                        : "bg-surface-sunken border-border text-foreground"
                  }`}
                >
                  {isValid ? (
                    <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
                  ) : isRevoked ? (
                    <XCircle className="size-5 shrink-0" aria-hidden="true" />
                  ) : (
                    <FileText className="size-5 shrink-0 text-text-muted" aria-hidden="true" />
                  )}
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-[15px] font-medium">
                      {isValid
                        ? "Verified authentic document"
                        : isRevoked
                          ? "Document revoked or voided"
                          : "Record not found"}
                    </span>
                    <Badge
                      variant={isValid ? "success" : isRevoked ? "destructive" : "neutral"}
                      withIcon
                    >
                      {isValid ? "Valid" : isRevoked ? "Invalid" : "Unverified"}
                    </Badge>
                  </div>
                </div>
                <dl className="p-6 divide-y divide-border text-[15px]">
                  <div className="py-3 flex justify-between gap-4 first:pt-0">
                    <dt className="text-text-muted">Serial number</dt>
                    <dd className="font-mono font-medium text-right break-all">
                      {inlineResult.serial_number || serial}
                    </dd>
                  </div>
                  {isFound && (
                    <>
                      <div className="py-3 flex justify-between gap-4">
                        <dt className="text-text-muted">Document type</dt>
                        <dd className="font-medium text-right">
                          {formatDocumentType(inlineResult.document_type)}
                        </dd>
                      </div>
                      <div className="py-3 flex justify-between gap-4">
                        <dt className="text-text-muted">Holder name</dt>
                        <dd className="font-medium text-right">
                          {inlineResult.holder_name || "—"}
                        </dd>
                      </div>
                      {inlineResult.student_roll && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-text-muted">Roll number</dt>
                          <dd className="font-mono font-medium text-right tabular-nums">
                            {inlineResult.student_roll}
                          </dd>
                        </div>
                      )}
                      {inlineResult.class_name && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-text-muted">Class</dt>
                          <dd className="font-medium text-right">
                            {inlineResult.class_name}
                          </dd>
                        </div>
                      )}
                      {inlineResult.exam_name && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-text-muted">Examination</dt>
                          <dd className="font-medium text-right">
                            {inlineResult.exam_name}
                          </dd>
                        </div>
                      )}
                      {inlineResult.academic_year && (
                        <div className="py-3 flex justify-between gap-4">
                          <dt className="text-text-muted">Academic year</dt>
                          <dd className="font-mono text-right">
                            {inlineResult.academic_year}
                          </dd>
                        </div>
                      )}
                      <div className="py-3 flex justify-between gap-4 last:pb-0">
                        <dt className="text-text-muted">Issued date</dt>
                        <dd className="font-mono text-right tabular-nums">
                          {formatIssuedDate(inlineResult.issued_at)}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>
              </section>
            ) : (
              <div className="space-y-4">
                <h2 className="text-[20px] font-medium text-foreground">
                  What you can verify
                </h2>
                <dl className="border-t border-border divide-y divide-border text-[15px]">
                  <div className="py-3.5">
                    <dt className="font-medium text-foreground">
                      Certificates
                    </dt>
                    <dd className="text-text-secondary mt-0.5">
                      TC, character, merit certificates, and testimonials.
                    </dd>
                  </div>
                  <div className="py-3.5">
                    <dt className="font-medium text-foreground">
                      Receipts and payslips
                    </dt>
                    <dd className="text-text-secondary mt-0.5">
                      Tuition receipts and staff salary slips.
                    </dd>
                  </div>
                  <div className="py-3.5">
                    <dt className="font-medium text-foreground">
                      Exam papers
                    </dt>
                    <dd className="text-text-secondary mt-0.5">
                      Marksheets and admit cards with a serial number.
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>
        </div>
      </main>

      <PublicFooter branding={branding} isStaffSignedIn={isStaffSignedIn} />
    </div>
  );
}

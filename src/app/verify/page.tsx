"use client";

import * as React from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileText,
  Loader2,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { formatDhakaDate } from "@/lib/date-utils";

const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  TC: "Transfer Certificate (TC)",
  TESTIMONIAL: "Official Testimonial",
  MERIT: "Merit Certificate",
  CHARACTER: "Character Certificate",
  ADMIT: "Examination Admit Card",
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
  class_name?: string | null;
  academic_year?: string | null;
  issued_at?: string | null;
  institution_name?: string | null;
}

const DEFAULT_BRANDING = {
  name: INSTITUTION_DEFAULTS.name,
  established_year: INSTITUTION_DEFAULTS.establishedYear,
  address: INSTITUTION_DEFAULTS.address,
};

export default function VerifyIndexPage() {
  const router = useRouter();
  const turnstileEnabled = isTurnstileClientEnabled();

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
      setError("Please complete the security verification check.");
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
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <title>{`Document Verification — ${INSTITUTION_DEFAULTS.name}`}</title>
      <PublicHeader branding={DEFAULT_BRANDING} />

      <main
        id="main-content"
        className="flex-1 mx-auto w-full max-w-xl px-4 py-10 sm:px-6 sm:py-16 space-y-6"
      >
        <header className="space-y-1.5">
          <h1 className="text-2xl sm:text-[1.75rem] font-semibold text-foreground tracking-[-0.025em] leading-tight">
            Document Verification Registry
          </h1>
          <p className="text-[14.5px] text-text-secondary leading-relaxed">
            Verify certificates, marksheets, fee receipts, and payslips issued by {INSTITUTION_DEFAULTS.name}.
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-[var(--shadow-card)] space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="verify-serial"
              className="text-[13px] font-medium text-foreground block"
            >
              Serial or Reference Number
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
              placeholder="e.g. TC-2026-000042"
              className="h-10.5 font-mono text-[14px]"
            />
            {error && (
              <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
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
            disabled={submitting}
            className="w-full h-10.5 text-[14px]"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                <span>Checking record...</span>
              </>
            ) : (
              <span>Verify Document</span>
            )}
          </Button>

          <p className="text-[12.5px] text-text-muted leading-relaxed">
            Printed on Transfer Certificates, Testimonials, Merit Certificates, Tuition Receipts, and Salary Payslips.
          </p>
        </form>

        {inlineResult && (
          <section className="rounded-xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
            <div
              className={`px-5 py-4 border-b flex items-center gap-3 ${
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
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold">
                  {isValid
                    ? "Verified Authentic Document"
                    : isRevoked
                      ? "Document Revoked or Voided"
                      : "Record Not Found"}
                </span>
                <Badge
                  variant={isValid ? "success" : isRevoked ? "destructive" : "neutral"}
                  className="text-[11px] h-5"
                >
                  {isValid ? "Valid" : isRevoked ? "Invalid" : "Unverified"}
                </Badge>
              </div>
            </div>
            <dl className="p-5 divide-y divide-border text-sm">
              <div className="py-2.5 flex justify-between gap-4 first:pt-0">
                <dt className="text-[13px] text-text-muted">Serial Number</dt>
                <dd className="font-mono font-semibold text-right break-all">
                  {inlineResult.serial_number || serial}
                </dd>
              </div>
              {isFound && (
                <>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[13px] text-text-muted">Document Type</dt>
                    <dd className="font-semibold text-right">
                      {formatDocumentType(inlineResult.document_type)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[13px] text-text-muted">Holder Name</dt>
                    <dd className="font-semibold text-right">
                      {inlineResult.holder_name || "—"}
                    </dd>
                  </div>
                  {inlineResult.class_name && (
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Class</dt>
                      <dd className="font-medium text-right">{inlineResult.class_name}</dd>
                    </div>
                  )}
                  {inlineResult.academic_year && (
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Academic Year</dt>
                      <dd className="font-mono text-right">{inlineResult.academic_year}</dd>
                    </div>
                  )}
                  <div className="py-2.5 flex justify-between gap-4 last:pb-0">
                    <dt className="text-[13px] text-text-muted">Issued Date</dt>
                    <dd className="font-mono text-right tabular-nums">
                      {formatIssuedDate(inlineResult.issued_at)}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </section>
        )}
      </main>

      <PublicFooter branding={DEFAULT_BRANDING} />
    </div>
  );
}

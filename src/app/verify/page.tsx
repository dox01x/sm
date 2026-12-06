"use client";

import * as React from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  FileSearch,
  FileText,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ThemeToggleButton } from "@/components/layout/header";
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
      setError("Please enter a valid serial or reference number.");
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
    <main className="min-h-dvh bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-background/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
          <ThemeToggleButton />
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl border border-border bg-card shadow-xs text-primary shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground tracking-[-0.015em] leading-tight">
                Document Verification Registry
              </h1>
              <p className="text-xs font-medium text-text-muted mt-0.5">
                {INSTITUTION_DEFAULTS.name}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)] space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="verify-serial"
                className="text-[13px] font-medium text-foreground block"
              >
                Serial Number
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
                placeholder="TC-2026-000042-A1B2C3D4"
                className="font-mono"
              />
              {error && (
                <p className="text-xs text-[var(--danger-text)]">{error}</p>
              )}
            </div>

            <TurnstileWidget
              action="document_verify"
              onTokenChange={setTurnstileToken}
              resetSignal={turnstileReset}
            />

            <Button type="submit" disabled={submitting} className="w-full gap-2">
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Checking document...</span>
                </>
              ) : (
                <>
                  <FileSearch className="size-4" />
                  <span>Check Document Authenticity</span>
                </>
              )}
            </Button>

            <p className="text-xs text-text-muted leading-relaxed">
              Enter the printed serial code found on Transfer Certificates, Testimonials, Merit Certificates, Fee Receipts, or Payslips.
            </p>
          </form>

          {inlineResult && (
            <section className="rounded-2xl border border-border bg-card overflow-hidden shadow-[var(--shadow-card)]">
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
                  <CheckCircle2 className="size-5 shrink-0" />
                ) : isRevoked ? (
                  <XCircle className="size-5 shrink-0" />
                ) : (
                  <FileText className="size-5 shrink-0 text-text-muted" />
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
                <div className="py-2 flex justify-between gap-4 first:pt-0">
                  <dt className="text-xs text-text-muted">Serial No.</dt>
                  <dd className="font-mono font-semibold text-right break-all">
                    {inlineResult.serial_number || serial}
                  </dd>
                </div>
                {isFound && (
                  <>
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-xs text-text-muted">Document Type</dt>
                      <dd className="font-semibold text-right">
                        {formatDocumentType(inlineResult.document_type)}
                      </dd>
                    </div>
                    <div className="py-2 flex justify-between gap-4">
                      <dt className="text-xs text-text-muted">Holder Name</dt>
                      <dd className="font-semibold text-right">
                        {inlineResult.holder_name || "—"}
                      </dd>
                    </div>
                    {inlineResult.class_name && (
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-xs text-text-muted">Class</dt>
                        <dd className="font-medium text-right">{inlineResult.class_name}</dd>
                      </div>
                    )}
                    {inlineResult.academic_year && (
                      <div className="py-2 flex justify-between gap-4">
                        <dt className="text-xs text-text-muted">Academic Year</dt>
                        <dd className="font-mono text-right">{inlineResult.academic_year}</dd>
                      </div>
                    )}
                    <div className="py-2 flex justify-between gap-4 last:pb-0">
                      <dt className="text-xs text-text-muted">Issued Date</dt>
                      <dd className="font-mono text-right tabular-nums">
                        {formatIssuedDate(inlineResult.issued_at)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

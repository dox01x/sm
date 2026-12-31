import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getPublicSchoolBranding } from "@/lib/supabase/public-branding";
import { getPublicStaffSignedIn } from "@/lib/supabase/public-staff-session";
import { formatDhakaDate } from "@/lib/date-utils";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { PublicFooter, PublicHeader } from "@/components/layout/public-shell";
import { GW_CARD } from "@/components/landing/gateway-chrome";
import { landingDisplay } from "@/components/landing/landing-fonts";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { cn, formatInstitutionName } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
} from "lucide-react";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getPublicSchoolBranding();
  const schoolName = formatInstitutionName(branding.name, INSTITUTION_DEFAULTS.name);
  return {
    title: {
      absolute: `Verification Result — ${schoolName}`,
    },
  };
}

interface VerificationPayload {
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

function safeDecodeSerial(rawSerial: string | undefined): string {
  try {
    return decodeURIComponent(rawSerial || "").trim();
  } catch {
    return "";
  }
}

export default async function VerifyDocumentPage({
  params,
}: {
  params: Promise<{ serial: string }>;
}) {
  const [{ serial }, branding, reqHeaders, isStaffSignedIn] = await Promise.all([
    params,
    getPublicSchoolBranding(),
    headers(),
    getPublicStaffSignedIn(),
  ]);
  const decodedSerial = safeDecodeSerial(serial);

  let result: VerificationPayload | null = null;
  let verificationUnavailable = false;
  let rateLimited = false;

  const clientIp = extractClientIp(reqHeaders);
  const limitStatus = await checkDistributedRateLimit({
    key: `verify_doc:ip:${clientIp}`,
    maxAttempts: 10,
    windowSeconds: 60,
    failClosed: true,
  });

  if (!limitStatus.allowed) {
    rateLimited = true;
  } else if (decodedSerial.length > 0 && decodedSerial.length <= 128) {
    try {
      let client;
      try {
        client = createAdminClient();
      } catch {
        if (process.env.NODE_ENV === "production") {
          verificationUnavailable = true;
        } else {
          client = await createServerSupabaseClient();
        }
      }

      if (client) {
        const { data, error } = await client.rpc("verify_document_by_serial", {
          p_serial: decodedSerial,
        });

        if (error) {
          verificationUnavailable = true;
        } else if (data && typeof data === "object") {
          result = data as VerificationPayload;
        }
      }
    } catch {
      verificationUnavailable = true;
    }
  }

  const institutionName = formatInstitutionName(
    result?.institution_name || branding.name,
    INSTITUTION_DEFAULTS.name
  );
  const isValid = Boolean(result?.valid) && !result?.revoked;
  const isRevoked = Boolean(result?.revoked);
  const isFound = Boolean(result?.document_type);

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
        className="flex-1 mx-auto w-full max-w-xl px-4 py-10 sm:px-6 sm:py-16 space-y-6 scroll-mt-20 outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="gw-display text-[28px] font-normal text-foreground leading-tight">
              Verification result
            </h1>
            <p className="mt-1 text-[13.5px] text-text-muted">{institutionName}</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/verify">Verify another</Link>
          </Button>
        </div>

        <section className={cn(GW_CARD, "overflow-hidden")}>
          {rateLimited ? (
            <div className="px-5 py-4 sm:px-6 sm:py-5 bg-[var(--warning-bg)] border-b border-[var(--warning-border)] flex items-start gap-3">
              <AlertTriangle className="size-5 text-[var(--warning-text)] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--warning-text)]">
                  Too many verification requests
                </h2>
                <p className="text-[13px] text-[var(--warning-text)]/90 mt-1 leading-relaxed">
                  Please wait a minute before checking another serial number.
                </p>
              </div>
            </div>
          ) : verificationUnavailable ? (
            <div className="px-5 py-4 sm:px-6 sm:py-5 bg-[var(--warning-bg)] border-b border-[var(--warning-border)] flex items-start gap-3">
              <AlertTriangle className="size-5 text-[var(--warning-text)] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--warning-text)]">
                  Verification service unavailable
                </h2>
                <p className="text-[13px] text-[var(--warning-text)]/90 mt-1 leading-relaxed">
                  The public registry could not be queried right now. Please try again shortly or contact the office.
                </p>
              </div>
            </div>
          ) : isValid ? (
            <div className="px-5 py-4 sm:px-6 sm:py-5 bg-[var(--success-bg)] border-b border-[var(--success-border)] flex items-start gap-3">
              <CheckCircle2 className="size-5 text-[var(--success-text)] shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] font-semibold text-[var(--success-text)]">
                    Verified authentic document
                  </h2>
                  <Badge variant="success" dot className="text-[13px] h-6">
                    Valid
                  </Badge>
                </div>
                <p className="text-[13px] text-[var(--success-text)]/90 mt-1 leading-relaxed">
                  This serial number matches an active record issued by {institutionName}.
                </p>
              </div>
            </div>
          ) : isRevoked ? (
            <div className="px-5 py-4 sm:px-6 sm:py-5 bg-[var(--danger-bg)] border-b border-[var(--danger-border)] flex items-start gap-3">
              <XCircle className="size-5 text-[var(--danger-text)] shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] font-semibold text-[var(--danger-text)]">
                    Document revoked or voided
                  </h2>
                  <Badge variant="destructive" dot className="text-[13px] h-6">
                    Invalid
                  </Badge>
                </div>
                <p className="text-[13px] text-[var(--danger-text)]/90 mt-1 leading-relaxed">
                  This record exists in the archive but has been voided, refunded, or revoked by administration.
                </p>
              </div>
            </div>
          ) : (
            <div className="px-5 py-4 sm:px-6 sm:py-5 bg-surface-sunken border-b border-border flex items-start gap-3">
              <FileText className="size-5 text-text-muted shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-[15px] font-semibold text-foreground">
                    Record not found
                  </h2>
                  <Badge variant="neutral" className="text-[13px] h-6">
                    Unverified
                  </Badge>
                </div>
                <p className="text-[13px] text-text-muted mt-1 leading-relaxed">
                  No issued certificate, receipt, or payslip matched serial{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {decodedSerial || "N/A"}
                  </span>
                  .
                </p>
              </div>
            </div>
          )}

          <div className="p-5 sm:p-6 space-y-4">
            <dl className="divide-y divide-border text-sm">
              <div className="py-3 flex items-center justify-between gap-4 first:pt-0">
                <dt className="text-[13px] text-text-muted">Serial number</dt>
                <dd className="font-mono font-semibold text-foreground tabular-nums text-right break-all">
                  {result?.serial_number || decodedSerial || "—"}
                </dd>
              </div>

              {isFound && (
                <>
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[13px] text-text-muted">Document type</dt>
                    <dd className="font-semibold text-foreground text-right">
                      {formatDocumentType(result?.document_type)}
                    </dd>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[13px] text-text-muted">Holder name</dt>
                    <dd className="font-semibold text-foreground text-right">
                      {result?.holder_name || "—"}
                    </dd>
                  </div>

                  {result?.student_roll && (
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Roll number</dt>
                      <dd className="font-mono font-medium text-foreground tabular-nums text-right">
                        {result.student_roll}
                      </dd>
                    </div>
                  )}

                  {result?.class_name && (
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Class</dt>
                      <dd className="font-medium text-foreground text-right">
                        {result.class_name}
                      </dd>
                    </div>
                  )}

                  {result?.exam_name && (
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Examination</dt>
                      <dd className="font-medium text-foreground text-right">
                        {result.exam_name}
                      </dd>
                    </div>
                  )}

                  {result?.academic_year && (
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-[13px] text-text-muted">Academic year</dt>
                      <dd className="font-mono font-medium text-foreground tabular-nums text-right">
                        {result.academic_year}
                      </dd>
                    </div>
                  )}

                  <div className="py-3 flex items-center justify-between gap-4 last:pb-0">
                    <dt className="text-[13px] text-text-muted">Issued date</dt>
                    <dd className="font-mono font-medium text-foreground tabular-nums text-right">
                      {formatIssuedDate(result?.issued_at)}
                    </dd>
                  </div>
                </>
              )}
            </dl>

            <div className="pt-4 border-t border-border flex items-center justify-end">
              <Link
                href="/"
                className="taste-link inline-flex items-center text-[14px] font-medium text-text-secondary hover:text-[var(--gw-link)] min-h-11"
              >
                Return home
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter branding={branding} isStaffSignedIn={isStaffSignedIn} />
    </div>
  );
}

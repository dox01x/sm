import Link from "next/link";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatDhakaDate } from "@/lib/date-utils";
import { checkDistributedRateLimit, extractClientIp } from "@/lib/rate-limit";
import { ThemeToggleButton } from "@/components/layout/header";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  FileText,
  ArrowLeft,
  Building2,
  FileSearch,
} from "lucide-react";

export const dynamic = "force-dynamic";

interface VerificationPayload {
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
  const { serial } = await params;
  const decodedSerial = safeDecodeSerial(serial);

  let result: VerificationPayload | null = null;
  let verificationUnavailable = false;
  let rateLimited = false;
  let fallbackInstitutionName: string = INSTITUTION_DEFAULTS.name;

  const reqHeaders = await headers();
  const clientIp = extractClientIp(reqHeaders);
  const limitStatus = await checkDistributedRateLimit({
    key: `verify_doc:ip:${clientIp}`,
    maxAttempts: 10,
    windowSeconds: 60,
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
          try {
            const { data: school } = await client
              .from("school_info")
              .select("name")
              .limit(1)
              .maybeSingle();
            if (school?.name) fallbackInstitutionName = school.name;
          } catch {
            // Ignore secondary school lookup errors
          }
        } else if (data && typeof data === "object") {
          result = data as VerificationPayload;
        }
      }
    } catch {
      verificationUnavailable = true;
    }
  }

  const institutionName =
    (result?.institution_name && result.institution_name.trim()) ||
    fallbackInstitutionName;
  const isValid = Boolean(result?.valid) && !result?.revoked;
  const isRevoked = Boolean(result?.revoked);
  const isFound = Boolean(result?.document_type);

  return (
    <main className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-background/90">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-secondary hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-4" />
            <span>Back to Home</span>
          </Link>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="xs" className="gap-1.5">
              <Link href="/verify">
                <FileSearch className="size-3.5" />
                <span>Verify Another</span>
              </Link>
            </Button>
            <ThemeToggleButton />
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-xl">
          <div className="flex items-center justify-center gap-3 mb-6">
            <div className="size-10 rounded-xl border border-border bg-card shadow-xs flex items-center justify-center text-primary shrink-0">
              <ShieldCheck className="size-5" />
            </div>
            <div className="text-left">
              <h1 className="text-lg font-semibold text-foreground tracking-[-0.015em] leading-tight">
                Official Document Verification
              </h1>
              <p className="text-xs font-medium text-text-muted mt-0.5 flex items-center gap-1.5">
                <Building2 className="size-3.5 text-text-muted shrink-0" />
                <span>{institutionName}</span>
              </p>
            </div>
          </div>

          <section className="rounded-2xl bg-card border border-border shadow-[var(--shadow-card)] overflow-hidden">
            {rateLimited ? (
              <div className="px-6 py-5 bg-[var(--warning-bg)] border-b border-[var(--warning-border)] flex items-start gap-3.5">
                <AlertTriangle className="size-5 text-[var(--warning-text)] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-[var(--warning-text)]">
                    Too Many Verification Requests
                  </h2>
                  <p className="text-xs text-[var(--warning-text)]/90 mt-1 leading-relaxed">
                    Rate limit exceeded. Please wait a minute before verifying another serial number.
                  </p>
                </div>
              </div>
            ) : verificationUnavailable ? (
              <div className="px-6 py-5 bg-[var(--warning-bg)] border-b border-[var(--warning-border)] flex items-start gap-3.5">
                <AlertTriangle className="size-5 text-[var(--warning-text)] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-[var(--warning-text)]">
                    Verification Service Unavailable
                  </h2>
                  <p className="text-xs text-[var(--warning-text)]/90 mt-1 leading-relaxed">
                    The public verification registry could not be queried right now. Please try again later or contact the institution office.
                  </p>
                </div>
              </div>
            ) : isValid ? (
              <div className="px-6 py-5 bg-[var(--success-bg)] border-b border-[var(--success-border)] flex items-start gap-3.5">
                <CheckCircle2 className="size-5 text-[var(--success-text)] shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-semibold text-[var(--success-text)]">
                      Verified Authentic Document
                    </h2>
                    <Badge variant="success" dot className="text-[11px] h-5">
                      Valid
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--success-text)]/90 mt-1 leading-relaxed">
                    This serial number matches an active record issued by {institutionName}.
                  </p>
                </div>
              </div>
            ) : isRevoked ? (
              <div className="px-6 py-5 bg-[var(--danger-bg)] border-b border-[var(--danger-border)] flex items-start gap-3.5">
                <XCircle className="size-5 text-[var(--danger-text)] shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-semibold text-[var(--danger-text)]">
                      Document Revoked or Voided
                    </h2>
                    <Badge variant="destructive" dot className="text-[11px] h-5">
                      Invalid
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--danger-text)]/90 mt-1 leading-relaxed">
                    This record exists in the archive but has been voided, refunded, or revoked by administration.
                  </p>
                </div>
              </div>
            ) : (
              <div className="px-6 py-5 bg-surface-sunken border-b border-border flex items-start gap-3.5">
                <FileText className="size-5 text-text-muted shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-semibold text-foreground">
                      Record Not Found
                    </h2>
                    <Badge variant="neutral" className="text-[11px] h-5">
                      Unverified
                    </Badge>
                  </div>
                  <p className="text-xs text-text-muted mt-1 leading-relaxed">
                    No issued certificate, receipt, or payslip matched serial{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {decodedSerial || "N/A"}
                    </span>
                    .
                  </p>
                </div>
              </div>
            )}

            <div className="p-6 space-y-4">
              <dl className="divide-y divide-border text-sm">
                <div className="py-3 flex items-center justify-between gap-4 first:pt-0">
                  <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                    Serial No.
                  </dt>
                  <dd className="font-mono font-semibold text-foreground tabular-nums text-right break-all">
                    {result?.serial_number || decodedSerial || "—"}
                  </dd>
                </div>

                {isFound && (
                  <>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                        Document Type
                      </dt>
                      <dd className="font-semibold text-foreground text-right">
                        {formatDocumentType(result?.document_type)}
                      </dd>
                    </div>

                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                        Holder Name
                      </dt>
                      <dd className="font-semibold text-foreground text-right">
                        {result?.holder_name || "—"}
                      </dd>
                    </div>

                    {result?.class_name && (
                      <div className="py-3 flex items-center justify-between gap-4">
                        <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                          Class
                        </dt>
                        <dd className="font-medium text-foreground text-right">
                          {result.class_name}
                        </dd>
                      </div>
                    )}

                    {result?.academic_year && (
                      <div className="py-3 flex items-center justify-between gap-4">
                        <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                          Academic Year
                        </dt>
                        <dd className="font-mono font-medium text-foreground tabular-nums text-right">
                          {result.academic_year}
                        </dd>
                      </div>
                    )}

                    <div className="py-3 flex items-center justify-between gap-4 last:pb-0">
                      <dt className="text-xs font-medium text-text-muted uppercase tracking-wide">
                        Issued Date
                      </dt>
                      <dd className="font-mono font-medium text-foreground tabular-nums text-right">
                        {formatIssuedDate(result?.issued_at)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
                <Link
                  href="/portal/login"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline min-h-[36px]"
                >
                  <ArrowLeft className="size-3.5" />
                  Student &amp; Guardian Portal
                </Link>
                <Button asChild variant="outline" size="sm">
                  <Link href="/login">Faculty &amp; Admin</Link>
                </Button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

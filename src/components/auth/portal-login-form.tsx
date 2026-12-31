"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Loader2, MailCheck, RefreshCw } from "lucide-react";
import {
  AUTH_ERR,
  AUTH_FIELD,
  AUTH_HINT,
  AUTH_LABEL,
  GatewayAuthLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { GW_BTN_PRIMARY } from "@/components/landing/gateway-chrome";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SURFACE_ALERT_DANGER } from "@/components/ui/surface";
import type { PortalClassOption } from "@/lib/portal/classes";
import { cn, sanitizeInstitutionalPhone } from "@/lib/utils";

const portalOtpRequestFormSchema = z.object({
  classId: z.string(),
  identifier: z
    .string()
    .trim()
    .min(1, "Enter the student's roll number or Student ID.")
    .max(64, "Roll number or Student ID is too long.")
    .regex(
      /^[A-Za-z0-9_-]{1,64}$/,
      "Use only letters, numbers, hyphens, or underscores."
    ),
  phone: z
    .string()
    .trim()
    .min(6, "Enter the registered guardian phone number.")
    .max(32, "Phone number is too long."),
  guardianEmail: z
    .union([z.email("Enter a valid email address."), z.literal("")])
    .optional(),
});

type PortalOtpRequestValues = z.infer<typeof portalOtpRequestFormSchema>;

interface PortalOtpRequestResponse {
  success?: boolean;
  error?: string;
  challenge_id?: string;
  masked_email?: string;
  expires_in?: number;
  resend_after?: number;
  dev_mock_otp?: string;
}

interface PortalAuthApiResponse {
  success?: boolean;
  error?: string;
  student?: {
    name?: string | null;
  };
}

export interface PortalLoginFormProps extends InstitutionBrandingProps {
  initialClasses?: PortalClassOption[];
}

export function PortalLoginForm({
  branding,
  initialClasses = [],
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: PortalLoginFormProps) {
  const router = useRouter();
  const turnstileEnabled = isTurnstileClientEnabled();
  const safePhone = sanitizeInstitutionalPhone(branding?.phone);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const [classes, setClasses] = useState<PortalClassOption[]>(initialClasses);
  const [fetchingClasses, setFetchingClasses] = useState(false);
  const [classesFetchFailed, setClassesFetchFailed] = useState(false);
  const [classesRetryToken, setClassesRetryToken] = useState(0);
  const hasLoadedClassesRef = useRef(initialClasses.length > 0);

  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpMaskedEmail, setOtpMaskedEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [requestError, setRequestError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [lastOtpPayload, setLastOtpPayload] = useState<PortalOtpRequestValues | null>(null);

  const form = useForm<PortalOtpRequestValues>({
    resolver: zodResolver(portalOtpRequestFormSchema),
    defaultValues: {
      classId: "",
      identifier: "",
      phone: "",
      guardianEmail: "",
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (hasLoadedClassesRef.current) {
      return;
    }

    const controller = new AbortController();
    setFetchingClasses(true);
    setClassesFetchFailed(false);

    async function loadClasses() {
      try {
        const response = await fetch("/api/portal/classes", {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });

        if (!response.ok) {
          if (!controller.signal.aborted) {
            setClassesFetchFailed(true);
          }
          return;
        }

        const payload = (await response.json()) as {
          classes?: Array<{
            id?: unknown;
            name?: unknown;
            numeric_value?: unknown;
          }>;
        };

        if (!controller.signal.aborted) {
          if (!Array.isArray(payload.classes)) {
            setClassesFetchFailed(true);
            return;
          }

          const normalized = payload.classes
            .filter(
              (item): item is PortalClassOption =>
                typeof item?.id === "string" &&
                item.id.length > 0 &&
                typeof item?.name === "string" &&
                item.name.length > 0
            )
            .map((item) => ({
              id: item.id,
              name: item.name,
              numeric_value:
                typeof item.numeric_value === "number" ? item.numeric_value : null,
            }));

          setClasses(normalized);
          hasLoadedClassesRef.current = true;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setClassesFetchFailed(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setFetchingClasses(false);
        }
      }
    }

    void loadClasses();
    return () => {
      controller.abort();
    };
  }, [classesRetryToken]);

  async function requestPortalOtp(
    values: PortalOtpRequestValues,
    token: string | null
  ) {
    const response = await fetch("/api/portal/auth/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        class_id:
          values.classId && values.classId !== "_all" ? values.classId : undefined,
        identifier: values.identifier,
        phone: values.phone,
        guardian_email: values.guardianEmail?.trim() || undefined,
        turnstile_token: token,
      }),
    });

    const payload = (await response
      .json()
      .catch(() => ({}))) as PortalOtpRequestResponse;

    if (!response.ok || !payload.challenge_id) {
      const errMsg =
        payload.error || "Unable to send verification code. Please check your details.";
      setRequestError(errMsg);
      if (otpChallengeId) setOtpError(errMsg);
      toast.error(errMsg);
      setTurnstileReset((n) => n + 1);
      return false;
    }

    setRequestError(null);
    setLastOtpPayload(values);
    setOtpChallengeId(payload.challenge_id);
    setOtpMaskedEmail(payload.masked_email || "");
    setOtpCode("");
    setOtpError(null);
    setResendCooldown(payload.resend_after ?? 60);

    if (payload.dev_mock_otp) {
      toast.info(`Dev Mode OTP: ${payload.dev_mock_otp}`, { duration: 15000 });
    } else {
      toast.success(
        `Verification code sent to ${payload.masked_email || "your email"}.`
      );
    }
    return true;
  }

  const onRequestOtp = form.handleSubmit(async (values) => {
    setRequestError(null);
    if (turnstileEnabled && !turnstileToken) {
      const msg = "Please complete the security verification check.";
      setRequestError(msg);
      toast.error(msg);
      return;
    }

    try {
      await requestPortalOtp(values, turnstileToken);
      setTurnstileToken(null);
      setTurnstileReset((n) => n + 1);
    } catch {
      const msg = "An unexpected error occurred. Please try again.";
      setRequestError(msg);
      toast.error(msg);
      setTurnstileToken(null);
      setTurnstileReset((n) => n + 1);
    }
  });

  async function handleResendOtp() {
    if (resendingOtp || resendCooldown > 0 || !lastOtpPayload) return;
    if (turnstileEnabled && !turnstileToken) {
      const msg = "Please complete the security verification check to resend.";
      setOtpError(msg);
      toast.error(msg);
      return;
    }
    setOtpError(null);
    setResendingOtp(true);
    try {
      await requestPortalOtp(lastOtpPayload, turnstileToken);
      setTurnstileToken(null);
      setTurnstileReset((n) => n + 1);
    } catch {
      const msg = "Unable to resend verification code. Please try again.";
      setOtpError(msg);
      toast.error(msg);
    } finally {
      setResendingOtp(false);
    }
  }

  async function handleVerifyOtpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!otpChallengeId || verifyingOtp) return;

    const cleanedOtp = otpCode.replace(/\D/g, "").slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setOtpError("Enter the 6-digit verification code from your email.");
      otpInputRef.current?.focus();
      return;
    }

    setOtpError(null);
    setVerifyingOtp(true);
    try {
      const response = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challenge_id: otpChallengeId,
          otp: cleanedOtp,
        }),
      });

      const payload = (await response
        .json()
        .catch(() => ({}))) as PortalAuthApiResponse;

      if (!response.ok) {
        const errMsg = payload.error || "Invalid or expired verification code.";
        setOtpError(errMsg);
        toast.error(errMsg);
        return;
      }

      toast.success(`Signed in as ${payload.student?.name || "Student"}`);
      router.push("/portal");
      router.refresh();
    } catch {
      const errMsg = "An unexpected error occurred. Please try again.";
      setOtpError(errMsg);
      toast.error(errMsg);
    } finally {
      setVerifyingOtp(false);
    }
  }

  const busy = form.formState.isSubmitting || verifyingOtp || resendingOtp;

  const classSelectPlaceholder = fetchingClasses
    ? "Loading..."
    : classes.length === 0
      ? classesFetchFailed
        ? "Classes unavailable (optional)"
        : "All classes (optional)"
      : "All classes (optional)";

  return (
    <GatewayAuthLayout
      audience="portal"
      eyebrow="Student and guardian access"
      heading="Guardian Portal"
      description="Check daily attendance, published report cards, examination admit cards, class routines, and tuition fee receipts with email verification."
      branding={branding}
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
    >
      {otpChallengeId ? (
        <div key="portal-otp-verify">
            <div className="mb-6">
              <p className="text-[13px] font-semibold text-[var(--gw-link)] tabular-nums">
                Step 2 of 2
              </p>
              <h2 className="mt-1 text-[19px] font-semibold leading-[1.375] text-foreground">
                Enter code
              </h2>
            </div>

            {otpError && (
              <div
                id="portal-otp-error"
                role="alert"
                className={cn(
                  SURFACE_ALERT_DANGER,
                  "mb-5 flex items-start gap-2.5 p-3.5 text-[14px] leading-snug"
                )}
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{otpError}</span>
              </div>
            )}

            <form
              onSubmit={handleVerifyOtpSubmit}
              noValidate
              className="space-y-4"
            >
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] p-4 text-[14px] text-[var(--success-text)]">
                <MailCheck className="mt-0.5 size-4.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="leading-snug">
                    Code sent to
                  </p>
                  <p className="mt-0.5 break-all font-semibold tabular-nums">
                    {otpMaskedEmail}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="portal-otp" className={AUTH_LABEL}>
                  6-digit code
                </label>
                <input
                  ref={otpInputRef}
                  id="portal-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setOtpCode(digits);
                    if (otpError) setOtpError(null);
                  }}
                  placeholder="000000"
                  disabled={verifyingOtp}
                  aria-invalid={Boolean(otpError)}
                  aria-describedby={otpError ? "portal-otp-error" : undefined}
                  className={cn(
                    AUTH_FIELD,
                    "text-center font-mono text-xl font-semibold tracking-[0.35em] tabular-nums"
                  )}
                />
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={verifyingOtp}
                  className={cn(
                    GW_BTN_PRIMARY,
                    "w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  )}
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Verifying code...</span>
                    </>
                  ) : (
                    <span>Verify and open portal</span>
                  )}
                </button>
              </div>

              <TurnstileWidget
                action="portal_otp_request"
                onTokenChange={setTurnstileToken}
                resetSignal={turnstileReset}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setOtpChallengeId(null);
                    setOtpCode("");
                    setOtpError(null);
                    setTurnstileToken(null);
                    setTurnstileReset((n) => n + 1);
                  }}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[14px] font-medium text-text-secondary transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Edit student details</span>
                </button>

                <button
                  type="button"
                  disabled={resendCooldown > 0 || resendingOtp}
                  onClick={() => void handleResendOtp()}
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-[14px] font-medium text-[var(--gw-link)] tabular-nums hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
                >
                  <RefreshCw
                    className={cn("size-3.5", resendingOtp && "animate-spin")}
                    aria-hidden="true"
                  />
                  <span>
                    {resendCooldown > 0
                      ? `Resend in ${resendCooldown}s`
                      : "Resend code"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div key="portal-otp-request">
            <div className="mb-6">
              <p className="text-[13px] font-semibold text-[var(--gw-link)] tabular-nums">
                Step 1 of 2
              </p>
              <h2 className="mt-1 text-[19px] font-semibold leading-[1.375] text-foreground">
                Find student
              </h2>
            </div>

            {requestError && (
              <div
                role="alert"
                className={cn(
                  SURFACE_ALERT_DANGER,
                  "mb-5 flex items-start gap-2.5 p-3.5 text-[14px] leading-snug"
                )}
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{requestError}</span>
              </div>
            )}

            <form
              onSubmit={onRequestOtp}
              method="post"
              noValidate
              className="space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="portal-class"
                    className={cn(AUTH_LABEL, "flex items-center gap-1.5")}
                  >
                    <span>Class</span>
                    {fetchingClasses && (
                      <Loader2
                        className="size-3.5 animate-spin text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </label>
                  {classesFetchFailed && !fetchingClasses && (
                    <button
                      type="button"
                      onClick={() => setClassesRetryToken((n) => n + 1)}
                      className="min-h-11 px-1 text-[13.5px] font-medium text-[var(--gw-link)] hover:underline cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>

                <Controller
                  control={form.control}
                  name="classId"
                  render={({ field }) => (
                    <Select
                      name="classId"
                      value={field.value}
                      onValueChange={(val) => {
                        field.onChange(val);
                        if (requestError) setRequestError(null);
                      }}
                      disabled={fetchingClasses || busy || classes.length === 0}
                    >
                      <SelectTrigger
                        id="portal-class"
                        aria-busy={fetchingClasses}
                        className="h-12 sm:h-12 w-full rounded-lg border border-border-strong bg-background px-3.5 text-[16px] font-normal text-foreground hover:bg-background focus:border-[var(--gw-link)]"
                      >
                        <SelectValue placeholder={classSelectPlaceholder} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="_all">All classes</SelectItem>
                        {classes.map((cls) => (
                          <SelectItem key={cls.id} value={cls.id}>
                            {cls.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="portal-identifier" className={AUTH_LABEL}>
                  Roll number or Student ID
                </label>
                <input
                  id="portal-identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="e.g. 12 or STU-2026-014"
                  disabled={busy}
                  aria-invalid={Boolean(form.formState.errors.identifier)}
                  aria-describedby={
                    form.formState.errors.identifier
                      ? "portal-identifier-error"
                      : undefined
                  }
                  className={AUTH_FIELD}
                  {...form.register("identifier", {
                    onChange: () => {
                      if (requestError) setRequestError(null);
                    },
                  })}
                />
                {form.formState.errors.identifier && (
                  <p id="portal-identifier-error" role="alert" className={AUTH_ERR}>
                    {form.formState.errors.identifier.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="portal-phone" className={AUTH_LABEL}>
                  Registered guardian phone
                </label>
                <input
                  id="portal-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="Enter 11-digit mobile number"
                  disabled={busy}
                  aria-invalid={Boolean(form.formState.errors.phone)}
                  aria-describedby={
                    form.formState.errors.phone ? "portal-phone-error" : undefined
                  }
                  className={cn(AUTH_FIELD, "tabular-nums")}
                  {...form.register("phone", {
                    onChange: () => {
                      if (requestError) setRequestError(null);
                    },
                  })}
                />
                {form.formState.errors.phone && (
                  <p id="portal-phone-error" role="alert" className={AUTH_ERR}>
                    {form.formState.errors.phone.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="portal-guardian-email"
                  className={cn(AUTH_LABEL, "flex items-center gap-1.5")}
                >
                  <span>Guardian email</span>
                  <span className="font-normal text-[13px] text-text-muted">
                    (optional)
                  </span>
                </label>
                <input
                  id="portal-guardian-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="Leave blank if unsure"
                  disabled={busy}
                  aria-invalid={Boolean(form.formState.errors.guardianEmail)}
                  aria-describedby={
                    form.formState.errors.guardianEmail
                      ? "portal-guardian-email-error"
                      : "portal-guardian-email-hint"
                  }
                  className={AUTH_FIELD}
                  {...form.register("guardianEmail", {
                    onChange: () => {
                      if (requestError) setRequestError(null);
                    },
                  })}
                />
                <p id="portal-guardian-email-hint" className={AUTH_HINT}>
                  Leave blank to use your email on file. No email? Call the office
                  {safePhone ? (
                    <>
                      {" "}
                      at{" "}
                      <a
                        href={`tel:${safePhone}`}
                        className="font-semibold text-[var(--gw-link)] tabular-nums underline-offset-4 hover:underline"
                      >
                        {safePhone}
                      </a>
                    </>
                  ) : null}
                  .
                </p>
                {form.formState.errors.guardianEmail && (
                  <p
                    id="portal-guardian-email-error"
                    role="alert"
                    className={AUTH_ERR}
                  >
                    {form.formState.errors.guardianEmail.message}
                  </p>
                )}
              </div>

              <TurnstileWidget
                action="portal_otp_request"
                onTokenChange={setTurnstileToken}
                resetSignal={turnstileReset}
              />

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className={cn(
                    GW_BTN_PRIMARY,
                    "w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  )}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Sending code...</span>
                    </>
                  ) : (
                    <span>Send code</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}
    </GatewayAuthLayout>
  );
}

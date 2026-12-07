"use client";

import * as React from "react";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Shield,
  Users,
  MailCheck,
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AuthSplitLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { EASE_CALM, GoogleIcon } from "@/components/auth/password-strength";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import type { PortalClassOption } from "@/lib/portal/classes";

const REMEMBER_EMAIL_STORAGE_KEY = "auth_remembered_staff_email";

const staffLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address."),
  password: z.string().min(1, "Enter your account password."),
  rememberMe: z.boolean(),
});

type StaffLoginValues = z.infer<typeof staffLoginSchema>;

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

export type AuthMode = "staff" | "portal";

export interface InteractiveAuthShellProps extends InstitutionBrandingProps {
  initialMode?: AuthMode;
  initialClasses?: PortalClassOption[];
}

export function InteractiveAuthShell({
  initialMode = "staff",
  initialClasses = [],
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: InteractiveAuthShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReduced = useReducedMotion();
  const turnstileEnabled = isTurnstileClientEnabled();

  const rawNext = searchParams.get("next") ?? "/dashboard";
  const nextPath =
    rawNext.startsWith("/") &&
    !rawNext.startsWith("//") &&
    !rawNext.startsWith("/\\")
      ? rawNext
      : "/dashboard";

  const authError = searchParams.get("error");
  const reason = searchParams.get("reason");
  const resetStatus = searchParams.get("reset");

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Turnstile state per mode
  const [staffTurnstileToken, setStaffTurnstileToken] = useState<string | null>(null);
  const [staffTurnstileReset, setStaffTurnstileReset] = useState(0);
  const [portalTurnstileToken, setPortalTurnstileToken] = useState<string | null>(null);
  const [portalTurnstileReset, setPortalTurnstileReset] = useState(0);

  // Preloaded classes (only fallback-fetch if server did not provide any)
  const [classes, setClasses] = useState<PortalClassOption[]>(initialClasses);
  const [fetchingClasses, setFetchingClasses] = useState(false);
  const [classesFetchFailed, setClassesFetchFailed] = useState(false);
  const [classesRetryToken, setClassesRetryToken] = useState(0);
  const hasLoadedClassesRef = useRef(initialClasses.length > 0);

  // Email OTP 2-step state for Guardian Portal
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpMaskedEmail, setOtpMaskedEmail] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const lastOtpPayloadRef = useRef<PortalOtpRequestValues | null>(null);

  const supabase = useMemo(() => createClient(), []);
  const showedNoticeRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const staffForm = useForm<StaffLoginValues>({
    resolver: zodResolver(staffLoginSchema),
    defaultValues: {
      email: "",
      password: "",
      rememberMe: false,
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  useEffect(() => {
    try {
      const savedEmail = window.localStorage.getItem(REMEMBER_EMAIL_STORAGE_KEY);
      if (savedEmail && savedEmail.trim().length > 0) {
        staffForm.setValue("email", savedEmail.trim(), { shouldDirty: false });
        staffForm.setValue("rememberMe", true, { shouldDirty: false });
      }
    } catch {
      // Ignore storage access errors
    }
  }, [staffForm]);

  const portalForm = useForm<PortalOtpRequestValues>({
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
    if (showedNoticeRef.current) return;
    if (authError === "auth") {
      showedNoticeRef.current = true;
      toast.error("Sign-in link expired or is invalid. Please try again.");
    } else if (reason === "session_expired") {
      showedNoticeRef.current = true;
      toast.info("Your session has expired. Please sign in again.");
    } else if (reason === "no_role" || reason === "access_denied") {
      showedNoticeRef.current = true;
      toast.error("Your account does not have an assigned institutional role yet.");
    } else if (resetStatus === "success") {
      showedNoticeRef.current = true;
      toast.success("Password updated. You may now sign in with your new password.");
    }
  }, [authError, reason, resetStatus]);

  // Only fetch classes client-side if SSR did not already preload them
  useEffect(() => {
    if (mode !== "portal" || hasLoadedClassesRef.current) {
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
  }, [mode, classesRetryToken]);

  const switchMode = useCallback(
    (nextMode: AuthMode) => {
      if (nextMode === mode) return;
      setMode(nextMode);

      const targetPath = nextMode === "portal" ? "/portal/login" : "/login";
      const nextParams = new URLSearchParams();
      const preservedNext = searchParams.get("next");
      if (preservedNext) {
        nextParams.set("next", preservedNext);
      }
      const query = nextParams.toString();
      const targetUrl = query ? `${targetPath}?${query}` : targetPath;
      try {
        window.history.replaceState(null, "", targetUrl);
      } catch {
        // Ignore History API errors in restricted environments
      }
    },
    [mode, searchParams]
  );

  const watchedEmail = useWatch({
    control: staffForm.control,
    name: "email",
    defaultValue: "",
  });
  const forgotPasswordHref = useMemo(() => {
    const trimmed = (watchedEmail ?? "").trim();
    if (!trimmed) return "/forgot-password";
    return `/forgot-password?email=${encodeURIComponent(trimmed)}`;
  }, [watchedEmail]);

  const onStaffSubmit = staffForm.handleSubmit(async (values) => {
    if (turnstileEnabled && !staffTurnstileToken) {
      toast.error("Please complete the security verification check.");
      return;
    }

    try {
      const guardRes = await fetch("/api/auth/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "staff_login",
          email: values.email,
          turnstile_token: staffTurnstileToken,
        }),
      });
      if (!guardRes.ok) {
        const guardJson = (await guardRes.json().catch(() => ({}))) as { error?: string };
        toast.error(guardJson.error || "Too many login attempts. Please try again later.");
        setStaffTurnstileReset((n) => n + 1);
        return;
      }

      try {
        if (values.rememberMe) {
          window.localStorage.setItem(REMEMBER_EMAIL_STORAGE_KEY, values.email);
        } else {
          window.localStorage.removeItem(REMEMBER_EMAIL_STORAGE_KEY);
        }
      } catch {
        // Storage is optional
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        toast.error(error.message);
        setStaffTurnstileReset((n) => n + 1);
        return;
      }

      toast.success("Signed in successfully.");
      router.push(nextPath);
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
      setStaffTurnstileReset((n) => n + 1);
    }
  });

  async function handleGoogleLogin() {
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        toast.error(error.message);
        setGoogleLoading(false);
      }
    } catch {
      toast.error("Google sign-in could not be initiated.");
      setGoogleLoading(false);
    }
  }

  async function requestPortalOtp(values: PortalOtpRequestValues, token: string | null) {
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

    const payload = (await response.json().catch(() => ({}))) as PortalOtpRequestResponse;

    if (!response.ok || !payload.challenge_id) {
      toast.error(
        payload.error || "Unable to send verification code. Please check your details."
      );
      setPortalTurnstileReset((n) => n + 1);
      return false;
    }

    lastOtpPayloadRef.current = values;
    setOtpChallengeId(payload.challenge_id);
    setOtpMaskedEmail(payload.masked_email || "");
    setOtpCode("");
    setOtpError(null);
    setResendCooldown(payload.resend_after ?? 60);

    if (payload.dev_mock_otp) {
      toast.info(`Dev Mode OTP: ${payload.dev_mock_otp}`, { duration: 15000 });
    } else {
      toast.success(`Verification code sent to ${payload.masked_email || "your email"}.`);
    }
    return true;
  }

  const onPortalRequestOtp = portalForm.handleSubmit(async (values) => {
    if (turnstileEnabled && !portalTurnstileToken) {
      toast.error("Please complete the security verification check.");
      return;
    }

    try {
      await requestPortalOtp(values, portalTurnstileToken);
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
      setPortalTurnstileReset((n) => n + 1);
    }
  });

  async function handleResendOtp() {
    if (resendingOtp || resendCooldown > 0 || !lastOtpPayloadRef.current) return;
    if (turnstileEnabled && !portalTurnstileToken) {
      toast.error("Please complete the security verification check to resend.");
      return;
    }
    setResendingOtp(true);
    try {
      await requestPortalOtp(lastOtpPayloadRef.current, portalTurnstileToken);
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

      const payload = (await response.json().catch(() => ({}))) as PortalAuthApiResponse;

      if (!response.ok) {
        const errMsg = payload.error || "Invalid or expired verification code.";
        setOtpError(errMsg);
        toast.error(errMsg);
        return;
      }

      toast.success(`Welcome, ${payload.student?.name || "Student"}!`);
      router.push("/portal");
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
    } finally {
      setVerifyingOtp(false);
    }
  }

  const staffBusy = staffForm.formState.isSubmitting || googleLoading;
  const portalBusy = portalForm.formState.isSubmitting || verifyingOtp || resendingOtp;

  const panelInitial = prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6 };
  const panelAnimate = { opacity: 1, y: 0 };
  const panelExit = prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 };
  const panelTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.2, ease: EASE_CALM };

  const statusBanner = useMemo(() => {
    if (resetStatus === "success") {
      return {
        tone: "success" as const,
        message: "Password updated. Sign in with your new credentials.",
      };
    }
    if (reason === "session_expired") {
      return {
        tone: "warning" as const,
        message: "Your session has expired. Please sign in again.",
      };
    }
    if (reason === "no_role" || reason === "access_denied") {
      return {
        tone: "warning" as const,
        message: "Access requires an assigned faculty or administrative role.",
      };
    }
    if (authError === "auth") {
      return {
        tone: "warning" as const,
        message: "The sign-in or recovery link has expired or is invalid.",
      };
    }
    return null;
  }, [authError, reason, resetStatus]);

  const classSelectPlaceholder = fetchingClasses
    ? "Loading..."
    : classes.length === 0
      ? classesFetchFailed
        ? "Classes unavailable (Optional)"
        : "All Classes (Optional)"
      : "All Classes (Optional)";

  return (
    <AuthSplitLayout
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
      audience={mode}
      canvasMotto={
        mode === "staff"
          ? "Faculty and administration office portal"
          : "Student attendance, results, and fee records"
      }
    >
      <div
        role="tablist"
        aria-label="Sign-in mode"
        className="relative grid grid-cols-2 gap-1 rounded-xl border border-border bg-surface-sunken p-1 mb-6"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "staff"}
          aria-controls="staff-auth-panel"
          id="tab-staff-auth"
          onClick={() => switchMode("staff")}
          className={cn(
            "relative z-10 min-h-[40px] sm:h-9 px-3 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none",
            mode === "staff"
              ? "text-foreground font-semibold"
              : "text-text-secondary hover:text-foreground"
          )}
        >
          {mode === "staff" && (
            <m.span
              layoutId="auth-mode-pill"
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { duration: 0.22, ease: EASE_CALM }
              }
              className="absolute inset-0 rounded-lg bg-card border border-border/80 shadow-xs"
              aria-hidden="true"
            />
          )}
          <Shield
            className="size-3.5 relative z-10 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="relative z-10 whitespace-nowrap">Faculty &amp; Admin</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "portal"}
          aria-controls="portal-auth-panel"
          id="tab-portal-auth"
          onClick={() => switchMode("portal")}
          className={cn(
            "relative z-10 min-h-[40px] sm:h-9 px-3 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none",
            mode === "portal"
              ? "text-foreground font-semibold"
              : "text-text-secondary hover:text-foreground"
          )}
        >
          {mode === "portal" && (
            <m.span
              layoutId="auth-mode-pill"
              transition={
                prefersReduced
                  ? { duration: 0 }
                  : { duration: 0.22, ease: EASE_CALM }
              }
              className="absolute inset-0 rounded-lg bg-card border border-border/80 shadow-xs"
              aria-hidden="true"
            />
          )}
          <Users
            className="size-3.5 relative z-10 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span className="relative z-10 whitespace-nowrap">Student Portal</span>
        </button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {mode === "staff" ? (
          <m.div
            key="staff-panel"
            id="staff-auth-panel"
            role="tabpanel"
            aria-labelledby="tab-staff-auth"
            initial={panelInitial}
            animate={panelAnimate}
            exit={panelExit}
            transition={panelTransition}
          >
            <div className="mb-5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Staff Sign In
              </h1>
              <p className="mt-1 text-[13.5px] text-text-muted">
                Enter your faculty or office account credentials
              </p>
            </div>

            {statusBanner && (
              <div
                role="alert"
                className={cn(
                  "mb-5 flex items-start gap-2.5 rounded-lg border p-3 text-[13px] leading-snug",
                  statusBanner.tone === "success"
                    ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]"
                    : "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
                )}
              >
                {statusBanner.tone === "success" ? (
                  <CheckCircle2 className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{statusBanner.message}</span>
              </div>
            )}

            <form onSubmit={onStaffSubmit} method="post" noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="staff-email">Email Address</Label>
                <Input
                  id="staff-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="Enter your email address"
                  disabled={staffBusy}
                  aria-invalid={Boolean(staffForm.formState.errors.email)}
                  aria-describedby={
                    staffForm.formState.errors.email
                      ? "staff-email-error"
                      : undefined
                  }
                  {...staffForm.register("email")}
                />
                {staffForm.formState.errors.email && (
                  <p
                    id="staff-email-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {staffForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="staff-password">Password</Label>
                <div className="relative">
                  <Input
                    id="staff-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    disabled={staffBusy}
                    aria-invalid={Boolean(staffForm.formState.errors.password)}
                    aria-describedby={
                      staffForm.formState.errors.password
                        ? "staff-password-error"
                        : undefined
                    }
                    className="pr-10"
                    {...staffForm.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={staffBusy}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 size-9.5 flex items-center justify-center rounded-r-lg text-text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {showPassword ? (
                      <Eye className="size-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {staffForm.formState.errors.password && (
                  <p
                    id="staff-password-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {staffForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <Controller
                  control={staffForm.control}
                  name="rememberMe"
                  render={({ field }) => (
                    <label
                      htmlFor="staff-remember-me"
                      className="inline-flex min-h-[40px] items-center gap-2 text-[13.5px] text-text-secondary hover:text-foreground transition-colors cursor-pointer select-none"
                    >
                      <Checkbox
                        id="staff-remember-me"
                        checked={field.value}
                        onCheckedChange={(checked) =>
                          field.onChange(checked === true)
                        }
                        disabled={staffBusy}
                      />
                      <span>Remember me</span>
                    </label>
                  )}
                />

                <Link
                  href={forgotPasswordHref}
                  className="inline-flex min-h-[40px] items-center px-1 text-[13.5px] font-medium text-primary hover:underline"
                >
                  Forgot password?
                </Link>
              </div>

              <TurnstileWidget
                action="staff_login"
                onTokenChange={setStaffTurnstileToken}
                resetSignal={staffTurnstileReset}
              />

              <Button
                type="submit"
                disabled={staffBusy}
                className="group w-full h-10"
              >
                {staffForm.formState.isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </Button>
            </form>

            {process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH === "true" && (
              <>
                <div className="flex items-center gap-3 my-5">
                  <div className="h-px flex-1 bg-border" />
                  <span className="text-xs font-medium text-text-muted">
                    or continue with
                  </span>
                  <div className="h-px flex-1 bg-border" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGoogleLogin}
                  disabled={staffBusy}
                  className="w-full h-10 gap-2.5"
                >
                  {googleLoading ? (
                    <Loader2 className="size-4 animate-spin text-text-muted" aria-hidden="true" />
                  ) : (
                    <GoogleIcon />
                  )}
                  <span>Continue with Google</span>
                </Button>
              </>
            )}
          </m.div>
        ) : (
          <m.div
            key="portal-panel"
            id="portal-auth-panel"
            role="tabpanel"
            aria-labelledby="tab-portal-auth"
            initial={panelInitial}
            animate={panelAnimate}
            exit={panelExit}
            transition={panelTransition}
          >
            <div className="mb-5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Student &amp; Guardian Portal
              </h1>
              <p className="mt-1 text-[13.5px] text-text-muted">
                Verify with a 6-digit email OTP to view attendance, published report cards, and fee receipts.
              </p>
            </div>

            {otpChallengeId ? (
              <form onSubmit={handleVerifyOtpSubmit} noValidate className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] p-3.5 text-[13px] text-[var(--success-text)]">
                  <MailCheck className="size-4.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="leading-snug">
                      A 6-digit verification code has been sent to
                    </p>
                    <p className="font-mono font-semibold mt-0.5 break-all">
                      {otpMaskedEmail}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="portal-otp">6-Digit Email Verification Code (OTP)</Label>
                  <Input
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
                    placeholder="Enter 6-digit code"
                    disabled={verifyingOtp}
                    className="font-mono text-center text-lg tracking-[0.4em] h-11"
                  />
                  {otpError && (
                    <p role="alert" className="text-xs font-medium text-[var(--danger-text)]">
                      {otpError}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={verifyingOtp || otpCode.length !== 6}
                  className="w-full h-10"
                >
                  {verifyingOtp ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Verifying code...</span>
                    </>
                  ) : (
                    <span>Verify &amp; Open Portal</span>
                  )}
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpChallengeId(null);
                      setOtpCode("");
                      setOtpError(null);
                      setPortalTurnstileReset((n) => n + 1);
                    }}
                    className="inline-flex items-center gap-1 font-medium text-text-muted hover:text-foreground cursor-pointer"
                  >
                    <ArrowLeft className="size-3.5" aria-hidden="true" />
                    <span>Edit student details</span>
                  </button>

                  <button
                    type="button"
                    disabled={resendCooldown > 0 || resendingOtp}
                    onClick={() => void handleResendOtp()}
                    className="inline-flex items-center gap-1 font-medium text-[var(--link)] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                  >
                    <RefreshCw
                      className={cn("size-3", resendingOtp && "animate-spin")}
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
            ) : (
              <form
                onSubmit={onPortalRequestOtp}
                method="post"
                noValidate
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="portal-class"
                      className="flex items-center gap-1.5"
                    >
                      <span>Class</span>
                      <span className="font-normal text-xs text-text-muted">
                        (Optional)
                      </span>
                      {fetchingClasses && (
                        <Loader2
                          className="size-3.5 animate-spin text-primary"
                          aria-hidden="true"
                        />
                      )}
                    </Label>
                    {classesFetchFailed && !fetchingClasses && (
                      <button
                        type="button"
                        onClick={() => setClassesRetryToken((n) => n + 1)}
                        className="text-xs font-medium text-[var(--link)] hover:underline cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                  <Controller
                    control={portalForm.control}
                    name="classId"
                    render={({ field }) => (
                      <Select
                        name="classId"
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={fetchingClasses || portalBusy || classes.length === 0}
                      >
                        <SelectTrigger
                          id="portal-class"
                          aria-busy={fetchingClasses}
                          className="w-full"
                        >
                          <SelectValue placeholder={classSelectPlaceholder} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="_all">All Classes</SelectItem>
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

                <div className="space-y-1.5">
                  <Label htmlFor="portal-identifier">
                    Roll Number or Student ID
                  </Label>
                  <Input
                    id="portal-identifier"
                    type="text"
                    autoComplete="username"
                    placeholder="e.g. 12 or STU-2026-014"
                    disabled={portalBusy}
                    aria-invalid={Boolean(portalForm.formState.errors.identifier)}
                    aria-describedby={
                      portalForm.formState.errors.identifier
                        ? "portal-identifier-error"
                        : undefined
                    }
                    {...portalForm.register("identifier")}
                  />
                  {portalForm.formState.errors.identifier && (
                    <p
                      id="portal-identifier-error"
                      role="alert"
                      className="text-xs font-medium text-[var(--danger-text)]"
                    >
                      {portalForm.formState.errors.identifier.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="portal-phone">Registered Guardian Phone</Label>
                  <Input
                    id="portal-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Enter 11-digit mobile number"
                    disabled={portalBusy}
                    aria-invalid={Boolean(portalForm.formState.errors.phone)}
                    aria-describedby={
                      portalForm.formState.errors.phone
                        ? "portal-phone-error"
                        : undefined
                    }
                    {...portalForm.register("phone")}
                  />
                  {portalForm.formState.errors.phone && (
                    <p
                      id="portal-phone-error"
                      role="alert"
                      className="text-xs font-medium text-[var(--danger-text)]"
                    >
                      {portalForm.formState.errors.phone.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <Label htmlFor="portal-guardian-email">
                      Registered Guardian Email
                    </Label>
                    <span className="font-normal text-xs text-text-muted">
                      Auto-used if left blank
                    </span>
                  </div>
                  <Input
                    id="portal-guardian-email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="guardian@email.com (optional confirmation)"
                    disabled={portalBusy}
                    aria-invalid={Boolean(portalForm.formState.errors.guardianEmail)}
                    {...portalForm.register("guardianEmail")}
                  />
                  <p className="text-xs text-text-muted leading-snug">
                    A 6-digit OTP goes to the guardian email on file. Leave blank to auto-detect or enter to verify.
                  </p>
                  {portalForm.formState.errors.guardianEmail && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-[var(--danger-text)]"
                    >
                      {portalForm.formState.errors.guardianEmail.message}
                    </p>
                  )}
                </div>

                <TurnstileWidget
                  action="portal_otp_request"
                  onTokenChange={setPortalTurnstileToken}
                  resetSignal={portalTurnstileReset}
                />

                <div className="pt-1">
                  <Button
                    type="submit"
                    disabled={portalBusy}
                    className="group w-full h-10"
                  >
                    {portalForm.formState.isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Sending verification code...</span>
                      </>
                    ) : (
                      <span>Send Verification Code to Email</span>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </m.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

export { ForgotPasswordShell } from "./forgot-password-form";
export { ResetPasswordShell } from "./reset-password-form";

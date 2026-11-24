"use client";

import * as React from "react";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
  Check,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  MailCheck,
  Shield,
  ShieldAlert,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AuthSplitLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";

const EASE_CALM = [0.22, 1, 0.36, 1] as const;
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

const portalLoginSchema = z.object({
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
});

type PortalLoginValues = z.infer<typeof portalLoginSchema>;

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your account email address.")
    .email("Enter a valid email address."),
});

type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long.")
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z
      .string()
      .min(1, "Please confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;

interface PortalClassOption {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface PortalAuthApiResponse {
  success?: boolean;
  error?: string;
  student?: {
    name?: string | null;
  };
}

function GoogleIcon() {
  return (
    <svg className="size-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

export type AuthMode = "staff" | "portal";

export interface InteractiveAuthShellProps extends InstitutionBrandingProps {
  initialMode?: AuthMode;
}

export function InteractiveAuthShell({
  initialMode = "staff",
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: InteractiveAuthShellProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReduced = useReducedMotion();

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

  const [classes, setClasses] = useState<PortalClassOption[]>([]);
  const [fetchingClasses, setFetchingClasses] = useState(false);
  const [classesFetchFailed, setClassesFetchFailed] = useState(false);
  const [classesRetryToken, setClassesRetryToken] = useState(0);
  const hasLoadedClassesRef = useRef(false);

  const supabase = useMemo(() => createClient(), []);
  const showedNoticeRef = useRef(false);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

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

  const portalForm = useForm<PortalLoginValues>({
    resolver: zodResolver(portalLoginSchema),
    defaultValues: {
      classId: "",
      identifier: "",
      phone: "",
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
    try {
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
        return;
      }

      toast.success("Signed in successfully.");
      router.push(nextPath);
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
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

  const onPortalSubmit = portalForm.handleSubmit(async (values) => {
    try {
      const response = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          class_id:
            values.classId && values.classId !== "_all"
              ? values.classId
              : undefined,
          identifier: values.identifier,
          phone: values.phone,
        }),
      });

      const payload = (await response.json()) as PortalAuthApiResponse;

      if (!response.ok) {
        toast.error(
          payload.error || "Authentication failed. Please verify your credentials."
        );
        return;
      }

      toast.success(`Welcome, ${payload.student?.name || "Student"}!`);
      router.push("/portal");
      router.refresh();
    } catch {
      toast.error("An unexpected error occurred. Please try again.");
    }
  });

  const staffBusy = staffForm.formState.isSubmitting || googleLoading;
  const portalBusy = portalForm.formState.isSubmitting;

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
    ? "Loading classes..."
    : classes.length === 0
      ? classesFetchFailed
        ? "Classes unavailable (Optional)"
        : "No classes available (Optional)"
      : "All Classes (Optional)";

  return (
    <AuthSplitLayout
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
      canvasMotto={
        mode === "staff"
          ? "Clarity and stewardship across every academic record."
          : "Transparent progress for students and families."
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
            "relative z-10 h-9 px-3 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none",
            mode === "staff"
              ? "text-foreground font-semibold"
              : "text-text-secondary hover:text-foreground"
          )}
        >
          {mode === "staff" && (
            <motion.span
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
            "relative z-10 h-9 px-3 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none",
            mode === "portal"
              ? "text-foreground font-semibold"
              : "text-text-secondary hover:text-foreground"
          )}
        >
          {mode === "portal" && (
            <motion.span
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
          <motion.div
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
                Sign in to workspace
              </h1>
              <p className="mt-1 text-[13.5px] text-text-muted">
                Sign in with your faculty or administration account to manage the institution.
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
                  placeholder="name@institution.edu"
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
                      className="inline-flex min-h-[34px] items-center gap-2 text-[13px] text-text-muted hover:text-foreground transition-colors cursor-pointer select-none"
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
                  className="inline-flex min-h-[34px] items-center px-1 text-[13px] font-medium text-primary hover:underline"
                >
                  Forgot password?
                </Link>
              </div>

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
                  <>
                    <span>Sign In</span>
                    <ArrowRight
                      className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </>
                )}
              </Button>
            </form>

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
          </motion.div>
        ) : (
          <motion.div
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
                View attendance logs, published report cards, and fee receipts.
              </p>
            </div>

            <form onSubmit={onPortalSubmit} method="post" noValidate className="space-y-4">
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
                      className="text-xs font-medium text-primary hover:underline cursor-pointer"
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
                  placeholder="01XXXXXXXXX"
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

              <div className="pt-1">
                <Button
                  type="submit"
                  disabled={portalBusy}
                  className="group w-full h-10"
                >
                  {portalBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Open Student Portal</span>
                      <ArrowRight
                        className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </Button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

export function ForgotPasswordShell({
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: InstitutionBrandingProps) {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email")?.trim() ?? "";

  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const prefersReduced = useReducedMotion();
  const supabase = useMemo(() => createClient(), []);

  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: initialEmail,
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  useEffect(() => {
    if (initialEmail && !form.formState.isDirty) {
      form.setValue("email", initialEmail, { shouldDirty: false });
    }
  }, [initialEmail, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const origin = window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
      });

      if (error) {
        setServerError(error.message);
        toast.error(error.message);
        return;
      }

      setSubmittedEmail(values.email);
      toast.success("Password reset instructions sent to your email.");
    } catch {
      const fallbackMsg = "Unable to send the reset link. Please try again.";
      setServerError(fallbackMsg);
      toast.error(fallbackMsg);
    }
  });

  const motionInitial = prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6 };
  const motionAnimate = { opacity: 1, y: 0 };
  const motionExit = prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 };
  const motionTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.2, ease: EASE_CALM };

  return (
    <AuthSplitLayout
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
      canvasMotto="Verified account recovery with zero friction."
    >
      <AnimatePresence mode="wait" initial={false}>
        {submittedEmail ? (
          <motion.div
            key="submitted"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div className="size-11 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] flex items-center justify-center">
              <MailCheck className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Check your inbox
              </h1>
              <p className="text-sm text-text-muted break-all">
                Recovery link sent to{" "}
                <span className="font-semibold text-foreground">{submittedEmail}</span>
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Button asChild className="w-full h-10">
                <Link href="/login" className="gap-2">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Back to Sign In</span>
                </Link>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSubmittedEmail(null);
                  setServerError(null);
                }}
                className="w-full h-10"
              >
                Use a different email
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="request"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Account Recovery
              </h1>
              <p className="mt-1 text-[13.5px] text-text-muted">
                Enter your institutional email and we&apos;ll send you a reset link.
              </p>
            </div>

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-[13px] text-[var(--danger-text)] leading-snug"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={onSubmit} method="post" noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="recovery-email">Email Address</Label>
                <Input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="name@institution.edu"
                  disabled={form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.email)}
                  aria-describedby={
                    form.formState.errors.email ? "recovery-email-error" : undefined
                  }
                  {...form.register("email")}
                />
                {form.formState.errors.email && (
                  <p
                    id="recovery-email-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                disabled={form.formState.isSubmitting}
                className="group w-full h-10"
              >
                {form.formState.isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Sending Reset Link...</span>
                  </>
                ) : (
                  <>
                    <span>Send Reset Link</span>
                    <ArrowRight
                      className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </>
                )}
              </Button>
            </form>

            <div className="pt-3 border-t border-border text-center">
              <Link
                href="/login"
                className="group inline-flex min-h-[36px] items-center justify-center gap-2 px-3 text-sm font-medium text-text-muted hover:text-primary transition-colors"
              >
                <ArrowLeft
                  className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5"
                  aria-hidden="true"
                />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

type ResetSessionStatus = "checking" | "ready" | "missing" | "updated";

interface PasswordStrength {
  score: number;
  label: string;
  checks: {
    minLength: boolean;
    hasCaseMix: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

function evaluatePasswordStrength(password: string): PasswordStrength {
  const checks = {
    minLength: password.length >= 8,
    hasCaseMix: /[a-z]/.test(password) && /[A-Z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  let score = 0;
  if (checks.minLength) score += 1;
  if (checks.hasCaseMix) score += 1;
  if (checks.hasNumber) score += 1;
  if (checks.hasSymbol) score += 1;

  const label =
    password.length === 0
      ? "Not entered"
      : score <= 1
        ? "Weak"
        : score === 2
          ? "Fair"
          : score === 3
            ? "Good"
            : "Strong";

  return { score, label, checks };
}

function StrengthHint({ met, label }: { met: boolean; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span
        className={cn(
          "size-4 rounded-full flex items-center justify-center shrink-0 transition-colors",
          met
            ? "bg-[var(--primary-tint)] text-primary"
            : "bg-surface-sunken text-text-muted/60"
        )}
        aria-hidden="true"
      >
        <Check className="size-2.5 stroke-[2.75]" />
      </span>
      <span className={cn(met ? "text-foreground" : "text-text-muted")}>
        {label}
      </span>
    </li>
  );
}

export function ResetPasswordShell({
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: InstitutionBrandingProps) {
  const router = useRouter();
  const prefersReduced = useReducedMotion();
  const supabase = useMemo(() => createClient(), []);

  const [sessionStatus, setSessionStatus] =
    useState<ResetSessionStatus>("checking");
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  useEffect(() => {
    let cancelled = false;

    async function verifySession() {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (!error && user) {
          setAccountEmail(user.email ?? null);
          setSessionStatus("ready");
        } else {
          setSessionStatus("missing");
        }
      } catch {
        if (!cancelled) {
          setSessionStatus("missing");
        }
      }
    }

    void verifySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (
        (event === "PASSWORD_RECOVERY" ||
          event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED") &&
        session?.user
      ) {
        setAccountEmail(session.user.email ?? null);
        setSessionStatus((prev) => (prev === "updated" ? prev : "ready"));
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (sessionStatus !== "updated") return;
    const timer = window.setTimeout(() => {
      router.replace("/dashboard");
      router.refresh();
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [sessionStatus, router]);

  const watchedPassword = useWatch({
    control: form.control,
    name: "password",
    defaultValue: "",
  });
  const strength = useMemo(
    () => evaluatePasswordStrength(watchedPassword ?? ""),
    [watchedPassword]
  );

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    try {
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError(error.message);
        toast.error(error.message);
        return;
      }

      setSessionStatus("updated");
      toast.success("Password updated successfully.");
    } catch {
      const msg = "Unable to update your password. Please try again.";
      setServerError(msg);
      toast.error(msg);
    }
  });

  const motionInitial = prefersReduced ? { opacity: 1 } : { opacity: 0, y: 6 };
  const motionAnimate = { opacity: 1, y: 0 };
  const motionExit = prefersReduced ? { opacity: 1 } : { opacity: 0, y: -4 };
  const motionTransition = prefersReduced
    ? { duration: 0 }
    : { duration: 0.2, ease: EASE_CALM };

  return (
    <AuthSplitLayout
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
      canvasMotto="Protect institutional access with a strong password."
    >
      <AnimatePresence mode="wait" initial={false}>
        {sessionStatus === "checking" && (
          <motion.div
            key="checking"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="flex flex-col items-center justify-center py-10 text-center space-y-3"
          >
            <Loader2
              className="size-6 animate-spin text-primary"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-foreground">
              Verifying recovery session...
            </p>
          </motion.div>
        )}

        {sessionStatus === "missing" && (
          <motion.div
            key="missing"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div className="size-11 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)] flex items-center justify-center">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Recovery link expired
              </h1>
              <p className="text-sm text-text-muted">
                Request a fresh recovery email to set a new password.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Button asChild className="w-full h-10">
                <Link href="/forgot-password" className="gap-2">
                  <span>Request New Reset Link</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>

              <Button asChild variant="outline" className="w-full h-10">
                <Link href="/login" className="gap-2">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Back to Sign In</span>
                </Link>
              </Button>
            </div>
          </motion.div>
        )}

        {sessionStatus === "updated" && (
          <motion.div
            key="updated"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div className="size-11 rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] flex items-center justify-center">
              <CheckCircle2 className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Password updated
              </h1>
              <p className="text-sm text-text-muted">
                Redirecting to your dashboard...
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Button asChild className="w-full h-10">
                <Link href="/dashboard" className="gap-2">
                  <span>Continue to Dashboard</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
              </Button>

              <Button asChild variant="outline" className="w-full h-10">
                <Link href="/login?reset=success">Return to Sign In</Link>
              </Button>
            </div>
          </motion.div>
        )}

        {sessionStatus === "ready" && (
          <motion.div
            key="ready"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.025em] text-foreground">
                Reset Password
              </h1>
              {accountEmail && (
                <p className="mt-1 text-xs font-mono text-text-muted truncate">
                  {accountEmail}
                </p>
              )}
            </div>

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-[13px] text-[var(--danger-text)] leading-snug"
              >
                <AlertCircle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={onSubmit} method="post" noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">New Password</Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.password)}
                    aria-describedby={
                      form.formState.errors.password
                        ? "new-password-error"
                        : "password-strength-hints"
                    }
                    className="pr-10"
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={form.formState.isSubmitting}
                    aria-label={showPassword ? "Hide new password" : "Show new password"}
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
                {form.formState.errors.password && (
                  <p
                    id="new-password-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {form.formState.errors.password.message}
                  </p>
                )}

                <div id="password-strength-hints" className="pt-2 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-muted">Password strength</span>
                    <span
                      className={cn(
                        "font-medium",
                        strength.score >= 3
                          ? "text-primary"
                          : strength.score === 2
                            ? "text-[var(--warning-text)]"
                            : "text-text-muted"
                      )}
                    >
                      {strength.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((segment) => (
                      <div
                        key={segment}
                        className={cn(
                          "h-1.5 rounded-full transition-colors duration-200",
                          (watchedPassword ?? "").length > 0 && strength.score >= segment
                            ? strength.score >= 3
                              ? "bg-primary"
                              : strength.score === 2
                                ? "bg-[var(--warning)]"
                                : "bg-[var(--danger)]"
                            : "bg-surface-sunken"
                        )}
                      />
                    ))}
                  </div>

                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-text-muted">
                    <StrengthHint
                      met={strength.checks.minLength}
                      label="At least 8 characters"
                    />
                    <StrengthHint
                      met={strength.checks.hasCaseMix}
                      label="Upper & lowercase letters"
                    />
                    <StrengthHint
                      met={strength.checks.hasNumber}
                      label="Includes a number"
                    />
                    <StrengthHint
                      met={strength.checks.hasSymbol}
                      label="Includes a symbol"
                    />
                  </ul>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-password">Confirm New Password</Label>
                <div className="relative">
                  <Input
                    id="confirm-password"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    disabled={form.formState.isSubmitting}
                    aria-invalid={Boolean(form.formState.errors.confirmPassword)}
                    aria-describedby={
                      form.formState.errors.confirmPassword
                        ? "confirm-password-error"
                        : undefined
                    }
                    className="pr-10"
                    {...form.register("confirmPassword")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    disabled={form.formState.isSubmitting}
                    aria-label={
                      showConfirm ? "Hide confirm password" : "Show confirm password"
                    }
                    aria-pressed={showConfirm}
                    className="absolute inset-y-0 right-0 size-9.5 flex items-center justify-center rounded-r-lg text-text-muted hover:text-foreground transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {showConfirm ? (
                      <Eye className="size-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {form.formState.errors.confirmPassword && (
                  <p
                    id="confirm-password-error"
                    role="alert"
                    className="text-xs font-medium text-[var(--danger-text)]"
                  >
                    {form.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <div className="pt-1">
                <Button
                  type="submit"
                  disabled={form.formState.isSubmitting}
                  className="group w-full h-10"
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Updating Password...</span>
                    </>
                  ) : (
                    <>
                      <span>Update Password</span>
                      <ArrowRight
                        className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </>
                  )}
                </Button>
              </div>
            </form>

            <div className="pt-3 border-t border-border text-center">
              <Link
                href="/login"
                className="group inline-flex min-h-[36px] items-center justify-center gap-2 px-3 text-sm font-medium text-text-muted hover:text-primary transition-colors"
              >
                <ArrowLeft
                  className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5"
                  aria-hidden="true"
                />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

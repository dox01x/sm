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
  ArrowRight,
  Shield,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AuthSplitLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { EASE_CALM, GoogleIcon } from "@/components/auth/password-strength";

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
            "relative z-10 h-9 px-3 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer select-none",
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
          </m.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

export { ForgotPasswordShell } from "./forgot-password-form";
export { ResetPasswordShell } from "./reset-password-form";

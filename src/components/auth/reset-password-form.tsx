"use client";

import * as React from "react";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { createClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Loader2,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AuthSplitLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import {
  EASE_CALM,
  evaluatePasswordStrength,
  StrengthHint,
} from "@/components/auth/password-strength";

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
type ResetSessionStatus = "checking" | "ready" | "missing" | "updated";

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
          <m.div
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
          </m.div>
        )}

        {sessionStatus === "missing" && (
          <m.div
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
          </m.div>
        )}

        {sessionStatus === "updated" && (
          <m.div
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

              <Button
                type="button"
                variant="outline"
                className="w-full h-10"
                onClick={async () => {
                  try {
                    await supabase.auth.signOut();
                  } catch {
                    // Proceed to login even if signOut fails
                  }
                  router.push("/login?reset=success");
                }}
              >
                Sign Out &amp; Return to Sign In
              </Button>
            </div>
          </m.div>
        )}

        {sessionStatus === "ready" && (
          <m.div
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
          </m.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

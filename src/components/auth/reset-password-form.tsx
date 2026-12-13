"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import {
  AUTH_ERR,
  AUTH_FIELD,
  AUTH_LABEL,
  GatewayAuthLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import {
  EASE_CALM,
  evaluatePasswordStrength,
  StrengthHint,
} from "@/components/auth/password-strength";
import {
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
} from "@/components/landing/gateway-chrome";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long.")
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
type ResetSessionStatus = "checking" | "ready" | "missing" | "updated";

export function ResetPasswordShell({
  branding,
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
    <GatewayAuthLayout
      audience="staff"
      eyebrow="Account recovery"
      heading="Set a new password"
      description="Choose a strong password to protect your faculty or office account."
      branding={branding}
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
    >
      <AnimatePresence mode="wait" initial={false}>
        {sessionStatus === "checking" && (
          <m.div
            key="checking"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="flex flex-col items-center justify-center space-y-3 py-10 text-center"
          >
            <Loader2
              className="size-6 animate-spin text-primary"
              aria-hidden="true"
            />
            <p className="text-[14.5px] font-medium text-foreground">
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
            <div className="flex size-11 items-center justify-center rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
                Recovery link expired
              </h2>
              <p className="text-[14.5px] leading-[1.55] text-text-secondary">
                Request a fresh recovery email to set a new password.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Link href="/forgot-password" className={cn(GW_BTN_PRIMARY, "w-full")}>
                <span>Request new reset link</span>
              </Link>

              <Link
                href="/login"
                className={cn(GW_BTN_SECONDARY, "w-full gap-2")}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>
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
            <div className="flex size-11 items-center justify-center rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]">
              <CheckCircle2 className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
                Password updated
              </h2>
              <p className="text-[14.5px] leading-[1.55] text-text-secondary">
                Redirecting to your dashboard...
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Link href="/dashboard" className={cn(GW_BTN_PRIMARY, "w-full")}>
                <span>Continue to dashboard</span>
              </Link>

              <button
                type="button"
                className={cn(GW_BTN_SECONDARY, "w-full cursor-pointer")}
                onClick={async () => {
                  try {
                    await supabase.auth.signOut();
                  } catch {
                    // Proceed to login even if signOut fails
                  }
                  router.push("/login?reset=success");
                }}
              >
                Sign out and return to sign in
              </button>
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
              <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
                Choose a new password
              </h2>
              {accountEmail && (
                <p className="mt-1 truncate font-mono text-[13px] text-text-muted">
                  {accountEmail}
                </p>
              )}
            </div>

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3.5 text-[14px] leading-snug text-[var(--danger-text)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            )}

            <form onSubmit={onSubmit} method="post" noValidate className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="new-password" className={AUTH_LABEL}>
                  New password
                </label>
                <div className="relative">
                  <input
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
                    className={cn(AUTH_FIELD, "pr-12")}
                    {...form.register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={form.formState.isSubmitting}
                    aria-label={
                      showPassword ? "Hide new password" : "Show new password"
                    }
                    aria-pressed={showPassword}
                    className="absolute inset-y-0 right-0 flex size-12 cursor-pointer items-center justify-center rounded-r-lg text-text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {showPassword ? (
                      <Eye className="size-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {form.formState.errors.password && (
                  <p id="new-password-error" role="alert" className={AUTH_ERR}>
                    {form.formState.errors.password.message}
                  </p>
                )}

                <div id="password-strength-hints" className="space-y-2.5 pt-2">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-text-muted">Password strength</span>
                    <span
                      className={cn(
                        "font-semibold",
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
                          (watchedPassword ?? "").length > 0 &&
                            strength.score >= segment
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

                  <ul className="grid grid-cols-1 gap-1.5 text-[13px] text-text-muted sm:grid-cols-2">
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

              <div className="space-y-2">
                <label htmlFor="confirm-password" className={AUTH_LABEL}>
                  Confirm new password
                </label>
                <div className="relative">
                  <input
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
                    className={cn(AUTH_FIELD, "pr-12")}
                    {...form.register("confirmPassword")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    disabled={form.formState.isSubmitting}
                    aria-label={
                      showConfirm
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                    aria-pressed={showConfirm}
                    className="absolute inset-y-0 right-0 flex size-12 cursor-pointer items-center justify-center rounded-r-lg text-text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {showConfirm ? (
                      <Eye className="size-4" aria-hidden="true" />
                    ) : (
                      <EyeOff className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {form.formState.errors.confirmPassword && (
                  <p id="confirm-password-error" role="alert" className={AUTH_ERR}>
                    {form.formState.errors.confirmPassword.message}
                  </p>
                )}
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={form.formState.isSubmitting}
                  className={cn(
                    GW_BTN_PRIMARY,
                    "w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  )}
                >
                  {form.formState.isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Updating password...</span>
                    </>
                  ) : (
                    <span>Update password</span>
                  )}
                </button>
              </div>
            </form>

            <div className="border-t border-border pt-4 text-center">
              <Link
                href="/login"
                className="taste-link min-h-11 px-2 text-[14.5px] font-medium text-text-secondary hover:text-[var(--gw-link)]"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </GatewayAuthLayout>
  );
}

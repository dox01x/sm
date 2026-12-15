"use client";

import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Loader2, MailCheck } from "lucide-react";
import {
  AUTH_ERR,
  AUTH_FIELD,
  AUTH_LABEL,
  GatewayAuthLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { EASE_CALM } from "@/components/auth/password-strength";
import {
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
} from "@/components/landing/gateway-chrome";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your account email address.")
    .email("Enter a valid email address."),
});

type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordShell({
  branding,
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: InstitutionBrandingProps) {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email")?.trim() ?? "";

  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const turnstileEnabled = isTurnstileClientEnabled();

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
    if (turnstileEnabled && !turnstileToken) {
      const msg = "Please complete the security verification check.";
      setServerError(msg);
      toast.error(msg);
      return;
    }

    try {
      const guardRes = await fetch("/api/auth/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "forgot_password",
          email: values.email,
          turnstile_token: turnstileToken,
        }),
      });
      if (!guardRes.ok) {
        const guardJson = (await guardRes.json().catch(() => ({}))) as {
          error?: string;
        };
        const guardMsg =
          guardJson.error || "Too many requests. Please try again later.";
        setServerError(guardMsg);
        toast.error(guardMsg);
        setTurnstileResetSignal((n) => n + 1);
        return;
      }

      const origin = window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
        ...(turnstileToken ? { captchaToken: turnstileToken } : {}),
      });

      if (error) {
        setServerError(error.message);
        toast.error(error.message);
        setTurnstileResetSignal((n) => n + 1);
        return;
      }

      setSubmittedEmail(values.email);
      toast.success("Password reset instructions sent to your email.");
    } catch {
      const fallbackMsg = "Unable to send the reset link. Please try again.";
      setServerError(fallbackMsg);
      toast.error(fallbackMsg);
      setTurnstileResetSignal((n) => n + 1);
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
      heading="Account recovery"
      description="Reset your faculty or office account password to restore access to campus administration."
      branding={branding}
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
    >
      <AnimatePresence mode="wait" initial={false}>
        {submittedEmail ? (
          <m.div
            key="submitted"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div className="flex size-11 items-center justify-center rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]">
              <MailCheck className="size-5" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
                Check your inbox
              </h2>
              <p className="break-all text-[14.5px] leading-[1.55] text-text-secondary">
                Recovery link sent to{" "}
                <span className="font-semibold text-foreground">{submittedEmail}</span>
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <Link href="/login" className={cn(GW_BTN_PRIMARY, "w-full gap-2")}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Back to sign in</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setSubmittedEmail(null);
                  setServerError(null);
                }}
                className={cn(GW_BTN_SECONDARY, "w-full cursor-pointer")}
              >
                Use a different email
              </button>
            </div>
          </m.div>
        ) : (
          <m.div
            key="request"
            initial={motionInitial}
            animate={motionAnimate}
            exit={motionExit}
            transition={motionTransition}
            className="space-y-5"
          >
            <div>
              <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
                Send a reset link
              </h2>
              <p className="mt-1 text-[14.5px] leading-[1.55] text-text-secondary">
                Enter your institutional email address to receive password reset instructions.
              </p>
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
                <label htmlFor="recovery-email" className={AUTH_LABEL}>
                  Email address
                </label>
                <input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="Enter your account email"
                  disabled={form.formState.isSubmitting}
                  aria-invalid={Boolean(form.formState.errors.email)}
                  aria-describedby={
                    form.formState.errors.email ? "recovery-email-error" : undefined
                  }
                  className={AUTH_FIELD}
                  {...form.register("email")}
                />
                {form.formState.errors.email && (
                  <p id="recovery-email-error" role="alert" className={AUTH_ERR}>
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>

              <TurnstileWidget
                action="forgot_password"
                onTokenChange={setTurnstileToken}
                resetSignal={turnstileResetSignal}
              />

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
                      <span>Sending reset link...</span>
                    </>
                  ) : (
                    <span>Send reset link</span>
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

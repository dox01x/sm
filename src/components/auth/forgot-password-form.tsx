"use client";

import * as React from "react";
import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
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
  AlertCircle,
  ArrowLeft,
  MailCheck,
} from "lucide-react";
import {
  AuthSplitLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { EASE_CALM } from "@/components/auth/password-strength";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your account email address.")
    .email("Enter a valid email address."),
});

type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordShell({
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
        const guardJson = (await guardRes.json().catch(() => ({}))) as { error?: string };
        const guardMsg = guardJson.error || "Too many requests. Please try again later.";
        setServerError(guardMsg);
        toast.error(guardMsg);
        setTurnstileResetSignal((n) => n + 1);
        return;
      }

      const origin = window.location.origin;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo: `${origin}/auth/callback?next=/reset-password`,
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
    <AuthSplitLayout
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
      canvasMotto="Reset your faculty or staff account password"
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
                  placeholder="Enter your account email"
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

              <TurnstileWidget
                action="forgot_password"
                onTokenChange={setTurnstileToken}
                resetSignal={turnstileResetSignal}
              />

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
                  <span>Send Reset Link</span>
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
          </m.div>
        )}
      </AnimatePresence>
    </AuthSplitLayout>
  );
}

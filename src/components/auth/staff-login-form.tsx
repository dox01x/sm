"use client";

import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import {
  AUTH_CHECKBOX,
  AUTH_ERR,
  AUTH_FIELD,
  AUTH_LABEL,
  GatewayAuthLayout,
  type InstitutionBrandingProps,
} from "@/components/auth/auth-shell";
import { GoogleIcon } from "@/components/auth/password-strength";
import {
  GW_BTN_PRIMARY,
  GW_BTN_SECONDARY,
} from "@/components/landing/gateway-chrome";
import {
  TurnstileWidget,
  isTurnstileClientEnabled,
} from "@/components/security/turnstile-widget";
import { Checkbox } from "@/components/ui/checkbox";
import { SURFACE_ALERT_DANGER } from "@/components/ui/surface";
import { createClient } from "@/lib/supabase/client";
import { cn, sanitizeNextPath } from "@/lib/utils";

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

export type StaffLoginFormProps = InstitutionBrandingProps;

export function StaffLoginForm({
  branding,
  institutionName,
  institutionLogoUrl,
  establishedYear,
}: StaffLoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const turnstileEnabled = isTurnstileClientEnabled();

  const nextPath = sanitizeNextPath(searchParams.get("next"), "/dashboard");

  const authError = searchParams.get("error");
  const reason = searchParams.get("reason");
  const resetStatus = searchParams.get("reset");

  const [showPassword, setShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  const supabase = useMemo(() => createClient(), []);
  const showedNoticeRef = useRef(false);

  const form = useForm<StaffLoginValues>({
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
        form.setValue("email", savedEmail.trim(), { shouldDirty: false });
        form.setValue("rememberMe", true, { shouldDirty: false });
      }
    } catch {
      // Ignore storage access errors
    }
  }, [form]);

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

  const watchedEmail = useWatch({
    control: form.control,
    name: "email",
    defaultValue: "",
  });

  const forgotPasswordHref = useMemo(() => {
    const trimmed = (watchedEmail ?? "").trim();
    if (!trimmed) return "/forgot-password";
    return `/forgot-password?email=${encodeURIComponent(trimmed)}`;
  }, [watchedEmail]);

  const onSubmit = form.handleSubmit(async (values) => {
    setLoginError(null);
    if (turnstileEnabled && !turnstileToken) {
      const msg = "Please complete the security verification check.";
      setLoginError(msg);
      toast.error(msg);
      return;
    }

    try {
      const guardRes = await fetch("/api/auth/login-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "staff_login",
          email: values.email,
          turnstile_token: turnstileToken,
        }),
      });
      if (!guardRes.ok) {
        const guardJson = (await guardRes.json().catch(() => ({}))) as {
          error?: string;
        };
        const msg =
          guardJson.error || "Too many login attempts. Please try again later.";
        setLoginError(msg);
        toast.error(msg);
        setTurnstileReset((n) => n + 1);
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
        ...(turnstileToken ? { options: { captchaToken: turnstileToken } } : {}),
      });

      if (error) {
        const msg = error.message || "Invalid email or password.";
        setLoginError(msg);
        toast.error(msg);
        setTurnstileReset((n) => n + 1);
        return;
      }

      toast.success("Signed in successfully.");
      router.push(nextPath);
      router.refresh();
    } catch {
      const msg = "An unexpected error occurred. Please try again.";
      setLoginError(msg);
      toast.error(msg);
      setTurnstileReset((n) => n + 1);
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

  const busy = form.formState.isSubmitting || googleLoading;

  const statusBanner = useMemo(() => {
    if (resetStatus === "success") {
      return {
        tone: "success" as const,
        message: "Password changed. Sign in now.",
      };
    }
    if (reason === "session_expired") {
      return {
        tone: "warning" as const,
        message: "Your session expired. Sign in again.",
      };
    }
    if (reason === "no_role" || reason === "access_denied") {
      return {
        tone: "warning" as const,
        message: "No staff role is set for your account.",
      };
    }
    if (authError === "auth") {
      return {
        tone: "warning" as const,
        message: "This link has expired. Try again.",
      };
    }
    return null;
  }, [authError, reason, resetStatus]);

  return (
    <GatewayAuthLayout
      audience="staff"
      eyebrow="Faculty and administration"
      heading="Staff Sign In"
      description="Manage attendance, marks, fees, and office records."
      branding={branding}
      institutionName={institutionName}
      institutionLogoUrl={institutionLogoUrl}
      establishedYear={establishedYear}
    >
      <div className="mb-6">
        <h2 className="text-[19px] font-semibold leading-[1.375] text-foreground">
          Sign in
        </h2>
      </div>

      {statusBanner && (
        <div
          role="alert"
          className={cn(
            "mb-5 flex items-start gap-2.5 rounded-lg border p-3.5 text-[14px] leading-snug",
            statusBanner.tone === "success"
              ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]"
              : "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
          )}
        >
          {statusBanner.tone === "success" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{statusBanner.message}</span>
        </div>
      )}

      {loginError && (
        <div
          role="alert"
          className={cn(
            SURFACE_ALERT_DANGER,
            "mb-5 flex items-start gap-2.5 p-3.5 text-[14px] leading-snug"
          )}
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{loginError}</span>
        </div>
      )}

      <form onSubmit={onSubmit} method="post" noValidate className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="staff-email" className={AUTH_LABEL}>
            Email address
          </label>
          <input
            id="staff-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="Enter your email address"
            disabled={busy}
            aria-invalid={Boolean(form.formState.errors.email)}
            aria-describedby={
              form.formState.errors.email ? "staff-email-error" : undefined
            }
            className={AUTH_FIELD}
            {...form.register("email", {
              onChange: () => {
                if (loginError) setLoginError(null);
              },
            })}
          />
          {form.formState.errors.email && (
            <p id="staff-email-error" role="alert" className={AUTH_ERR}>
              {form.formState.errors.email.message}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="staff-password" className={AUTH_LABEL}>
            Password
          </label>
          <div className="relative">
            <input
              id="staff-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              disabled={busy}
              aria-invalid={Boolean(form.formState.errors.password)}
              aria-describedby={
                form.formState.errors.password ? "staff-password-error" : undefined
              }
              className={cn(AUTH_FIELD, "pr-12")}
              {...form.register("password", {
                onChange: () => {
                  if (loginError) setLoginError(null);
                },
              })}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              disabled={busy}
              aria-label={showPassword ? "Hide password" : "Show password"}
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
            <p id="staff-password-error" role="alert" className={AUTH_ERR}>
              {form.formState.errors.password.message}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <Controller
            control={form.control}
            name="rememberMe"
            render={({ field }) => (
              <label
                htmlFor="staff-remember-me"
                className="inline-flex min-h-11 cursor-pointer select-none items-center gap-2.5 text-[14.5px] text-text-secondary transition-colors hover:text-foreground"
              >
                <Checkbox
                  id="staff-remember-me"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  disabled={busy}
                  className={AUTH_CHECKBOX}
                />
                <span>Remember me</span>
              </label>
            )}
          />

          <Link
            href={forgotPasswordHref}
            className="taste-link min-h-11 px-1 text-[14.5px] font-medium text-[var(--gw-link)]"
          >
            Forgot password?
          </Link>
        </div>

        <TurnstileWidget
          action="staff_login"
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
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </button>
        </div>
      </form>

      {process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH === "true" && (
        <>
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-border" />
            <span className="text-[13px] font-medium text-text-muted">
              or continue with
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={busy}
            className={cn(
              GW_BTN_SECONDARY,
              "w-full cursor-pointer gap-2.5 disabled:cursor-not-allowed disabled:opacity-60"
            )}
          >
            {googleLoading ? (
              <Loader2 className="size-4 animate-spin text-text-muted" aria-hidden="true" />
            ) : (
              <GoogleIcon />
            )}
            <span>Continue with Google</span>
          </button>
        </>
      )}
    </GatewayAuthLayout>
  );
}

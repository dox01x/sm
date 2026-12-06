import { z } from "zod";

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).optional().default("development"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().trim().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().trim().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1).optional(),
  PORTAL_SESSION_SECRET: z.string().trim().min(1).optional(),
  CRON_SECRET: z.string().trim().min(1).optional(),
  GOOGLE_SHEETS_API_KEY: z.string().trim().min(1).optional(),
  SMS_GATEWAY: z.enum(["bulksmsbd", "sslwireless", "greenweb", "none"]).optional().default("none"),
  SMS_API_KEY: z.string().trim().optional(),
  SMS_SENDER_ID: z.string().trim().optional(),
  EMAIL_GATEWAY: z.enum(["resend", "brevo", "mailgun", "none"]).optional().default("none"),
  EMAIL_API_KEY: z.string().trim().optional(),
  EMAIL_FROM: z.string().trim().optional(),
  EMAIL_DOMAIN: z.string().trim().optional(),
  TURNSTILE_SECRET: z.string().trim().optional(),
  TURNSTILE_HOSTNAMES: z.string().trim().optional(),
  TURNSTILE_REQUIRED: z.string().trim().optional(),
  PAYMENT_MOCK_ENABLED: z.string().trim().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Validates current process.env configuration.
 * In production, ensures required Supabase variables are present.
 */
export function getValidatedEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);
  const env = parsed.success
    ? parsed.data
    : {
        NODE_ENV:
          process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test"
            ? process.env.NODE_ENV
            : ("development" as const),
        NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
        PORTAL_SESSION_SECRET: process.env.PORTAL_SESSION_SECRET,
        CRON_SECRET: process.env.CRON_SECRET,
        GOOGLE_SHEETS_API_KEY: process.env.GOOGLE_SHEETS_API_KEY,
        SMS_GATEWAY: "none" as const,
        SMS_API_KEY: process.env.SMS_API_KEY,
        SMS_SENDER_ID: process.env.SMS_SENDER_ID,
        EMAIL_GATEWAY: "none" as const,
        EMAIL_API_KEY: process.env.EMAIL_API_KEY,
        EMAIL_FROM: process.env.EMAIL_FROM,
        EMAIL_DOMAIN: process.env.EMAIL_DOMAIN,
        TURNSTILE_SECRET: process.env.TURNSTILE_SECRET,
        TURNSTILE_HOSTNAMES: process.env.TURNSTILE_HOSTNAMES,
        TURNSTILE_REQUIRED: process.env.TURNSTILE_REQUIRED,
        PAYMENT_MOCK_ENABLED: process.env.PAYMENT_MOCK_ENABLED,
      };

  if (
    env.NODE_ENV === "production" &&
    (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
  ) {
    throw new Error(
      "Critical Security Configuration Error: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required in production."
    );
  }

  return env;
}

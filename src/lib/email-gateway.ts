/**
 * Transactional Email Gateway (Cloudflare Workers & Node compatible)
 *
 * Uses pure HTTP APIs (`fetch`) so it runs seamlessly in Cloudflare Workers
 * without Node TCP socket dependencies.
 *
 * Supported providers (`EMAIL_GATEWAY`):
 *   - resend   (https://api.resend.com/emails)
 *   - brevo    (https://api.brevo.com/v3/smtp/email)
 *   - mailgun  (https://api.mailgun.net/v3/<EMAIL_DOMAIN>/messages)
 *   - none     (disabled in production; console mock in dev/test)
 */

import { getValidatedEnv } from "@/lib/env";
import { escapeHtml } from "@/lib/utils";

export interface EmailSendParams {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  success: boolean;
  message: string;
  gateway: string;
  mocked?: boolean;
}

const EMAIL_TIMEOUT_MS = 10_000;

/**
 * Masks an email address for UI display and server logs (e.g., `ga***n@example.com`).
 */
export function maskEmailAddress(email: string): string {
  const trimmed = (email || "").trim();
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0) return "***";
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  if (local.length <= 2) {
    return `${local[0] ?? "*"}***@${domain}`;
  }
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export async function sendEmail(params: EmailSendParams): Promise<EmailSendResult> {
  const env = getValidatedEnv();
  const gateway = (process.env.EMAIL_GATEWAY || env.EMAIL_GATEWAY || "none")
    .toLowerCase()
    .trim();
  const apiKey = (process.env.EMAIL_API_KEY || env.EMAIL_API_KEY || "").trim();
  const fromAddress = (
    process.env.EMAIL_FROM ||
    env.EMAIL_FROM ||
    "Basurhat Model Madrasah <noreply@basurhatmodelmadrasa.com>"
  ).trim();

  const recipient = (params.to || "").trim();
  if (!recipient || !recipient.includes("@")) {
    return { success: false, message: "Invalid recipient email address", gateway };
  }

  if (gateway === "none" || !apiKey) {
    if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
      const masked = maskEmailAddress(recipient);
      if (process.env.NODE_ENV === "development") {
        console.info(
          `[EMAIL MOCK GATEWAY] Simulated email to ${masked} | Subject: "${params.subject}"`
        );
      }
      return {
        success: true,
        message: `Simulated email to ${masked} (Mock Mode)`,
        gateway: "mock",
        mocked: true,
      };
    }
    return {
      success: false,
      message: "Email service is not configured on the server.",
      gateway,
    };
  }

  try {
    switch (gateway) {
      case "resend":
        return await sendViaResend(apiKey, fromAddress, params);
      case "brevo":
        return await sendViaBrevo(apiKey, fromAddress, params);
      case "mailgun":
        return await sendViaMailgun(apiKey, fromAddress, params);
      default:
        return {
          success: false,
          message: `Unsupported email gateway: ${gateway}`,
          gateway,
        };
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Email dispatch failed";
    console.error("[EmailGateway] error:", msg);
    return { success: false, message: msg, gateway };
  }
}

async function sendViaResend(
  apiKey: string,
  from: string,
  params: EmailSendParams
): Promise<EmailSendResult> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      success: false,
      message: `Resend HTTP ${res.status}: ${errText.slice(0, 200)}`,
      gateway: "resend",
    };
  }

  return { success: true, message: "Email dispatched via Resend", gateway: "resend" };
}

function parseFromHeader(from: string): { name?: string; email: string } {
  const match = /^(.*)<([^>]+)>$/.exec(from);
  if (match) {
    return {
      name: match[1].trim().replace(/^"|"$/g, "") || undefined,
      email: match[2].trim(),
    };
  }
  return { email: from.trim() };
}

async function sendViaBrevo(
  apiKey: string,
  from: string,
  params: EmailSendParams
): Promise<EmailSendResult> {
  const sender = parseFromHeader(from);
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
      textContent: params.text,
    }),
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      success: false,
      message: `Brevo HTTP ${res.status}: ${errText.slice(0, 200)}`,
      gateway: "brevo",
    };
  }

  return { success: true, message: "Email dispatched via Brevo", gateway: "brevo" };
}

async function sendViaMailgun(
  apiKey: string,
  from: string,
  params: EmailSendParams
): Promise<EmailSendResult> {
  const domain = (process.env.EMAIL_DOMAIN || "").trim();
  if (!domain) {
    return {
      success: false,
      message: "EMAIL_DOMAIN is required when EMAIL_GATEWAY=mailgun",
      gateway: "mailgun",
    };
  }

  const form = new URLSearchParams({
    from,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });

  const auth = Buffer.from(`api:${apiKey}`).toString("base64");
  const res = await fetch(`https://api.mailgun.net/v3/${encodeURIComponent(domain)}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
    signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    return {
      success: false,
      message: `Mailgun HTTP ${res.status}: ${errText.slice(0, 200)}`,
      gateway: "mailgun",
    };
  }

  return { success: true, message: "Email dispatched via Mailgun", gateway: "mailgun" };
}

/**
 * Sends a 6-digit Guardian Portal login OTP to the registered guardian email.
 */
export async function sendPortalOtpEmail(params: {
  to: string;
  otp: string;
  studentName: string;
  schoolName?: string | null;
  expiresMinutes?: number;
}): Promise<EmailSendResult> {
  const school = (params.schoolName || "Basurhat Model Madrasah").trim();
  const expiresMinutes = params.expiresMinutes ?? 5;
  const safeSchool = escapeHtml(school);
  const safeStudent = escapeHtml(params.studentName || "Student");
  const safeOtp = escapeHtml(params.otp);

  const subject = `${params.otp} — ${school} Guardian Portal Verification Code`;

  const text = [
    `${school} — Student & Guardian Portal`,
    ``,
    `Your one-time verification code (OTP) to sign in for ${params.studentName} is:`,
    ``,
    `    ${params.otp}`,
    ``,
    `This code expires in ${expiresMinutes} minutes. Do not share this code with anyone.`,
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; color: #0f172a;">
      <p style="margin: 0 0 6px; font-size: 12px; font-weight: 600; color: #3b49df; text-transform: uppercase; letter-spacing: 0.04em;">${safeSchool}</p>
      <h1 style="margin: 0 0 12px; font-size: 20px; font-weight: 700; color: #0f172a;">Guardian Portal Verification Code</h1>
      <p style="margin: 0 0 18px; font-size: 14px; line-height: 1.6; color: #334155;">
        Use the 6-digit one-time code below to sign in to the Student &amp; Guardian Portal for <strong>${safeStudent}</strong>:
      </p>
      <div style="margin: 0 0 18px; padding: 16px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; text-align: center;">
        <span style="font-family: 'Courier New', Courier, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e293b;">${safeOtp}</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.5;">
        This code expires in <strong>${expiresMinutes} minutes</strong>. If you did not request this login, you can safely ignore this email.
      </p>
    </div>
  `;

  return sendEmail({ to: params.to, subject, html, text });
}

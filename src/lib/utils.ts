import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import type { z } from "zod"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Escape HTML special characters to prevent XSS in template strings */
export function escapeHtml(str: unknown): string {
  if (str === null || str === undefined) return "";
  let text: string;
  if (typeof str !== "string") {
    if (Array.isArray(str)) {
      text = str
        .map((item) => {
          if (typeof item === "object" && item !== null) {
            const obj = item as Record<string, unknown>;
            return String(obj.type || obj.description || obj.name || JSON.stringify(item));
          }
          return String(item);
        })
        .join(", ");
    } else if (typeof str === "object") {
      const obj = str as Record<string, unknown>;
      text = String(obj.type || obj.description || obj.name || JSON.stringify(str));
    } else {
      text = String(str);
    }
  } else {
    text = str;
  }
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function formatDate(dateString: string | Date | null | undefined): string {
  if (!dateString) return "—";
  const date = typeof dateString === "string" ? new Date(dateString) : dateString;
  if (isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

/**
 * Standard server action response shape.
 */
export type ActionResult<T = unknown> = {
  success: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string>;
};

/**
 * Flattens Zod error issues into a key-value record for form fields.
 */
export function flattenIssues(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!result[key]) {
      result[key] = issue.message;
    }
  }
  return result;
}

/**
 * Safely converts an unknown error into a structured error state.
 */
export function toErrorState(
  err: unknown,
  fallback = "An unexpected error occurred"
): { success: false; message: string } {
  return {
    success: false,
    message: err instanceof Error ? err.message : fallback,
  };
}

/**
 * Converts Bengali digits (০-৯) to standard English ASCII digits (0-9).
 * Preserves all other characters intact.
 */
export function normalizeBengaliDigits(input: unknown): string {
  if (input === null || input === undefined) return "";
  const str = String(input);
  const bengaliToEnglishMap: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
  };
  return str.replace(/[০-৯]/g, (char) => bengaliToEnglishMap[char] || char);
}

/**
 * Portal Utilities for Student/Guardian Authentication and Normalization
 */
export function normalizePhoneNumber(phone: string): string {
  const converted = normalizeBengaliDigits(phone);
  let cleaned = converted.trim().replace(/[^0-9+]/g, "");
  if (cleaned.startsWith("+88")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.startsWith("88") && cleaned.length === 13) {
    cleaned = cleaned.slice(2);
  }
  return cleaned;
}

/**
 * Print HTML content using a hidden iframe.
 * This avoids popup blocker issues that occur with window.open on deployed sites.
 */
export function printHtml(html: string) {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined") document.body.style.pointerEvents = "";
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.top = "-10000px";
  iframe.style.left = "-10000px";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "none";
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (iframeDoc) {
    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();

    const waitFor = (promise: Promise<unknown>, ms: number) =>
      Promise.race([promise.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms))]);

    const printWhenReady = async () => {
      try {
        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        if (!win || !doc) return;

        await waitFor(doc.fonts?.ready ?? Promise.resolve(), 2000);

        const images = Array.from(doc.images || []);
        await waitFor(
          Promise.all(
            images.map((img) =>
              img.complete
                ? Promise.resolve()
                : new Promise<void>((resolve) => {
                    img.addEventListener("load", () => resolve(), { once: true });
                    img.addEventListener("error", () => resolve(), { once: true });
                  })
            )
          ),
          2000
        );

        win.focus();
        win.print();
      } finally {
        if (typeof document !== "undefined") document.body.style.pointerEvents = "";
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          if (typeof document !== "undefined") document.body.style.pointerEvents = "";
        }, 500);
      }
    };

    setTimeout(printWhenReady, 150);
  }
}

/**
 * Convert time string "HH:MM" to minutes from start of day
 */
export function timeToMinutes(t: string): number {
  if (!t || typeof t !== "string") return 0;
  const parts = t.split(":");
  const h = parseInt(parts[0], 10) || 0;
  const m = parseInt(parts[1], 10) || 0;
  return h * 60 + m;
}

/**
 * Check if two time intervals overlap
 */
export function timesOverlap(
  s1: string,
  e1: string,
  s2: string,
  e2: string
): boolean {
  const a1 = timeToMinutes(s1),
    b1 = timeToMinutes(e1);
  const a2 = timeToMinutes(s2),
    b2 = timeToMinutes(e2);
  return a1 < b2 && a2 < b1;
}


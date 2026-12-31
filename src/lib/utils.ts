import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import type { z } from "zod"
import { dispatchPrintPreview } from "@/lib/print-preview-bus"
import { formatDhakaDate } from "@/lib/date-utils"
import { sanitizePrintHtml } from "@/lib/sanitize-print-html"

const DUMMY_PHONE_DIGITS = new Set([
  "0123456789",
  "1234567890",
  "01234567890",
  "01700000000",
  "0000000000",
  "00000000000",
  "9999999999",
  "880123456789",
  "8801700000000",
]);

/**
 * Strips known dummy/placeholder phone numbers (e.g. 0123456789) so institutional
 * headers, footers, and printed documents never emit placeholder contact info.
 */
export function sanitizeInstitutionalPhone(phone?: string | null): string {
  const trimmed = (phone ?? "").toString().trim();
  if (!trimmed) return "";
  const digitsOnly = trimmed.replace(/\D/g, "");
  if (!digitsOnly || DUMMY_PHONE_DIGITS.has(digitsOnly)) return "";
  return trimmed;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Case-insensitive English alphabetical comparator (A–Z) for names.
 * Trims surrounding whitespace so inconsistent casing or spacing never breaks A–Z order.
 */
export function compareEnglishNames(
  a: string | null | undefined,
  b: string | null | undefined
): number {
  return (a ?? "")
    .trim()
    .localeCompare((b ?? "").trim(), "en", {
      sensitivity: "base",
      numeric: true,
    });
}

/**
 * Returns a new array sorted alphabetically (English A–Z) by each item's `name` field.
 */
export function sortByEnglishName<T extends { name?: string | null }>(
  items: readonly T[]
): T[] {
  return [...items].sort((a, b) => compareEnglishNames(a.name, b.name));
}

const BENGALI_SCRIPT_PATTERN = /[\u0980-\u09FF]/;

/**
 * Returns true if the provided string contains Bengali Unicode characters.
 */
export function hasBengaliScript(text: string | null | undefined): boolean {
  return Boolean(text && BENGALI_SCRIPT_PATTERN.test(text));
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

/** Escapes SQL LIKE/ILIKE wildcard characters (%, _, \) so user input is matched literally. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function formatDate(dateString: string | Date | null | undefined): string {
  if (!dateString) return "—";
  const formatted = formatDhakaDate(dateString, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return formatted === "-" ? "—" : formatted;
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
 * Converts Bengali digits (\u09E6-\u09EF) to standard English ASCII digits (0-9).
 * Preserves all other characters intact.
 */
export function normalizeBengaliDigits(input: unknown): string {
  if (input === null || input === undefined) return "";
  const str = String(input);
  return str.replace(/[\u09E6-\u09EF]/g, (char) =>
    String(char.charCodeAt(0) - 0x09e6)
  );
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

/** Resolves relative url(...) references inside @font-face CSS against the source stylesheet URL. */
export function resolveCssFontUrls(cssText: string, baseUrl: string): string {
  return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, _quote, rawUrl) => {
    const trimmed = String(rawUrl).trim();
    if (
      !trimmed ||
      trimmed.startsWith("data:") ||
      trimmed.startsWith("blob:") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("https://")
    ) {
      return match;
    }
    try {
      return `url("${new URL(trimmed, baseUrl).href}")`;
    } catch {
      return match;
    }
  });
}

/**
 * Opens HTML content inside the In-App A4 Print Preview Modal when available.
 * Falls back to direct hidden-iframe printing only if no preview host is mounted.
 */
export function printHtml(
  html: string,
  options?: { title?: string; landscape?: boolean }
) {
  if (typeof window === "undefined") return;
  if (dispatchPrintPreview({ html, title: options?.title, landscape: options?.landscape })) {
    return;
  }
  printHtmlDirectly(html);
}

export type PrintTableDensity = "comfortable" | "compact" | "dense";

/**
 * Reads the active UI table density preference (`comfortable` / `compact` / `dense`)
 * from the root HTML attribute or localStorage so print materials match the user's choice.
 */
export function getActiveTableDensity(): PrintTableDensity {
  if (typeof window === "undefined") return "comfortable";
  const attr = document.documentElement?.dataset?.density;
  if (attr === "comfortable" || attr === "compact" || attr === "dense") {
    return attr;
  }
  try {
    const saved = window.localStorage.getItem("ui-density");
    if (saved === "comfortable" || saved === "compact" || saved === "dense") {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return "comfortable";
}

/**
 * Returns print stylesheet overrides corresponding to the active table density.
 * Leaves certificates, door notice cards, and default ("comfortable") layouts unchanged.
 */
export function getPrintTableDensityCss(density: PrintTableDensity): string {
  if (density === "compact") {
    return `
html[data-density="compact"] .pd-page:not(.pd-ornate--certificate):not(.pd-door-card-page) :is(.pd-table:not(.pd-ms-table), .pd-table-dense, table.data-table) th {
  padding: 1.1mm 1.8mm !important;
  font-size: 8pt !important;
  line-height: 1.25 !important;
}
html[data-density="compact"] .pd-page:not(.pd-ornate--certificate):not(.pd-door-card-page) :is(.pd-table:not(.pd-ms-table), .pd-table-dense, table.data-table) td {
  padding: 0.95mm 1.8mm !important;
  font-size: 8.5pt !important;
  line-height: 1.28 !important;
}
`;
  }
  if (density === "dense") {
    return `
html[data-density="dense"] .pd-page:not(.pd-ornate--certificate):not(.pd-door-card-page) :is(.pd-table:not(.pd-ms-table), .pd-table-dense, table.data-table) th {
  padding: 0.75mm 1.5mm !important;
  font-size: 7.4pt !important;
  line-height: 1.2 !important;
}
html[data-density="dense"] .pd-page:not(.pd-ornate--certificate):not(.pd-door-card-page) :is(.pd-table:not(.pd-ms-table), .pd-table-dense, table.data-table) td {
  padding: 0.55mm 1.5mm !important;
  font-size: 7.8pt !important;
  line-height: 1.2 !important;
}
html[data-density="dense"] .pd-page:not(.pd-ornate--certificate):not(.pd-door-card-page):not(:has(.pd-ms-sheet)) .pd-meta-row {
  margin-bottom: 2mm !important;
  font-size: 8.5pt !important;
}
`;
  }
  return "";
}

/**
 * Print HTML content directly using a hidden iframe.
 * Reserved for PrintPreviewModal's explicit "Print" action.
 */
export function printHtmlDirectly(html: string) {
  if (typeof window === "undefined") return;
  if (typeof document !== "undefined") document.body.style.pointerEvents = "";
  const sanitizedHtml = sanitizePrintHtml(html);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("sandbox", "allow-modals allow-same-origin");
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
    iframeDoc.write(sanitizedHtml);
    iframeDoc.close();

    try {
      const activeDensity = getActiveTableDensity();
      if (iframeDoc.documentElement) {
        const existingClasses = new Set(
          iframeDoc.documentElement.className
            .split(/\s+/)
            .filter((cls) => Boolean(cls) && cls !== "dark")
        );
        if (document.documentElement.className) {
          document.documentElement.className
            .split(/\s+/)
            .filter((cls) => Boolean(cls) && cls !== "dark")
            .forEach((cls) => existingClasses.add(cls));
        }
        iframeDoc.documentElement.className = Array.from(existingClasses).join(" ");
        iframeDoc.documentElement.classList.remove("dark");
        iframeDoc.documentElement.style.colorScheme = "light";
        iframeDoc.documentElement.dataset.density = activeDensity;
      }

      if (iframeDoc.head && !iframeDoc.head.querySelector("base") && window.location?.origin) {
        const baseEl = iframeDoc.createElement("base");
        baseEl.href = `${window.location.origin}/`;
        iframeDoc.head.prepend(baseEl);
      }

      const collectFontFaceRules = (
        rules: CSSRuleList,
        baseUrl: string,
        out: string[]
      ): void => {
        for (const rule of Array.from(rules)) {
          if (
            rule.type === CSSRule.FONT_FACE_RULE ||
            rule.cssText.trimStart().toLowerCase().startsWith("@font-face")
          ) {
            out.push(resolveCssFontUrls(rule.cssText, baseUrl));
          } else if ("cssRules" in rule) {
            const nested = (rule as CSSGroupingRule).cssRules;
            if (nested) collectFontFaceRules(nested, baseUrl, out);
          }
        }
      };

      const fontFaceRules: string[] = [];
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          const rules = sheet.cssRules;
          if (!rules) continue;
          const baseUrl = sheet.href || window.location.href;
          collectFontFaceRules(rules, baseUrl, fontFaceRules);
        } catch {
          // Ignore cross-origin stylesheets
        }
      }

      const systemFallbackSans =
        '"SolaimanLipi", "Nikosh", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
      const fallbackSans = `"Google Sans", ${systemFallbackSans}`;
      const computedBodyFont = window.getComputedStyle(document.body).fontFamily?.trim() || "";
      const hasGoogleSans = computedBodyFont.toLowerCase().includes("google sans");
      const hasGenericSans = /\bsans-serif\b/i.test(computedBodyFont);
      const siteFontFamily =
        computedBodyFont.length > 0
          ? hasGoogleSans
            ? hasGenericSans
              ? computedBodyFont
              : `${computedBodyFont}, ${systemFallbackSans}`
            : hasGenericSans
              ? `"Google Sans", ${computedBodyFont}`
              : `${computedBodyFont}, ${fallbackSans}`
          : fallbackSans;

      if (iframeDoc.head) {
        if (
          fontFaceRules.length === 0 &&
          !iframeDoc.head.querySelector('link[href*="family=Google+Sans"]')
        ) {
          const linkEl = iframeDoc.createElement("link");
          linkEl.rel = "stylesheet";
          linkEl.href =
            "https://fonts.googleapis.com/css2?family=Google+Sans:ital,GRAD,wght@0,0..200,400..700;1,0..200,400..700&display=swap";
          iframeDoc.head.appendChild(linkEl);
        }

        const styleEl = iframeDoc.createElement("style");
        styleEl.id = "unified-site-print-font";
        styleEl.textContent = `
${fontFaceRules.join("\n")}
:root {
  color-scheme: light;
  --font-app-sans: ${siteFontFamily};
  --font-sans: ${siteFontFamily};
  --font-sans-stack: ${siteFontFamily};
  --font-mono: ${siteFontFamily};
  --font-mono-stack: ${siteFontFamily};
  --p-font-sans: ${siteFontFamily};
  --p-font-mono: ${siteFontFamily};
}
html, body {
  background: #ffffff !important;
  color: #090D16;
  font-family: var(--p-font-sans) !important;
  font-weight: 450 !important;
  font-variation-settings: "GRAD" 0 !important;
}
body, body * {
  font-family: var(--p-font-sans);
  font-weight: 450 !important;
  font-variation-settings: "GRAD" 0 !important;
}
.pd-header-address-line, .pd-header-address-line *,
.pd-header-meta-line, .pd-header-meta-line *,
.pd-header-contact-line, .pd-header-contact-line *,
.pd-header-compact-address, .pd-header-compact-address *,
.pd-header-compact-meta, .pd-header-compact-meta *,
.school-address, .school-address *,
.school-meta, .school-meta * {
  font-weight: 520 !important;
  font-variation-settings: "GRAD" 0 !important;
}
.pd-meta-row, .pd-meta-row * {
  font-weight: 580 !important;
  font-variation-settings: "GRAD" 0 !important;
}
.pd-meta-row strong, .pd-meta-row b {
  font-weight: 640 !important;
  font-variation-settings: "GRAD" 0 !important;
}
th, th * {
  font-weight: 600 !important;
  font-variation-settings: "GRAD" 0 !important;
}
h3, h3 *,
h4, h4 *,
h5, h5 *,
h6, h6 *,
.pd-doc-subtitle, .pd-doc-subtitle *,
.report-subtitle, .report-subtitle *,
.pd-form-section-banner, .pd-form-section-banner *,
.pd-section-title, .pd-section-title *,
[data-subheading="true"], [data-subheading="true"] * {
  font-weight: 660 !important;
  font-variation-settings: "GRAD" 0 !important;
}
h1, h1 *,
h2, h2 *,
.pd-header-school-name, .pd-header-school-name *,
.pd-doc-title, .pd-doc-title *,
.school-name, .school-name *,
.report-title, .report-title *,
[data-heading="true"], [data-heading="true"] * {
  font-weight: 700 !important;
  font-variation-settings: "GRAD" 200 !important;
}
th [data-regular="true"], th [data-regular="true"] *,
[data-regular="true"], [data-regular="true"] * {
  font-weight: 450 !important;
  font-variation-settings: "GRAD" 0 !important;
}
.pd-total-row td, .pd-total-row td *,
.pd-summary-row.pd-net-payable, .pd-summary-row.pd-net-payable *,
.pd-summary-row.pd-amount-paid, .pd-summary-row.pd-amount-paid *,
.pd-summary-row.pd-remaining-due, .pd-summary-row.pd-remaining-due *,
.pd-status-stamp, .pd-status-stamp *,
.pd-summary-value, .pd-summary-value *,
.pd-stat-num, .pd-stat-num *,
.pd-amount, .pd-amount *,
.pd-sig-title, .pd-sig-title *,
.pd-badge, .pd-badge *,
.pd-info-value strong,
[data-emphasis="true"], [data-emphasis="true"] * {
  font-weight: 600 !important;
  font-variation-settings: "GRAD" 0 !important;
}
.pd-ornate--certificate .pd-title-wrap--certificate .pd-doc-title,
.pd-ornate--certificate .pd-cert-luxury-title {
  font-family: "Cinzel", "Cormorant Garamond", Georgia, serif !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-title-wrap--certificate .pd-doc-subtitle,
.pd-ornate--certificate .pd-cert-luxury-subtitle {
  font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif !important;
  font-weight: 600 !important;
  font-style: italic !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-caps {
  font-family: "Cinzel", "Cormorant Garamond", Georgia, serif !important;
  font-weight: 600 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-body,
.pd-ornate--certificate .pd-cert-luxury-body p,
.pd-ornate--certificate .pd-cert-luxury-body span:not(.pd-cert-luxury-inline-name),
.pd-ornate--certificate .pd-cert-luxury-body em {
  font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif !important;
  font-weight: 500 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-name,
.pd-ornate--certificate .pd-cert-luxury-inline-name,
.pd-ornate--certificate .pd-cert-luxury-body .pd-cert-luxury-inline-name {
  font-family: "Playfair Display", "Cinzel", Georgia, serif !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-body strong {
  font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-table td {
  font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif !important;
  font-weight: 500 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-cert-luxury-table td.pd-cert-luxury-key {
  font-weight: 600 !important;
}
.pd-ornate--certificate .pd-cert-luxury-table td.pd-cert-luxury-val-strong {
  font-weight: 700 !important;
}
.pd-ornate--certificate .pd-cert-luxury-sig,
.pd-ornate--certificate .pd-sig-title {
  font-family: "Cinzel", "Cormorant Garamond", Georgia, serif !important;
  font-weight: 600 !important;
  font-variation-settings: normal !important;
}
.pd-ornate--certificate .pd-sig-sub {
  font-family: "Cormorant Garamond", Georgia, "Times New Roman", serif !important;
  font-weight: 500 !important;
  font-style: italic !important;
  font-variation-settings: normal !important;
}
${getPrintTableDensityCss(activeDensity)}
        `;
        iframeDoc.head.appendChild(styleEl);
      }
    } catch {
      // Proceed cleanly even if parent style inspection fails
    }

    const waitFor = (promise: Promise<unknown>, ms: number) =>
      Promise.race([promise.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms))]);

    const printWhenReady = async () => {
      try {
        const win = iframe.contentWindow;
        const doc = iframe.contentDocument;
        if (!win || !doc) return;

        if (doc.fonts?.load) {
          const computedBody = win.getComputedStyle(doc.body).fontFamily;
          const activePrimary = computedBody.split(",")[0]?.trim();
          const hasCertificateLuxury = Boolean(doc.querySelector(".pd-ornate--certificate"));
          const families = Array.from(
            new Set(
              [
                activePrimary,
                '"Google Sans"',
                ...(hasCertificateLuxury
                  ? ['"Cinzel"', '"Cormorant Garamond"', '"Playfair Display"']
                  : []),
              ].filter((f): f is string => Boolean(f))
            )
          );
          await waitFor(
            Promise.all(
              families.flatMap((family) => [
                doc.fonts.load(`400 12px ${family}`),
                doc.fonts.load(`500 12px ${family}`),
                doc.fonts.load(`600 12px ${family}`),
                doc.fonts.load(`700 12px ${family}`),
                doc.fonts.load(`italic 400 12px ${family}`),
              ])
            ),
            hasCertificateLuxury ? 2500 : 2000
          );
        }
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

const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;

/**
 * Validates post-login / OAuth callback redirect targets so control-character
 * smuggling (e.g. `/\t/evil.com`) or protocol-relative URLs never redirect off-site.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    CONTROL_CHAR_REGEX.test(trimmed) ||
    trimmed.includes("\\") ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//")
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "https://safe.local");
    if (
      parsed.origin !== "https://safe.local" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates and normalizes institution logo URLs so only safe local paths or HTTP(S) URLs render.
 */
export function sanitizeLogoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_REGEX.test(trimmed)) return null;

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) return null;
    try {
      const parsed = new URL(trimmed, "https://safe.local");
      if (parsed.origin !== "https://safe.local" || parsed.pathname.startsWith("//")) {
        return null;
      }
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return null;
    }
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

const PRESERVED_ACRONYMS = new Set([
  "KG",
  "SSC",
  "HSC",
  "DPE",
  "EIIN",
  "BMM",
  "BDT",
  "ERP",
  "ICT",
  "II",
  "III",
  "IV",
]);

const LOWERCASE_CONNECTORS = new Set(["of", "and", "the", "for", "in", "at", "to"]);

/**
 * Formats an institution name for dignified UI display.
 * When database settings store an institution name in ALL CAPS (e.g. "BASURHAT MODEL MADRASAH"),
 * converts it to clean Title Case ("Basurhat Model Madrasah") while preserving mixed-case inputs
 * and recognized short acronyms.
 */
export function formatInstitutionName(
  raw: string | null | undefined,
  fallback = "Basurhat Model Madrasah"
): string {
  const trimmed = (raw ?? "").trim().replace(/\s+/g, " ");
  if (!trimmed) return fallback;

  const hasLowercase = /[a-z]/.test(trimmed);
  const hasUppercase = /[A-Z]/.test(trimmed);
  if (hasLowercase || !hasUppercase || trimmed.length <= 5) {
    return trimmed;
  }

  return trimmed
    .split(" ")
    .map((word, index) => {
      const bare = word.replace(/[^A-Za-z0-9]/g, "");
      if (PRESERVED_ACRONYMS.has(bare.toUpperCase())) {
        return word.toUpperCase();
      }
      const lower = word.toLowerCase();
      if (index > 0 && LOWERCASE_CONNECTORS.has(lower)) {
        return lower;
      }
      return lower.replace(/(^|[-/(])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
    })
    .join(" ");
}



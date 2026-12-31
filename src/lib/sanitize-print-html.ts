/**
 * Centralized HTML sanitizer for printable documents rendered inside
 * PrintPreviewModal and hidden print iframes.
 *
 * Uses the browser's native DOMParser when available to strip dangerous elements,
 * event-handler attributes, and unsafe URL schemes without regex bypasses,
 * falling back to defensive regex stripping in non-DOM environments.
 */

const BLOCKED_TAGS = new Set([
  "script",
  "iframe",
  "object",
  "embed",
  "applet",
  "base",
  "form",
  "input",
  "textarea",
  "button",
  "select",
  "noscript",
]);

const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster"]);

function isSafePrintUrl(raw: string): boolean {
  const trimmed = raw.replace(/[\u0000-\u0020\u007F]+/g, "").toLowerCase();
  if (!trimmed) return true;
  if (trimmed.startsWith("javascript:") || trimmed.startsWith("vbscript:")) {
    return false;
  }
  if (trimmed.startsWith("data:")) {
    // Allow only safe raster/QR image data URIs (never data:text/html or data:image/svg+xml)
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed);
  }
  return true;
}

function regexFallbackSanitize(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*\/?>/gi, "")
    .replace(/<(iframe|object|embed|applet|base)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(iframe|object|embed|applet|base)\b[^>]*\/?>/gi, "")
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, "")
    .replace(/[\s/]+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\b(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"']*\2/gi, '$1=""');
}

export function sanitizePrintHtml(html: string): string {
  if (!html) return "";

  if (typeof DOMParser === "undefined") {
    return regexFallbackSanitize(html);
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const allNodes = Array.from(doc.querySelectorAll("*"));
    for (const el of allNodes) {
      const tag = el.tagName.toLowerCase();
      if (BLOCKED_TAGS.has(tag)) {
        el.remove();
        continue;
      }
      if (tag === "meta") {
        const httpEquiv = (el.getAttribute("http-equiv") || "").trim().toLowerCase();
        if (httpEquiv === "refresh" || httpEquiv === "set-cookie") {
          el.remove();
          continue;
        }
      }

      for (const attr of Array.from(el.attributes)) {
        const attrName = attr.name.toLowerCase();
        if (attrName.startsWith("on") || attrName === "srcdoc") {
          el.removeAttribute(attr.name);
          continue;
        }
        if (URL_ATTRS.has(attrName) && !isSafePrintUrl(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
    }

    const doctype = html.trimStart().toLowerCase().startsWith("<!doctype")
      ? "<!DOCTYPE html>\n"
      : "";
    return `${doctype}${doc.documentElement.outerHTML}`;
  } catch {
    return regexFallbackSanitize(html);
  }
}

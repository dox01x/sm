/**
 * Unified Institutional Print Engine — Core Layout & Primitives
 * Standardized components, layout builders, and CSS for high-fidelity physical printing.
 * Follows strict design guidelines: White paper, pure ink typography, precise mm/pt metrics,
 * signature lines, security verification metadata, and double rules.
 */

import { escapeHtml } from "@/lib/utils";
import QRCode from "qrcode";

export interface SchoolInfo {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logo_url?: string;
  eiin?: string;
  school_code?: string;
  estd?: string | number;
  government_text?: string;
}

export interface SignatureBlockDef {
  title: string;
  name?: string;
  designation?: string;
  school?: string;
  showSealCircle?: boolean;
}

export interface HeaderOptions {
  showGovLine?: boolean;
  estd?: string;
  code?: string;
  rightSlotHtml?: string;
  hideRule?: boolean;
}

export interface CompactHeaderOptions {
  rightSlotHtml?: string;
  showGovLine?: boolean;
  centered?: boolean;
  noBorder?: boolean;
}

export interface MetaRowOptions {
  serialNo?: string;
  date?: string;
  leftExtra?: string;
  rightExtra?: string;
}

export interface FooterOptions {
  docNo?: string;
  timestamp?: string;
  pageText?: string;
  website?: string;
  hideDocNo?: boolean;
  hidePageText?: boolean;
  hideWebsite?: boolean;
}

export interface WrapPrintHtmlOptions {
  title: string;
  body: string;
  orientation?: "portrait" | "landscape" | "a5l";
  extraCss?: string;
}

export interface DocTitleOptions {
  hideAccent?: boolean;
}

export interface SignatureBlocksOptions {
  justify?: "space-between" | "flex-end" | "center" | "flex-start";
}

/**
 * Embedded CSS matching print-docs.css for hidden iframe printing
 */
export const PRINT_DOCS_CSS = `
  @import url('/fonts/source-sans-3.css');

  :root {
    --p-font-serif: 'Source Sans 3', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --p-font-sans: 'Source Sans 3', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --p-font-mono: 'Source Sans 3', var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

    --p-ink: #111111;
    --p-ink-2: #333333;
    --p-ink-3: #555555;
    --p-rule: #111111;
    --p-hair: #666666;
    --p-fill: #F2F2F2;
    --p-fill-2: #E6E6E6;
    --p-accent: #155E47;
    --p-border: #D1D5DB;
  }

  *, *::before, *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  @page {
    size: A4 portrait;
    margin: 12mm 15mm 14mm 15mm;
  }

  html, body {
    background: #ffffff;
    color: var(--p-ink);
    font-family: var(--p-font-serif);
    font-size: 10pt;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased;
  }

  .pd-mono {
    font-family: var(--p-font-mono) !important;
    font-variant-numeric: tabular-nums;
  }

  .pd-page {
    width: 100%;
    margin: 0 auto;
    background: #ffffff;
    position: relative;
  }

  .pd-page.pd-landscape {
    width: 100%;
  }

  .pd-page.pd-a5l {
    width: 100%;
  }

  .pd-page-break {
    page-break-after: always;
    break-after: page;
  }

  .pd-avoid-break {
    page-break-inside: avoid;
    break-inside: avoid;
  }

  /* Header Rules */
  .pd-header-full {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4mm;
    margin-bottom: 2mm;
  }

  .pd-header-logo-box {
    width: 20mm;
    height: 20mm;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .pd-header-logo {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .pd-header-center {
    flex: 1;
    text-align: center;
  }

  .pd-gov-line {
    font-family: var(--p-font-serif);
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--p-ink-2);
    margin-bottom: 1mm;
  }

  .pd-header-school-name {
    font-family: var(--p-font-serif);
    font-size: 17pt;
    font-weight: 700;
    color: var(--p-ink);
    line-height: 1.15;
    letter-spacing: -0.01em;
    margin-bottom: 1mm;
  }

  .pd-header-meta-line {
    font-family: var(--p-font-serif);
    font-size: 8pt;
    color: var(--p-ink-3);
    margin-bottom: 0.5mm;
  }

  .pd-header-contact-line {
    font-family: var(--p-font-serif);
    font-size: 8pt;
    color: var(--p-ink-2);
  }

  .pd-double-rule {
    border-top: 1.5pt solid var(--p-rule);
    border-bottom: 0.5pt solid var(--p-rule);
    height: 2.5pt;
    margin-top: 2mm;
    margin-bottom: 3.5mm;
  }

  /* Compact Header */
  .pd-header-compact {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3mm;
    border-bottom: 0.5pt solid var(--p-rule);
    padding-bottom: 2mm;
    margin-bottom: 3mm;
  }

  .pd-header-compact-left {
    display: flex;
    align-items: center;
    gap: 3mm;
  }

  .pd-header-compact-logo {
    width: 12mm;
    height: 12mm;
    object-fit: contain;
    flex-shrink: 0;
  }

  .pd-header-compact-info h2 {
    font-family: var(--p-font-serif);
    font-size: 13pt;
    font-weight: 700;
    color: var(--p-ink);
    line-height: 1.15;
  }

  .pd-header-compact-info p {
    font-family: var(--p-font-serif);
    font-size: 7.5pt;
    color: var(--p-ink-2);
    margin-top: 0.5mm;
  }

  /* Meta Row */
  .pd-meta-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: var(--p-font-serif);
    font-size: 8.5pt;
    color: var(--p-ink);
    margin-bottom: 3mm;
  }

  .pd-meta-row strong {
    font-weight: 700;
  }

  /* Title Wrap */
  .pd-title-wrap {
    text-align: center;
    margin: 2mm 0 4mm 0;
  }

  .pd-doc-title {
    font-family: var(--p-font-serif);
    font-size: 13pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--p-ink);
    display: inline-block;
  }

  .pd-doc-subtitle {
    font-family: var(--p-font-serif);
    font-size: 9pt;
    color: var(--p-ink-2);
    margin-top: 1mm;
  }

  .pd-title-accent {
    width: 25mm;
    height: 1.5pt;
    background-color: var(--p-accent);
    margin: 1.5mm auto 0 auto;
  }

  /* Tables */
  .pd-table {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--p-font-serif);
    font-size: 8.5pt;
    line-height: 1.25;
    margin-bottom: 4mm;
  }

  .pd-table th {
    border: 0.5pt solid var(--p-rule);
    background-color: var(--p-fill) !important;
    color: var(--p-ink) !important;
    font-weight: 700;
    padding: 1.8mm 2mm;
    text-align: left;
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .pd-table td {
    border: 0.5pt solid var(--p-border);
    padding: 1.6mm 2mm;
    color: var(--p-ink);
    vertical-align: middle;
  }

  .pd-table tr:nth-child(even) td {
    background-color: #fafafa !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .pd-table .pd-num,
  .pd-table td.pd-num,
  .pd-table th.pd-num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .pd-table .pd-center,
  .pd-table td.pd-center,
  .pd-table th.pd-center {
    text-align: center;
  }

  /* Signatures */
  .pd-signatures {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-top: 10mm;
    padding-top: 2mm;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .pd-sig-block {
    width: 45mm;
    text-align: center;
    position: relative;
  }

  .pd-sig-space {
    height: 20mm;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .pd-sig-line {
    border-top: 0.5pt solid var(--p-rule);
    padding-top: 1.5mm;
  }

  .pd-sig-title {
    font-family: var(--p-font-serif);
    font-size: 9.5pt;
    font-weight: 600;
    color: var(--p-ink);
    line-height: 1.25;
  }

  .pd-sig-sub {
    font-family: var(--p-font-serif);
    font-size: 8pt;
    color: var(--p-ink-2);
    line-height: 1.2;
  }

  /* Cut Perforation Divider */
  .pd-cut-divider {
    position: relative;
    text-align: center;
    margin: 4mm 0;
  }

  .pd-cut-line {
    position: absolute;
    top: 50%;
    left: 0;
    right: 0;
    border-top: 0.25pt dashed var(--p-hair);
  }

  .pd-cut-badge {
    position: relative;
    background: #ffffff;
    padding: 0 3mm;
    font-family: var(--p-font-serif);
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--p-ink-3);
    display: inline-flex;
    align-items: center;
    gap: 1.5mm;
  }

  /* QR Code */
  .pd-qr-block {
    display: inline-flex;
    align-items: center;
    gap: 2.5mm;
  }

  .pd-qr-svg {
    width: 16mm;
    height: 16mm;
    flex-shrink: 0;
  }

  .pd-qr-label {
    font-family: var(--p-font-serif);
    font-size: 7.5pt;
    color: var(--p-ink-3);
    line-height: 1.25;
  }
`;

/**
 * Renders the Full Official Institutional Header
 */
export function renderFullHeader(school: SchoolInfo | null, options: HeaderOptions = {}): string {
  const name = school?.name || "Academic Institution";
  const address = school?.address || "";
  const phone = school?.phone || "";
  const email = school?.email || "";
  const logoUrl = school?.logo_url || "";
  const eiin = school?.eiin || "";
  const code = options.code || school?.school_code || "";
  const estd = options.estd || school?.estd || "";
  const govText = school?.government_text || "";

  const metaParts = [
    eiin ? `EIIN: <span class="pd-mono">${escapeHtml(eiin)}</span>` : "",
    code ? `Code: <span class="pd-mono">${escapeHtml(code)}</span>` : "",
    estd ? `Estd: <span class="pd-mono">${escapeHtml(String(estd))}</span>` : "",
  ].filter(Boolean);

  const contactParts = [
    phone ? `Phone: ${escapeHtml(phone)}` : "",
    email ? `Email: ${escapeHtml(email)}` : "",
  ].filter(Boolean);

  return `
    <div class="pd-header-full">
      <div class="pd-header-logo-box">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="pd-header-logo" />` : ""}
      </div>
      <div class="pd-header-center">
        ${options.showGovLine && govText ? `<div class="pd-gov-line">${escapeHtml(govText)}</div>` : ""}
        <h1 class="pd-header-school-name">${escapeHtml(name)}</h1>
        ${metaParts.length > 0 ? `<div class="pd-header-meta-line">${metaParts.join(" &bull; ")}</div>` : ""}
        ${address ? `<div class="pd-header-contact-line">${escapeHtml(address)}</div>` : ""}
        ${contactParts.length > 0 ? `<div class="pd-header-contact-line">${contactParts.join(" &bull; ")}</div>` : ""}
      </div>
      <div class="pd-header-logo-box">
        ${options.rightSlotHtml || (logoUrl ? `<div style="width:20mm;height:20mm;"></div>` : "")}
      </div>
    </div>
    ${options.hideRule ? "" : `<div class="pd-double-rule"></div>`}
  `;
}

/**
 * Renders the Compact Header for receipts, rosters, and routines
 */
export function renderCompactHeader(school: SchoolInfo | null, options: CompactHeaderOptions = {}): string {
  const name = school?.name || "Academic Institution";
  const address = school?.address || "";
  const phone = school?.phone || "";
  const logoUrl = school?.logo_url || "";

  const subtitle = [address, phone ? `Tel: ${phone}` : ""].filter(Boolean).join(" • ");
  const borderStyle = options.noBorder ? "border-bottom: none; padding-bottom: 0; margin-bottom: 2.5mm;" : "";

  return `
    <div class="pd-header-compact pd-header-centered" style="position: relative; text-align: center; justify-content: center; ${borderStyle}">
      <div class="pd-header-compact-left" style="display: flex; align-items: center; justify-content: center; gap: 3.5mm; width: 100%;">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="pd-header-compact-logo" />` : ""}
        <div class="pd-header-compact-info" style="${logoUrl ? 'text-align: left;' : 'text-align: center;'}">
          <h2>${escapeHtml(name)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
  `;
}

/**
 * Renders the Meta Row: Serial No (left) and Date (right)
 */
export function renderMetaRow(options: MetaRowOptions): string {
  return `
    <div class="pd-meta-row">
      <div>
        ${options.serialNo ? `<span>Serial No:</span> <strong>${escapeHtml(options.serialNo)}</strong>` : ""}
        ${options.leftExtra || ""}
      </div>
      <div>
        ${options.date ? `<span>Date:</span> <strong>${escapeHtml(options.date)}</strong>` : ""}
        ${options.rightExtra || ""}
      </div>
    </div>
  `;
}

/**
 * Renders the Centered Document Title with Accent Bar
 */
export function renderDocTitle(title: string, subtitle?: string, options: DocTitleOptions = {}): string {
  return `
    <div class="pd-title-wrap">
      <h2 class="pd-doc-title">${escapeHtml(title)}</h2>
      ${subtitle ? `<p class="pd-doc-subtitle">${escapeHtml(subtitle)}</p>` : ""}
      ${options.hideAccent ? "" : `<div class="pd-title-accent"></div>`}
    </div>
  `;
}

/**
 * Renders Signature Blocks with 45mm line, 20mm blank space
 */
export function renderSignatureBlocks(blocks: SignatureBlockDef[], options: SignatureBlocksOptions = {}): string {
  if (!blocks || blocks.length === 0) return "";

  const justifyStyle = options.justify
    ? `justify-content: ${options.justify};`
    : (blocks.length === 1 ? `justify-content: flex-end;` : "");

  const blocksHtml = blocks.map((b) => `
    <div class="pd-sig-block">
      <div class="pd-sig-space"></div>
      <div class="pd-sig-line">
        <div class="pd-sig-title">${escapeHtml(b.title)}</div>
        ${b.name ? `<div class="pd-sig-sub">${escapeHtml(b.name)}</div>` : ""}
        ${b.designation ? `<div class="pd-sig-sub">${escapeHtml(b.designation)}</div>` : ""}
      </div>
    </div>
  `).join("");

  return `<div class="pd-signatures"${justifyStyle ? ` style="${justifyStyle}"` : ""}>${blocksHtml}</div>`;
}

/**
 * Renders Document Footer
 */
export function renderDocFooter(_options: FooterOptions = {}): string {
  return "";
}

/**
 * Renders Cut Perforation Divider (e.g. for student/office copy)
 */
export function renderCutDivider(label = "Cut Here / Separate Copy"): string {
  return `
    <div class="pd-cut-divider">
      <div class="pd-cut-line"></div>
      <div class="pd-cut-badge">
        ✂ ${escapeHtml(label)}
      </div>
    </div>
  `;
}

/**
 * Generates an SVG QR Code for verification
 */
export function renderQrSvg(codeText: string, label = "Verify Online"): string {
  if (!codeText) return "";

  try {
    let svgString = "";
    QRCode.toString(
      codeText,
      {
        type: "svg",
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#000000",
          light: "#ffffff",
        },
      },
      (err, str) => {
        if (!err && str) {
          svgString = str;
        }
      }
    );

    if (!svgString) {
      const qr = QRCode.create(codeText, { errorCorrectionLevel: "M" });
      const size = qr.modules.size;
      const margin = 2;
      const totalSize = size + margin * 2;
      let path = "";
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (qr.modules.get(r, c)) {
            path += `M${c + margin},${r + margin}h1v1h-1z `;
          }
        }
      }
      svgString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" shape-rendering="crispEdges"><rect width="${totalSize}" height="${totalSize}" fill="#ffffff"/><path d="${path}" fill="#000000"/></svg>`;
    }

    const styledSvg = svgString.includes("<svg ")
      ? svgString.replace("<svg ", '<svg class="pd-qr-svg" ')
      : svgString;

    return `
      <div class="pd-qr-block">
        ${styledSvg}
        <div class="pd-qr-label">${escapeHtml(label)}<br/><span class="pd-mono" style="font-size:7pt;color:#666;">${escapeHtml(codeText)}</span></div>
      </div>
    `;
  } catch (err) {
    console.error("Failed to generate QR code", err);
    return "";
  }
}

/**
 * Generates QR Data URI asynchronously
 */
export async function generateQrDataUri(text: string, options?: QRCode.QRCodeToDataURLOptions): Promise<string> {
  return QRCode.toDataURL(text, {
    margin: 2,
    errorCorrectionLevel: "M",
    width: 150,
    ...options,
  });
}

/**
 * Wraps content in a complete, self-contained printable HTML document
 */
export function wrapInPrintHtml(options: WrapPrintHtmlOptions): string {
  const orientation = options.orientation || "portrait";
  const pageRule =
    orientation === "landscape"
      ? `@page { size: A4 landscape; margin: 10mm 12mm 10mm 12mm; }`
      : orientation === "a5l"
      ? `@page { size: 210mm 148.5mm; margin: 8mm 10mm; }`
      : `@page { size: A4 portrait; margin: 12mm 15mm 14mm 15mm; }`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link href="/fonts/source-sans-3.css" rel="stylesheet">
  <title>${escapeHtml(options.title)}</title>
  <style>
    ${PRINT_DOCS_CSS}
    ${pageRule}
    ${options.extraCss || ""}
  </style>
</head>
<body>
  <div class="pd-page">
    ${options.body}
  </div>
</body>
</html>`;
}

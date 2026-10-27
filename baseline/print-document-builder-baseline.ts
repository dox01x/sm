/**
 * Institutional Print Document Builder
 * Standardized components, layout builders, and CSS for high-fidelity physical printing.
 * Follows strict design guidelines: White paper, pure ink typography, precise mm/pt metrics,
 * signature lines, security verification metadata, and double rules.
 */

import { escapeHtml } from "../src/lib/utils";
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
  estd?: string;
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

/**
 * Embedded CSS matching print-docs.css for hidden iframe printing
 */
export const PRINT_DOCS_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap');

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

  body {
    background: #ffffff;
    color: var(--p-ink);
    font-family: var(--p-font-sans);
    font-variant-numeric: tabular-nums;
    font-size: 10.5pt;
    line-height: 1.45;
    -webkit-font-smoothing: antialiased;
    padding: 0;
    margin: 0;
  }

  .pd-sans {
    font-family: var(--p-font-sans) !important;
  }

  .pd-mono,
  .pd-num-mono,
  .pd-num {
    font-family: var(--p-font-sans) !important;
    font-feature-settings: "tnum" 1;
    font-variant-numeric: tabular-nums;
  }

  /* Enforce dashboard UI tabular alignment for all numbers in print */
  .pd-page td.pd-num,
  .pd-page th.pd-num,
  .pd-table td.pd-num,
  .pd-table th.pd-num,
  .pd-summary-box,
  .pd-meta-row strong,
  .pd-stat-num,
  .pd-amount {
    font-family: var(--p-font-sans) !important;
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
  }

  .pd-page {
    width: 100%;
    margin: 0 auto;
    background: #ffffff;
    box-sizing: border-box;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
  }

  /* Full Header */
  .pd-header-full {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 3mm;
    padding-bottom: 2mm;
    position: relative;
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
    max-width: 20mm;
    max-height: 20mm;
    object-fit: contain;
  }

  .pd-header-center {
    flex: 1;
    text-align: center;
    padding: 0 4mm;
  }

  .pd-header-gov {
    font-family: var(--p-font-serif);
    font-size: 8.5pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--p-ink-2);
    margin-bottom: 1mm;
  }

  .pd-header-school-name {
    font-family: var(--p-font-serif);
    font-size: 18pt;
    font-weight: 700;
    line-height: 1.2;
    color: var(--p-ink);
    text-transform: uppercase;
    letter-spacing: 0.3px;
    margin: 0;
  }

  .pd-header-meta-line {
    font-family: var(--p-font-serif);
    font-size: 9pt;
    font-weight: 500;
    color: var(--p-ink-2);
    margin-top: 1.2mm;
    line-height: 1.35;
  }

  .pd-header-contact-line {
    font-family: var(--p-font-serif);
    font-size: 8.5pt;
    color: var(--p-ink-3);
    margin-top: 0.8mm;
    line-height: 1.3;
  }

  /* Double Rule (1pt rule + 2mm gap + 0.25pt rule) */
  .pd-double-rule {
    position: relative;
    width: 100%;
    margin-top: 2.5mm;
    margin-bottom: 4.5mm;
  }

  .pd-double-rule::before {
    content: "";
    display: block;
    border-top: 1pt solid var(--p-rule);
  }

  .pd-double-rule::after {
    content: "";
    display: block;
    margin-top: 2mm;
    border-top: 0.25pt solid var(--p-rule);
  }

  /* Compact Header */
  .pd-header-compact {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1pt solid var(--p-rule);
    padding-bottom: 2mm;
    margin-bottom: 3.5mm;
  }

  .pd-header-compact.pd-header-centered {
    justify-content: center;
    text-align: center;
  }

  .pd-header-compact-left {
    display: flex;
    align-items: center;
    gap: 3mm;
  }

  .pd-header-compact-logo {
    width: 14mm;
    height: 14mm;
    object-fit: contain;
  }

  .pd-header-compact-info h2 {
    font-family: var(--p-font-serif);
    font-size: 13.5pt;
    font-weight: 700;
    color: var(--p-ink);
    line-height: 1.2;
    margin: 0;
    text-transform: uppercase;
  }

  .pd-header-compact-info p {
    font-family: var(--p-font-serif);
    font-size: 8pt;
    color: var(--p-ink-2);
    margin-top: 0.5mm;
    line-height: 1.25;
  }

  /* Meta Row */
  .pd-meta-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
    font-size: 9.5pt;
    color: var(--p-ink-2);
    margin-bottom: 4mm;
    padding: 0 1mm;
  }

  .pd-meta-row strong {
    color: var(--p-ink);
    font-weight: 700;
  }

  /* Document Title & Accent Bar */
  .pd-title-wrap {
    text-align: center;
    margin-top: 1mm;
    margin-bottom: 5mm;
  }

  .pd-doc-title {
    font-family: var(--p-font-serif);
    font-size: 15pt;
    font-weight: 700;
    line-height: 1.35;
    color: var(--p-ink);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin: 0;
  }

  .pd-doc-subtitle {
    font-family: var(--p-font-serif);
    font-size: 9.5pt;
    color: var(--p-ink-2);
    margin-top: 1mm;
  }

  .pd-title-accent {
    width: 30mm;
    height: 1.2mm;
    background-color: var(--p-accent);
    margin: 2mm auto 0 auto;
    border-radius: 0.5px;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  /* Grid */
  .pd-info-grid {
    display: grid;
    gap: 2mm 5mm;
    margin-bottom: 4mm;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
  }

  .pd-info-grid-2 { grid-template-columns: repeat(2, 1fr); }
  .pd-info-grid-3 { grid-template-columns: repeat(3, 1fr); }
  .pd-info-grid-4 { grid-template-columns: repeat(4, 1fr); }

  .pd-info-item {
    display: flex;
    flex-direction: column;
  }

  .pd-info-label {
    font-size: 8.5pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--p-ink-2);
    margin-bottom: 0.5mm;
  }

  .pd-info-value {
    font-size: 10pt;
    font-weight: 600;
    color: var(--p-ink);
    line-height: 1.3;
  }

  /* Tables */
  .pd-table {
    width: 100%;
    border-collapse: collapse;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
    font-size: 9.5pt;
    line-height: 1.4;
    border: 0.75pt solid var(--p-rule);
    margin-bottom: 4mm;
    background: #ffffff;
  }

  .pd-table thead {
    display: table-header-group;
  }

  .pd-table tr {
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .pd-table th {
    background-color: var(--p-fill) !important;
    color: var(--p-ink) !important;
    font-size: 9pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    padding: 1.8mm 2.5mm;
    border: 0.35pt solid var(--p-hair);
    border-bottom: 0.75pt solid var(--p-rule);
    text-align: left;
    vertical-align: middle;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .pd-table td {
    padding: 1.6mm 2.5mm;
    border: 0.25pt solid var(--p-hair);
    color: var(--p-ink);
    vertical-align: middle;
  }

  .pd-table th.pd-text-right,
  .pd-table td.pd-text-right {
    text-align: right;
  }

  .pd-table th.pd-text-center,
  .pd-table td.pd-text-center {
    text-align: center;
  }

  .pd-table tr.pd-total-row td {
    font-weight: 700;
    border-top: 0.75pt solid var(--p-rule);
    background-color: var(--p-fill) !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .pd-cell-inactive {
    background-color: var(--p-fill-2) !important;
    color: var(--p-ink-3);
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  /* Words Box */
  .pd-words-box {
    border-left: 1.5pt solid var(--p-rule);
    padding: 1mm 3mm;
    margin-bottom: 3.5mm;
    font-family: var(--p-font-serif);
  }

  .pd-words-label {
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--p-ink-2);
    margin-bottom: 0.5mm;
  }

  .pd-words-text {
    font-size: 9.5pt;
    font-weight: 600;
    color: var(--p-ink);
  }

  /* Summary Section */
  .pd-summary-section {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 3.5mm;
  }

  .pd-summary-box {
    width: 70mm;
    display: flex;
    flex-direction: column;
    gap: 1mm;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
    font-feature-settings: "tnum" 1;
    font-size: 9.5pt;
  }

  .pd-summary-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.5mm 1mm;
    color: var(--p-ink-2);
  }

  .pd-summary-row.pd-net-payable {
    border-top: 0.5pt solid var(--p-hair);
    padding-top: 1mm;
    font-weight: 700;
    color: var(--p-ink);
  }

  .pd-summary-row.pd-amount-paid {
    border-top: 1pt solid var(--p-rule);
    padding-top: 1.5mm;
    font-weight: 800;
    color: var(--p-ink);
    font-size: 11pt;
  }

  .pd-summary-row.pd-remaining-due {
    color: #B91C1C;
    font-weight: 700;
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

  .pd-seal-circle {
    display: none !important;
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

  /* Footer */
  .pd-footer {
    margin-top: 6mm;
    padding-top: 2mm;
    border-top: 0.25pt solid var(--p-hair);
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-family: var(--p-font-serif);
    font-variant-numeric: tabular-nums;
    font-size: 8pt;
    color: var(--p-ink-3);
    break-inside: avoid;
    page-break-inside: avoid;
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
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .pd-qr-svg {
    width: 20mm;
    height: 20mm;
    display: block;
    margin: 0 auto;
  }

  .pd-qr-label {
    font-family: var(--p-font-serif);
    font-size: 7.5pt;
    color: var(--p-ink-3);
    margin-top: 1mm;
    line-height: 1.2;
    text-align: center;
  }

  /* Certificate Frames & Awards (Section 3.12) */
  .pd-cert-frame {
    border: 0.75pt solid var(--p-rule);
    padding: 3mm;
    box-sizing: border-box;
    background: #ffffff;
  }

  .pd-cert-inner-frame {
    border: 0.5pt solid var(--p-accent);
    padding: 8mm 10mm;
    box-sizing: border-box;
    min-height: 180mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: center;
  }

  /* ID Card (CR80: 85.6mm × 54mm) (Section 3.5) */
  .pd-id-card {
    width: 85.6mm;
    height: 54mm;
    border: 0.5pt solid var(--p-hair);
    box-sizing: border-box;
    overflow: hidden;
    background: #ffffff;
    position: relative;
    font-family: var(--p-font-serif);
  }

  .pd-id-stripe {
    height: 1.5mm;
    background-color: var(--p-accent);
    width: 100%;
  }

  .pd-id-photo {
    width: 22mm;
    height: 28mm;
    border: 0.5pt solid var(--p-hair);
    object-fit: cover;
    background: #fafafa;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 7.5pt;
    color: var(--p-ink-3);
    text-align: center;
  }

  .pd-id-sheet {
    display: grid;
    grid-template-columns: repeat(2, 85.6mm);
    grid-template-rows: repeat(4, 54mm);
    gap: 4mm 6mm;
    justify-content: center;
    align-content: center;
    margin: 0 auto;
  }

  /* Admit Card (A5 Landscape, 2 per A4) (Section 3.4) */
  .pd-admit-card {
    width: 100%;
    box-sizing: border-box;
    padding: 3mm 5mm;
    background: #ffffff;
  }

  .pd-admit-photo-box {
    width: 30mm;
    height: 38mm;
    border: 0.5pt solid var(--p-hair);
    background: #fafafa;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-size: 8pt;
    color: var(--p-ink-3);
    margin-bottom: 2mm;
  }

  .pd-admit-sig-box {
    width: 30mm;
    height: 10mm;
    border: 0.5pt solid var(--p-hair);
    background: #fafafa;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 1mm;
    font-size: 7pt;
    color: var(--p-ink-3);
  }

  /* Admission Form (Section 3.10) */
  .pd-form-section-banner {
    background-color: var(--p-fill) !important;
    color: var(--p-ink) !important;
    padding: 1.5mm 3mm;
    font-family: var(--p-font-serif);
    font-size: 9pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border-left: 2.5pt solid var(--p-accent);
    margin-top: 3mm;
    margin-bottom: 2mm;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  .pd-form-row {
    display: flex;
    align-items: flex-end;
    gap: 4mm;
    margin-bottom: 2mm;
    font-family: var(--p-font-serif);
  }

  .pd-form-field {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  .pd-form-field-label {
    font-size: 8pt;
    font-weight: 600;
    color: var(--p-ink-2);
    text-transform: uppercase;
    letter-spacing: 0.03em;
    margin-bottom: 0.8mm;
  }

  .pd-form-field-line {
    min-height: 6.5mm;
    border-bottom: 0.35pt solid var(--p-hair);
    font-size: 9.5pt;
    font-weight: 600;
    color: var(--p-ink);
    padding: 0 1mm 0.5mm 1mm;
    display: flex;
    align-items: flex-end;
  }

  .pd-checkbox-square {
    width: 3.8mm;
    height: 3.8mm;
    border: 0.5pt solid var(--p-rule);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-right: 1.5mm;
    font-size: 7pt;
    font-weight: 700;
    vertical-align: middle;
  }

  @media print {
    *, *::before, *::after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    body {
      background: #ffffff !important;
      color: #111111 !important;
      margin: 0 !important;
      padding: 0 !important;
    }

    .pd-no-print,
    .no-print,
    .pd-seal-circle {
      display: none !important;
    }

    .pd-page {
      box-shadow: none !important;
      padding: 0 !important;
      margin: 0 !important;
      max-width: 100% !important;
      width: 100% !important;
    }
  }
`;

/**
 * Renders the Full Letterhead Header with optional logo and double rule
 */
export function renderFullHeader(school: SchoolInfo | null, options: HeaderOptions = {}): string {
  const name = school?.name || "Academic Institution";
  const address = school?.address || "";
  const phone = school?.phone || "";
  const email = school?.email || "";
  const website = school?.website || "";
  const logoUrl = school?.logo_url || "";
  const estd = options.estd || school?.estd || "";
  const code = options.code || school?.school_code || school?.eiin || "";

  const metaParts: string[] = [];
  if (estd) metaParts.push(`ESTD: ${escapeHtml(estd)}`);
  if (code) metaParts.push(`EIIN / Code: ${escapeHtml(code)}`);

  const contactParts: string[] = [];
  if (phone) contactParts.push(`Tel: ${escapeHtml(phone)}`);
  if (email) contactParts.push(`Email: ${escapeHtml(email)}`);
  if (website) contactParts.push(`Web: ${escapeHtml(website)}`);

  return `
    <div class="pd-header-full">
      <div class="pd-header-logo-box">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="pd-header-logo" />` : ""}
      </div>
      <div class="pd-header-center">
        ${options.showGovLine && school?.government_text ? `<div class="pd-header-gov">${escapeHtml(school.government_text)}</div>` : ""}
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

  if (options.centered) {
    return `
    <div class="pd-header-compact pd-header-centered" style="${borderStyle}">
      <div style="display: flex; align-items: center; justify-content: center; gap: 3.5mm; width: 100%;">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="pd-header-compact-logo" />` : ""}
        <div class="pd-header-compact-info" style="${logoUrl ? 'text-align: left;' : 'text-align: center;'}">
          <h2>${escapeHtml(name)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
      </div>
      ${options.rightSlotHtml ? `<div>${options.rightSlotHtml}</div>` : ""}
    </div>
  `;
  }

  return `
    <div class="pd-header-compact" style="${borderStyle}">
      <div class="pd-header-compact-left">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="pd-header-compact-logo" />` : ""}
        <div class="pd-header-compact-info">
          <h2>${escapeHtml(name)}</h2>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
      </div>
      ${options.rightSlotHtml ? `<div>${options.rightSlotHtml}</div>` : ""}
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

export interface DocTitleOptions {
  hideAccent?: boolean;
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

export interface SignatureBlocksOptions {
  justify?: "space-between" | "flex-end" | "center" | "flex-start";
}

/**
 * Renders Signature Blocks with 45mm line, 20mm blank space, and optional seal circle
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
export function renderDocFooter(options: FooterOptions = {}): string {
  const docNo = options.docNo || "Official Computer-Generated Document";
  const timestamp = options.timestamp || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const pageText = options.pageText || "Page 1 of 1";
  const website = options.website || "Valid without physical signature";

  const leftPart = options.hideDocNo ? "" : `${escapeHtml(docNo)} &bull; ${escapeHtml(timestamp)}`;
  const centerPart = options.hidePageText ? "" : escapeHtml(pageText);
  const rightPart = options.hideWebsite ? "" : escapeHtml(website);

  return `
    <div class="pd-footer">
      <div>${leftPart}</div>
      <div>${centerPart}</div>
      <div>${rightPart}</div>
    </div>
  `;
}

/**
 * Generates a clean, crisp, scannable SVG QR Code for security verification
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
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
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

/**
 * Converts a date string (YYYY-MM-DD or ISO) into English words
 * e.g., "2012-03-05" -> "Fifth of March, Two Thousand Twelve"
 */
export function dateInWords(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = d.getDate();
    const year = d.getFullYear();
    const months = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];
    const month = months[d.getMonth()];

    const ordinals: Record<number, string> = {
      1: "First", 2: "Second", 3: "Third", 4: "Fourth", 5: "Fifth",
      6: "Sixth", 7: "Seventh", 8: "Eighth", 9: "Ninth", 10: "Tenth",
      11: "Eleventh", 12: "Twelfth", 13: "Thirteenth", 14: "Fourteenth", 15: "Fifteenth",
      16: "Sixteenth", 17: "Seventeenth", 18: "Eighteenth", 19: "Nineteenth", 20: "Twentieth",
      21: "Twenty-First", 22: "Twenty-Second", 23: "Twenty-Third", 24: "Twenty-Fourth", 25: "Twenty-Fifth",
      26: "Twenty-Sixth", 27: "Twenty-Seventh", 28: "Twenty-Eighth", 29: "Twenty-Ninth", 30: "Thirtieth",
      31: "Thirty-First"
    };

    const dayWord = ordinals[day] || `${day}th`;

    function numberToWords(n: number): string {
      const units = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
        "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
      const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
      if (n === 0) return "Zero";
      if (n < 20) return units[n];
      if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? "-" + units[n % 10] : "");
      if (n < 1000) return units[Math.floor(n / 100)] + " Hundred" + (n % 100 !== 0 ? " " + numberToWords(n % 100) : "");
      if (n < 1000000) return numberToWords(Math.floor(n / 1000)) + " Thousand" + (n % 1000 !== 0 ? " " + numberToWords(n % 1000) : "");
      return String(n);
    }

    const yearWord = numberToWords(year);
    return `${dayWord} of ${month}, ${yearWord}`;
  } catch {
    return dateStr;
  }
}

/* ==========================================================================
   3.1 Testimonial & Character Certificate
   ========================================================================== */
export interface TestimonialData {
  serialNo?: string;
  date?: string;
  studentName: string;
  fatherName?: string;
  motherName?: string;
  address?: string;
  roll: string;
  studentId?: string;
  className: string;
  sectionName?: string;
  academicYear?: string;
  dateOfBirth?: string;
  characterConduct?: string;
  remarks?: string;
}

export function generateTestimonialHtml(data: TestimonialData, school: SchoolInfo | null): string {
  const serialNo = data.serialNo || `TEST-${new Date().getFullYear()}-${data.roll.padStart(4, "0")}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const headerHtml = renderFullHeader(school, { hideRule: true });
  const metaHtml = renderMetaRow({
    serialNo,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TESTIMONIAL & CHARACTER CERTIFICATE", undefined, { hideAccent: true });
  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Certificate");
  const sigHtml = renderSignatureBlocks([
    { title: "Head Teacher / Principal", showSealCircle: true },
  ], { justify: "flex-end" });

  const body = `
    <div style="padding: 2mm 4mm;">
      ${headerHtml}
      ${metaHtml}
      ${titleHtml}

      <div style="font-family: var(--p-font-serif); font-size: 12pt; line-height: 1.85; margin: 8mm 0 14mm 0; text-align: justify; color: var(--p-ink);">
        <p style="margin-bottom: 5mm;">
          This is to solemnly certify that <strong style="font-weight: 700; color: var(--p-ink); font-size: 13pt;">${escapeHtml(data.studentName)}</strong>,
          son / daughter of <strong>${escapeHtml(data.fatherName || "—")}</strong> and <strong>${escapeHtml(data.motherName || "—")}</strong>,
          residing at <strong>${escapeHtml(data.address || "—")}</strong>, bearing Class Roll No. <strong class="pd-mono">${escapeHtml(data.roll)}</strong>
          ${data.studentId ? `and Student ID: <strong class="pd-mono">${escapeHtml(data.studentId)}</strong>` : ""},
          was a bona fide and regular student of Class <strong>${escapeHtml(data.className)}</strong>${data.sectionName ? ` (Section: ${escapeHtml(data.sectionName)})` : ""}
          at this institution during the Academic Session <strong>${escapeHtml(yearStr)}</strong>.
        </p>

        ${data.dateOfBirth ? `
          <p style="margin-bottom: 5mm;">
            According to the institutional permanent admission register, his / her recorded date of birth is
            <strong class="pd-mono">${escapeHtml(data.dateOfBirth)}</strong>
            (in words: <em>${dateInWords(data.dateOfBirth)}</em>).
          </p>
        ` : ""}

        <p style="margin-bottom: 5mm;">
          During his / her tenure of study at this institution, his / her moral conduct, academic aptitude, and discipline have been
          <strong>${escapeHtml(data.characterConduct || "exemplary, disciplined, and commendable")}</strong>.
          To the best of our official knowledge and records, he / she did not participate in any activities subversive of institutional discipline or the state.
        </p>

        <p>
          I wish him / her continued happiness, prosperity, and outstanding success in all future educational pursuits and career endeavors.
        </p>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 14mm; margin-bottom: 4mm;">
        <div>
          ${qrHtml}
        </div>
        <div style="flex: 1; max-width: 130mm;">
          ${sigHtml}
        </div>
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Testimonial_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   3.2 Transfer Certificate (TC)
   ========================================================================== */
export interface TransferCertificateData {
  bookNo?: string;
  serialNo?: string;
  admissionNo?: string;
  date?: string;
  studentName: string;
  fatherName?: string;
  motherName?: string;
  dateOfBirth?: string;
  studentId?: string;
  roll: string;
  admissionDate?: string;
  admissionClass?: string;
  lastClass: string;
  sectionName?: string;
  academicYear?: string;
  lastExamResult?: string;
  duesCleared?: boolean | string;
  characterConduct?: string;
  applicationDate?: string;
  issueDate?: string;
  reasonForLeaving?: string;
}

export function generateTransferCertificateHtml(data: TransferCertificateData, school: SchoolInfo | null): string {
  const serialNo = data.serialNo || `TC-${new Date().getFullYear()}-${data.roll.padStart(4, "0")}`;
  const dateStr = data.date || data.issueDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const bookNo = data.bookNo || `BK-${new Date().getFullYear()}`;
  const admissionNo = data.admissionNo || data.studentId || `ADM-${data.roll}`;
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const rows = [
    { label: "1. Name of Student", value: data.studentName },
    { label: "2. Father / Guardian's Name", value: data.fatherName || "—" },
    { label: "3. Mother's Name", value: data.motherName || "—" },
    {
      label: "4. Date of Birth",
      value: data.dateOfBirth
        ? `${data.dateOfBirth} (in words: ${dateInWords(data.dateOfBirth)})`
        : "—",
    },
    { label: "5. Student ID / Registration No.", value: data.studentId || data.roll },
    { label: "6. Date of Admission & Initial Class", value: `${data.admissionDate || "At Entry"} • Class: ${data.admissionClass || data.lastClass}` },
    { label: "7. Class in Which Student Last Studied", value: `Class ${data.lastClass}${data.sectionName ? ` (Section ${data.sectionName})` : ""} • Roll: ${data.roll}` },
    { label: "8. Academic Session / Year", value: yearStr },
    { label: "9. Academic Evaluation / Result", value: data.lastExamResult || "Passed & Qualified for Higher Academic Advancement" },
    { label: "10. Institutional Dues & Fee Status", value: data.duesCleared === false ? "Outstanding Dues Present" : "All Institutional Dues & Fees Cleared to Date" },
    { label: "11. General Conduct and Moral Character", value: data.characterConduct || "Good and Commendable" },
    { label: "12. Date of Application for Certificate", value: data.applicationDate || dateStr },
    { label: "13. Date of Certificate Issuance", value: dateStr },
    { label: "14. Reason for Leaving Institution", value: data.reasonForLeaving || "Guardian's Request / Change of Residence" },
  ];

  const tableRowsHtml = rows.map((r) => `
    <tr>
      <td style="width: 70mm; background-color: var(--p-fill); font-size: 8.5pt; font-weight: 600; text-transform: uppercase; color: var(--p-ink-2); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.label)}</td>
      <td style="font-size: 9.5pt; font-weight: 600; color: var(--p-ink); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.value)}</td>
    </tr>
  `).join("");

  const headerHtml = renderFullHeader(school);
  const metaHtml = renderMetaRow({
    serialNo: `Certificate No: ${serialNo}`,
    leftExtra: `<span style="margin-left: 3mm; font-size: 8.5pt; color: var(--p-ink-2);">Book No: <strong>${escapeHtml(bookNo)}</strong> • Adm No: <strong>${escapeHtml(admissionNo)}</strong></span>`,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TRANSFER CERTIFICATE", "Official Record of Institutional Clearance & Release");
  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Certificate");
  const sigHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Accountant / Bursar" },
    { title: "Head Teacher / Principal", showSealCircle: true },
  ]);
  const footerHtml = renderDocFooter({
    docNo: `Transfer Certificate #${serialNo}`,
    website: school?.website || "Official Institutional Permanent Record",
  });

  const body = `
    <div style="padding: 2mm 4mm;">
      ${headerHtml}
      ${metaHtml}
      ${titleHtml}

      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 4mm;">
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      <div style="border-left: 2pt solid var(--p-accent); padding: 1.5mm 3.5mm; margin-bottom: 5mm; font-family: var(--p-font-serif); font-size: 9pt; color: var(--p-ink-2);">
        <strong>Declaration:</strong> Certified that the above particulars are in accordance with the records of the institution's permanent admission and examination registers.
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10mm; margin-bottom: 3mm;">
        <div>
          ${qrHtml}
        </div>
        <div style="flex: 1; max-width: 150mm;">
          ${sigHtml}
        </div>
      </div>

      ${footerHtml}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Transfer_Certificate_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   3.4 Examination Admit Card (A5 Landscape / 2 per A4)
   ========================================================================== */
export interface ExamScheduleItem {
  date: string;
  day?: string;
  subject: string;
  subjectCode?: string;
  time: string;
  room?: string;
}

export interface AdmitCardData {
  serialNo?: string;
  examName: string;
  academicYear?: string;
  studentName: string;
  fatherName?: string;
  className: string;
  sectionName?: string;
  roll: string;
  studentId?: string;
  hallOrCenter?: string;
  studentPhotoUrl?: string;
  schedule: ExamScheduleItem[];
  instructions?: string[];
}

export function renderSingleAdmitCardHtml(data: AdmitCardData, school: SchoolInfo | null): string {
  const serialNo = data.serialNo || `ADM-${data.roll.padStart(4, "0")}`;
  const headerHtml = renderCompactHeader(school, {
    rightSlotHtml: `<div style="text-align: right; font-size: 8pt; font-family: var(--p-font-serif);">
      <span>Serial:</span> <strong class="pd-mono" style="font-size: 9pt;">${escapeHtml(serialNo)}</strong>
    </div>`,
  });

  const scheduleRows = (data.schedule && data.schedule.length > 0)
    ? data.schedule.map((item) => `
        <tr>
          <td class="pd-mono">${escapeHtml(item.date)}</td>
          <td>${escapeHtml(item.day || "")}</td>
          <td style="font-weight: 600;">${escapeHtml(item.subject)}</td>
          <td class="pd-mono">${escapeHtml(item.subjectCode || "—")}</td>
          <td class="pd-mono">${escapeHtml(item.time)}</td>
          <td>${escapeHtml(item.room || data.hallOrCenter || "Main Hall")}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="6" class="pd-text-center" style="color: var(--p-ink-3);">Examination schedule will be notified on the notice board.</td></tr>`;

  const instructions = data.instructions && data.instructions.length > 0
    ? data.instructions
    : [
        "Candidates must present this admit card for entrance to each examination session.",
        "Candidates must be seated in their designated hall at least 30 minutes before commencement.",
        "Mobile phones, electronic watches, digital devices, and loose papers are strictly forbidden.",
        "Any candidate found adopting unfair means will be subject to immediate disciplinary expulsion.",
      ];

  const instructionsHtml = instructions.map((ins, i) => `<div>${i + 1}. ${escapeHtml(ins)}</div>`).join("");

  return `
    <div class="pd-admit-card">
      ${headerHtml}

      <div style="text-align: center; margin-bottom: 2.5mm; border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 1.5mm;">
        <span style="font-family: var(--p-font-serif); font-size: 13pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">Examination Admit Card</span>
        <div style="font-family: var(--p-font-serif); font-size: 9.5pt; font-weight: 600; color: var(--p-accent); margin-top: 0.5mm;">
          ${escapeHtml(data.examName)} ${data.academicYear ? `• Session ${escapeHtml(data.academicYear)}` : ""}
        </div>
      </div>

      <div style="display: flex; gap: 4mm; margin-bottom: 3mm;">
        <div style="flex: 1;">
          <div class="pd-info-grid pd-info-grid-2" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 2mm 3mm; border-radius: 2px;">
            <div class="pd-info-item">
              <span class="pd-info-label">Candidate Name</span>
              <span class="pd-info-value" style="font-size: 10.5pt;">${escapeHtml(data.studentName)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Father's Name</span>
              <span class="pd-info-value">${escapeHtml(data.fatherName || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Class & Section</span>
              <span class="pd-info-value">${escapeHtml(data.className)}${data.sectionName ? ` (${escapeHtml(data.sectionName)})` : ""}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Roll Number</span>
              <span class="pd-info-value pd-mono" style="font-size: 11pt; font-weight: 700; color: var(--p-accent);">${escapeHtml(data.roll)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Student ID</span>
              <span class="pd-info-value pd-mono">${escapeHtml(data.studentId || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Exam Center / Hall</span>
              <span class="pd-info-value">${escapeHtml(data.hallOrCenter || "Main Academic Campus")}</span>
            </div>
          </div>
        </div>

        <div style="width: 32mm; display: flex; flex-direction: column; align-items: center; flex-shrink: 0;">
          <div class="pd-admit-photo-box">
            ${data.studentPhotoUrl ? `<img src="${escapeHtml(data.studentPhotoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `<span>Affix Photo</span>`}
          </div>
          <div class="pd-admit-sig-box">
            <span>Candidate's Signature</span>
          </div>
        </div>
      </div>

      <table class="pd-table" style="font-size: 8.5pt; margin-bottom: 2.5mm;">
        <thead>
          <tr>
            <th style="width: 22mm;">Date</th>
            <th style="width: 20mm;">Day</th>
            <th>Subject</th>
            <th style="width: 18mm;">Code</th>
            <th style="width: 28mm;">Time</th>
            <th style="width: 22mm;">Room / Hall</th>
          </tr>
        </thead>
        <tbody>
          ${scheduleRows}
        </tbody>
      </table>

      <div style="border: 0.5pt solid var(--p-hair); background: #fafafa; padding: 1.5mm 2.5mm; font-family: var(--p-font-serif); font-size: 7.5pt; color: var(--p-ink-2); line-height: 1.35; margin-bottom: 2.5mm;">
        <strong style="text-transform: uppercase; color: var(--p-ink); display: block; margin-bottom: 0.5mm;">Candidate Rules:</strong>
        ${instructionsHtml}
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end;">
        <div>
          ${renderQrSvg(serialNo, "Verify Admit Card")}
        </div>
        <div style="flex: 1; max-width: 110mm;">
          ${renderSignatureBlocks([
            { title: "Controller of Examinations" },
            { title: "Head Teacher / Principal", showSealCircle: true },
          ])}
        </div>
      </div>
    </div>
  `;
}

export function generateAdmitCardHtml(data: AdmitCardData, school: SchoolInfo | null): string {
  const cardHtml = renderSingleAdmitCardHtml(data, school);

  return wrapInPrintHtml({
    title: `Admit_Card_${data.studentName}_${data.roll}`,
    body: cardHtml,
    orientation: "a5l",
  });
}

export function generateBulkAdmitCardsHtml(cards: AdmitCardData[], school: SchoolInfo | null): string {
  if (!cards || cards.length === 0) return "";

  // Pair cards 2-by-2 on A4 portrait pages with perforation divider
  const pages: string[] = [];
  for (let i = 0; i < cards.length; i += 2) {
    const card1 = renderSingleAdmitCardHtml(cards[i], school);
    const card2 = cards[i + 1] ? renderSingleAdmitCardHtml(cards[i + 1], school) : "";

    pages.push(`
      <div class="pd-page" style="page-break-after: always; padding: 2mm 0;">
        ${card1}
        ${card2 ? `
          <div class="pd-cut-divider" style="margin: 4mm 0;">
            <div class="pd-cut-line"></div>
            <div class="pd-cut-badge">✂ <span>Cut Along Perforation Line</span></div>
          </div>
          ${card2}
        ` : ""}
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_Admit_Cards_${cards[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
  });
}

/* ==========================================================================
   3.5 Student Identity Card (CR80: 85.6mm × 54mm)
   ========================================================================== */
export interface StudentIdCardData {
  id: string;
  studentId?: string;
  name: string;
  roll: string;
  className: string;
  sectionName?: string;
  bloodGroup?: string;
  emergencyPhone?: string;
  guardianName?: string;
  address?: string;
  photoUrl?: string;
  academicYear?: string;
}

export function renderSingleIdCardFrontHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolName = school?.name || "ACADEMIC INSTITUTION";
  const logoUrl = school?.logo_url;
  const yearStr = student.academicYear || String(new Date().getFullYear());

  return `
    <div class="pd-id-card">
      <div class="pd-id-stripe"></div>
      <div style="padding: 2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between;">
        <!-- Card Header -->
        <div style="display: flex; align-items: center; gap: 2mm; border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 1.2mm;">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 8mm; height: 8mm; object-fit: contain;" />` : ""}
          <div style="flex: 1; text-align: center; min-width: 0;">
            <h3 style="font-family: var(--p-font-serif); font-size: 7.5pt; font-weight: 700; color: var(--p-ink); margin: 0; text-transform: uppercase; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(schoolName)}
            </h3>
            <div style="font-size: 6pt; font-weight: 600; color: var(--p-accent); letter-spacing: 0.4px; text-transform: uppercase;">
              Student Identity Card
            </div>
          </div>
        </div>

        <!-- Photo & Info Body -->
        <div style="display: flex; gap: 2.5mm; align-items: flex-start; margin: 1mm 0;">
          <div class="pd-id-photo">
            ${student.photoUrl ? `<img src="${escapeHtml(student.photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Photo`}
          </div>

          <div style="flex: 1; min-width: 0; font-family: var(--p-font-serif); font-size: 7pt; line-height: 1.35;">
            <div style="font-size: 8.5pt; font-weight: 700; color: var(--p-ink); margin-bottom: 0.8mm; line-height: 1.2; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(student.name)}
            </div>
            <div style="display: grid; grid-template-columns: 14mm 1fr; gap: 0.5mm 1mm;">
              <span style="color: var(--p-ink-2); font-weight: 500;">Class:</span>
              <strong style="color: var(--p-ink);">${escapeHtml(student.className)}${student.sectionName ? ` (${escapeHtml(student.sectionName)})` : ""}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Roll No:</span>
              <strong class="pd-mono" style="color: var(--p-accent);">${escapeHtml(student.roll)}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Student ID:</span>
              <strong class="pd-mono">${escapeHtml(student.studentId || student.roll)}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Blood Grp:</span>
              <strong>${escapeHtml(student.bloodGroup || "—")}</strong>
            </div>
          </div>
        </div>

        <!-- Card Bottom -->
        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.25pt solid var(--p-hair); padding-top: 1mm;">
          <span style="font-size: 6.5pt; color: var(--p-ink-2); font-weight: 600;">Session: ${escapeHtml(yearStr)}</span>
          <div style="text-align: center;">
            <div style="width: 20mm; border-top: 0.35pt solid var(--p-rule); margin-bottom: 0.5mm;"></div>
            <span style="font-size: 6pt; color: var(--p-ink); font-weight: 600;">Principal</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderSingleIdCardBackHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolAddress = school?.address || "Institution Campus Address";
  const schoolPhone = school?.phone || "";

  return `
    <div class="pd-id-card">
      <div style="padding: 3mm; height: 100%; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
        <div style="font-family: var(--p-font-serif); font-size: 7pt; line-height: 1.35;">
          <div style="font-weight: 700; text-transform: uppercase; font-size: 7.5pt; color: var(--p-accent); border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 1mm; margin-bottom: 1.5mm;">
            Emergency Contact Information
          </div>
          <div style="display: grid; grid-template-columns: 20mm 1fr; gap: 1mm;">
            <span style="color: var(--p-ink-2); font-weight: 500;">Guardian:</span>
            <strong style="color: var(--p-ink);">${escapeHtml(student.guardianName || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Emergency Tel:</span>
            <strong class="pd-mono" style="color: var(--p-ink);">${escapeHtml(student.emergencyPhone || schoolPhone || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Address:</span>
            <span style="color: var(--p-ink);">${escapeHtml(student.address || "—")}</span>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.35pt solid var(--p-hair); padding-top: 1.5mm;">
          <div style="flex: 1; padding-right: 2mm; font-size: 6pt; color: var(--p-ink-3); line-height: 1.25;">
            <strong>Notice:</strong> This identity card is institutional property. If found, please return to:
            <div style="color: var(--p-ink-2); font-weight: 600; margin-top: 0.5mm;">${escapeHtml(schoolAddress)} ${schoolPhone ? `• Tel: ${escapeHtml(schoolPhone)}` : ""}</div>
          </div>
          <div>
            ${renderQrSvg(student.studentId || student.id, "ID Verification")}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateStudentIdCardHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const frontHtml = renderSingleIdCardFrontHtml(student, school);
  const backHtml = renderSingleIdCardBackHtml(student, school);

  const body = `
    <div style="display: flex; flex-direction: column; gap: 8mm; align-items: center; justify-content: center; min-height: 100vh; padding: 10mm;">
      <div>
        <div style="font-family: var(--p-font-serif); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 2mm; text-align: center;">Front Side</div>
        ${frontHtml}
      </div>
      <div>
        <div style="font-family: var(--p-font-serif); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 2mm; text-align: center;">Back Side</div>
        ${backHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `ID_Card_${student.name}_${student.roll}`,
    body,
    orientation: "portrait",
  });
}

export function generateBulkIdCardsHtml(students: StudentIdCardData[], school: SchoolInfo | null): string {
  if (!students || students.length === 0) return "";

  // 8 cards per A4 page (2 columns x 4 rows)
  const pages: string[] = [];
  for (let i = 0; i < students.length; i += 8) {
    const batch = students.slice(i, i + 8);
    const frontCards = batch.map((s) => renderSingleIdCardFrontHtml(s, school)).join("");

    pages.push(`
      <div class="pd-page" style="page-break-after: always; padding: 6mm 0;">
        <div style="font-family: var(--p-font-serif); font-size: 8pt; font-weight: 600; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3mm;">
          CR80 Printable Identity Sheet — Sheet ${Math.floor(i / 8) + 1}
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_ID_Cards_${students[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
  });
}

/* ==========================================================================
   3.10 Student Admission / Application Form
   ========================================================================== */
export interface AdmissionFormData {
  formNo?: string;
  applicationDate?: string;
  seekingClass?: string;
  studentName?: string;
  gender?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  religion?: string;
  nationality?: string;
  birthRegNo?: string;
  fatherName?: string;
  fatherPhone?: string;
  fatherOccupation?: string;
  motherName?: string;
  motherPhone?: string;
  motherOccupation?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  presentAddress?: string;
  permanentAddress?: string;
  emergencyContact?: string;
  previousSchool?: string;
  previousClass?: string;
  previousGpa?: string;
  photoUrl?: string;
}

export function generateAdmissionFormHtml(data: AdmissionFormData | null, school: SchoolInfo | null): string {
  const formNo = data?.formNo || `ADM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const dateStr = data?.applicationDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const headerHtml = renderFullHeader(school);

  const body = `
    <div style="padding: 1mm 3mm;">
      ${headerHtml}

      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3mm;">
        <div style="flex: 1;">
          <h2 class="pd-doc-title" style="font-size: 14pt; text-align: left;">APPLICATION FOR ADMISSION</h2>
          <div style="font-family: var(--p-font-serif); font-size: 8.5pt; color: var(--p-ink-2); margin-top: 1mm;">
            Academic Session: <strong>${new Date().getFullYear()}</strong> • Please write in English BLOCK LETTERS clearly.
          </div>
          <div style="display: flex; gap: 4mm; margin-top: 2.5mm; font-family: var(--p-font-serif); font-size: 8.5pt;">
            <div><span>Form No:</span> <strong class="pd-mono">${escapeHtml(formNo)}</strong></div>
            <div><span>Date:</span> <strong>${escapeHtml(dateStr)}</strong></div>
            <div><span>Admission to Class:</span> <strong style="color: var(--p-accent);">${escapeHtml(data?.seekingClass || "__________")}</strong></div>
          </div>
        </div>

        <div style="width: 32mm; height: 38mm; border: 0.5pt solid var(--p-hair); background: #fafafa; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 7.5pt; color: var(--p-ink-3); padding: 2mm; flex-shrink: 0;">
          ${data?.photoUrl ? `<img src="${escapeHtml(data.photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Affix Passport Size Photograph Here`}
        </div>
      </div>

      <!-- 1. Candidate's Information -->
      <div class="pd-form-section-banner">1. Candidate Information</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 2;">
          <span class="pd-form-field-label">Full Name of Student</span>
          <div class="pd-form-field-line">${escapeHtml(data?.studentName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Date of Birth (DD / MM / YYYY)</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.dateOfBirth || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Gender</span>
          <div class="pd-form-field-line">
            <span class="pd-checkbox-square">${data?.gender?.toLowerCase() === "male" ? "✓" : ""}</span> Male &nbsp;&nbsp;&nbsp;
            <span class="pd-checkbox-square">${data?.gender?.toLowerCase() === "female" ? "✓" : ""}</span> Female &nbsp;&nbsp;&nbsp;
            <span class="pd-checkbox-square">${data?.gender && !["male", "female"].includes(data.gender.toLowerCase()) ? "✓" : ""}</span> Other
          </div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Blood Group</span>
          <div class="pd-form-field-line">${escapeHtml(data?.bloodGroup || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Religion / Nationality</span>
          <div class="pd-form-field-line">${escapeHtml(data?.religion || "Islam")} • ${escapeHtml(data?.nationality || "Bangladeshi")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Birth Registration No.</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.birthRegNo || "")}</div>
        </div>
      </div>

      <!-- 2. Parents / Guardian Information -->
      <div class="pd-form-section-banner">2. Parents & Guardian Particulars</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Father's Name</span>
          <div class="pd-form-field-line">${escapeHtml(data?.fatherName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Occupation</span>
          <div class="pd-form-field-line">${escapeHtml(data?.fatherOccupation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Father's Mobile No.</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.fatherPhone || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Mother's Name</span>
          <div class="pd-form-field-line">${escapeHtml(data?.motherName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Occupation</span>
          <div class="pd-form-field-line">${escapeHtml(data?.motherOccupation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Mother's Mobile No.</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.motherPhone || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Legal Guardian (If other than parents)</span>
          <div class="pd-form-field-line">${escapeHtml(data?.guardianName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Relationship</span>
          <div class="pd-form-field-line">${escapeHtml(data?.guardianRelation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Guardian Mobile No.</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.guardianPhone || "")}</div>
        </div>
      </div>

      <!-- 3. Address & Contact Details -->
      <div class="pd-form-section-banner">3. Address & Emergency Contact Details</div>
      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Present Residential Address</span>
          <div class="pd-form-field-line">${escapeHtml(data?.presentAddress || data?.permanentAddress || "")}</div>
        </div>
      </div>
      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Permanent Home Address</span>
          <div class="pd-form-field-line">${escapeHtml(data?.permanentAddress || "")}</div>
        </div>
      </div>

      <!-- 4. Previous Academic Background -->
      <div class="pd-form-section-banner">4. Previous Academic Record</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 2;">
          <span class="pd-form-field-label">Previous School / Institution Attended</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousSchool || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Last Class Passed</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousClass || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">GPA / Marks</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.previousGpa || "")}</div>
        </div>
      </div>

      <!-- 5. Declaration & Signatures -->
      <div class="pd-form-section-banner">5. Declaration & Undertaking</div>
      <div style="font-family: var(--p-font-serif); font-size: 8pt; color: var(--p-ink-2); line-height: 1.4; margin-bottom: 6mm;">
        I solemnly affirm that the information provided in this admission form is complete, accurate, and truthful to the best of my knowledge.
        If admitted, the student and guardians pledge to strictly conform to all disciplinary standards, code of conduct, and fee payment regulations of the institution.
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 6mm;">
        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Applicant's Signature</div>
            <div class="pd-sig-sub">Date: ____________</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Guardian's Signature</div>
            <div class="pd-sig-sub">Date: ____________</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Principal Approval</div>
            <div class="pd-sig-sub">Signature & Date</div>
          </div>
        </div>
      </div>

      ${renderDocFooter({
        docNo: `Admission Application Form #${formNo}`,
        website: school?.website || "Official Institutional Admission Office",
      })}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Admission_Form_${formNo}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   3.12 Certificate of Merit & Excellence (Honor Certificate)
   ========================================================================== */
export interface HonorCertificateData {
  serialNo?: string;
  date?: string;
  studentName: string;
  className: string;
  sectionName?: string;
  roll?: string;
  studentId?: string;
  academicYear?: string;
  title?: string;
  achievement: string;
  eventOrCategory?: string;
}

export function generateHonorCertificateHtml(data: HonorCertificateData, school: SchoolInfo | null): string {
  const serialNo = data.serialNo || `MERIT-${new Date().getFullYear()}-${(data.roll || "01").padStart(4, "0")}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());
  const schoolName = school?.name || "ACADEMIC INSTITUTION";
  const logoUrl = school?.logo_url;

  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Award");

  const body = `
    <div class="pd-cert-frame">
      <div class="pd-cert-inner-frame">
        <!-- Top Institutional Brand -->
        <div>
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 22mm; height: 22mm; object-fit: contain; margin: 0 auto 2mm auto; display: block;" />` : ""}
          <h1 style="font-family: var(--p-font-serif); font-size: 18pt; font-weight: 700; color: var(--p-ink); text-transform: uppercase; letter-spacing: 0.5px; margin: 0;">
            ${escapeHtml(schoolName)}
          </h1>
          <div style="font-family: var(--p-font-serif); font-size: 9pt; color: var(--p-ink-3); margin-top: 1mm;">
            ${escapeHtml(school?.address || "")}
          </div>
        </div>

        <!-- Center Award Declaration -->
        <div style="margin: 6mm 0;">
          <h2 style="font-family: var(--p-font-serif); font-size: 26pt; font-weight: 700; color: var(--p-ink); text-transform: uppercase; letter-spacing: 1.5px; margin: 0;">
            ${escapeHtml(data.title || "Certificate of Merit & Excellence")}
          </h2>
          <div class="pd-title-accent" style="width: 35mm; height: 1.5mm; margin: 3mm auto 5mm auto;"></div>

          <p style="font-family: var(--p-font-serif); font-size: 12pt; color: var(--p-ink-2); margin-bottom: 3mm;">
            This certificate of distinction is proudly conferred upon
          </p>

          <div style="font-family: var(--p-font-serif); font-size: 26pt; font-weight: 700; color: var(--p-ink); margin-bottom: 2mm; letter-spacing: 0.5px;">
            ${escapeHtml(data.studentName)}
          </div>

          <div style="font-family: var(--p-font-serif); font-size: 11pt; font-weight: 600; color: var(--p-ink-2); margin-bottom: 5mm;">
            Class ${escapeHtml(data.className)}${data.sectionName ? ` • Section ${escapeHtml(data.sectionName)}` : ""}${data.roll ? ` • Roll No. ${escapeHtml(data.roll)}` : ""}
            ${data.studentId ? ` • Student ID: ${escapeHtml(data.studentId)}` : ""}
          </div>

          <p style="font-family: var(--p-font-serif); font-size: 12pt; color: var(--p-ink); max-width: 190mm; margin: 0 auto; line-height: 1.7;">
            ${escapeHtml(data.achievement || "In recognition of outstanding academic performance, exemplary dedication, and commendable conduct during the academic session.")}
          </p>
        </div>

        <!-- Bottom Signatures & QR Verification -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 0 10mm; margin-top: 6mm;">
            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 18mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Class Teacher</div>
                <div class="pd-sig-sub">Academic Evaluator</div>
              </div>
            </div>

            <div style="text-align: center;">
              ${qrHtml}
              <div style="font-family: var(--p-font-serif); font-size: 8pt; color: var(--p-ink-2); margin-top: 1mm;">
                Issued: <strong>${escapeHtml(dateStr)}</strong> • Session: <strong>${escapeHtml(yearStr)}</strong>
              </div>
            </div>

            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 18mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Head Teacher / Principal</div>
                <div class="pd-sig-sub">Institutional Authority</div>
              </div>
            </div>
          </div>

          <div style="text-align: center; font-size: 7.5pt; color: var(--p-ink-3); margin-top: 5mm; border-top: 0.25pt solid var(--p-hair); padding-top: 1.5mm;">
            Certificate Serial: <strong class="pd-mono">${escapeHtml(serialNo)}</strong> &bull; Authenticated & Recorded in Institutional Register
          </div>
        </div>
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Merit_Certificate_${data.studentName}_${data.roll || "Award"}`,
    body,
    orientation: "landscape",
  });
}

/* ==========================================================================
   3.9 Student Roster / Class List Report
   ========================================================================== */
export interface StudentRosterOptions {
  className: string;
  sectionName?: string;
  academicYear?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  students: any[];
  school: SchoolInfo | null;
}

export function generateStudentRosterHtml(options: StudentRosterOptions): string {
  const { className, sectionName, academicYear, students, school } = options;
  const yearStr = academicYear || String(new Date().getFullYear());
  const headerHtml = renderCompactHeader(school);
  const titleHtml = renderDocTitle("CLASS ROSTER & STUDENT REGISTER", `Class: ${className}${sectionName ? ` • Section: ${sectionName}` : ""} • Academic Session: ${yearStr} • Total Students: ${students.length}`);

  const rows = students.map((s, idx) => `
    <tr>
      <td class="pd-text-center pd-mono" style="width: 10mm;">${idx + 1}</td>
      <td class="pd-text-center pd-mono" style="width: 14mm; font-weight: 700; color: var(--p-accent);">${escapeHtml(s.roll || String(idx + 1))}</td>
      <td style="font-weight: 600; color: var(--p-ink);">${escapeHtml(s.name)}</td>
      <td class="pd-mono" style="width: 25mm;">${escapeHtml(s.student_id || s.roll || "—")}</td>
      <td style="width: 18mm;">${escapeHtml(s.gender || "—")}</td>
      <td class="pd-mono" style="width: 28mm;">${escapeHtml(s.phone || "—")}</td>
      <td>${escapeHtml(s.father_name || s.guardian_name || "—")}</td>
      <td style="width: 22mm;">${escapeHtml(s.group_name && s.group_name !== "None" ? s.group_name : "General")}</td>
    </tr>
  `).join("");

  const body = `
    <div style="padding: 2mm 3mm;">
      ${headerHtml}
      ${titleHtml}

      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 5mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 10mm;">#</th>
            <th class="pd-text-center" style="width: 14mm;">Roll</th>
            <th>Student Name</th>
            <th style="width: 25mm;">Student ID</th>
            <th style="width: 18mm;">Gender</th>
            <th style="width: 28mm;">Contact Phone</th>
            <th>Parent / Guardian</th>
            <th style="width: 22mm;">Stream</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="8" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No student records found.</td></tr>`}
        </tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="7" style="font-weight: 700; text-align: right;">Total Enrolled Candidates:</td>
            <td class="pd-mono" style="font-weight: 800; font-size: 10pt;">${students.length}</td>
          </tr>
        </tfoot>
      </table>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10mm;">
        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Prepared By</div>
            <div class="pd-sig-sub">Office Administrator</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Verified By</div>
            <div class="pd-sig-sub">Class Teacher</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Head Teacher / Principal</div>
            <div class="pd-sig-sub">Institutional Authority</div>
          </div>
        </div>
      </div>

      ${renderDocFooter({
        docNo: `Class Roster — Class ${className}${sectionName ? ` (${sectionName})` : ""}`,
        website: school?.website || "Official Institutional Academic Record",
      })}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Student_Roster_Class_${className}`,
    body,
    orientation: "portrait",
  });
}


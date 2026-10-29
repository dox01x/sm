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
/* ==========================================================================
   Institutional Print Document Design System (print-docs.css)
   Clean, Minimal, Authoritative Institutional Layout & Typography
   Prefix: .pd- (strictly namespaced to prevent any interference)
   ========================================================================== */

:root {
  /* Typography Families — Unified Source Sans 3 across all print materials */
  --p-font-serif: 'Source Sans 3', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --p-font-sans:  'Source Sans 3', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --p-font-mono:  'Source Sans 3', var(--font-geist-mono), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;

  --p-ink: #111111;     /* Main text & primary rules */
  --p-ink-2: #333333;   /* Secondary labels & metadata */
  --p-ink-3: #555555;   /* Footnotes, captions & tertiary text */
  --p-rule: #111111;    /* Primary structural lines */
  --p-hair: #666666;    /* Hairlines & inner table borders */
  --p-fill: #F2F2F2;    /* Table headers & section banner fills */
  --p-fill-2: #E6E6E6;  /* Inactive periods, breaks, weekends */
  --p-accent: #155E47;  /* Institutional dark green accent (~3-5% coverage) */
  --p-border: #D1D5DB;  /* Subtle card borders for screen preview */
}

/* Page configurations */
@page {
  size: A4 portrait;
  margin: 12mm 15mm 14mm;
}

@page landscape {
  size: A4 landscape;
  margin: 12mm;
}

@page a5l {
  size: 210mm 148.5mm;
  margin: 10mm;
}

/* Base print container — Unified Institutional Source Sans 3 */
.pd-page {
  font-family: var(--p-font-sans);
  font-variant-numeric: tabular-nums;
  color: var(--p-ink);
  background: #ffffff;
  font-size: 11pt;
  line-height: 1.45;
  box-sizing: border-box;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  margin: 0 auto;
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

/* Institutional Full Header (Letterhead) */
.pd-header-full {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 5mm;
  padding-bottom: 3mm;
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
  line-height: 1.25;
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
  margin-top: 1.5mm;
  line-height: 1.35;
}

.pd-header-contact-line {
  font-family: var(--p-font-serif);
  font-size: 8.5pt;
  color: var(--p-ink-3);
  margin-top: 0.8mm;
  line-height: 1.3;
}

/* Institutional signature double rule: 1pt rule + 2mm gap + 0.25pt rule */
.pd-double-rule {
  position: relative;
  width: 100%;
  margin-top: 2.5mm;
  margin-bottom: 4mm;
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

/* Compact Institutional Header (Receipts, Routines, Rosters) */
.pd-header-compact {
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  border-bottom: 1pt solid var(--p-rule);
  padding-bottom: 2mm;
  margin-bottom: 3.5mm;
  position: relative;
}

.pd-header-compact.pd-header-centered {
  justify-content: center;
  text-align: center;
}

.pd-header-compact-left {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3mm;
  width: 100%;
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

/* Meta Row (5mm below header) */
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

/* Document Title & Signature Accent Bar */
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

/* Structured Metadata Grid */
.pd-info-grid {
  display: grid;
  gap: 2mm 5mm;
  margin-bottom: 4mm;
  font-family: var(--p-font-serif);
  font-variant-numeric: tabular-nums;
}

.pd-info-grid-2 {
  grid-template-columns: repeat(2, 1fr);
}

.pd-info-grid-3 {
  grid-template-columns: repeat(3, 1fr);
}

.pd-info-grid-4 {
  grid-template-columns: repeat(4, 1fr);
}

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

/* Institutional Tables */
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

/* Inactive/Break cell background */
.pd-cell-inactive {
  background-color: var(--p-fill-2) !important;
  color: var(--p-ink-3);
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

/* Amount in words */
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

/* Financial Summary Box */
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

/* Signatures & Seal Section */
.pd-signatures {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  margin-top: 8mm;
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

/* Document Footer */
.pd-footer {
  display: none !important;
}

/* Cut Perforation Divider (Dual Copy: Student & Office) */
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

/* QR Code & Verification Block */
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

/* ==========================================================================
   Certificate Frames & Awards (Section 3.12)
   ========================================================================== */
.pd-cert-frame {
  border: 1.5pt solid var(--p-rule);
  padding: 3mm;
  box-sizing: border-box;
  background: #ffffff;
  min-height: 186mm;
  height: 186mm;
  display: flex;
  flex-direction: column;
}

.pd-cert-inner-frame {
  border: 0.75pt solid var(--p-accent);
  padding: 6mm 10mm;
  box-sizing: border-box;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: center;
}

/* ==========================================================================
   ID Card (CR80: 85.6mm × 54mm) (Section 3.5)
   ========================================================================== */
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

/* ==========================================================================
   Admit Card (A5 Landscape, 2 per A4) (Section 3.4)
   ========================================================================== */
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

/* ==========================================================================
   Admission Form (Section 3.10)
   ========================================================================== */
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
  margin-top: 2mm;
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

/* Print Media Query */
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

/**
 * Unified Institutional Print Engine — Core Layout & Primitives
 * Standardized components, layout builders, and CSS for high-fidelity physical printing.
 * Follows strict design guidelines: White paper, pure ink typography, precise mm/pt metrics,
 * signature lines, security verification metadata, and double rules.
 */

import { escapeHtml, sanitizeLogoUrl } from "@/lib/utils";
import QRCode from "qrcode";

export interface SchoolInfo {
  name?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  logo_url?: string | null;
  eiin?: string | null;
  school_code?: string | null;
  estd?: string | number | null;
  established_year?: string | number | null;
  principal_name?: string | null;
  current_academic_year?: string | null;
  government_text?: string | null;
}

export interface QrSvgOptions {
  sizeMm?: number;
  hideCodeText?: boolean;
}

export interface SignatureBlockDef {
  title: string;
  name?: string | null;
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
  website?: string | null;
  hideDocNo?: boolean;
  hidePageText?: boolean;
  hideWebsite?: boolean;
}

export interface WrapPrintHtmlOptions {
  title: string;
  body: string;
  orientation?: "portrait" | "landscape" | "a5l" | "pos";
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
  /* Institutional Typography Families */
  --p-font-sans: var(--font-sans-stack, "Google Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
  --p-font-mono: var(--p-font-sans);

  --p-paper: #ffffff;   /* Crisp white document paper */
  --p-ink: #111827;     /* Crisp charcoal primary ink */
  --p-ink-2: #334155;   /* Secondary labels & metadata */
  --p-ink-3: #475569;   /* Footnotes, captions & tertiary text */
  --p-rule: #1E293B;    /* Primary structural rules */
  --p-hair: #CBD5E1;    /* Thin 1px hairlines & inner table borders */
  --p-fill: #F8FAFC;    /* Subtle table header & banner fills */
  --p-fill-2: #F1F5F9;  /* Inactive periods, breaks, weekends */
  --p-accent: #3B49DF;  /* Deep Slate Indigo site primary accent */
  --p-danger: #B91C1C;  /* Semantic print danger ink */
  --p-border: #CBD5E1;  /* Clean paper preview borders */
}

*, *::before, *::after {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

html, body {
  font-family: var(--p-font-sans);
  color: var(--p-ink);
  background: var(--p-paper);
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

@page pos {
  size: 80mm auto;
  margin: 2mm;
}

/* Base print container — Unified Institutional Typography */
.pd-page {
  font-family: var(--p-font-sans);
  font-weight: 450;
  font-variant-numeric: tabular-nums;
  color: var(--p-ink);
  background: var(--p-paper);
  font-size: 11pt;
  line-height: 1.45;
  box-sizing: border-box;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  margin: 0 auto;
  position: relative;
}

.pd-watermark {
  position: absolute;
  top: 52%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 85mm;
  height: 85mm;
  opacity: 0.045;
  pointer-events: none;
  z-index: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  user-select: none;
}

.pd-watermark img,
.pd-watermark svg {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  filter: grayscale(100%);
}

.pd-doc-content {
  position: relative;
  z-index: 1;
}

.pd-sans {
  font-family: var(--p-font-sans);
}

.pd-serif {
  font-family: var(--p-font-sans);
}

.pd-mono,
.pd-num-mono {
  font-family: var(--p-font-mono);
  font-feature-settings: "tnum" 1;
  font-variant-numeric: tabular-nums;
}

.pd-num {
  font-family: var(--p-font-sans);
  font-feature-settings: "tnum" 1;
  font-variant-numeric: tabular-nums;
}

.receipt-root,
.salary-slip-root {
  --p-paper: #ffffff;
  --p-ink: #111827;
  --p-ink-2: #334155;
  --p-ink-3: #475569;
  --p-rule: #1E293B;
  --p-hair: #CBD5E1;
  --p-fill: #F8FAFC;
  --p-fill-2: #F1F5F9;
  --p-accent: #3B49DF;
  --p-danger: #B91C1C;
  --p-border: #CBD5E1;
}

.receipt-root,
.receipt-root *,
.salary-slip-root,
.salary-slip-root * {
  font-family: var(--p-font-sans);
}

/* Enforce tabular alignment for all numbers in print */
.pd-page td.pd-num,
.pd-page th.pd-num,
.pd-table td.pd-num,
.pd-table th.pd-num,
.pd-summary-box,
.pd-meta-row strong,
.pd-stat-num,
.pd-amount {
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
}

/* Institutional Full Header (Letterhead) */
.pd-header-full {
  display: block;
  text-align: center;
  margin-bottom: 0;
  padding-bottom: 0;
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
  width: 100%;
  text-align: center;
  padding: 0;
}

.pd-header-gov {
  font-family: var(--p-font-sans);
  font-size: 8.5pt;
  font-weight: 450;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--p-ink-2);
  margin-bottom: 1mm;
}

.pd-header-school-name {
  font-family: var(--p-font-sans);
  font-size: 18pt;
  font-weight: 700;
  font-variation-settings: "GRAD" 200;
  line-height: 1.15;
  color: var(--p-ink);
  text-transform: none;
  letter-spacing: -0.02em;
  margin: 0;
}

.pd-header-address-line {
  font-family: var(--p-font-sans);
  font-size: 10pt;
  font-weight: 520;
  color: var(--p-ink-2);
  margin-top: 1mm;
  line-height: 1.3;
}

.pd-header-meta-line {
  font-family: var(--p-font-sans);
  font-size: 9.5pt;
  font-weight: 520;
  color: var(--p-ink-2);
  margin-top: 0.6mm;
  line-height: 1.3;
}

.pd-header-contact-line {
  font-family: var(--p-font-sans);
  font-size: 9.5pt;
  font-weight: 520;
  color: var(--p-ink-2);
  margin-top: 0.6mm;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

/* Institutional header separator rule: single clean 1pt line */
.pd-double-rule {
  position: relative;
  width: 100%;
  border-top: 1pt solid var(--p-rule);
  margin-top: 2.2mm;
  margin-bottom: 3.5mm;
}

/* Compact Institutional Header (Receipts, Routines, Rosters) */
.pd-header-compact {
  display: block;
  text-align: center;
  border-bottom: 1pt solid var(--p-rule);
  padding-bottom: 2.2mm;
  margin-bottom: 3.5mm;
  position: relative;
}

.pd-header-compact.pd-header-centered {
  text-align: center;
}

.pd-header-compact-left {
  width: 100%;
  text-align: center;
}

.pd-header-compact-logo {
  width: 14mm;
  height: 14mm;
  object-fit: contain;
}

.pd-header-compact-info {
  width: 100%;
  text-align: center;
}

.pd-header-compact-info h2 {
  font-family: var(--p-font-sans);
  font-size: 18pt;
  font-weight: 700;
  font-variation-settings: "GRAD" 200;
  color: var(--p-ink);
  line-height: 1.15;
  margin: 0;
  text-transform: none;
  letter-spacing: -0.02em;
}

.pd-header-compact-info p,
.pd-header-compact-address {
  font-family: var(--p-font-sans);
  font-size: 10pt;
  font-weight: 520;
  color: var(--p-ink-2);
  margin: 1mm 0 0 0;
  line-height: 1.3;
}

.pd-header-compact-info p.pd-header-compact-meta,
.pd-header-compact-meta {
  font-family: var(--p-font-sans);
  font-size: 9.5pt;
  font-weight: 520;
  color: var(--p-ink-2);
  margin: 0.6mm 0 0 0;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
}

/* Meta Row (below title) */
.pd-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--p-font-sans);
  font-weight: 580;
  font-variant-numeric: tabular-nums;
  font-size: 9.5pt;
  color: var(--p-ink-2);
  margin-bottom: 3.5mm;
  padding: 0 1mm;
}

.pd-meta-row strong {
  color: var(--p-ink);
  font-weight: 640;
}

/* Document Title */
.pd-title-wrap {
  text-align: center;
  margin-top: 1mm;
  margin-bottom: 4mm;
}

.pd-doc-title {
  font-family: var(--p-font-sans);
  font-size: 12.5pt;
  font-weight: 700;
  font-variation-settings: "GRAD" 200;
  line-height: 1.35;
  color: var(--p-ink);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin: 0;
}

.pd-doc-subtitle {
  font-family: var(--p-font-sans);
  font-size: 9pt;
  font-weight: 660;
  font-variation-settings: "GRAD" 0;
  color: var(--p-ink-2);
  margin-top: 1mm;
}

.pd-title-accent {
  display: none !important;
}

/* Structured Metadata Grid */
.pd-info-grid {
  display: grid;
  gap: 2mm 5mm;
  margin-bottom: 4mm;
  font-family: var(--p-font-sans);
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
  font-weight: 450;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--p-ink-2);
  margin-bottom: 0.5mm;
}

.pd-info-value {
  font-size: 10pt;
  font-weight: 450;
  color: var(--p-ink);
  line-height: 1.3;
}

/* Institutional Tables */
.pd-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--p-font-sans);
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
  font-size: 9.5pt;
  line-height: 1.4;
  border: 0.75pt solid var(--p-rule);
  margin-bottom: 4mm;
  background: var(--p-paper);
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
  font-weight: 600;
  font-variation-settings: "GRAD" 0;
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
  font-weight: 450;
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
  font-weight: 450;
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

/* Dense Wide Table (31-day Attendance Registers, A4 Landscape 273mm printable width) */
.pd-table-dense {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--p-font-sans);
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
  font-size: 7.5pt;
  line-height: 1.25;
  border: 0.75pt solid var(--p-rule);
  margin-bottom: 3mm;
  background: var(--p-paper);
}

.pd-table-dense thead {
  display: table-header-group;
}

.pd-table-dense tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-table-dense th {
  background-color: var(--p-fill) !important;
  color: var(--p-ink) !important;
  font-size: 7.5pt;
  font-weight: 600;
  font-variation-settings: "GRAD" 0;
  text-transform: uppercase;
  letter-spacing: 0.01em;
  padding: 1mm 1.2mm;
  border: 0.35pt solid var(--p-hair);
  border-bottom: 0.75pt solid var(--p-rule);
  text-align: center;
  vertical-align: middle;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-table-dense td {
  padding: 1mm 1.2mm;
  font-size: 7.5pt;
  border: 0.25pt solid var(--p-hair);
  color: var(--p-ink);
  vertical-align: middle;
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
}

/* Official Notice Multi-Page Safe Frame */
.pd-notice-frame {
  position: relative;
  display: block;
  padding: 3mm 5mm 4mm;
  background: var(--p-paper);
  border-top: 1.5pt solid var(--p-rule);
}

.pd-notice-footer-block {
  margin-top: 8mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

/* Amount in words */
.pd-words-box {
  border-left: 1.5pt solid var(--p-rule);
  padding: 1mm 3mm;
  margin-bottom: 3.5mm;
  font-family: var(--p-font-sans);
}

.pd-words-label {
  font-size: 8pt;
  font-weight: 450;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--p-ink-2);
  margin-bottom: 0.5mm;
}

.pd-words-text {
  font-size: 9.5pt;
  font-weight: 450;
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
  font-family: var(--p-font-sans);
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
  font-weight: 450;
  color: var(--p-ink);
}

.pd-summary-row.pd-amount-paid {
  border-top: 1pt solid var(--p-rule);
  padding-top: 1.5mm;
  font-weight: 450;
  color: var(--p-ink);
  font-size: 11pt;
}

.pd-summary-row.pd-remaining-due {
  color: var(--p-danger);
  font-weight: 450;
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
  width: 15mm;
  height: 15mm;
  border: 0.5pt dashed var(--p-hair);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 6pt;
  font-weight: 450;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--p-ink-3);
  opacity: 0.55;
  text-align: center;
  line-height: 1.15;
  margin: 0 auto;
}

.pd-sig-line {
  border-top: 0.5pt solid var(--p-rule);
  padding-top: 1.5mm;
}

.pd-sig-title {
  font-family: var(--p-font-sans);
  font-size: 9.5pt;
  font-weight: 450;
  color: var(--p-ink);
  line-height: 1.25;
}

.pd-sig-sub {
  font-family: var(--p-font-sans);
  font-size: 8pt;
  font-weight: 450;
  color: var(--p-ink-2);
  line-height: 1.2;
}

/* Document Verification Footer */
.pd-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 4mm;
  border-top: 0.5pt solid var(--p-hair);
  padding-top: 1.5mm;
  margin-top: 4mm;
  font-family: var(--p-font-sans);
  font-size: 7.5pt;
  color: var(--p-ink-3);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-status-stamp {
  display: inline-block;
  padding: 0.6mm 2.5mm;
  border: 1pt solid currentColor;
  border-radius: 2px;
  font-size: 8pt;
  font-weight: 450;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-status-stamp--paid {
  color: #166534;
  background-color: #f0fdf4 !important;
}

.pd-status-stamp--partial {
  color: #92400e;
  background-color: #fffbeb !important;
}

.pd-status-stamp--void,
.pd-status-stamp--due {
  color: #991b1b;
  background-color: #fef2f2 !important;
}

/* Compact Dual-Copy Receipt Layout (fits 2 copies on 1 A4 Portrait) */
.pd-receipt-compact {
  position: relative;
  border: 0.5pt solid var(--p-hair);
  padding: 2.5mm 3.5mm;
  background: var(--p-paper);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-receipt-compact .pd-header-compact {
  padding-bottom: 1.2mm;
  margin-bottom: 1.5mm;
}

.pd-receipt-compact .pd-header-compact-logo {
  width: 11mm;
  height: 11mm;
}

.pd-receipt-compact .pd-header-compact-info h2 {
  font-size: 15pt;
}

.pd-receipt-compact .pd-header-compact-info p {
  font-size: 7.8pt;
  margin-top: 0.6mm;
}

.pd-receipt-compact .pd-header-compact-info p.pd-header-compact-meta,
.pd-receipt-compact .pd-header-compact-meta {
  font-size: 7.4pt;
  margin-top: 0.4mm;
}

.pd-receipt-compact .pd-info-grid {
  gap: 1.2mm 3mm;
  margin-bottom: 2mm;
  padding: 1.5mm 2.5mm;
}

.pd-receipt-compact .pd-info-label {
  font-size: 7pt;
  margin-bottom: 0;
}

.pd-receipt-compact .pd-info-value {
  font-size: 8.5pt;
}

.pd-receipt-compact .pd-table {
  font-size: 8pt;
  margin-bottom: 2mm;
}

.pd-receipt-compact .pd-table th {
  font-size: 7.5pt;
  padding: 1mm 2mm;
}

.pd-receipt-compact .pd-table td {
  padding: 1mm 2mm;
}

.pd-receipt-compact .pd-signatures {
  margin-top: 2.5mm;
  padding-top: 0;
}

.pd-receipt-compact .pd-sig-space {
  height: 9mm;
}

.pd-receipt-compact .pd-seal-circle {
  width: 10mm;
  height: 10mm;
  font-size: 5pt;
}

.pd-receipt-compact .pd-sig-block {
  width: 34mm;
}

.pd-receipt-compact .pd-sig-title {
  font-size: 8pt;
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
  background: var(--p-paper);
  padding: 0 3mm;
  font-family: var(--p-font-sans);
  font-size: 8pt;
  font-weight: 450;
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
  font-family: var(--p-font-sans);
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
  background: var(--p-paper);
  min-height: 180mm;
  height: auto;
  display: flex;
  flex-direction: column;
  position: relative;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-cert-inner-frame {
  border: 0.75pt solid var(--p-accent);
  padding: 6mm 10mm;
  box-sizing: border-box;
  flex: 1;
  min-height: 172mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: center;
  position: relative;
}

/* ==========================================================================
   ID Card (CR80: 85.6mm × 53.98mm) (Section 3.5)
   ========================================================================== */
.pd-id-card {
  width: 85.6mm;
  height: 53.98mm;
  border: 0.5pt solid var(--p-rule);
  box-sizing: border-box;
  overflow: hidden;
  background: var(--p-paper);
  position: relative;
  font-family: var(--p-font-sans);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-id-crop {
  position: relative;
  display: inline-block;
  width: 85.6mm;
  height: 53.98mm;
  overflow: visible;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-id-crop-tl,
.pd-id-crop-tr,
.pd-id-crop-bl,
.pd-id-crop-br {
  position: absolute;
  width: 2.5mm;
  height: 2.5mm;
  pointer-events: none;
  z-index: 5;
}

.pd-id-crop-tl {
  top: -1.8mm;
  left: -1.8mm;
  border-top: 0.4pt solid var(--p-rule);
  border-left: 0.4pt solid var(--p-rule);
}

.pd-id-crop-tr {
  top: -1.8mm;
  right: -1.8mm;
  border-top: 0.4pt solid var(--p-rule);
  border-right: 0.4pt solid var(--p-rule);
}

.pd-id-crop-bl {
  bottom: -1.8mm;
  left: -1.8mm;
  border-bottom: 0.4pt solid var(--p-rule);
  border-left: 0.4pt solid var(--p-rule);
}

.pd-id-crop-br {
  bottom: -1.8mm;
  right: -1.8mm;
  border-bottom: 0.4pt solid var(--p-rule);
  border-right: 0.4pt solid var(--p-rule);
}

.pd-id-stripe {
  height: 1.5mm;
  background-color: var(--p-accent);
  width: 100%;
}

.pd-id-photo {
  width: 22mm;
  height: 27.5mm;
  border: 0.5pt solid var(--p-hair);
  object-fit: cover;
  background: var(--p-fill);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 7.5pt;
  color: var(--p-ink-3);
  text-align: center;
  flex-shrink: 0;
}

.pd-id-sheet {
  display: grid;
  grid-template-columns: repeat(2, 85.6mm);
  grid-template-rows: repeat(4, 53.98mm);
  gap: 5mm 7mm;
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
  background: var(--p-paper);
}

.pd-admit-card .pd-header-compact-info h2 {
  font-size: 15.5pt;
}

.pd-admit-card .pd-header-compact-info p {
  font-size: 8pt;
  margin-top: 0.7mm;
}

.pd-admit-card .pd-header-compact-info p.pd-header-compact-meta,
.pd-admit-card .pd-header-compact-meta {
  font-size: 7.6pt;
  margin-top: 0.4mm;
}

.pd-admit-photo-box {
  width: 30mm;
  height: 38mm;
  border: 0.5pt solid var(--p-hair);
  background: var(--p-fill);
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
  background: var(--p-fill);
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
  font-family: var(--p-font-sans);
  font-size: 9pt;
  font-weight: 660;
  font-variation-settings: "GRAD" 0;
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
  font-family: var(--p-font-sans);
}

.pd-form-field {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.pd-form-field-label {
  font-size: 8pt;
  font-weight: 450;
  color: var(--p-ink-2);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  margin-bottom: 0.8mm;
}

.pd-form-field-line {
  min-height: 6.5mm;
  border-bottom: 0.35pt solid var(--p-hair);
  font-size: 9.5pt;
  font-weight: 450;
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
  font-weight: 450;
  vertical-align: middle;
}

.pd-section-title {
  font-family: var(--p-font-sans);
  font-weight: 660;
  font-variation-settings: "GRAD" 0;
}

/* Strict tiered print document hierarchy:
   Body = 450/GRAD 0, Letterhead sub = 520/GRAD 0, Table headers = 600/GRAD 0, Subheadings = 660/GRAD 0, Main headings = 700/GRAD 200. */
body,
body * {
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
  .no-print {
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
 * Formats the standardized institutional contact & establishment line:
 * `Mobile: <phone> · Email: <email> · Established: <established_year>`
 */
export function formatInstitutionContactLine(
  school: SchoolInfo | null | undefined,
  estdOverride?: string | number | null
): string {
  const phone = (school?.phone ?? "").toString().trim();
  const email = (school?.email ?? "").toString().trim();
  const rawEstd = estdOverride ?? school?.established_year ?? school?.estd ?? "";
  const estd = String(rawEstd).trim();
  return [
    phone ? `Mobile: ${phone}` : "",
    email ? `Email: ${email}` : "",
    estd ? `Established: ${estd}` : "",
  ]
    .filter(Boolean)
    .join(" \u00B7 ");
}

/**
 * Renders the Full Official Institutional Header
 */
export function renderFullHeader(school: SchoolInfo | null, options: HeaderOptions = {}): string {
  const name = (school?.name || "Academic Institution").trim();
  const address = (school?.address || "").trim();
  const contactLine = formatInstitutionContactLine(school, options.estd);

  return `
    <div class="pd-header-full">
      <div class="pd-header-center">
        <h1 class="pd-header-school-name">${escapeHtml(name)}</h1>
        ${address ? `<div class="pd-header-address-line">${escapeHtml(address)}</div>` : ""}
        ${contactLine ? `<div class="pd-header-contact-line">${escapeHtml(contactLine)}</div>` : ""}
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
    ${options.hideRule ? "" : `<div class="pd-double-rule"></div>`}
  `;
}

/**
 * Renders the Compact Header for receipts, rosters, and routines
 */
export function renderCompactHeader(school: SchoolInfo | null, options: CompactHeaderOptions = {}): string {
  const name = (school?.name || "Academic Institution").trim();
  const address = (school?.address || "").trim();
  const contactLine = formatInstitutionContactLine(school);
  const borderStyle = options.noBorder ? "border-bottom: none; padding-bottom: 0; margin-bottom: 2.5mm;" : "";

  return `
    <div class="pd-header-compact pd-header-centered" style="position: relative; text-align: center; ${borderStyle}">
      <div class="pd-header-compact-info" style="text-align: center; width: 100%;">
        <h2>${escapeHtml(name)}</h2>
        ${address ? `<p class="pd-header-compact-address">${escapeHtml(address)}</p>` : ""}
        ${contactLine ? `<p class="pd-header-compact-meta">${escapeHtml(contactLine)}</p>` : ""}
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
  `;
}

/**
 * Renders a subtle institutional background watermark (logo or official academic crest)
 */
export function renderWatermark(school: SchoolInfo | null): string {
  const rawSafeLogo = sanitizeLogoUrl(school?.logo_url);
  const logoUrl = rawSafeLogo && !rawSafeLogo.startsWith("/\\") ? rawSafeLogo : null;
  if (logoUrl) {
    return `
      <div class="pd-watermark" aria-hidden="true">
        <img src="${escapeHtml(logoUrl)}" alt="" />
      </div>
    `;
  }
  const schoolName = school?.name || "ACADEMIC INSTITUTION";
  const initials = schoolName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "EDU";

  return `
    <div class="pd-watermark" aria-hidden="true">
      <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
        <circle cx="100" cy="100" r="90" fill="none" stroke="#111111" stroke-width="3" />
        <circle cx="100" cy="100" r="80" fill="none" stroke="#111111" stroke-width="1" stroke-dasharray="4 4" />
        <text x="100" y="108" text-anchor="middle" font-size="38" font-weight="400" fill="#111111" letter-spacing="4">${escapeHtml(initials)}</text>
      </svg>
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
 * Renders the Centered Document Title
 */
export function renderDocTitle(title: string, subtitle?: string, _options: DocTitleOptions = {}): string {
  void _options;
  return `
    <div class="pd-title-wrap">
      <h2 class="pd-doc-title">${escapeHtml(title)}</h2>
      ${subtitle ? `<p class="pd-doc-subtitle">${escapeHtml(subtitle)}</p>` : ""}
    </div>
  `;
}

/**
 * Renders Signature Blocks with 45mm line, 20mm blank space, and optional official seal indicator
 */
export function renderSignatureBlocks(blocks: SignatureBlockDef[], options: SignatureBlocksOptions = {}): string {
  if (!blocks || blocks.length === 0) return "";

  const justifyStyle = options.justify
    ? `justify-content: ${options.justify};`
    : (blocks.length === 1 ? `justify-content: flex-end;` : "");

  const blocksHtml = blocks.map((b) => `
    <div class="pd-sig-block">
      <div class="pd-sig-space">
        ${b.showSealCircle ? `<div class="pd-seal-circle"><span>Official<br/>Seal</span></div>` : ""}
      </div>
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
 * Renders Institutional Document Verification Footer
 */
export function renderDocFooter(options: FooterOptions = {}): string {
  const leftText = options.hideDocNo
    ? ""
    : (options.docNo ? `Ref: ${escapeHtml(options.docNo)}` : "Official Institutional Record");
  const centerText = options.hideWebsite
    ? ""
    : escapeHtml(options.website || "System-Verified Official Document");
  const rightText = options.hidePageText
    ? ""
    : escapeHtml(
        options.timestamp
          ? `Printed: ${options.timestamp}`
          : `Printed: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
      );

  if (!leftText && !centerText && !rightText) return "";

  return `
    <div class="pd-footer">
      <div class="pd-mono" style="text-align: left;">${leftText}</div>
      <div style="text-align: center;">${centerText}</div>
      <div class="pd-num" style="text-align: right;">${rightText}</div>
    </div>
  `;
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
 * Builds the canonical public verification URL for a document serial / code.
 */
export function buildVerificationUrl(codeText: string): string {
  const trimmed = (codeText || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/verify/")) {
    return trimmed;
  }
  const encoded = encodeURIComponent(trimmed);
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/verify/${encoded}`;
  }
  const envOrigin = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  return envOrigin ? `${envOrigin}/verify/${encoded}` : `/verify/${encoded}`;
}

/**
 * Generates an inline SVG QR Code synchronously via QRCode.create() encoding the public verification URL.
 */
export function renderQrSvg(codeText: string, label = "Verify Online", options: QrSvgOptions = {}): string {
  const trimmed = (codeText || "").trim();
  if (!trimmed) return "";

  try {
    const qrPayload = buildVerificationUrl(trimmed);
    const qr = QRCode.create(qrPayload, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const margin = 2;
    const totalSize = size + margin * 2;
    let path = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (qr.modules.get(r, c)) {
          path += `M${c + margin},${r + margin}h1v1h-1z`;
        }
      }
    }

    const sizeStyle = options.sizeMm ? ` style="width:${options.sizeMm}mm;height:${options.sizeMm}mm;"` : "";
    const styledSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="pd-qr-svg"${sizeStyle} viewBox="0 0 ${totalSize} ${totalSize}" shape-rendering="crispEdges" role="img" aria-label="Verification QR Code"><rect width="${totalSize}" height="${totalSize}" fill="#ffffff"/><path d="${path}" fill="#111827"/></svg>`;

    const codeLine = options.hideCodeText
      ? ""
      : `<br/><span class="pd-mono" style="font-size:6.8pt;color:#475569;">${escapeHtml(trimmed)}</span>`;

    return `
      <div class="pd-qr-block">
        ${styledSvg}
        ${label || codeLine ? `<div class="pd-qr-label">${escapeHtml(label)}${codeLine}</div>` : ""}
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
      : orientation === "pos"
      ? `@page { size: 80mm auto; margin: 2mm; }`
      : `@page { size: A4 portrait; margin: 12mm 15mm 14mm 15mm; }`;

  const hasOuterPage = /<div[^>]+class="[^"]*\bpd-(page|desk-page)\b/i.test(options.body);
  const bodyMarkup = hasOuterPage ? options.body : `<div class="pd-page">\n    ${options.body}\n  </div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.title)}</title>
  <style>
    ${PRINT_DOCS_CSS}
    ${pageRule}
    ${options.extraCss || ""}
  </style>
</head>
<body>
  ${bodyMarkup}
</body>
</html>`;
}

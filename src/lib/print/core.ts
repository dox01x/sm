/**
 * Unified Institutional Print Engine — Core Layout & Primitives
 * Standardized components, layout builders, and CSS for high-fidelity physical printing.
 * Follows strict design guidelines: White paper, pure ink typography, precise mm/pt metrics,
 * signature lines, security verification metadata, and double rules.
 */

import { escapeHtml, sanitizeInstitutionalPhone, sanitizeLogoUrl } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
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
  accountant_name?: string | null;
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

export type PrintTheme = "classic" | "minimal" | "ornate";

export type MinimalVariant =
  | "document"
  | "flow"
  | "compact"
  | "landscape"
  | "card"
  | "pos";

export interface MinimalGeometricOptions {
  variant?: MinimalVariant;
  local?: boolean;
}

export type OrnateVariant =
  | "certificate"
  | "document"
  | "flow"
  | "compact"
  | "landscape"
  | "card"
  | "pos";

export interface HeaderOptions {
  showGovLine?: boolean;
  estd?: string;
  code?: string;
  rightSlotHtml?: string;
  hideRule?: boolean;
  ornate?: boolean;
  showCrest?: boolean;
  school?: SchoolInfo | null;
}

export interface CompactHeaderOptions {
  rightSlotHtml?: string;
  showGovLine?: boolean;
  centered?: boolean;
  noBorder?: boolean;
  ornate?: boolean;
  showCrest?: boolean;
  school?: SchoolInfo | null;
}

export interface WatermarkOptions {
  ornate?: boolean;
  variant?: "full" | "subtle" | "compact";
  includeLogo?: boolean;
}

export interface MetaRowOptions {
  serialNo?: string;
  date?: string;
  leftExtra?: string;
  rightExtra?: string;
  ornate?: boolean;
}

export interface FooterOptions {
  docNo?: string;
  timestamp?: string;
  pageText?: string;
  website?: string | null;
  hideDocNo?: boolean;
  hidePageText?: boolean;
  hideWebsite?: boolean;
  ornate?: boolean;
}

export interface WrapPrintHtmlOptions {
  title: string;
  body: string;
  orientation?: "portrait" | "landscape" | "a5l" | "pos";
  extraCss?: string;
  theme?: PrintTheme;
  minimalVariant?: MinimalVariant;
  ornateVariant?: OrnateVariant;
  school?: SchoolInfo | null;
  ornateCrest?: boolean;
  ornateSeal?: boolean;
  sealLabel?: string;
  sealSubLabel?: string;
  includeWatermarkLogo?: boolean;
  inkSaver?: boolean;
}

export interface DocTitleOptions {
  hideAccent?: boolean;
  ornate?: boolean;
  ornateVariant?: "certificate" | "document";
}

export interface SignatureBlocksOptions {
  justify?: "space-between" | "flex-end" | "center" | "flex-start";
  ornate?: boolean;
  goldSeal?: boolean;
  sealLabel?: string;
  sealSubLabel?: string;
  centerSeal?: boolean;
}

export interface CutDividerOptions {
  ornate?: boolean;
}

export interface GuillocheWatermarkOptions {
  variant?: "full" | "subtle" | "compact";
  includeLogo?: boolean;
}

export interface GoldCrestOptions {
  sizeMm?: number;
  showArch?: boolean;
}

export interface GoldSealOptions {
  label?: string;
  subLabel?: string;
  sizeMm?: number;
  showArch?: boolean;
}

export interface OrnateChromeOptions {
  variant?: OrnateVariant;
  crest?: boolean;
  seal?: boolean;
  sealLabel?: string;
  sealSubLabel?: string;
  school?: SchoolInfo | null;
  includeWatermarkLogo?: boolean;
  local?: boolean;
}

export interface OrnateFrameOptions {
  variant?: OrnateVariant;
  school?: SchoolInfo | null;
  crest?: boolean;
  seal?: boolean;
  sealLabel?: string;
  sealSubLabel?: string;
  includeWatermarkLogo?: boolean;
  isLandscape?: boolean;
  className?: string;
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

@font-face {
  font-family: "SolaimanLipi";
  src: local("SolaimanLipi"), url("/fonts/SolaimanLipi.woff") format("woff");
  font-weight: 400 700;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0980-09FF, U+200C-200D, U+25CC;
}

@font-face {
  font-family: "Nikosh";
  src: local("Nikosh"), local("NikoshBAN");
  font-weight: 400 700;
  font-style: normal;
  font-display: swap;
  unicode-range: U+0980-09FF, U+200C-200D, U+25CC;
}

:root {
  /* Institutional Typography Families */
  --p-font-sans: var(--font-sans-stack, "Google Sans", "SolaimanLipi", "Nikosh", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif);
  --p-font-mono: var(--p-font-sans);

  --p-paper: #ffffff;   /* Crisp white document paper */
  --p-ink: #090D16;     /* Crisp near-black primary ink */
  --p-ink-2: #111827;   /* Secondary labels & metadata */
  --p-ink-3: #1E293B;   /* Footnotes, captions & tertiary text */
  --p-rule: #0F172A;    /* Primary structural rules */
  --p-hair: #1E293B;    /* Crisp hairlines & secondary print dividers */
  --p-table-border: #1E293B; /* High-contrast print table grid borders */
  --p-fill: #E2E8F0;    /* Crisp table header & banner fills */
  --p-fill-2: #CBD5E1;  /* Inactive periods, breaks, weekends */
  --p-accent: #3B49DF;  /* Deep Slate Indigo site primary accent */
  --p-danger: #B91C1C;  /* Semantic print danger ink */
  --p-border: #1E293B;  /* Clean paper preview borders */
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
  @bottom-right {
    content: "Page " counter(page) " of " counter(pages);
    font-size: 7.5pt;
    color: #1E293B;
    font-family: system-ui, sans-serif;
  }
}

@page landscape {
  size: A4 landscape;
  margin: 12mm;
  @bottom-right {
    content: "Page " counter(page) " of " counter(pages);
    font-size: 7.5pt;
    color: #1E293B;
    font-family: system-ui, sans-serif;
  }
}

@page a5l {
  size: 210mm 148.5mm;
  margin: 10mm;
}

@page pos {
  size: 80mm auto;
  margin: 2mm;
  @bottom-right {
    content: none;
  }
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
  --p-ink: #090D16;
  --p-ink-2: #111827;
  --p-ink-3: #1E293B;
  --p-rule: #0F172A;
  --p-hair: #1E293B;
  --p-table-border: #1E293B;
  --p-fill: #E2E8F0;
  --p-fill-2: #CBD5E1;
  --p-accent: #3B49DF;
  --p-danger: #B91C1C;
  --p-border: #1E293B;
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
  text-transform: uppercase;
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

/* Institutional header separator rule: classic double rule */
.pd-double-rule {
  position: relative;
  width: 100%;
  height: 2pt;
  border-top: 1.4pt solid var(--p-rule);
  border-bottom: 0.5pt solid var(--p-rule);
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
  width: 13mm;
  height: 13mm;
  object-fit: contain;
}

.pd-header-compact-info {
  width: 100%;
  text-align: center;
}

.pd-header-compact-info h2 {
  font-family: var(--p-font-sans);
  font-size: 13.5pt;
  font-weight: 700;
  font-variation-settings: "GRAD" 200;
  color: var(--p-ink);
  line-height: 1.18;
  margin: 0;
  text-transform: uppercase;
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
  flex-wrap: wrap;
  gap: 1.5mm 4mm;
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
  border: 0.75pt solid var(--p-table-border);
  border-bottom: 1pt solid var(--p-rule);
  text-align: left;
  vertical-align: middle;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-table td {
  padding: 1.6mm 2.5mm;
  border: 0.75pt solid var(--p-table-border);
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
  border: 0.75pt solid var(--p-table-border);
  border-bottom: 1pt solid var(--p-rule);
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
  border: 0.7pt solid var(--p-table-border);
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
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(36mm, 1fr));
  align-items: start;
  justify-items: center;
  gap: 10mm;
  margin-top: 8mm;
  padding-top: 2mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-sig-block {
  width: 100%;
  max-width: 48mm;
  min-width: 0;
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
  opacity: 0.85;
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
  border: none;
  padding: 2mm 1mm;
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
   ID Card — Vertical CR80 Institutional Badge (53.98mm × 85.6mm)
   ========================================================================== */
.pd-id-card {
  width: 53.98mm;
  height: 85.6mm;
  border: 0.45pt solid #475569;
  border-radius: 2.8mm;
  box-sizing: border-box;
  overflow: hidden;
  background: #FFFFFF !important;
  position: relative;
  font-family: var(--p-font-sans);
  break-inside: avoid;
  page-break-inside: avoid;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-id-card * {
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-id-crop {
  position: relative;
  display: inline-block;
  width: 53.98mm;
  height: 85.6mm;
  overflow: visible;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-id-crop-tl,
.pd-id-crop-tr,
.pd-id-crop-bl,
.pd-id-crop-br {
  position: absolute;
  width: 2.4mm;
  height: 2.4mm;
  pointer-events: none;
  z-index: 5;
}

.pd-id-crop-tl {
  top: -1.6mm;
  left: -1.6mm;
  border-top: 0.4pt solid var(--p-rule);
  border-left: 0.4pt solid var(--p-rule);
}

.pd-id-crop-tr {
  top: -1.6mm;
  right: -1.6mm;
  border-top: 0.4pt solid var(--p-rule);
  border-right: 0.4pt solid var(--p-rule);
}

.pd-id-crop-bl {
  bottom: -1.6mm;
  left: -1.6mm;
  border-bottom: 0.4pt solid var(--p-rule);
  border-left: 0.4pt solid var(--p-rule);
}

.pd-id-crop-br {
  bottom: -1.6mm;
  right: -1.6mm;
  border-bottom: 0.4pt solid var(--p-rule);
  border-right: 0.4pt solid var(--p-rule);
}

.pd-id-wave-top {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 32.5mm;
  display: block;
  pointer-events: none;
  z-index: 1;
}

.pd-id-wave-bottom {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  height: 26.5mm;
  display: block;
  pointer-events: none;
  z-index: 1;
}

.pd-id-front-inner,
.pd-id-back-inner {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.pd-id-brand-header {
  padding: 2.9mm 3.2mm 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.8mm;
  min-height: 11.4mm;
  box-sizing: border-box;
}

.pd-id-brand-logo-wrap {
  width: 6.8mm;
  height: 6.8mm;
  border-radius: 1.6mm;
  background: rgba(255, 255, 255, 0.96) !important;
  padding: 0.65mm;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-sizing: border-box;
}

.pd-id-brand-logo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.pd-id-brand-mark {
  width: 6.4mm;
  height: 6.4mm;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.pd-id-brand-text {
  min-width: 0;
  text-align: left;
}

.pd-id-brand-name {
  margin: 0;
  font-family: var(--p-font-sans);
  font-size: 6.4pt;
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: 0.025em;
  text-transform: uppercase;
  color: #FFFFFF !important;
}

.pd-id-brand-sub {
  margin-top: 0.55mm;
  font-family: var(--p-font-sans);
  font-size: 4.7pt;
  font-weight: 500;
  line-height: 1.1;
  letter-spacing: 0.085em;
  text-transform: uppercase;
  color: #DCE4FF !important;
}

.pd-id-avatar-wrap {
  margin: 4.5mm auto 0;
  width: 19.6mm;
  height: 19.6mm;
  border-radius: 9999px;
  border: 1mm solid #FFFFFF;
  box-shadow: 0 0 0 0.45pt #64748B, 0 1.2mm 2.8mm rgba(25, 35, 92, 0.14);
  background: #EEF2FF !important;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-sizing: border-box;
}

.pd-id-avatar-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 20%;
  display: block;
}

.pd-id-avatar-initials {
  font-family: var(--p-font-sans);
  font-size: 13pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #2635A8 !important;
  line-height: 1;
}

.pd-id-identity {
  margin-top: 2mm;
  padding: 0 3.2mm;
  text-align: center;
}

.pd-id-person-name {
  margin: 0;
  font-family: var(--p-font-sans);
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.015em;
  text-transform: uppercase;
  color: #0F172A !important;
}

.pd-id-person-name-accent {
  color: #2E3BB8 !important;
}

.pd-id-person-role {
  margin-top: 0.65mm;
  font-family: var(--p-font-sans);
  font-size: 6.1pt;
  font-weight: 500;
  line-height: 1.22;
  color: #1E293B !important;
}

.pd-id-meta-grid {
  margin: 2.2mm 4.2mm 0;
  display: grid;
  grid-template-columns: 11.6mm 2.1mm 1fr;
  row-gap: 0.82mm;
  align-items: baseline;
  font-family: var(--p-font-sans);
  font-size: 6.1pt;
  line-height: 1.26;
  font-variant-numeric: tabular-nums;
}

.pd-id-meta-key {
  font-weight: 700;
  color: #0F172A !important;
  white-space: nowrap;
}

.pd-id-meta-sep {
  font-weight: 600;
  color: #1E293B !important;
  text-align: center;
}

.pd-id-meta-val {
  font-weight: 500;
  color: #111827 !important;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pd-id-meta-val--strong {
  font-weight: 600;
  color: #0F172A !important;
}

.pd-id-meta-val--accent {
  font-weight: 600;
  color: #2E3BB8 !important;
}

.pd-id-meta-val--wrap {
  white-space: normal;
  overflow: visible;
  text-overflow: clip;
  overflow-wrap: anywhere;
  line-height: 1.2;
}

.pd-id-front-footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.pd-id-site-line {
  padding: 0 3.5mm 1.9mm;
  text-align: center;
  font-family: var(--p-font-sans);
  font-size: 6.25pt;
  font-weight: 600;
  color: #0F172A !important;
  line-height: 1.2;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pd-id-bar-bottom {
  width: 46.5mm;
  height: 3.1mm;
  border-radius: 3.1mm 3.1mm 0 0;
  background: linear-gradient(90deg, #19235C 0%, #2B39AF 52%, #3B49DF 100%) !important;
}

.pd-id-bar-top {
  width: 46.5mm;
  height: 3.1mm;
  margin: 0 auto;
  border-radius: 0 0 3.1mm 3.1mm;
  background: linear-gradient(90deg, #3B49DF 0%, #2B39AF 48%, #19235C 100%) !important;
  flex-shrink: 0;
}

.pd-id-back-bullets {
  padding: 3.1mm 4.5mm 0;
  display: flex;
  flex-direction: column;
  gap: 1.45mm;
}

.pd-id-back-bullet {
  display: flex;
  align-items: flex-start;
  gap: 1.7mm;
  font-family: var(--p-font-sans);
  font-size: 5.5pt;
  font-weight: 450;
  line-height: 1.32;
  color: #111827 !important;
  text-align: left;
}

.pd-id-back-dot {
  width: 1.55mm;
  height: 1.55mm;
  border-radius: 9999px;
  background: #3B49DF !important;
  flex-shrink: 0;
  margin-top: 0.8mm;
}

.pd-id-back-address {
  margin: 1.6mm 4.5mm 0;
  padding-top: 1.3mm;
  border-top: 0.45pt solid #475569;
  font-family: var(--p-font-sans);
  font-size: 5.45pt;
  line-height: 1.3;
  color: #111827 !important;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pd-id-back-address-label {
  font-weight: 700;
  color: #0F172A !important;
}

.pd-id-qr-wrap {
  margin: 2.4mm auto 0;
  padding: 0.95mm;
  border: 1.15pt solid #2E3BB8;
  border-radius: 0.7mm;
  background: #FFFFFF !important;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.pd-id-qr-wrap .pd-qr-block {
  margin: 0;
}

.pd-id-back-sig {
  margin-top: 3mm;
  text-align: center;
  padding: 0 6mm;
}

.pd-id-back-sig-space {
  height: 4mm;
}

.pd-id-back-sig-line {
  width: 24mm;
  margin: 0 auto 0.75mm;
  border-top: 0.55pt solid #1E293B;
}

.pd-id-back-sig-title {
  font-family: var(--p-font-sans);
  font-size: 5.8pt;
  font-weight: 600;
  color: #0F172A !important;
  line-height: 1.2;
}

.pd-id-back-sig-name {
  font-family: var(--p-font-sans);
  font-size: 5pt;
  font-weight: 500;
  color: #1E293B !important;
  line-height: 1.15;
  margin-top: 0.25mm;
}

.pd-id-back-dates-wrap {
  position: absolute;
  bottom: 3.2mm;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  z-index: 2;
}

.pd-id-back-dates {
  display: grid;
  grid-template-columns: auto 2.4mm auto;
  row-gap: 0.8mm;
  align-items: baseline;
  font-family: var(--p-font-sans);
  font-size: 6pt;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  color: #FFFFFF !important;
}

.pd-id-back-dates-key {
  font-weight: 600;
  color: #DCE4FF !important;
  white-space: nowrap;
}

.pd-id-back-dates-sep {
  font-weight: 600;
  color: #A5B4FC !important;
  text-align: center;
}

.pd-id-back-dates-val {
  font-weight: 600;
  color: #FFFFFF !important;
  white-space: nowrap;
}

.pd-id-single-stage {
  display: flex;
  flex-wrap: wrap;
  gap: 12mm 14mm;
  align-items: flex-start;
  justify-content: center;
  padding: 14mm 8mm;
}

.pd-id-single-col {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.pd-id-sheet {
  display: grid;
  grid-template-columns: repeat(3, 53.98mm);
  grid-template-rows: repeat(3, 85.6mm);
  gap: 5.2mm 6.5mm;
  justify-content: center;
  align-content: center;
  margin: 0 auto;
}

/* ==========================================================================
   Admit Card — Ornate Colorful Institutional Card (Single A4 & 2-Up A4)
   ========================================================================== */
.pd-admit-card,
.pd-ac-card {
  width: 100%;
  box-sizing: border-box;
  position: relative;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
  color-adjust: exact !important;
}

.pd-ac-card,
.pd-ac-card * {
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
  color-adjust: exact !important;
}

.pd-ac-card {
  background: #EEF2FF !important;
  border: 2.2pt solid #1E2A78;
  border-radius: 2mm;
  padding: 1.6mm;
  overflow: hidden;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-ac-frame-mid {
  border: 0.75pt dashed #C8922E;
  border-radius: 1.2mm;
  padding: 1.1mm;
  background: #FDF6E3 !important;
}

.pd-ac-frame-inner {
  position: relative;
  background: #F8FAFF !important;
  border: 1.1pt solid #C8922E;
  border-radius: 0.8mm;
  padding: 3.4mm 4mm 3mm;
  overflow: hidden;
}

.pd-ac-card--compact .pd-ac-frame-inner {
  padding: 2mm 2.8mm 1.8mm;
}

.pd-ac-corner {
  position: absolute;
  width: 9.5mm;
  height: 9.5mm;
  pointer-events: none;
  z-index: 3;
}

.pd-ac-card--compact .pd-ac-corner {
  width: 7mm;
  height: 7mm;
}

.pd-ac-corner--tl { top: 0.6mm; left: 0.6mm; }
.pd-ac-corner--tr { top: 0.6mm; right: 0.6mm; transform: scaleX(-1); }
.pd-ac-corner--bl { bottom: 0.6mm; left: 0.6mm; transform: scaleY(-1); }
.pd-ac-corner--br { bottom: 0.6mm; right: 0.6mm; transform: scale(-1, -1); }

.pd-ac-watermark {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 0;
  opacity: 0.055;
}

.pd-ac-content {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2.6mm;
}

.pd-ac-card--compact .pd-ac-content {
  gap: 1.35mm;
}

.pd-ac-header {
  display: flex;
  align-items: center;
  gap: 3mm;
  background: #1E2A78 !important;
  color: #FFFFFF !important;
  border-radius: 1.2mm;
  border-bottom: 2pt solid #DFB04A;
  padding: 2.8mm 4mm;
}

.pd-ac-card--compact .pd-ac-header {
  padding: 1.7mm 3mm;
  gap: 2.2mm;
  border-bottom-width: 1.4pt;
}

.pd-ac-logo-wrap {
  width: 13mm;
  height: 13mm;
  border-radius: 1.4mm;
  background: #FFFFFF !important;
  border: 0.8pt solid #DFB04A;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.8mm;
  flex-shrink: 0;
}

.pd-ac-card--compact .pd-ac-logo-wrap {
  width: 9.5mm;
  height: 9.5mm;
  padding: 0.5mm;
}

.pd-ac-logo-wrap img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.pd-ac-header-text {
  flex: 1;
  text-align: center;
  min-width: 0;
}

.pd-ac-school-name {
  margin: 0;
  font-size: 14.5pt;
  line-height: 1.15;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  color: #FFFFFF !important;
}

.pd-ac-card--compact .pd-ac-school-name {
  font-size: 11.2pt;
}

.pd-ac-school-address {
  margin: 0.7mm 0 0;
  font-size: 8.2pt;
  line-height: 1.25;
  color: #E0E7FF !important;
}

.pd-ac-school-contact {
  margin: 0.45mm 0 0;
  font-size: 7.6pt;
  line-height: 1.25;
  color: #FDE68A !important;
}

.pd-ac-card--compact .pd-ac-school-address {
  font-size: 7pt;
  margin-top: 0.35mm;
}

.pd-ac-card--compact .pd-ac-school-contact {
  font-size: 6.5pt;
  margin-top: 0.2mm;
}

.pd-ac-title-ribbon {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5mm;
  background: #E8EDFF !important;
  border-top: 0.9pt solid #C8922E;
  border-bottom: 0.9pt solid #C8922E;
  padding: 1.35mm 3mm;
  text-align: center;
}

.pd-ac-card--compact .pd-ac-title-ribbon {
  padding: 0.75mm 2mm;
}

.pd-ac-title-diamond {
  width: 2mm;
  height: 2mm;
  background: #C8922E !important;
  transform: rotate(45deg);
  display: inline-block;
  flex-shrink: 0;
}

.pd-ac-title {
  margin: 0 !important;
  font-size: 11.5pt !important;
  letter-spacing: 0.09em !important;
  text-transform: uppercase;
  color: #172060 !important;
  line-height: 1.2 !important;
}

.pd-ac-card--compact .pd-ac-title {
  font-size: 9.4pt !important;
}

.pd-ac-card .pd-meta-row {
  margin: 0 !important;
  padding: 0.6mm 0.4mm !important;
  background: transparent !important;
  border: none !important;
  justify-content: flex-end;
  font-size: 8.2pt !important;
  color: #0F172A !important;
}

.pd-ac-card--compact .pd-meta-row {
  padding: 0.3mm 0.4mm !important;
  font-size: 7.2pt !important;
}

.pd-ac-card .pd-meta-row strong {
  color: #172060 !important;
}

/* Student Info (Result Card Alignment) + Photo & Signature Column */
.pd-ac-hero-row {
  display: flex;
  align-items: stretch;
  gap: 3.2mm;
}

.pd-ac-card--compact .pd-ac-hero-row {
  gap: 2.5mm;
}

.pd-ac-bio-card {
  flex: 1;
  min-width: 0;
  background: rgba(255, 255, 255, 0.95) !important;
  border: 0.75pt solid #B6C2F0;
  border-top: 1.8pt solid #2736A8;
  border-radius: 1.2mm;
  padding: 2mm 2.8mm;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.pd-ac-card--compact .pd-ac-bio-card {
  padding: 1.2mm 2mm;
}

.pd-ac-bio-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.8pt;
  line-height: 1.36;
}

.pd-ac-card--compact .pd-ac-bio-table {
  font-size: 7.6pt;
  line-height: 1.24;
}

.pd-ac-bio-table tr:not(:last-child) td {
  border-bottom: 0.35pt solid rgba(49, 66, 196, 0.22);
}

.pd-ac-bio-table td {
  padding: 1.1mm 0.8mm;
  vertical-align: middle;
  color: #111827;
}

.pd-ac-card--compact .pd-ac-bio-table td {
  padding: 0.65mm 0.65mm;
}

.pd-ac-bio-label {
  color: #111827 !important;
  white-space: nowrap;
  width: 1%;
  padding-right: 1mm !important;
}

.pd-ac-bio-val {
  color: #090D16 !important;
}

.pd-ac-bio-table td:nth-child(2):not([colspan]) {
  padding-right: 2.8mm;
}

.pd-ac-bio-name {
  font-size: 10pt !important;
  color: #172060 !important;
}

.pd-ac-card--compact .pd-ac-bio-name {
  font-size: 8.8pt !important;
}

.pd-ac-bio-roll {
  color: #2736A8 !important;
  font-size: 9.6pt !important;
}

.pd-ac-card--compact .pd-ac-bio-roll {
  font-size: 8.6pt !important;
}

.pd-ac-clearance-pill {
  display: inline-block;
  padding: 0.25mm 1.5mm;
  border-radius: 0.8mm;
  font-size: 7.2pt;
  background: #DCFCE7 !important;
  color: #166534 !important;
  border: 0.45pt solid #86EFAC;
}

.pd-ac-clearance-pill--override {
  background: #FEF3C7 !important;
  color: #92400E !important;
  border-color: #FCD34D;
}

.pd-ac-media-col {
  width: 28mm;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  gap: 1.8mm;
}

.pd-ac-card--compact .pd-ac-media-col {
  width: 23.5mm;
  gap: 1mm;
}

.pd-admit-photo-box,
.pd-ac-photo-box {
  width: 100%;
  height: 31mm;
  border: 1pt solid #2736A8;
  border-radius: 1.2mm;
  padding: 0.7mm;
  background: #EEF2FF !important;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-size: 7.2pt;
  color: #1E293B;
  overflow: hidden;
  box-sizing: border-box;
}

.pd-ac-card--compact .pd-ac-photo-box {
  height: 23mm;
  padding: 0.5mm;
  font-size: 6.4pt;
}

.pd-ac-photo-inner {
  width: 100%;
  height: 100%;
  border: 0.5pt solid #DFB04A;
  border-radius: 0.7mm;
  background: #FFFFFF !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.pd-ac-photo-inner img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top center;
  display: block;
}

.pd-admit-sig-box,
.pd-ac-sig-box {
  width: 100%;
  height: 10.5mm;
  border: 0.75pt solid #8A9AE0;
  border-radius: 1mm;
  background: #FFFFFF !important;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding: 0.8mm 1mm;
  box-sizing: border-box;
}

.pd-ac-card--compact .pd-ac-sig-box {
  height: 8.2mm;
  padding: 0.5mm 0.8mm;
}

.pd-ac-sig-rule {
  width: 86%;
  border-top: 0.45pt dashed #334155;
  margin-bottom: 0.5mm;
}

.pd-ac-sig-label {
  font-size: 6.2pt;
  color: #111827 !important;
  letter-spacing: 0.02em;
  text-align: center;
  line-height: 1.1;
}

.pd-ac-card--compact .pd-ac-sig-label {
  font-size: 5.5pt;
}

/* Examination Schedule / Routine Block */
.pd-ac-schedule-wrap {
  border: 0.75pt solid #B6C2F0;
  border-radius: 1.2mm;
  overflow: hidden;
  background: #FFFFFF !important;
}

.pd-ac-schedule-banner {
  background: #1E2A78 !important;
  color: #FFFFFF !important;
  padding: 1.2mm 2.8mm;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 8pt;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border-bottom: 1pt solid #DFB04A;
}

.pd-ac-card--compact .pd-ac-schedule-banner {
  padding: 0.7mm 2mm;
  font-size: 7pt;
}

.pd-ac-schedule-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.2pt;
  line-height: 1.28;
  margin: 0 !important;
}

.pd-ac-card--compact .pd-ac-schedule-table {
  font-size: 7pt;
  line-height: 1.2;
}

.pd-ac-schedule-table th {
  background: #E0E7FF !important;
  color: #172060 !important;
  border: 0.5pt solid #C7D2FE !important;
  padding: 1.15mm 1.8mm !important;
  text-align: left;
  font-size: 7.6pt !important;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.pd-ac-card--compact .pd-ac-schedule-table th {
  padding: 0.65mm 1.2mm !important;
  font-size: 6.5pt !important;
}

.pd-ac-schedule-table td {
  border: 0.5pt solid #475569 !important;
  padding: 1.1mm 1.8mm !important;
  color: #090D16 !important;
  background: #FFFFFF !important;
}

.pd-ac-card--compact .pd-ac-schedule-table td {
  padding: 0.6mm 1.2mm !important;
}

.pd-ac-schedule-table tbody tr:nth-child(even) td {
  background: #F5F7FF !important;
}

/* Verification QR & Authorized Signatures Footer */
.pd-ac-footer-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 4mm;
  padding-top: 1.2mm;
}

.pd-ac-card--compact .pd-ac-footer-row {
  padding-top: 0.5mm;
  gap: 3mm;
}

.pd-ac-qr-card {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: #FFFFFF !important;
  border: 0.75pt solid #B6C2F0;
  border-radius: 1.2mm;
  padding: 1.1mm;
  margin-left: 7mm;
  margin-bottom: 1.2mm;
  flex-shrink: 0;
}

.pd-ac-card--compact .pd-ac-qr-card {
  padding: 0.8mm;
  margin-left: 6mm;
  margin-bottom: 0.8mm;
}

.pd-ac-qr-card .pd-qr-block {
  margin: 0;
}

.pd-ac-sigs {
  flex: 1;
  display: flex;
  justify-content: flex-end;
  align-items: flex-start;
  gap: 7mm;
}

.pd-ac-card--compact .pd-ac-sigs {
  gap: 5mm;
}

.pd-ac-sig-item {
  width: 38mm;
  text-align: center;
}

.pd-ac-card--compact .pd-ac-sig-item {
  width: 34mm;
}

.pd-ac-sig-space {
  height: 10mm;
}

.pd-ac-card--compact .pd-ac-sig-space {
  height: 7mm;
}

.pd-ac-sig-line {
  border-top: 0.75pt solid #1E2A78;
  padding-top: 0.8mm;
}

.pd-ac-sig-title {
  font-size: 7.8pt;
  color: #172060 !important;
}

.pd-ac-card--compact .pd-ac-sig-title {
  font-size: 7pt;
}

.pd-ac-sig-sub {
  font-size: 6.6pt;
  color: #1E293B !important;
  margin-top: 0.25mm;
}

/* ==========================================================================
   Admission Form (Section 3.10)
   ========================================================================== */
/* Admission Form section banner — dignified hairline rule strip */
.pd-form-section-banner {
  background-color: var(--p-fill) !important;
  color: var(--p-ink) !important;
  padding: 1mm 2.5mm;
  font-family: var(--p-font-sans);
  font-size: 8.2pt;
  font-weight: 660;
  font-variation-settings: "GRAD" 0;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-top: 0.75pt solid var(--p-rule);
  border-bottom: 0.5pt solid var(--p-hair);
  margin-top: 1.8mm;
  margin-bottom: 1.4mm;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-form-row {
  display: flex;
  align-items: flex-end;
  gap: 3.5mm;
  margin-bottom: 1.4mm;
  font-family: var(--p-font-sans);
}

.pd-form-field {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.pd-form-field-label {
  font-size: 7.5pt;
  font-weight: 450;
  color: var(--p-ink-2);
  text-transform: uppercase;
  letter-spacing: 0.03em;
  margin-bottom: 0.5mm;
}

.pd-form-field-line {
  min-height: 6.4mm;
  border-bottom: 0.4pt solid var(--p-hair);
  font-size: 9.2pt;
  font-weight: 450;
  color: var(--p-ink);
  padding: 0 1mm 0.5mm 1mm;
  display: flex;
  align-items: flex-end;
}

.pd-form-check-group {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 3.5mm;
  width: 100%;
  padding-bottom: 0.4mm;
}

.pd-form-check-option {
  display: inline-flex;
  align-items: center;
  gap: 1.3mm;
  white-space: nowrap;
  font-size: 8.8pt;
  color: var(--p-ink);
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

/* Semantic weight restoration for totals, amounts, badges, signatures, and emphasized metadata */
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

/* Pagination hygiene: keep headings bound to content and blocks intact across page breaks */
h2, h3, h4,
.pd-doc-title,
.pd-form-section-banner,
.pd-section-title,
.pd-title-wrap {
  break-after: avoid;
  page-break-after: avoid;
}

p, li, .pd-info-grid, .pd-signatures, .pd-summary-box, .pd-form-row {
  break-inside: avoid;
  page-break-inside: avoid;
  orphans: 3;
  widows: 3;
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

/* ==========================================================================
   Academic Marksheet / Transcript (.pd-ms-*)
   3-tier adaptive A4 portrait sizing (spacious / standard / compact):
   - spacious: 1–9 effective rows (or term-breakdown-only annual transcript)
   - standard: 10–15 effective rows (e.g. 13 compulsory + 1 optional)
   - compact: 16+ effective rows
   Strictly scoped to .pd-ms-sheet.
   ========================================================================== */
.pd-ms-sheet {
  --p-ink: #090D16;
  --p-ink-2: #111827;
  --p-ink-3: #1E293B;
  --p-rule: #0F172A;
  --p-hair: #1E293B;
  --p-table-border: #1E293B;
  position: relative;
  border: 1.25pt solid var(--p-rule);
  padding: 1.4mm;
  background: transparent;
  box-sizing: border-box;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-ms-frame {
  position: relative;
  border: 0.45pt solid var(--p-hair);
  padding: 4.2mm 5mm 3.5mm;
  background: transparent;
  display: flex;
  flex-direction: column;
  min-height: 274mm;
  box-sizing: border-box;
}

.pd-ms-sheet--spacious .pd-ms-frame {
  padding: 5mm 5.5mm 4mm;
  min-height: 274mm;
}

.pd-ms-sheet--compact .pd-ms-frame {
  padding: 3.8mm 4.8mm 3.4mm;
  min-height: 274mm;
}

.pd-ms-preview-host .pd-ms-frame {
  min-height: auto;
}

.pd-ms-corner {
  position: absolute;
  width: 3.5mm;
  height: 3.5mm;
  pointer-events: none;
  z-index: 2;
}

.pd-ms-corner--tl {
  top: 1.2mm;
  left: 1.2mm;
  border-top: 1.2pt solid var(--p-rule);
  border-left: 1.2pt solid var(--p-rule);
}

.pd-ms-corner--tr {
  top: 1.2mm;
  right: 1.2mm;
  border-top: 1.2pt solid var(--p-rule);
  border-right: 1.2pt solid var(--p-rule);
}

.pd-ms-corner--bl {
  bottom: 1.2mm;
  left: 1.2mm;
  border-bottom: 1.2pt solid var(--p-rule);
  border-left: 1.2pt solid var(--p-rule);
}

.pd-ms-corner--br {
  bottom: 1.2mm;
  right: 1.2mm;
  border-bottom: 1.2pt solid var(--p-rule);
  border-right: 1.2pt solid var(--p-rule);
}

.pd-ms-sheet .pd-doc-content {
  display: flex;
  flex-direction: column;
  flex: 1;
}

/* Header & Title — Standard Tier (10–15 effective rows) */
.pd-ms-sheet .pd-header-full {
  margin-bottom: 0;
}

.pd-ms-sheet .pd-header-school-name {
  font-size: 17.5pt;
}

.pd-ms-sheet .pd-header-address-line {
  font-size: 9.5pt;
  margin-top: 0.5mm;
}

.pd-ms-sheet .pd-header-meta-line,
.pd-ms-sheet .pd-header-contact-line {
  font-size: 8.8pt;
  margin-top: 0.35mm;
}

.pd-ms-sheet .pd-double-rule {
  margin-top: 1.6mm;
  margin-bottom: 2mm;
}

.pd-ms-sheet .pd-title-wrap {
  margin-top: 0.3mm;
  margin-bottom: 2mm;
}

.pd-ms-sheet .pd-doc-title {
  display: inline-block;
  font-size: 12.2pt;
  letter-spacing: 0.06em;
  padding: 0.85mm 6mm;
  border-top: 0.75pt solid var(--p-rule);
  border-bottom: 0.75pt solid var(--p-rule);
  background: var(--p-fill);
}

.pd-ms-sheet .pd-meta-row {
  font-size: 8.6pt;
  margin-bottom: 1.8mm;
  padding: 0 0.5mm;
}

.pd-ms-sheet .pd-ms-meta-row--end {
  justify-content: flex-end;
}

/* Header & Title — Spacious Tier (1–9 effective rows) */
.pd-ms-sheet--spacious .pd-header-school-name {
  font-size: 18.5pt;
}

.pd-ms-sheet--spacious .pd-header-address-line {
  font-size: 10pt;
  margin-top: 0.7mm;
}

.pd-ms-sheet--spacious .pd-header-meta-line,
.pd-ms-sheet--spacious .pd-header-contact-line {
  font-size: 9.2pt;
  margin-top: 0.5mm;
}

.pd-ms-sheet--spacious .pd-double-rule {
  margin-top: 2mm;
  margin-bottom: 2.5mm;
}

.pd-ms-sheet--spacious .pd-title-wrap {
  margin-top: 0.5mm;
  margin-bottom: 2.6mm;
}

.pd-ms-sheet--spacious .pd-doc-title {
  font-size: 13pt;
  padding: 1mm 7mm;
}

.pd-ms-sheet--spacious .pd-meta-row {
  font-size: 8.8pt;
  margin-bottom: 2.2mm;
  padding: 0 0.5mm;
}

/* Header & Title — Compact Tier (16+ effective rows) */
.pd-ms-sheet--compact .pd-header-school-name {
  font-size: 16.5pt;
}

.pd-ms-sheet--compact .pd-header-address-line {
  font-size: 9pt;
  margin-top: 0.5mm;
}

.pd-ms-sheet--compact .pd-header-meta-line,
.pd-ms-sheet--compact .pd-header-contact-line {
  font-size: 8.4pt;
  margin-top: 0.4mm;
}

.pd-ms-sheet--compact .pd-double-rule {
  margin-top: 1.6mm;
  margin-bottom: 2mm;
}

.pd-ms-sheet--compact .pd-title-wrap {
  margin-top: 0.3mm;
  margin-bottom: 2mm;
}

.pd-ms-sheet--compact .pd-doc-title {
  font-size: 11.5pt;
  padding: 0.8mm 5.5mm;
}

.pd-ms-sheet--compact .pd-meta-row {
  font-size: 8.2pt;
  margin-bottom: 1.6mm;
  padding: 0 0.5mm;
}

/* Top Dual Block: Candidate Particulars + Top-Right Grading Scale */
.pd-ms-top-grid {
  display: grid;
  grid-template-columns: 1fr 44mm;
  gap: 2.8mm;
  align-items: stretch;
  margin-bottom: 2.6mm;
}

.pd-ms-sheet--spacious .pd-ms-top-grid {
  grid-template-columns: 1fr 46mm;
  gap: 3.2mm;
  margin-bottom: 3.5mm;
}

.pd-ms-sheet--compact .pd-ms-top-grid {
  grid-template-columns: 1fr 40mm;
  gap: 2.5mm;
  margin-bottom: 2.2mm;
}

.pd-ms-bio-card {
  display: flex;
  gap: 2.5mm;
  align-items: stretch;
  border: 0.6pt solid var(--p-table-border);
  border-top: 1.25pt solid var(--p-rule);
  padding: 1.8mm 2.5mm;
  background: var(--p-paper);
  min-width: 0;
}

.pd-ms-sheet--spacious .pd-ms-bio-card {
  padding: 2.4mm 3mm;
}

.pd-ms-sheet--compact .pd-ms-bio-card {
  padding: 1.8mm 2.2mm;
}

.pd-ms-bio-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 9pt;
  line-height: 1.32;
}

.pd-ms-sheet--spacious .pd-ms-bio-table {
  font-size: 9.5pt;
  line-height: 1.38;
}

.pd-ms-sheet--compact .pd-ms-bio-table {
  font-size: 8.2pt;
  line-height: 1.32;
}

.pd-ms-bio-card--has-photo .pd-ms-bio-table {
  font-size: 8pt;
}

.pd-ms-sheet--spacious .pd-ms-bio-card--has-photo .pd-ms-bio-table {
  font-size: 8.4pt;
}

.pd-ms-sheet--compact .pd-ms-bio-card--has-photo .pd-ms-bio-table {
  font-size: 7.5pt;
}

.pd-ms-bio-table tr:not(:last-child) td {
  border-bottom: 0.3pt solid rgba(15, 23, 42, 0.65);
}

.pd-ms-bio-table td {
  padding: 0.95mm 0.8mm;
  vertical-align: middle;
  color: var(--p-ink);
}

.pd-ms-sheet--spacious .pd-ms-bio-table td {
  padding: 1.25mm 0.9mm;
}

.pd-ms-sheet--compact .pd-ms-bio-table td {
  padding: 0.75mm 0.7mm;
}

.pd-ms-bio-label {
  color: var(--p-ink-2) !important;
  white-space: nowrap;
  width: 1%;
  padding-right: 0.9mm !important;
}

.pd-ms-bio-val {
  color: var(--p-ink);
}

.pd-ms-bio-table td:nth-child(2):not([colspan]) {
  padding-right: 2.5mm;
}

.pd-ms-bio-val--nowrap {
  white-space: nowrap;
}

.pd-ms-bio-att-grid {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 3mm;
  width: 100%;
}

.pd-ms-bio-att-item {
  white-space: nowrap;
}

.pd-ms-bio-name {
  font-size: 10.2pt;
  color: var(--p-ink);
}

.pd-ms-sheet--spacious .pd-ms-bio-name {
  font-size: 10.8pt;
}

.pd-ms-sheet--compact .pd-ms-bio-name {
  font-size: 9.2pt;
}

.pd-ms-bio-card--has-photo .pd-ms-bio-name {
  font-size: 9.2pt;
}

.pd-ms-sheet--spacious .pd-ms-bio-card--has-photo .pd-ms-bio-name {
  font-size: 9.6pt;
}

.pd-ms-sheet--compact .pd-ms-bio-card--has-photo .pd-ms-bio-name {
  font-size: 8.6pt;
}

.pd-ms-photo-box {
  width: 19.5mm;
  flex-shrink: 0;
  align-self: center;
  border: 0.6pt solid var(--p-table-border);
  padding: 0.6mm;
  background: var(--p-paper);
}

.pd-ms-photo-box img {
  width: 18mm;
  height: 22mm;
  object-fit: cover;
  object-position: top center;
  display: block;
}

.pd-ms-sheet--compact .pd-ms-photo-box {
  width: 18mm;
}

.pd-ms-sheet--compact .pd-ms-photo-box img {
  width: 16.5mm;
  height: 20.5mm;
}

.pd-ms-scale-box {
  border: 0.6pt solid var(--p-table-border);
  border-top: 1.25pt solid var(--p-rule);
  background: var(--p-paper);
  display: flex;
  flex-direction: column;
}

.pd-ms-scale-table {
  width: 100%;
  height: 100%;
  border-collapse: collapse;
  font-size: 7.2pt;
  line-height: 1.18;
}

.pd-ms-sheet--spacious .pd-ms-scale-table {
  font-size: 7.6pt;
}

.pd-ms-sheet--compact .pd-ms-scale-table {
  font-size: 6.7pt;
  line-height: 1.18;
}

.pd-ms-scale-table th {
  background: var(--p-fill) !important;
  color: var(--p-ink) !important;
  border: 0.4pt solid var(--p-table-border);
  border-top: none;
  border-bottom: 0.75pt solid var(--p-rule);
  padding: 0.75mm 0.9mm;
  text-align: center;
  font-size: 6.8pt;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.pd-ms-sheet--spacious .pd-ms-scale-table th {
  font-size: 7.2pt;
  padding: 0.95mm 1mm;
}

.pd-ms-sheet--compact .pd-ms-scale-table th {
  font-size: 6.4pt;
  padding: 0.7mm 0.8mm;
}

.pd-ms-scale-table th:first-child,
.pd-ms-scale-table td:first-child {
  border-left: none;
}

.pd-ms-scale-table th:last-child,
.pd-ms-scale-table td:last-child {
  border-right: none;
}

.pd-ms-scale-table tr:last-child td {
  border-bottom: none;
}

.pd-ms-scale-table td {
  border: 0.4pt solid var(--p-table-border);
  padding: 0.62mm 0.9mm;
  text-align: center;
  color: var(--p-ink);
  font-variant-numeric: tabular-nums;
}

.pd-ms-sheet--spacious .pd-ms-scale-table td {
  padding: 0.85mm 1mm;
}

.pd-ms-sheet--compact .pd-ms-scale-table td {
  padding: 0.55mm 0.8mm;
}

/* Subject Marks Table */
.pd-ms-sheet .pd-table.pd-ms-table {
  width: 100%;
  margin: 0;
  border-collapse: collapse;
  border: 0.85pt solid var(--p-rule);
}

.pd-ms-sheet .pd-table.pd-ms-table th {
  font-size: 7.8pt;
  padding: 1.45mm 1.4mm;
  line-height: 1.2;
}

.pd-ms-sheet .pd-table.pd-ms-table td {
  font-size: 8.7pt;
  padding: 1.25mm 1.7mm;
  line-height: 1.24;
}

.pd-ms-sheet--spacious .pd-table.pd-ms-table th {
  font-size: 8.4pt;
  padding: 1.95mm 1.8mm;
}

.pd-ms-sheet--spacious .pd-table.pd-ms-table td {
  font-size: 9.5pt;
  padding: 2.05mm 2.1mm;
  line-height: 1.3;
}

.pd-ms-sheet--compact .pd-table.pd-ms-table th {
  font-size: 6.9pt;
  padding: 1.05mm 1.1mm;
}

.pd-ms-sheet--compact .pd-table.pd-ms-table td {
  font-size: 7.6pt;
  padding: 0.95mm 1.2mm;
  line-height: 1.22;
}

.pd-ms-sheet .pd-table.pd-ms-table td.pd-ms-gpa-cell {
  vertical-align: middle;
  text-align: center;
  background: var(--p-fill) !important;
  border-left: 0.85pt solid var(--p-rule);
  width: 18.5mm;
}

.pd-ms-sheet--spacious .pd-table.pd-ms-table td.pd-ms-gpa-cell {
  width: 19.5mm;
}

.pd-ms-sheet--compact .pd-table.pd-ms-table td.pd-ms-gpa-cell {
  width: 17mm;
}

.pd-ms-gpa-val {
  font-size: 14.5pt;
  line-height: 1.1;
  color: var(--p-ink);
}

.pd-ms-sheet--spacious .pd-ms-gpa-val {
  font-size: 16pt;
}

.pd-ms-sheet--compact .pd-ms-gpa-val {
  font-size: 12.5pt;
}

.pd-ms-sheet .pd-table.pd-ms-table td.pd-ms-paired-cell {
  vertical-align: middle;
  text-align: center;
  background: var(--p-fill) !important;
}

.pd-ms-sheet .pd-table.pd-ms-table tr.pd-ms-subhead-row td {
  background: var(--p-fill) !important;
  color: var(--p-ink);
  font-size: 7.8pt;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 1.05mm 1.8mm;
  text-align: left;
  border-top: 0.9pt solid var(--p-rule);
}

.pd-ms-sheet--spacious .pd-table.pd-ms-table tr.pd-ms-subhead-row td {
  font-size: 8.2pt;
  padding: 1.4mm 2mm;
}

.pd-ms-sheet--compact .pd-table.pd-ms-table tr.pd-ms-subhead-row td {
  font-size: 7.3pt;
  padding: 1mm 1.6mm;
}

.pd-ms-sheet .pd-table.pd-ms-table td.pd-ms-fail-cell {
  color: var(--p-danger) !important;
  background: #FEF2F2 !important;
}

.pd-ms-sheet .pd-table.pd-ms-table td.pd-ms-bonus-cell {
  vertical-align: middle;
  text-align: center;
  background: var(--p-fill) !important;
  border-left: 0.85pt solid var(--p-rule);
}

.pd-ms-bonus-sub {
  display: block;
  font-size: 6.5pt;
  color: var(--p-ink-3);
  margin-top: 0.3mm;
  line-height: 1.1;
}

.pd-ms-sheet--compact .pd-ms-bonus-sub {
  font-size: 6pt;
}

/* Result Summary Ledger */
.pd-ms-summary {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  margin-top: 2.6mm;
  border: 0.75pt solid var(--p-rule);
  background: var(--p-fill);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-ms-sheet--spacious .pd-ms-summary {
  margin-top: 3.4mm;
}

.pd-ms-sheet--compact .pd-ms-summary {
  margin-top: 2mm;
}

.pd-ms-summary td {
  padding: 2mm 2mm;
  text-align: center;
  vertical-align: middle;
  border: 0.5pt solid var(--p-table-border);
  background: var(--p-fill);
}

.pd-ms-sheet--spacious .pd-ms-summary td {
  padding: 2.4mm 2.2mm;
}

.pd-ms-sheet--compact .pd-ms-summary td {
  padding: 1.7mm 2mm;
}

.pd-ms-summary-label {
  font-size: 7.2pt;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--p-ink-2);
}

.pd-ms-sheet--spacious .pd-ms-summary-label {
  font-size: 7.6pt;
}

.pd-ms-sheet--compact .pd-ms-summary-label {
  font-size: 6.8pt;
}

.pd-ms-summary-val {
  font-size: 10.8pt;
  color: var(--p-ink);
  margin-top: 0.5mm;
  line-height: 1.2;
}

.pd-ms-sheet--spacious .pd-ms-summary-val {
  font-size: 11.6pt;
  margin-top: 0.6mm;
}

.pd-ms-sheet--compact .pd-ms-summary-val {
  font-size: 9.6pt;
  margin-top: 0.4mm;
}

.pd-ms-notes-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 2mm 6mm;
  margin-top: 2mm;
  padding: 1.4mm 2.5mm;
  border: 0.5pt solid var(--p-hair);
  background: var(--p-paper);
  font-size: 8.2pt;
  color: var(--p-ink-2);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-ms-sheet--spacious .pd-ms-notes-bar {
  margin-top: 2.4mm;
  padding: 1.6mm 2.8mm;
  font-size: 8.6pt;
}

.pd-ms-sheet--compact .pd-ms-notes-bar {
  margin-top: 2mm;
  padding: 1.3mm 2.5mm;
  font-size: 7.8pt;
}

.pd-ms-term-wrap {
  margin-top: 3mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

/* Bottom Authentication & Footer */
.pd-ms-bottom {
  margin-top: auto;
  padding-top: 4.5mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-ms-sheet--spacious .pd-ms-bottom {
  padding-top: 5mm;
}

.pd-ms-sheet--compact .pd-ms-bottom {
  padding-top: 3.5mm;
}

.pd-ms-auth-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 5mm;
}

.pd-ms-qr-col {
  display: flex;
  align-items: flex-end;
  gap: 2.5mm;
  flex-shrink: 0;
}

.pd-ms-sheet .pd-signatures {
  margin-top: 0;
  padding-top: 0;
  gap: 5mm;
}

.pd-ms-sheet .pd-sig-space {
  height: 10.5mm;
}

.pd-ms-sheet--spacious .pd-sig-space {
  height: 12mm;
}

.pd-ms-sheet--compact .pd-sig-space {
  height: 9mm;
}

.pd-ms-sheet .pd-sig-line {
  border-top: 0.75pt solid var(--p-rule);
  padding-top: 1.4mm;
}

.pd-ms-sheet .pd-sig-title {
  font-size: 8.5pt;
}

.pd-ms-sheet--spacious .pd-sig-title {
  font-size: 8.9pt;
}

.pd-ms-sheet--compact .pd-sig-title {
  font-size: 8.2pt;
}

.pd-ms-sheet .pd-sig-sub {
  font-size: 7.5pt;
}

.pd-ms-sheet--spacious .pd-sig-sub {
  font-size: 7.9pt;
}

.pd-ms-sheet--compact .pd-sig-sub {
  font-size: 7.2pt;
}

.pd-ms-sheet .pd-footer {
  margin-top: 2.2mm;
  padding: 1.3mm 1.5mm 0;
  font-size: 7.2pt;
}

.pd-ms-sheet--compact .pd-footer {
  margin-top: 2mm;
  font-size: 7pt;
}

@media screen {
  .pd-page--minimal:has(.pd-ms-sheet),
  .pd-minimal-shell:has(.pd-ms-sheet) .pd-page {
    padding: 6mm 8mm;
    box-sizing: border-box;
  }
}

@media print {
  .pd-ms-sheet,
  .pd-ms-frame,
  .pd-ms-bio-card,
  .pd-ms-scale-box,
  .pd-ms-summary,
  .pd-ms-table td,
  .pd-ms-table th {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}

/* ==========================================================================
   Institutional Finance Document System (.pd-inv-*)
   Mirrors the Result Card (Marksheet) alignment, hairline borders, and pure
   monochrome paper-and-ink discipline (zero decorative color bars or boxes).
   ========================================================================== */

.pd-inv-sheet {
  position: relative;
  background: var(--p-paper);
  color: var(--p-ink);
  font-family: var(--p-font-sans);
  font-variant-numeric: tabular-nums;
}

/* Result-Card-style Structured Bio Table */
.pd-inv-bio-card {
  border: 0.6pt solid var(--p-table-border);
  border-top: 1.25pt solid var(--p-rule);
  padding: 2mm 2.8mm;
  background: var(--p-paper);
  margin-bottom: 3.5mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-inv-sheet--compact .pd-inv-bio-card {
  padding: 1.3mm 2.2mm;
  margin-bottom: 2mm;
}

.pd-inv-bio-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 9.2pt;
  line-height: 1.35;
}

.pd-inv-sheet--compact .pd-inv-bio-table {
  font-size: 8pt;
  line-height: 1.28;
}

.pd-inv-bio-table tr:not(:last-child) td {
  border-bottom: 0.3pt solid rgba(15, 23, 42, 0.6);
}

.pd-inv-bio-table td {
  padding: 1.05mm 0.9mm;
  vertical-align: middle;
  color: var(--p-ink);
}

.pd-inv-sheet--compact .pd-inv-bio-table td {
  padding: 0.65mm 0.7mm;
}

.pd-inv-bio-label {
  color: var(--p-ink-2) !important;
  white-space: nowrap;
  width: 1%;
  padding-right: 1.2mm !important;
}

.pd-inv-bio-val {
  color: var(--p-ink);
}

.pd-inv-bio-table td:nth-child(2):not([colspan]) {
  padding-right: 4mm;
  width: 44%;
}

.pd-inv-bio-val--nowrap {
  white-space: nowrap;
}

.pd-inv-bio-name {
  font-size: 10.2pt;
  color: var(--p-ink);
}

.pd-inv-sheet--compact .pd-inv-bio-name {
  font-size: 8.9pt;
}

/* Crisp Institutional Line-Item Ledger Table */
.pd-inv-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--p-font-sans);
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
  font-size: 9.2pt;
  line-height: 1.38;
  margin-bottom: 0;
  background: var(--p-paper);
  border: 0.85pt solid var(--p-rule);
}

.pd-inv-sheet--compact .pd-inv-table {
  font-size: 8.1pt;
  line-height: 1.3;
}

.pd-inv-table thead {
  display: table-header-group;
}

.pd-inv-table tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-inv-table th {
  background-color: var(--p-fill) !important;
  color: var(--p-ink) !important;
  font-size: 8pt;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  padding: 1.8mm 2.4mm;
  border: 0.5pt solid var(--p-table-border);
  border-bottom: 0.85pt solid var(--p-rule);
  text-align: left;
  vertical-align: middle;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-inv-sheet--compact .pd-inv-table th {
  font-size: 7pt;
  padding: 1.1mm 1.8mm;
}

.pd-inv-table td {
  padding: 1.8mm 2.4mm;
  border: 0.5pt solid var(--p-table-border);
  color: var(--p-ink);
  vertical-align: middle;
}

.pd-inv-sheet--compact .pd-inv-table td {
  padding: 1.1mm 1.8mm;
}

.pd-inv-table th.pd-text-right,
.pd-inv-table td.pd-text-right {
  text-align: right;
}

.pd-inv-table th.pd-text-center,
.pd-inv-table td.pd-text-center {
  text-align: center;
}

.pd-inv-table tfoot tr td {
  border-top: 0.85pt solid var(--p-rule);
  background-color: var(--p-fill) !important;
  padding: 1.7mm 2.4mm;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

/* Flush Docked Summary Area (table-collapsed so Chrome Print Preview paints every border on top) */
.pd-inv-footer-grid {
  display: table;
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  border: 0.85pt solid var(--p-rule);
  border-top: none;
  background: var(--p-paper);
  margin-bottom: 4mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-inv-sheet--compact .pd-inv-footer-grid {
  margin-bottom: 2mm;
}

.pd-inv-words-cell {
  display: table-cell;
  vertical-align: middle;
  padding: 2.2mm 2.8mm;
  border-right: 0.75pt solid var(--p-rule);
  border-bottom: 0.85pt solid var(--p-rule);
}

.pd-inv-sheet--compact .pd-inv-words-cell {
  padding: 1.4mm 2.2mm;
}

.pd-inv-totals-cell {
  display: table-cell;
  width: 66mm;
  vertical-align: middle;
  padding: 0;
  border-right: 0.85pt solid var(--p-rule);
  border-bottom: 0.85pt solid var(--p-rule);
  background-clip: padding-box;
}

.pd-inv-sheet--compact .pd-inv-totals-cell {
  width: 58mm;
}

.pd-inv-total-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 2.5mm;
  padding: 1.35mm 2.6mm;
  font-size: 8.8pt;
  color: var(--p-ink-2);
  background: transparent;
  border-bottom: 0.5pt solid var(--p-table-border);
}

.pd-inv-sheet--compact .pd-inv-total-row {
  padding: 0.85mm 2mm;
  font-size: 7.8pt;
}

.pd-inv-total-row:last-child {
  border-bottom: none;
}

.pd-inv-total-row--paid {
  background: var(--p-fill) !important;
  background-clip: padding-box;
  color: var(--p-ink) !important;
  border-top: 0.75pt solid var(--p-rule);
  border-bottom: 0.75pt solid var(--p-rule);
  padding: 1.65mm 2.6mm;
  font-size: 9.8pt;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-inv-total-row--paid:first-child {
  border-top: none;
}

.pd-inv-total-row--paid:last-child {
  border-bottom: none;
}

.pd-inv-sheet--compact .pd-inv-total-row--paid {
  padding: 1.05mm 2mm;
  font-size: 8.6pt;
}

.pd-inv-total-row--due {
  color: var(--p-danger) !important;
  background: transparent;
  border-top: 0.75pt solid var(--p-rule);
}

.pd-inv-total-row--paid + .pd-inv-total-row--due {
  border-top: none;
}

/* Payslip 2-Column Monochrome Earnings & Deductions Table */
.pd-payslip-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  border: 0.85pt solid var(--p-rule);
  overflow: hidden;
  background: var(--p-paper);
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-payslip-panel {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  background: var(--p-paper);
}

.pd-payslip-panel:first-child {
  border-right: 0.75pt solid var(--p-rule);
}

.pd-payslip-panel-head {
  background: var(--p-fill) !important;
  padding: 1.7mm 2.6mm;
  border-bottom: 0.8pt solid var(--p-rule);
  font-size: 8pt;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--p-ink);
  display: flex;
  justify-content: space-between;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-payslip-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 2mm;
  padding: 1.5mm 2.6mm;
  font-size: 8.8pt;
  border-bottom: 0.35pt solid rgba(15, 23, 42, 0.55);
}

.pd-payslip-row:last-child {
  border-bottom: none;
}

.pd-payslip-subtotal {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 1.7mm 2.6mm;
  background: var(--p-fill) !important;
  border-top: 0.75pt solid var(--p-rule);
  font-size: 9pt;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

/* Monochrome Summary Strip (mirrors .pd-ms-summary) */
.pd-inv-summary-strip {
  width: 100%;
  border-collapse: collapse;
  border: 0.8pt solid var(--p-rule);
  background: var(--p-fill) !important;
  margin-bottom: 4mm;
  break-inside: avoid;
  page-break-inside: avoid;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-inv-summary-strip td {
  padding: 2mm 2.6mm;
  text-align: center;
  border-right: 0.5pt solid var(--p-table-border);
  vertical-align: middle;
}

.pd-inv-summary-strip td:last-child {
  border-right: none;
}

.pd-inv-summary-label {
  font-size: 7.4pt;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--p-ink-2);
  margin-bottom: 0.6mm;
}

.pd-inv-summary-val {
  font-size: 11.5pt;
  color: var(--p-ink);
  line-height: 1.15;
}

.pd-inv-summary-sub {
  font-size: 7.2pt;
  color: var(--p-ink-3);
  margin-top: 0.5mm;
}

/* Baseline-aligned QR + Signature Block (mirrors .pd-ms-auth-row) */
.pd-inv-auth-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 6mm;
  margin-top: 8mm;
  break-inside: avoid;
  page-break-inside: avoid;
}

.pd-inv-sheet--compact .pd-inv-auth-row {
  margin-top: 2.5mm;
  gap: 4mm;
}

.pd-inv-auth-row .pd-signatures {
  margin-top: 0 !important;
  padding-top: 0 !important;
  gap: 8mm;
}

.pd-inv-sheet--compact .pd-inv-auth-row .pd-signatures {
  gap: 5mm;
}

.pd-inv-auth-row .pd-sig-space {
  height: 11mm;
}

.pd-inv-sheet--compact .pd-inv-auth-row .pd-sig-space {
  height: 7.5mm;
}

.pd-inv-auth-row .pd-sig-line {
  border-top: 0.65pt solid var(--p-rule);
  padding-top: 1.2mm;
}

@media print {
  .pd-inv-sheet,
  .pd-inv-bio-card,
  .pd-inv-table th,
  .pd-inv-table td,
  .pd-inv-footer-grid,
  .pd-inv-total-row--paid,
  .pd-payslip-panel-head,
  .pd-payslip-subtotal,
  .pd-inv-summary-strip {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}

`;

/**
 * Opt-in Ornate Heritage Certificate & Document CSS.
 * Injected into wrapInPrintHtml ONLY when options.theme === "ornate".
 * Kept separate from PRINT_DOCS_CSS to guarantee 100% R2 Daily Attendance byte-invariance.
 */
export const PRINT_ORNATE_CSS = `
/* ==========================================================================
   Opt-In Ornate Heritage Certificate & Document Theme (.pd-page--ornate)
   ========================================================================== */

.pd-page--ornate,
.pd-ornate-shell,
.pd-ornate-frame,
.pd-ornate-compact,
.pd-ornate-card,
.pd-ornate-pos {
  --p-paper: #FAF6EC;
  --p-ink: #0D1724;
  --p-ink-2: #1E293B;
  --p-ink-3: #273447;
  --p-rule: #8A651D;
  --p-hair: rgba(138, 101, 29, 0.72);
  --p-table-border: rgba(110, 79, 18, 0.85);
  --p-fill: rgba(197, 155, 66, 0.11);
  --p-fill-2: rgba(197, 155, 66, 0.18);
  --p-accent: #8C6818;
  --p-border: #B8923A;
  --p-ornate-ivory: #FDFBF5;
  --p-ornate-ivory-mid: #FAF6EC;
  --p-ornate-ivory-edge: #F3EAD3;
  --p-ornate-gold: #C59B42;
  --p-ornate-gold-light: #E2C374;
  --p-ornate-bronze: #8A651D;
  --p-ornate-bronze-dark: #6E4F12;
  --p-ornate-ink: #0D1724;
  --p-ornate-ink-2: #1E293B;
  color: var(--p-ornate-ink);
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-page--ornate,
.pd-ornate-frame {
  position: relative;
  background-color: #FAF6EC !important;
  background-image: radial-gradient(ellipse at center, #FDFBF5 0%, #FAF6EC 64%, #F3EAD3 100%) !important;
}

.pd-ornate--ink-saver,
.pd-ornate--ink-saver .pd-ornate-frame,
.pd-ornate--ink-saver .pd-ornate-chrome {
  background-color: #FFFFFF !important;
  background-image: none !important;
}

.pd-page.pd-page--ornate {
  padding: 7.5mm 10.5mm;
}

.pd-page.pd-page--ornate.pd-ornate--compact {
  padding: 5.5mm 6.5mm;
}

.pd-page.pd-page--ornate.pd-ornate--card {
  padding: 5mm 6.5mm;
}

.pd-page.pd-page--ornate.pd-ornate--pos {
  padding: 3.5mm;
  width: 76mm;
  max-width: 76mm;
  margin: 0 auto;
  box-sizing: border-box;
  background-color: #FFFDF8 !important;
  background-image: none !important;
}

.pd-page.pd-page--ornate.pd-page--ornate-flow,
.pd-page.pd-page--ornate:has(> .pd-ornate-flow) {
  padding: 0 10.5mm;
}

.pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--compact,
.pd-page.pd-page--ornate.pd-ornate--compact:has(> .pd-ornate-flow) {
  padding: 0 6.5mm;
}

.pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--card,
.pd-page.pd-page--ornate.pd-ornate--card:has(> .pd-ornate-flow) {
  padding: 0 6.5mm !important;
}

.pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--pos,
.pd-page.pd-page--ornate.pd-ornate--pos:has(> .pd-ornate-flow) {
  padding: 0 3.5mm;
}

.pd-page.pd-page--ornate-host {
  padding: 0 !important;
  margin: 0 !important;
  background: transparent !important;
  width: 100% !important;
  max-width: none !important;
  min-height: 0 !important;
  box-shadow: none !important;
}

.pd-ornate-shell {
  position: relative;
}

.pd-ornate-shell.pd-ornate--pos {
  width: 76mm;
  max-width: 76mm;
  margin: 0 auto;
  box-sizing: border-box;
}

.pd-ornate-shell > .pd-page {
  position: relative;
  z-index: 1;
  background: transparent !important;
  box-shadow: none !important;
  padding: 9mm 9.5mm !important;
}

.pd-ornate-shell.pd-ornate--compact > .pd-page {
  padding: 5.5mm 6mm !important;
}

.pd-ornate-shell.pd-ornate--card > .pd-page {
  padding: 4.5mm 6mm !important;
}

.pd-ornate-shell.pd-ornate--pos > .pd-page {
  padding: 3.5mm 3.5mm !important;
}

.pd-ornate-shell.pd-ornate--has-crest > .pd-page {
  padding-top: 16.5mm !important;
}

.pd-ornate-shell.pd-ornate--has-seal > .pd-page {
  padding-bottom: 16.5mm !important;
}

.pd-ornate-shell > .pd-page.pd-page--ornate-flow,
.pd-ornate-shell > .pd-page:has(> .pd-ornate-flow) {
  padding: 0 9.5mm !important;
}

.pd-ornate-shell.pd-ornate--certificate > .pd-page.pd-page--ornate-flow,
.pd-ornate-shell.pd-ornate--certificate > .pd-page:has(> .pd-ornate-flow) {
  padding: 0 10mm !important;
}

.pd-ornate-shell > .pd-desk-page {
  position: relative;
  z-index: 1;
  background: transparent !important;
  padding: 0 !important;
}

.pd-ornate-chrome {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
  background-color: #FAF6EC !important;
  background-image: radial-gradient(ellipse at center, #FDFBF5 0%, #FAF6EC 64%, #F3EAD3 100%) !important;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-ornate-chrome--pos {
  background-color: #FFFDF8 !important;
  background-image: none !important;
}

.pd-ornate-chrome--local {
  position: absolute !important;
  inset: 0 !important;
}

.pd-ornate-guilloche {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
}

.pd-ornate-guilloche-svg {
  width: 148mm;
  height: 148mm;
  max-width: 88%;
  max-height: 88%;
  display: block;
}

.pd-ornate-chrome--compact .pd-ornate-guilloche-svg,
.pd-ornate-chrome--card .pd-ornate-guilloche-svg {
  width: 90mm;
  height: 90mm;
}

.pd-ornate-chrome--pos .pd-ornate-guilloche-svg {
  width: 48mm;
  height: 48mm;
}

.pd-ornate-guilloche-logo {
  position: absolute;
  width: 34mm;
  height: 34mm;
  object-fit: contain;
  opacity: 0.45;
  filter: sepia(60%) contrast(95%);
}

.pd-ornate-border-outer {
  position: absolute;
  inset: 0;
  border: 0.8pt solid #7A5814;
  z-index: 1;
}

.pd-ornate-lattice {
  position: absolute;
  z-index: 1;
  background-color: #FAF6EC;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'%3E%3Cg fill='none' stroke-linecap='square'%3E%3Cpath d='M0,0 L20,20 M-10,10 L10,30 M10,-10 L30,10 M20,0 L0,20 M10,-10 L-10,10 M30,10 L10,30' stroke='%237E5B14' stroke-width='2.1'/%3E%3Cpath d='M0,0 L20,20 M-10,10 L10,30 M10,-10 L30,10 M20,0 L0,20 M10,-10 L-10,10 M30,10 L10,30' stroke='%23C89E44' stroke-width='1.3'/%3E%3Cpath d='M0,0 L20,20 M-10,10 L10,30 M10,-10 L30,10 M20,0 L0,20 M10,-10 L-10,10 M30,10 L10,30' stroke='%23EDD58E' stroke-width='0.55'/%3E%3C/g%3E%3Ccircle cx='10' cy='10' r='0.95' fill='%238A651D'/%3E%3Ccircle cx='0' cy='0' r='0.95' fill='%238A651D'/%3E%3Ccircle cx='20' cy='0' r='0.95' fill='%238A651D'/%3E%3Ccircle cx='0' cy='20' r='0.95' fill='%238A651D'/%3E%3Ccircle cx='20' cy='20' r='0.95' fill='%238A651D'/%3E%3C/svg%3E");
  background-size: 2.8mm 2.8mm;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-ornate-lattice--top {
  top: 1.1mm;
  left: 1.1mm;
  right: 1.1mm;
  height: 2.8mm;
  border-top: 0.45pt solid #8A651D;
  border-bottom: 0.45pt solid #8A651D;
  background-repeat: repeat-x;
}

.pd-ornate-lattice--bottom {
  bottom: 1.1mm;
  left: 1.1mm;
  right: 1.1mm;
  height: 2.8mm;
  border-top: 0.45pt solid #8A651D;
  border-bottom: 0.45pt solid #8A651D;
  background-repeat: repeat-x;
}

.pd-ornate-lattice--left {
  top: 1.1mm;
  bottom: 1.1mm;
  left: 1.1mm;
  width: 2.8mm;
  border-left: 0.45pt solid #8A651D;
  border-right: 0.45pt solid #8A651D;
  background-repeat: repeat-y;
}

.pd-ornate-lattice--right {
  top: 1.1mm;
  bottom: 1.1mm;
  right: 1.1mm;
  width: 2.8mm;
  border-left: 0.45pt solid #8A651D;
  border-right: 0.45pt solid #8A651D;
  background-repeat: repeat-y;
}

.pd-ornate-border-inner {
  position: absolute;
  inset: 4.7mm;
  border: 0.55pt solid #9E7928;
  z-index: 1;
}

.pd-ornate-border-hair {
  position: absolute;
  inset: 5.4mm;
  border: 0.35pt solid #C8A44D;
  z-index: 1;
}

.pd-ornate-chrome--compact .pd-ornate-lattice,
.pd-ornate-chrome--card .pd-ornate-lattice {
  background-size: 1.9mm 1.9mm;
}
.pd-ornate-chrome--compact .pd-ornate-lattice--top,
.pd-ornate-chrome--compact .pd-ornate-lattice--bottom,
.pd-ornate-chrome--card .pd-ornate-lattice--top,
.pd-ornate-chrome--card .pd-ornate-lattice--bottom {
  top: 0.7mm;
  bottom: auto;
  left: 0.7mm;
  right: 0.7mm;
  height: 1.9mm;
}
.pd-ornate-chrome--compact .pd-ornate-lattice--bottom,
.pd-ornate-chrome--card .pd-ornate-lattice--bottom {
  top: auto;
  bottom: 0.7mm;
}
.pd-ornate-chrome--compact .pd-ornate-lattice--left,
.pd-ornate-chrome--compact .pd-ornate-lattice--right,
.pd-ornate-chrome--card .pd-ornate-lattice--left,
.pd-ornate-chrome--card .pd-ornate-lattice--right {
  top: 0.7mm;
  bottom: 0.7mm;
  left: 0.7mm;
  right: auto;
  width: 1.9mm;
}
.pd-ornate-chrome--compact .pd-ornate-lattice--right,
.pd-ornate-chrome--card .pd-ornate-lattice--right {
  left: auto;
  right: 0.7mm;
}
.pd-ornate-chrome--compact .pd-ornate-border-inner,
.pd-ornate-chrome--card .pd-ornate-border-inner {
  inset: 3.1mm;
}
.pd-ornate-chrome--compact .pd-ornate-border-hair,
.pd-ornate-chrome--card .pd-ornate-border-hair {
  inset: 3.6mm;
}

.pd-ornate-chrome--pos .pd-ornate-lattice {
  display: none;
}
.pd-ornate-chrome--pos .pd-ornate-border-outer {
  border: 0.9pt solid #6E4F12;
}
.pd-ornate-chrome--pos .pd-ornate-border-inner {
  inset: 1.2mm;
  border: 0.45pt solid #9E7928;
}
.pd-ornate-chrome--pos .pd-ornate-border-hair {
  display: none;
}

.pd-ornate-corner {
  position: absolute;
  z-index: 2;
  pointer-events: none;
  line-height: 0;
}

.pd-ornate-corner--tl { top: 0.3mm; left: 0.3mm; }
.pd-ornate-corner--tr { top: 0.3mm; right: 0.3mm; }
.pd-ornate-corner--bl { bottom: 0.3mm; left: 0.3mm; }
.pd-ornate-corner--br { bottom: 0.3mm; right: 0.3mm; }

.pd-ornate-chrome--pos .pd-ornate-corner--tl { top: 0.2mm; left: 0.2mm; }
.pd-ornate-chrome--pos .pd-ornate-corner--tr { top: 0.2mm; right: 0.2mm; }
.pd-ornate-chrome--pos .pd-ornate-corner--bl { bottom: 0.2mm; left: 0.2mm; }
.pd-ornate-chrome--pos .pd-ornate-corner--br { bottom: 0.2mm; right: 0.2mm; }

.pd-ornate-top-arch {
  position: absolute;
  top: 0.3mm;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  line-height: 0;
  pointer-events: none;
}

.pd-ornate-bottom-arch {
  position: absolute;
  bottom: 0.3mm;
  left: 50%;
  transform: translateX(-50%);
  z-index: 3;
  line-height: 0;
  pointer-events: none;
}

.pd-ornate-crest {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto;
}

.pd-ornate-crest-logo {
  position: absolute;
  top: 56%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: 38%;
  height: 38%;
  max-width: 6.2mm;
  max-height: 6.2mm;
  box-sizing: border-box;
  border-radius: 50%;
  overflow: hidden;
  object-fit: contain;
  background: #FDFBF5;
  padding: 0.3mm;
  border: 0.4pt solid #8A651D;
  font-size: 0;
  line-height: 0;
  color: transparent;
}

.pd-ornate-crest--arch .pd-ornate-crest-logo {
  top: 59%;
  width: 15%;
  height: 36%;
  max-width: 6.2mm;
  max-height: 6.2mm;
}

.pd-seal-gold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  position: relative;
  line-height: 0;
}

.pd-sig-center-seal {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 1mm;
  flex-shrink: 0;
}

.pd-ornate-flow {
  display: table;
  width: 100%;
  border-collapse: collapse;
  border: none !important;
  margin: 0 !important;
  padding: 0 !important;
  background: transparent !important;
  table-layout: fixed;
  position: relative;
  z-index: 1;
}

.pd-ornate-flow-head {
  display: table-header-group;
  background: transparent !important;
}

.pd-ornate-flow-body {
  display: table-row-group;
  background: transparent !important;
}

.pd-ornate-flow-foot {
  display: table-footer-group;
  background: transparent !important;
}

.pd-ornate-flow-row {
  display: table-row;
  background: transparent !important;
}

.pd-ornate-flow-cell {
  display: table-cell;
  vertical-align: top;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
}

.pd-ornate-flow-spacer {
  display: table-cell;
  height: 10mm;
  line-height: 10mm;
  font-size: 1pt;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
  color: transparent;
  overflow: hidden;
}

.pd-ornate--has-crest .pd-ornate-flow-head .pd-ornate-flow-spacer {
  height: 15.5mm;
  line-height: 15.5mm;
}

.pd-ornate--has-seal .pd-ornate-flow-foot .pd-ornate-flow-spacer {
  height: 22mm;
  line-height: 22mm;
}

.pd-ornate--compact .pd-ornate-flow-spacer {
  height: 6mm;
  line-height: 6mm;
}

.pd-ornate--pos .pd-ornate-flow-spacer {
  height: 3.5mm;
  line-height: 3.5mm;
}

.pd-ornate-frame {
  box-sizing: border-box;
}

.pd-ornate-frame-body {
  position: relative;
  z-index: 1;
}

.pd-ornate--certificate {
  padding: 0 10mm;
}

.pd-page--ornate.pd-ornate--certificate {
  min-height: 278mm;
}

.pd-page--ornate.pd-ornate--certificate.pd-ornate--is-landscape {
  width: 297mm;
  max-width: 297mm;
  min-height: 192mm;
}

.pd-ornate--document,
.pd-ornate--flow {
  padding: 0 9.5mm;
}

.pd-page--ornate.pd-ornate--landscape,
.pd-page--ornate.pd-ornate--is-landscape {
  width: 297mm;
  max-width: 297mm;
}

.pd-ornate--compact {
  padding: 0 6mm;
}

.pd-ornate-frame.pd-ornate--compact {
  padding: 5.5mm 6mm;
}

.pd-ornate-frame.pd-ornate--certificate {
  padding: 15mm 10mm 16mm;
  min-height: 275mm;
}

.pd-ornate-frame.pd-ornate--certificate.pd-ornate--is-landscape {
  min-height: 188mm;
}

.pd-ornate-frame.pd-ornate--document,
.pd-ornate-frame.pd-ornate--flow {
  padding: 8.5mm 9.5mm;
}

.pd-ornate-frame.pd-ornate--pos {
  width: 74mm;
  padding: 3.5mm 3mm;
  background-color: #FFFDF8 !important;
  background-image: none !important;
}

.pd-id-card.pd-ornate--card {
  width: 53.98mm;
  height: 85.6mm;
  box-sizing: border-box;
  overflow: hidden;
  background-color: #FAF6EC !important;
  background-image: radial-gradient(ellipse at center, #FDFBF5 0%, #FAF6EC 68%, #F3EAD3 100%) !important;
  border: 0.75pt solid #8A651D;
  box-shadow: inset 0 0 0 0.7mm #FAF6EC, inset 0 0 0 1.05mm #C59B42;
}

.pd-id-card.pd-ornate--card .pd-id-stripe {
  background: linear-gradient(90deg, #7A5814 0%, #D9B45A 50%, #7A5814 100%) !important;
}

.pd-desk-slip.pd-ornate--card {
  height: 64mm;
  box-sizing: border-box;
  overflow: hidden;
  background-color: #FAF6EC !important;
  background-image: radial-gradient(ellipse at center, #FDFBF5 0%, #FAF6EC 68%, #F3EAD3 100%) !important;
  border: 0.75pt solid #8A651D;
  box-shadow: inset 0 0 0 0.7mm #FAF6EC, inset 0 0 0 1.05mm #C59B42;
}

.pd-header-full--ornate .pd-header-school-name,
.pd-header-compact--ornate .pd-header-compact-info h2,
.pd-page--ornate .pd-header-school-name,
.pd-page--ornate .pd-header-compact-info h2,
.pd-ornate-shell .pd-header-school-name,
.pd-ornate-shell .pd-header-compact-info h2,
.pd-ornate-frame .pd-header-school-name,
.pd-ornate-frame .pd-header-compact-info h2 {
  color: var(--p-ornate-ink);
  text-transform: none;
}

.pd-page--ornate .pd-doc-title,
.pd-ornate-shell .pd-doc-title,
.pd-ornate-frame .pd-doc-title {
  color: var(--p-ornate-bronze-dark);
}

.pd-title-wrap--ornate .pd-doc-title {
  color: #70500D;
  letter-spacing: 0.05em;
}

.pd-title-wrap--certificate .pd-doc-title {
  font-size: 14.5pt;
  letter-spacing: 0.07em;
  color: #6E4F12;
}

.pd-double-rule--ornate {
  border-top: 1pt solid #8A651D;
  box-shadow: 0 1.5pt 0 #FAF6EC, 0 2pt 0 #C59B42;
  margin-bottom: 4mm;
}

.pd-header-compact--ornate {
  border-bottom-color: #9E7928;
}

.pd-meta-row--ornate {
  color: var(--p-ornate-ink-2);
}

.pd-page--ornate .pd-double-rule,
.pd-page--ornate .pd-header-compact,
.pd-ornate-shell .pd-double-rule,
.pd-ornate-shell .pd-header-compact,
.pd-ornate-frame .pd-double-rule,
.pd-ornate-frame .pd-header-compact {
  border-color: #9E7928;
}

.pd-page--ornate .pd-table,
.pd-page--ornate .pd-table-dense,
.pd-ornate-shell .pd-table,
.pd-ornate-shell .pd-table-dense,
.pd-ornate-frame .pd-table,
.pd-ornate-frame .pd-table-dense {
  background: rgba(253, 251, 245, 0.86) !important;
  border-color: #8A651D;
}

.pd-page--ornate .pd-table th,
.pd-page--ornate .pd-table-dense th,
.pd-ornate-shell .pd-table th,
.pd-ornate-shell .pd-table-dense th,
.pd-ornate-frame .pd-table th,
.pd-ornate-frame .pd-table-dense th {
  background-color: rgba(197, 155, 66, 0.16) !important;
  border-color: rgba(110, 79, 18, 0.92);
  border-bottom-color: #8A651D;
  color: #172536 !important;
}

.pd-page--ornate .pd-table td,
.pd-page--ornate .pd-table-dense td,
.pd-ornate-shell .pd-table td,
.pd-ornate-shell .pd-table-dense td,
.pd-ornate-frame .pd-table td,
.pd-ornate-frame .pd-table-dense td {
  border-color: rgba(110, 79, 18, 0.82);
}

.pd-page--ornate .pd-table tr.pd-total-row td,
.pd-ornate-shell .pd-table tr.pd-total-row td,
.pd-ornate-frame .pd-table tr.pd-total-row td {
  background-color: rgba(197, 155, 66, 0.14) !important;
  border-top-color: #8A651D;
}

.pd-page--ornate .pd-form-section-banner,
.pd-ornate-shell .pd-form-section-banner,
.pd-ornate-frame .pd-form-section-banner {
  background-color: rgba(197, 155, 66, 0.14) !important;
  border-left-color: #8C6818;
  color: #172536 !important;
}

.pd-page--ornate .pd-words-box,
.pd-ornate-shell .pd-words-box,
.pd-ornate-frame .pd-words-box {
  border-left-color: #8A651D;
}

.pd-page--ornate .pd-sig-line,
.pd-ornate-shell .pd-sig-line,
.pd-ornate-frame .pd-sig-line {
  border-top-color: #8A651D;
}

.pd-page--ornate .pd-footer,
.pd-ornate-shell .pd-footer,
.pd-ornate-frame .pd-footer,
.pd-footer--ornate {
  border-top-color: rgba(138, 101, 29, 0.42);
  color: #1E293B;
}

.pd-page--ornate .pd-cut-line,
.pd-cut-divider--ornate .pd-cut-line {
  border-top-color: #9E7928;
}

.pd-page--ornate .pd-cut-badge,
.pd-cut-divider--ornate .pd-cut-badge {
  background: #FAF6EC;
  color: #6E4F12;
}

.pd-page--ornate .pd-qr-svg,
.pd-ornate-shell .pd-qr-svg,
.pd-ornate-frame .pd-qr-svg {
  background: #ffffff;
  border: 0.5pt solid #B8923A;
  padding: 0.5mm;
}

.pd-page--ornate .pd-cert-frame,
.pd-ornate-shell .pd-cert-frame,
.pd-ornate-frame .pd-cert-frame {
  background: transparent !important;
  border: none !important;
  padding: 0 !important;
  min-height: 156mm;
}

.pd-page--ornate .pd-cert-inner-frame,
.pd-ornate-shell .pd-cert-inner-frame,
.pd-ornate-frame .pd-cert-inner-frame {
  background: transparent !important;
  border: none !important;
  padding: 2mm 6mm !important;
  min-height: 152mm;
}

.pd-ornate--landscape .pd-cert-frame,
.pd-ornate--is-landscape .pd-cert-frame {
  min-height: 112mm;
}

.pd-ornate--landscape .pd-cert-inner-frame,
.pd-ornate--is-landscape .pd-cert-inner-frame {
  min-height: 108mm;
}

.pd-page--ornate .pd-notice-frame,
.pd-ornate-shell .pd-notice-frame,
.pd-ornate-frame .pd-notice-frame {
  background: transparent !important;
  border-top-color: #8A651D;
}

.pd-page--ornate .pd-receipt-compact,
.pd-ornate-shell .pd-receipt-compact,
.pd-ornate-frame .pd-receipt-compact {
  background: rgba(253, 251, 245, 0.72) !important;
  border-color: rgba(158, 121, 40, 0.55);
}

.pd-page--ornate .pd-admit-card,
.pd-ornate-shell .pd-admit-card,
.pd-ornate-frame .pd-admit-card {
  background: transparent !important;
}

@media print {
  .pd-page.pd-page--ornate {
    padding: 7.5mm 10.5mm !important;
    margin: 0 !important;
    min-height: 0 !important;
    width: 100% !important;
    max-width: 100% !important;
  }

  .pd-page.pd-page--ornate.pd-ornate--compact {
    padding: 5.5mm 6.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-ornate--card {
    padding: 5mm 6.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-page--ornate-flow,
  .pd-page.pd-page--ornate:has(> .pd-ornate-flow) {
    padding: 0 10.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--compact,
  .pd-page.pd-page--ornate.pd-ornate--compact:has(> .pd-ornate-flow) {
    padding: 0 6.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--card,
  .pd-page.pd-page--ornate.pd-ornate--card:has(> .pd-ornate-flow) {
    padding: 0 6.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-ornate--pos {
    padding: 3.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-page--ornate-flow.pd-ornate--pos,
  .pd-page.pd-page--ornate.pd-ornate--pos:has(> .pd-ornate-flow) {
    padding: 0 3.5mm !important;
  }

  .pd-page.pd-page--ornate.pd-ornate--pos,
  .pd-ornate-shell.pd-ornate--pos,
  .pd-ornate-frame.pd-ornate--pos {
    width: 76mm !important;
    max-width: 76mm !important;
    margin: 0 auto !important;
    box-sizing: border-box !important;
  }

  .pd-ornate-chrome {
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
  }

  .pd-ornate-chrome--local,
  .pd-ornate-chrome--pos {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
  }
}

/* ==========================================================================
   Luxury Certificate Typography (Certificates Only: Cinzel + Playfair + Cormorant)
   ========================================================================== */
.pd-ornate--certificate {
  --p-cert-display: "Cinzel", "Cormorant Garamond", Georgia, serif;
  --p-cert-name: "Playfair Display", "Cinzel", Georgia, serif;
  --p-cert-serif: "Cormorant Garamond", Georgia, "Times New Roman", serif;
}

.pd-ornate--certificate .pd-title-wrap--certificate .pd-doc-title,
.pd-ornate--certificate .pd-cert-luxury-title {
  font-family: var(--p-cert-display) !important;
  font-size: 19pt !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
  letter-spacing: 0.09em !important;
  color: #6B4A0E !important;
  text-shadow: 0 0.35pt 0 rgba(255, 250, 232, 0.85), 0.25pt 0.45pt 0 rgba(70, 46, 6, 0.22);
  line-height: 1.22 !important;
}

.pd-ornate--certificate .pd-title-wrap--certificate .pd-doc-subtitle,
.pd-ornate--certificate .pd-cert-luxury-subtitle {
  font-family: var(--p-cert-serif) !important;
  font-size: 11.5pt !important;
  font-weight: 600 !important;
  font-style: italic !important;
  font-variation-settings: normal !important;
  letter-spacing: 0.04em !important;
  color: #4A391C !important;
  margin-top: 1.2mm;
}

.pd-ornate--certificate .pd-cert-luxury-caps {
  font-family: var(--p-cert-display) !important;
  font-size: 9pt !important;
  font-weight: 600 !important;
  font-variation-settings: normal !important;
  letter-spacing: 0.14em !important;
  text-transform: uppercase !important;
  color: #5C4724 !important;
}

.pd-ornate--certificate .pd-cert-luxury-name {
  font-family: var(--p-cert-name) !important;
  font-size: 23pt !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
  letter-spacing: 0.03em !important;
  color: #5E3F0A !important;
  text-shadow: 0 0.3pt 0 rgba(255, 248, 224, 0.8), 0.2pt 0.4pt 0 rgba(64, 42, 6, 0.18);
  line-height: 1.2 !important;
}

.pd-ornate--certificate .pd-cert-luxury-body,
.pd-ornate--certificate .pd-cert-luxury-body p,
.pd-ornate--certificate .pd-cert-luxury-body span:not(.pd-cert-luxury-inline-name),
.pd-ornate--certificate .pd-cert-luxury-body em {
  font-family: var(--p-cert-serif) !important;
  font-size: 12.8pt !important;
  font-weight: 500 !important;
  font-variation-settings: normal !important;
  line-height: 1.78 !important;
  color: #1B2736 !important;
}

.pd-ornate--certificate .pd-cert-luxury-inline-name,
.pd-ornate--certificate .pd-cert-luxury-body .pd-cert-luxury-inline-name {
  font-family: var(--p-cert-name) !important;
  font-size: 14pt !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
  color: #5E3F0A !important;
  letter-spacing: 0.02em !important;
}

.pd-ornate--certificate .pd-cert-luxury-body strong {
  font-family: var(--p-cert-serif) !important;
  font-weight: 700 !important;
  font-variation-settings: normal !important;
  color: #172536 !important;
}

.pd-ornate--certificate .pd-cert-luxury-body em {
  font-style: italic !important;
}

.pd-ornate--certificate .pd-cert-luxury-table td {
  font-family: var(--p-cert-serif) !important;
  font-size: 11pt !important;
  font-weight: 500 !important;
  font-variation-settings: normal !important;
  line-height: 1.38 !important;
}

.pd-ornate--certificate .pd-cert-luxury-table--compact td {
  font-size: 9.8pt !important;
  line-height: 1.28 !important;
}

.pd-ornate--certificate .pd-cert-luxury-table td.pd-cert-luxury-key {
  font-weight: 600 !important;
  color: #4A391C !important;
}

.pd-ornate--certificate .pd-cert-luxury-table td.pd-cert-luxury-val-strong {
  font-weight: 700 !important;
  color: #172536 !important;
}

.pd-ornate--certificate .pd-cert-luxury-sig,
.pd-ornate--certificate .pd-sig-title {
  font-family: var(--p-cert-display) !important;
  font-size: 8.8pt !important;
  font-weight: 600 !important;
  font-variation-settings: normal !important;
  letter-spacing: 0.05em !important;
  color: #172536 !important;
}

.pd-ornate--certificate .pd-sig-sub {
  font-family: var(--p-cert-serif) !important;
  font-size: 9pt !important;
  font-style: italic !important;
  font-weight: 500 !important;
  font-variation-settings: normal !important;
  color: #4A391C !important;
}
`;

/**
 * Minimal Clean Institutional Theme CSS (.pd-page--minimal)
 * Pure white paper (#ffffff), ZERO page border, whisper-light gray centered geometric
 * pattern, subtle site-theme Deep Slate Indigo (#3B49DF) micro-accents.
 */
export const PRINT_MINIMAL_CSS = `
/* ==========================================================================
   Minimal Clean Institutional Print Theme (.pd-page--minimal)
   White paper, zero outer border, centered subtle light-gray geometric pattern,
   harmonized with site Deep Slate Indigo (#3B49DF) & Crisp Charcoal (#111827).
   ========================================================================== */

.pd-page--minimal,
.pd-minimal-shell,
.pd-minimal-surface {
  --p-paper: #ffffff;
  --p-ink: #090D16;
  --p-ink-2: #111827;
  --p-ink-3: #1E293B;
  --p-rule: #0F172A;
  --p-hair: #1E293B;
  --p-table-border: #1E293B;
  --p-fill: #E2E8F0;
  --p-fill-2: #CBD5E1;
  --p-accent: #3B49DF;
  --p-danger: #B91C1C;
  --p-border: #1E293B;
  background: #ffffff !important;
  color: var(--p-ink);
  position: relative;
  border: none;
}

.pd-minimal-shell > .pd-page,
.pd-minimal-shell > .pd-desk-page {
  position: relative;
  z-index: 1;
  background: transparent !important;
}

.pd-minimal-bg {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
  -webkit-print-color-adjust: exact !important;
  print-color-adjust: exact !important;
}

.pd-minimal-bg--local {
  position: absolute !important;
  inset: 0 !important;
}

.pd-minimal-geo-svg {
  width: 132mm;
  height: 132mm;
  max-width: 82%;
  max-height: 82%;
  display: block;
}

.pd-minimal-bg--compact .pd-minimal-geo-svg,
.pd-minimal-bg--card .pd-minimal-geo-svg {
  width: 74mm;
  height: 74mm;
}

.pd-minimal-bg--pos .pd-minimal-geo-svg {
  width: 44mm;
  height: 44mm;
}

.pd-page--minimal .pd-doc-content,
.pd-minimal-shell .pd-doc-content,
.pd-minimal-surface .pd-doc-content {
  position: relative;
  z-index: 1;
}

.pd-page--minimal .pd-table,
.pd-page--minimal .pd-table-dense,
.pd-minimal-shell .pd-table,
.pd-minimal-shell .pd-table-dense,
.pd-minimal-surface .pd-table {
  background: transparent !important;
  border: 0.85pt solid var(--p-table-border);
  border-top: 1.25pt solid var(--p-rule);
}

.pd-page--minimal .pd-table th,
.pd-page--minimal .pd-table-dense th,
.pd-minimal-shell .pd-table th,
.pd-minimal-shell .pd-table-dense th,
.pd-minimal-surface .pd-table th {
  background-color: rgba(226, 232, 240, 0.9) !important;
  border-color: var(--p-table-border);
  border-bottom: 1pt solid var(--p-rule);
  color: var(--p-ink) !important;
}

.pd-page--minimal .pd-table thead tr:first-child th,
.pd-page--minimal .pd-table-dense thead tr:first-child th,
.pd-minimal-shell .pd-table thead tr:first-child th,
.pd-minimal-shell .pd-table-dense thead tr:first-child th,
.pd-minimal-surface .pd-table thead tr:first-child th {
  border-top: 1.25pt solid var(--p-rule) !important;
}

.pd-page--minimal .pd-table td,
.pd-page--minimal .pd-table-dense td,
.pd-minimal-shell .pd-table td,
.pd-minimal-shell .pd-table-dense td,
.pd-minimal-surface .pd-table td {
  border-color: var(--p-table-border);
  background: transparent;
}

.pd-page--minimal .pd-table tr.pd-total-row td,
.pd-minimal-shell .pd-table tr.pd-total-row td,
.pd-minimal-surface .pd-table tr.pd-total-row td {
  background-color: rgba(226, 232, 240, 0.92) !important;
  border-top: 0.85pt solid var(--p-rule);
}

.pd-minimal-strip {
  display: grid;
  gap: 2mm 5mm;
  padding: 2.2mm 0;
  margin-bottom: 3.5mm;
  border-top: 0.5pt solid var(--p-hair);
  border-bottom: 0.5pt solid var(--p-hair);
  background: transparent;
}

.pd-page--minimal .pd-words-box,
.pd-minimal-shell .pd-words-box,
.pd-minimal-surface .pd-words-box {
  border-left: 1.5pt solid var(--p-rule);
  background: transparent;
}

.pd-page--minimal .pd-form-section-banner,
.pd-minimal-shell .pd-form-section-banner {
  background-color: rgba(226, 232, 240, 0.92) !important;
  border-left: none;
  border-top: 0.75pt solid var(--p-rule);
  border-bottom: 0.5pt solid var(--p-hair);
  padding: 1.2mm 2.5mm;
}

.pd-page--minimal .pd-status-stamp,
.pd-minimal-shell .pd-status-stamp,
.pd-minimal-surface .pd-status-stamp {
  border-width: 0.75pt;
  background-color: transparent !important;
}

.pd-page--minimal .pd-notice-frame,
.pd-minimal-shell .pd-notice-frame {
  border: none !important;
  padding: 0 !important;
  background: transparent !important;
}

.pd-page--minimal .pd-receipt-compact,
.pd-minimal-shell .pd-receipt-compact,
.pd-minimal-surface .pd-receipt-compact,
.pd-minimal-surface.pd-receipt-compact {
  border: none;
  background: transparent;
  padding: 1.5mm 1mm;
  position: relative;
  overflow: hidden;
}

.pd-page--minimal .pd-admit-card,
.pd-minimal-shell .pd-admit-card {
  background: transparent;
  border: none;
  padding: 1.5mm 1mm;
  position: relative;
  overflow: hidden;
}

.pd-id-card.pd-minimal-card {
  width: 53.98mm;
  height: 85.6mm;
  box-sizing: border-box;
  overflow: hidden;
  background: #ffffff !important;
  border: 0.45pt solid #475569;
  border-radius: 2.8mm;
  position: relative;
}

.pd-id-card.pd-minimal-card .pd-id-stripe {
  background-color: var(--p-rule) !important;
  height: 1.4mm;
}

.pd-desk-slip.pd-minimal-card {
  height: 64mm;
  box-sizing: border-box;
  overflow: hidden;
  background: #ffffff !important;
  border: 0.6pt solid #475569;
  border-top: 1.6pt solid var(--p-rule);
  position: relative;
}

@media print {
  .pd-minimal-bg {
    position: fixed !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
  }

  .pd-minimal-bg--local {
    position: absolute !important;
    inset: 0 !important;
    width: 100% !important;
    height: 100% !important;
  }
}
`;

export const CERTIFICATE_LUXURY_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,600&family=Playfair+Display:ital,wght@0,600;0,700;1,600&display=swap";

/**
 * Renders a whisper-light cool-gray centered architectural geometric pattern SVG
 * for minimal white-paper print materials (non-certificates).
 */
export function renderMinimalGeometricPatternSvg(
  options: MinimalGeometricOptions = {}
): string {
  const variant = options.variant || "document";
  if (variant === "pos" || (variant === "card" && !options.local)) {
    return "";
  }
  const opacity =
    variant === "compact" || variant === "card"
      ? "0.07"
      : "0.08";
  const localCls = options.local ? " pd-minimal-bg--local" : "";

  const polygonPoints = (sides: number, radius: number, offsetDeg = 0): string =>
    Array.from({ length: sides }, (_, i) => {
      const a = ((offsetDeg + (360 / sides) * i) * Math.PI) / 180;
      return `${(180 + radius * Math.cos(a)).toFixed(1)},${(180 + radius * Math.sin(a)).toFixed(1)}`;
    }).join(" ");

  const outerOct = polygonPoints(8, 152, 22.5);
  const sqA = polygonPoints(4, 152, 0);
  const sqB = polygonPoints(4, 152, 45);
  const midHexA = polygonPoints(6, 118, 0);
  const midHexB = polygonPoints(6, 118, 30);
  const innerSqA = polygonPoints(4, 86, 22.5);
  const innerSqB = polygonPoints(4, 86, 67.5);
  const coreDiamond = polygonPoints(4, 46, 0);
  const coreDiamondRot = polygonPoints(4, 46, 45);

  const spokes = Array.from({ length: 8 }, (_, i) => {
    const a = ((i * 45) * Math.PI) / 180;
    const x1 = (180 + 46 * Math.cos(a)).toFixed(1);
    const y1 = (180 + 46 * Math.sin(a)).toFixed(1);
    const x2 = (180 + 152 * Math.cos(a)).toFixed(1);
    const y2 = (180 + 152 * Math.sin(a)).toFixed(1);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#475569" stroke-width="0.6" stroke-dasharray="2.5 3.5"/>`;
  }).join("");

  return `<div class="pd-minimal-bg pd-minimal-bg--${variant}${localCls}" aria-hidden="true" style="opacity:${opacity};"><svg class="pd-minimal-geo-svg" viewBox="0 0 360 360" xmlns="http://www.w3.org/2000/svg"><circle cx="180" cy="180" r="168" fill="none" stroke="#475569" stroke-width="0.85"/><circle cx="180" cy="180" r="160" fill="none" stroke="#475569" stroke-width="0.55" stroke-dasharray="2 4"/><polygon points="${outerOct}" fill="none" stroke="#475569" stroke-width="0.8"/><polygon points="${sqA}" fill="none" stroke="#475569" stroke-width="0.85"/><polygon points="${sqB}" fill="none" stroke="#475569" stroke-width="0.85"/><polygon points="${midHexA}" fill="none" stroke="#475569" stroke-width="0.7"/><polygon points="${midHexB}" fill="none" stroke="#475569" stroke-width="0.7"/><circle cx="180" cy="180" r="102" fill="none" stroke="#475569" stroke-width="0.6"/><polygon points="${innerSqA}" fill="none" stroke="#475569" stroke-width="0.75"/><polygon points="${innerSqB}" fill="none" stroke="#475569" stroke-width="0.75"/>${spokes}<polygon points="${coreDiamond}" fill="none" stroke="#475569" stroke-width="0.8"/><polygon points="${coreDiamondRot}" fill="none" stroke="#475569" stroke-width="0.8"/><circle cx="180" cy="180" r="24" fill="none" stroke="#475569" stroke-width="0.7"/><circle cx="180" cy="180" r="6" fill="none" stroke="#475569" stroke-width="0.75"/></svg></div>`;
}

let ornateSvgSeq = 0;
function nextOrnateSvgId(prefix: string): string {
  ornateSvgSeq = (ornateSvgSeq + 1) % 1_000_000;
  return `${prefix}-${ornateSvgSeq}`;
}

function getSafeOrnateLogoUrl(school?: SchoolInfo | null): string | null {
  const rawSafeLogo = sanitizeLogoUrl(school?.logo_url);
  if (rawSafeLogo && !rawSafeLogo.startsWith("/\\")) {
    return rawSafeLogo;
  }
  const trimmed = (school?.logo_url ?? "").trim();
  if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function buildRotatedEllipsePath(cx: number, cy: number, rx: number, ry: number, deg: number): string {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const k = 0.5522847498;
  const rot = (x: number, y: number): string =>
    `${(cx + x * cos - y * sin).toFixed(1)},${(cy + x * sin + y * cos).toFixed(1)}`;
  return (
    `M${rot(rx, 0)}` +
    ` C${rot(rx, k * ry)} ${rot(k * rx, ry)} ${rot(0, ry)}` +
    ` C${rot(-k * rx, ry)} ${rot(-rx, k * ry)} ${rot(-rx, 0)}` +
    ` C${rot(-rx, -k * ry)} ${rot(-k * rx, -ry)} ${rot(0, -ry)}` +
    ` C${rot(k * rx, -ry)} ${rot(rx, -k * ry)} ${rot(rx, 0)} Z`
  );
}

/**
 * Renders a parametric multi-lobed guilloché spirograph rosette watermark SVG.
 * Pure SVG with optional safe institutional logo overlay.
 */
export function renderGuillocheWatermarkSvg(
  school?: SchoolInfo | null,
  options: GuillocheWatermarkOptions = {}
): string {
  const variant = options.variant || "full";
  const opacity = variant === "full" ? "0.09" : variant === "subtle" ? "0.065" : "0.045";

  const outerEllipses = Array.from({ length: 24 }, (_, i) =>
    `<path d="${buildRotatedEllipsePath(200, 200, 184, 62, i * 15)}" stroke="#A67C2E" stroke-width="0.65" fill="none"/>`
  ).join("");

  const midEllipses = Array.from({ length: 18 }, (_, i) =>
    `<path d="${buildRotatedEllipsePath(200, 200, 134, 46, i * 20)}" stroke="#8A651D" stroke-width="0.55" fill="none"/>`
  ).join("");

  const innerEllipses = Array.from({ length: 12 }, (_, i) =>
    `<path d="${buildRotatedEllipsePath(200, 200, 84, 30, i * 30)}" stroke="#A67C2E" stroke-width="0.5" fill="none"/>`
  ).join("");

  const logoUrl = options.includeLogo ? getSafeOrnateLogoUrl(school) : null;
  const logoHtml = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="" class="pd-ornate-guilloche-logo" />`
    : "";

  return `<div class="pd-ornate-guilloche" aria-hidden="true" style="opacity:${opacity};"><svg class="pd-ornate-guilloche-svg" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">${outerEllipses}${midEllipses}${innerEllipses}<circle cx="200" cy="200" r="188" fill="none" stroke="#8A651D" stroke-width="0.7" stroke-dasharray="2 3"/><circle cx="200" cy="200" r="146" fill="none" stroke="#A67C2E" stroke-width="0.6"/><circle cx="200" cy="200" r="96" fill="none" stroke="#8A651D" stroke-width="0.5" stroke-dasharray="1.5 2.5"/><circle cx="200" cy="200" r="44" fill="none" stroke="#A67C2E" stroke-width="0.55"/></svg>${logoHtml}</div>`;
}

/**
 * Renders a symmetrical botanical acanthus corner flourish SVG with opaque ivory backing
 * so corner scrollwork cleanly caps the diamond-lattice intersections.
 */
export function renderOrnateCornerSvg(
  position: "tl" | "tr" | "bl" | "br",
  sizeMm = 14
): string {
  const gradId = nextOrnateSvgId("pd-corner-g");
  const transformAttr =
    position === "tr"
      ? ` transform="translate(100 0) scale(-1 1)"`
      : position === "bl"
        ? ` transform="translate(0 100) scale(1 -1)"`
        : position === "br"
          ? ` transform="translate(100 100) scale(-1 -1)"`
          : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" style="width:${sizeMm}mm;height:${sizeMm}mm;display:block;" aria-hidden="true"><defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#6E4F12"/><stop offset="45%" stop-color="#C59B42"/><stop offset="78%" stop-color="#E6CA7A"/><stop offset="100%" stop-color="#8A651D"/></linearGradient></defs><g${transformAttr}><path d="M1,1 L96,1 L96,32 C66,32 48,40 40,48 C32,56 32,70 32,96 L1,96 Z" fill="#FAF6EC"/><path d="M1,96 L1,1 L96,1" fill="none" stroke="#7A5814" stroke-width="2.2"/><path d="M96,32 C66,32 48,40 40,48 C32,56 32,70 32,96" fill="none" stroke="#9E7928" stroke-width="1.5"/><path d="M96,37 C68,37 52,44 44,52 C37,59 37,72 37,96" fill="none" stroke="#C8A44D" stroke-width="1"/><path d="M12,12 C28,12 42,20 48,34 C34,28 24,30 18,38 C24,26 20,18 12,12 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.9"/><path d="M12,12 C12,28 20,42 34,48 C28,34 30,24 38,18 C26,24 18,20 12,12 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.9"/><path d="M16,16 C32,22 46,36 52,52 C42,46 36,44 30,46 C36,40 34,32 16,16 Z" fill="#E6CA7A" stroke="#7A5814" stroke-width="0.8"/><path d="M44,12 C60,10 74,14 84,22 C74,21 64,23 56,28 C64,19 56,15 44,12 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.8"/><path d="M12,44 C10,60 14,74 22,84 C21,74 23,64 28,56 C19,64 15,56 12,44 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.8"/><circle cx="14" cy="14" r="4.2" fill="#E6CA7A" stroke="#7A5814" stroke-width="1"/><circle cx="14" cy="14" r="1.6" fill="#7A5814"/><path d="M52,20 C60,16 68,20 66,26 C64,22 58,21 52,20 Z" fill="#C59B42" stroke="#6E4F12" stroke-width="0.6"/><path d="M20,52 C16,60 20,68 26,66 C22,64 21,58 20,52 Z" fill="#C59B42" stroke="#6E4F12" stroke-width="0.6"/></g></svg>`;
}

/**
 * Renders an ornate metallic gold heraldic crest SVG (crown + shield + laurel wreath + ribbon).
 * Integrates sanitized school logo inside the shield medallion if present.
 */
export function renderGoldCrestSvg(
  school?: SchoolInfo | null,
  options: GoldCrestOptions = {}
): string {
  const showArch = Boolean(options.showArch);
  const sizeMm = options.sizeMm ?? (showArch ? 16 : 13);
  const widthMm = showArch ? +(sizeMm * 2.6).toFixed(2) : +(sizeMm * 1.45).toFixed(2);
  const gradId = nextOrnateSvgId("pd-crest-g");
  const gradDarkId = nextOrnateSvgId("pd-crest-d");
  const logoUrl = getSafeOrnateLogoUrl(school);

  const archMarkup = showArch
    ? `<path d="M4,88 C36,88 52,16 110,16 C168,16 184,88 216,88 L216,96 L4,96 Z" fill="#FAF6EC"/><path d="M4,82 C36,82 52,12 110,12 C168,12 184,82 216,82" fill="none" stroke="#8A651D" stroke-width="1.4"/><path d="M12,86 C40,86 56,19 110,19 C164,19 180,86 208,86" fill="none" stroke="#C8A44D" stroke-width="0.9"/>`
    : "";

  const viewBox = showArch ? "0 0 220 96" : "42 8 136 86";

  const crestArtwork = `<g transform="translate(0,4)">
    <path d="M84,26 L90,15 L100,22 L110,11 L120,22 L130,15 L136,26 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="1.1" stroke-linejoin="round"/>
    <rect x="83" y="25" width="54" height="5" rx="2" fill="url(#${gradDarkId})" stroke="#6E4F12" stroke-width="0.9"/>
    <circle cx="90" cy="14" r="2" fill="#F3DC92" stroke="#6E4F12" stroke-width="0.7"/>
    <circle cx="110" cy="10" r="2.4" fill="#F3DC92" stroke="#6E4F12" stroke-width="0.7"/>
    <circle cx="130" cy="14" r="2" fill="#F3DC92" stroke="#6E4F12" stroke-width="0.7"/>
    <path d="M86,32 L134,32 L134,52 C134,68 122,78 110,83 C98,78 86,68 86,52 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="1.3"/>
    <path d="M91,36 L129,36 L129,51 C129,63 120,72 110,77 C100,72 91,63 91,51 Z" fill="#FDFBF5" stroke="#9E7928" stroke-width="0.9"/>
    <line x1="110" y1="36" x2="110" y2="76" stroke="#C8A44D" stroke-width="0.8"/>
    <line x1="92" y1="53" x2="128" y2="53" stroke="#C8A44D" stroke-width="0.8"/>
    <path d="M82,36 C68,40 62,56 72,72 C77,79 88,83 96,84 C84,76 78,62 82,36 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.9"/>
    <path d="M138,36 C152,40 158,56 148,72 C143,79 132,83 124,84 C136,76 142,62 138,36 Z" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="0.9"/>
    <path d="M75,45 C65,45 60,52 67,58 M72,56 C62,58 60,65 69,69" fill="none" stroke="#8A651D" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M145,45 C155,45 160,52 153,58 M148,56 C158,58 160,65 151,69" fill="none" stroke="#8A651D" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M78,80 Q110,91 142,80 L146,86 Q110,96 74,86 Z" fill="url(#${gradDarkId})" stroke="#6E4F12" stroke-width="0.9"/>
  </g>`;

  const logoSizeMm = +(sizeMm * (showArch ? 0.36 : 0.38)).toFixed(2);
  const logoHtml = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="" class="pd-ornate-crest-logo" style="width:${logoSizeMm}mm;height:${logoSizeMm}mm;" />`
    : "";

  return `<div class="pd-ornate-crest${showArch ? " pd-ornate-crest--arch" : ""}" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" style="width:${widthMm}mm;height:${sizeMm}mm;display:block;"><defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#8A651D"/><stop offset="35%" stop-color="#E6CA7A"/><stop offset="65%" stop-color="#C59B42"/><stop offset="100%" stop-color="#6E4F12"/></linearGradient><linearGradient id="${gradDarkId}" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#DFB759"/><stop offset="100%" stop-color="#875F14"/></linearGradient></defs>${archMarkup}${crestArtwork}</svg>${logoHtml}</div>`;
}

/**
 * Renders a 36-tooth serrated/notched embossed circular metallic gold foil seal SVG.
 * Labels use data-subheading="true" so printHtml preserves bold 660 weight.
 */
export function renderGoldSealSvg(options: GoldSealOptions = {}): string {
  const label = (options.label ?? "").trim().toUpperCase() || "OFFICIAL SEAL";
  const subLabel = (options.subLabel ?? "").trim().toUpperCase() || "AUTHENTIC";
  const showArch = Boolean(options.showArch);
  const sizeMm = options.sizeMm ?? (showArch ? 20 : 17);
  const gradId = nextOrnateSvgId("pd-seal-g");
  const innerGradId = nextOrnateSvgId("pd-seal-ig");
  const topArcId = nextOrnateSvgId("pd-seal-top");
  const botArcId = nextOrnateSvgId("pd-seal-bot");

  const teeth = 36;
  const outerR = 56;
  const innerR = 50.5;
  const pts: string[] = [];
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / teeth - Math.PI / 2;
    const x = +(60 + r * Math.cos(angle)).toFixed(2);
    const y = +(60 + r * Math.sin(angle)).toFixed(2);
    pts.push(`${i === 0 ? "M" : "L"}${x},${y}`);
  }
  const starPath = `${pts.join(" ")} Z`;

  const sealSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" style="width:${sizeMm}mm;height:${sizeMm}mm;display:block;" aria-hidden="true">
    <defs>
      <radialGradient id="${gradId}" cx="38%" cy="34%" r="68%">
        <stop offset="0%" stop-color="#F7E49E"/>
        <stop offset="42%" stop-color="#D8AF50"/>
        <stop offset="78%" stop-color="#B18426"/>
        <stop offset="100%" stop-color="#785510"/>
      </radialGradient>
      <linearGradient id="${innerGradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#B98B2B"/>
        <stop offset="50%" stop-color="#F2DA8B"/>
        <stop offset="100%" stop-color="#875F14"/>
      </linearGradient>
      <path id="${topArcId}" d="M 24,60 A 36,36 0 1,1 96,60"/>
      <path id="${botArcId}" d="M 21,62 A 39,39 0 0,0 99,62"/>
    </defs>
    <circle cx="60" cy="61.5" r="53" fill="rgba(90,62,12,0.22)"/>
    <path d="${starPath}" fill="url(#${gradId})" stroke="#6E4F12" stroke-width="1"/>
    <circle cx="60" cy="60" r="46" fill="none" stroke="#6E4F12" stroke-width="1"/>
    <circle cx="60" cy="60" r="44.5" fill="none" stroke="#F7E49E" stroke-width="0.7"/>
    <circle cx="60" cy="60" r="42" fill="none" stroke="#785510" stroke-width="0.9" stroke-dasharray="1.3 2.2"/>
    <circle cx="60" cy="60" r="29" fill="url(#${innerGradId})" stroke="#6E4F12" stroke-width="1"/>
    <circle cx="60" cy="60" r="26.5" fill="none" stroke="#F7E49E" stroke-width="0.6"/>
    <path d="M46,66 L48,54 L54,59 L60,49 L66,59 L72,54 L74,66 Z" fill="#F7E49E" stroke="#6E4F12" stroke-width="1" stroke-linejoin="round"/>
    <rect x="45.5" y="66" width="29" height="3.5" rx="1" fill="#E6CA7A" stroke="#6E4F12" stroke-width="0.9"/>
    <text font-size="6.4" fill="#4A3308" letter-spacing="0.8" font-weight="660" data-subheading="true"><textPath href="#${topArcId}" startOffset="50%" text-anchor="middle">${escapeHtml(label)}</textPath></text>
    <text font-size="6.2" fill="#4A3308" letter-spacing="0.9" font-weight="660" data-subheading="true"><textPath href="#${botArcId}" startOffset="50%" text-anchor="middle">${escapeHtml(subLabel)}</textPath></text>
  </svg>`;

  if (!showArch) {
    return `<div class="pd-seal-gold">${sealSvg}</div>`;
  }

  const archWidthMm = +(sizeMm * 1.9).toFixed(2);
  const archHeightMm = +(sizeMm * 1.05).toFixed(2);
  return `<div class="pd-seal-gold pd-seal-gold--arch" style="position:relative;width:${archWidthMm}mm;height:${archHeightMm}mm;display:flex;align-items:center;justify-content:center;"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 88" style="position:absolute;inset:0;width:100%;height:100%;display:block;" aria-hidden="true"><path d="M2,88 L2,78 C28,78 36,16 80,16 C124,16 132,78 158,78 L158,88 Z" fill="#FAF6EC"/><path d="M2,74 C28,74 36,12 80,12 C124,12 132,74 158,74" fill="none" stroke="#8A651D" stroke-width="1.3"/><path d="M8,79 C32,79 40,18 80,18 C120,18 128,79 152,79" fill="none" stroke="#C8A44D" stroke-width="0.8"/></svg><div style="position:relative;z-index:1;margin-top:0.5mm;">${sealSvg}</div></div>`;
}

/**
 * Renders the layered ornate background/border chrome (warm ivory surface,
 * guilloché rosette watermark, tiled diamond-lattice border, 4 corner flourishes,
 * and optional top crest / bottom embossed gold seal arches).
 */
export function renderOrnateChrome(options: OrnateChromeOptions = {}): string {
  const variant = options.variant || "document";
  const guillocheVariant =
    variant === "certificate"
      ? "full"
      : variant === "compact" || variant === "card" || variant === "pos"
        ? "compact"
        : "subtle";
  const cornerSizeMm =
    variant === "certificate"
      ? 14
      : variant === "compact" || variant === "card"
        ? 7.5
        : variant === "pos"
          ? 4.8
          : 11;

  const guillocheHtml = renderGuillocheWatermarkSvg(options.school, {
    variant: guillocheVariant,
    includeLogo: options.includeWatermarkLogo,
  });

  const topArchHtml = options.crest
    ? `<div class="pd-ornate-top-arch">${renderGoldCrestSvg(options.school, { showArch: true, sizeMm: variant === "compact" ? 11 : 15.5 })}</div>`
    : "";
  const bottomArchHtml = options.seal
    ? `<div class="pd-ornate-bottom-arch">${renderGoldSealSvg({ label: options.sealLabel, subLabel: options.sealSubLabel, showArch: true, sizeMm: variant === "compact" ? 13 : 19.5 })}</div>`
    : "";

  const localCls = options.local ? " pd-ornate-chrome--local" : "";

  return `<div class="pd-ornate-chrome pd-ornate-chrome--${variant}${localCls}" aria-hidden="true">${guillocheHtml}<div class="pd-ornate-border-outer"></div><div class="pd-ornate-lattice pd-ornate-lattice--top"></div><div class="pd-ornate-lattice pd-ornate-lattice--bottom"></div><div class="pd-ornate-lattice pd-ornate-lattice--left"></div><div class="pd-ornate-lattice pd-ornate-lattice--right"></div><div class="pd-ornate-border-inner"></div><div class="pd-ornate-border-hair"></div><div class="pd-ornate-corner pd-ornate-corner--tl">${renderOrnateCornerSvg("tl", cornerSizeMm)}</div><div class="pd-ornate-corner pd-ornate-corner--tr">${renderOrnateCornerSvg("tr", cornerSizeMm)}</div><div class="pd-ornate-corner pd-ornate-corner--bl">${renderOrnateCornerSvg("bl", cornerSizeMm)}</div><div class="pd-ornate-corner pd-ornate-corner--br">${renderOrnateCornerSvg("br", cornerSizeMm)}</div>${topArchHtml}${bottomArchHtml}</div>`;
}

/**
 * Wraps inner HTML in a self-contained ornate frame (safe for live React preview dialogs,
 * single certificates, cards, and POS slips without fixed viewport positioning).
 */
export function renderOrnateFrame(innerHtml: string, options: OrnateFrameOptions = {}): string {
  const variant = options.variant || "document";
  const crest = options.crest ?? variant === "certificate";
  const seal = options.seal ?? variant === "certificate";
  const chromeHtml = renderOrnateChrome({
    variant,
    crest,
    seal,
    sealLabel: options.sealLabel,
    sealSubLabel: options.sealSubLabel,
    school: options.school,
    includeWatermarkLogo: options.includeWatermarkLogo,
    local: true,
  });
  const landscapeCls = options.isLandscape ? " pd-ornate--is-landscape" : "";
  const extraCls = options.className ? ` ${escapeHtml(options.className)}` : "";
  return `<div class="pd-ornate-frame pd-ornate--${variant}${landscapeCls}${extraCls}">${chromeHtml}<div class="pd-ornate-frame-body">${innerHtml}</div></div>`;
}

/**
 * Formats the standardized institutional contact & establishment line:
 * `Mobile: <phone> · Email: <email> · Established: <established_year>`
 */
export function formatInstitutionContactLine(
  school: SchoolInfo | null | undefined,
  estdOverride?: string | number | null
): string {
  const phone = sanitizeInstitutionalPhone(school?.phone);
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

function formatInstitutionCodeLine(
  school: SchoolInfo | null | undefined,
  codeOverride?: string
): string {
  const eiin = (school?.eiin ?? "").toString().trim();
  const schoolCode = (codeOverride ?? school?.school_code ?? "").toString().trim();
  return [
    eiin ? `EIIN: ${eiin}` : "",
    schoolCode ? `Institution Code: ${schoolCode}` : "",
  ]
    .filter(Boolean)
    .join(" \u00B7 ");
}

function getSafeHeaderLogoUrl(school: SchoolInfo | null | undefined): string | null {
  const raw = sanitizeLogoUrl(school?.logo_url);
  if (raw && !raw.startsWith("/\\")) return raw;
  return null;
}

/**
 * Renders the Full Official Institutional Header
 */
export function renderFullHeader(school: SchoolInfo | null, options: HeaderOptions = {}): string {
  const name = (school?.name || INSTITUTION_DEFAULTS.name).trim();
  const address = (school?.address || (!school ? INSTITUTION_DEFAULTS.address : "")).trim();
  const govText = options.showGovLine !== false ? (school?.government_text || "").trim() : "";
  const codeLine = formatInstitutionCodeLine(school, options.code);
  const contactLine = formatInstitutionContactLine(school, options.estd);
  const logoUrl = getSafeHeaderLogoUrl(options.school ?? school);
  const centerPadStyle = logoUrl || options.rightSlotHtml ? `padding: 0 23mm;` : "";

  if (options.ornate) {
    const crestHtml = options.showCrest
      ? `<div style="margin-bottom:1.5mm;">${renderGoldCrestSvg(options.school ?? school, { sizeMm: 13.5, showArch: false })}</div>`
      : logoUrl
        ? `<div class="pd-header-logo-box" style="position:absolute;left:0;top:50%;transform:translateY(-50%);"><img class="pd-header-logo" src="${escapeHtml(logoUrl)}" alt="" /></div>`
        : "";
    const ornatePadStyle = !options.showCrest && (logoUrl || options.rightSlotHtml) ? `padding: 0 23mm;` : "";
    return `
    <div class="pd-header-full pd-header-full--ornate">
      ${crestHtml}
      <div class="pd-header-center"${ornatePadStyle ? ` style="${ornatePadStyle}"` : ""}>
        ${govText ? `<div class="pd-header-gov">${escapeHtml(govText)}</div>` : ""}
        <h1 class="pd-header-school-name">${escapeHtml(name)}</h1>
        ${address ? `<div class="pd-header-address-line">${escapeHtml(address)}</div>` : ""}
        ${codeLine ? `<div class="pd-header-meta-line">${escapeHtml(codeLine)}</div>` : ""}
        ${contactLine ? `<div class="pd-header-contact-line">${escapeHtml(contactLine)}</div>` : ""}
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
    ${options.hideRule ? "" : `<div class="pd-double-rule pd-double-rule--ornate"></div>`}
  `;
  }

  return `
    <div class="pd-header-full">
      ${logoUrl ? `<div class="pd-header-logo-box" style="position:absolute;left:0;top:50%;transform:translateY(-50%);"><img class="pd-header-logo" src="${escapeHtml(logoUrl)}" alt="" /></div>` : ""}
      <div class="pd-header-center"${centerPadStyle ? ` style="${centerPadStyle}"` : ""}>
        ${govText ? `<div class="pd-header-gov">${escapeHtml(govText)}</div>` : ""}
        <h1 class="pd-header-school-name">${escapeHtml(name)}</h1>
        ${address ? `<div class="pd-header-address-line">${escapeHtml(address)}</div>` : ""}
        ${codeLine ? `<div class="pd-header-meta-line">${escapeHtml(codeLine)}</div>` : ""}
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
  const name = (school?.name || INSTITUTION_DEFAULTS.name).trim();
  const address = (school?.address || (!school ? INSTITUTION_DEFAULTS.address : "")).trim();
  const govText = options.showGovLine ? (school?.government_text || "").trim() : "";
  const codeLine = formatInstitutionCodeLine(school);
  const contactLine = formatInstitutionContactLine(school);
  const metaCombined = [codeLine, contactLine].filter(Boolean).join(" \u00B7 ");
  const borderStyle = options.noBorder ? "border-bottom: none; padding-bottom: 0; margin-bottom: 2.5mm;" : "";
  const logoUrl = getSafeHeaderLogoUrl(options.school ?? school);
  const compactPad = logoUrl || options.rightSlotHtml ? "padding: 0 16mm; box-sizing: border-box;" : "";

  if (options.ornate) {
    const crestHtml = options.showCrest
      ? `<div style="margin-bottom:1mm;">${renderGoldCrestSvg(options.school ?? school, { sizeMm: 10.5, showArch: false })}</div>`
      : logoUrl
        ? `<img class="pd-header-compact-logo" src="${escapeHtml(logoUrl)}" alt="" style="position:absolute;left:0;top:50%;transform:translateY(-50%);" />`
        : "";
    return `
    <div class="pd-header-compact pd-header-centered pd-header-compact--ornate" style="position: relative; text-align: center; ${borderStyle}">
      ${crestHtml}
      <div class="pd-header-compact-info" style="text-align: center; width: 100%; ${!options.showCrest ? compactPad : ""}">
        ${govText ? `<div class="pd-header-gov">${escapeHtml(govText)}</div>` : ""}
        <h2>${escapeHtml(name)}</h2>
        ${address ? `<p class="pd-header-compact-address">${escapeHtml(address)}</p>` : ""}
        ${metaCombined ? `<p class="pd-header-compact-meta">${escapeHtml(metaCombined)}</p>` : ""}
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
  `;
  }

  return `
    <div class="pd-header-compact pd-header-centered" style="position: relative; text-align: center; ${borderStyle}">
      ${logoUrl ? `<img class="pd-header-compact-logo" src="${escapeHtml(logoUrl)}" alt="" style="position:absolute;left:0;top:50%;transform:translateY(-50%);" />` : ""}
      <div class="pd-header-compact-info" style="text-align: center; width: 100%; ${compactPad}">
        ${govText ? `<div class="pd-header-gov">${escapeHtml(govText)}</div>` : ""}
        <h2>${escapeHtml(name)}</h2>
        ${address ? `<p class="pd-header-compact-address">${escapeHtml(address)}</p>` : ""}
        ${metaCombined ? `<p class="pd-header-compact-meta">${escapeHtml(metaCombined)}</p>` : ""}
      </div>
      ${options.rightSlotHtml ? `<div style="position: absolute; right: 0; top: 0;">${options.rightSlotHtml}</div>` : ""}
    </div>
  `;
}

/**
 * Renders a subtle institutional background watermark (logo or official academic crest)
 */
export function renderWatermark(school: SchoolInfo | null, options?: WatermarkOptions): string {
  if (options?.ornate) {
    return renderGuillocheWatermarkSvg(school, {
      variant: options.variant,
      includeLogo: options.includeLogo,
    });
  }

  const rawSafeLogo = sanitizeLogoUrl(school?.logo_url);
  const logoUrl = rawSafeLogo && !rawSafeLogo.startsWith("/\\") ? rawSafeLogo : null;
  if (logoUrl) {
    return `
      <div class="pd-watermark" aria-hidden="true">
        <img src="${escapeHtml(logoUrl)}" alt="" />
      </div>
    `;
  }
  const schoolName = school?.name || INSTITUTION_DEFAULTS.name.toUpperCase();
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
  if (options.ornate) {
    return `
    <div class="pd-meta-row pd-meta-row--ornate">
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
  return `
    <div class="pd-meta-row">
      <div>
        ${options.serialNo ? `<strong>SERIAL NO:</strong> ${escapeHtml(options.serialNo)}` : ""}
        ${options.leftExtra || ""}
      </div>
      <div>
        ${options.date ? `<strong>DATE:</strong> ${escapeHtml(options.date)}` : ""}
        ${options.rightExtra || ""}
      </div>
    </div>
  `;
}

/**
 * Renders the Centered Document Title
 */
export function renderDocTitle(title: string, subtitle?: string, _options: DocTitleOptions = {}): string {
  if (_options.ornate) {
    const certCls = _options.ornateVariant === "certificate" ? " pd-title-wrap--certificate" : "";
    return `
    <div class="pd-title-wrap pd-title-wrap--ornate${certCls}">
      <h2 class="pd-doc-title">${escapeHtml(title)}</h2>
      ${subtitle ? `<p class="pd-doc-subtitle">${escapeHtml(subtitle)}</p>` : ""}
    </div>
  `;
  }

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

  const justifyStyle =
    blocks.length === 1 && options.justify === "flex-end"
      ? `display: flex; justify-content: flex-end;`
      : blocks.length === 1 && options.justify === "center"
        ? `display: flex; justify-content: center;`
        : options.justify
          ? `justify-content: ${options.justify};`
          : blocks.length === 1
            ? `display: flex; justify-content: flex-end;`
            : "";

  const useGoldSeal = Boolean(options.goldSeal || options.ornate);

  if (useGoldSeal || options.centerSeal) {
    const midIdx = Math.floor(blocks.length / 2);
    const parts: string[] = [];
    blocks.forEach((b, idx) => {
      if (options.centerSeal && blocks.length >= 2 && idx === midIdx) {
        parts.push(
          `<div class="pd-sig-center-seal">${renderGoldSealSvg({ label: options.sealLabel, subLabel: options.sealSubLabel, sizeMm: 18 })}</div>`
        );
      }
      const sealMarkup = b.showSealCircle
        ? renderGoldSealSvg({ label: options.sealLabel, subLabel: options.sealSubLabel, sizeMm: 16 })
        : "";
      parts.push(`
    <div class="pd-sig-block">
      <div class="pd-sig-space">
        ${sealMarkup}
      </div>
      <div class="pd-sig-line">
        <div class="pd-sig-title">${escapeHtml(b.title)}</div>
        ${b.name ? `<div class="pd-sig-sub">${escapeHtml(b.name)}</div>` : ""}
        ${b.designation ? `<div class="pd-sig-sub">${escapeHtml(b.designation)}</div>` : ""}
      </div>
    </div>
  `);
    });
    const sigOrnateCls = options.ornate || options.goldSeal ? " pd-signatures--ornate" : "";
    return `<div class="pd-signatures${sigOrnateCls}"${justifyStyle ? ` style="${justifyStyle}"` : ""}>${parts.join("")}</div>`;
  }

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
    : (options.docNo ? `Ref: ${escapeHtml(options.docNo)}` : "");
  const centerText = options.hideWebsite
    ? ""
    : escapeHtml(options.website || "");
  const rightText = options.hidePageText
    ? ""
    : escapeHtml(
      options.timestamp
        ? `Printed: ${options.timestamp}`
        : `Printed: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
    );

  if (!leftText && !centerText && !rightText) return "";

  const ornateCls = options.ornate ? " pd-footer--ornate" : "";

  return `
    <div class="pd-footer${ornateCls}">
      <div class="pd-mono" style="text-align: left;">${leftText}</div>
      <div style="text-align: center;">${centerText}</div>
      <div class="pd-num" style="text-align: right;">${rightText}</div>
    </div>
  `;
}

/**
 * Renders Cut Perforation Divider (e.g. for student/office copy)
 */
export function renderCutDivider(label = "Cut Here", options: CutDividerOptions = {}): string {
  const ornateCls = options.ornate ? " pd-cut-divider--ornate" : "";
  return `
    <div class="pd-cut-divider${ornateCls}">
      <div class="pd-cut-line"></div>
      <div class="pd-cut-badge">
        ${escapeHtml(label)}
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
    const styledSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="pd-qr-svg"${sizeStyle} viewBox="0 0 ${totalSize} ${totalSize}" shape-rendering="crispEdges" role="img" aria-label="Verification QR Code"><rect width="${totalSize}" height="${totalSize}" fill="#ffffff"/><path d="${path}" fill="#090D16"/></svg>`;

    const codeLine = options.hideCodeText
      ? ""
      : `<br/><span class="pd-mono" style="font-size:6.8pt;color:#1E293B;">${escapeHtml(trimmed)}</span>`;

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

function findHtmlTagEnd(html: string, startIdx: number): number {
  let quote: string | null = null;
  for (let i = startIdx; i < html.length; i++) {
    const ch = html[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function buildOrnateFlowTableHtml(innerHtml: string): string {
  return `<table class="pd-ornate-flow">\n      <thead class="pd-ornate-flow-head" aria-hidden="true"><tr class="pd-ornate-flow-row"><td class="pd-ornate-flow-spacer">&nbsp;</td></tr></thead>\n      <tbody class="pd-ornate-flow-body">\n        <tr class="pd-ornate-flow-row"><td class="pd-ornate-flow-cell">\n        ${innerHtml}\n        </td></tr>\n      </tbody>\n      <tfoot class="pd-ornate-flow-foot" aria-hidden="true"><tr class="pd-ornate-flow-row"><td class="pd-ornate-flow-spacer">&nbsp;</td></tr></tfoot>\n    </table>`;
}

function wrapOuterPdPagesWithFlow(html: string): string {
  let out = "";
  let cursor = 0;
  const len = html.length;

  while (cursor < len) {
    const nextDivOffset = html.slice(cursor).search(/<div(?=\s|>)/i);
    if (nextDivOffset === -1) {
      out += html.slice(cursor);
      break;
    }

    const tagStart = cursor + nextDivOffset;
    out += html.slice(cursor, tagStart);

    const tagEnd = findHtmlTagEnd(html, tagStart + 4);
    if (tagEnd === -1) {
      out += html.slice(tagStart);
      break;
    }

    const openTag = html.slice(tagStart, tagEnd + 1);
    const classMatch = openTag.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const classValue = classMatch ? (classMatch[1] ?? classMatch[2] ?? "") : "";
    const isPdPage = /\bpd-page\b/i.test(classValue) && !/\bpd-desk-page\b/i.test(classValue);

    if (!isPdPage) {
      out += openTag;
      cursor = tagEnd + 1;
      continue;
    }

    let depth = 1;
    let scan = tagEnd + 1;
    let closeStart = -1;
    let closeEnd = -1;

    while (scan < len) {
      if (html.startsWith("<!--", scan)) {
        const commentEnd = html.indexOf("-->", scan + 4);
        scan = commentEnd === -1 ? len : commentEnd + 3;
        continue;
      }
      const nextMatch = html.slice(scan).match(/<(\/?)div(?=\s|>)/i);
      if (!nextMatch || nextMatch.index === undefined) break;

      const matchStart = scan + nextMatch.index;
      if (nextMatch[1] === "/") {
        const cEnd = html.indexOf(">", matchStart + 5);
        if (cEnd === -1) break;
        depth--;
        if (depth === 0) {
          closeStart = matchStart;
          closeEnd = cEnd + 1;
          break;
        }
        scan = cEnd + 1;
      } else {
        const oEnd = findHtmlTagEnd(html, matchStart + 4);
        if (oEnd === -1) break;
        depth++;
        scan = oEnd + 1;
      }
    }

    if (closeStart === -1 || closeEnd === -1) {
      out += openTag;
      cursor = tagEnd + 1;
      continue;
    }

    const innerHtml = html.slice(tagEnd + 1, closeStart);
    if (/\bpd-ornate-flow\b/i.test(innerHtml)) {
      out += html.slice(tagStart, closeEnd);
      cursor = closeEnd;
      continue;
    }

    const updatedOpenTag = /\bpd-page--ornate-flow\b/i.test(classValue)
      ? openTag
      : openTag.replace(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i, (_m, dq, sq) =>
        dq !== undefined ? `class="${dq} pd-page--ornate-flow"` : `class='${sq} pd-page--ornate-flow'`
      );

    out += `${updatedOpenTag}${buildOrnateFlowTableHtml(innerHtml)}</div>`;
    cursor = closeEnd;
  }

  return out;
}

/**
 * Wraps content in a complete, self-contained printable HTML document
 */
export function wrapInPrintHtml(options: WrapPrintHtmlOptions): string {
  const orientation = options.orientation || "portrait";

  if (options.theme === "ornate") {
    const variant: OrnateVariant =
      options.ornateVariant ||
      (orientation === "landscape"
        ? "landscape"
        : orientation === "a5l"
          ? "compact"
          : orientation === "pos"
            ? "pos"
            : "document");

    const suppressPageNumber = variant === "certificate" ? " @bottom-right { content: none; }" : "";
    const ornatePageRule =
      orientation === "landscape"
        ? `@page { size: A4 landscape; margin: 6mm 7mm;${suppressPageNumber} }`
        : orientation === "a5l"
          ? `@page { size: 210mm 148.5mm; margin: 5mm 6mm;${suppressPageNumber} }`
          : orientation === "pos" || variant === "pos"
            ? `@page { size: 80mm auto; margin: 2mm; @bottom-right { content: none; } }`
            : variant === "compact"
              ? `@page { size: A4 portrait; margin: 5mm 6mm;${suppressPageNumber} }`
              : `@page { size: A4 portrait; margin: 6mm 7mm;${suppressPageNumber} }`;

    const ornateCrest = options.ornateCrest ?? variant === "certificate";
    const ornateSeal = options.ornateSeal ?? variant === "certificate";
    const landscapeCls = orientation === "landscape" ? " pd-ornate--is-landscape" : "";
    const crestCls = ornateCrest ? " pd-ornate--has-crest" : "";
    const sealCls = ornateSeal ? " pd-ornate--has-seal" : "";
    const inkSaverCls = options.inkSaver ? " pd-ornate--ink-saver" : "";

    const hasOuterPage = /<div[^>]+class=["'][^"']*\bpd-(page|desk-page)\b/i.test(options.body);
    const hasDeskPage = /<div[^>]+class=["'][^"']*\bpd-desk-page\b/i.test(options.body);
    const hasOrnateFrame = /<[a-z][^>]*\bclass=["'][^"']*\bpd-ornate-(frame|shell|chrome)\b/i.test(options.body);

    let bodyMarkup: string;
    if (hasOrnateFrame) {
      bodyMarkup = hasOuterPage
        ? options.body
        : `<div class="pd-page pd-page--ornate-host${inkSaverCls}">\n    ${options.body}\n  </div>`;
    } else {
      const chromeHtml = renderOrnateChrome({
        variant,
        crest: ornateCrest,
        seal: ornateSeal,
        sealLabel: options.sealLabel,
        sealSubLabel: options.sealSubLabel,
        school: options.school,
        includeWatermarkLogo: options.includeWatermarkLogo,
        local: false,
      });

      if (hasOuterPage) {
        const shouldFlowWrap =
          !hasDeskPage &&
          (variant === "flow" || variant === "document" || variant === "landscape");
        const outerBody = shouldFlowWrap ? wrapOuterPdPagesWithFlow(options.body) : options.body;
        bodyMarkup = `<div class="pd-ornate-shell pd-ornate--${variant}${landscapeCls}${crestCls}${sealCls}${inkSaverCls}">\n    ${chromeHtml}\n    ${outerBody}\n  </div>`;
      } else {
        bodyMarkup = `<div class="pd-page pd-page--ornate pd-page--ornate-flow pd-ornate--${variant}${landscapeCls}${crestCls}${sealCls}${inkSaverCls}">\n    ${chromeHtml}\n    ${buildOrnateFlowTableHtml(options.body)}\n  </div>`;
      }
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.title)}</title>
  <link rel="stylesheet" href="${CERTIFICATE_LUXURY_FONTS_URL}">
  <style>
    ${PRINT_DOCS_CSS}
    ${PRINT_ORNATE_CSS}
    ${ornatePageRule}
    ${options.extraCss || ""}
  </style>
</head>
<body>
  ${bodyMarkup}
</body>
</html>`;
  }

  if (options.theme === "minimal") {
    const variant: MinimalVariant =
      options.minimalVariant ||
      (orientation === "landscape"
        ? "landscape"
        : orientation === "a5l"
          ? "compact"
          : orientation === "pos"
            ? "pos"
            : "document");

    const minimalPageRule =
      orientation === "landscape"
        ? `@page { size: A4 landscape; margin: 10mm 12mm; }`
        : orientation === "a5l"
          ? `@page { size: 210mm 148.5mm; margin: 8mm 10mm; }`
          : orientation === "pos" || variant === "pos"
            ? `@page { size: 80mm auto; margin: 2mm; }`
            : variant === "compact"
              ? `@page { size: A4 portrait; margin: 8mm 10mm; }`
              : `@page { size: A4 portrait; margin: 12mm 14mm 13mm; }`;

    const hasLocalPattern = /\bpd-minimal-bg--local\b/i.test(options.body);
    const patternHtml = hasLocalPattern
      ? ""
      : renderMinimalGeometricPatternSvg({
        variant,
        local: variant === "pos",
      });

    const hasOuterPage = /<div[^>]+class=["'][^"']*\bpd-(page|desk-page)\b/i.test(options.body);
    const bodyMarkup = hasOuterPage
      ? `<div class="pd-minimal-shell pd-minimal--${variant}">\n    ${patternHtml}\n    ${options.body}\n  </div>`
      : `<div class="pd-page pd-page--minimal pd-minimal--${variant}">\n    ${patternHtml}\n    <div class="pd-doc-content">${options.body}</div>\n  </div>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.title)}</title>
  <style>
    ${PRINT_DOCS_CSS}
    ${PRINT_MINIMAL_CSS}
    ${minimalPageRule}
    ${options.extraCss || ""}
  </style>
</head>
<body>
  ${bodyMarkup}
</body>
</html>`;
  }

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

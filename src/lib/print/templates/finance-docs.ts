/**
 * Unified Institutional Print Engine — Finance Document Templates
 * Standardized templates for Tuition Receipts (Standard, Dual Copy, POS Slip),
 * Salary Slips, Daily Cash Closing Statements, Monthly/Yearly Financial Statements,
 * Overdue Tuition Reports, and Fee Structure Schedules.
 */

import { escapeHtml, sanitizeLogoUrl } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { generateDocumentCode } from "@/lib/document-codes";
import type {
  TuitionReceiptData,
  SalarySlipData,
  MonthlyReport,
  YearlyReport,
  FeeDetailItem,
} from "@/types/finance";
import {
  formatTaka,
  formatCurrency,
  formatFeeLabel,
  getMonthName,
} from "@/lib/finance-utils";
import { isMonthlyFee, isPerExamFee } from "@/lib/finance/due-calculator";
import {
  type SchoolInfo,
  formatInstitutionContactLine,
  renderFullHeader,
  renderCompactHeader,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  renderQrSvg,
  renderMinimalGeometricPatternSvg,
  wrapInPrintHtml,
} from "../core";
import { amountInWords } from "../currency-to-words";

export type ReceiptFormat = "standard" | "dual" | "pos";

function formatZeroSafeSignedTaka(
  val: number | string | null | undefined,
  showPlus: boolean = false
): string {
  const num = Number(val || 0);
  if (num === 0) return formatTaka(0);
  if (num > 0) return `${showPlus ? "+" : ""}${formatTaka(num)}`;
  return `-${formatTaka(Math.abs(num))}`;
}

export interface RenderReceiptOptions {
  format?: ReceiptFormat;
  copyLabel?: string;
  showSignatures?: boolean;
  school?: SchoolInfo;
  isReprint?: boolean;
}

const FEE_HEAD_LABELS: Record<string, string> = {
  tuition: "Tuition Fee",
  tuition_fee: "Tuition Fee",
  exam: "Examination Fee",
  exam_fee: "Examination Fee",
  mct_exam: "Monthly Class Test (MCT) Fee",
  semester_exam: "Semester Examination Fee",
  admission: "Admission Fee",
  admission_fee: "Admission Fee",
  session: "Session Fee",
  session_fee: "Session Fee",
  arrears: "Previous Outstanding Arrears",
  sports: "Sports Fee",
  sports_fee: "Sports Fee",
  library: "Library Fee",
  library_fee: "Library Fee",
  book: "Books & Stationery Fee",
  books: "Books & Stationery Fee",
  hostel: "Hostel Fee",
  transport: "Transport Fee",
  multiple: "Consolidated Fees",
  other: "Other Institutional Fee",
};

/**
 * Standardizes fee-head display title & subtitle identically across print templates and live receipt previews.
 */
export function formatFeeItemLabel(
  item: Pick<FeeDetailItem, "type" | "month" | "year" | "exam_name" | "description">,
  fallback?: { month_name?: string; year?: number | string }
): { title: string; subtitle: string } {
  const rawType = String(item.type || "tuition").trim();
  const normalizedKey = rawType.toLowerCase().replace(/\s+/g, "_");
  const title =
    FEE_HEAD_LABELS[normalizedKey] ||
    rawType
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const resolvedYear = item.year ?? fallback?.year;
  let subtitle = "";

  if (item.description && item.description.trim()) {
    subtitle = item.description.trim();
  } else if (normalizedKey === "arrears") {
    subtitle = resolvedYear ? `Academic Session ${resolvedYear}` : "Past Dues";
  } else if (item.exam_name && item.exam_name.trim()) {
    subtitle = `Exam: ${item.exam_name.trim()}`;
  } else if (item.month) {
    const monthStr = getMonthName(item.month);
    subtitle = `Period: ${monthStr}${resolvedYear ? ` ${resolvedYear}` : ""}`.trim();
  } else if (fallback?.month_name) {
    subtitle = `Period: ${fallback.month_name}${resolvedYear ? ` ${resolvedYear}` : ""}`.trim();
  } else if (resolvedYear) {
    subtitle = `Session ${resolvedYear}`;
  }

  return { title, subtitle };
}

/**
 * Formats payment method slug into clean English label.
 */
export function formatPaymentMethodLabel(method?: string | null): string {
  const normalized = (method || "cash").trim().toLowerCase();
  if (normalized === "mobile_banking") return "Mobile Banking";
  if (normalized === "bank") return "Bank Transfer";
  if (normalized === "cash") return "Cash";
  return normalized
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Generate HTML for Tuition / Fee Money Receipt (A4 / Dual Copy / 80mm POS)
 */
export function generateTuitionReceiptHtml(
  data: TuitionReceiptData,
  options: RenderReceiptOptions = {}
): string {
  const format = options.format || "standard";
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const netPayable =
    Number(data.amount_due) + Number(data.fine || 0) - Number(data.discount || 0);
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === "void";
  const hasAdjustmentOrBalance =
    Number(data.fine || 0) > 0 || Number(data.discount || 0) > 0 || remainingDue > 0;

  const statusText = isVoid ? "VOIDED" : isPaid ? "PAID" : isPartial ? "PARTIAL" : "DUE";

  const feeItems: FeeDetailItem[] =
    data.fee_details && data.fee_details.length > 0
      ? data.fee_details
      : [
        {
          type: data.fee_type || "tuition",
          amount: data.amount_due,
          year: data.year,
        },
      ];

  const formattedDate = new Date(data.payment_date).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  // POS Thermal Receipt Format (80mm roll width)
  if (format === "pos") {
    const posRows = feeItems
      .map((f) => {
        const { title, subtitle } = formatFeeItemLabel(f, {
          month_name: data.month_name,
          year: data.year,
        });
        return `
          <tr>
            <td style="padding: 2.5px 0; vertical-align: top;">
              <div data-emphasis="true" style="color: #111827;">${escapeHtml(title)}</div>
              ${subtitle ? `<div style="font-size: 7.2pt; color: #475569;">${escapeHtml(subtitle)}</div>` : ""}
            </td>
            <td class="pd-num" data-emphasis="true" style="text-align: right; padding: 2.5px 0; white-space: nowrap; vertical-align: top;">${formatCurrency(f.amount, false)}</td>
          </tr>
        `;
      })
      .join("");

    const posContactLine = formatInstitutionContactLine(school);
    const posLogoUrl = sanitizeLogoUrl(school.logo_url);
    const posContent = `
      <div style="width: 100%; margin: 0 auto; padding: 1mm 1mm; font-family: var(--p-font-sans); font-size: 8.8pt; color: var(--p-ink); background: transparent; font-variant-numeric: tabular-nums;">
        <div style="text-align: center; border-bottom: 0.75pt dashed var(--p-rule); padding-bottom: 2.5mm; margin-bottom: 2.5mm;">
          ${posLogoUrl ? `<img src="${escapeHtml(posLogoUrl)}" alt="" style="width: 10mm; height: 10mm; object-fit: contain; margin: 0 auto 1.2mm; display: block;" />` : ""}
          <h2 style="font-family: var(--p-font-sans); font-size: 13pt; font-weight: 700; margin: 0 0 1mm; line-height: 1.15; color: var(--p-ink);">${escapeHtml(school.name || INSTITUTION_DEFAULTS.name)}</h2>
          ${school.address ? `<p style="font-size: 7.4pt; color: var(--p-ink-2); margin: 0; line-height: 1.3;">${escapeHtml(school.address)}</p>` : ""}
          ${posContactLine ? `<p style="font-size: 7pt; color: var(--p-ink-2); margin: 0.6mm 0 0; line-height: 1.3;">${escapeHtml(posContactLine)}</p>` : ""}
          <div class="pd-section-title" style="font-size: 9pt; margin-top: 1.8mm; text-transform: uppercase; letter-spacing: 0.06em; color: var(--p-ink);">
            Fee Receipt (${escapeHtml(statusText)})${options.isReprint ? ` <span style="font-size: 7pt; border: 0.5pt solid #111; padding: 0 1mm; margin-left: 1mm;">REPRINT</span>` : ""}
          </div>
        </div>

        <div style="font-size: 8pt; line-height: 1.45; border-bottom: 0.75pt dashed var(--p-hair); padding-bottom: 2mm; margin-bottom: 2mm;">
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="flex-shrink:0;">Receipt No:</span><strong class="pd-mono" style="text-align:right; word-break:break-all;">${escapeHtml(data.receipt_number)}</strong></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="flex-shrink:0;">Date:</span><span class="pd-num" style="text-align:right;">${escapeHtml(formattedDate)}</span></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="flex-shrink:0;">Student:</span><strong data-emphasis="true" style="text-align:right;">${escapeHtml(data.student.name)}</strong></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="flex-shrink:0;">Class &amp; Roll:</span><span style="text-align:right;">${escapeHtml(data.student.class_name)}${data.student.section ? ` (${escapeHtml(data.student.section)})` : ""} • <strong class="pd-num">${escapeHtml(data.student.roll || "—")}</strong></span></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="flex-shrink:0;">Method:</span><span style="text-align:right;">${escapeHtml(formatPaymentMethodLabel(data.payment_method))}</span></div>
        </div>

        <table style="width: 100%; font-size: 8pt; border-collapse: collapse; margin-bottom: 2mm;">
          <thead style="display: table-header-group;">
            <tr style="border-bottom: 0.75pt solid var(--p-rule); break-inside: avoid; page-break-inside: avoid;">
              <th style="text-align: left; padding: 1mm 0; font-size: 7.5pt; text-transform: uppercase;">Particulars</th>
              <th style="text-align: right; padding: 1mm 0; font-size: 7.5pt; text-transform: uppercase;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${posRows}
          </tbody>
        </table>

        <div style="border-top: 0.75pt dashed var(--p-hair); padding-top: 1.8mm; font-size: 8.2pt; line-height: 1.45;">
          ${hasAdjustmentOrBalance ? `<div style="display:flex; justify-content:space-between;"><span>Subtotal:</span><span class="pd-num">${formatTaka(data.amount_due)}</span></div>` : ""}
          ${Number(data.fine) > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Late Fine:</span><span class="pd-num">+${formatTaka(data.fine)}</span></div>` : ""}
          ${Number(data.discount) > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Discount:</span><span class="pd-num">-${formatTaka(data.discount)}</span></div>` : ""}
          ${hasAdjustmentOrBalance ? `<div style="display:flex; justify-content:space-between; border-top: 0.5pt dotted var(--p-hair); padding-top: 1mm; margin-top: 0.8mm;" data-emphasis="true"><span>Net Payable:</span><span class="pd-num">${formatTaka(netPayable)}</span></div>` : ""}
          <div style="display:flex; justify-content:space-between; font-size: 9.8pt; padding: 1mm 0;" data-emphasis="true"><span>${hasAdjustmentOrBalance ? "AMOUNT PAID:" : "TOTAL PAID:"}</span><span class="pd-num">${formatTaka(amountPaid)}</span></div>
          ${remainingDue > 0 ? `<div style="display:flex; justify-content:space-between; color: #B91C1C;" data-emphasis="true"><span>Remaining Due:</span><span class="pd-num">${formatTaka(remainingDue)}</span></div>` : ""}
        </div>

        <div style="font-size: 7.4pt; margin-top: 1.8mm; border-top: 0.5pt dotted var(--p-hair); padding-top: 1.5mm; color: var(--p-ink-2);">
          <strong>In Words:</strong> ${escapeHtml(amountInWords(amountPaid))}
        </div>

        ${data.note ? `<div style="font-size: 7.2pt; margin-top: 1mm; color: var(--p-ink-3);"><strong>Remarks:</strong> ${escapeHtml(data.note)}</div>` : ""}

        <div style="margin-top: 3mm; padding-top: 2mm; border-top: 0.75pt dashed var(--p-hair); text-align: center;">
          ${renderQrSvg(data.receipt_number, "Verify", { sizeMm: 16, hideCodeText: true })}
        </div>
      </div>
    `;

    return wrapInPrintHtml({
      title: `Receipt_${data.receipt_number}`,
      body: posContent,
      orientation: "pos",
      theme: "minimal",
      minimalVariant: "pos",
      school,
      extraCss: `@page { size: 80mm auto; margin: 2mm; } body { width: 100%; max-width: 76mm; margin: 0 auto; background: #ffffff; overflow-wrap: break-word; } .pd-minimal-bg { display: none !important; }`,
    });
  }

  // Full / Dual A4 Receipt Builder
  const stampClass = isVoid
    ? "pd-status-stamp--void"
    : isPaid
      ? "pd-status-stamp--paid"
      : isPartial
        ? "pd-status-stamp--partial"
        : "pd-status-stamp--due";

  const renderSingleReceiptBody = (copyLabel: string, isCompactDual = false) => {
    const tableRowsHtml = feeItems
      .map((f, i) => {
        const { title, subtitle } = formatFeeItemLabel(f, {
          month_name: data.month_name,
          year: data.year,
        });
        return `
          <tr>
            <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
            <td>
              <div data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(title)}</div>
              ${subtitle ? `<div style="font-size: ${isCompactDual ? "6.8pt" : "7.5pt"}; color: var(--p-ink-3);">${escapeHtml(subtitle)}</div>` : ""}
            </td>
            <td class="pd-text-right pd-num" data-emphasis="true" style="white-space: nowrap;">${formatCurrency(f.amount, false)}</td>
          </tr>
        `;
      })
      .join("");

    const summaryRowsHtml = `
      ${hasAdjustmentOrBalance ? `
        <div class="pd-summary-row">
          <span>Subtotal</span>
          <span class="pd-num">${formatTaka(data.amount_due)}</span>
        </div>
      ` : ""}
      ${Number(data.fine) > 0 ? `
        <div class="pd-summary-row">
          <span>Late Fine</span>
          <span class="pd-num">+${formatTaka(data.fine)}</span>
        </div>
      ` : ""}
      ${Number(data.discount) > 0 ? `
        <div class="pd-summary-row" data-emphasis="true" style="color: #157A4A;">
          <span>Discount</span>
          <span class="pd-num">-${formatTaka(data.discount)}</span>
        </div>
      ` : ""}
      ${hasAdjustmentOrBalance ? `
        <div class="pd-summary-row pd-net-payable" data-emphasis="true">
          <span>Net Payable</span>
          <span class="pd-num">${formatTaka(netPayable)}</span>
        </div>
      ` : ""}
      <div class="pd-summary-row pd-amount-paid" data-emphasis="true" style="${isCompactDual ? "font-size: 9.5pt; padding-top: 1mm;" : ""}">
        <span>${hasAdjustmentOrBalance ? "Amount Paid" : "Total Paid"}</span>
        <span class="pd-num">${formatTaka(amountPaid)}</span>
      </div>
      ${remainingDue > 0 ? `
        <div class="pd-summary-row pd-remaining-due">
          <span>Remaining Due</span>
          <span class="pd-num">${formatTaka(remainingDue)}</span>
        </div>
      ` : ""}
    `;

    // Balanced compact vertical rhythm for dual-copy WITHOUT any max-height / overflow: hidden clipping
    const outerAttrs = isCompactDual
      ? `class="pd-receipt-compact" style="padding: 2.2mm 3.2mm;"`
      : `style="position: relative; padding: 1mm 2mm; background: transparent;"`;

    return `
      <div ${outerAttrs}>
        ${isCompactDual ? renderMinimalGeometricPatternSvg({ variant: "compact", local: true }) : ""}
        <div class="pd-doc-content">
          ${renderCompactHeader(school)}

          <div class="pd-title-wrap" style="margin-top: ${isCompactDual ? "0.4mm" : "1mm"}; margin-bottom: ${isCompactDual ? "1.6mm" : "3mm"};">
            <h2 class="pd-doc-title pd-section-title" style="${isCompactDual ? "font-size: 10pt;" : ""}">MONEY RECEIPT</h2>
          </div>

          <div class="pd-meta-row" style="${isCompactDual ? "font-size: 8pt; margin-bottom: 1.8mm;" : ""}">
            <div><strong>RECEIPT NO:</strong> ${escapeHtml(data.receipt_number)}${copyLabel ? ` &nbsp;|&nbsp; <strong>COPY:</strong> ${escapeHtml(options.isReprint ? `${copyLabel} (REPRINT)` : copyLabel)}` : options.isReprint ? " &nbsp;|&nbsp; <strong>REPRINT</strong>" : ""}</div>
            <div><strong>DATE:</strong> ${escapeHtml(formattedDate)}</div>
            <div><strong>CLASS:</strong> ${escapeHtml(data.student?.class_name || "—")}${data.student?.section ? ` &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(data.student.section)}` : ""}</div>
          </div>

          <div class="pd-info-grid pd-minimal-strip" style="grid-template-columns: ${data.student?.student_id ? "1.6fr 0.45fr 0.88fr 0.86fr 0.92fr 0.56fr" : "1.7fr 0.55fr 0.86fr 0.98fr 0.65fr"}; margin-bottom: ${isCompactDual ? "1.6mm" : "3.5mm"}; padding: ${isCompactDual ? "1.2mm 0" : "2mm 0"};">
            <div class="pd-info-item">
              <span class="pd-info-label">Student Name</span>
              <span class="pd-info-value" data-emphasis="true">${escapeHtml(data.student?.name || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Roll</span>
              <span class="pd-info-value pd-num" data-emphasis="true">${escapeHtml(data.student?.roll || data.student?.student_id || "—")}</span>
            </div>
            ${data.student?.student_id ? `
            <div class="pd-info-item">
              <span class="pd-info-label">Student ID</span>
              <span class="pd-info-value pd-mono">${escapeHtml(data.student.student_id)}</span>
            </div>
            ` : ""}
            <div class="pd-info-item">
              <span class="pd-info-label">Academic Year</span>
              <span class="pd-info-value pd-num">${escapeHtml(String(data.year || new Date().getFullYear()))}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Payment Method</span>
              <span class="pd-info-value">${escapeHtml(formatPaymentMethodLabel(data.payment_method))}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Status</span>
              <span class="pd-info-value"><span class="pd-status-stamp ${stampClass}" style="font-size: 7pt; padding: 0.25mm 1.6mm;">${escapeHtml(statusText)}</span></span>
            </div>
          </div>

          <table class="pd-table" style="margin-bottom: ${isCompactDual ? "1.6mm" : "3mm"};">
            <thead>
              <tr>
                <th class="pd-text-center" style="width: 28px;">#</th>
                <th>Description</th>
                <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>

          ${isCompactDual ? `
            <div style="display: flex; gap: 3mm; align-items: stretch; margin-bottom: 1.5mm;">
              <div style="flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 1.2mm;">
                <div class="pd-words-box" style="margin-bottom: 0; padding: 1mm 2.2mm;">
                  <div class="pd-words-label" style="font-size: 6.4pt;">Amount in Words</div>
                  <div class="pd-words-text" data-emphasis="true" style="font-size: 7.8pt;">${escapeHtml(amountInWords(amountPaid))}</div>
                  ${data.note ? `
                    <div style="font-size: 6.9pt; color: var(--p-ink-2); margin-top: 0.8mm; padding-top: 0.6mm; border-top: 0.35pt dashed var(--p-hair);">
                      <span>Remarks:</span> ${escapeHtml(data.note)}
                    </div>
                  ` : ""}
                </div>
              </div>
              <div class="pd-summary-box" style="width: 66mm; padding: 1mm 2mm; font-size: 7.8pt; gap: 0.6mm;">
                ${summaryRowsHtml}
              </div>
            </div>
          ` : `
            <div class="pd-summary-section">
              <div class="pd-summary-box">
                ${summaryRowsHtml}
              </div>
            </div>

            <div class="pd-words-box">
              <div class="pd-words-label">Amount in Words</div>
              <div class="pd-words-text" data-emphasis="true">${escapeHtml(amountInWords(amountPaid))}</div>
              ${data.note ? `
                <div style="font-family: var(--p-font-sans); font-size: 8.2pt; color: var(--p-ink-2); margin-top: 1.4mm; padding-top: 1mm; border-top: 0.35pt dashed var(--p-hair);">
                  <span>Remarks:</span> ${escapeHtml(data.note)}
                </div>
              ` : ""}
            </div>
          `}

          <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: ${isCompactDual ? "1.8mm" : "6mm"};">
            <div>
              ${renderQrSvg(data.receipt_number, "Verify", { sizeMm: isCompactDual ? 12 : 16, hideCodeText: true })}
            </div>
            <div style="flex: 1; max-width: 140mm; margin-left: 4mm;">
              ${renderSignatureBlocks([
      { title: "Received By" },
      { title: "Accountant" },
      {
        title: "Principal",
        name: school?.principal_name || undefined,
      },
    ])}
            </div>
          </div>

          ${renderDocFooter({
      docNo: data.receipt_number,
      website: school?.website || undefined,
      hidePageText: isCompactDual,
    })}
        </div>
      </div>
    `;
  };

  let pageBody = "";
  if (format === "dual") {
    if (feeItems.length > 3) {
      pageBody = `
        <div class="pd-page" style="page-break-after: always; break-after: page; padding: 0;">
          ${renderSingleReceiptBody("STUDENT COPY", false)}
        </div>
        <div class="pd-page" style="page-break-after: auto; break-after: auto; padding: 0;">
          ${renderSingleReceiptBody("OFFICE COPY", false)}
        </div>
      `;
    } else {
      pageBody = `
        <div style="display: flex; flex-direction: column; justify-content: space-between; min-height: 274mm; gap: 3mm;">
          <div style="display: flex; flex-direction: column; justify-content: space-between;">${renderSingleReceiptBody("STUDENT COPY", true)}</div>
          <div class="pd-cut-divider" style="margin: 1mm 0;">
            <div class="pd-cut-line"></div>
            <div class="pd-cut-badge" style="font-size: 7.2pt;">
              &#9986; <span>Cut Along Line</span>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; justify-content: space-between;">${renderSingleReceiptBody("OFFICE COPY", true)}</div>
        </div>
      `;
    }
  } else {
    pageBody = renderSingleReceiptBody(options.copyLabel || "", false);
  }

  return wrapInPrintHtml({
    title: `Receipt_${data.receipt_number}`,
    body: pageBody,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: format === "dual" ? "compact" : "document",
    school,
    extraCss: format === "dual" ? `@page { size: A4 portrait; margin: 7mm 9mm; }` : "",
  });
}

/**
 * Generate HTML for Salary Payslip
 */
export function generateSalarySlipHtml(
  data: SalarySlipData,
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const allowancesRows = (data.allowances || [])
    .map(
      (a) => `
    <tr>
      <td style="padding-left: 5mm; color: var(--p-ink-2);">${escapeHtml(a.label)}</td>
      <td class="pd-text-right pd-num" data-emphasis="true">+${formatTaka(a.amount)}</td>
    </tr>
  `
    )
    .join("");

  const deductionsRows = (data.deductions || [])
    .map(
      (d) => `
    <tr>
      <td style="padding-left: 5mm; color: #B91C1C;">${escapeHtml(d.label)}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: #B91C1C;">-${formatTaka(d.amount)}</td>
    </tr>
  `
    )
    .join("");

  const totalDeductions = (data.deductions || []).reduce(
    (acc, curr) => acc + Number(curr.amount || 0),
    0
  );

  const formattedDate = new Date(data.payment_date).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("SALARY PAYSLIP")}

        <div class="pd-meta-row">
          <div><strong>SLIP NO:</strong> ${escapeHtml(data.slip_number)}</div>
          <div><strong>MONTH &amp; YEAR:</strong> ${escapeHtml(data.month_name)} ${data.year}</div>
          <div><strong>DISBURSAL DATE:</strong> ${escapeHtml(formattedDate)}</div>
          <div><strong>METHOD:</strong> ${escapeHtml(formatPaymentMethodLabel(data.payment_method || "bank"))}</div>
        </div>

        <div class="pd-info-grid pd-info-grid-4 pd-minimal-strip">
          <div class="pd-info-item">
            <span class="pd-info-label">Employee Name</span>
            <span class="pd-info-value" data-emphasis="true">${escapeHtml(data.staff?.name || "—")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Designation</span>
            <span class="pd-info-value">${escapeHtml(data.staff?.designation || "Staff")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Phone</span>
            <span class="pd-info-value pd-num">${escapeHtml(data.staff?.phone || "—")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Status</span>
            <span class="pd-info-value"><span class="pd-status-stamp pd-status-stamp--paid" style="font-size: 7pt; padding: 0.25mm 1.6mm;">PAID</span></span>
          </div>
        </div>

        <table class="pd-table" style="margin-bottom: 4mm;">
          <thead>
            <tr>
              <th>Description</th>
              <th class="pd-text-right" style="width: 140px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-emphasis="true" style="color: var(--p-ink);">Basic Salary</td>
              <td class="pd-text-right pd-num" data-emphasis="true">${formatTaka(data.basic_salary)}</td>
            </tr>
            ${allowancesRows ? `
              <tr class="pd-total-row">
                <td colspan="2" style="font-size: 8.5pt; text-transform: uppercase; color: var(--p-ink-2); padding: 1.2mm 2.5mm;">Allowances</td>
              </tr>
              ${allowancesRows}
            ` : ""}
            ${deductionsRows ? `
              <tr class="pd-total-row">
                <td colspan="2" style="font-size: 8.5pt; text-transform: uppercase; color: #B91C1C; padding: 1.2mm 2.5mm;">Deductions</td>
              </tr>
              ${deductionsRows}
            ` : ""}
          </tbody>
        </table>

        <div class="pd-summary-section">
          <div class="pd-summary-box">
            ${totalDeductions > 0 ? `
              <div class="pd-summary-row">
                <span>Gross Earnings</span>
                <span class="pd-num">${formatTaka(data.gross_salary)}</span>
              </div>
              <div class="pd-summary-row" style="color: #B91C1C;">
                <span>Total Deductions</span>
                <span class="pd-num">-${formatTaka(totalDeductions)}</span>
              </div>
            ` : ""}
            <div class="pd-summary-row pd-amount-paid">
              <span>Net Pay</span>
              <span class="pd-num">${formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        <div class="pd-words-box">
          <div class="pd-words-label">Amount in Words</div>
          <div class="pd-words-text" data-emphasis="true">${escapeHtml(amountInWords(data.net_salary))}</div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm;">
          <div>
            ${renderQrSvg(data.slip_number, "Verify", { sizeMm: 16, hideCodeText: true })}
          </div>
          <div style="flex: 1; max-width: 140mm;">
            ${renderSignatureBlocks([
    { title: "Employee Signature" },
    { title: "Accountant" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}
          </div>
        </div>

        ${renderDocFooter({
    docNo: data.slip_number,
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Salary_Slip_${data.slip_number}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "document",
    school,
  });
}

/* ==========================================================================
   Daily Cash Closing Statement
   ========================================================================== */

export interface DailyClosingMethodBucket {
  income?: number;
  expense?: number;
}

export interface DailyClosingTuitionItem {
  student: string;
  class?: string | null;
  receipt: string;
  method?: string | null;
  amount: number | string;
}

export interface DailyClosingExpenseItem {
  category: string;
  description: string;
  amount: number | string;
}

export interface DailyClosingSalaryItem {
  staff?: string | null;
  slip?: string | null;
  amount: number | string;
}

export interface DailyClosingReportData {
  date: string;
  school?: SchoolInfo;
  tuition_collected: number;
  tuition_count: number;
  total_expense?: number;
  salary_paid?: number;
  net_cash_in_hand: number;
  method_breakdown?: {
    cash?: DailyClosingMethodBucket;
    bank?: DailyClosingMethodBucket;
    mobile_banking?: DailyClosingMethodBucket;
  };
  tuition_payments?: DailyClosingTuitionItem[];
  expenses?: DailyClosingExpenseItem[];
  salary_payments?: DailyClosingSalaryItem[];
  cash_denomination?: {
    total_counted: number;
    variance: number;
    breakdown: Array<{ denom: number; count: number; subtotal: number }>;
  };
}

/**
 * Generate HTML for Daily Cash Closing Statement
 */
export function generateDailyClosingHtml(
  data: DailyClosingReportData,
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const tuitionRows = (data.tuition_payments || [])
    .map(
      (p, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
      <td data-emphasis="true">${escapeHtml(p.student)}</td>
      <td>${escapeHtml(p.class || "—")}</td>
      <td class="pd-mono">${escapeHtml(p.receipt)}</td>
      <td>${escapeHtml(formatPaymentMethodLabel(p.method))}</td>
      <td class="pd-text-right pd-num" data-emphasis="true">${formatTaka(p.amount)}</td>
    </tr>
  `
    )
    .join("");

  const expenseRows = (data.expenses || [])
    .map(
      (e, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
      <td data-emphasis="true" style="text-transform: capitalize;">${escapeHtml(e.category.replace(/_/g, " "))}</td>
      <td>${escapeHtml(e.description)}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: #B91C1C;">-${formatTaka(e.amount)}</td>
    </tr>
  `
    )
    .join("");

  const salaryRows = (data.salary_payments || [])
    .map(
      (s, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
      <td data-emphasis="true">${escapeHtml(s.staff || "—")}</td>
      <td class="pd-mono">${escapeHtml(s.slip || "—")}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: #B91C1C;">-${formatTaka(s.amount)}</td>
    </tr>
  `
    )
    .join("");

  const cashIncome = Number(data.method_breakdown?.cash?.income || 0);
  const bankIncome = Number(data.method_breakdown?.bank?.income || 0);
  const mobileIncome = Number(data.method_breakdown?.mobile_banking?.income || 0);

  const formattedDate = new Date(data.date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}

        ${renderDocTitle("DAILY CASH CLOSING STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>DATE:</strong> ${escapeHtml(formattedDate)}</div>
          <div><strong>RECEIPTS:</strong> ${data.tuition_count}</div>
          <div><strong>COLLECTIONS:</strong> ${formatTaka(data.tuition_collected)}</div>
          <div><strong>CASH IN HAND:</strong> ${formatTaka(data.net_cash_in_hand)}</div>
        </div>

        <div class="pd-info-grid pd-minimal-strip" style="grid-template-columns: 1fr 1fr 1.35fr;">
          <div class="pd-info-item">
            <span class="pd-info-label">Fee Collections</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12pt;">${formatTaka(data.tuition_collected)}</span>
            <span style="font-size: 7.8pt; color: var(--p-ink-3);">${data.tuition_count} receipt(s)</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Outflows</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12pt; color: #B91C1C;">${formatTaka(Number(data.total_expense || 0) + Number(data.salary_paid || 0))}</span>
            <span style="font-size: 7.8pt; color: var(--p-ink-3);"><span style="white-space: nowrap;">Expenses: ${formatTaka(data.total_expense || 0)}</span>${Number(data.salary_paid || 0) > 0 ? ` &bull; <span style="white-space: nowrap;">Payroll: ${formatTaka(data.salary_paid)}</span>` : ""}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Cash in Hand</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12pt; color: var(--p-ink);">${formatZeroSafeSignedTaka(data.net_cash_in_hand, true)}</span>
            <span style="font-size: 7.8pt; color: var(--p-ink-3);"><span style="white-space: nowrap;">Cash: ${formatTaka(cashIncome)}</span> &bull; <span style="white-space: nowrap;">Bank: ${formatTaka(bankIncome)}</span> &bull; <span style="white-space: nowrap;">Mobile: ${formatTaka(mobileIncome)}</span></span>
          </div>
        </div>

        ${tuitionRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm;">
              Fee Collections
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Student Name</th>
                  <th>Class</th>
                  <th>Receipt No</th>
                  <th>Method</th>
                  <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${tuitionRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${salaryRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm; color: #B91C1C;">
              Salary Disbursements (${data.salary_payments?.length || 0})
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Staff Name</th>
                  <th>Slip No</th>
                  <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${salaryRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${expenseRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm; color: #B91C1C;">
              Expenses (${data.expenses?.length || 0})
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${expenseRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${data.cash_denomination && data.cash_denomination.total_counted > 0 ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm;">
              Physical Cash Verification
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th>Denomination (BDT)</th>
                  <th class="pd-text-center">Count</th>
                  <th class="pd-text-right" style="width: 115px;">Subtotal (BDT)</th>
                </tr>
              </thead>
              <tbody>
                ${data.cash_denomination.breakdown.map((b) => `
                  <tr>
                    <td class="pd-num" data-emphasis="true">${formatTaka(b.denom)}</td>
                    <td class="pd-text-center pd-num">${b.count}</td>
                    <td class="pd-text-right pd-num">${formatCurrency(b.subtotal, false)}</td>
                  </tr>
                `).join("")}
                <tr class="pd-total-row">
                  <td colspan="2" style="text-align: right;">Physical Cash Counted</td>
                  <td class="pd-text-right pd-num">${formatTaka(data.cash_denomination.total_counted)}</td>
                </tr>
                <tr>
                  <td colspan="2" data-emphasis="true" style="text-align: right;">Cash Drawer Variance (Counted - System)</td>
                  <td class="pd-text-right pd-num" data-emphasis="true" style="${data.cash_denomination.variance !== 0 ? "color: #B91C1C;" : ""}">${formatZeroSafeSignedTaka(data.cash_denomination.variance, true)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ` : ""}

        ${renderSignatureBlocks([
    { title: "Cashier" },
    { title: "Accountant" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}

        ${renderDocFooter({
    docNo: generateDocumentCode("DCL", { year: data.date }),
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Daily_Closing_${data.date}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}

/* ==========================================================================
   Monthly Financial Statement
   ========================================================================== */

export interface MonthlyReportCategoryItem {
  category: string;
  amount: number;
}

export interface MonthlyReportPrintData
  extends Omit<MonthlyReport, "tuition_summary" | "salary_summary"> {
  school?: SchoolInfo;
  tuition_summary?: Partial<MonthlyReport["tuition_summary"]>;
  salary_summary?: Partial<MonthlyReport["salary_summary"]>;
}

/**
 * Generate HTML for Monthly Financial Statement
 */
export function generateMonthlyReportHtml(
  data: MonthlyReportPrintData,
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const incomeRows = (data.income_breakdown || [])
    .map(
      (i) => `
    <tr>
      <td style="text-transform: capitalize;">${escapeHtml(i.category.replace(/_/g, " "))}</td>
      <td class="pd-text-right pd-num" data-emphasis="true">${formatTaka(i.amount)}</td>
    </tr>
  `
    )
    .join("");

  const expenseRows = (data.expense_breakdown || [])
    .map(
      (e) => `
    <tr>
      <td style="text-transform: capitalize;">${escapeHtml(e.category.replace(/_/g, " "))}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: #B91C1C;">-${formatTaka(e.amount)}</td>
    </tr>
  `
    )
    .join("");

  const totalIncome = (data.income_breakdown || []).reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );
  const totalExpense = (data.expense_breakdown || []).reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("MONTHLY FINANCIAL STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>MONTH &amp; YEAR:</strong> ${escapeHtml(getMonthName(data.month))} ${data.year}</div>
          <div><strong>TOTAL INCOME:</strong> ${formatTaka(totalIncome)}</div>
          <div><strong>TOTAL EXPENSE:</strong> ${formatTaka(totalExpense)}</div>
          <div><strong>NET BALANCE:</strong> ${formatTaka(data.net_balance)}</div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-bottom: 4mm;">
          <div>
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; margin-bottom: 2mm;">
              Income
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th class="pd-text-right">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                ${incomeRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No income records</td></tr>'}
                <tr class="pd-total-row">
                  <td>Total Income</td>
                  <td class="pd-text-right pd-num">${formatTaka(totalIncome)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; text-transform: uppercase; margin-bottom: 2mm; color: #B91C1C;">
              Expenses
            </div>
            <table class="pd-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th class="pd-text-right">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                ${expenseRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No expense records</td></tr>'}
                <tr class="pd-total-row">
                  <td style="color: #B91C1C;">Total Expense</td>
                  <td class="pd-text-right pd-num" style="color: #B91C1C;">-${formatTaka(totalExpense)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="pd-info-grid pd-info-grid-3 pd-minimal-strip">
          <div class="pd-info-item">
            <span class="pd-info-label">Tuition Collection</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 11.5pt;">${formatTaka(data.tuition_summary?.total_collected || 0)}</span>
            <span style="font-size: 7.8pt; color: var(--p-ink-3);">
              Due: ${formatTaka(data.tuition_summary?.total_due || 0)} &bull; ${data.tuition_summary?.collection_rate || 0}%
            </span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Payroll Disbursed</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 11.5pt;">${formatTaka(data.salary_summary?.total_paid || 0)}</span>
            <span style="font-size: 7.8pt; color: var(--p-ink-3);">
              ${data.salary_summary?.total_teachers || 0} Faculty &bull; ${data.salary_summary?.total_staff || 0} Staff
            </span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Net Balance</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12.5pt; color: ${data.net_balance >= 0 ? "#157A4A" : "#B91C1C"};">
              ${formatZeroSafeSignedTaka(data.net_balance, true)}
            </span>
          </div>
        </div>

        ${renderSignatureBlocks([
    { title: "Accounts Officer" },
    { title: "Auditor" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}

        ${renderDocFooter({
    docNo: generateDocumentCode("MFS", { year: data.year }),
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Finance_Report_${getMonthName(data.month)}_${data.year}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}

/**
 * Generate HTML for Annual Financial Statement & Audit Report
 */
export function generateYearlyReportHtml(
  data: YearlyReport & { school?: SchoolInfo },
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const monthRows = (data.monthly_summary || [])
    .map(
      (m) => `
    <tr>
      <td data-emphasis="true">${getMonthName(m.month)}</td>
      <td class="pd-text-right pd-num">${Number(m.income || 0) === 0 ? formatCurrency(0, false) : `+${formatCurrency(m.income, false)}`}</td>
      <td class="pd-text-right pd-num" style="${Number(m.expense || 0) > 0 ? "color: #B91C1C;" : ""}">${Number(m.expense || 0) === 0 ? formatCurrency(0, false) : `-${formatCurrency(m.expense, false)}`}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="${m.balance < 0 ? "color: #B91C1C;" : ""}">
        ${Number(m.balance || 0) === 0 ? formatCurrency(0, false) : `${m.balance > 0 ? "+" : "-"}${formatCurrency(Math.abs(m.balance), false)}`}
      </td>
    </tr>
  `
    )
    .join("");

  const closingBalance = Number(data.start_balance || 0) + Number(data.net_balance || 0);

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("ANNUAL FINANCIAL STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>FISCAL YEAR:</strong> ${data.year}</div>
          <div><strong>OPENING RESERVE:</strong> ${formatTaka(data.start_balance)}</div>
          <div><strong>TOTAL INCOME:</strong> ${formatTaka(data.total_income)}</div>
          <div><strong>NET BALANCE:</strong> ${formatTaka(data.net_balance)}</div>
        </div>

        <div class="pd-info-grid pd-info-grid-2 pd-minimal-strip">
          <div class="pd-info-item">
            <span class="pd-info-label">Opening Balance</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12pt;">${formatTaka(data.start_balance)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Closing Balance (After Annual Net)</span>
            <span class="pd-info-value pd-num" data-emphasis="true" style="font-size: 12pt; color: ${closingBalance < 0 ? "#B91C1C" : "#157A4A"};">
              ${formatZeroSafeSignedTaka(closingBalance, false)}
            </span>
          </div>
        </div>

        <table class="pd-table" style="margin-bottom: 4mm;">
          <thead>
            <tr>
              <th>Month</th>
              <th class="pd-text-right">Inflow (BDT)</th>
              <th class="pd-text-right">Outflow (BDT)</th>
              <th class="pd-text-right">Net Balance (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${monthRows}
            <tr class="pd-total-row">
              <td>ANNUAL TOTAL</td>
              <td class="pd-text-right pd-num">${formatZeroSafeSignedTaka(data.total_income, true)}</td>
              <td class="pd-text-right pd-num" style="${Number(data.total_expense || 0) > 0 ? "color: #B91C1C;" : ""}">${Number(data.total_expense || 0) === 0 ? formatTaka(0) : `-${formatTaka(data.total_expense)}`}</td>
              <td class="pd-text-right pd-num" style="${data.net_balance < 0 ? "color: #B91C1C;" : ""}">
                ${formatZeroSafeSignedTaka(data.net_balance, true)}
              </td>
            </tr>
          </tbody>
        </table>

        ${renderSignatureBlocks([
    { title: "Accounts Officer" },
    { title: "Auditor" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}

        ${renderDocFooter({
    docNo: generateDocumentCode("AFS", { year: data.year }),
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Annual_Finance_Report_${data.year}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}

/* ==========================================================================
   Overdue Tuition & Outstanding Dues Report
   ========================================================================== */

export interface OverdueReportRow {
  studentId?: string | null;
  studentName: string;
  roll?: string | number | null;
  className: string;
  sectionName?: string | null;
  guardianPhone?: string | null;
  unpaidMonths?: string[] | string | null;
  overdueCount?: number;
  totalDue: number;
  totalPaid?: number;
  balanceDue: number;
}

export interface OverdueReportMeta {
  title?: string;
  className?: string;
  sectionName?: string;
  monthLabel?: string;
  academicYear?: string | number;
  generatedDate?: string;
  totalStudents?: number;
  totalOutstanding?: number;
}

/**
 * Generate HTML for Overdue Tuition & Outstanding Dues Report (A4 Portrait)
 */
export function generateOverdueReportHtml(
  rows: OverdueReportRow[],
  meta: OverdueReportMeta,
  school: SchoolInfo | null
): string {
  const list = Array.isArray(rows) ? rows : [];
  const yearStr = String(meta.academicYear || school?.current_academic_year || new Date().getFullYear());
  const dateStr =
    meta.generatedDate ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const totalStudents = meta.totalStudents ?? list.length;
  const totalDueSum = list.reduce((sum, r) => sum + Number(r.totalDue || 0), 0);
  const totalPaidSum = list.reduce((sum, r) => sum + Number(r.totalPaid || 0), 0);
  const totalOutstanding =
    meta.totalOutstanding ?? list.reduce((sum, r) => sum + Number(r.balanceDue || 0), 0);

  const isUuid = (val?: string | null) =>
    Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
  const tableRowsHtml = list
    .map((r, idx) => {
      const monthsText = Array.isArray(r.unpaidMonths)
        ? r.unpaidMonths.join(", ")
        : r.unpaidMonths || (r.overdueCount ? `${r.overdueCount} month(s)` : "—");
      const safeStudentCode = r.studentId && !isUuid(r.studentId) ? r.studentId : null;
      return `
        <tr>
          <td class="pd-text-center pd-num" style="width: 24px; color: var(--p-ink-3);">${idx + 1}</td>
          <td class="pd-text-center pd-num" data-emphasis="true" style="width: 34px;">${escapeHtml(String(r.roll ?? "—"))}</td>
          <td style="min-width: 118px;">
            <div data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(r.studentName)}</div>
            ${safeStudentCode ? `<div class="pd-mono" style="font-size: 7pt; color: var(--p-ink-3);">${escapeHtml(safeStudentCode)}</div>` : ""}
          </td>
          <td style="white-space: nowrap;">${escapeHtml(r.className)}${r.sectionName ? ` (${escapeHtml(r.sectionName)})` : ""}</td>
          <td class="pd-num" style="font-size: 8.2pt; white-space: nowrap;">${escapeHtml(r.guardianPhone || "—")}</td>
          <td style="font-size: 8.2pt; color: var(--p-ink-2);">${escapeHtml(monthsText)}</td>
          <td class="pd-text-right pd-num">${formatCurrency(r.totalDue, false)}</td>
          <td class="pd-text-right pd-num">${formatCurrency(r.totalPaid ?? Math.max(0, r.totalDue - r.balanceDue), false)}</td>
          <td class="pd-text-right pd-num" data-emphasis="true" style="color: #B91C1C;">${formatCurrency(r.balanceDue, false)}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(meta.title || "OVERDUE TUITION REGISTER")}

        <div class="pd-meta-row">
          <div><strong>CLASS:</strong> ${escapeHtml(meta.className || "All Classes")}${meta.sectionName ? ` &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(meta.sectionName)}` : ""}</div>
          ${meta.monthLabel ? `<div><strong>PERIOD:</strong> ${escapeHtml(meta.monthLabel)}</div>` : ""}
          <div><strong>SESSION:</strong> ${escapeHtml(yearStr)}</div>
          <div><strong>STUDENTS WITH DUES:</strong> ${totalStudents}</div>
        </div>

        <table class="pd-table" style="font-size: 8.5pt; margin-top: 2mm;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 26px;">#</th>
              <th class="pd-text-center" style="width: 44px;">Roll</th>
              <th>Student Name</th>
              <th>Class</th>
              <th>Guardian Phone</th>
              <th>Unpaid Period</th>
              <th class="pd-text-right">Total Due (BDT)</th>
              <th class="pd-text-right">Paid (BDT)</th>
              <th class="pd-text-right">Balance (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml || '<tr><td colspan="9" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No overdue tuition balances found.</td></tr>'}
          </tbody>
          ${list.length > 0 ? `
            <tfoot>
              <tr class="pd-total-row">
                <td colspan="6" style="text-align: right; text-transform: uppercase;">Total (${totalStudents} Students)</td>
                <td class="pd-text-right pd-num">${formatTaka(totalDueSum)}</td>
                <td class="pd-text-right pd-num">${formatTaka(totalPaidSum)}</td>
                <td class="pd-text-right pd-num" style="color: #B91C1C;">${formatTaka(totalOutstanding)}</td>
              </tr>
            </tfoot>
          ` : ""}
        </table>

        ${renderSignatureBlocks([
    { title: "Prepared By" },
    { title: "Accountant" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}

        ${renderDocFooter({
    docNo: generateDocumentCode("OVR", { year: yearStr }),
    timestamp: dateStr,
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Overdue_Tuition_Report_${yearStr}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}

/* ==========================================================================
   Official Fee Structure Schedule
   ========================================================================== */

export interface FeeStructurePrintRow {
  className: string;
  feeType: string;
  amount: number;
  description?: string | null;
  academicYear?: string | number | null;
  isActive?: boolean;
}

export interface FeeStructurePrintOptions {
  academicYear?: string | number;
  title?: string;
}

/**
 * Generate HTML for Official Class-Wise Fee Structure Schedule (A4 Portrait)
 */
export function generateFeeStructureHtml(
  rows: FeeStructurePrintRow[],
  school: SchoolInfo | null,
  options: FeeStructurePrintOptions = {}
): string {
  const list = Array.isArray(rows) ? rows : [];
  const yearStr = String(
    options.academicYear ||
    list[0]?.academicYear ||
    school?.current_academic_year ||
    new Date().getFullYear()
  );
  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  // Group rows by class for crisp institutional presentation
  const grouped = new Map<string, FeeStructurePrintRow[]>();
  for (const row of list) {
    const key = row.className || "General";
    const bucket = grouped.get(key) || [];
    bucket.push(row);
    grouped.set(key, bucket);
  }

  let rowIndex = 0;
  const tbodyParts: string[] = [];
  for (const [className, items] of grouped.entries()) {
    let monthlyTotal = 0;
    let perExamTotal = 0;
    let yearlyTotal = 0;
    items.forEach((item, idx) => {
      rowIndex += 1;
      const amt = Number(item.amount || 0);
      const freqLabel = isMonthlyFee(item.feeType)
        ? "Monthly"
        : isPerExamFee(item.feeType)
          ? "Per Exam"
          : "Yearly";
      if (freqLabel === "Monthly") monthlyTotal += amt;
      else if (freqLabel === "Per Exam") perExamTotal += amt;
      else yearlyTotal += amt;

      const labelText = formatFeeLabel(item.feeType, item.description);
      const noteText =
        item.feeType.toLowerCase().trim() !== "other" && item.description?.trim()
          ? item.description.trim()
          : "—";
      tbodyParts.push(`
        <tr>
          <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${rowIndex}</td>
          ${idx === 0 ? `<td rowspan="${items.length}" data-emphasis="true" style="vertical-align: middle; background: rgba(248, 250, 252, 0.72);">${escapeHtml(className)}</td>` : ""}
          <td data-emphasis="true">${escapeHtml(labelText)}</td>
          <td class="pd-text-center" style="font-size: 8.2pt; color: var(--p-ink-2);">${freqLabel}</td>
          <td style="font-size: 8.2pt; color: var(--p-ink-2);">${escapeHtml(noteText)}</td>
          <td class="pd-text-right pd-num" data-emphasis="true">${formatCurrency(amt, false)}</td>
        </tr>
      `);
    });
    if (items.length > 1) {
      const summaryParts = [
        monthlyTotal > 0 ? `Monthly: ${formatTaka(monthlyTotal)}` : "",
        yearlyTotal > 0 ? `Yearly: ${formatTaka(yearlyTotal)}` : "",
        perExamTotal > 0 ? `Per Exam: ${formatTaka(perExamTotal)}` : "",
      ].filter(Boolean);
      if (summaryParts.length > 0) {
        tbodyParts.push(`
          <tr class="pd-total-row" style="background: rgba(241, 245, 249, 0.72);">
            <td colspan="6" style="text-align: right; font-size: 8.2pt; color: var(--p-ink-2);">
              ${escapeHtml(className)} Summary — <span class="pd-num" data-emphasis="true" style="color: var(--p-ink);">${summaryParts.join(" &bull; ")}</span>
            </td>
          </tr>
        `);
      }
    }
  }

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(options.title || "FEE STRUCTURE")}

        <div class="pd-meta-row">
          <div><strong>ACADEMIC SESSION:</strong> ${escapeHtml(yearStr)}</div>
          <div><strong>CLASSES CONFIGURED:</strong> ${grouped.size}</div>
          <div><strong>FEE HEADS:</strong> ${list.length}</div>
          <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
        </div>

        <table class="pd-table" style="font-size: 9pt;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th style="width: 95px;">Class</th>
              <th style="width: 150px;">Fee Head</th>
              <th class="pd-text-center" style="width: 80px;">Frequency</th>
              <th>Notes</th>
              <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyParts.length > 0 ? tbodyParts.join("") : '<tr><td colspan="6" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No fee structure items configured.</td></tr>'}
          </tbody>
        </table>

        ${renderSignatureBlocks([
    { title: "Accountant" },
    {
      title: "Principal",
      name: school?.principal_name || undefined,
    },
  ])}

        ${renderDocFooter({
    docNo: generateDocumentCode("FSC", { year: yearStr }),
    timestamp: dateStr,
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Fee_Structure_${yearStr}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}

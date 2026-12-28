/**
 * Unified Institutional Print Engine — Finance Document Templates
 * Authentic institutional layouts matching the Result Card (Marksheet) alignment,
 * hairline monochrome borders, dedicated period columns, and zero visual clutter.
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
  isPaymentVoid,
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
  arrears: "Previous Arrears",
  sports: "Sports Fee",
  sports_fee: "Sports Fee",
  library: "Library Fee",
  library_fee: "Library Fee",
  book: "Books & Stationery Fee",
  books: "Books & Stationery Fee",
  hostel: "Hostel Fee",
  boarding: "Boarding Fee",
  transport: "Transport Fee",
  multiple: "Consolidated Fees",
  other: "Other Fee",
};

/**
 * Resolves a fee item into clean separate Particulars title and Period / Details text
 * (without redundant "Period:" prefixes) for multi-column invoice tables.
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
    const desc = item.description.trim();
    // Avoid duplicating title when description matches the fee title (e.g. "Tuition Fee")
    if (desc.toLowerCase() !== title.toLowerCase()) {
      subtitle = desc;
    }
  }

  if (!subtitle) {
    if (normalizedKey === "arrears") {
      subtitle = resolvedYear ? `Session ${resolvedYear}` : "Past Dues";
    } else if (item.exam_name && item.exam_name.trim()) {
      subtitle = item.exam_name.trim();
    } else if (item.month) {
      const monthStr = getMonthName(item.month);
      subtitle = `${monthStr}${resolvedYear ? ` ${resolvedYear}` : ""}`.trim();
    } else if (fallback?.month_name) {
      subtitle = `${fallback.month_name}${resolvedYear ? ` ${resolvedYear}` : ""}`.trim();
    } else if (resolvedYear) {
      subtitle = `Session ${resolvedYear}`;
    }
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

  const fineAmt = Number(data.fine || 0);
  const discountAmt = Number(data.discount || 0);
  const netPayable = Number(data.amount_due) + fineAmt - discountAmt;
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === "void" || data.status === "refunded";
  const hasAdjustments = fineAmt > 0 || discountAmt > 0;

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

  const formattedDate = data.payment_date
    ? new Date(data.payment_date).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";

  // ── 80mm Thermal POS Receipt ──
  if (format === "pos") {
    const posRows = feeItems
      .map((f) => {
        const { title, subtitle } = formatFeeItemLabel(f, {
          month_name: data.month_name,
          year: data.year,
        });
        return `
          <tr style="border-bottom: 0.4pt dotted var(--p-hair);">
            <td style="padding: 3px 2px 3px 0; vertical-align: top;">
              <div data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(title)}</div>
              ${subtitle ? `<div style="font-size: 7pt; color: var(--p-ink-3);">${escapeHtml(subtitle)}</div>` : ""}
            </td>
            <td class="pd-num" data-emphasis="true" style="text-align: right; padding: 3px 0; white-space: nowrap; vertical-align: top;">${formatCurrency(f.amount, false)}</td>
          </tr>
        `;
      })
      .join("");

    const posContactLine = formatInstitutionContactLine(school);
    const posLogoUrl = sanitizeLogoUrl(school.logo_url);
    const posContent = `
      <div style="width: 100%; margin: 0 auto; padding: 1.5mm 1mm; font-family: var(--p-font-sans); font-size: 8.6pt; color: var(--p-ink); background: transparent; font-variant-numeric: tabular-nums;">
        <div style="text-align: center; border-bottom: 0.9pt solid var(--p-rule); padding-bottom: 2.2mm; margin-bottom: 2.2mm;">
          ${posLogoUrl ? `<img src="${escapeHtml(posLogoUrl)}" alt="" style="width: 10mm; height: 10mm; object-fit: contain; margin: 0 auto 1mm; display: block;" />` : ""}
          <h2 style="font-family: var(--p-font-sans); font-size: 12pt; margin: 0 0 0.8mm; line-height: 1.15; color: var(--p-ink); text-transform: uppercase;">${escapeHtml(school.name || INSTITUTION_DEFAULTS.name)}</h2>
          ${school.address ? `<p style="font-size: 7.2pt; color: var(--p-ink-2); margin: 0; line-height: 1.3;">${escapeHtml(school.address)}</p>` : ""}
          ${posContactLine ? `<p style="font-size: 6.8pt; color: var(--p-ink-2); margin: 0.5mm 0 0; line-height: 1.3;">${escapeHtml(posContactLine)}</p>` : ""}
          <div class="pd-section-title" style="font-size: 8.5pt; margin-top: 1.8mm; text-transform: uppercase; letter-spacing: 0.05em; color: var(--p-ink);">
            Money Receipt (${escapeHtml(statusText)})${options.isReprint ? ` &bull; REPRINT` : ""}
          </div>
        </div>

        <div style="font-size: 7.9pt; line-height: 1.48; border-bottom: 0.75pt dashed var(--p-hair); padding-bottom: 2mm; margin-bottom: 2mm;">
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Receipt No</span><strong class="pd-mono" style="text-align:right; word-break:break-all;">${escapeHtml(data.receipt_number)}</strong></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Date</span><span class="pd-num" style="text-align:right;">${escapeHtml(formattedDate)}</span></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Student</span><strong data-emphasis="true" style="text-align:right;">${escapeHtml(data.student.name)}</strong></div>
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Class &amp; Roll</span><span style="text-align:right;">${escapeHtml(data.student.class_name)}${data.student.section ? ` (${escapeHtml(data.student.section)})` : ""} &bull; <strong class="pd-num">${escapeHtml(data.student.roll || "—")}</strong></span></div>
          ${data.student.student_id ? `<div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Student ID</span><span class="pd-mono" style="text-align:right;">${escapeHtml(data.student.student_id)}</span></div>` : ""}
          <div style="display:flex; justify-content:space-between; gap:2mm;"><span style="color: var(--p-ink-2); flex-shrink:0;">Method</span><span style="text-align:right;">${escapeHtml(formatPaymentMethodLabel(data.payment_method))}</span></div>
        </div>

        <table style="width: 100%; font-size: 7.9pt; border-collapse: collapse; margin-bottom: 2mm;">
          <thead style="display: table-header-group;">
            <tr style="border-bottom: 0.8pt solid var(--p-rule); break-inside: avoid; page-break-inside: avoid;">
              <th style="text-align: left; padding: 1mm 0; font-size: 7.2pt; text-transform: uppercase;">Particulars</th>
              <th style="text-align: right; padding: 1mm 0; font-size: 7.2pt; text-transform: uppercase;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${posRows}
          </tbody>
        </table>

        <div style="border-top: 0.75pt dashed var(--p-rule); padding-top: 1.6mm; font-size: 8pt; line-height: 1.48;">
          ${hasAdjustments ? `<div style="display:flex; justify-content:space-between;"><span>Subtotal</span><span class="pd-num">${formatTaka(data.amount_due)}</span></div>` : ""}
          ${fineAmt > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Late Fine</span><span class="pd-num">+${formatTaka(fineAmt)}</span></div>` : ""}
          ${discountAmt > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Discount</span><span class="pd-num">-${formatTaka(discountAmt)}</span></div>` : ""}
          ${hasAdjustments || remainingDue > 0 ? `<div style="display:flex; justify-content:space-between; border-top: 0.4pt dotted var(--p-hair); padding-top: 0.8mm; margin-top: 0.6mm;" data-emphasis="true"><span>${hasAdjustments ? "Net Payable" : "Total Payable"}</span><span class="pd-num">${formatTaka(netPayable)}</span></div>` : ""}
          <div style="display:flex; justify-content:space-between; align-items: baseline; font-size: 9.8pt; padding: 1.2mm 0; margin-top: 1mm; border-top: 0.9pt solid var(--p-rule); border-bottom: 0.9pt solid var(--p-rule);" data-heading="true">
            <span>${hasAdjustments || remainingDue > 0 ? "AMOUNT PAID" : "TOTAL PAID"}</span>
            <span class="pd-num">${formatTaka(amountPaid)}</span>
          </div>
          ${remainingDue > 0 ? `<div style="display:flex; justify-content:space-between; color: var(--p-danger); padding-top: 1mm;" data-emphasis="true"><span>Remaining Due</span><span class="pd-num">${formatTaka(remainingDue)}</span></div>` : ""}
        </div>

        <div style="font-size: 7.2pt; margin-top: 1.8mm; color: var(--p-ink-2); line-height: 1.35;">
          <strong data-emphasis="true">In Words:</strong> ${escapeHtml(amountInWords(amountPaid))}
        </div>

        ${data.note ? `<div style="font-size: 7pt; margin-top: 1mm; color: var(--p-ink-3);"><strong data-emphasis="true">Remarks:</strong> ${escapeHtml(data.note)}</div>` : ""}

        <div style="margin-top: 2.8mm; padding-top: 2mm; border-top: 0.75pt dashed var(--p-hair); text-align: center;">
          ${renderQrSvg(data.receipt_number, "", { sizeMm: 14, hideCodeText: true })}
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

  // ── Full / Dual A4 Result-Card-Aligned Institutional Money Receipt ──
  const renderSingleReceiptBody = (copyLabel: string, isCompactDual = false) => {
    const tableRowsHtml = feeItems
      .map((f, i) => {
        const { title, subtitle } = formatFeeItemLabel(f, {
          month_name: data.month_name,
          year: data.year,
        });
        return `
          <tr>
            <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(i + 1).padStart(2, "0")}</td>
            <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(title)}</td>
            <td style="color: var(--p-ink-2);">${escapeHtml(subtitle || "—")}</td>
            <td class="pd-text-right pd-num" data-emphasis="true" style="white-space: nowrap; color: var(--p-ink);">${formatCurrency(f.amount, false)}</td>
          </tr>
        `;
      })
      .join("");

    const statusColorStyle = isVoid || remainingDue > 0 ? ` style="color: var(--p-danger);"` : "";

    const bioRowsHtml = `
      <tr>
        <td class="pd-inv-bio-label">Student Name</td>
        <td colspan="3" class="pd-inv-bio-val pd-inv-bio-name" data-emphasis="true">: ${escapeHtml(data.student?.name || "—")}</td>
      </tr>
      <tr>
        <td class="pd-inv-bio-label">Class</td>
        <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(data.student?.class_name || "—")}</td>
        <td class="pd-inv-bio-label">Roll No.</td>
        <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(data.student?.roll || "—")}</td>
      </tr>
      <tr>
        <td class="pd-inv-bio-label">Section</td>
        <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(data.student?.section || "—")}</td>
        <td class="pd-inv-bio-label">Student ID</td>
        <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.student?.student_id || "—")}</td>
      </tr>
      <tr>
        <td class="pd-inv-bio-label">Session</td>
        <td class="pd-inv-bio-val pd-num" data-emphasis="true">: ${escapeHtml(String(data.year || new Date().getFullYear()))}</td>
        <td class="pd-inv-bio-label">Date</td>
        <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(formattedDate)}</td>
      </tr>
      <tr>
        <td class="pd-inv-bio-label">Payment Method</td>
        <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(formatPaymentMethodLabel(data.payment_method))}</td>
        <td class="pd-inv-bio-label">Status</td>
        <td class="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">: <span${statusColorStyle}>${escapeHtml(statusText)}</span></td>
      </tr>
    `;

    const totalsRowsHtml = `
      ${hasAdjustments ? `
        <div class="pd-inv-total-row">
          <span>Subtotal</span>
          <span class="pd-num">${formatTaka(data.amount_due)}</span>
        </div>
      ` : ""}
      ${fineAmt > 0 ? `
        <div class="pd-inv-total-row">
          <span>Late Fine</span>
          <span class="pd-num">+${formatTaka(fineAmt)}</span>
        </div>
      ` : ""}
      ${discountAmt > 0 ? `
        <div class="pd-inv-total-row">
          <span>Discount</span>
          <span class="pd-num">-${formatTaka(discountAmt)}</span>
        </div>
      ` : ""}
      ${hasAdjustments || remainingDue > 0 ? `
        <div class="pd-inv-total-row" style="color: var(--p-ink);" data-emphasis="true">
          <span>${hasAdjustments ? "Net Payable" : "Total Payable"}</span>
          <span class="pd-num">${formatTaka(netPayable)}</span>
        </div>
      ` : ""}
      <div class="pd-inv-total-row pd-inv-total-row--paid" data-emphasis="true">
        <span>${hasAdjustments || remainingDue > 0 ? "Amount Paid" : "Total Paid"}</span>
        <span class="pd-num">${formatTaka(amountPaid)}</span>
      </div>
      ${remainingDue > 0 ? `
        <div class="pd-inv-total-row pd-inv-total-row--due" data-emphasis="true">
          <span>Remaining Due</span>
          <span class="pd-num">${formatTaka(remainingDue)}</span>
        </div>
      ` : ""}
    `;

    const outerAttrs = isCompactDual
      ? `class="pd-receipt-compact pd-inv-sheet pd-inv-sheet--compact" style="padding: 1mm 1mm; background: transparent;"`
      : `class="pd-inv-sheet" style="padding: 0.5mm 1mm; background: transparent;"`;

    return `
      <div ${outerAttrs}>
        ${isCompactDual ? renderMinimalGeometricPatternSvg({ variant: "compact", local: true }) : ""}
        <div class="pd-doc-content">
          ${renderCompactHeader(school)}

          <div class="pd-title-wrap" style="margin-top: ${isCompactDual ? "0.6mm" : "1mm"}; margin-bottom: ${isCompactDual ? "1.6mm" : "3mm"};">
            <h2 class="pd-doc-title pd-section-title" style="${isCompactDual ? "font-size: 10pt;" : ""}">MONEY RECEIPT</h2>
          </div>

          <div class="pd-meta-row" style="${isCompactDual ? "font-size: 7.8pt; margin-bottom: 1.6mm;" : "margin-bottom: 2.8mm;"}">
            <div><strong>RECEIPT NO:</strong> <span class="pd-mono">${escapeHtml(data.receipt_number)}</span>${options.isReprint && !copyLabel ? ` &nbsp;|&nbsp; <strong>REPRINT</strong>` : ""}</div>
            ${copyLabel ? `<div><strong>COPY:</strong> ${escapeHtml(options.isReprint ? `${copyLabel} (REPRINT)` : copyLabel)}</div>` : ""}
          </div>

          <div class="pd-inv-bio-card">
            <table class="pd-inv-bio-table">
              <tbody>
                ${bioRowsHtml}
              </tbody>
            </table>
          </div>

          <table class="pd-inv-table">
            <thead>
              <tr>
                <th class="pd-text-center" style="width: 28px;">#</th>
                <th>Particulars</th>
                <th style="width: 34%;">Details</th>
                <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
              </tr>
            </thead>
            <tbody>
              ${tableRowsHtml}
            </tbody>
          </table>

          <div class="pd-inv-footer-grid">
            <div class="pd-inv-words-cell">
              <div style="font-size: ${isCompactDual ? "7.4pt" : "8.4pt"}; color: var(--p-ink-2); line-height: 1.4;">
                <span>In Words:</span> <span data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(amountInWords(amountPaid))}</span>
              </div>
              ${data.note ? `
                <div style="font-size: ${isCompactDual ? "7pt" : "8pt"}; color: var(--p-ink-3); line-height: 1.35;">
                  <span>Remarks:</span> ${escapeHtml(data.note)}
                </div>
              ` : ""}
            </div>
            <div class="pd-inv-totals-cell">
              ${totalsRowsHtml}
            </div>
          </div>

          <div class="pd-inv-auth-row">
            <div style="flex-shrink: 0;">
              ${renderQrSvg(data.receipt_number, "", { sizeMm: isCompactDual ? 12 : 14.5, hideCodeText: true })}
            </div>
            <div style="flex: 1; max-width: 120mm;">
              ${renderSignatureBlocks([
                {
                  title: "Accountant",
                  name: school?.accountant_name || undefined,
                },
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
          <div class="pd-cut-divider" style="margin: 0.8mm 0;">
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
    extraCss: format === "dual" ? `@page { size: A4 portrait; margin: 6.5mm 9mm; }` : "",
  });
}

/* ==========================================================================
   Official Tuition Fee Invoice / Payment Demand Notice
   ========================================================================== */

export interface FeeDemandInvoiceItem {
  description: string;
  period?: string | null;
  amountDue: number;
  amountPaid?: number;
  balance: number;
}

export interface FeeDemandInvoiceData {
  invoiceNumber?: string;
  issueDate?: string;
  dueDate?: string;
  academicYear: string | number;
  student: {
    name: string;
    roll?: string | number | null;
    studentId?: string | null;
    className: string;
    section?: string | null;
    guardianPhone?: string | null;
  };
  items: FeeDemandInvoiceItem[];
  totalDue: number;
  totalPaid: number;
  balanceDue: number;
  daysOverdue?: number;
  note?: string | null;
  school?: SchoolInfo | null;
}

/**
 * Generate HTML for an official Student Fee Demand Invoice (A4 Portrait)
 */
export function generateFeeDemandInvoiceHtml(
  data: FeeDemandInvoiceData,
  options: { school?: SchoolInfo | null } = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const yearStr = String(data.academicYear || new Date().getFullYear());
  const invoiceNo =
    data.invoiceNumber || generateDocumentCode("INV", { year: yearStr });
  const issueDate =
    data.issueDate ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  const dueDate = data.dueDate || "Within 7 Days";
  const isOverdue = Number(data.daysOverdue || 0) > 0;
  const statusLabel = isOverdue ? "OVERDUE" : "DUE";

  const rowsHtml = (data.items || [])
    .map(
      (item, idx) => `
      <tr>
        <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(idx + 1).padStart(2, "0")}</td>
        <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(item.description)}</td>
        <td style="color: var(--p-ink-2);">${escapeHtml(item.period || "—")}</td>
        <td class="pd-text-right pd-num">${formatCurrency(item.amountDue, false)}</td>
        <td class="pd-text-right pd-num" style="color: var(--p-ink-2);">${formatCurrency(item.amountPaid ?? 0, false)}</td>
        <td class="pd-text-right pd-num" data-emphasis="true" style="color: var(--p-danger);">${formatCurrency(item.balance, false)}</td>
      </tr>
    `
    )
    .join("");

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle("TUITION FEE INVOICE")}

        <div class="pd-meta-row">
          <div><strong>INVOICE NO:</strong> <span class="pd-mono">${escapeHtml(invoiceNo)}</span></div>
        </div>

        <div class="pd-inv-bio-card">
          <table class="pd-inv-bio-table">
            <tbody>
              <tr>
                <td class="pd-inv-bio-label">Student Name</td>
                <td colspan="3" class="pd-inv-bio-val pd-inv-bio-name" data-emphasis="true">: ${escapeHtml(data.student.name)}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Class</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(data.student.className)}</td>
                <td class="pd-inv-bio-label">Roll No.</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(String(data.student.roll ?? "—"))}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Section</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(data.student.section || "—")}</td>
                <td class="pd-inv-bio-label">Student ID</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.student.studentId || "—")}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Session</td>
                <td class="pd-inv-bio-val pd-num" data-emphasis="true">: ${escapeHtml(yearStr)}</td>
                <td class="pd-inv-bio-label">Date</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(issueDate)}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Due Date</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(dueDate)}</td>
                <td class="pd-inv-bio-label">Status</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">: <span style="color: var(--p-danger);">${escapeHtml(statusLabel)}</span></td>
              </tr>
              ${data.student.guardianPhone ? `
              <tr>
                <td class="pd-inv-bio-label">Guardian Phone</td>
                <td colspan="3" class="pd-inv-bio-val pd-num" data-emphasis="true">: ${escapeHtml(data.student.guardianPhone)}</td>
              </tr>
              ` : ""}
            </tbody>
          </table>
        </div>

        <table class="pd-inv-table">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th>Particulars</th>
              <th>Details</th>
              <th class="pd-text-right" style="width: 82px;">Billed</th>
              <th class="pd-text-right" style="width: 76px;">Paid</th>
              <th class="pd-text-right" style="width: 92px;">Balance (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="pd-inv-footer-grid">
          <div class="pd-inv-words-cell">
            <div style="font-size: 8.4pt; color: var(--p-ink-2); line-height: 1.4;">
              <span>In Words:</span> <span data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(amountInWords(data.balanceDue))}</span>
            </div>
            <div style="font-size: 7.6pt; color: var(--p-ink-3); line-height: 1.35;">
              Please settle dues at the Accounts Office during school hours. Disregard if already paid.${data.note ? ` Note: ${escapeHtml(data.note)}` : ""}
            </div>
          </div>
          <div class="pd-inv-totals-cell">
            <div class="pd-inv-total-row">
              <span>Total Billed</span>
              <span class="pd-num">${formatTaka(data.totalDue)}</span>
            </div>
            ${data.totalPaid > 0 ? `
              <div class="pd-inv-total-row">
                <span>Paid to Date</span>
                <span class="pd-num">-${formatTaka(data.totalPaid)}</span>
              </div>
            ` : ""}
            <div class="pd-inv-total-row pd-inv-total-row--paid pd-inv-total-row--due" data-emphasis="true">
              <span>Balance Due</span>
              <span class="pd-num">${formatTaka(data.balanceDue)}</span>
            </div>
          </div>
        </div>

        <div class="pd-inv-auth-row">
          <div style="flex-shrink: 0;">
            ${renderQrSvg(invoiceNo, "", { sizeMm: 14.5, hideCodeText: true })}
          </div>
          <div style="flex: 1; max-width: 140mm;">
            ${renderSignatureBlocks([
              {
                title: "Accountant",
                name: school?.accountant_name || undefined,
              },
              {
                title: "Principal",
                name: school?.principal_name || undefined,
              },
            ])}
          </div>
        </div>

        ${renderDocFooter({
          docNo: invoiceNo,
          website: school?.website || undefined,
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Fee_Invoice_${invoiceNo}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "document",
    school,
  });
}

/* ==========================================================================
   Payment Voucher (Debit) & Credit Receipt (Income)
   ========================================================================== */

export interface LedgerVoucherData {
  voucherType: "expense" | "income";
  voucherNumber?: string;
  date: string;
  category: string;
  description: string;
  party?: string | null;
  paymentMethod: string;
  amount: number;
  note?: string | null;
  school?: SchoolInfo | null;
}

/**
 * Generate HTML for an individual Payment Voucher (Expense) or Credit Receipt (Income)
 */
export function generateLedgerVoucherHtml(
  data: LedgerVoucherData,
  options: { school?: SchoolInfo | null } = {}
): string {
  const school = (data.school ||
    options.school || {
      name: INSTITUTION_DEFAULTS.name,
      address: INSTITUTION_DEFAULTS.address,
      phone: "",
    }) as SchoolInfo;

  const isExpense = data.voucherType === "expense";
  const yearStr = data.date ? data.date.slice(0, 4) : String(new Date().getFullYear());
  const voucherNo =
    data.voucherNumber ||
    generateDocumentCode(isExpense ? "PV" : "CR", { year: yearStr });
  const formattedDate = data.date
    ? new Date(data.date).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
  const categoryLabel = (data.category || "other")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const docTitle = isExpense ? "PAYMENT VOUCHER" : "CREDIT RECEIPT";

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(docTitle)}

        <div class="pd-meta-row">
          <div><strong>VOUCHER NO:</strong> <span class="pd-mono">${escapeHtml(voucherNo)}</span></div>
          <div><strong>DATE:</strong> <span class="pd-num">${escapeHtml(formattedDate)}</span></div>
          <div><strong>TYPE:</strong> ${isExpense ? "DEBIT VOUCHER" : "INCOME RECEIPT"}</div>
        </div>

        <div class="pd-inv-bio-card">
          <table class="pd-inv-bio-table">
            <tbody>
              <tr>
                <td class="pd-inv-bio-label">${isExpense ? "Paid To" : "Received From"}</td>
                <td class="pd-inv-bio-val pd-inv-bio-name" data-emphasis="true">: ${escapeHtml(data.party?.trim() || (isExpense ? "General Vendor" : "General Contributor"))}</td>
                <td class="pd-inv-bio-label">Account Head</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(categoryLabel)}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Payment Method</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(formatPaymentMethodLabel(data.paymentMethod))}</td>
                <td class="pd-inv-bio-label">Voucher Date</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(formattedDate)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <table class="pd-inv-table">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th style="width: 28%;">Account Head</th>
              <th>Particulars</th>
              <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="pd-text-center pd-num" style="color: var(--p-ink-3);">01</td>
              <td data-emphasis="true">${escapeHtml(categoryLabel)}</td>
              <td>${escapeHtml(data.description)}</td>
              <td class="pd-text-right pd-num" data-emphasis="true">${formatCurrency(data.amount, false)}</td>
            </tr>
          </tbody>
        </table>

        <div class="pd-inv-footer-grid">
          <div class="pd-inv-words-cell">
            <div style="font-size: 8.4pt; color: var(--p-ink-2); line-height: 1.4;">
              <span>In Words:</span> <span data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(amountInWords(data.amount))}</span>
            </div>
            ${data.note ? `
              <div style="font-size: 8pt; color: var(--p-ink-3);">
                <span>Remarks:</span> ${escapeHtml(data.note)}
              </div>
            ` : ""}
          </div>
          <div class="pd-inv-totals-cell">
            <div class="pd-inv-total-row pd-inv-total-row--paid" data-emphasis="true">
              <span>${isExpense ? "Total Paid" : "Total Received"}</span>
              <span class="pd-num">${formatTaka(data.amount)}</span>
            </div>
          </div>
        </div>

        <div class="pd-inv-auth-row">
          <div style="flex-shrink: 0;">
            ${renderQrSvg(voucherNo, "", { sizeMm: 14.5, hideCodeText: true })}
          </div>
          <div style="flex: 1; max-width: 145mm;">
            ${renderSignatureBlocks([
              { title: "Prepared By" },
              {
                title: "Accountant",
                name: school?.accountant_name || undefined,
              },
              { title: isExpense ? "Approved By" : "Principal", name: school?.principal_name || undefined },
              { title: isExpense ? "Receiver's Sign" : "Payer's Sign" },
            ])}
          </div>
        </div>

        ${renderDocFooter({
          docNo: voucherNo,
          website: school?.website || undefined,
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `${isExpense ? "Payment_Voucher" : "Credit_Receipt"}_${voucherNo}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "document",
    school,
  });
}

/* ==========================================================================
   Two-Column Institutional Salary Payslip
   ========================================================================== */

/**
 * Generate HTML for Salary Payslip (1:1 aligned with Institutional Money Receipt)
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

  const allowancesList = data.allowances || [];
  const deductionsList = data.deductions || [];
  const totalDeductions = deductionsList.reduce(
    (acc, curr) => acc + Number(curr.amount || 0),
    0
  );
  const hasMultipleParts = allowancesList.length > 0 || deductionsList.length > 0;
  const isCancelled = isPaymentVoid(data);
  const statusText = isCancelled ? "CANCELLED" : "PAID";
  const statusColorStyle = isCancelled ? ` style="color: var(--p-danger);"` : "";

  const formatComponentLabel = (raw: string) =>
    raw
      .replace(/_/g, " ")
      .trim()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const lineItems = [
    {
      label: "Basic Salary",
      category: "Basic",
      amount: Number(data.basic_salary || 0),
      isDeduction: false,
    },
    ...allowancesList.map((a) => ({
      label: formatComponentLabel(a.label),
      category: "Allowance",
      amount: Number(a.amount || 0),
      isDeduction: false,
    })),
    ...deductionsList.map((d) => ({
      label: formatComponentLabel(d.label),
      category: "Deduction",
      amount: Number(d.amount || 0),
      isDeduction: true,
    })),
  ];

  const tableRowsHtml = lineItems
    .map(
      (item, idx) => `
      <tr>
        <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(idx + 1).padStart(2, "0")}</td>
        <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(item.label)}</td>
        <td style="color: var(--p-ink-2);">${escapeHtml(item.category)}</td>
        <td class="pd-text-right pd-num" data-emphasis="true" style="white-space: nowrap; color: ${item.isDeduction ? "var(--p-danger)" : "var(--p-ink)"};">${item.isDeduction ? `-${formatCurrency(item.amount, false)}` : formatCurrency(item.amount, false)}</td>
      </tr>
    `
    )
    .join("");

  const formattedDate = data.payment_date
    ? new Date(data.payment_date).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Dhaka",
      })
    : "—";

  const copyLabel = options.copyLabel || "";

  const body = `
    <div class="pd-inv-sheet" style="padding: 0.5mm 1mm; background: transparent;">
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}

        <div class="pd-title-wrap" style="margin-top: 1mm; margin-bottom: 3mm;">
          <h2 class="pd-doc-title pd-section-title">${isCancelled ? "SALARY PAYSLIP (CANCELLED)" : "SALARY PAYSLIP"}</h2>
        </div>

        <div class="pd-meta-row" style="margin-bottom: 2.8mm;">
          <div><strong>SLIP NO:</strong> <span class="pd-mono">${escapeHtml(data.slip_number)}</span>${options.isReprint && !copyLabel ? ` &nbsp;|&nbsp; <strong>REPRINT</strong>` : ""}</div>
          ${copyLabel ? `<div><strong>COPY:</strong> ${escapeHtml(options.isReprint ? `${copyLabel} (REPRINT)` : copyLabel)}</div>` : ""}
        </div>

        <div class="pd-inv-bio-card">
          <table class="pd-inv-bio-table">
            <tbody>
              <tr>
                <td class="pd-inv-bio-label">Employee Name</td>
                <td colspan="3" class="pd-inv-bio-val pd-inv-bio-name" data-emphasis="true">: ${escapeHtml(data.staff?.name || "—")}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Designation</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(data.staff?.designation || "Staff")}</td>
                <td class="pd-inv-bio-label">Pay Period</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(data.month_name)} ${data.year}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Phone</td>
                <td class="pd-inv-bio-val pd-num" data-emphasis="true">: ${escapeHtml(data.staff?.phone || "—")}</td>
                <td class="pd-inv-bio-label">Date</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(formattedDate)}</td>
              </tr>
              <tr>
                <td class="pd-inv-bio-label">Payment Method</td>
                <td class="pd-inv-bio-val" data-emphasis="true">: ${escapeHtml(formatPaymentMethodLabel(data.payment_method || "bank"))}</td>
                <td class="pd-inv-bio-label">Status</td>
                <td class="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">: <span${statusColorStyle}>${escapeHtml(statusText)}</span></td>
              </tr>
            </tbody>
          </table>
        </div>

        <table class="pd-inv-table">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th>Particulars</th>
              <th style="width: 30%;">Category</th>
              <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>

        <div class="pd-inv-footer-grid">
          <div class="pd-inv-words-cell">
            <div style="font-size: 8.4pt; color: var(--p-ink-2); line-height: 1.4;">
              <span>In Words:</span> <span data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(amountInWords(data.net_salary))}</span>
            </div>
            ${data.note ? `
              <div style="font-size: 8pt; color: var(--p-ink-3); line-height: 1.35; margin-top: 2px;">
                <span>Remarks:</span> ${escapeHtml(data.note)}
              </div>
            ` : ""}
            ${isCancelled && data.cancel_reason ? `
              <div style="font-size: 7.8pt; color: var(--p-danger); line-height: 1.35; margin-top: 2px;">
                <span>Cancellation Reason:</span> <span data-emphasis="true">${escapeHtml(data.cancel_reason)}</span>
              </div>
            ` : ""}
          </div>
          <div class="pd-inv-totals-cell">
            ${hasMultipleParts ? `
              <div class="pd-inv-total-row">
                <span>Gross Earnings</span>
                <span class="pd-num">${formatTaka(data.gross_salary)}</span>
              </div>
            ` : ""}
            ${totalDeductions > 0 ? `
              <div class="pd-inv-total-row" style="color: var(--p-danger);">
                <span>Total Deductions</span>
                <span class="pd-num">-${formatTaka(totalDeductions)}</span>
              </div>
            ` : ""}
            <div class="pd-inv-total-row pd-inv-total-row--paid" data-emphasis="true">
              <span>Net Pay</span>
              <span class="pd-num">${formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        <div class="pd-inv-auth-row">
          <div style="flex-shrink: 0;">
            ${renderQrSvg(data.slip_number, "", { sizeMm: 14.5, hideCodeText: true })}
          </div>
          <div style="flex: 1; max-width: 138mm;">
            ${renderSignatureBlocks([
              { title: "Employee Signature" },
              {
                title: "Accountant",
                name: school?.accountant_name || undefined,
              },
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
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(i + 1).padStart(2, "0")}</td>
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
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(i + 1).padStart(2, "0")}</td>
      <td data-emphasis="true" style="text-transform: capitalize;">${escapeHtml(e.category.replace(/_/g, " "))}</td>
      <td>${escapeHtml(e.description)}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: var(--p-danger);">-${formatTaka(e.amount)}</td>
    </tr>
  `
    )
    .join("");

  const salaryRows = (data.salary_payments || [])
    .map(
      (s, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${String(i + 1).padStart(2, "0")}</td>
      <td data-emphasis="true">${escapeHtml(s.staff || "—")}</td>
      <td class="pd-mono">${escapeHtml(s.slip || "—")}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: var(--p-danger);">-${formatTaka(s.amount)}</td>
    </tr>
  `
    )
    .join("");

  const cashIncome = Number(data.method_breakdown?.cash?.income || 0);
  const bankIncome = Number(data.method_breakdown?.bank?.income || 0);
  const mobileIncome = Number(data.method_breakdown?.mobile_banking?.income || 0);
  const totalOutflows = Number(data.total_expense || 0) + Number(data.salary_paid || 0);

  const formattedDate = new Date(data.date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}
        ${renderDocTitle("DAILY CASH CLOSING STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>DATE:</strong> ${escapeHtml(formattedDate)}</div>
          <div><strong>RECEIPTS:</strong> ${data.tuition_count}</div>
          <div><strong>COLLECTIONS:</strong> ${formatTaka(data.tuition_collected)}</div>
          <div><strong>CASH IN HAND:</strong> ${formatTaka(data.net_cash_in_hand)}</div>
        </div>

        <table class="pd-inv-summary-strip">
          <tbody>
            <tr>
              <td>
                <div class="pd-inv-summary-label">Fee Collections</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatTaka(data.tuition_collected)}</div>
                <div class="pd-inv-summary-sub">${data.tuition_count} ${data.tuition_count === 1 ? "receipt" : "receipts"} &bull; Cash ${formatTaka(cashIncome)}</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Total Outflows</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true" style="color: var(--p-danger);">${formatTaka(totalOutflows)}</div>
                <div class="pd-inv-summary-sub">Expenses: ${formatTaka(data.total_expense || 0)}${Number(data.salary_paid || 0) > 0 ? ` &bull; Payroll: ${formatTaka(data.salary_paid)}` : ""}</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Net Cash in Drawer</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatZeroSafeSignedTaka(data.net_cash_in_hand, true)}</div>
                <div class="pd-inv-summary-sub">Bank: ${formatTaka(bankIncome)} &bull; Mobile: ${formatTaka(mobileIncome)}</div>
              </td>
            </tr>
          </tbody>
        </table>

        ${tuitionRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Fee Collections (${data.tuition_count})
            </div>
            <table class="pd-inv-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Student Name</th>
                  <th>Class</th>
                  <th>Receipt No</th>
                  <th>Method</th>
                  <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${tuitionRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${salaryRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Salary Disbursements (${data.salary_payments?.length || 0})
            </div>
            <table class="pd-inv-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Staff Name</th>
                  <th>Slip No</th>
                  <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${salaryRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${expenseRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Expenses (${data.expenses?.length || 0})
            </div>
            <table class="pd-inv-table">
              <thead>
                <tr>
                  <th class="pd-text-center" style="width: 28px;">#</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>${expenseRows}</tbody>
            </table>
          </div>
        ` : ""}

        ${data.cash_denomination && data.cash_denomination.total_counted > 0 ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Physical Cash Verification
            </div>
            <table class="pd-inv-table">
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
              </tbody>
              <tfoot>
                <tr class="pd-total-row">
                  <td colspan="2" style="text-align: right;">Physical Cash Counted</td>
                  <td class="pd-text-right pd-num">${formatTaka(data.cash_denomination.total_counted)}</td>
                </tr>
                <tr>
                  <td colspan="2" data-emphasis="true" style="text-align: right;">Cash Drawer Variance (Counted - System)</td>
                  <td class="pd-text-right pd-num" data-emphasis="true" style="${data.cash_denomination.variance !== 0 ? "color: var(--p-danger);" : ""}">${formatZeroSafeSignedTaka(data.cash_denomination.variance, true)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ` : ""}

        ${renderSignatureBlocks([
          { title: "Cashier" },
          {
            title: "Accountant",
            name: school?.accountant_name || undefined,
          },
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
      <td class="pd-text-right pd-num" data-emphasis="true" style="color: var(--p-danger);">-${formatTaka(e.amount)}</td>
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
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle("MONTHLY FINANCIAL STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>MONTH &amp; YEAR:</strong> ${escapeHtml(getMonthName(data.month))} ${data.year}</div>
          <div><strong>TOTAL INCOME:</strong> ${formatTaka(totalIncome)}</div>
          <div><strong>TOTAL EXPENSE:</strong> ${formatTaka(totalExpense)}</div>
          <div><strong>NET BALANCE:</strong> ${formatZeroSafeSignedTaka(data.net_balance, false)}</div>
        </div>

        <table class="pd-inv-summary-strip">
          <tbody>
            <tr>
              <td>
                <div class="pd-inv-summary-label">Tuition Collection</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatTaka(data.tuition_summary?.total_collected || 0)}</div>
                <div class="pd-inv-summary-sub">Expected: ${formatTaka(data.tuition_summary?.total_due || 0)} &bull; ${data.tuition_summary?.collection_rate || 0}%</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Payroll Disbursed</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatTaka(data.salary_summary?.total_paid || 0)}</div>
                <div class="pd-inv-summary-sub">${data.salary_summary?.total_teachers || 0} ${(data.salary_summary?.total_teachers || 0) === 1 ? "Teacher" : "Teachers"} &bull; ${data.salary_summary?.total_staff || 0} Staff</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Net Balance</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true" style="${data.net_balance < 0 ? "color: var(--p-danger);" : ""}">
                  ${formatZeroSafeSignedTaka(data.net_balance, true)}
                </div>
                <div class="pd-inv-summary-sub">${data.net_balance >= 0 ? "Surplus" : "Deficit"}</div>
              </td>
            </tr>
          </tbody>
        </table>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-bottom: 4mm;">
          <div>
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Income
            </div>
            <table class="pd-inv-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th class="pd-text-right">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                ${incomeRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No income records</td></tr>'}
              </tbody>
              <tfoot>
                <tr class="pd-total-row">
                  <td>Total Income</td>
                  <td class="pd-text-right pd-num">${formatTaka(totalIncome)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div>
            <div class="pd-section-title" style="font-size: 9pt; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 1.6mm;">
              Expenses
            </div>
            <table class="pd-inv-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th class="pd-text-right">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                ${expenseRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No expense records</td></tr>'}
              </tbody>
              <tfoot>
                <tr class="pd-total-row">
                  <td style="color: var(--p-danger);">Total Expense</td>
                  <td class="pd-text-right pd-num" style="color: var(--p-danger);">-${formatTaka(totalExpense)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        ${renderSignatureBlocks([
          {
            title: "Accounts Officer",
            name: school?.accountant_name || undefined,
          },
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

/* ==========================================================================
   Annual Financial Statement & Audit Report
   ========================================================================== */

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
      <td class="pd-text-right pd-num" style="${Number(m.expense || 0) > 0 ? "color: var(--p-danger);" : ""}">${Number(m.expense || 0) === 0 ? formatCurrency(0, false) : `-${formatCurrency(m.expense, false)}`}</td>
      <td class="pd-text-right pd-num" data-emphasis="true" style="${m.balance < 0 ? "color: var(--p-danger);" : ""}">
        ${Number(m.balance || 0) === 0 ? formatCurrency(0, false) : `${m.balance > 0 ? "+" : "-"}${formatCurrency(Math.abs(m.balance), false)}`}
      </td>
    </tr>
  `
    )
    .join("");

  const closingBalance = Number(data.start_balance || 0) + Number(data.net_balance || 0);

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle("ANNUAL FINANCIAL STATEMENT")}

        <div class="pd-meta-row">
          <div><strong>FISCAL YEAR:</strong> ${data.year}</div>
          <div><strong>OPENING RESERVE:</strong> ${formatTaka(data.start_balance)}</div>
          <div><strong>TOTAL INCOME:</strong> ${formatTaka(data.total_income)}</div>
          <div><strong>NET BALANCE:</strong> ${formatZeroSafeSignedTaka(data.net_balance, false)}</div>
        </div>

        <table class="pd-inv-summary-strip">
          <tbody>
            <tr>
              <td>
                <div class="pd-inv-summary-label">Opening Balance</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatTaka(data.start_balance)}</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Total Inflow</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true">${formatTaka(data.total_income)}</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Total Outflow</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true" style="color: var(--p-danger);">${formatTaka(data.total_expense)}</div>
              </td>
              <td>
                <div class="pd-inv-summary-label">Closing Balance</div>
                <div class="pd-inv-summary-val pd-num" data-emphasis="true" style="${closingBalance < 0 ? "color: var(--p-danger);" : ""}">
                  ${formatZeroSafeSignedTaka(closingBalance, false)}
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <table class="pd-inv-table" style="margin-bottom: 4mm;">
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
          </tbody>
          <tfoot>
            <tr class="pd-total-row">
              <td>ANNUAL TOTAL</td>
              <td class="pd-text-right pd-num">${formatZeroSafeSignedTaka(data.total_income, true)}</td>
              <td class="pd-text-right pd-num" style="${Number(data.total_expense || 0) > 0 ? "color: var(--p-danger);" : ""}">${Number(data.total_expense || 0) === 0 ? formatTaka(0) : `-${formatTaka(data.total_expense)}`}</td>
              <td class="pd-text-right pd-num" style="${data.net_balance < 0 ? "color: var(--p-danger);" : ""}">
                ${formatZeroSafeSignedTaka(data.net_balance, true)}
              </td>
            </tr>
          </tfoot>
        </table>

        ${renderSignatureBlocks([
          {
            title: "Accounts Officer",
            name: school?.accountant_name || undefined,
          },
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
   Overdue Tuition & Outstanding Dues Register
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
          <td class="pd-text-right pd-num" data-emphasis="true" style="color: var(--p-danger);">${formatCurrency(r.balanceDue, false)}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(meta.title || "OVERDUE TUITION REGISTER")}

        <div class="pd-meta-row">
          <div><strong>CLASS:</strong> ${escapeHtml(meta.className || "All Classes")}${meta.sectionName ? ` &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(meta.sectionName)}` : ""}</div>
          ${meta.monthLabel ? `<div><strong>PERIOD:</strong> ${escapeHtml(meta.monthLabel)}</div>` : ""}
          <div><strong>SESSION:</strong> ${escapeHtml(yearStr)}</div>
          <div><strong>STUDENTS WITH DUES:</strong> ${totalStudents}</div>
        </div>

        <table class="pd-inv-table" style="font-size: 8.4pt; margin-bottom: 4mm;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 24px;">#</th>
              <th class="pd-text-center" style="width: 40px;">Roll</th>
              <th>Student Name</th>
              <th>Class</th>
              <th>Guardian Phone</th>
              <th>Unpaid Period</th>
              <th class="pd-text-right">Due (BDT)</th>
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
                <td class="pd-text-right pd-num" style="color: var(--p-danger);">${formatTaka(totalOutstanding)}</td>
              </tr>
            </tfoot>
          ` : ""}
        </table>

        ${renderSignatureBlocks([
          { title: "Prepared By" },
          {
            title: "Accountant",
            name: school?.accountant_name || undefined,
          },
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
          ${idx === 0 ? `<td rowspan="${items.length}" data-emphasis="true" style="vertical-align: middle; background: var(--p-fill);">${escapeHtml(className)}</td>` : ""}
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
          <tr class="pd-total-row">
            <td colspan="6" style="text-align: right; font-size: 8.2pt; color: var(--p-ink-2); background: var(--p-fill) !important;">
              ${escapeHtml(className)} Summary &mdash; <span class="pd-num" data-emphasis="true" style="color: var(--p-ink);">${summaryParts.join(" &bull; ")}</span>
            </td>
          </tr>
        `);
      }
    }
  }

  const body = `
    <div class="pd-inv-sheet">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(options.title || "FEE STRUCTURE")}

        <div class="pd-meta-row">
          <div><strong>ACADEMIC SESSION:</strong> ${escapeHtml(yearStr)}</div>
          <div><strong>CLASSES CONFIGURED:</strong> ${grouped.size}</div>
          <div><strong>FEE HEADS:</strong> ${list.length}</div>
          <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
        </div>

        <table class="pd-inv-table" style="font-size: 9pt; margin-bottom: 4mm;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th style="width: 96px;">Class</th>
              <th style="width: 152px;">Fee Head</th>
              <th class="pd-text-center" style="width: 82px;">Frequency</th>
              <th>Notes</th>
              <th class="pd-text-right" style="width: 112px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyParts.length > 0 ? tbodyParts.join("") : '<tr><td colspan="6" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No fee structure items configured.</td></tr>'}
          </tbody>
        </table>

        ${renderSignatureBlocks([
          {
            title: "Accountant",
            name: school?.accountant_name || undefined,
          },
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

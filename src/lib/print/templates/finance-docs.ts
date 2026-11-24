/**
 * Unified Institutional Print Engine — Finance Document Templates
 * Standardized templates for Tuition Receipts (Standard, Dual Copy, POS Slip),
 * Salary Slips, Daily Cash Closing Statements, Monthly/Yearly Financial Statements,
 * Overdue Tuition Reports, and Fee Structure Schedules.
 */

import { escapeHtml } from "@/lib/utils";
import type {
  TuitionReceiptData,
  SalarySlipData,
  MonthlyReport,
  YearlyReport,
  FeeDetailItem,
} from "@/types/finance";
import { formatTaka, getMonthName } from "@/lib/finance-utils";
import {
  type SchoolInfo,
  formatInstitutionContactLine,
  renderFullHeader,
  renderCompactHeader,
  renderWatermark,
  renderMetaRow,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  renderQrSvg,
  wrapInPrintHtml,
} from "../core";
import { amountInWords } from "../currency-to-words";

export type ReceiptFormat = "standard" | "dual" | "pos";

export interface RenderReceiptOptions {
  format?: ReceiptFormat;
  copyLabel?: string;
  showSignatures?: boolean;
  school?: SchoolInfo;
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
  hostel: "Hostel / Residence Fee",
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
    options.school || { name: "Academic Institution", address: "", phone: "" }) as SchoolInfo;

  const netPayable =
    Number(data.amount_due) + Number(data.fine || 0) - Number(data.discount || 0);
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === "void";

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
              <div style="font-weight: 600; color: #111827;">${escapeHtml(title)}</div>
              ${subtitle ? `<div style="font-size: 7.2pt; color: #475569;">${escapeHtml(subtitle)}</div>` : ""}
            </td>
            <td class="pd-num" style="text-align: right; padding: 2.5px 0; font-weight: 700; white-space: nowrap; vertical-align: top;">${formatTaka(f.amount)}</td>
          </tr>
        `;
      })
      .join("");

    const posContactLine = formatInstitutionContactLine(school);
    const posContent = `
      <div style="width: 74mm; max-width: 74mm; margin: 0 auto; padding: 2mm 1.5mm; font-family: var(--p-font-sans); font-size: 8.8pt; color: #111827; background: #ffffff; font-variant-numeric: tabular-nums;">
        <div style="text-align: center; border-bottom: 0.75pt dashed #334155; padding-bottom: 2.5mm; margin-bottom: 2.5mm;">
          <h2 style="font-family: var(--p-font-sans); font-size: 13pt; font-weight: 700; margin: 0 0 1mm; line-height: 1.15; color: #111827;">${escapeHtml(school.name || "Academic Institution")}</h2>
          ${school.address ? `<p style="font-size: 7.4pt; color: #334155; margin: 0; line-height: 1.3;">${escapeHtml(school.address)}</p>` : ""}
          ${posContactLine ? `<p style="font-size: 7pt; color: #334155; margin: 0.6mm 0 0; line-height: 1.3;">${escapeHtml(posContactLine)}</p>` : ""}
          <div class="pd-section-title" style="font-weight: 700; font-size: 9pt; margin-top: 1.8mm; text-transform: uppercase; letter-spacing: 0.06em;">
            Fee Money Receipt (${escapeHtml(statusText)})
          </div>
        </div>

        <div style="font-size: 8pt; line-height: 1.45; border-bottom: 0.75pt dashed #334155; padding-bottom: 2mm; margin-bottom: 2mm;">
          <div style="display:flex; justify-content:space-between;"><span>Receipt No:</span><strong class="pd-mono">${escapeHtml(data.receipt_number)}</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>Date:</span><span class="pd-num">${escapeHtml(formattedDate)}</span></div>
          <div style="display:flex; justify-content:space-between;"><span>Student:</span><strong>${escapeHtml(data.student.name)}</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>Class / Roll:</span><span>${escapeHtml(data.student.class_name)}${data.student.section ? ` (${escapeHtml(data.student.section)})` : ""} • <strong class="pd-num">${escapeHtml(data.student.roll || "—")}</strong></span></div>
          <div style="display:flex; justify-content:space-between;"><span>Method:</span><span>${escapeHtml(formatPaymentMethodLabel(data.payment_method))}</span></div>
        </div>

        <table style="width: 100%; font-size: 8pt; border-collapse: collapse; margin-bottom: 2mm;">
          <thead>
            <tr style="border-bottom: 0.75pt solid #111827;">
              <th style="text-align: left; padding: 1mm 0; font-size: 7.5pt; text-transform: uppercase;">Particulars</th>
              <th style="text-align: right; padding: 1mm 0; font-size: 7.5pt; text-transform: uppercase;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${posRows}
          </tbody>
        </table>

        <div style="border-top: 0.75pt dashed #334155; padding-top: 1.8mm; font-size: 8.2pt; line-height: 1.45;">
          <div style="display:flex; justify-content:space-between;"><span>Subtotal:</span><span class="pd-num">${formatTaka(data.amount_due)}</span></div>
          ${Number(data.fine) > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Late Fine:</span><span class="pd-num">+${formatTaka(data.fine)}</span></div>` : ""}
          ${Number(data.discount) > 0 ? `<div style="display:flex; justify-content:space-between;"><span>Discount:</span><span class="pd-num">-${formatTaka(data.discount)}</span></div>` : ""}
          <div style="display:flex; justify-content:space-between; font-weight: 700; border-top: 0.5pt dotted #94A3B8; padding-top: 1mm; margin-top: 0.8mm;"><span>Net Payable:</span><span class="pd-num">${formatTaka(netPayable)}</span></div>
          <div style="display:flex; justify-content:space-between; font-weight: 700; font-size: 9.8pt; padding: 1mm 0;"><span>AMOUNT PAID:</span><span class="pd-num">${formatTaka(amountPaid)}</span></div>
          ${remainingDue > 0 ? `<div style="display:flex; justify-content:space-between; font-weight: 700; color: #B91C1C;"><span>Remaining Due:</span><span class="pd-num">${formatTaka(remainingDue)}</span></div>` : ""}
        </div>

        <div style="font-size: 7.4pt; margin-top: 1.8mm; border-top: 0.5pt dotted #64748B; padding-top: 1.5mm; color: #334155;">
          <strong>In Words:</strong> ${escapeHtml(amountInWords(amountPaid))}
        </div>

        ${data.note ? `<div style="font-size: 7.2pt; margin-top: 1mm; color: #475569;"><strong>Remarks:</strong> ${escapeHtml(data.note)}</div>` : ""}

        <div style="margin-top: 3mm; padding-top: 2mm; border-top: 0.75pt dashed #334155; text-align: center;">
          ${renderQrSvg(data.receipt_number, "Scan to Verify", { sizeMm: 16 })}
          <div style="font-size: 6.8pt; color: #475569; margin-top: 1.5mm;">
            System-Generated Official Receipt &bull; Thank You
          </div>
        </div>
      </div>
    `;

    return wrapInPrintHtml({
      title: `Receipt_${data.receipt_number}`,
      body: posContent,
      orientation: "pos",
      extraCss: `@page { size: 80mm auto; margin: 2mm; } body { width: 76mm; margin: 0 auto; }`,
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
            <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3); font-weight: 400;">${i + 1}</td>
            <td>
              <div style="font-weight: 600; color: var(--p-ink);">${escapeHtml(title)}</div>
              ${subtitle ? `<div style="font-size: ${isCompactDual ? "6.8pt" : "7.5pt"}; font-weight: 400; color: var(--p-ink-3);">${escapeHtml(subtitle)}</div>` : ""}
            </td>
            <td class="pd-text-right pd-num" style="font-weight: 600; white-space: nowrap;">${formatTaka(f.amount)}</td>
          </tr>
        `;
      })
      .join("");

    const summaryRowsHtml = `
      <div class="pd-summary-row">
        <span>Subtotal</span>
        <span class="pd-num">${formatTaka(data.amount_due)}</span>
      </div>
      ${Number(data.fine) > 0 ? `
        <div class="pd-summary-row">
          <span>Late Fine</span>
          <span class="pd-num">+${formatTaka(data.fine)}</span>
        </div>
      ` : ""}
      ${Number(data.discount) > 0 ? `
        <div class="pd-summary-row" style="color: var(--p-accent); font-weight: 600;">
          <span>Discount / Concession</span>
          <span class="pd-num">-${formatTaka(data.discount)}</span>
        </div>
      ` : ""}
      <div class="pd-summary-row pd-net-payable">
        <span>Net Payable</span>
        <span class="pd-num">${formatTaka(netPayable)}</span>
      </div>
      <div class="pd-summary-row pd-amount-paid" style="${isCompactDual ? "font-size: 9.5pt; padding-top: 1mm;" : ""}">
        <span>Amount Paid</span>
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
      : `style="position: relative; border: 0.75pt solid var(--p-rule); padding: 4.5mm; background: #ffffff;"`;

    return `
      <div ${outerAttrs}>
        ${renderWatermark(school)}
        <div class="pd-doc-content">
          ${copyLabel ? `
            <div style="position: absolute; top: ${isCompactDual ? "0" : "0.5mm"}; right: 0; font-family: var(--p-font-sans); font-size: 6.8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--p-ink-2); border: 0.5pt solid var(--p-rule); padding: 0.35mm 2mm; background: var(--p-fill);">
              ${escapeHtml(copyLabel)}
            </div>
          ` : ""}

          ${renderCompactHeader(school)}

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: ${isCompactDual ? "1.5mm" : "2.5mm"}; font-family: var(--p-font-sans); font-size: ${isCompactDual ? "8pt" : "9.5pt"};">
            <div style="display: flex; align-items: center; gap: 2mm;">
              <span class="pd-section-title" style="font-size: ${isCompactDual ? "9.5pt" : "11.5pt"}; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px;">Money Receipt</span>
              <span class="pd-status-stamp ${stampClass}" style="${isCompactDual ? "font-size: 6.5pt; padding: 0.25mm 1.6mm;" : ""}">${escapeHtml(statusText)}</span>
            </div>
            <div style="text-align: right;">
              <span>Receipt No:</span> <strong class="pd-mono" style="font-size: ${isCompactDual ? "8.5pt" : "10pt"};">${escapeHtml(data.receipt_number)}</strong>
              <span style="margin: 0 1.5mm; color: var(--p-hair);">&bull;</span>
              <span>Date:</span> <strong class="pd-num">${escapeHtml(formattedDate)}</strong>
            </div>
          </div>

          <div class="pd-info-grid pd-info-grid-3" style="margin-bottom: ${isCompactDual ? "1.6mm" : "3.5mm"}; background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: ${isCompactDual ? "1.2mm 2.2mm" : "2mm 3mm"}; border-radius: 2px;">
            <div class="pd-info-item">
              <span class="pd-info-label">Student Name</span>
              <span class="pd-info-value">${escapeHtml(data.student?.name || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Class &amp; Section</span>
              <span class="pd-info-value">${escapeHtml(data.student?.class_name || "—")}${data.student?.section ? ` (${escapeHtml(data.student.section)})` : ""}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Roll / ID</span>
              <span class="pd-info-value pd-num">${escapeHtml(data.student?.roll || data.student?.student_id || "—")}</span>
            </div>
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
              <span class="pd-info-value" style="font-weight: 700; letter-spacing: 0.5px;">${escapeHtml(statusText)}</span>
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
                  <div class="pd-words-text" style="font-size: 7.8pt;">${escapeHtml(amountInWords(amountPaid))}</div>
                </div>
                ${data.note ? `
                  <div style="font-family: var(--p-font-sans); font-size: 7.2pt; color: var(--p-ink-2); padding-left: 2mm; border-left: 1pt solid var(--p-hair);">
                    <strong>Remarks:</strong> ${escapeHtml(data.note)}
                  </div>
                ` : ""}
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
              <div class="pd-words-text">${escapeHtml(amountInWords(amountPaid))}</div>
            </div>

            ${data.note ? `
              <div style="font-family: var(--p-font-sans); font-size: 8.5pt; color: var(--p-ink-2); margin-bottom: 3mm; padding-left: 2.5mm; border-left: 1pt solid var(--p-hair);">
                <strong>Remarks:</strong> ${escapeHtml(data.note)}
              </div>
            ` : ""}
          `}

          <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: ${isCompactDual ? "1.8mm" : "6mm"};">
            <div>
              ${renderQrSvg(data.receipt_number, "Verify Receipt", { sizeMm: isCompactDual ? 12 : 16, hideCodeText: isCompactDual })}
            </div>
            <div style="flex: 1; max-width: 140mm; margin-left: 4mm;">
              ${renderSignatureBlocks([
                { title: "Received By" },
                { title: "Accountant" },
                {
                  title: "Head Teacher / Principal",
                  name: school?.principal_name || undefined,
                  showSealCircle: true,
                },
              ])}
            </div>
          </div>

          ${!isCompactDual ? renderDocFooter({
            docNo: `Receipt: ${data.receipt_number}`,
            website: school?.website || "Official Institutional Fee Receipt",
          }) : ""}
        </div>
      </div>
    `;
  };

  let pageBody = "";
  if (format === "dual") {
    pageBody = `
      <div style="display: flex; flex-direction: column; gap: 3mm;">
        <div>${renderSingleReceiptBody("STUDENT COPY", true)}</div>
        <div class="pd-cut-divider" style="margin: 0.5mm 0;">
          <div class="pd-cut-line"></div>
          <div class="pd-cut-badge" style="font-size: 7.2pt;">
            &#9986; <span>Cut Along Perforation Line</span>
          </div>
        </div>
        <div>${renderSingleReceiptBody("OFFICE COPY", true)}</div>
      </div>
    `;
  } else {
    pageBody = renderSingleReceiptBody(options.copyLabel || "", false);
  }

  return wrapInPrintHtml({
    title: `Receipt_${data.receipt_number}`,
    body: pageBody,
    orientation: "portrait",
    extraCss: format === "dual" ? `@page { size: A4 portrait; margin: 9mm 12mm; }` : "",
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
    options.school || { name: "Academic Institution", address: "", phone: "" }) as SchoolInfo;

  const allowancesRows = (data.allowances || [])
    .map(
      (a) => `
    <tr>
      <td style="padding-left: 5mm; color: var(--p-ink-2);">${escapeHtml(a.label)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600;">+${formatTaka(a.amount)}</td>
    </tr>
  `
    )
    .join("");

  const deductionsRows = (data.deductions || [])
    .map(
      (d) => `
    <tr>
      <td style="padding-left: 5mm; color: #B91C1C;">${escapeHtml(d.label)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600; color: #B91C1C;">-${formatTaka(d.amount)}</td>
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
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("Salary Payslip", "Staff Compensation & Disbursal Voucher")}

        ${renderMetaRow({
          serialNo: data.slip_number,
          date: formattedDate,
          rightExtra: `<span style="margin-left: 3mm;">Period: <strong>${escapeHtml(data.month_name)} ${escapeHtml(String(data.year))}</strong></span>`,
        })}

        <div class="pd-info-grid pd-info-grid-3" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 2.5mm 3.5mm; border-radius: 2px; margin-bottom: 4mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Employee Name</span>
            <span class="pd-info-value">${escapeHtml(data.staff?.name || "—")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Designation / Role</span>
            <span class="pd-info-value">${escapeHtml(data.staff?.designation || "Staff")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Contact Phone</span>
            <span class="pd-info-value pd-num">${escapeHtml(data.staff?.phone || "—")}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Disbursal Date</span>
            <span class="pd-info-value pd-num">${escapeHtml(formattedDate)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Disbursal Method</span>
            <span class="pd-info-value">${escapeHtml(formatPaymentMethodLabel(data.payment_method || "bank"))}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Settlement Status</span>
            <span class="pd-info-value"><span class="pd-status-stamp pd-status-stamp--paid" style="font-size: 7pt; padding: 0.3mm 2mm;">PAID &amp; SETTLED</span></span>
          </div>
        </div>

        <table class="pd-table" style="margin-bottom: 4mm;">
          <thead>
            <tr>
              <th>Salary Component &amp; Description</th>
              <th class="pd-text-right" style="width: 140px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="font-weight: 700; color: var(--p-ink);">Basic Salary</td>
              <td class="pd-text-right pd-num" style="font-weight: 700;">${formatTaka(data.basic_salary)}</td>
            </tr>
            ${allowancesRows ? `
              <tr class="pd-total-row">
                <td colspan="2" style="font-size: 8.5pt; text-transform: uppercase; color: var(--p-ink-2); padding: 1.2mm 2.5mm;">Allowances &amp; Benefits</td>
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
            <div class="pd-summary-row">
              <span>Gross Earnings</span>
              <span class="pd-num">${formatTaka(data.gross_salary)}</span>
            </div>
            ${totalDeductions > 0 ? `
              <div class="pd-summary-row" style="color: #B91C1C; font-weight: 600;">
                <span>Total Deductions</span>
                <span class="pd-num">-${formatTaka(totalDeductions)}</span>
              </div>
            ` : ""}
            <div class="pd-summary-row pd-amount-paid">
              <span>Net Take-Home Pay</span>
              <span class="pd-num">${formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        <div class="pd-words-box">
          <div class="pd-words-label">Net Disbursed Amount in Words</div>
          <div class="pd-words-text">${escapeHtml(amountInWords(data.net_salary))}</div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm;">
          <div>
            ${renderQrSvg(data.slip_number, "Verify Slip", { sizeMm: 16 })}
          </div>
          <div style="flex: 1; max-width: 140mm;">
            ${renderSignatureBlocks([
              { title: "Employee Signature" },
              { title: "Accountant" },
              {
                title: "Head Teacher / Principal",
                name: school?.principal_name || undefined,
                showSealCircle: true,
              },
            ])}
          </div>
        </div>

        ${renderDocFooter({
          docNo: `Payslip: ${data.slip_number}`,
          website: school?.website || "Official Payroll Disbursal Voucher",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Salary_Slip_${data.slip_number}`,
    body,
    orientation: "portrait",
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
}

/**
 * Generate HTML for Daily Cash Closing Statement
 */
export function generateDailyClosingHtml(
  data: DailyClosingReportData,
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school ||
    options.school || { name: "Academic Institution", address: "", phone: "" }) as SchoolInfo;

  const tuitionRows = (data.tuition_payments || [])
    .map(
      (p, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3); font-weight: 400;">${i + 1}</td>
      <td style="font-weight: 600;">${escapeHtml(p.student)}</td>
      <td>${escapeHtml(p.class || "—")}</td>
      <td class="pd-mono">${escapeHtml(p.receipt)}</td>
      <td>${escapeHtml(formatPaymentMethodLabel(p.method))}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600;">${formatTaka(p.amount)}</td>
    </tr>
  `
    )
    .join("");

  const expenseRows = (data.expenses || [])
    .map(
      (e, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3); font-weight: 400;">${i + 1}</td>
      <td style="font-weight: 600; text-transform: capitalize;">${escapeHtml(e.category.replace(/_/g, " "))}</td>
      <td>${escapeHtml(e.description)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600; color: #B91C1C;">-${formatTaka(e.amount)}</td>
    </tr>
  `
    )
    .join("");

  const salaryRows = (data.salary_payments || [])
    .map(
      (s, i) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3); font-weight: 400;">${i + 1}</td>
      <td style="font-weight: 600;">${escapeHtml(s.staff || "—")}</td>
      <td class="pd-mono">${escapeHtml(s.slip || "—")}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600; color: #B91C1C;">-${formatTaka(s.amount)}</td>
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
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}

        ${renderDocTitle("Daily Cash Closing Statement", "Daily Collections, Disbursements, & Reconciliation Audit")}

        ${renderMetaRow({
          date: formattedDate,
          leftExtra: `<span>Closing Date: <strong>${escapeHtml(formattedDate)}</strong></span>`,
        })}

        <div class="pd-info-grid pd-info-grid-3" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 3mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Total Fee Collections</span>
            <span class="pd-info-value pd-num" style="font-size: 13pt;">${formatTaka(data.tuition_collected)}</span>
            <span style="font-size: 8pt; color: var(--p-ink-3);">${data.tuition_count} transaction(s)</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Daily Outflows</span>
            <span class="pd-info-value pd-num" style="font-size: 13pt; color: #B91C1C;">${formatTaka(Number(data.total_expense || 0) + Number(data.salary_paid || 0))}</span>
            <span style="font-size: 8pt; color: var(--p-ink-3);">Expenses: ${formatTaka(data.total_expense || 0)}${Number(data.salary_paid || 0) > 0 ? ` • Payroll: ${formatTaka(data.salary_paid)}` : ""}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Physical Cash in Hand</span>
            <span class="pd-info-value pd-num" style="font-size: 13pt; font-weight: 700;">${data.net_cash_in_hand >= 0 ? "+" : ""}${formatTaka(data.net_cash_in_hand)}</span>
            <span style="font-size: 8pt; color: var(--p-ink-3);">Cash Box Balance</span>
          </div>
        </div>

        <div class="pd-info-grid pd-info-grid-3" style="background: #ffffff; border: 0.5pt solid var(--p-hair); padding: 2mm 3mm; border-radius: 2px; margin-bottom: 4mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Cash Receipts</span>
            <span class="pd-info-value pd-num">${formatTaka(cashIncome)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Bank Deposits / Transfer</span>
            <span class="pd-info-value pd-num">${formatTaka(bankIncome)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Mobile Banking</span>
            <span class="pd-info-value pd-num">${formatTaka(mobileIncome)}</span>
          </div>
        </div>

        ${tuitionRows ? `
          <div style="margin-bottom: 4mm;">
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm;">
              Student Collections Roster (${data.tuition_payments?.length || 0})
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
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm; color: #B91C1C;">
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
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm; color: #B91C1C;">
              Day Disbursements &amp; Expenses (${data.expenses?.length || 0})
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

        ${renderSignatureBlocks([
          { title: "Cashier / Prepared By" },
          { title: "Accountant" },
          {
            title: "Head Teacher / Principal",
            name: school?.principal_name || undefined,
            showSealCircle: true,
          },
        ])}

        ${renderDocFooter({
          docNo: `Daily Closing: ${data.date}`,
          website: school?.website || "Official Daily Treasury Reconciliation",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Daily_Closing_${data.date}`,
    body,
    orientation: "portrait",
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
    options.school || { name: "Academic Institution", address: "", phone: "" }) as SchoolInfo;

  const incomeRows = (data.income_breakdown || [])
    .map(
      (i) => `
    <tr>
      <td style="text-transform: capitalize; font-weight: 500;">${escapeHtml(i.category.replace(/_/g, " "))}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600;">${formatTaka(i.amount)}</td>
    </tr>
  `
    )
    .join("");

  const expenseRows = (data.expense_breakdown || [])
    .map(
      (e) => `
    <tr>
      <td style="text-transform: capitalize; font-weight: 500;">${escapeHtml(e.category.replace(/_/g, " "))}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600; color: #B91C1C;">-${formatTaka(e.amount)}</td>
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
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("Monthly Financial Statement", "Monthly Operational Revenue & Expenditure Ledger")}

        ${renderMetaRow({
          date: new Date().toLocaleDateString("en-GB"),
          leftExtra: `<span>Audit Period: <strong>${getMonthName(data.month)} ${escapeHtml(String(data.year))}</strong></span>`,
        })}

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-bottom: 4mm;">
          <div>
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; margin-bottom: 2mm;">
              Income Breakdown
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
                  <td>Total Inflow</td>
                  <td class="pd-text-right pd-num">${formatTaka(totalIncome)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; margin-bottom: 2mm; color: #B91C1C;">
              Expense Breakdown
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
                  <td style="color: #B91C1C;">Total Outflow</td>
                  <td class="pd-text-right pd-num" style="color: #B91C1C;">-${formatTaka(totalExpense)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="pd-info-grid pd-info-grid-2" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 4mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Tuition Fee Collection</span>
            <span class="pd-info-value pd-num" style="font-size: 13pt;">${formatTaka(data.tuition_summary?.total_collected || 0)}</span>
            <span style="font-size: 8pt; color: var(--p-ink-3);">
              Expected: ${formatTaka(data.tuition_summary?.total_due || 0)} &bull; Realized Rate: ${data.tuition_summary?.collection_rate || 0}%
            </span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Salary &amp; Payroll Disbursed</span>
            <span class="pd-info-value pd-num" style="font-size: 13pt;">${formatTaka(data.salary_summary?.total_paid || 0)}</span>
            <span style="font-size: 8pt; color: var(--p-ink-3);">
              ${data.salary_summary?.total_teachers || 0} Faculty &bull; ${data.salary_summary?.total_staff || 0} Administrative Staff
            </span>
          </div>
        </div>

        <div style="padding: 3mm; text-align: center; border: 1pt solid var(--p-rule); background: var(--p-fill); margin-bottom: 4mm;">
          <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 9pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-2);">
            Monthly Net Operating Balance (Surplus / Deficit)
          </div>
          <div class="pd-num" style="font-size: 18pt; font-weight: 700; color: ${data.net_balance >= 0 ? "var(--p-ink)" : "#B91C1C"}; margin-top: 1mm;">
            ${data.net_balance >= 0 ? "+" : ""}${formatTaka(data.net_balance)}
          </div>
        </div>

        ${renderSignatureBlocks([
          { title: "Accounts Officer" },
          { title: "Internal Auditor" },
          {
            title: "Head Teacher / Principal",
            name: school?.principal_name || undefined,
            showSealCircle: true,
          },
        ])}

        ${renderDocFooter({
          docNo: `Monthly Statement: ${getMonthName(data.month)} ${data.year}`,
          website: school?.website || "Official Monthly Financial Statement",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Finance_Report_${getMonthName(data.month)}_${data.year}`,
    body,
    orientation: "portrait",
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
    options.school || { name: "Academic Institution", address: "", phone: "" }) as SchoolInfo;

  const monthRows = (data.monthly_summary || [])
    .map(
      (m) => `
    <tr>
      <td style="font-weight: 600;">${getMonthName(m.month)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600;">+${formatTaka(m.income)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 600; color: #B91C1C;">-${formatTaka(m.expense)}</td>
      <td class="pd-text-right pd-num" style="font-weight: 700; ${m.balance >= 0 ? "" : "color: #B91C1C;"}">
        ${m.balance >= 0 ? "+" : ""}${formatTaka(m.balance)}
      </td>
    </tr>
  `
    )
    .join("");

  const body = `
    <div style="position: relative;">
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("Annual Financial Statement & Audit Report", `Academic Session ${escapeHtml(String(data.year))} Institutional Overview`)}

        ${renderMetaRow({
          date: new Date().toLocaleDateString("en-GB"),
          leftExtra: `<span>Fiscal Academic Year: <strong>${escapeHtml(String(data.year))}</strong></span>`,
        })}

        <div class="pd-info-grid pd-info-grid-4" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 4mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Opening Reserve</span>
            <span class="pd-info-value pd-num">${formatTaka(data.start_balance)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Annual Revenue</span>
            <span class="pd-info-value pd-num">${formatTaka(data.total_income)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Annual Outflow</span>
            <span class="pd-info-value pd-num" style="color: #B91C1C;">${formatTaka(data.total_expense)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Net Fiscal Surplus</span>
            <span class="pd-info-value pd-num" style="font-weight: 700; ${data.net_balance >= 0 ? "" : "color: #B91C1C;"}">
              ${data.net_balance >= 0 ? "+" : ""}${formatTaka(data.net_balance)}
            </span>
          </div>
        </div>

        <table class="pd-table" style="margin-bottom: 4mm;">
          <thead>
            <tr>
              <th>Month</th>
              <th class="pd-text-right">Total Inflow (BDT)</th>
              <th class="pd-text-right">Total Outflow (BDT)</th>
              <th class="pd-text-right">Net Balance (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${monthRows}
            <tr class="pd-total-row">
              <td>ANNUAL CONSOLIDATED TOTAL</td>
              <td class="pd-text-right pd-num">+${formatTaka(data.total_income)}</td>
              <td class="pd-text-right pd-num" style="color: #B91C1C;">-${formatTaka(data.total_expense)}</td>
              <td class="pd-text-right pd-num" style="font-weight: 700; ${data.net_balance >= 0 ? "" : "color: #B91C1C;"}">
                ${data.net_balance >= 0 ? "+" : ""}${formatTaka(data.net_balance)}
              </td>
            </tr>
          </tbody>
        </table>

        ${renderSignatureBlocks([
          { title: "Chief Financial Officer" },
          { title: "External Auditor" },
          {
            title: "Head Teacher / Principal",
            name: school?.principal_name || undefined,
            showSealCircle: true,
          },
        ])}

        ${renderDocFooter({
          docNo: `Annual Audit: ${data.year}`,
          website: school?.website || "Official Annual Financial Audit",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Annual_Finance_Report_${data.year}`,
    body,
    orientation: "portrait",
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

  const scopeParts = [
    meta.className ? `Class: ${meta.className}` : "All Classes",
    meta.sectionName ? `Section: ${meta.sectionName}` : "",
    meta.monthLabel ? `Period: ${meta.monthLabel}` : "",
    `Academic Session: ${yearStr}`,
  ].filter(Boolean);

  const tableRowsHtml = list
    .map((r, idx) => {
      const monthsText = Array.isArray(r.unpaidMonths)
        ? r.unpaidMonths.join(", ")
        : r.unpaidMonths || (r.overdueCount ? `${r.overdueCount} month(s)` : "—");
      return `
        <tr>
          <td class="pd-text-center pd-num" style="width: 26px; color: var(--p-ink-3);">${idx + 1}</td>
          <td class="pd-text-center pd-num" style="width: 44px; font-weight: 600;">${escapeHtml(String(r.roll ?? "—"))}</td>
          <td>
            <div style="font-weight: 600; color: var(--p-ink);">${escapeHtml(r.studentName)}</div>
            ${r.studentId ? `<div class="pd-mono" style="font-size: 7pt; color: var(--p-ink-3);">${escapeHtml(r.studentId)}</div>` : ""}
          </td>
          <td>${escapeHtml(r.className)}${r.sectionName ? ` (${escapeHtml(r.sectionName)})` : ""}</td>
          <td class="pd-num" style="font-size: 8.2pt;">${escapeHtml(r.guardianPhone || "—")}</td>
          <td style="font-size: 8.2pt; color: var(--p-ink-2);">${escapeHtml(monthsText)}</td>
          <td class="pd-text-right pd-num">${formatTaka(r.totalDue)}</td>
          <td class="pd-text-right pd-num">${formatTaka(r.totalPaid ?? Math.max(0, r.totalDue - r.balanceDue))}</td>
          <td class="pd-text-right pd-num" style="font-weight: 700; color: #B91C1C;">${formatTaka(r.balanceDue)}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div style="position: relative;">
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(
          meta.title || "OVERDUE TUITION & OUTSTANDING DUES REGISTER",
          scopeParts.join(" • ")
        )}
        ${renderMetaRow({
          date: dateStr,
          leftExtra: `<span>Scope: <strong>${escapeHtml(meta.className || "All Classes")}</strong></span>`,
        })}

        <div class="pd-info-grid pd-info-grid-3" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 2.5mm 3mm; border-radius: 2px; margin-bottom: 4mm;">
          <div class="pd-info-item">
            <span class="pd-info-label">Students With Dues</span>
            <span class="pd-info-value pd-num" style="font-size: 12pt;">${totalStudents}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Billed / Paid</span>
            <span class="pd-info-value pd-num" style="font-size: 10pt;">${formatTaka(totalDueSum)} / ${formatTaka(totalPaidSum)}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Total Outstanding Dues</span>
            <span class="pd-info-value pd-num" style="font-size: 12pt; font-weight: 700; color: #B91C1C;">${formatTaka(totalOutstanding)}</span>
          </div>
        </div>

        <table class="pd-table" style="font-size: 8.5pt;">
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
            ${tableRowsHtml || '<tr><td colspan="9" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No overdue tuition balances found for the selected filter.</td></tr>'}
          </tbody>
          ${list.length > 0 ? `
            <tfoot>
              <tr class="pd-total-row">
                <td colspan="6" style="text-align: right; text-transform: uppercase;">Consolidated Totals (${totalStudents} Students)</td>
                <td class="pd-text-right pd-num">${formatTaka(totalDueSum)}</td>
                <td class="pd-text-right pd-num">${formatTaka(totalPaidSum)}</td>
                <td class="pd-text-right pd-num" style="color: #B91C1C;">${formatTaka(totalOutstanding)}</td>
              </tr>
            </tfoot>
          ` : ""}
        </table>

        ${renderSignatureBlocks([
          { title: "Prepared By", designation: "Accounts Assistant" },
          { title: "Accountant" },
          {
            title: "Head Teacher / Principal",
            name: school?.principal_name || undefined,
            showSealCircle: true,
          },
        ])}

        ${renderDocFooter({
          docNo: `Overdue Register — ${yearStr}`,
          website: school?.website || "Official Institutional Accounts Receivable Record",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Overdue_Tuition_Report_${yearStr}`,
    body,
    orientation: "portrait",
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
    const classTotal = items.reduce((s, item) => s + Number(item.amount || 0), 0);
    items.forEach((item, idx) => {
      rowIndex += 1;
      const { title } = formatFeeItemLabel({ type: item.feeType });
      tbodyParts.push(`
        <tr>
          <td class="pd-text-center pd-num" style="width: 28px; color: var(--p-ink-3);">${rowIndex}</td>
          ${idx === 0 ? `<td rowspan="${items.length}" style="font-weight: 700; vertical-align: middle; background: var(--p-fill);">${escapeHtml(className)}</td>` : ""}
          <td style="font-weight: 600;">${escapeHtml(title)}</td>
          <td style="font-size: 8.5pt; color: var(--p-ink-2);">${escapeHtml(item.description || "Standard institutional schedule")}</td>
          <td class="pd-text-center">${item.isActive === false ? "Inactive" : "Active"}</td>
          <td class="pd-text-right pd-num" style="font-weight: 600;">${formatTaka(item.amount)}</td>
        </tr>
      `);
    });
    if (items.length > 1) {
      tbodyParts.push(`
        <tr style="background: var(--p-fill-2);">
          <td colspan="5" style="text-align: right; font-size: 8.2pt; font-weight: 600; color: var(--p-ink-2);">
            ${escapeHtml(className)} Combined Fee Total
          </td>
          <td class="pd-text-right pd-num" style="font-weight: 700;">${formatTaka(classTotal)}</td>
        </tr>
      `);
    }
  }

  const body = `
    <div style="position: relative;">
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(
          options.title || "OFFICIAL INSTITUTIONAL FEE STRUCTURE",
          `Approved Tuition & Academic Fee Schedule • Session ${yearStr}`
        )}
        ${renderMetaRow({
          date: dateStr,
          leftExtra: `<span>Academic Session: <strong class="pd-num">${escapeHtml(yearStr)}</strong></span>`,
        })}

        <table class="pd-table" style="font-size: 9pt;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th style="width: 95px;">Class / Grade</th>
              <th style="width: 150px;">Fee Head</th>
              <th>Notes / Schedule Details</th>
              <th class="pd-text-center" style="width: 65px;">Status</th>
              <th class="pd-text-right" style="width: 115px;">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            ${tbodyParts.length > 0 ? tbodyParts.join("") : '<tr><td colspan="6" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No fee structure items configured.</td></tr>'}
          </tbody>
        </table>

        <div style="border-left: 1.5pt solid var(--p-rule); padding: 1.5mm 3mm; margin-bottom: 4mm; font-size: 8.5pt; color: var(--p-ink-2);">
          <strong>Notice:</strong> All institutional fees are payable in Bangladeshi Taka (BDT) at the Accounts Office or via authorized payment channels before the scheduled monthly due date.
        </div>

        ${renderSignatureBlocks([
          { title: "Accountant" },
          { title: "Accounts Committee" },
          {
            title: "Head Teacher / Principal",
            name: school?.principal_name || undefined,
            showSealCircle: true,
          },
        ])}

        ${renderDocFooter({
          docNo: `Fee Schedule — ${yearStr}`,
          website: school?.website || "Official Institutional Fee Schedule",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Fee_Structure_${yearStr}`,
    body,
    orientation: "portrait",
  });
}

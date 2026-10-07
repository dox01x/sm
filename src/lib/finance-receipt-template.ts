import { TuitionReceiptData, SalarySlipData, YearlyReport } from '@/types/finance';
import { formatTaka, getMonthName, amountInWords } from '@/lib/finance-utils';
import {
  PRINT_DOCS_CSS,
  renderCompactHeader,
  renderFullHeader,
  renderMetaRow,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  renderQrSvg,
  wrapInPrintHtml,
  SchoolInfo,
} from './print-document-builder';

export type ReceiptFormat = 'standard' | 'dual' | 'pos';

export interface RenderReceiptOptions {
  format?: ReceiptFormat;
  copyLabel?: string;
  showSignatures?: boolean;
  school?: SchoolInfo;
}

export { PRINT_DOCS_CSS };

/**
 * Generate HTML for Tuition / Fee Money Receipt (A4 / Dual Copy / POS)
 * Adheres strictly to Section 2 and Section 3.3 of the print document guidelines.
 */
export function generateTuitionReceiptHtml(data: TuitionReceiptData, options: RenderReceiptOptions = {}): string {
  const format = options.format || 'standard';
  const school = (data.school || options.school || { name: 'School Name', address: '', phone: '' }) as SchoolInfo;

  const netPayable = Number(data.amount_due) + Number(data.fine || 0) - Number(data.discount || 0);
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === 'void';

  const statusText = isVoid ? 'VOIDED' : isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'DUE';

  let feeItems = data.fee_details || [];
  if (feeItems.length === 0) {
    feeItems = [{
      type: data.fee_type || 'Tuition Fee',
      amount: data.amount_due,
      month: data.month_name ? undefined : undefined,
    }];
  }

  // POS Thermal Receipt Format (76mm width)
  if (format === 'pos') {
    const posRows = feeItems.map((f) => `
      <tr>
        <td style="padding: 2px 0;">${f.type.replace('_', ' ')} ${f.month ? '(' + getMonthName(f.month) + ')' : ''}</td>
        <td style="text-align: right; padding: 2px 0;" class="pd-mono" style="font-weight: 700;">${formatTaka(f.amount)}</td>
      </tr>
    `).join('');

    const posContent = `
      <div style="width: 72mm; max-width: 72mm; margin: 0 auto; padding: 8px 4px; font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 10pt; color: #111;">
        <div style="text-align: center; border-bottom: 1pt dashed #333; padding-bottom: 6px; margin-bottom: 6px;">
          <h2 style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 13pt; font-weight: 700; text-transform: uppercase;">${school.name}</h2>
          <p style="font-size: 8pt; color: #444;">${school.address || ''}</p>
          ${school.phone ? `<p style="font-size: 8pt; color: #444;">Tel: ${school.phone}</p>` : ''}
          <div style="font-weight: 700; font-size: 10pt; margin-top: 4px; text-transform: uppercase;">Fee Receipt</div>
        </div>
        <div style="font-size: 8.5pt; border-bottom: 1pt dashed #333; padding-bottom: 6px; margin-bottom: 6px;">
          <div><span>Receipt No:</span> <strong class="pd-mono">${data.receipt_number}</strong></div>
          <div><span>Date:</span> ${new Date(data.payment_date).toLocaleDateString('en-GB')}</div>
          <div><span>Student:</span> <strong>${data.student.name}</strong></div>
          <div><span>Class:</span> ${data.student.class_name} ${data.student.section ? '(' + data.student.section + ')' : ''} | <span>Roll:</span> ${data.student.roll || '-'}</div>
          <div><span>Method:</span> ${(data.payment_method || 'Cash').replace('_', ' ')}</div>
        </div>
        <table style="width: 100%; font-size: 8.5pt; border-collapse: collapse; margin-bottom: 6px;">
          <thead>
            <tr style="border-bottom: 1pt solid #111;">
              <th style="text-align: left; padding: 2px 0;">Item</th>
              <th style="text-align: right; padding: 2px 0;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${posRows}
          </tbody>
        </table>
        <div style="border-top: 1pt dashed #333; padding-top: 4px; font-size: 9pt;">
          <div style="display:flex;justify-content:space-between;"><span>Net Payable:</span><span class="pd-mono font-bold">${formatTaka(netPayable)}</span></div>
          <div style="display:flex;justify-content:space-between;font-weight:800;font-size:10.5pt;padding:2px 0;"><span>PAID:</span><span class="pd-mono">${formatTaka(amountPaid)}</span></div>
          ${remainingDue > 0 ? `<div style="display:flex;justify-content:space-between;font-weight:700;color:#B91C1C;"><span>Due:</span><span class="pd-mono">${formatTaka(remainingDue)}</span></div>` : ''}
        </div>
        <div style="font-size: 8pt; margin-top: 4px; border-top: 1pt dotted #666; padding-top: 4px;">
          <strong>Words:</strong> ${amountInWords(amountPaid)}
        </div>
      </div>
    `;

    return wrapInPrintHtml({
      title: `Receipt_${data.receipt_number}`,
      body: posContent,
      extraCss: `@page { size: 76mm 200mm; margin: 2mm; }`,
    });
  }

  // Helper to render a single crisp receipt unit
  const renderSingleReceiptBody = (copyLabel: string = '') => {
    const tableRowsHtml = feeItems.map((item, idx) => {
      let title = '';
      let subtitle = '';

      if (item.type === 'arrears') {
        title = 'Previous Outstanding Arrears';
        subtitle = item.year ? `Academic Session ${item.year}` : 'Past Dues';
      } else if (item.exam_name) {
        title = item.type.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
        subtitle = `Exam: ${item.exam_name}`;
      } else if (item.month) {
        title = item.type.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
        subtitle = `Period: ${getMonthName(item.month)} ${item.year || data.year || ''}`.trim();
      } else {
        title = item.type.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
        subtitle = data.month_name ? `Period: ${data.month_name} ${data.year || ''}` : `Session ${data.year || ''}`;
      }

      return `
        <tr>
          <td class="pd-text-center pd-mono" style="width: 28px; color: var(--p-ink-3);">${idx + 1}</td>
          <td>
            <div style="font-weight: 600; color: var(--p-ink);">${title}</div>
            ${subtitle ? `<div style="font-size: 8pt; color: var(--p-ink-3); margin-top: 0.5mm;">${subtitle}</div>` : ''}
          </td>
          <td class="pd-text-right pd-mono" style="font-weight: 700; width: 110px;">${formatTaka(item.amount)}</td>
        </tr>
      `;
    }).join('');

    const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    return `
      <div style="padding: 2mm 0;">
        ${renderCompactHeader(school, {
          rightSlotHtml: copyLabel ? `<span class="pd-sans" style="font-size: 8.5pt; font-weight: 700; border: 0.5pt solid var(--p-hair); padding: 1mm 2.5mm; border-radius: 2px; text-transform: uppercase; letter-spacing: 0.5px;">${copyLabel}</span>` : undefined,
        })}

        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2.5mm; font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9.5pt;">
          <div>
            <span style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 13pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px;">Money Receipt</span>
          </div>
          <div style="text-align: right;">
            <span>Receipt No:</span> <strong class="pd-mono" style="font-size: 10pt;">${data.receipt_number}</strong>
            <span style="margin: 0 2mm; color: var(--p-hair);">&bull;</span>
            <span>Date:</span> <strong>${formattedDate}</strong>
          </div>
        </div>

        <div class="pd-info-grid pd-info-grid-3" style="margin-bottom: 3.5mm; background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 2mm 3mm; border-radius: 2px;">
          <div class="pd-info-item">
            <span class="pd-info-label">Student Name</span>
            <span class="pd-info-value">${data.student?.name || '—'}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Class & Section</span>
            <span class="pd-info-value">${data.student?.class_name || '—'}${data.student?.section ? ` (${data.student.section})` : ''}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Roll / ID</span>
            <span class="pd-info-value pd-mono">${data.student?.roll || data.student?.student_id || '—'}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Academic Year</span>
            <span class="pd-info-value pd-mono">${data.year || new Date().getFullYear()}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Payment Method</span>
            <span class="pd-info-value" style="text-transform: capitalize;">${(data.payment_method || 'Cash').replace('_', ' ')}</span>
          </div>
          <div class="pd-info-item">
            <span class="pd-info-label">Status</span>
            <span class="pd-info-value" style="font-weight: 700; letter-spacing: 0.5px;">${statusText}</span>
          </div>
        </div>

        <table class="pd-table" style="margin-bottom: 3mm;">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th>Description</th>
              <th class="pd-text-right" style="width: 110px;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>

        <div class="pd-summary-section">
          <div class="pd-summary-box">
            <div class="pd-summary-row">
              <span>Subtotal</span>
              <span class="pd-mono">${formatTaka(data.amount_due)}</span>
            </div>
            ${Number(data.fine) > 0 ? `
              <div class="pd-summary-row">
                <span>Late Fine</span>
                <span class="pd-mono">+${formatTaka(data.fine)}</span>
              </div>
            ` : ''}
            ${Number(data.discount) > 0 ? `
              <div class="pd-summary-row" style="color: var(--p-accent); font-weight: 600;">
                <span>Discount / Concession</span>
                <span class="pd-mono">-${formatTaka(data.discount)}</span>
              </div>
            ` : ''}
            <div class="pd-summary-row pd-net-payable">
              <span>Net Payable</span>
              <span class="pd-mono">${formatTaka(netPayable)}</span>
            </div>
            <div class="pd-summary-row pd-amount-paid">
              <span>Amount Paid</span>
              <span class="pd-mono">${formatTaka(amountPaid)}</span>
            </div>
            ${remainingDue > 0 ? `
              <div class="pd-summary-row pd-remaining-due">
                <span>Remaining Due</span>
                <span class="pd-mono">${formatTaka(remainingDue)}</span>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="pd-words-box">
          <div class="pd-words-label">Amount in Words</div>
          <div class="pd-words-text pd-mono">${amountInWords(amountPaid)}</div>
        </div>

        ${data.note ? `
          <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 8.5pt; color: var(--p-ink-2); margin-bottom: 3mm; padding-left: 2.5mm; border-left: 1pt solid var(--p-hair);">
            <strong>Remarks:</strong> ${data.note}
          </div>
        ` : ''}

        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 6mm;">
          <div>
            ${renderQrSvg(data.receipt_number, 'Verify Receipt')}
          </div>
          <div style="flex: 1; max-width: 140mm;">
            ${renderSignatureBlocks([
              { title: 'Received By' },
              { title: 'Accountant' },
              { title: 'Principal / Headmaster', showSealCircle: true },
            ])}
          </div>
        </div>
      </div>
    `;
  };

  let pageBody = '';
  if (format === 'dual') {
    pageBody = `
      <div style="display: flex; flex-direction: column; gap: 5mm;">
        <div>${renderSingleReceiptBody('Student Copy')}</div>
        <div class="pd-cut-divider">
          <div class="pd-cut-line"></div>
          <div class="pd-cut-badge">
            ✂ <span>Cut Along Perforation Line</span>
          </div>
        </div>
        <div>${renderSingleReceiptBody('Office Copy')}</div>
      </div>
    `;
  } else {
    pageBody = renderSingleReceiptBody(options.copyLabel || '');
  }

  return wrapInPrintHtml({
    title: `Receipt_${data.receipt_number}`,
    body: pageBody,
    orientation: 'portrait',
  });
}

/**
 * Generate HTML for Salary Payslip (Section 3.3)
 */
export function generateSalarySlipHtml(data: SalarySlipData, options: RenderReceiptOptions = {}): string {
  const school = (data.school || options.school || { name: 'School Name', address: '', phone: '' }) as SchoolInfo;

  const allowancesRows = (data.allowances || []).map((a) => `
    <tr>
      <td style="padding-left: 5mm; color: var(--p-ink-2);">${a.label}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 600;">+${formatTaka(a.amount)}</td>
    </tr>
  `).join('');

  const deductionsRows = (data.deductions || []).map((d) => `
    <tr>
      <td style="padding-left: 5mm; color: #B91C1C;">${d.label}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 600; color: #B91C1C;">-${formatTaka(d.amount)}</td>
    </tr>
  `).join('');

  const totalDeductions = (data.deductions || []).reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const body = `
    ${renderFullHeader(school)}

    ${renderMetaRow({
      serialNo: data.slip_number,
      date: formattedDate,
      rightExtra: `<span style="margin-left: 3mm;">Period: <strong>${data.month_name} ${data.year}</strong></span>`,
    })}

    ${renderDocTitle('Salary Payslip', 'Staff Compensation & Disbursal Voucher')}

    <div class="pd-info-grid pd-info-grid-3" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 2.5mm 3.5mm; border-radius: 2px; margin-bottom: 4mm;">
      <div class="pd-info-item">
        <span class="pd-info-label">Employee Name</span>
        <span class="pd-info-value">${data.staff?.name || '—'}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Designation / Role</span>
        <span class="pd-info-value">${data.staff?.designation || 'Staff'}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Contact Phone</span>
        <span class="pd-info-value pd-mono">${data.staff?.phone || '—'}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Disbursal Date</span>
        <span class="pd-info-value">${formattedDate}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Disbursal Method</span>
        <span class="pd-info-value" style="text-transform: capitalize;">${(data.payment_method || 'Bank').replace('_', ' ')}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Settlement Status</span>
        <span class="pd-info-value" style="font-weight: 700;">PAID & SETTLED</span>
      </div>
    </div>

    <table class="pd-table" style="margin-bottom: 4mm;">
      <thead>
        <tr>
          <th>Salary Component & Description</th>
          <th class="pd-text-right" style="width: 140px;">Amount (BDT)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="font-weight: 700; color: var(--p-ink);">Basic Salary</td>
          <td class="pd-text-right pd-mono" style="font-weight: 700;">${formatTaka(data.basic_salary)}</td>
        </tr>
        ${allowancesRows ? `
          <tr class="pd-total-row">
            <td colspan="2" style="font-size: 8.5pt; text-transform: uppercase; color: var(--p-ink-2); padding: 1.2mm 2.5mm;">Allowances & Benefits</td>
          </tr>
          ${allowancesRows}
        ` : ''}
        ${deductionsRows ? `
          <tr class="pd-total-row">
            <td colspan="2" style="font-size: 8.5pt; text-transform: uppercase; color: #B91C1C; padding: 1.2mm 2.5mm;">Deductions</td>
          </tr>
          ${deductionsRows}
        ` : ''}
      </tbody>
    </table>

    <div class="pd-summary-section">
      <div class="pd-summary-box">
        <div class="pd-summary-row">
          <span>Gross Earnings</span>
          <span class="pd-mono">${formatTaka(data.gross_salary)}</span>
        </div>
        ${totalDeductions > 0 ? `
          <div class="pd-summary-row" style="color: #B91C1C; font-weight: 600;">
            <span>Total Deductions</span>
            <span class="pd-mono">-${formatTaka(totalDeductions)}</span>
          </div>
        ` : ''}
        <div class="pd-summary-row pd-amount-paid">
          <span>Net Take-Home Pay</span>
          <span class="pd-mono">${formatTaka(data.net_salary)}</span>
        </div>
      </div>
    </div>

    <div class="pd-words-box">
      <div class="pd-words-label">Net Disbursed Amount in Words</div>
      <div class="pd-words-text pd-mono">${amountInWords(data.net_salary)}</div>
    </div>

    <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm;">
      <div>
        ${renderQrSvg(data.slip_number, 'Verify Slip')}
      </div>
      <div style="flex: 1; max-width: 140mm;">
        ${renderSignatureBlocks([
          { title: 'Employee Signature' },
          { title: 'Accountant' },
          { title: 'Principal / Headmaster', showSealCircle: true },
        ])}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Salary_Slip_${data.slip_number}`,
    body,
    orientation: 'portrait',
  });
}

/**
 * Generate HTML for Daily Cash Closing Statement
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function generateDailyClosingHtml(data: any, options: RenderReceiptOptions = {}): string {
  const school = (data.school || options.school || { name: 'School Name', address: '', phone: '' }) as SchoolInfo;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tuitionRows = (data.tuition_payments || []).map((p: any, i: number) => `
    <tr>
      <td class="pd-text-center pd-mono" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
      <td style="font-weight: 600;">${p.student}</td>
      <td>${p.class || '-'}</td>
      <td class="pd-mono">${p.receipt}</td>
      <td style="text-transform: capitalize;">${(p.method || 'cash').replace('_', ' ')}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 700;">${formatTaka(p.amount)}</td>
    </tr>
  `).join('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const expenseRows = (data.expenses || []).map((e: any, i: number) => `
    <tr>
      <td class="pd-text-center pd-mono" style="width: 28px; color: var(--p-ink-3);">${i + 1}</td>
      <td style="font-weight: 600; text-transform: capitalize;">${e.category.replace('_', ' ')}</td>
      <td>${e.description}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 700; color: #B91C1C;">-${formatTaka(e.amount)}</td>
    </tr>
  `).join('');

  const formattedDate = new Date(data.date).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const body = `
    ${renderCompactHeader(school)}

    ${renderMetaRow({
      date: formattedDate,
      leftExtra: `<span>Closing Date: <strong>${formattedDate}</strong></span>`,
    })}

    ${renderDocTitle('Daily Cash Closing Statement', 'Daily Collections, Disbursements, & Reconciliation Audit')}

    <div class="pd-info-grid pd-info-grid-3" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 4mm;">
      <div class="pd-info-item">
        <span class="pd-info-label">Total Fee Collections</span>
        <span class="pd-info-value pd-mono" style="font-size: 13pt;">${formatTaka(data.tuition_collected)}</span>
        <span style="font-size: 8pt; color: var(--p-ink-3);">${data.tuition_count} transaction(s)</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Total Daily Expenses</span>
        <span class="pd-info-value pd-mono" style="font-size: 13pt; color: #B91C1C;">${formatTaka(data.total_expense)}</span>
        <span style="font-size: 8pt; color: var(--p-ink-3);">Disbursements</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Physical Cash in Hand</span>
        <span class="pd-info-value pd-mono" style="font-size: 13pt; font-weight: 800;">${data.net_cash_in_hand >= 0 ? '+' : ''}${formatTaka(data.net_cash_in_hand)}</span>
        <span style="font-size: 8pt; color: var(--p-ink-3);">Cash Box Balance</span>
      </div>
    </div>

    ${tuitionRows ? `
      <div style="margin-bottom: 4mm;">
        <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm;">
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
              <th class="pd-text-right" style="width: 110px;">Amount</th>
            </tr>
          </thead>
          <tbody>${tuitionRows}</tbody>
        </table>
      </div>
    ` : ''}

    ${expenseRows ? `
      <div style="margin-bottom: 4mm;">
        <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 2mm; color: #B91C1C;">
          Day Disbursements & Outflows (${data.expenses?.length || 0})
        </div>
        <table class="pd-table">
          <thead>
            <tr>
              <th class="pd-text-center" style="width: 28px;">#</th>
              <th>Category</th>
              <th>Description</th>
              <th class="pd-text-right" style="width: 110px;">Amount</th>
            </tr>
          </thead>
          <tbody>${expenseRows}</tbody>
        </table>
      </div>
    ` : ''}

    ${renderSignatureBlocks([
      { title: 'Cashier / Prepared By' },
      { title: 'Accountant' },
      { title: 'Principal / Headmaster', showSealCircle: true },
    ])}
  `;

  return wrapInPrintHtml({
    title: `Daily_Closing_${data.date}`,
    body,
    orientation: 'portrait',
  });
}

/**
 * Generate HTML for Monthly Financial Statement
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function generateMonthlyReportHtml(data: any, options: RenderReceiptOptions = {}): string {
  const school = (data.school || options.school || { name: 'School Name', address: '', phone: '' }) as SchoolInfo;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const incomeRows = (data.income_breakdown || []).map((i: any) => `
    <tr>
      <td style="text-transform: capitalize; font-weight: 500;">${i.category.replace('_', ' ')}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 700;">${formatTaka(i.amount)}</td>
    </tr>
  `).join('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const expenseRows = (data.expense_breakdown || []).map((e: any) => `
    <tr>
      <td style="text-transform: capitalize; font-weight: 500;">${e.category.replace('_', ' ')}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 700; color: #B91C1C;">-${formatTaka(e.amount)}</td>
    </tr>
  `).join('');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const totalIncome = (data.income_breakdown || []).reduce((s: number, i: any) => s + Number(i.amount || 0), 0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const totalExpense = (data.expense_breakdown || []).reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

  const body = `
    ${renderFullHeader(school)}

    ${renderMetaRow({
      date: new Date().toLocaleDateString('en-GB'),
      leftExtra: `<span>Audit Period: <strong>${getMonthName(data.month)} ${data.year}</strong></span>`,
    })}

    ${renderDocTitle('Monthly Financial Statement', 'Monthly Operational Revenue & Expenditure Ledger')}

    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-bottom: 4mm;">
      <div>
        <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; margin-bottom: 2mm;">
          Income Breakdown
        </div>
        <table class="pd-table">
          <thead>
            <tr>
              <th>Category</th>
              <th class="pd-text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${incomeRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No income records</td></tr>'}
            <tr class="pd-total-row">
              <td>Total Inflow</td>
              <td class="pd-text-right pd-mono">${formatTaka(totalIncome)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div>
        <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9.5pt; font-weight: 700; text-transform: uppercase; margin-bottom: 2mm; color: #B91C1C;">
          Expense Breakdown
        </div>
        <table class="pd-table">
          <thead>
            <tr>
              <th>Category</th>
              <th class="pd-text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${expenseRows || '<tr><td colspan="2" style="text-align:center; color: var(--p-ink-3);">No expense records</td></tr>'}
            <tr class="pd-total-row">
              <td style="color: #B91C1C;">Total Outflow</td>
              <td class="pd-text-right pd-mono" style="color: #B91C1C;">-${formatTaka(totalExpense)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="pd-info-grid pd-info-grid-2" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 4mm;">
      <div class="pd-info-item">
        <span class="pd-info-label">Tuition Fee Collection</span>
        <span class="pd-info-value pd-mono" style="font-size: 13pt;">${formatTaka(data.tuition_summary?.total_collected || 0)}</span>
        <span style="font-size: 8pt; color: var(--p-ink-3);">
          Expected: ${formatTaka(data.tuition_summary?.total_due || 0)} &bull; Realized Rate: ${data.tuition_summary?.collection_rate || 0}%
        </span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Salary & Payroll Disbursed</span>
        <span class="pd-info-value pd-mono" style="font-size: 13pt;">${formatTaka(data.salary_summary?.total_paid || 0)}</span>
        <span style="font-size: 8pt; color: var(--p-ink-3);">
          ${data.salary_summary?.total_teachers || 0} Faculty &bull; ${data.salary_summary?.total_staff || 0} Administrative Staff
        </span>
      </div>
    </div>

    <div style="padding: 3mm; text-align: center; border: 1pt solid var(--p-rule); background: var(--p-fill); margin-bottom: 4mm;">
      <div style="font-family: var(--p-font-sans, 'Source Sans 3', sans-serif); font-size: 9pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-2);">
        Monthly Net Operating Balance (Surplus / Deficit)
      </div>
      <div class="pd-mono" style="font-size: 18pt; font-weight: 800; color: ${data.net_balance >= 0 ? 'var(--p-ink)' : '#B91C1C'}; margin-top: 1mm;">
        ${data.net_balance >= 0 ? '+' : ''}${formatTaka(data.net_balance)}
      </div>
    </div>

    ${renderSignatureBlocks([
      { title: 'Accounts Officer' },
      { title: 'Internal Auditor' },
      { title: 'Principal / Headmaster', showSealCircle: true },
    ])}
  `;

  return wrapInPrintHtml({
    title: `Finance_Report_${getMonthName(data.month)}_${data.year}`,
    body,
    orientation: 'portrait',
  });
}

/**
 * Generate HTML for Annual Financial Statement & Audit Report
 */
export function generateYearlyReportHtml(
  data: YearlyReport & { school?: SchoolInfo },
  options: RenderReceiptOptions = {}
): string {
  const school = (data.school || options.school || { name: 'School Name', address: '', phone: '' }) as SchoolInfo;

  const monthRows = (data.monthly_summary || []).map((m) => `
    <tr>
      <td style="font-weight: 600;">${getMonthName(m.month)}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 600;">+${formatTaka(m.income)}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 600; color: #B91C1C;">-${formatTaka(m.expense)}</td>
      <td class="pd-text-right pd-mono" style="font-weight: 700; ${m.balance >= 0 ? '' : 'color: #B91C1C;'}">
        ${m.balance >= 0 ? '+' : ''}${formatTaka(m.balance)}
      </td>
    </tr>
  `).join('');

  const body = `
    ${renderFullHeader(school)}

    ${renderMetaRow({
      date: new Date().toLocaleDateString('en-GB'),
      leftExtra: `<span>Fiscal Academic Year: <strong>${data.year}</strong></span>`,
    })}

    ${renderDocTitle('Annual Financial Statement & Audit Report', `Academic Session ${data.year} Institutional Overview`)}

    <div class="pd-info-grid pd-info-grid-4" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 3mm; border-radius: 2px; margin-bottom: 4mm;">
      <div class="pd-info-item">
        <span class="pd-info-label">Opening Reserve</span>
        <span class="pd-info-value pd-mono">${formatTaka(data.start_balance)}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Total Annual Revenue</span>
        <span class="pd-info-value pd-mono">${formatTaka(data.total_income)}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Total Annual Outflow</span>
        <span class="pd-info-value pd-mono" style="color: #B91C1C;">${formatTaka(data.total_expense)}</span>
      </div>
      <div class="pd-info-item">
        <span class="pd-info-label">Net Fiscal Surplus</span>
        <span class="pd-info-value pd-mono" style="font-weight: 800; ${data.net_balance >= 0 ? '' : 'color: #B91C1C;'}">
          ${data.net_balance >= 0 ? '+' : ''}${formatTaka(data.net_balance)}
        </span>
      </div>
    </div>

    <table class="pd-table" style="margin-bottom: 4mm;">
      <thead>
        <tr>
          <th>Month</th>
          <th class="pd-text-right">Total Inflow</th>
          <th class="pd-text-right">Total Outflow</th>
          <th class="pd-text-right">Net Balance</th>
        </tr>
      </thead>
      <tbody>
        ${monthRows}
        <tr class="pd-total-row">
          <td>ANNUAL CONSOLIDATED TOTAL</td>
          <td class="pd-text-right pd-mono">+${formatTaka(data.total_income)}</td>
          <td class="pd-text-right pd-mono" style="color: #B91C1C;">-${formatTaka(data.total_expense)}</td>
          <td class="pd-text-right pd-mono" style="font-weight: 800; ${data.net_balance >= 0 ? '' : 'color: #B91C1C;'}">
            ${data.net_balance >= 0 ? '+' : ''}${formatTaka(data.net_balance)}
          </td>
        </tr>
      </tbody>
    </table>

    ${renderSignatureBlocks([
      { title: 'Chief Financial Officer' },
      { title: 'External Auditor' },
      { title: 'Principal / Headmaster', showSealCircle: true },
    ])}
  `;

  return wrapInPrintHtml({
    title: `Annual_Finance_Report_${data.year}`,
    body,
    orientation: 'portrait',
  });
}

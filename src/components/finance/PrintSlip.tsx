'use client';

import '@/styles/print-docs.css';
import { SalarySlipData } from '@/types/finance';
import { formatCurrency, formatTaka, amountInWords, isPaymentVoid } from '@/lib/finance-utils';
import { sanitizeLogoUrl } from '@/lib/utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import {
  type SchoolInfo,
  formatInstitutionContactLine,
  formatPaymentMethodLabel,
  renderDocFooter,
  renderMinimalGeometricPatternSvg,
  renderQrSvg,
} from '@/lib/print-document-builder';

interface PrintSlipProps {
  data: SalarySlipData;
  copyLabel?: string;
  className?: string;
}

interface PayslipLineItem {
  label: string;
  category: 'Basic' | 'Allowance' | 'Deduction';
  amount: number;
  isDeduction: boolean;
}

function formatComponentLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function PrintSlip({ data, copyLabel, className = '' }: PrintSlipProps) {
  const school = (data.school || {
    name: INSTITUTION_DEFAULTS.name,
    address: INSTITUTION_DEFAULTS.address,
    phone: '',
  }) as SchoolInfo;
  const rawSafeLogo = sanitizeLogoUrl(school.logo_url);
  const safeLogoUrl = rawSafeLogo && !rawSafeLogo.startsWith('/\\') ? rawSafeLogo : null;
  const contactLine = formatInstitutionContactLine(school);
  const allowancesList = data.allowances || [];
  const deductionsList = data.deductions || [];
  const totalDeductions = deductionsList.reduce(
    (acc, curr) => acc + Number(curr.amount || 0),
    0
  );
  const hasMultipleParts = allowancesList.length > 0 || deductionsList.length > 0;

  const isCancelled = isPaymentVoid(data);
  const statusText = isCancelled ? 'CANCELLED' : 'PAID';

  const formattedDate = data.payment_date
    ? new Date(data.payment_date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Dhaka',
      })
    : '—';

  const lineItems: PayslipLineItem[] = [
    {
      label: 'Basic Salary',
      category: 'Basic',
      amount: Number(data.basic_salary || 0),
      isDeduction: false,
    },
    ...allowancesList.map((a) => ({
      label: formatComponentLabel(a.label),
      category: 'Allowance' as const,
      amount: Number(a.amount || 0),
      isDeduction: false,
    })),
    ...deductionsList.map((d) => ({
      label: formatComponentLabel(d.label),
      category: 'Deduction' as const,
      amount: Number(d.amount || 0),
      isDeduction: true,
    })),
  ];

  return (
    <div
      className={`salary-slip-root [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#475569] [--p-border:#475569] [--p-table-border:#334155] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C] ${className}`}
    >
      <div className="p-2 sm:p-3 max-w-3xl mx-auto">
        <div className="relative pd-minimal-surface bg-[var(--p-paper)] pd-page pd-inv-sheet p-6 text-[var(--p-ink)] leading-normal select-text overflow-hidden border border-[var(--p-border)]/25 rounded-sm shadow-xs">
          <div
            dangerouslySetInnerHTML={{
              __html: renderMinimalGeometricPatternSvg({ variant: 'document', local: true }),
            }}
          />

          <div className="pd-doc-content">
            {/* Compact Institutional Letterhead (identical to Money Receipt) */}
            <div className="pd-header-compact pd-header-centered relative">
              {safeLogoUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={safeLogoUrl}
                  alt={`${school.name || INSTITUTION_DEFAULTS.name} logo`}
                  className="pd-header-compact-logo absolute left-0 top-1/2 -translate-y-1/2 object-contain"
                />
              )}
              <div
                className={`pd-header-compact-info text-center w-full ${safeLogoUrl ? 'px-14' : ''}`}
              >
                <h2>{school.name || INSTITUTION_DEFAULTS.name}</h2>
                {school.address && (
                  <p className="pd-header-compact-address">{school.address}</p>
                )}
                {contactLine && <p className="pd-header-compact-meta">{contactLine}</p>}
              </div>
            </div>

            {/* Centered Document Title */}
            <div className="pd-title-wrap !mt-1 !mb-3">
              <h2 className="pd-doc-title pd-section-title">
                {isCancelled ? 'SALARY PAYSLIP (CANCELLED)' : 'SALARY PAYSLIP'}
              </h2>
            </div>

            {/* Clean Single-Line Metadata Row */}
            <div className="pd-meta-row !mb-2.5">
              <div>
                <strong>SLIP NO:</strong>{' '}
                <span className="pd-mono">{data.slip_number}</span>
              </div>
              {copyLabel ? (
                <div>
                  <strong>COPY:</strong> {copyLabel}
                </div>
              ) : null}
            </div>

            {/* Receipt-Aligned Employee Bio Table */}
            <div className="pd-inv-bio-card">
              <table className="pd-inv-bio-table">
                <tbody>
                  <tr>
                    <td className="pd-inv-bio-label">Employee Name</td>
                    <td
                      colSpan={3}
                      className="pd-inv-bio-val pd-inv-bio-name"
                      data-emphasis="true"
                    >
                      : {data.staff.name}
                    </td>
                  </tr>
                  <tr>
                    <td className="pd-inv-bio-label">Designation</td>
                    <td className="pd-inv-bio-val" data-emphasis="true">
                      : {data.staff.designation || 'Staff'}
                    </td>
                    <td className="pd-inv-bio-label">Pay Period</td>
                    <td
                      className="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num tabular-nums"
                      data-emphasis="true"
                    >
                      : {data.month_name} {data.year}
                    </td>
                  </tr>
                  <tr>
                    <td className="pd-inv-bio-label">Phone</td>
                    <td className="pd-inv-bio-val pd-num tabular-nums" data-emphasis="true">
                      : {data.staff.phone || '—'}
                    </td>
                    <td className="pd-inv-bio-label">Date</td>
                    <td
                      className="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num tabular-nums"
                      data-emphasis="true"
                    >
                      : {formattedDate}
                    </td>
                  </tr>
                  <tr>
                    <td className="pd-inv-bio-label">Payment Method</td>
                    <td className="pd-inv-bio-val" data-emphasis="true">
                      : {formatPaymentMethodLabel(data.payment_method || 'bank')}
                    </td>
                    <td className="pd-inv-bio-label">Status</td>
                    <td className="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">
                      :{' '}
                      <span className={isCancelled ? 'text-[var(--p-danger)]' : ''}>
                        {statusText}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 4-Column Itemized Salary Table (identical geometry to Money Receipt) */}
            <div className="overflow-x-auto">
              <table className="pd-inv-table">
                <thead>
                  <tr>
                    <th className="pd-text-center w-8">#</th>
                    <th>Particulars</th>
                    <th className="w-[30%]">Category</th>
                    <th className="pd-text-right w-32">Amount (BDT)</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item, idx) => (
                    <tr key={`${item.category}-${item.label}-${idx}`}>
                      <td className="pd-text-center pd-num tabular-nums font-normal text-[var(--p-ink-3)]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td data-emphasis="true" className="text-[var(--p-ink)]">
                        {item.label}
                      </td>
                      <td className="text-[var(--p-ink-2)]">{item.category}</td>
                      <td
                        data-emphasis="true"
                        className={`pd-text-right pd-num tabular-nums whitespace-nowrap ${
                          item.isDeduction ? 'text-[var(--p-danger)]' : 'text-[var(--p-ink)]'
                        }`}
                      >
                        {item.isDeduction
                          ? `-${formatCurrency(item.amount, false)}`
                          : formatCurrency(item.amount, false)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Flush Docked Footer Grid: Amount in Words + Totals */}
            <div className="pd-inv-footer-grid">
              <div className="pd-inv-words-cell">
                <div className="text-xs text-[var(--p-ink-2)] leading-snug">
                  <span>In Words: </span>
                  <span data-emphasis="true" className="text-[var(--p-ink)]">
                    {amountInWords(data.net_salary)}
                  </span>
                </div>
                {data.note && (
                  <div className="text-xs text-[var(--p-ink-3)] leading-snug mt-1">
                    <span>Remarks: </span>
                    {data.note}
                  </div>
                )}
                {isCancelled && data.cancel_reason && (
                  <div className="text-xs text-[var(--p-danger)] leading-snug mt-1">
                    <span>Cancellation Reason: </span>
                    <span data-emphasis="true">{data.cancel_reason}</span>
                  </div>
                )}
              </div>
              <div className="pd-inv-totals-cell">
                {hasMultipleParts && (
                  <div className="pd-inv-total-row">
                    <span>Gross Earnings</span>
                    <span className="pd-num tabular-nums">{formatTaka(data.gross_salary)}</span>
                  </div>
                )}
                {totalDeductions > 0 && (
                  <div className="pd-inv-total-row text-[var(--p-danger)]">
                    <span>Total Deductions</span>
                    <span className="pd-num tabular-nums">-{formatTaka(totalDeductions)}</span>
                  </div>
                )}
                <div className="pd-inv-total-row pd-inv-total-row--paid" data-emphasis="true">
                  <span>Net Pay</span>
                  <span className="pd-num tabular-nums">{formatTaka(data.net_salary)}</span>
                </div>
              </div>
            </div>

            {/* Baseline-Aligned QR & Signatures */}
            <div className="pd-inv-auth-row pd-sans">
              <div
                className="shrink-0"
                dangerouslySetInnerHTML={{
                  __html: renderQrSvg(data.slip_number, '', {
                    sizeMm: 14.5,
                    hideCodeText: true,
                  }),
                }}
              />

              <div className="flex-1 min-w-0 max-w-[138mm]">
                <div className="grid grid-cols-3 gap-8 items-start">
                  <div className="text-center min-w-0">
                    <div className="h-11" />
                    <div className="pd-sig-line">
                      <div className="pd-sig-title">Employee Signature</div>
                    </div>
                  </div>
                  <div className="text-center min-w-0">
                    <div className="h-11" />
                    <div className="pd-sig-line">
                      <div className="pd-sig-title">Accountant</div>
                      {school.accountant_name && (
                        <div className="pd-sig-sub">{school.accountant_name}</div>
                      )}
                    </div>
                  </div>
                  <div className="text-center min-w-0">
                    <div className="h-11" />
                    <div className="pd-sig-line">
                      <div className="pd-sig-title">Principal</div>
                      {school.principal_name && (
                        <div className="pd-sig-sub">{school.principal_name}</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div
              dangerouslySetInnerHTML={{
                __html: renderDocFooter({
                  docNo: data.slip_number,
                  website: school.website || undefined,
                }),
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

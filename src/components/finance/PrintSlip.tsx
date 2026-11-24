'use client';

import { SalarySlipData } from '@/types/finance';
import { formatTaka, amountInWords } from '@/lib/finance-utils';
import {
  type SchoolInfo,
  formatInstitutionContactLine,
  formatPaymentMethodLabel,
  renderDocFooter,
  renderQrSvg,
  renderWatermark,
} from '@/lib/print-document-builder';

interface PrintSlipProps {
  data: SalarySlipData;
  className?: string;
}

export default function PrintSlip({ data, className = '' }: PrintSlipProps) {
  const school = (data.school || { name: 'Academic Institution' }) as SchoolInfo;
  const contactLine = formatInstitutionContactLine(school);
  const totalDeductions = (data.deductions || []).reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className={`salary-slip-root [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#CBD5E1] [--p-border:#CBD5E1] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C] ${className}`}>
      <div className="relative pd-page p-4 bg-[var(--p-paper)] border border-[var(--p-border)] max-w-3xl mx-auto text-[var(--p-ink)] leading-normal select-text">
        <div dangerouslySetInnerHTML={{ __html: renderWatermark(school) }} />

        <div className="pd-doc-content">
          {/* Standardized Institutional Letterhead */}
          <div className="pd-header-full">
            <div className="pd-header-center">
              <h1 className="pd-header-school-name">
                {school.name || 'Academic Institution'}
              </h1>
              {school.address && (
                <div className="pd-header-address-line">{school.address}</div>
              )}
              {contactLine && (
                <div className="pd-header-contact-line">{contactLine}</div>
              )}
            </div>
          </div>
          <div className="pd-double-rule" />

        {/* Title */}
        <div className="pd-title-wrap">
          <h2 className="pd-doc-title">Salary Payslip</h2>
          <p className="pd-doc-subtitle">Staff Remuneration & Payroll Settlement Voucher</p>
        </div>

        {/* Metadata Row: Slip No & Pay Period */}
        <div className="pd-meta-row">
          <div>
            <span>Slip No:</span>{' '}
            <strong className="pd-mono">{data.slip_number}</strong>
          </div>
          <div>
            <span>Pay Period:</span>{' '}
            <strong>{data.month_name} {data.year}</strong>
          </div>
        </div>

        {/* Employee Metadata Grid */}
        <div className="pd-info-grid pd-info-grid-3 mb-3 bg-[var(--p-fill)] border border-[var(--p-hair)] p-2.5 rounded-xs">
          <div className="pd-info-item">
            <span className="pd-info-label">Employee Name</span>
            <span className="pd-info-value">{data.staff.name}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Designation / Role</span>
            <span className="pd-info-value">{data.staff.designation || 'Staff'}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Contact Phone</span>
            <span className="pd-info-value pd-num">{data.staff.phone || 'N/A'}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Disbursal Date</span>
            <span className="pd-info-value">{formattedDate}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Payment Method</span>
            <span className="pd-info-value">{formatPaymentMethodLabel(data.payment_method || 'bank')}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Status</span>
            <span className="pd-info-value">
              <span className="pd-status-stamp pd-status-stamp--paid text-[9px] px-1.5 py-0">
                PAID &amp; SETTLED
              </span>
            </span>
          </div>
        </div>

        {/* Salary Breakdown Table */}
        <div className="overflow-x-auto mb-3">
        <table className="pd-table mb-0">
          <thead>
            <tr>
              <th>Salary Breakdown &amp; Description</th>
              <th className="pd-text-right w-36">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="font-bold text-[var(--p-ink)]">Basic Salary</td>
              <td className="pd-text-right pd-num tabular-nums font-bold text-[var(--p-ink)]">{formatTaka(data.basic_salary)}</td>
            </tr>
            {data.allowances && data.allowances.length > 0 && (
              <>
                <tr className="pd-total-row">
                  <td colSpan={2} className="text-[10px] uppercase font-bold tracking-wider text-[var(--p-ink-2)]">
                    Allowances &amp; Benefits
                  </td>
                </tr>
                {data.allowances.map((a, i) => (
                  <tr key={i}>
                    <td className="pl-6 text-[var(--p-ink-2)]">{a.label}</td>
                    <td className="pd-text-right pd-num tabular-nums font-semibold text-[var(--p-ink)]">+{formatTaka(a.amount)}</td>
                  </tr>
                ))}
              </>
            )}
            {data.deductions && data.deductions.length > 0 && (
              <>
                <tr className="pd-total-row">
                  <td colSpan={2} className="text-[10px] uppercase font-bold tracking-wider text-[var(--p-danger)]">
                    Deductions
                  </td>
                </tr>
                {data.deductions.map((d, i) => (
                  <tr key={i}>
                    <td className="pl-6 text-[var(--p-ink-2)]">{d.label}</td>
                    <td className="pd-text-right pd-num tabular-nums font-semibold text-[var(--p-danger)]">-{formatTaka(d.amount)}</td>
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>
        </div>

        {/* Financial Summary */}
        <div className="pd-summary-section">
          <div className="pd-summary-box">
            <div className="pd-summary-row">
              <span>Gross Earnings</span>
              <span className="pd-num">{formatTaka(data.gross_salary)}</span>
            </div>
            {totalDeductions > 0 && (
              <div className="pd-summary-row text-[var(--p-danger)]">
                <span>Total Deductions</span>
                <span className="pd-num">-{formatTaka(totalDeductions)}</span>
              </div>
            )}
            <div className="pd-summary-row pd-amount-paid">
              <span>Net Take-Home Pay</span>
              <span className="pd-num font-extrabold">{formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        {/* Amount in Words */}
        <div className="pd-words-box mb-3">
          <div className="pd-words-label">Net Amount in Words</div>
          <div className="pd-words-text pd-sans">{amountInWords(data.net_salary)}</div>
        </div>

        {/* Signature & Verification Block */}
        <div className="flex justify-between items-end mt-6 pd-sans">
          <div dangerouslySetInnerHTML={{ __html: renderQrSvg(data.slip_number, 'Verify Slip', { sizeMm: 16 }) }} />

          <div className="flex-1 max-w-md ml-6">
            <div className="pd-signatures">
              <div className="pd-sig-block">
                <div className="pd-sig-space" />
                <div className="pd-sig-line">
                  <div className="pd-sig-title">Employee Signature</div>
                </div>
              </div>
              <div className="pd-sig-block">
                <div className="pd-sig-space" />
                <div className="pd-sig-line">
                  <div className="pd-sig-title">Accountant</div>
                </div>
              </div>
              <div className="pd-sig-block">
                <div className="pd-sig-space flex items-end justify-center pb-1">
                  <div className="pd-seal-circle">Official<br />Seal</div>
                </div>
                <div className="pd-sig-line">
                  <div className="pd-sig-title">Head Teacher / Principal</div>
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
              docNo: `Payslip: ${data.slip_number}`,
              website: school.website || 'Official Payroll Disbursal Voucher',
            }),
          }}
        />
        </div>
      </div>
    </div>
  );
}

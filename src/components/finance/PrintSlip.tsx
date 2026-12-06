'use client';

import '@/styles/print-docs.css';
import { SalarySlipData } from '@/types/finance';
import { formatTaka, amountInWords } from '@/lib/finance-utils';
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
  className?: string;
}

export default function PrintSlip({ data, className = '' }: PrintSlipProps) {
  const school = (data.school || {
    name: INSTITUTION_DEFAULTS.name,
    address: INSTITUTION_DEFAULTS.address,
    phone: '',
  }) as SchoolInfo;
  const safeLogoUrl = sanitizeLogoUrl(school.logo_url);
  const contactLine = formatInstitutionContactLine(school);
  const totalDeductions = (data.deductions || []).reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className={`salary-slip-root [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#475569] [--p-border:#475569] [--p-table-border:#334155] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C] ${className}`}>
      <div className="relative pd-minimal-surface bg-[var(--p-paper)] pd-page max-w-3xl mx-auto p-6 text-[var(--p-ink)] leading-normal select-text overflow-hidden">
        <div
          dangerouslySetInnerHTML={{
            __html: renderMinimalGeometricPatternSvg({ variant: 'document', local: true }),
          }}
        />

        <div className="pd-doc-content">
          {/* Standardized Institutional Letterhead */}
          <div className="pd-header-full relative">
            {safeLogoUrl && (
              <div className="pd-header-logo-box absolute left-0 top-1/2 -translate-y-1/2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safeLogoUrl}
                  alt={`${school.name || INSTITUTION_DEFAULTS.name} logo`}
                  className="pd-header-logo"
                />
              </div>
            )}
            <div className={`pd-header-center ${safeLogoUrl ? 'px-20' : ''}`}>
              <div className="pd-header-school-name">
                {school.name || INSTITUTION_DEFAULTS.name}
              </div>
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
        </div>

        {/* Unified Metadata Row */}
        <div className="pd-meta-row">
          <div>
            <strong>SLIP NO:</strong> {data.slip_number}
          </div>
          <div>
            <strong>MONTH &amp; YEAR:</strong> {data.month_name} {data.year}
          </div>
          <div>
            <strong>DISBURSAL DATE:</strong> {formattedDate}
          </div>
          <div>
            <strong>METHOD:</strong> {formatPaymentMethodLabel(data.payment_method || 'bank')}
          </div>
        </div>

        {/* Employee Metadata Strip */}
        <div className="pd-info-grid pd-info-grid-3 pd-minimal-strip mb-3">
          <div className="pd-info-item">
            <span className="pd-info-label">Employee Name</span>
            <span className="pd-info-value">{data.staff.name}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Designation</span>
            <span className="pd-info-value">{data.staff.designation || 'Staff'}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Phone</span>
            <span className="pd-info-value pd-num">{data.staff.phone || 'N/A'}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Payment Method</span>
            <span className="pd-info-value">{formatPaymentMethodLabel(data.payment_method || 'bank')}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Status</span>
            <span className="pd-info-value">PAID</span>
          </div>
        </div>

        {/* Salary Breakdown Table */}
        <div className="overflow-x-auto mb-3">
        <table className="pd-table mb-0">
          <thead>
            <tr>
              <th>Description</th>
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
                    Allowances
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
            {totalDeductions > 0 && (
              <>
                <div className="pd-summary-row">
                  <span>Gross Earnings</span>
                  <span className="pd-num">{formatTaka(data.gross_salary)}</span>
                </div>
                <div className="pd-summary-row text-[var(--p-danger)]">
                  <span>Total Deductions</span>
                  <span className="pd-num">-{formatTaka(totalDeductions)}</span>
                </div>
              </>
            )}
            <div className="pd-summary-row pd-amount-paid">
              <span>Net Pay</span>
              <span className="pd-num font-semibold">{formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        {/* Amount in Words */}
        <div className="pd-words-box mb-3">
          <div className="pd-words-label">Amount in Words</div>
          <div className="pd-words-text pd-sans">{amountInWords(data.net_salary)}</div>
        </div>

        {/* Signature & Verification Block */}
        <div className="flex justify-between items-end mt-6 pd-sans">
          <div dangerouslySetInnerHTML={{ __html: renderQrSvg(data.slip_number, 'Verify Slip', { sizeMm: 16, hideCodeText: true }) }} />

          <div className="flex-1 max-w-md ml-6">
            <div className="grid grid-cols-3 gap-8 items-start">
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
                <div className="pd-sig-space" />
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
              docNo: 'Official Salary Payslip',
              website: school.website || undefined,
            }),
          }}
        />
        </div>
      </div>
    </div>
  );
}

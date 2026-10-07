'use client';

import { SalarySlipData } from '@/types/finance';
import { formatTaka, amountInWords } from '@/lib/finance-utils';
import { renderQrSvg } from '@/lib/print-document-builder';

interface PrintSlipProps {
  data: SalarySlipData;
  className?: string;
}

export default function PrintSlip({ data, className = '' }: PrintSlipProps) {
  const totalDeductions = (data.deductions || []).reduce((acc, curr) => acc + Number(curr.amount || 0), 0);

  const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className={`salary-slip-root ${className}`}>
      <div className="pd-page p-4 bg-white max-w-3xl mx-auto text-zinc-900 leading-normal select-text">
        {/* Full Institutional Letterhead */}
        <div className="pd-header-full">
          <div className="pd-header-logo-box">
            {data.school?.logo_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.school.logo_url}
                alt="School Logo"
                className="pd-header-logo"
              />
            )}
          </div>
          <div className="pd-header-center">
            <h1 className="pd-header-school-name">{data.school?.name || 'Academic Institution'}</h1>
            <p className="pd-header-contact-line">
              {data.school?.address}
              {data.school?.phone ? ` • Tel: ${data.school.phone}` : ''}
              {data.school?.email ? ` • Email: ${data.school.email}` : ''}
            </p>
          </div>
          <div className="pd-header-logo-box" />
        </div>
        <div className="pd-double-rule" />

        {/* Top Metadata Row: Slip No & Pay Period */}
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

        {/* Title */}
        <div className="pd-title-wrap">
          <h2 className="pd-doc-title">Salary Payslip</h2>
          <p className="pd-doc-subtitle">Staff Remuneration & Payroll Settlement Voucher</p>
          <div className="pd-title-accent" />
        </div>

        {/* Employee Metadata Grid */}
        <div className="pd-info-grid pd-info-grid-3 mb-3 bg-zinc-50/70 border border-zinc-200 p-2.5 rounded-xs">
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
            <span className="pd-info-value pd-mono">{data.staff.phone || 'N/A'}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Disbursal Date</span>
            <span className="pd-info-value">{formattedDate}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Payment Method</span>
            <span className="pd-info-value capitalize">{(data.payment_method || 'bank').replace('_', ' ')}</span>
          </div>
          <div className="pd-info-item">
            <span className="pd-info-label">Status</span>
            <span className="pd-info-value font-bold tracking-wide">
              PAID & SETTLED
            </span>
          </div>
        </div>

        {/* Salary Breakdown Table */}
        <table className="pd-table mb-3">
          <thead>
            <tr>
              <th>Salary Breakdown & Description</th>
              <th className="pd-text-right w-36">Amount (BDT)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="font-bold text-zinc-950">Basic Salary</td>
              <td className="pd-text-right pd-mono font-bold text-zinc-950">{formatTaka(data.basic_salary)}</td>
            </tr>
            {data.allowances && data.allowances.length > 0 && (
              <>
                <tr className="pd-total-row">
                  <td colSpan={2} className="text-[10px] uppercase font-bold tracking-wider text-zinc-600">
                    Allowances & Benefits
                  </td>
                </tr>
                {data.allowances.map((a, i) => (
                  <tr key={i}>
                    <td className="pl-6 text-zinc-700">{a.label}</td>
                    <td className="pd-text-right pd-mono font-semibold text-zinc-900">+{formatTaka(a.amount)}</td>
                  </tr>
                ))}
              </>
            )}
            {data.deductions && data.deductions.length > 0 && (
              <>
                <tr className="pd-total-row">
                  <td colSpan={2} className="text-[10px] uppercase font-bold tracking-wider text-red-700">
                    Deductions
                  </td>
                </tr>
                {data.deductions.map((d, i) => (
                  <tr key={i}>
                    <td className="pl-6 text-zinc-700">{d.label}</td>
                    <td className="pd-text-right pd-mono font-semibold text-red-700">-{formatTaka(d.amount)}</td>
                  </tr>
                ))}
              </>
            )}
          </tbody>
        </table>

        {/* Financial Summary */}
        <div className="pd-summary-section">
          <div className="pd-summary-box">
            <div className="pd-summary-row">
              <span>Gross Earnings</span>
              <span className="pd-mono">{formatTaka(data.gross_salary)}</span>
            </div>
            {totalDeductions > 0 && (
              <div className="pd-summary-row text-red-700">
                <span>Total Deductions</span>
                <span className="pd-mono">-{formatTaka(totalDeductions)}</span>
              </div>
            )}
            <div className="pd-summary-row pd-amount-paid">
              <span>Net Take-Home Pay</span>
              <span className="pd-mono font-extrabold">{formatTaka(data.net_salary)}</span>
            </div>
          </div>
        </div>

        {/* Amount in Words */}
        <div className="pd-words-box mb-3">
          <div className="pd-words-label">Net Amount in Words</div>
          <div className="pd-words-text pd-mono">{amountInWords(data.net_salary)}</div>
        </div>

        {/* Signature & Verification Block */}
        <div className="flex justify-between items-end mt-6 pd-sans">
          <div dangerouslySetInnerHTML={{ __html: renderQrSvg(data.slip_number, 'Verify Slip') }} />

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
                <div className="pd-sig-space" />
                <div className="pd-sig-line">
                  <div className="pd-sig-title">Principal</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

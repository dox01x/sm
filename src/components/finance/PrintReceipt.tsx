'use client';

import '@/styles/print-docs.css';
import { TuitionReceiptData } from '@/types/finance';
import { formatCurrency, formatTaka, amountInWords } from '@/lib/finance-utils';
import { sanitizeLogoUrl } from '@/lib/utils';
import { INSTITUTION_DEFAULTS } from '@/config/terminology';
import { Scissors } from 'lucide-react';
import {
  type SchoolInfo,
  formatFeeItemLabel,
  formatInstitutionContactLine,
  formatPaymentMethodLabel,
  renderDocFooter,
  renderMinimalGeometricPatternSvg,
  renderQrSvg,
} from '@/lib/print-document-builder';

interface PrintReceiptProps {
  data: TuitionReceiptData;
  format?: 'standard' | 'dual' | 'pos';
  copyLabel?: string;
  className?: string;
}

export default function PrintReceipt({
  data,
  format = 'standard',
  copyLabel,
  className = '',
}: PrintReceiptProps) {
  const school = (data.school || {
    name: INSTITUTION_DEFAULTS.name,
    address: INSTITUTION_DEFAULTS.address,
    phone: '',
  }) as SchoolInfo;
  const rawSafeLogo = sanitizeLogoUrl(school.logo_url);
  const safeLogoUrl = rawSafeLogo && !rawSafeLogo.startsWith('/\\') ? rawSafeLogo : null;
  const contactLine = formatInstitutionContactLine(school);
  const fineAmt = Number(data.fine || 0);
  const discountAmt = Number(data.discount || 0);
  const netPayable = Number(data.amount_due) + fineAmt - discountAmt;
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === 'void' || data.status === 'refunded';
  const hasAdjustments = fineAmt > 0 || discountAmt > 0;

  const statusText = isVoid ? 'VOIDED' : isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'DUE';

  const feeItems =
    data.fee_details && data.fee_details.length > 0
      ? data.fee_details
      : [
          {
            type: data.fee_type || 'tuition',
            amount: data.amount_due,
            month: undefined,
            year: data.year,
          },
        ];

  const formattedDate = data.payment_date
    ? new Date(data.payment_date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—';

  const renderTotalsRows = () => (
    <div className="pd-inv-totals-cell">
      {hasAdjustments && (
        <div className="pd-inv-total-row">
          <span>Subtotal</span>
          <span className="pd-num tabular-nums">{formatTaka(data.amount_due)}</span>
        </div>
      )}
      {fineAmt > 0 && (
        <div className="pd-inv-total-row">
          <span>Late Fine</span>
          <span className="pd-num tabular-nums">+{formatTaka(fineAmt)}</span>
        </div>
      )}
      {discountAmt > 0 && (
        <div className="pd-inv-total-row">
          <span>Discount</span>
          <span className="pd-num tabular-nums">-{formatTaka(discountAmt)}</span>
        </div>
      )}
      {(hasAdjustments || remainingDue > 0) && (
        <div className="pd-inv-total-row text-[var(--p-ink)]" data-emphasis="true">
          <span>{hasAdjustments ? 'Net Payable' : 'Total Payable'}</span>
          <span className="pd-num tabular-nums">{formatTaka(netPayable)}</span>
        </div>
      )}
      <div className="pd-inv-total-row pd-inv-total-row--paid" data-emphasis="true">
        <span>{hasAdjustments || remainingDue > 0 ? 'Amount Paid' : 'Total Paid'}</span>
        <span className="pd-num tabular-nums">{formatTaka(amountPaid)}</span>
      </div>
      {remainingDue > 0 && (
        <div className="pd-inv-total-row pd-inv-total-row--due" data-emphasis="true">
          <span>Remaining Due</span>
          <span className="pd-num tabular-nums">{formatTaka(remainingDue)}</span>
        </div>
      )}
    </div>
  );

  const renderPosThermalReceipt = () => (
    <div className="relative pd-minimal-surface bg-[var(--p-paper)] mx-auto w-full max-w-[308px] p-4 text-[var(--p-ink)] border border-[var(--p-border)]/40 rounded-sm shadow-xs font-sans text-xs leading-snug select-text tabular-nums overflow-hidden">
      <div
        dangerouslySetInnerHTML={{
          __html: renderMinimalGeometricPatternSvg({ variant: 'pos', local: true }),
        }}
      />
      <div className="pd-doc-content">
        <div className="text-center border-b border-[var(--p-rule)] pb-2.5 mb-2.5">
          {safeLogoUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={safeLogoUrl}
              alt={`${school.name || INSTITUTION_DEFAULTS.name} logo`}
              className="h-9 w-9 object-contain mx-auto mb-1"
            />
          )}
          <h2 className="text-sm font-bold uppercase text-[var(--p-ink)] leading-tight">
            {school.name || INSTITUTION_DEFAULTS.name}
          </h2>
          {school.address && (
            <p className="text-[10px] text-[var(--p-ink-3)] mt-0.5">{school.address}</p>
          )}
          {contactLine && (
            <p className="text-[10px] text-[var(--p-ink-3)] mt-0.5">{contactLine}</p>
          )}
          <div data-heading="true" className="mt-1.5 text-[11px] uppercase tracking-wider text-[var(--p-ink)]">
            Money Receipt ({statusText})
          </div>
        </div>

        <div className="space-y-1 text-[11px] border-b border-dashed border-[var(--p-hair)] pb-2 mb-2">
          <div className="flex justify-between items-start gap-2">
            <span className="text-[var(--p-ink-2)] shrink-0">Receipt No</span>
            <strong className="font-mono tabular-nums text-[var(--p-ink)] text-right">
              {data.receipt_number}
            </strong>
          </div>
          <div className="flex justify-between items-start gap-2">
            <span className="text-[var(--p-ink-2)] shrink-0">Date</span>
            <span className="font-sans tabular-nums text-right">{formattedDate}</span>
          </div>
          <div className="flex justify-between items-start gap-2">
            <span className="text-[var(--p-ink-2)] shrink-0">Student</span>
            <strong className="text-right truncate">{data.student.name}</strong>
          </div>
          <div className="flex justify-between items-start gap-2">
            <span className="text-[var(--p-ink-2)] shrink-0">Class &amp; Roll</span>
            <span className="text-right">
              {data.student.class_name}
              {data.student.section ? ` (${data.student.section})` : ''} •{' '}
              <strong className="font-sans tabular-nums">{data.student.roll || '—'}</strong>
            </span>
          </div>
          {data.student.student_id && (
            <div className="flex justify-between items-start gap-2">
              <span className="text-[var(--p-ink-2)] shrink-0">Student ID</span>
              <span className="font-mono tabular-nums text-right">{data.student.student_id}</span>
            </div>
          )}
          <div className="flex justify-between items-start gap-2">
            <span className="text-[var(--p-ink-2)] shrink-0">Method</span>
            <span className="text-right">{formatPaymentMethodLabel(data.payment_method)}</span>
          </div>
        </div>

        <div className="overflow-x-auto mb-2">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--p-rule)] text-[var(--p-ink-2)]">
                <th className="text-left py-1 font-semibold uppercase text-[10px]">Particulars</th>
                <th className="text-right py-1 font-semibold uppercase text-[10px] whitespace-nowrap">
                  Amount (BDT)
                </th>
              </tr>
            </thead>
            <tbody>
              {feeItems.map((item, idx) => {
                const { title, subtitle } = formatFeeItemLabel(item, {
                  month_name: data.month_name,
                  year: data.year,
                });
                return (
                  <tr
                    key={idx}
                    className="border-b border-dotted border-[var(--p-hair)]/60 last:border-b-0"
                  >
                    <td className="py-1.5 pr-2 align-top">
                      <div className="font-semibold text-[var(--p-ink)]">{title}</div>
                      {subtitle && (
                        <div className="text-[10px] text-[var(--p-ink-3)]">{subtitle}</div>
                      )}
                    </td>
                    <td className="py-1.5 text-right font-sans tabular-nums font-semibold whitespace-nowrap align-top">
                      {formatCurrency(item.amount, false)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-dashed border-[var(--p-rule)] pt-2 space-y-1 text-[11px]">
          {hasAdjustments && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--p-ink-2)] shrink-0">Subtotal</span>
              <span className="font-sans tabular-nums text-right shrink-0">
                {formatTaka(data.amount_due)}
              </span>
            </div>
          )}
          {fineAmt > 0 && (
            <div className="flex justify-between gap-2">
              <span className="text-[var(--p-ink-2)] shrink-0">Late Fine</span>
              <span className="font-sans tabular-nums text-right shrink-0">
                +{formatTaka(fineAmt)}
              </span>
            </div>
          )}
          {discountAmt > 0 && (
            <div className="flex justify-between gap-2 text-[var(--p-ink-2)]">
              <span className="shrink-0">Discount</span>
              <span className="font-sans tabular-nums text-right shrink-0">
                -{formatTaka(discountAmt)}
              </span>
            </div>
          )}
          {(hasAdjustments || remainingDue > 0) && (
            <div className="flex justify-between gap-2 font-semibold border-t border-dotted border-[var(--p-hair)] pt-1">
              <span className="shrink-0">{hasAdjustments ? 'Net Payable' : 'Total Payable'}</span>
              <span className="font-sans tabular-nums text-right shrink-0">
                {formatTaka(netPayable)}
              </span>
            </div>
          )}
          <div className="flex justify-between items-baseline gap-2 font-bold text-[13px] py-1.5 mt-1 border-y border-[var(--p-rule)] text-[var(--p-ink)]">
            <span className="shrink-0">
              {hasAdjustments || remainingDue > 0 ? 'AMOUNT PAID' : 'TOTAL PAID'}
            </span>
            <span className="font-sans tabular-nums text-right shrink-0">
              {formatTaka(amountPaid)}
            </span>
          </div>
          {remainingDue > 0 && (
            <div className="flex justify-between gap-2 font-semibold text-[var(--p-danger)] pt-0.5">
              <span className="shrink-0">Remaining Due</span>
              <span className="font-sans tabular-nums text-right shrink-0">
                {formatTaka(remainingDue)}
              </span>
            </div>
          )}
        </div>

        <div className="mt-2 pt-1.5 text-[10px] text-[var(--p-ink-2)] leading-snug">
          <strong>In Words:</strong> {amountInWords(amountPaid)}
        </div>

        {data.note && (
          <div className="mt-1 text-[10px] text-[var(--p-ink-2)]">
            <strong>Remarks:</strong> {data.note}
          </div>
        )}

        <div className="mt-3 pt-2.5 border-t border-dashed border-[var(--p-hair)] flex flex-col items-center">
          <div
            dangerouslySetInnerHTML={{
              __html: renderQrSvg(data.receipt_number, '', {
                sizeMm: 14,
                hideCodeText: true,
              }),
            }}
          />
        </div>
      </div>
    </div>
  );

  const renderSingleReceipt = (label?: string, isCompactDual = false) => {
    const isDangerStatus = isVoid || remainingDue > 0;

    return (
      <div
        className={
          isCompactDual
            ? 'relative pd-minimal-surface bg-[var(--p-paper)] pd-receipt-compact pd-inv-sheet pd-inv-sheet--compact text-[var(--p-ink)] leading-normal select-text overflow-hidden'
            : 'relative pd-minimal-surface bg-[var(--p-paper)] pd-page pd-inv-sheet p-6 text-[var(--p-ink)] leading-normal select-text overflow-hidden border border-[var(--p-border)]/25 rounded-sm shadow-xs'
        }
      >
        <div
          dangerouslySetInnerHTML={{
            __html: renderMinimalGeometricPatternSvg({
              variant: isCompactDual ? 'compact' : 'document',
              local: true,
            }),
          }}
        />

        <div className="pd-doc-content">
          {/* Institutional Letterhead */}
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
          <div className={`pd-title-wrap ${isCompactDual ? '!mt-0.5 !mb-1.5' : '!mt-1 !mb-3'}`}>
            <span data-heading="true" className={`${isCompactDual ? 'text-[10pt]' : 'text-[11.5pt]'} uppercase tracking-wide text-[var(--p-ink)]`}>
              Money Receipt
            </span>
          </div>

          {/* Clean Borderless Metadata Row */}
          <div className={`pd-meta-row ${isCompactDual ? '!text-[7.8pt] !mb-1.5' : '!mb-2.5'}`}>
            <div>
              <strong>RECEIPT NO:</strong>{' '}
              <span className="pd-mono">{data.receipt_number}</span>
            </div>
            {label ? (
              <div>
                <strong>COPY:</strong> {label}
              </div>
            ) : null}
          </div>

          {/* Result-Card-Style Aligned Student Bio Table */}
          <div className="pd-inv-bio-card">
            <table className="pd-inv-bio-table">
              <tbody>
                <tr>
                  <td className="pd-inv-bio-label">Student Name</td>
                  <td
                    colSpan={3}
                    className="pd-inv-bio-val pd-inv-bio-name"
                    data-emphasis="true"
                  >
                    : {data.student.name}
                  </td>
                </tr>
                <tr>
                  <td className="pd-inv-bio-label">Class</td>
                  <td className="pd-inv-bio-val" data-emphasis="true">
                    : {data.student.class_name || '—'}
                  </td>
                  <td className="pd-inv-bio-label">Roll No.</td>
                  <td
                    className="pd-inv-bio-val pd-inv-bio-val--nowrap pd-num tabular-nums"
                    data-emphasis="true"
                  >
                    : {data.student.roll || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="pd-inv-bio-label">Section</td>
                  <td className="pd-inv-bio-val" data-emphasis="true">
                    : {data.student.section || '—'}
                  </td>
                  <td className="pd-inv-bio-label">Student ID</td>
                  <td
                    className="pd-inv-bio-val pd-inv-bio-val--nowrap pd-mono"
                    data-emphasis="true"
                  >
                    : {data.student.student_id || '—'}
                  </td>
                </tr>
                <tr>
                  <td className="pd-inv-bio-label">Session</td>
                  <td className="pd-inv-bio-val pd-num tabular-nums" data-emphasis="true">
                    : {data.year || new Date().getFullYear()}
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
                    : {formatPaymentMethodLabel(data.payment_method)}
                  </td>
                  <td className="pd-inv-bio-label">Status</td>
                  <td className="pd-inv-bio-val pd-inv-bio-val--nowrap" data-emphasis="true">
                    :{' '}
                    <span className={isDangerStatus ? 'text-[var(--p-danger)]' : ''}>
                      {statusText}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 4-Column Itemized Fee Table with Dedicated Period Column */}
          <div className="overflow-x-auto">
            <table className="pd-inv-table">
              <thead>
                <tr>
                  <th className="pd-text-center w-8">#</th>
                  <th>Particulars</th>
                  <th className="w-[34%]">Details</th>
                  <th className="pd-text-right w-32">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody>
                {feeItems.map((item, idx) => {
                  const { title, subtitle } = formatFeeItemLabel(item, {
                    month_name: data.month_name,
                    year: data.year,
                  });
                  return (
                    <tr key={idx}>
                      <td className="pd-text-center pd-num tabular-nums font-normal text-[var(--p-ink-3)]">
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td data-emphasis="true" className="text-[var(--p-ink)]">
                        {title}
                      </td>
                      <td className="text-[var(--p-ink-2)]">{subtitle || '—'}</td>
                      <td
                        data-emphasis="true"
                        className="pd-text-right pd-num tabular-nums text-[var(--p-ink)] whitespace-nowrap"
                      >
                        {formatCurrency(item.amount, false)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Flush Docked Footer Grid: Amount in Words + Totals */}
          <div className="pd-inv-footer-grid">
            <div className="pd-inv-words-cell">
              <div
                className={`${isCompactDual ? 'text-[10px]' : 'text-[11.5px]'} text-[var(--p-ink-2)] leading-snug`}
              >
                <span>In Words: </span>
                <span data-emphasis="true" className="text-[var(--p-ink)]">
                  {amountInWords(amountPaid)}
                </span>
              </div>
              {data.note && (
                <div className="text-[10px] text-[var(--p-ink-3)] leading-snug">
                  <span>Remarks: </span>
                  {data.note}
                </div>
              )}
            </div>
            {renderTotalsRows()}
          </div>

          {/* Baseline-Aligned QR & Signatures */}
          <div className="pd-inv-auth-row pd-sans">
            <div
              className="shrink-0"
              dangerouslySetInnerHTML={{
                __html: renderQrSvg(data.receipt_number, '', {
                  sizeMm: isCompactDual ? 12 : 14.5,
                  hideCodeText: true,
                }),
              }}
            />

            <div className="flex-1 min-w-0 max-w-[120mm]">
              <div
                className={`grid grid-cols-2 ${isCompactDual ? 'gap-8' : 'gap-12 sm:gap-16'} items-start`}
              >
                <div className="text-center min-w-0">
                  <div className={isCompactDual ? 'h-8' : 'h-11'} />
                  <div className="pd-sig-line">
                    <div className="pd-sig-title">Accountant</div>
                    {school.accountant_name && (
                      <div className="pd-sig-sub">{school.accountant_name}</div>
                    )}
                  </div>
                </div>
                <div className="text-center min-w-0">
                  <div className={isCompactDual ? 'h-8' : 'h-11'} />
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
                docNo: data.receipt_number,
                website: school.website || undefined,
                hidePageText: isCompactDual,
              }),
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      className={`receipt-root [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#475569] [--p-border:#475569] [--p-table-border:#334155] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C] ${className}`}
    >
      {format === 'pos' ? (
        <div className="p-3 bg-[var(--surface-sunken)] rounded-md">
          {renderPosThermalReceipt()}
        </div>
      ) : format === 'dual' ? (
        <div className="flex flex-col gap-3.5 p-2 bg-[var(--p-paper)]">
          <div>{renderSingleReceipt('STUDENT COPY', true)}</div>
          <div className="pd-cut-divider my-0">
            <div className="pd-cut-line" />
            <div className="pd-cut-badge">
              <Scissors size={12} className="text-[var(--p-ink-3)]" />
              <span>Cut Along Line</span>
            </div>
          </div>
          <div>{renderSingleReceipt('OFFICE COPY', true)}</div>
        </div>
      ) : (
        <div className="p-2 sm:p-3 max-w-3xl mx-auto">
          {renderSingleReceipt(copyLabel, false)}
        </div>
      )}
    </div>
  );
}

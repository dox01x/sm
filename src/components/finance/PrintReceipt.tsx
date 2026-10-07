'use client';

import { TuitionReceiptData } from '@/types/finance';
import { formatTaka, getMonthName, amountInWords } from '@/lib/finance-utils';
import { Scissors } from 'lucide-react';
import { renderQrSvg } from '@/lib/print-document-builder';

interface PrintReceiptProps {
  data: TuitionReceiptData;
  format?: 'standard' | 'dual' | 'pos';
  copyLabel?: string;
  className?: string;
}

export default function PrintReceipt({ data, format = 'standard', copyLabel, className = '' }: PrintReceiptProps) {
  const netPayable = Number(data.amount_due) + Number(data.fine || 0) - Number(data.discount || 0);
  const amountPaid = Number(data.amount_paid);
  const remainingDue = Math.max(0, netPayable - amountPaid);
  const isPaid = remainingDue <= 0;
  const isPartial = remainingDue > 0 && amountPaid > 0;
  const isVoid = data.status === 'void';

  const statusText = isVoid ? 'VOIDED' : isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'DUE';

  // Normalize fee details
  const feeItems = (data.fee_details && data.fee_details.length > 0)
    ? data.fee_details
    : [{
        type: data.fee_type || 'tuition',
        amount: data.amount_due,
        month: undefined,
        year: data.year
      }];

  const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const renderSingleReceipt = (label?: string) => (
    <div className="pd-page p-4 bg-white text-zinc-900 leading-normal select-text">
      {/* Compact Institutional Header (Centered) */}
      <div className="pd-header-compact pd-header-centered relative">
        <div className="pd-header-compact-left flex items-center justify-center gap-3 w-full">
          {data.school?.logo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={data.school.logo_url}
              alt="School Logo"
              className="pd-header-compact-logo"
            />
          )}
          <div className="pd-header-compact-info text-left">
            <h2>{data.school?.name || 'Academic Institution'}</h2>
            <p>
              {data.school?.address}
              {data.school?.phone ? ` • Tel: ${data.school.phone}` : ''}
            </p>
          </div>
        </div>
        {label && (
          <div className="absolute right-0 top-0 pd-sans text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 border border-zinc-400 rounded-xs">
            {label}
          </div>
        )}
      </div>

      {/* Title & Metadata Row */}
      <div className="flex justify-between items-center mb-3 text-xs pd-sans">
        <div>
          <span className="font-serif text-sm font-bold uppercase tracking-wide text-zinc-900">
            Money Receipt
          </span>
        </div>
        <div className="text-right text-zinc-700">
          <span>Receipt No:</span>{' '}
          <span className="pd-mono font-bold text-zinc-950">{data.receipt_number}</span>
          <span className="mx-2 text-zinc-400">•</span>
          <span>Date:</span>{' '}
          <span className="font-semibold text-zinc-900">{formattedDate}</span>
        </div>
      </div>

      {/* Student & Academic Metadata Grid */}
      <div className="pd-info-grid pd-info-grid-3 mb-3 bg-zinc-50/70 border border-zinc-200 p-2.5 rounded-xs">
        <div className="pd-info-item">
          <span className="pd-info-label">Student Name</span>
          <span className="pd-info-value">{data.student.name}</span>
        </div>
        <div className="pd-info-item">
          <span className="pd-info-label">Class & Section</span>
          <span className="pd-info-value">
            {data.student.class_name}{data.student.section ? ` (${data.student.section})` : ''}
          </span>
        </div>
        <div className="pd-info-item">
          <span className="pd-info-label">Roll / ID</span>
          <span className="pd-info-value pd-mono">{data.student.roll || 'N/A'}</span>
        </div>
        <div className="pd-info-item">
          <span className="pd-info-label">Academic Year</span>
          <span className="pd-info-value pd-mono">{data.year || new Date().getFullYear()}</span>
        </div>
        <div className="pd-info-item">
          <span className="pd-info-label">Payment Method</span>
          <span className="pd-info-value capitalize">{(data.payment_method || 'cash').replace('_', ' ')}</span>
        </div>
        <div className="pd-info-item">
          <span className="pd-info-label">Status</span>
          <span className="pd-info-value font-bold tracking-wide">
            {statusText}
          </span>
        </div>
      </div>

      {/* Fee Breakdown Table */}
      <table className="pd-table mb-3">
        <thead>
          <tr>
            <th className="pd-text-center w-8">#</th>
            <th>Description</th>
            <th className="pd-text-right w-36">Amount (BDT)</th>
          </tr>
        </thead>
        <tbody>
          {feeItems.map((item, idx) => {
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

            return (
              <tr key={idx}>
                <td className="pd-text-center pd-mono text-zinc-500">{idx + 1}</td>
                <td>
                  <div className="font-semibold text-zinc-950">{title}</div>
                  {subtitle && <div className="text-[10px] text-zinc-500 mt-0.5">{subtitle}</div>}
                </td>
                <td className="pd-text-right pd-mono font-bold text-zinc-950">
                  {formatTaka(item.amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Financial Summary */}
      <div className="pd-summary-section">
        <div className="pd-summary-box">
          <div className="pd-summary-row">
            <span>Subtotal</span>
            <span className="pd-mono">{formatTaka(data.amount_due)}</span>
          </div>
          {Number(data.fine) > 0 && (
            <div className="pd-summary-row">
              <span>Late Fine</span>
              <span className="pd-mono">+{formatTaka(data.fine)}</span>
            </div>
          )}
          {Number(data.discount) > 0 && (
            <div className="pd-summary-row text-emerald-800 font-medium">
              <span>Discount / Concession</span>
              <span className="pd-mono font-bold">-{formatTaka(data.discount)}</span>
            </div>
          )}
          <div className="pd-summary-row pd-net-payable">
            <span>Net Payable</span>
            <span className="pd-mono font-bold">{formatTaka(netPayable)}</span>
          </div>
          <div className="pd-summary-row pd-amount-paid">
            <span>Amount Paid</span>
            <span className="pd-mono font-extrabold">{formatTaka(amountPaid)}</span>
          </div>
          {remainingDue > 0 && (
            <div className="pd-summary-row pd-remaining-due">
              <span>Remaining Due</span>
              <span className="pd-mono">{formatTaka(remainingDue)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Amount in Words */}
      <div className="pd-words-box mb-3">
        <div className="pd-words-label">Amount in Words</div>
        <div className="pd-words-text pd-mono">{amountInWords(amountPaid)}</div>
      </div>

      {/* Remarks / Note */}
      {data.note && (
        <div className="text-[11px] text-zinc-600 mb-3 pl-2.5 border-l-2 border-zinc-300">
          <strong className="text-zinc-800">Remarks:</strong> {data.note}
        </div>
      )}

      {/* Signature Row & Security QR */}
      <div className="flex justify-between items-end mt-6 pd-sans">
        <div dangerouslySetInnerHTML={{ __html: renderQrSvg(data.receipt_number, 'Verify Online') }} />

        <div className="flex-1 max-w-md ml-6">
          <div className="pd-signatures">
            <div className="pd-sig-block">
              <div className="pd-sig-space" />
              <div className="pd-sig-line">
                <div className="pd-sig-title">Received By</div>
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
  );

  return (
    <div className={`receipt-root ${className}`}>
      {format === 'dual' ? (
        <div className="flex flex-col gap-5 bg-white p-2">
          <div>
            {renderSingleReceipt('Student Copy')}
          </div>
          <div className="pd-cut-divider my-2">
            <div className="pd-cut-line" />
            <div className="pd-cut-badge">
              <Scissors size={12} className="text-zinc-500" />
              <span>Cut Along Perforation Line</span>
            </div>
          </div>
          <div>
            {renderSingleReceipt('Office Copy')}
          </div>
        </div>
      ) : (
        <div className="p-3 bg-white max-w-3xl mx-auto">
          {renderSingleReceipt(copyLabel)}
        </div>
      )}
    </div>
  );
}

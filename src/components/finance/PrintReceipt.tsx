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

export default function PrintReceipt({ data, format = 'standard', copyLabel, className = '' }: PrintReceiptProps) {
    const school = (data.school || {
        name: INSTITUTION_DEFAULTS.name,
        address: INSTITUTION_DEFAULTS.address,
        phone: '',
    }) as SchoolInfo;
    const rawSafeLogo = sanitizeLogoUrl(school.logo_url);
    const safeLogoUrl = rawSafeLogo && !rawSafeLogo.startsWith('/\\') ? rawSafeLogo : null;
    const contactLine = formatInstitutionContactLine(school);
    const netPayable = Number(data.amount_due) + Number(data.fine || 0) - Number(data.discount || 0);
    const amountPaid = Number(data.amount_paid);
    const remainingDue = Math.max(0, netPayable - amountPaid);
    const isPaid = remainingDue <= 0;
    const isPartial = remainingDue > 0 && amountPaid > 0;
    const isVoid = data.status === 'void';

    const statusText = isVoid ? 'VOIDED' : isPaid ? 'PAID' : isPartial ? 'PARTIAL' : 'DUE';
    const stampClass = isVoid
        ? 'pd-status-stamp--void'
        : isPaid
            ? 'pd-status-stamp--paid'
            : isPartial
                ? 'pd-status-stamp--partial'
                : 'pd-status-stamp--due';

    // Normalize fee details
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

    const formattedDate = new Date(data.payment_date).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

    const hasAdjustmentOrBalance =
        Number(data.fine || 0) > 0 || Number(data.discount || 0) > 0 || remainingDue > 0;

    const renderSummaryBox = (compact = false) => (
        <div className={compact ? 'pd-summary-box w-[66mm] p-1.5 text-[8pt]' : 'pd-summary-box'}>
            {hasAdjustmentOrBalance && (
                <div className="pd-summary-row">
                    <span>Subtotal</span>
                    <span className="pd-num tabular-nums">{formatTaka(data.amount_due)}</span>
                </div>
            )}
            {Number(data.fine) > 0 && (
                <div className="pd-summary-row">
                    <span>Late Fine</span>
                    <span className="pd-num tabular-nums">+{formatTaka(data.fine)}</span>
                </div>
            )}
            {Number(data.discount) > 0 && (
                <div className="pd-summary-row text-[#157A4A]" data-emphasis="true">
                    <span>Discount</span>
                    <span className="pd-num tabular-nums">-{formatTaka(data.discount)}</span>
                </div>
            )}
            {hasAdjustmentOrBalance && (
                <div className="pd-summary-row pd-net-payable">
                    <span>Net Payable</span>
                    <span className="pd-num tabular-nums font-bold">{formatTaka(netPayable)}</span>
                </div>
            )}
            <div className="pd-summary-row pd-amount-paid">
                <span>{hasAdjustmentOrBalance ? 'Amount Paid' : 'Total Paid'}</span>
                <span className="pd-num tabular-nums font-semibold">{formatTaka(amountPaid)}</span>
            </div>
            {remainingDue > 0 && (
                <div className="pd-summary-row pd-remaining-due">
                    <span>Remaining Due</span>
                    <span className="pd-num tabular-nums">{formatTaka(remainingDue)}</span>
                </div>
            )}
        </div>
    );

    const renderPosThermalReceipt = () => (
        <div className="relative pd-minimal-surface bg-[var(--p-paper)] mx-auto w-full max-w-[304px] p-4 text-[var(--p-ink)] shadow-xs font-sans text-xs leading-snug select-text tabular-nums overflow-hidden">
            <div
                dangerouslySetInnerHTML={{
                    __html: renderMinimalGeometricPatternSvg({ variant: 'pos', local: true }),
                }}
            />
            <div className="pd-doc-content">
                <div className="text-center border-b border-dashed border-[var(--p-rule)] pb-2.5 mb-2.5">
                    {safeLogoUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                            src={safeLogoUrl}
                            alt={`${school.name || INSTITUTION_DEFAULTS.name} logo`}
                            className="h-9 w-9 object-contain mx-auto mb-1"
                        />
                    )}
                    <h2 className="text-base font-bold text-[var(--p-ink)] leading-tight">
                        {school.name || INSTITUTION_DEFAULTS.name}
                    </h2>
                    {school.address && <p className="text-[10px] text-[var(--p-ink-3)] mt-0.5">{school.address}</p>}
                    {contactLine && <p className="text-[10px] text-[var(--p-ink-3)] mt-0.5">{contactLine}</p>}
                    <div data-heading="true" className="mt-1.5 text-[11px] uppercase tracking-wider text-[var(--p-ink)]">
                        Fee Receipt ({statusText})
                    </div>
                </div>

                <div className="space-y-1 text-[11px] border-b border-dashed border-[var(--p-ink-2)] pb-2 mb-2">
                    <div className="flex justify-between items-start gap-2">
                        <span className="text-[var(--p-ink-2)] shrink-0">Receipt No:</span>
                        <strong className="font-mono tabular-nums text-[var(--p-ink)] text-right">{data.receipt_number}</strong>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                        <span className="text-[var(--p-ink-2)] shrink-0">Date:</span>
                        <span className="font-sans tabular-nums text-right">{formattedDate}</span>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                        <span className="text-[var(--p-ink-2)] shrink-0">Student:</span>
                        <strong className="text-right truncate">{data.student.name}</strong>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                        <span className="text-[var(--p-ink-2)] shrink-0">Class & Roll:</span>
                        <span className="text-right">
                            {data.student.class_name}
                            {data.student.section ? ` (${data.student.section})` : ''} •{' '}
                            <strong className="font-sans tabular-nums">{data.student.roll || '—'}</strong>
                        </span>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                        <span className="text-[var(--p-ink-2)] shrink-0">Method:</span>
                        <span className="text-right">{formatPaymentMethodLabel(data.payment_method)}</span>
                    </div>
                </div>

                <div className="overflow-x-auto mb-2">
                    <table className="w-full text-[11px] border-collapse">
                        <thead>
                            <tr className="border-b border-[var(--p-rule)] text-[var(--p-ink-2)]">
                                <th className="text-left py-1 font-bold uppercase text-[10px]">Particulars</th>
                                <th className="text-right py-1 font-bold uppercase text-[10px] whitespace-nowrap">Amount (BDT)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {feeItems.map((item, idx) => {
                                const { title, subtitle } = formatFeeItemLabel(item, {
                                    month_name: data.month_name,
                                    year: data.year,
                                });
                                return (
                                    <tr key={idx} className="border-b border-dotted border-[var(--p-hair)] last:border-b-0">
                                        <td className="py-1 pr-2 align-top">
                                            <div className="font-semibold text-[var(--p-ink)]">{title}</div>
                                            {subtitle && <div className="text-[10px] text-[var(--p-ink-3)]">{subtitle}</div>}
                                        </td>
                                        <td className="py-1 text-right font-sans tabular-nums font-semibold whitespace-nowrap align-top">
                                            {formatCurrency(item.amount, false)}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                <div className="border-t border-dashed border-[var(--p-ink-2)] pt-2 space-y-1 text-[11px]">
                    {hasAdjustmentOrBalance && (
                        <div className="flex justify-between gap-2">
                            <span className="text-[var(--p-ink-2)] shrink-0">Subtotal:</span>
                            <span className="font-sans tabular-nums text-right shrink-0">{formatTaka(data.amount_due)}</span>
                        </div>
                    )}
                    {Number(data.fine) > 0 && (
                        <div className="flex justify-between gap-2">
                            <span className="text-[var(--p-ink-2)] shrink-0">Late Fine:</span>
                            <span className="font-sans tabular-nums text-right shrink-0">+{formatTaka(data.fine)}</span>
                        </div>
                    )}
                    {Number(data.discount) > 0 && (
                        <div className="flex justify-between gap-2 text-[var(--p-accent)]">
                            <span className="shrink-0">Discount:</span>
                            <span className="font-sans tabular-nums text-right shrink-0">-{formatTaka(data.discount)}</span>
                        </div>
                    )}
                    {hasAdjustmentOrBalance && (
                        <div className="flex justify-between gap-2 font-bold border-t border-dotted border-[var(--p-hair)] pt-1">
                            <span className="shrink-0">Net Payable:</span>
                            <span className="font-sans tabular-nums text-right shrink-0">{formatTaka(netPayable)}</span>
                        </div>
                    )}
                    <div className="flex justify-between gap-2 font-semibold text-[13px] pt-0.5 text-[var(--p-ink)]">
                        <span className="shrink-0">{hasAdjustmentOrBalance ? 'AMOUNT PAID:' : 'TOTAL PAID:'}</span>
                        <span className="font-sans tabular-nums text-right shrink-0">{formatTaka(amountPaid)}</span>
                    </div>
                    {remainingDue > 0 && (
                        <div className="flex justify-between gap-2 font-bold text-[var(--p-danger)]">
                            <span className="shrink-0">Remaining Due:</span>
                            <span className="font-sans tabular-nums text-right shrink-0">{formatTaka(remainingDue)}</span>
                        </div>
                    )}
                </div>

                <div className="mt-2 pt-1.5 border-t border-dotted border-[var(--p-hair)] text-[10px] text-[var(--p-ink-2)]">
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
                            __html: renderQrSvg(data.receipt_number, 'Verify', { sizeMm: 16, hideCodeText: true }),
                        }}
                    />
                </div>
            </div>
        </div>
    );

    const renderSingleReceipt = (label?: string, isCompactDual = false) => {
        return (
            <div
                className={
                    isCompactDual
                        ? 'relative pd-minimal-surface bg-[var(--p-paper)] pd-receipt-compact text-[var(--p-ink)] leading-normal select-text overflow-hidden'
                        : 'relative pd-minimal-surface bg-[var(--p-paper)] pd-page p-6 text-[var(--p-ink)] leading-normal select-text overflow-hidden'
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
                    {/* Standardized Institutional Header (Centered) */}
                    <div className="pd-header-compact pd-header-centered relative">
                        {safeLogoUrl && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                                src={safeLogoUrl}
                                alt={`${school.name || INSTITUTION_DEFAULTS.name} logo`}
                                className="pd-header-compact-logo absolute left-0 top-1/2 -translate-y-1/2 object-contain"
                            />
                        )}
                        <div className={`pd-header-compact-info text-center w-full ${safeLogoUrl ? 'px-14' : ''}`}>
                            <h2>{school.name || INSTITUTION_DEFAULTS.name}</h2>
                            {school.address && (
                                <p className="pd-header-compact-address">{school.address}</p>
                            )}
                            {contactLine && (
                                <p className="pd-header-compact-meta">{contactLine}</p>
                            )}
                        </div>
                    </div>

                    {/* Centered Document Title */}
                    <div className={`pd-title-wrap ${isCompactDual ? '!mt-0.5 !mb-1.5' : '!mt-1 !mb-3'}`}>
                        <span data-heading="true" className={`${isCompactDual ? 'text-[10pt]' : 'text-[11.5pt]'} uppercase tracking-wide text-[var(--p-ink)]`}>
                            Money Receipt
                        </span>
                    </div>

                    {/* Unified Metadata Row */}
                    <div className={`pd-meta-row ${isCompactDual ? '!text-[8pt] !mb-2' : '!mb-3'}`}>
                        <div>
                            <strong>RECEIPT NO:</strong> {data.receipt_number}
                            {label ? <> &nbsp;|&nbsp; <strong>COPY:</strong> {label}</> : null}
                        </div>
                        <div><strong>DATE:</strong> {formattedDate}</div>
                        <div>
                            <strong>CLASS:</strong> {data.student.class_name}
                            {data.student.section ? <> &nbsp;|&nbsp; <strong>SECTION:</strong> {data.student.section}</> : null}
                        </div>
                    </div>

                    {/* Student & Academic Metadata Strip */}
                    <div
                        className="pd-info-grid pd-minimal-strip mb-3"
                        style={{
                            gridTemplateColumns: data.student.student_id
                                ? '1.6fr 0.45fr 0.88fr 0.86fr 0.92fr 0.56fr'
                                : '1.7fr 0.55fr 0.86fr 0.98fr 0.65fr',
                        }}
                    >
                        <div className="pd-info-item">
                            <span className="pd-info-label">Student Name</span>
                            <span className="pd-info-value" data-emphasis="true">{data.student.name}</span>
                        </div>
                        <div className="pd-info-item">
                            <span className="pd-info-label">Roll</span>
                            <span className="pd-info-value pd-num tabular-nums" data-emphasis="true">
                                {data.student.roll || data.student.student_id || 'N/A'}
                            </span>
                        </div>
                        {data.student.student_id && (
                            <div className="pd-info-item">
                                <span className="pd-info-label">Student ID</span>
                                <span className="pd-info-value pd-mono">{data.student.student_id}</span>
                            </div>
                        )}
                        <div className="pd-info-item">
                            <span className="pd-info-label">Academic Year</span>
                            <span className="pd-info-value pd-num tabular-nums">{data.year || new Date().getFullYear()}</span>
                        </div>
                        <div className="pd-info-item">
                            <span className="pd-info-label">Payment Method</span>
                            <span className="pd-info-value">{formatPaymentMethodLabel(data.payment_method)}</span>
                        </div>
                        <div className="pd-info-item">
                            <span className="pd-info-label">Status</span>
                            <span className="pd-info-value">
                                <span className={`pd-status-stamp ${stampClass} text-[9px] px-1.5 py-0`}>
                                    {statusText}
                                </span>
                            </span>
                        </div>
                    </div>

                    {/* Fee Breakdown Table */}
                    <div className="overflow-x-auto mb-3">
                        <table className="pd-table mb-0">
                            <thead>
                                <tr>
                                    <th className="pd-text-center w-8">#</th>
                                    <th>Description</th>
                                    <th className="pd-text-right w-36">Amount (BDT)</th>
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
                                            <td className="pd-text-center pd-num tabular-nums font-normal text-[var(--p-ink-3)]">{idx + 1}</td>
                                            <td>
                                                <div data-emphasis="true" className="text-[var(--p-ink)]">{title}</div>
                                                {subtitle && <div className="text-[10px] font-normal text-[var(--p-ink-3)] mt-0.5">{subtitle}</div>}
                                            </td>
                                            <td data-emphasis="true" className="pd-text-right pd-num tabular-nums text-[var(--p-ink)] whitespace-nowrap">
                                                {formatCurrency(item.amount, false)}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {isCompactDual ? (
                        <div className="flex gap-3 items-stretch mb-1.5">
                            <div className="flex-1 flex flex-col justify-between gap-1.5">
                                <div className="pd-words-box mb-0">
                                    <div className="pd-words-label">Amount in Words</div>
                                    <div className="pd-words-text text-[10px]" data-emphasis="true">{amountInWords(amountPaid)}</div>
                                    {data.note && (
                                        <div className="text-[9.5px] text-[var(--p-ink-2)] mt-1 pt-1 border-t border-dashed border-[var(--p-hair)]">
                                            <span>Remarks:</span> {data.note}
                                        </div>
                                    )}
                                </div>
                            </div>
                            {renderSummaryBox(true)}
                        </div>
                    ) : (
                        <>
                            <div className="pd-summary-section">{renderSummaryBox(false)}</div>

                            <div className="pd-words-box mb-3">
                                <div className="pd-words-label">Amount in Words</div>
                                <div className="pd-words-text" data-emphasis="true">{amountInWords(amountPaid)}</div>
                                {data.note && (
                                    <div className="text-[10.5px] text-[var(--p-ink-2)] mt-1.5 pt-1.5 border-t border-dashed border-[var(--p-hair)]">
                                        <span>Remarks:</span> {data.note}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {/* Signature Row & Security QR */}
                    <div className={`flex justify-between items-end gap-6 ${isCompactDual ? 'mt-2' : 'mt-6'} pd-sans`}>
                        <div
                            className="shrink-0"
                            dangerouslySetInnerHTML={{
                                __html: renderQrSvg(data.receipt_number, 'Verify Receipt', {
                                    sizeMm: isCompactDual ? 12 : 16,
                                    hideCodeText: true,
                                }),
                            }}
                        />

                        <div className="flex-1 min-w-0">
                            <div className={`grid grid-cols-3 ${isCompactDual ? 'gap-6' : 'gap-8 sm:gap-12'} items-start`}>
                                <div className="text-center min-w-0">
                                    <div className={isCompactDual ? 'h-9' : 'h-12'} />
                                    <div className="pd-sig-line">
                                        <div className="pd-sig-title">Received By</div>
                                    </div>
                                </div>
                                <div className="text-center min-w-0">
                                    <div className={isCompactDual ? 'h-9' : 'h-12'} />
                                    <div className="pd-sig-line">
                                        <div className="pd-sig-title">Accountant</div>
                                    </div>
                                </div>
                                <div className="text-center min-w-0">
                                    <div className={isCompactDual ? 'h-9' : 'h-12'} />
                                    <div className="pd-sig-line">
                                        <div className="pd-sig-title">Principal</div>
                                        {school.principal_name && <div className="pd-sig-sub">{school.principal_name}</div>}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {!isCompactDual && (
                        <div
                            dangerouslySetInnerHTML={{
                                __html: renderDocFooter({
                                    docNo: 'Official Fee Receipt',
                                    website: school.website || undefined,
                                }),
                            }}
                        />
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className={`receipt-root [--p-paper:#ffffff] [--p-ink:#111827] [--p-ink-2:#334155] [--p-ink-3:#475569] [--p-fill:#F8FAFC] [--p-fill-2:#F1F5F9] [--p-hair:#475569] [--p-border:#475569] [--p-table-border:#334155] [--p-rule:#1E293B] [--p-accent:#3B49DF] [--p-danger:#B91C1C] ${className}`}>
            {format === 'pos' ? (
                <div className="p-3 bg-[var(--surface-sunken)] rounded-md">{renderPosThermalReceipt()}</div>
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
                <div className="p-3 max-w-3xl mx-auto">{renderSingleReceipt(copyLabel, false)}</div>
            )}
        </div>
    );
}

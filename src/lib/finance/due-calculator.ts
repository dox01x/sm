import { roundCurrency, isPaymentVoid, getBangladeshLocalDateString } from '@/lib/finance-utils';

export function isTuitionFeeType(type?: string | null): boolean {
  if (!type) return false;
  const normalized = type.toLowerCase().trim();
  return normalized === 'tuition' || normalized === 'tuition fee';
}

/**
 * Allocates a tuition_payments receipt's paid amount to a specific target month,
 * prorating discounts/partial settlements across multi-item `fee_details`.
 * When `tuitionOnly` is true, non-tuition items (exam, session, hostel, etc.)
 * are excluded so tuition collection rates and overdue balances stay exact.
 */
export function getReceiptAmountForMonth(
  p: {
    amount_paid: number | null;
    month?: number | null;
    fee_type?: string | null;
    fee_details?: unknown;
  },
  targetMonth: number,
  options?: { tuitionOnly?: boolean }
): number {
  const paid = Number(p.amount_paid ?? 0);
  if (paid <= 0) return 0;

  if (Array.isArray(p.fee_details) && p.fee_details.length > 0) {
    const items = p.fee_details.filter(
      (fd): fd is { type?: unknown; month?: unknown; amount?: unknown } =>
        typeof fd === 'object' && fd !== null
    );
    const nominalTotal = items.reduce((sum, fd) => sum + Math.max(0, Number(fd.amount ?? 0)), 0);
    const matching = items.filter((fd) => {
      if (Number(fd.month) !== targetMonth) return false;
      if (options?.tuitionOnly) {
        return isTuitionFeeType(String(fd.type ?? 'tuition'));
      }
      return true;
    });
    if (matching.length === 0) return 0;
    const matchingNominal = matching.reduce((sum, fd) => sum + Math.max(0, Number(fd.amount ?? 0)), 0);
    if (nominalTotal > 0 && matchingNominal > 0) {
      return roundCurrency(Math.min(paid, (paid * matchingNominal) / nominalTotal));
    }
    return roundCurrency(paid / items.length);
  }

  if (Number(p.month) === targetMonth) {
    if (options?.tuitionOnly && p.fee_type && !isTuitionFeeType(p.fee_type)) {
      return 0;
    }
    return roundCurrency(paid);
  }
  return 0;
}

function getDhakaDaysOverdue(year: number, month: number, dueDayOfMonth: number, today: Date): number {
  const todayDhaka = getBangladeshLocalDateString(today);
  const dueDateStr = `${year}-${String(month).padStart(2, '0')}-${String(Math.max(1, Math.min(28, dueDayOfMonth))).padStart(2, '0')}`;
  const todayMs = new Date(`${todayDhaka}T00:00:00Z`).getTime();
  const dueMs = new Date(`${dueDateStr}T00:00:00Z`).getTime();
  if (!Number.isFinite(todayMs) || !Number.isFinite(dueMs) || todayMs <= dueMs) return 0;
  return Math.floor((todayMs - dueMs) / (1000 * 60 * 60 * 24));
}

export const MONTHLY_FEE_TYPES: readonly string[] = [
  'tuition',
  'hostel',
  'transport',
  'tuition fee',
  'boarding',
];

export const PER_EXAM_FEE_TYPES: readonly string[] = [
  'exam',
  'mct_exam',
  'semester_exam',
];

export function isMonthlyFee(type?: string | null): boolean {
  if (!type) return false;
  return MONTHLY_FEE_TYPES.includes(type.toLowerCase().trim());
}

export function isPerExamFee(type?: string | null): boolean {
  if (!type) return false;
  return PER_EXAM_FEE_TYPES.includes(type.toLowerCase().trim());
}

export interface FeeDetailItem {
  type?: string;
  month?: number | string | null;
  year?: number | string | null;
  amount?: number | string | null;
  exam_name?: string | null;
  exam_id?: string | null;
  description?: string | null;
}

export interface PaymentRecord {
  id?: string;
  student_id?: string;
  year?: number | string | null;
  month?: number | string | null;
  fee_type?: string | null;
  payment_date?: string | null;
  amount_due?: number | string | null;
  amount_paid?: number | string | null;
  fine?: number | string | null;
  discount?: number | string | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
  fee_details?: FeeDetailItem[] | null;
}

export interface PartialPaidMonth {
  paid: number;
  scheduled: number;
  remaining: number;
}

export interface StudentPaymentHistorySummary {
  paidMonths: number[];
  partiallyPaidMonths: Record<number, PartialPaidMonth>;
  paidMonthlyByType: Record<string, Record<number, number>>;
  otherMonthlyShortfalls: Record<string, Record<number, number>>;
  paidYearlyFees: string[];
  paidExamFees: string[];
  totalArrears: number;
}

function getAllocatedFeeDetails(
  p: PaymentRecord,
  fallbackYear: number
): Array<FeeDetailItem & { effectiveAmount: number }> {
  const bdDateParts = p.payment_date ? getBangladeshLocalDateString(p.payment_date).split('-') : null;
  const effectiveYear =
    Number(p.year) ||
    (bdDateParts ? Number(bdDateParts[0]) : fallbackYear);
  const effectiveMonth = p.month
    ? Number(p.month)
    : bdDateParts
      ? Number(bdDateParts[1])
      : undefined;

  const details: FeeDetailItem[] =
    Array.isArray(p.fee_details) && p.fee_details.length > 0
      ? p.fee_details
      : effectiveMonth
        ? [
          {
            type: p.fee_type || 'tuition',
            month: effectiveMonth,
            year: effectiveYear,
            amount: Number(p.amount_due || 0) > 0 ? p.amount_due : p.amount_paid,
          },
        ]
        : [];

  const nominalTotal = details.reduce(
    (sum, fd) => roundCurrency(sum + Number(fd.amount || 0)),
    0
  );

  const hasAmountPaid = p.amount_paid !== undefined && p.amount_paid !== null;
  const effectiveSettledTotal = hasAmountPaid
    ? roundCurrency(
      Math.max(
        0,
        Number(p.amount_paid || 0) +
        Number(p.discount || 0) -
        Number(p.fine || 0)
      )
    )
    : nominalTotal;

  const ratio =
    nominalTotal > 0 && effectiveSettledTotal < nominalTotal
      ? effectiveSettledTotal / nominalTotal
      : 1;

  return details.map((fd) => ({
    ...fd,
    effectiveAmount: roundCurrency(Number(fd.amount || 0) * ratio),
  }));
}

/**
 * Computes paid months, partially paid months, paid yearly fees,
 * paid exam fees, and accumulated arrears from a student's past payment records.
 */
export function computeStudentPaymentSummary(
  pastPayments: PaymentRecord[] | null | undefined,
  tuitionFeeRate: number,
  targetYear: number,
  options?: {
    /** Optional matcher for which monthly fee types count toward `tuitionFeeRate`. Defaults to tuition-only. */
    monthlyFeeMatcher?: (feeType: string) => boolean;
  }
): StudentPaymentHistorySummary {
  const isIncludedMonthlyFee = options?.monthlyFeeMatcher ?? isTuitionFeeType;
  const months: number[] = [];
  const partials: Record<number, PartialPaidMonth> = {};
  const paidMonthlyByType: Record<string, Record<number, number>> = {};
  const otherMonthlyShortfalls: Record<string, Record<number, number>> = {};
  const yearly: string[] = [];
  const paidExams: string[] = [];

  if (!pastPayments || !Array.isArray(pastPayments)) {
    return {
      paidMonths: months,
      partiallyPaidMonths: partials,
      paidMonthlyByType,
      otherMonthlyShortfalls,
      paidYearlyFees: yearly,
      paidExamFees: paidExams,
      totalArrears: 0,
    };
  }

  // Filter only active, non-voided payments
  const activePayments = pastPayments.filter((p) => !isPaymentVoid(p));
  const paidByMonth = new Map<number, number>();
  // Track non-included monthly items (prior-year monthly fees + non-tuition monthly fees like hostel/transport)
  // across receipts so paying a balance on a second receipt clears the shortfall instead of creating phantom arrears.
  const otherMonthlyLedger = new Map<
    string,
    { year: number; feeType: string; month: number; maxNominal: number; totalSettled: number }
  >();
  let arrearsCreated = 0;
  let arrearsPaid = 0;

  for (const p of activePayments) {
    const details = getAllocatedFeeDetails(p, targetYear);

    const net = roundCurrency(
      Number(p.amount_due || 0) + Number(p.fine || 0) - Number(p.discount || 0)
    );
    const remaining = roundCurrency(net - Number(p.amount_paid || 0));

    if (remaining > 0) {
      // Subtract shortfalls belonging to monthly line items (which are reconciled per (year, type, month))
      // so monthly partial balances are never double-counted with non-monthly arrears.
      const receiptMonthlyShortfall = details
        .filter((fd) => isMonthlyFee(fd.type) && Boolean(fd.month))
        .reduce(
          (sum, fd) =>
            roundCurrency(sum + Math.max(0, roundCurrency(Number(fd.amount || 0) - fd.effectiveAmount))),
          0
        );
      const nonMonthlyRemaining = roundCurrency(Math.max(0, remaining - receiptMonthlyShortfall));
      arrearsCreated = roundCurrency(arrearsCreated + nonMonthlyRemaining);
    }

    for (const fd of details) {
      const fType = (fd.type || '').toLowerCase().trim();
      if (fType === 'arrears') {
        arrearsPaid = roundCurrency(arrearsPaid + fd.effectiveAmount);
        continue;
      }

      const fdYear = Number(fd.year) || Number(p.year) || targetYear;

      if (isMonthlyFee(fType) && fd.month) {
        const m = Number(fd.month);
        const nominalAmt = roundCurrency(Math.max(0, Number(fd.amount || 0)));
        const paidAmt = fd.effectiveAmount;

        if (fdYear === targetYear) {
          if (!paidMonthlyByType[fType]) paidMonthlyByType[fType] = {};
          if (paidAmt > 0) {
            paidMonthlyByType[fType][m] = roundCurrency((paidMonthlyByType[fType][m] || 0) + paidAmt);
          }
        }

        if (fdYear === targetYear && isIncludedMonthlyFee(fType)) {
          if (paidAmt > 0) {
            paidByMonth.set(m, roundCurrency((paidByMonth.get(m) || 0) + paidAmt));
          }
        } else {
          const key = `${fdYear}__${fType}__${m}`;
          const prev = otherMonthlyLedger.get(key);
          otherMonthlyLedger.set(key, {
            year: fdYear,
            feeType: fType,
            month: m,
            maxNominal: Math.max(prev?.maxNominal ?? 0, nominalAmt),
            totalSettled: roundCurrency((prev?.totalSettled ?? 0) + paidAmt),
          });
        }
        continue;
      }

      if (fdYear !== targetYear) continue;

      if (isPerExamFee(fType) && fd.exam_name) {
        const examKey = `${fType}__${fd.exam_name.toLowerCase().trim()}`;
        if (!paidExams.includes(examKey)) paidExams.push(examKey);
      } else if (fType && !isMonthlyFee(fType) && !isPerExamFee(fType)) {
        if (!yearly.includes(fType)) yearly.push(fType);
      }
    }
  }

  for (const entry of otherMonthlyLedger.values()) {
    const shortfall = roundCurrency(Math.max(0, entry.maxNominal - entry.totalSettled));
    if (shortfall > 0) {
      arrearsCreated = roundCurrency(arrearsCreated + shortfall);
      if (entry.year === targetYear) {
        if (!otherMonthlyShortfalls[entry.feeType]) otherMonthlyShortfalls[entry.feeType] = {};
        otherMonthlyShortfalls[entry.feeType][entry.month] = shortfall;
      }
    }
  }

  for (const [m, totalMonthPaid] of paidByMonth.entries()) {
    if (tuitionFeeRate > 0 && totalMonthPaid < tuitionFeeRate) {
      partials[m] = {
        paid: totalMonthPaid,
        scheduled: tuitionFeeRate,
        remaining: roundCurrency(tuitionFeeRate - totalMonthPaid),
      };
    } else if (totalMonthPaid > 0) {
      if (!months.includes(m)) months.push(m);
    }
  }

  const totalArrears = roundCurrency(Math.max(0, arrearsCreated - arrearsPaid));

  return {
    paidMonths: months.sort((a, b) => a - b),
    partiallyPaidMonths: partials,
    paidMonthlyByType,
    otherMonthlyShortfalls,
    paidYearlyFees: yearly,
    paidExamFees: paidExams,
    totalArrears,
  };
}

export interface OverdueCalculationParams {
  student: { id: string; name: string; roll?: string | null; phone?: string | null };
  className: string;
  month: number;
  year: number;
  scheduledFee: number;
  payments: PaymentRecord[];
  today?: Date;
  dueDayOfMonth?: number;
  monthlyFeeMatcher?: (feeType: string) => boolean;
}

export interface StudentOverdueResult {
  student_info: { id: string; name: string; roll: string | null; phone: string | null };
  class_name: string;
  month: number;
  year: number;
  amount_due: number;
  amount_paid: number;
  outstanding: number;
  days_overdue: number;
}

/**
 * Calculates overdue details for a single student for a specific month and year.
 */
export function calculateStudentOverdue({
  student,
  className,
  month,
  year,
  scheduledFee,
  payments,
  today = new Date(),
  dueDayOfMonth = 10,
  monthlyFeeMatcher,
}: OverdueCalculationParams): StudentOverdueResult | null {
  const activePayments = (payments || []).filter((p) => !isPaymentVoid(p));
  const matchesMonthly = monthlyFeeMatcher ?? isTuitionFeeType;

  let alreadyPaid = 0;
  for (const p of activePayments) {
    const details = getAllocatedFeeDetails(p, year);
    for (const fd of details) {
      if (fd.type === 'arrears') continue;
      const fdYear = Number(fd.year) || Number(p.year);
      if (fdYear && fdYear !== year) continue;
      const fType = (fd.type || '').toLowerCase().trim();
      if (matchesMonthly(fType) && Number(fd.month) === month) {
        alreadyPaid = roundCurrency(alreadyPaid + fd.effectiveAmount);
      }
    }
  }

  const outstanding = roundCurrency(Math.max(0, scheduledFee - alreadyPaid));
  if (outstanding <= 0) return null;

  const days_overdue = getDhakaDaysOverdue(year, month, dueDayOfMonth, today);

  return {
    student_info: {
      id: student.id,
      name: student.name,
      roll: student.roll || null,
      phone: student.phone || null,
    },
    class_name: className,
    month,
    year,
    amount_due: scheduledFee,
    amount_paid: alreadyPaid,
    outstanding,
    days_overdue,
  };
}

export interface CumulativeOverdueCalculationParams {
  student: { id: string; name: string; roll?: string | null; phone?: string | null };
  className: string;
  startMonth?: number;
  maxMonth?: number;
  year: number;
  scheduledFee: number;
  payments: PaymentRecord[];
  today?: Date;
  dueDayOfMonth?: number;
  monthlyFeeMatcher?: (feeType: string) => boolean;
}

export interface UnpaidMonthDetail {
  month: number;
  amount_due: number;
  amount_paid: number;
  balance: number;
}

export interface StudentCumulativeOverdueResult {
  student_info: { id: string; name: string; roll: string | null; phone: string | null };
  class_name: string;
  month: number | string;
  year: number;
  amount_due: number;
  amount_paid: number;
  outstanding: number;
  days_overdue: number;
  unpaid_months?: number[];
  unpaid_month_details?: UnpaidMonthDetail[];
}

/**
 * Calculates cumulative all-time overdue details for a single student up to a specified month.
 * Default maxMonth is the current month.
 */
export function calculateStudentCumulativeOverdue({
  student,
  className,
  startMonth = 1,
  maxMonth,
  year,
  scheduledFee,
  payments,
  today = new Date(),
  dueDayOfMonth = 10,
  monthlyFeeMatcher,
}: CumulativeOverdueCalculationParams): StudentCumulativeOverdueResult | null {
  const activePayments = (payments || []).filter((p) => !isPaymentVoid(p));
  const bdTodayMonth = Number(getBangladeshLocalDateString(today).split('-')[1]) || 1;
  const effectiveMaxMonth = Math.max(1, Math.min(12, maxMonth ?? bdTodayMonth));
  const effectiveStartMonth = Math.max(1, Math.min(12, Math.floor(startMonth || 1)));

  const summary = computeStudentPaymentSummary(
    activePayments,
    scheduledFee,
    year,
    monthlyFeeMatcher ? { monthlyFeeMatcher } : undefined
  );

  let totalOutstanding = 0;
  let totalPaid = 0;
  const unpaidMonths: number[] = [];
  const unpaidMonthDetails: UnpaidMonthDetail[] = [];

  for (let m = effectiveStartMonth; m <= effectiveMaxMonth; m++) {
    if (summary.paidMonths.includes(m)) {
      totalPaid = roundCurrency(totalPaid + scheduledFee);
    } else if (summary.partiallyPaidMonths[m]) {
      const part = summary.partiallyPaidMonths[m];
      totalPaid = roundCurrency(totalPaid + part.paid);
      totalOutstanding = roundCurrency(totalOutstanding + part.remaining);
      unpaidMonths.push(m);
      unpaidMonthDetails.push({
        month: m,
        amount_due: scheduledFee,
        amount_paid: part.paid,
        balance: part.remaining,
      });
    } else {
      totalOutstanding = roundCurrency(totalOutstanding + scheduledFee);
      unpaidMonths.push(m);
      unpaidMonthDetails.push({
        month: m,
        amount_due: scheduledFee,
        amount_paid: 0,
        balance: scheduledFee,
      });
    }
  }

  const billableMonthsCount = Math.max(0, effectiveMaxMonth - effectiveStartMonth + 1);
  totalOutstanding = roundCurrency(totalOutstanding + summary.totalArrears);
  const totalDue = roundCurrency(scheduledFee * billableMonthsCount + summary.totalArrears);

  if (totalOutstanding <= 0) return null;

  const earliestMonth = unpaidMonths.length > 0 ? unpaidMonths[0] : effectiveMaxMonth;
  const days_overdue = getDhakaDaysOverdue(year, earliestMonth, dueDayOfMonth, today);

  return {
    student_info: {
      id: student.id,
      name: student.name,
      roll: student.roll || null,
      phone: student.phone || null,
    },
    class_name: className,
    month: "all",
    year,
    amount_due: totalDue,
    amount_paid: totalPaid,
    outstanding: totalOutstanding,
    days_overdue,
    unpaid_months: unpaidMonths,
    unpaid_month_details: unpaidMonthDetails,
  };
}

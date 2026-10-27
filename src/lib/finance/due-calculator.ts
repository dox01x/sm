import { roundCurrency, isPaymentVoid } from '@/lib/finance-utils';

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
  paidYearlyFees: string[];
  paidExamFees: string[];
  totalArrears: number;
}

/**
 * Computes paid months, partially paid months, paid yearly fees,
 * paid exam fees, and accumulated arrears from a student's past payment records.
 */
export function computeStudentPaymentSummary(
  pastPayments: PaymentRecord[] | null | undefined,
  tuitionFeeRate: number,
  targetYear: number
): StudentPaymentHistorySummary {
  const months: number[] = [];
  const partials: Record<number, PartialPaidMonth> = {};
  const yearly: string[] = [];
  const paidExams: string[] = [];
  let arrears = 0;

  if (!pastPayments || !Array.isArray(pastPayments)) {
    return {
      paidMonths: months,
      partiallyPaidMonths: partials,
      paidYearlyFees: yearly,
      paidExamFees: paidExams,
      totalArrears: 0,
    };
  }

  // Filter only active, non-voided payments
  const activePayments = pastPayments.filter((p) => !isPaymentVoid(p));

  for (const p of activePayments) {
    const net = roundCurrency(
      Number(p.amount_due || 0) + Number(p.fine || 0) - Number(p.discount || 0)
    );
    const remaining = roundCurrency(net - Number(p.amount_paid || 0));
    if (remaining > 0) {
      arrears = roundCurrency(arrears + remaining);
    }

    const details = Array.isArray(p.fee_details) ? p.fee_details : [];

    // Subtract any arrears items that were paid in this transaction
    for (const fd of details) {
      if (fd.type === 'arrears') {
        arrears = roundCurrency(Math.max(0, arrears - Number(fd.amount || 0)));
      }
    }

    // Process fee items matching target year
    for (const fd of details) {
      if (fd.type === 'arrears') continue;
      const fdYear = Number(fd.year) || Number(p.year);
      if (fdYear !== targetYear) continue;

      const fType = (fd.type || '').toLowerCase().trim();
      if (isMonthlyFee(fType) && fd.month) {
        const m = Number(fd.month);
        const paidAmt = Number(fd.amount || 0);

        if (tuitionFeeRate > 0 && paidAmt < tuitionFeeRate) {
          const currentPaid = roundCurrency(
            (partials[m]?.paid || 0) + paidAmt
          );
          if (currentPaid >= tuitionFeeRate) {
            if (!months.includes(m)) months.push(m);
            delete partials[m];
          } else {
            partials[m] = {
              paid: currentPaid,
              scheduled: tuitionFeeRate,
              remaining: roundCurrency(tuitionFeeRate - currentPaid),
            };
          }
        } else {
          if (!months.includes(m)) months.push(m);
        }
      } else if (isPerExamFee(fType) && fd.exam_name) {
        const examKey = `${fType}__${fd.exam_name}`;
        if (!paidExams.includes(examKey)) paidExams.push(examKey);
      } else if (fType && !isMonthlyFee(fType) && !isPerExamFee(fType)) {
        if (!yearly.includes(fType)) yearly.push(fType);
      }
    }
  }

  return {
    paidMonths: months.sort((a, b) => a - b),
    partiallyPaidMonths: partials,
    paidYearlyFees: yearly,
    paidExamFees: paidExams,
    totalArrears: Math.max(0, arrears),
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
}: OverdueCalculationParams): StudentOverdueResult | null {
  const activePayments = (payments || []).filter((p) => !isPaymentVoid(p));

  let alreadyPaid = 0;
  for (const p of activePayments) {
    const details = Array.isArray(p.fee_details) ? p.fee_details : [];
    for (const fd of details) {
      if (fd.type === 'arrears') continue;
      const fdYear = Number(fd.year) || Number(p.year);
      if (fdYear && fdYear !== year) continue;
      const fType = (fd.type || '').toLowerCase().trim();
      if (isMonthlyFee(fType) && Number(fd.month) === month) {
        alreadyPaid = roundCurrency(alreadyPaid + Number(fd.amount || 0));
      }
    }
  }

  const outstanding = roundCurrency(Math.max(0, scheduledFee - alreadyPaid));
  if (outstanding <= 0) return null;

  const dueDate = new Date(year, month - 1, dueDayOfMonth);
  const diffTime = today.getTime() - dueDate.getTime();
  const days_overdue = diffTime > 0 ? Math.ceil(diffTime / (1000 * 60 * 60 * 24)) : 0;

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

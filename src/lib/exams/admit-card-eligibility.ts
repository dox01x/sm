/**
 * Examination Admit Card Fee Gating & Super Admin Override Engine
 *
 * Enforces the institutional rule:
 *   - By default, admit card generation/download is BLOCKED unless the fee for
 *     THAT specific examination is fully paid.
 *   - Unlocks for an unpaid student ONLY when a Super Admin approves an override
 *     request scoped strictly to that (student_id, exam_id) pair.
 */

import { matchesClassName } from "@/lib/class-normalization";
import {
  isPerExamFee,
  type FeeDetailItem,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";
import { isPaymentVoid, roundCurrency } from "@/lib/finance-utils";

export type AdmitOverrideStatus = "none" | "pending" | "approved" | "rejected";
export type AdmitEligibilityReason =
  | "fee_paid"
  | "super_admin_override"
  | "unpaid";

export interface AdmitExamDescriptor {
  id: string;
  name: string;
  exam_type?: string | null;
  term?: number | null;
}

export interface AdmitFeeStructureRow {
  class_name: string;
  fee_type: string;
  amount: number | string;
  academic_year?: string | null;
  is_active?: boolean | null;
}

export interface AdmitOverrideRequestRow {
  id: string;
  student_id: string;
  exam_id: string;
  academic_year: string;
  status: "pending" | "approved" | "rejected";
  reason: string;
  requested_by: string | null;
  requested_by_name: string | null;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export interface AdmitCardEligibilityResult {
  studentId: string;
  examId: string;
  examName: string;
  expectedFeeType: string;
  requiredAmount: number;
  paidAmount: number;
  remainingAmount: number;
  isFeePaid: boolean;
  receiptNumber: string | null;
  paidDate: string | null;
  overrideStatus: AdmitOverrideStatus;
  overrideRequest: AdmitOverrideRequestRow | null;
  eligible: boolean;
  eligibilityReason: AdmitEligibilityReason;
}

function normalizeText(value?: string | null): string {
  return (value ?? "").toLowerCase().trim().replace(/\s+/g, " ");
}

/**
 * Returns the canonical fee_structure fee_type expected for a given exam.
 */
export function resolveExpectedExamFeeType(
  examType?: string | null
): "mct_exam" | "semester_exam" | "exam" {
  const norm = normalizeText(examType);
  if (norm === "mct") return "mct_exam";
  if (norm === "semester") return "semester_exam";
  return "exam";
}

/**
 * Resolves the scheduled fee amount for a specific class & exam in an academic year.
 * Prefers exact exam-type fee structure (`mct_exam` / `semester_exam`), falling back
 * to generic `exam` if configured for that class.
 */
export function resolveScheduledExamFeeAmount(
  feeStructures: AdmitFeeStructureRow[],
  className: string | null | undefined,
  exam: AdmitExamDescriptor,
  academicYear: string | number
): { feeType: string; amount: number } {
  const expectedType = resolveExpectedExamFeeType(exam.exam_type);
  const yearStr = String(academicYear).trim();

  const matchingClassRows = feeStructures.filter(
    (row) =>
      row.is_active !== false &&
      Boolean(className) &&
      matchesClassName(row.class_name, className!)
  );

  // Prefer rows matching the active academic year; fall back to any active row for the class
  const yearScoped = matchingClassRows.filter(
    (row) => !row.academic_year || String(row.academic_year).trim() === yearStr
  );
  const candidates = yearScoped.length > 0 ? yearScoped : matchingClassRows;

  const exactMatch = candidates.find(
    (row) => normalizeText(row.fee_type) === expectedType
  );
  if (exactMatch) {
    return {
      feeType: expectedType,
      amount: roundCurrency(Math.max(0, Number(exactMatch.amount || 0))),
    };
  }

  const genericMatch = candidates.find(
    (row) => normalizeText(row.fee_type) === "exam"
  );
  if (genericMatch) {
    return {
      feeType: "exam",
      amount: roundCurrency(Math.max(0, Number(genericMatch.amount || 0))),
    };
  }

  return { feeType: expectedType, amount: 0 };
}

function parseFeeDetailsArray(raw: unknown): FeeDetailItem[] {
  if (Array.isArray(raw)) {
    return raw.filter(
      (item): item is FeeDetailItem =>
        typeof item === "object" && item !== null
    );
  }
  if (typeof raw === "string" && raw.trim().startsWith("[")) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (item): item is FeeDetailItem =>
            typeof item === "object" && item !== null
        );
      }
    } catch {
      return [];
    }
  }
  return [];
}

function doesItemMatchExam(
  item: FeeDetailItem,
  exam: AdmitExamDescriptor,
  expectedFeeType: string
): boolean {
  const itemType = normalizeText(item.type);
  if (!isPerExamFee(itemType)) return false;

  // If the line item explicitly carries an exam_id, it must match strictly
  if (item.exam_id && String(item.exam_id).trim().length > 0) {
    return String(item.exam_id).trim() === exam.id;
  }

  // Otherwise match strictly against the normalized exam name
  const targetExamName = normalizeText(exam.name);
  const itemExamName = normalizeText(item.exam_name);
  if (!targetExamName || !itemExamName) return false;
  if (itemExamName !== targetExamName) return false;

  // If the exam has a specific type (mct/semester), accept matching type or generic 'exam'
  if (expectedFeeType === "mct_exam") {
    return itemType === "mct_exam" || itemType === "exam";
  }
  if (expectedFeeType === "semester_exam") {
    return itemType === "semester_exam" || itemType === "exam";
  }
  return true;
}

export interface EvaluateAdmitCardEligibilityParams {
  studentId: string;
  className: string | null | undefined;
  exam: AdmitExamDescriptor;
  academicYear: string | number;
  feeStructures: AdmitFeeStructureRow[];
  payments: (PaymentRecord & { receipt_number?: string | null })[];
  overrideRequest?: AdmitOverrideRequestRow | null;
}

/**
 * Evaluates whether a single student is eligible to generate/download an Admit Card
 * for a specific examination.
 */
export function evaluateAdmitCardEligibility(
  params: EvaluateAdmitCardEligibilityParams
): AdmitCardEligibilityResult {
  const {
    studentId,
    className,
    exam,
    academicYear,
    feeStructures,
    payments,
    overrideRequest = null,
  } = params;

  const yearNum = Number.parseInt(String(academicYear).slice(0, 4), 10);
  const { feeType: expectedFeeType, amount: requiredAmount } =
    resolveScheduledExamFeeAmount(feeStructures, className, exam, academicYear);

  const activePayments = (payments || []).filter(
    (p) =>
      (!p.student_id || p.student_id === studentId) && !isPaymentVoid(p)
  );

  let paidAmount = 0;
  let latestReceipt: string | null = null;
  let latestPaidDate: string | null = null;
  const targetExamName = normalizeText(exam.name);

  for (const payment of activePayments) {
    const paymentYear = Number(payment.year || 0);
    const details = parseFeeDetailsArray(payment.fee_details);

    if (details.length > 0) {
      const nominalTotal = details.reduce(
        (sum, fd) => roundCurrency(sum + Math.max(0, Number(fd.amount || 0))),
        0
      );
      const hasAmountPaid =
        payment.amount_paid !== undefined && payment.amount_paid !== null;
      const effectiveSettled = hasAmountPaid
        ? roundCurrency(
            Math.max(
              0,
              Number(payment.amount_paid || 0) +
                Number(payment.discount || 0) -
                Number(payment.fine || 0)
            )
          )
        : nominalTotal;
      const ratio =
        nominalTotal > 0 && effectiveSettled < nominalTotal
          ? effectiveSettled / nominalTotal
          : 1;

      for (const fd of details) {
        const fdYear = Number(fd.year || paymentYear || 0);
        if (
          Number.isFinite(yearNum) &&
          yearNum > 0 &&
          fdYear > 0 &&
          fdYear !== yearNum
        ) {
          continue;
        }
        if (doesItemMatchExam(fd, exam, expectedFeeType)) {
          const settledAmt = roundCurrency(
            Math.max(0, Number(fd.amount || 0)) * ratio
          );
          if (settledAmt > 0) {
            paidAmount = roundCurrency(paidAmount + settledAmt);
            if (!latestReceipt && payment.receipt_number) {
              latestReceipt = payment.receipt_number;
            }
            if (!latestPaidDate && payment.payment_date) {
              latestPaidDate = payment.payment_date;
            }
          }
        }
      }
      continue;
    }

    // Legacy single-type payment without fee_details array: match only if fee_type is per-exam
    // and note explicitly references that exam name in the same academic year.
    const flatType = normalizeText(payment.fee_type);
    const noteNorm = normalizeText(payment.note);
    const yearMatches =
      !Number.isFinite(yearNum) ||
      yearNum <= 0 ||
      paymentYear <= 0 ||
      paymentYear === yearNum;
    if (
      yearMatches &&
      isPerExamFee(flatType) &&
      targetExamName.length > 0 &&
      noteNorm.includes(targetExamName)
    ) {
      const settled = roundCurrency(
        Math.max(
          0,
          Number(payment.amount_paid || 0) +
            Number(payment.discount || 0) -
            Number(payment.fine || 0)
        )
      );
      if (settled > 0) {
        paidAmount = roundCurrency(paidAmount + settled);
        if (!latestReceipt && payment.receipt_number) {
          latestReceipt = payment.receipt_number;
        }
        if (!latestPaidDate && payment.payment_date) {
          latestPaidDate = payment.payment_date;
        }
      }
    }
  }

  // Strictly require full payment of the scheduled exam fee; if no fee structure
  // amount is configured yet, still require a positive payment for THAT exam
  // so unpaid students stay blocked by default unless Super Admin overrides.
  const isFeePaid =
    requiredAmount > 0 ? paidAmount >= requiredAmount : paidAmount > 0;
  const remainingAmount =
    requiredAmount > 0
      ? roundCurrency(Math.max(0, requiredAmount - paidAmount))
      : isFeePaid
        ? 0
        : 0;

  // Scope override strictly to this exact student + exam
  const scopedOverride =
    overrideRequest &&
    overrideRequest.student_id === studentId &&
    overrideRequest.exam_id === exam.id
      ? overrideRequest
      : null;

  const overrideStatus: AdmitOverrideStatus = scopedOverride
    ? scopedOverride.status
    : "none";
  const isOverrideApproved = overrideStatus === "approved";

  const eligible = isFeePaid || isOverrideApproved;
  const eligibilityReason: AdmitEligibilityReason = isFeePaid
    ? "fee_paid"
    : isOverrideApproved
      ? "super_admin_override"
      : "unpaid";

  return {
    studentId,
    examId: exam.id,
    examName: exam.name,
    expectedFeeType,
    requiredAmount,
    paidAmount,
    remainingAmount,
    isFeePaid,
    receiptNumber: latestReceipt,
    paidDate: latestPaidDate,
    overrideStatus,
    overrideRequest: scopedOverride,
    eligible,
    eligibilityReason,
  };
}

export interface SettledAdmitCardExam {
  exam_id: string;
  exam_name: string;
  student_id: string;
  academic_year?: string;
}

export interface ResolveSettledAdmitCardExamsParams {
  studentId: string;
  className: string | null | undefined;
  academicYear: string | number;
  /** The specific saved payment transaction being confirmed or viewed */
  payment: PaymentRecord & { receipt_number?: string | null };
  /** All saved payments for this student (including `payment`) */
  allStudentPayments: (PaymentRecord & { receipt_number?: string | null })[];
  feeStructures: AdmitFeeStructureRow[];
  exams: AdmitExamDescriptor[];
}

/**
 * Resolves the exact exam(s) whose fee was settled by a specific saved payment
 * for a specific student.
 *
 * Strict guarantees:
 *   - Returns [] for voided/refunded payments or zero-value settlements.
 *   - Considers ONLY exams explicitly referenced by `payment` (non-exam payments return []).
 *   - Verifies full fee settlement across the student's actual saved DB payments via
 *     `evaluateAdmitCardEligibility` (excluding Super Admin overrides and partial payments).
 */
export function resolveSettledAdmitCardExams(
  params: ResolveSettledAdmitCardExamsParams
): SettledAdmitCardExam[] {
  const {
    studentId,
    className,
    academicYear,
    payment,
    allStudentPayments,
    feeStructures,
    exams,
  } = params;

  if (!studentId || !payment || isPaymentVoid(payment) || exams.length === 0) {
    return [];
  }

  if (payment.student_id && payment.student_id !== studentId) {
    return [];
  }

  const yearNum = Number.parseInt(String(academicYear).slice(0, 4), 10);
  const paymentYear = Number(payment.year || 0);
  const details = parseFeeDetailsArray(payment.fee_details);

  const nominalTotal = details.reduce(
    (sum, fd) => roundCurrency(sum + Math.max(0, Number(fd.amount || 0))),
    0
  );
  const hasAmountPaid =
    payment.amount_paid !== undefined && payment.amount_paid !== null;
  const effectiveSettled = hasAmountPaid
    ? roundCurrency(
        Math.max(
          0,
          Number(payment.amount_paid || 0) +
            Number(payment.discount || 0) -
            Number(payment.fine || 0)
        )
      )
    : nominalTotal;

  if (effectiveSettled <= 0) {
    return [];
  }

  // Collect exams referenced by THIS payment (with a positive nominal amount)
  const matchedExams: AdmitExamDescriptor[] = [];
  const seenExamIds = new Set<string>();

  if (details.length > 0) {
    for (const fd of details) {
      const fdAmt = roundCurrency(Math.max(0, Number(fd.amount || 0)));
      if (fdAmt <= 0 || !isPerExamFee(fd.type)) continue;
      const fdYear = Number(fd.year || paymentYear || 0);
      if (
        Number.isFinite(yearNum) &&
        yearNum > 0 &&
        fdYear > 0 &&
        fdYear !== yearNum
      ) {
        continue;
      }

      for (const exam of exams) {
        if (seenExamIds.has(exam.id)) continue;
        const expectedFeeType = resolveExpectedExamFeeType(exam.exam_type);
        if (doesItemMatchExam(fd, exam, expectedFeeType)) {
          seenExamIds.add(exam.id);
          matchedExams.push(exam);
        }
      }
    }
  } else {
    const flatType = normalizeText(payment.fee_type);
    const noteNorm = normalizeText(payment.note);
    const yearMatches =
      !Number.isFinite(yearNum) ||
      yearNum <= 0 ||
      paymentYear <= 0 ||
      paymentYear === yearNum;

    if (yearMatches && isPerExamFee(flatType) && noteNorm.length > 0) {
      for (const exam of exams) {
        if (seenExamIds.has(exam.id)) continue;
        const targetExamName = normalizeText(exam.name);
        if (targetExamName.length > 0 && noteNorm.includes(targetExamName)) {
          seenExamIds.add(exam.id);
          matchedExams.push(exam);
        }
      }
    }
  }

  if (matchedExams.length === 0) {
    return [];
  }

  // Ensure the evaluated payment is represented once without double-counting
  const alreadyIncluded = allStudentPayments.some(
    (p) =>
      p === payment ||
      (Boolean(payment.id) && p.id === payment.id) ||
      (Boolean(payment.receipt_number) && p.receipt_number === payment.receipt_number)
  );
  const combinedPayments = alreadyIncluded
    ? allStudentPayments
    : [...allStudentPayments, payment];

  const settled: SettledAdmitCardExam[] = [];

  for (const exam of matchedExams) {
    const elig = evaluateAdmitCardEligibility({
      studentId,
      className,
      exam,
      academicYear,
      feeStructures,
      payments: combinedPayments,
      overrideRequest: null,
    });

    if (!elig.isFeePaid) {
      continue;
    }

    // Fallback safeguard when no fee_structure row is configured (requiredAmount === 0):
    // still ensure the student did not make a partial payment against the billed exam amount.
    if (elig.requiredAmount <= 0) {
      const expectedFeeType = resolveExpectedExamFeeType(exam.exam_type);
      let highestBilledForExam = 0;

      for (const p of combinedPayments) {
        if ((p.student_id && p.student_id !== studentId) || isPaymentVoid(p)) {
          continue;
        }
        const pDetails = parseFeeDetailsArray(p.fee_details);
        const pYear = Number(p.year || 0);
        if (pDetails.length > 0) {
          for (const fd of pDetails) {
            const fdYear = Number(fd.year || pYear || 0);
            if (
              Number.isFinite(yearNum) &&
              yearNum > 0 &&
              fdYear > 0 &&
              fdYear !== yearNum
            ) {
              continue;
            }
            if (doesItemMatchExam(fd, exam, expectedFeeType)) {
              const amt = roundCurrency(Math.max(0, Number(fd.amount || 0)));
              if (amt > highestBilledForExam) highestBilledForExam = amt;
            }
          }
        } else {
          const amtDue = roundCurrency(Math.max(0, Number(p.amount_due || 0)));
          const targetExamName = normalizeText(exam.name);
          if (
            isPerExamFee(p.fee_type) &&
            targetExamName.length > 0 &&
            normalizeText(p.note).includes(targetExamName) &&
            amtDue > highestBilledForExam
          ) {
            highestBilledForExam = amtDue;
          }
        }
      }

      if (highestBilledForExam > 0 && elig.paidAmount < highestBilledForExam) {
        continue;
      }
    }

    settled.push({
      exam_id: exam.id,
      exam_name: exam.name,
      student_id: studentId,
      academic_year: String(academicYear).trim() || undefined,
    });
  }

  return settled;
}

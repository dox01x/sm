import { generateDocumentCode } from '@/lib/document-codes';
import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError, type AuthContext } from '@/lib/api-auth';
import { tryCreateAdminClient } from '@/lib/supabase/admin';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/database.types';
import {
  generateReceiptNumber,
  getBangladeshLocalDateString,
  getMonthName,
  isMissingRpcError,
  isPaymentVoid,
  roundCurrency,
  withFinanceLock,
} from '@/lib/finance-utils';
import { sendPaymentConfirmationSms } from '@/lib/sms-gateway';
import { ApiResponse, TuitionPayment } from '@/types/finance';
import {
  acquireIdempotencyLock,
  completeIdempotencyLock,
  releaseIdempotencyLock,
} from '@/lib/payment/idempotency';
import { formatZodError, tuitionCollectSchema } from '@/lib/schemas/api';
import { matchesClassName } from '@/lib/class-normalization';
import { writeFinanceAuditLog } from '@/lib/finance-audit';
import { runInBackground } from '@/lib/cloudflare-runtime';
import { isPerExamFee, type PaymentRecord } from '@/lib/finance/due-calculator';
import {
  resolveSettledAdmitCardExams,
  type AdmitExamDescriptor,
  type AdmitFeeStructureRow,
  type SettledAdmitCardExam,
} from '@/lib/exams/admit-card-eligibility';

interface FeeDetailItem {
  type: string;
  amount: number;
  month?: number;
  year?: number;
  exam_id?: string;
  exam_name?: string;
  description?: string;
}

interface ExistingTuitionRow {
  id: string;
  receipt_number: string;
  payment_date: string | null;
  fee_details: unknown;
  amount_paid?: number | string | null;
  discount?: number | string | null;
  fine?: number | string | null;
  status?: string | null;
  note?: string | null;
  void_reason?: string | null;
}

interface InsertedTuitionRow {
  id: string;
  [key: string]: unknown;
}

export async function POST(request: Request) {
  let idempotencyKey: string | null = null;
  let idempLockToken: string | undefined;
  let idempLockAcquired = false;
  let authContext: (AuthContext & { role: string }) | null = null;
  let idempClient: SupabaseClient<Database> | null = null;

  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    authContext = auth;
    const { user, supabase } = auth;
    const lockDb = tryCreateAdminClient(supabase);
    idempClient = lockDb;

    idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || null;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const parsed = tuitionCollectSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const {
      student_id,
      class_name,
      section,
      fee_details,
      year,
      amount_paid,
      discount,
      fine: client_fine,
      payment_method,
      note,
    } = parsed.data;

    const bdToday = getBangladeshLocalDateString();
    const [bdYearStr, bdMonthStr] = bdToday.split('-');

    const parsedAmountPaid = roundCurrency(amount_paid);
    const parsedDiscount = roundCurrency(discount);
    const parsedFine = roundCurrency(client_fine);
    const parsedYear = year ?? (parseInt(bdYearStr, 10) || new Date().getFullYear());

    // 1. Idempotency Key Lock & Deduplication Check
    if (idempotencyKey) {
      const lock = await acquireIdempotencyLock(
        lockDb,
        idempotencyKey,
        'tuition_collect',
        parsed.data,
        user.id
      );
      idempLockToken = lock.lockToken;

      if (lock.isDuplicate) {
        if (lock.inProgress) {
          return NextResponse.json(
            {
              success: false,
              error: lock.error || 'Payment collection is currently processing. Please wait.',
            },
            { status: 409 }
          );
        }
        if (lock.cachedResponse) {
          return NextResponse.json(lock.cachedResponse.body, {
            status: lock.cachedResponse.status,
          });
        }
        return NextResponse.json(
          { success: false, error: lock.error || 'Idempotency conflict' },
          { status: lock.error?.toLowerCase().includes('unable to verify') ? 503 : 409 }
        );
      }
      idempLockAcquired = true;
    }

    return await withFinanceLock(`tuition_collect:${student_id}`, async () => {
      // 2. Fetch student details from database
      const { data: studentData, error: studentError } = await supabase
        .from('students')
        .select('name, roll, phone, class_id, classes(name), sections(name)')
        .eq('id', student_id)
        .maybeSingle();

      if (studentError) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: sanitizeApiError(studentError, 'Failed to load student record') },
          { status: 500 }
        );
      }
      if (!studentData) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json({ success: false, error: 'Student not found' }, { status: 404 });
      }

      const classRel = studentData.classes as { name?: string } | null;
      const sectionRel = studentData.sections as { name?: string } | null;
      const studentClassName = classRel?.name || class_name || 'N/A';
      const studentSection = sectionRel?.name || section || '';

      // 3. Fetch active fee structure for this class & year to evaluate scheduled amounts
      const { data: allYearFees, error: feeStructError } = await supabase
        .from('fee_structure')
        .select('class_name, fee_type, amount')
        .eq('academic_year', parsedYear.toString())
        .eq('is_active', true);

      if (feeStructError) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: sanitizeApiError(feeStructError, 'Failed to load fee structure') },
          { status: 500 }
        );
      }

      const exactFees = (allYearFees || []).filter(
        (f) => f.class_name.trim().toLowerCase() === studentClassName.trim().toLowerCase()
      );
      const rawFeeStructure =
        exactFees.length > 0
          ? exactFees
          : (allYearFees || []).filter((f) => matchesClassName(f.class_name, studentClassName));

      const feeRateMap = new Map<string, number>();
      rawFeeStructure.forEach((f) => {
        feeRateMap.set(f.fee_type.toLowerCase().trim(), Number(f.amount));
      });

      // 4. Fetch all existing completed payments for this student in this year
      const { data: rawExistingPayments, error: existingPaymentsError } = await supabase
        .from('tuition_payments')
        .select('*')
        .eq('student_id', student_id)
        .eq('year', parsedYear);

      if (existingPaymentsError) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: sanitizeApiError(existingPaymentsError, 'Failed to load existing payments') },
          { status: 500 }
        );
      }

      // Filter out voided/fully refunded records using canonical isPaymentVoid helper
      const existingPayments = ((rawExistingPayments || []) as unknown as ExistingTuitionRow[]).filter(
        (p) => !isPaymentVoid(p)
      );

      // Calculate total previously settled per fee item key (accounting for partial payments & partial refunds)
      const cumulativePaidByKey = new Map<string, number>();
      const paidDetailsByKey = new Map<string, { receipt: string; date: string }>();

      for (const payment of existingPayments) {
        const details = Array.isArray(payment.fee_details)
          ? (payment.fee_details as FeeDetailItem[])
          : [];
        const detailsNominalTotal = details.reduce(
          (sum, d) => roundCurrency(sum + Number(d.amount || 0)),
          0
        );
        const hasAmountPaid =
          payment.amount_paid !== undefined && payment.amount_paid !== null;
        const effectiveSettledTotal = hasAmountPaid
          ? roundCurrency(
              Math.max(
                0,
                Number(payment.amount_paid || 0) +
                  Number(payment.discount || 0) -
                  Number(payment.fine || 0)
              )
            )
          : detailsNominalTotal;
        const allocationRatio =
          detailsNominalTotal > 0 && effectiveSettledTotal < detailsNominalTotal
            ? effectiveSettledTotal / detailsNominalTotal
            : 1;

        for (const fd of details) {
          if (fd.type === 'arrears') continue;
          let key: string;
          if (fd.month) {
            key = `${fd.type.toLowerCase().trim()}__${fd.month}__${fd.year || parsedYear}`;
          } else if (fd.exam_name || fd.exam_id) {
            key = `${fd.type.toLowerCase().trim()}__${(fd.exam_name || fd.exam_id || '').toLowerCase().trim()}__${fd.year || parsedYear}`;
          } else {
            key = `${fd.type.toLowerCase().trim()}__yearly__${fd.year || parsedYear}`;
          }

          const settledForItem = roundCurrency(Number(fd.amount || 0) * allocationRatio);
          const prev = cumulativePaidByKey.get(key) || 0;
          cumulativePaidByKey.set(key, roundCurrency(prev + settledForItem));
          paidDetailsByKey.set(key, {
            receipt: payment.receipt_number,
            date: payment.payment_date
              ? new Date(payment.payment_date).toLocaleDateString('en-GB', {
                  timeZone: 'Asia/Dhaka',
                })
              : 'previous receipt',
          });
        }
      }

      // 5. Validate submitted fee items and check for over-settled conflicts
      let total_amount_due = 0;
      let primary_month: number | null = null;
      const conflicts: string[] = [];
      const validatedFeeDetails: FeeDetailItem[] = [];

      for (const item of fee_details) {
        if (item.year !== undefined && item.year !== null && Number(item.year) !== parsedYear) {
          if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            {
              success: false,
              error: `Fee item year (${item.year}) does not match payment year (${parsedYear}). Submit separate payments per academic year.`,
            },
            { status: 400 }
          );
        }
        const fType = item.type.toLowerCase().trim();
        const isAdHocFee = fType === 'arrears' || fType === 'other';
        const scheduledRate = isAdHocFee ? undefined : feeRateMap.get(fType);

        let key = '';
        let alreadyPaid = 0;
        if (!isAdHocFee) {
          if (item.month) {
            key = `${fType}__${item.month}__${parsedYear}`;
          } else if (item.exam_name || item.exam_id) {
            key = `${fType}__${(item.exam_name || item.exam_id || '').toLowerCase().trim()}__${parsedYear}`;
          } else {
            key = `${fType}__yearly__${parsedYear}`;
          }
          alreadyPaid = cumulativePaidByKey.get(key) || 0;
        }

        // If scheduled rate is known and already paid is >= scheduled rate, block payment
        if (
          !isAdHocFee &&
          scheduledRate !== undefined &&
          scheduledRate > 0 &&
          alreadyPaid >= scheduledRate
        ) {
          const detail = paidDetailsByKey.get(key);
          const label = item.month
            ? `${item.type} (${getMonthName(item.month)})`
            : item.exam_name
              ? `${item.type} (${item.exam_name})`
              : item.type;
          conflicts.push(
            `${label} has already been fully paid (BDT ${alreadyPaid}) on ${detail?.date || 'previous receipt'} [Receipt: ${detail?.receipt || 'N/A'}]`
          );
          continue;
        }

        // Server-side authoritative amount enforcement (capped to remaining balance on partial payments)
        const itemAmount =
          scheduledRate !== undefined && scheduledRate > 0
            ? roundCurrency(Math.max(0, scheduledRate - alreadyPaid))
            : roundCurrency(item.amount);

        if (!item.type || itemAmount <= 0) {
          if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            { success: false, error: 'Invalid fee item or non-positive amount' },
            { status: 400 }
          );
        }
        total_amount_due = roundCurrency(total_amount_due + itemAmount);

        if (item.type === 'tuition' && item.month) {
          primary_month = primary_month || item.month;
        }

        validatedFeeDetails.push({
          type: item.type,
          amount: itemAmount,
          month: item.month ?? undefined,
          year: item.year ?? parsedYear,
          exam_id: item.exam_id ?? undefined,
          exam_name: item.exam_name ?? undefined,
          description: item.description ?? undefined,
        });

        if (key) {
          cumulativePaidByKey.set(key, roundCurrency(alreadyPaid + itemAmount));
        }
      }

      if (conflicts.length > 0) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          {
            success: false,
            error: `Duplicate Payment conflict detected:\n${conflicts.join('\n')}`,
            conflicts,
          },
          { status: 409 }
        );
      }

      // 6. Check calculation chain & discounts
      const grossPayable = roundCurrency(total_amount_due + parsedFine);
      if (parsedDiscount > grossPayable) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          { success: false, error: 'Discount cannot exceed payable fee amount' },
          { status: 400 }
        );
      }

      const netPayable = roundCurrency(grossPayable - parsedDiscount);
      if (parsedAmountPaid > netPayable) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        return NextResponse.json(
          {
            success: false,
            error: `Amount paid (BDT ${parsedAmountPaid}) cannot exceed net payable (BDT ${netPayable}). Overpayment is not allowed.`,
          },
          { status: 400 }
        );
      }

      // 7. Generate Receipt Number & Order ID
      const receipt_number = await generateReceiptNumber(supabase, parsedYear);
      const feeTypes = [...new Set(validatedFeeDetails.map((f) => f.type))];
      const fee_type = feeTypes.length > 1 ? 'multiple' : feeTypes[0];
      const paymentDateIso = new Date().toISOString();
      const incomeCategory =
        fee_type === 'arrears'
          ? 'arrears'
          : fee_type === 'tuition'
            ? 'tuition'
            : ['mct_exam', 'semester_exam', 'exam'].includes(fee_type)
              ? 'exam_fee'
              : 'other';
      const incomeDescription = `Fees collected (${feeTypes.join(', ')}) - Receipt: ${receipt_number}`;
      const incomeMonth = primary_month || parseInt(bdMonthStr, 10);
      const orderId = generateDocumentCode('ORD', { year: parsedYear, length: 10 });

      let tuitionResult: InsertedTuitionRow | null = null;

      // 8. Preferred path: atomic Postgres RPC with student FOR UPDATE lock
      const { data: rpcData, error: rpcError } = await supabase.rpc('collect_tuition_atomic', {
        p_receipt_number: receipt_number,
        p_student_id: student_id,
        p_student_name: studentData.name,
        p_roll: studentData.roll,
        p_class_name: studentClassName,
        p_section: studentSection,
        p_fee_type: fee_type,
        p_fee_details: validatedFeeDetails,
        p_month: primary_month,
        p_year: parsedYear,
        p_amount_due: total_amount_due,
        p_amount_paid: parsedAmountPaid,
        p_discount: parsedDiscount,
        p_fine: parsedFine,
        p_payment_method: payment_method,
        p_collected_by: user?.id || null,
        p_payment_date: paymentDateIso,
        p_note: note || null,
        p_income_category: incomeCategory,
        p_income_description: incomeDescription,
        p_income_date: bdToday,
        p_income_month: incomeMonth,
        p_order_id: orderId,
        p_idempotency_key: idempotencyKey,
        p_actor_name: user?.email || 'Staff',
      });

      if (!rpcError && rpcData) {
        tuitionResult = rpcData as InsertedTuitionRow;
      } else if (rpcError && !isMissingRpcError(rpcError)) {
        if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
        const isLockedClosing = rpcError.code === '22023';
        const status =
          rpcError.code === '23505' || isLockedClosing ? 409 : rpcError.code === 'P0002' ? 404 : 500;
        const fallbackMsg = isLockedClosing
          ? 'Daily cash register is locked for this date. Unlock it from Daily Cash Closing before recording payments.'
          : status === 409
            ? 'Duplicate Payment conflict detected'
            : status === 404
              ? 'Student not found'
              : 'Failed to record tuition payment';
        return NextResponse.json(
          { success: false, error: isLockedClosing ? fallbackMsg : sanitizeApiError(rpcError, fallbackMsg) },
          { status }
        );
      } else {
        // Fallback for pre-migration DB or mock test harness
        const insertPayload: Record<string, unknown> = {
          receipt_number,
          student_id,
          student_name: studentData.name,
          roll: studentData.roll,
          class_name: studentClassName,
          section: studentSection,
          fee_type,
          fee_details: validatedFeeDetails,
          month: primary_month,
          year: parsedYear,
          amount_due: total_amount_due,
          amount_paid: parsedAmountPaid,
          discount: parsedDiscount,
          fine: parsedFine,
          payment_method,
          collected_by: user?.id || null,
          payment_date: paymentDateIso,
          note: note || null,
          status: 'completed',
        };

        const res1 = await supabase
          .from('tuition_payments')
          .insert(insertPayload as never)
          .select()
          .single();

        if (res1.error || !res1.data) {
          const fallbackPayload = { ...insertPayload };
          delete fallbackPayload.student_name;
          delete fallbackPayload.roll;
          delete fallbackPayload.status;
          const res2 = await supabase
            .from('tuition_payments')
            .insert(fallbackPayload as never)
            .select()
            .single();
          if (res2.error || !res2.data) {
            const corePayload = {
              receipt_number,
              student_id,
              class_name: studentClassName,
              section: studentSection,
              fee_type,
              fee_details: validatedFeeDetails as unknown as never,
              month: primary_month,
              year: parsedYear,
              amount_due: total_amount_due,
              amount_paid: parsedAmountPaid,
              discount: parsedDiscount,
              fine: parsedFine,
              payment_method,
              collected_by: user?.id || null,
              payment_date: paymentDateIso,
              note: note || null,
            };
            const res3 = await supabase
              .from('tuition_payments')
              .insert(corePayload)
              .select()
              .single();
            if (res3.error || !res3.data) {
              if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
              return NextResponse.json(
                {
                  success: false,
                  error: sanitizeApiError(res3.error, 'Failed to record tuition payment'),
                },
                { status: 500 }
              );
            }
            tuitionResult = res3.data as unknown as InsertedTuitionRow;
          } else {
            tuitionResult = res2.data as unknown as InsertedTuitionRow;
          }
        } else {
          tuitionResult = res1.data as unknown as InsertedTuitionRow;
        }

        // 9. Insert Synchronized Income Entry using Bangladesh local date (with compensating rollback on failure)
        const { error: incomeError } = await supabase.from('income_entries').insert({
          category: incomeCategory,
          amount: parsedAmountPaid,
          description: incomeDescription,
          received_from: student_id,
          payment_method,
          received_by: user?.id || null,
          income_date: bdToday,
          academic_year: parsedYear.toString(),
          month: incomeMonth,
          year: parsedYear,
          reference_type: 'tuition_payment',
          reference_id: tuitionResult.id,
        });

        if (incomeError) {
          await supabase.from('tuition_payments').delete().eq('id', tuitionResult.id);
          if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            {
              success: false,
              error: sanitizeApiError(incomeError, 'Failed to synchronize income ledger entry'),
            },
            { status: 500 }
          );
        }

        // 10. Synchronize Payment Order Record (with compensating rollback on failure)
        const { error: orderError } = await supabase.from('payment_orders').insert({
          order_id: orderId,
          student_id,
          class_name: studentClassName,
          section: studentSection,
          amount_due: total_amount_due,
          amount_paid: parsedAmountPaid,
          discount: parsedDiscount,
          fine: parsedFine,
          currency: 'BDT',
          fee_type,
          fee_details: validatedFeeDetails as unknown as never,
          year: parsedYear,
          month: primary_month,
          status: 'SUCCESS',
          payment_method,
          gateway: 'counter',
          idempotency_key: idempotencyKey,
          collected_by: user.id,
          tuition_payment_id: tuitionResult.id,
          completed_at: paymentDateIso,
        });

        if (orderError) {
          await supabase.from('income_entries').delete().eq('reference_id', tuitionResult.id);
          await supabase.from('tuition_payments').delete().eq('id', tuitionResult.id);
          if (idempotencyKey) await releaseIdempotencyLock(lockDb, idempotencyKey, idempLockToken);
          return NextResponse.json(
            {
              success: false,
              error: sanitizeApiError(orderError, 'Failed to synchronize payment order record'),
            },
            { status: 500 }
          );
        }

        // 11. Record Audit Log
        await writeFinanceAuditLog(
          supabase,
          {
            actor_id: user?.id || null,
            actor_name: user?.email || 'Staff',
            action: 'CREATE_TUITION_PAYMENT',
            target_table: 'tuition_payments',
            target_id: tuitionResult.id,
            details: {
              receipt_number,
              student_id,
              student_name: studentData.name,
              amount_paid: parsedAmountPaid,
              amount_due: total_amount_due,
              discount: parsedDiscount,
              fine: parsedFine,
              payment_method,
            },
          },
          'tuition/collect'
        );
      }

      // Reconcile matching student_fee_dues rows so generated dues stay in sync with counter collections
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const duesDb = supabase as unknown as { from: (t: string) => any };
        const { data: openDues } = await duesDb
          .from('student_fee_dues')
          .select('id, fee_type_code, month, year, net_amount, paid_amount, status')
          .eq('student_id', student_id)
          .eq('year', parsedYear)
          .in('status', ['due', 'partial'])
          .order('month', { ascending: true });

        if (Array.isArray(openDues) && openDues.length > 0) {
          let remainingCredit = parsedAmountPaid + parsedDiscount;
          for (const due of openDues as Array<{
            id: string;
            fee_type_code: string;
            month: number | null;
            net_amount: number;
            paid_amount: number;
          }>) {
            if (remainingCredit <= 0.005) break;
            const matchesItem = validatedFeeDetails.some((fd) => {
              const fdType = String(fd.type || '').toLowerCase().trim();
              const dueType = String(due.fee_type_code || '').toLowerCase().trim();
              const typeMatches =
                fdType === dueType ||
                (dueType === 'tuition' && (fdType === 'tuition' || fdType === 'tuition fee'));
              const monthMatches = due.month == null || Number(fd.month) === Number(due.month);
              return typeMatches && monthMatches;
            });
            if (!matchesItem) continue;

            const currentPaid = Number(due.paid_amount || 0);
            const netAmt = Number(due.net_amount || 0);
            const owed = Math.max(0, roundCurrency(netAmt - currentPaid));
            if (owed <= 0) continue;

            const applied = Math.min(owed, roundCurrency(remainingCredit));
            const nextPaid = roundCurrency(currentPaid + applied);
            const nextStatus = nextPaid >= netAmt - 0.005 ? 'paid' : 'partial';
            remainingCredit = roundCurrency(remainingCredit - applied);

            await duesDb
              .from('student_fee_dues')
              .update({ paid_amount: nextPaid, status: nextStatus })
              .eq('id', due.id);
          }
        }
      } catch {
        // Non-blocking: student_fee_dues may not exist in older fixtures
      }

      // 11b. Resolve settled exam fees from actual saved DB state so post-payment UI
      // can offer "Print Admit Card" strictly for fully settled exam(s) of this student.
      let settledAdmitCardExams: SettledAdmitCardExam[] = [];
      const hasExamFeeItem = validatedFeeDetails.some((fd) => isPerExamFee(fd.type));
      if (hasExamFeeItem && tuitionResult) {
        try {
          const readDb = tryCreateAdminClient(supabase);
          const [examsRes, activeFeeRes, savedPaymentsRes] = await Promise.all([
            readDb.from('exams').select('id, name, exam_type, term'),
            readDb
              .from('fee_structure')
              .select('class_name, fee_type, amount, academic_year, is_active')
              .eq('is_active', true),
            readDb
              .from('tuition_payments')
              .select(
                'id, receipt_number, student_id, year, month, fee_type, payment_date, amount_due, amount_paid, fine, discount, status, note, void_reason, fee_details'
              )
              .eq('student_id', student_id)
              .eq('year', parsedYear),
          ]);

          if (examsRes.error || activeFeeRes.error || savedPaymentsRes.error) {
            console.warn('[tuition/collect] Admit card settlement lookup error:', {
              examsError: examsRes.error?.message,
              feeError: activeFeeRes.error?.message,
              paymentsError: savedPaymentsRes.error?.message,
            });
            settledAdmitCardExams = [];
          } else {
            const dbExams = (examsRes.data || []) as AdmitExamDescriptor[];
            const dbFeeStructures = (
              activeFeeRes.data && activeFeeRes.data.length > 0
                ? activeFeeRes.data
                : (allYearFees || []).map((f) => ({
                    ...f,
                    academic_year: parsedYear.toString(),
                    is_active: true,
                  }))
            ) as AdmitFeeStructureRow[];
            const savedPayments = (savedPaymentsRes.data || []) as (PaymentRecord & {
              receipt_number?: string | null;
            })[];

            const savedCurrentPayment: PaymentRecord & { receipt_number?: string | null } =
              savedPayments.find(
                (p) =>
                  (tuitionResult?.id && p.id === tuitionResult.id) ||
                  p.receipt_number === receipt_number
              ) || {
                id: tuitionResult.id,
                receipt_number,
                student_id,
                year: parsedYear,
                month: primary_month,
                fee_type,
                payment_date: paymentDateIso,
                amount_due: total_amount_due,
                amount_paid: parsedAmountPaid,
                fine: parsedFine,
                discount: parsedDiscount,
                status: 'completed',
                note: note || null,
                void_reason: null,
                fee_details: validatedFeeDetails,
              };

            settledAdmitCardExams = resolveSettledAdmitCardExams({
              studentId: student_id,
              className: studentClassName,
              academicYear: parsedYear,
              payment: savedCurrentPayment,
              allStudentPayments: savedPayments.length > 0 ? savedPayments : [savedCurrentPayment],
              feeStructures: dbFeeStructures,
              exams: dbExams,
            });
          }
        } catch (err: unknown) {
          console.warn('[tuition/collect] Admit card settlement check warning:', err);
          settledAdmitCardExams = [];
        }
      }

      // 12. SMS Confirmation (Fire-and-forget)
      try {
        const { data: schoolData } = await supabase
          .from('school_info')
          .select('name')
          .limit(1)
          .maybeSingle();

        if (studentData?.phone) {
          runInBackground(
            sendPaymentConfirmationSms({
              phone: studentData.phone,
              studentName: studentData.name,
              amount: parsedAmountPaid,
              receiptNumber: receipt_number,
              schoolName: schoolData?.name,
            }).catch((err: unknown) => {
              console.warn('[tuition/collect] SMS notification warning:', err);
            })
          );
        }
      } catch (err: unknown) {
        console.warn('[tuition/collect] SMS school lookup warning:', err);
      }

      const responsePayload = {
        success: true,
        data: tuitionResult,
        settled_admit_card_exams: settledAdmitCardExams,
      } as unknown as ApiResponse<TuitionPayment> & {
        settled_admit_card_exams: SettledAdmitCardExam[];
      };

      if (idempotencyKey) {
        await completeIdempotencyLock(lockDb, idempotencyKey, 200, responsePayload, idempLockToken);
      }

      return NextResponse.json(responsePayload);
    });
  } catch (error: unknown) {
    const releaseDb = idempClient ?? authContext?.supabase ?? null;
    if (idempLockAcquired && idempotencyKey && releaseDb) {
      await releaseIdempotencyLock(releaseDb, idempotencyKey, idempLockToken);
    }
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { SCHOOL_INFO_COLUMNS } from '@/lib/supabase/select-columns';
import {
  generateSlipNumber,
  getBangladeshLocalDateString,
  getMonthName,
  isMissingRpcError,
  isPaymentVoid,
  roundCurrency,
  withFinanceLock,
} from '@/lib/finance-utils';
import { formatZodError, salaryPaySchema } from '@/lib/schemas/api';
import { writeFinanceAuditLog } from '@/lib/finance-audit';
import { sendSalaryConfirmationSms } from '@/lib/sms-gateway';
import { runInBackground } from '@/lib/cloudflare-runtime';

export async function POST(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase } = auth;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const parsed = salaryPaySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const { staff_id, month: parsedMonth, year: parsedYear, payment_method, note } = parsed.data;

    return await withFinanceLock(`salary_pay:staff:${staff_id}:${parsedYear}:${parsedMonth}`, async () => {
      // 1. Fetch Staff Salary Config from staff_salary_configs
      const { data: config, error: configError } = await supabase
        .from('staff_salary_configs')
        .select('id,staff_id,basic_salary,allowances,deductions,effective_from,is_active,created_at')
        .eq('staff_id', staff_id)
        .eq('is_active', true)
        .maybeSingle();

      if (configError || !config) {
        return NextResponse.json(
          { success: false, error: 'Active salary configuration not found for this staff member' },
          { status: 404 }
        );
      }

      // 2. Check if already paid (ignore cancelled/voided vouchers so re-disbursal is allowed)
      const { data: existingRows } = await supabase
        .from('staff_salary_payments')
        .select('id, slip_number, status, cancel_reason')
        .match({ staff_id, month: parsedMonth, year: parsedYear });

      const existing = (existingRows || []).find((row) => !isPaymentVoid(row));

      if (existing) {
        return NextResponse.json(
          {
            success: false,
            error: `Salary for ${getMonthName(parsedMonth)} ${parsedYear} is already paid (Slip: ${existing.slip_number})`,
          },
          { status: 409 }
        );
      }

      // 3. Calculate gross and net (guard against corrupted negative or non-finite components)
      const basicSalaryNum = Number(config.basic_salary);
      if (!Number.isFinite(basicSalaryNum) || basicSalaryNum < 0) {
        return NextResponse.json(
          { success: false, error: 'Invalid basic salary in salary configuration' },
          { status: 400 }
        );
      }
      const sumValuesSafe = (obj: Record<string, unknown> | null | undefined): number | null => {
        let total = 0;
        for (const val of Object.values(obj || {})) {
          const n = Number(val ?? 0);
          if (!Number.isFinite(n) || n < 0) return null;
          total += n;
        }
        return roundCurrency(total);
      };
      const totalAllowances = sumValuesSafe(config.allowances as Record<string, unknown>);
      const totalDeductions = sumValuesSafe(config.deductions as Record<string, unknown>);
      if (totalAllowances === null || totalDeductions === null) {
        return NextResponse.json(
          { success: false, error: 'Salary structure contains invalid allowance or deduction amounts' },
          { status: 400 }
        );
      }

      const gross_salary = roundCurrency(basicSalaryNum + totalAllowances);
      const net_salary = roundCurrency(gross_salary - totalDeductions);

      if (net_salary <= 0) {
        return NextResponse.json(
          { success: false, error: 'Net salary must be greater than zero' },
          { status: 400 }
        );
      }

      // Fetch staff info
      const { data: staff, error: staffError } = await supabase
        .from('staffs')
        .select('name, designation, phone')
        .eq('id', staff_id)
        .maybeSingle();

      if (staffError) throw staffError;
      if (!staff) {
        return NextResponse.json(
          { success: false, error: 'Staff record not found' },
          { status: 404 }
        );
      }

      // 4. Generate Slip Number & execute atomic disbursal RPC (with fallback for test mocks)
      const slip_number = await generateSlipNumber(supabase, parsedYear, true);
      const bdDate = getBangladeshLocalDateString();
      const monthName = getMonthName(parsedMonth);
      const paymentIso = new Date().toISOString();

      let salaryResult: Record<string, unknown> | null = null;
      const { data: rpcPayment, error: rpcErr } = await supabase.rpc(
        'disburse_staff_salary_atomic',
        {
          p_slip_number: slip_number,
          p_staff_id: staff_id,
          p_month: parsedMonth,
          p_year: parsedYear,
          p_basic_salary: Number(config.basic_salary),
          p_allowances: config.allowances,
          p_deductions: config.deductions,
          p_gross_salary: gross_salary,
          p_net_salary: net_salary,
          p_payment_method: payment_method,
          p_paid_by: user.id,
          p_payment_date: paymentIso,
          p_expense_date: bdDate,
          p_note: note || null,
          p_staff_name: staff.name,
          p_month_name: monthName,
          p_actor_name: user?.email || 'Staff',
        }
      );

      if (!rpcErr && rpcPayment) {
        salaryResult = rpcPayment as Record<string, unknown>;
      } else if (rpcErr && !isMissingRpcError(rpcErr)) {
        const isLockedClosing =
          rpcErr.code === '22023' &&
          typeof rpcErr.message === 'string' &&
          rpcErr.message.toLowerCase().includes('locked');
        const status =
          rpcErr.code === '23505' || isLockedClosing
            ? 409
            : rpcErr.code === 'P0002'
              ? 404
              : rpcErr.code === '42501'
                ? 403
                : rpcErr.code === '22003' || rpcErr.code === '22023'
                  ? 400
                  : 500;
        const message = isLockedClosing
          ? 'Daily cash register for today is locked. Unlock it from Daily Cash Closing before disbursing salaries.'
          : rpcErr.code === '23505'
            ? `Salary for ${monthName} ${parsedYear} is already paid`
            : sanitizeApiError(rpcErr, 'Failed to disburse staff salary');
        return NextResponse.json(
          { success: false, error: message },
          { status }
        );
      } else {
        // 5. Fallback non-RPC path
        const { data: insertedSalary, error: insertError } = await supabase
          .from('staff_salary_payments')
          .insert({
            slip_number,
            staff_id,
            month: parsedMonth,
            year: parsedYear,
            basic_salary: Number(config.basic_salary),
            allowances: config.allowances,
            deductions: config.deductions,
            gross_salary,
            net_salary,
            payment_method,
            paid_by: user.id,
            payment_date: paymentIso,
            note: note || null,
          })
          .select('*')
          .single();

        if (insertError) throw insertError;
        salaryResult = insertedSalary as unknown as Record<string, unknown>;

        // 6. Automatically add synchronized expense entry using Asia/Dhaka business date
        const expensePayload = {
          category: 'salary',
          amount: net_salary,
          description: `Staff salary paid to ${staff.name} for ${monthName} ${parsedYear} (Slip: ${slip_number})`,
          payment_method,
          paid_by: user?.id || null,
          expense_date: bdDate,
          month: parsedMonth,
          year: parsedYear,
        };

        try {
          const { error: expErr } = await supabase.from('expense_entries').insert({
            ...expensePayload,
            reference_type: 'staff_salary_payment',
            reference_id: String(salaryResult.id),
          });
          if (expErr) {
            await supabase.from('expense_entries').insert(expensePayload);
          }
        } catch {
          await supabase.from('expense_entries').insert(expensePayload);
        }

        // 7. Audit Log
        await writeFinanceAuditLog(
          supabase,
          {
            actor_id: user?.id || null,
            actor_name: user?.email || 'Staff',
            action: 'PAY_STAFF_SALARY',
            target_table: 'staff_salary_payments',
            target_id: String(salaryResult.id),
            details: {
              slip_number,
              staff_id,
              staff_name: staff.name,
              month: parsedMonth,
              year: parsedYear,
              net_salary,
              payment_method,
            },
          },
          'staff-salary/pay'
        );
      }

      // 8. Fetch School Info
      const { data: school } = await supabase
        .from('school_info')
        .select(SCHOOL_INFO_COLUMNS)
        .maybeSingle();

      // 9. SMS Confirmation (Fire-and-forget)
      try {
        if (staff.phone) {
          runInBackground(
            sendSalaryConfirmationSms({
              phone: staff.phone,
              staffName: staff.name,
              netSalary: net_salary,
              month: getMonthName(parsedMonth),
              year: parsedYear,
              slipNumber: slip_number,
              schoolName: school?.name,
            }).catch((err: unknown) => {
              console.warn('[staff-salary/pay] SMS notification warning:', err);
            })
          );
        }
      } catch (err: unknown) {
        console.warn('[staff-salary/pay] SMS warning:', err);
      }

      return NextResponse.json({ success: true, data: { ...salaryResult, staff, school } });
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

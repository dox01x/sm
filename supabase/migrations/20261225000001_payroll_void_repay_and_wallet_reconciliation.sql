-- ==============================================================================
-- MIGRATION: 20261225000001_payroll_void_repay_and_wallet_reconciliation.sql
-- DESCRIPTION:
--   1. Replaces unconditional (staff_id, month, year) unique constraints on
--      salary_payments and staff_salary_payments with partial unique indexes
--      excluding cancelled vouchers so voided salaries can be safely re-paid.
--   2. Updates disburse_teacher_salary_atomic and disburse_staff_salary_atomic
--      to ignore cancelled rows when checking for duplicate monthly payments.
--   3. Fixes cancel_salary_payment_atomic to use Asia/Dhaka business date,
--      human-readable English month name, payroll month/year alignment, and row lock.
--   4. Fixes get_wallet_balances() to exclude salary_reversal / staff_salary_reversal
--      from v_other_in so cancelling a salary does not double-credit wallets.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Partial unique indexes (allow re-disbursal after a voucher is cancelled)
-- ------------------------------------------------------------------------------
ALTER TABLE public.salary_payments
  DROP CONSTRAINT IF EXISTS unique_salary_payment;

CREATE UNIQUE INDEX IF NOT EXISTS uq_salary_payments_active_period
  ON public.salary_payments (staff_id, month, year)
  WHERE COALESCE(status, 'paid') <> 'cancelled';

ALTER TABLE public.staff_salary_payments
  DROP CONSTRAINT IF EXISTS unique_staff_salary_payment;

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_salary_payments_active_period
  ON public.staff_salary_payments (staff_id, month, year)
  WHERE COALESCE(status, 'paid') <> 'cancelled';

-- ------------------------------------------------------------------------------
-- 2. Atomic Teacher & Staff Salary Disbursal RPCs (ignore cancelled rows)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.disburse_teacher_salary_atomic(
  p_slip_number TEXT,
  p_staff_id UUID,
  p_month INTEGER,
  p_year INTEGER,
  p_basic_salary NUMERIC,
  p_allowances JSONB,
  p_deductions JSONB,
  p_gross_salary NUMERIC,
  p_net_salary NUMERIC,
  p_payment_method TEXT,
  p_paid_by UUID,
  p_payment_date TIMESTAMPTZ,
  p_expense_date DATE,
  p_note TEXT,
  p_staff_name TEXT,
  p_month_name TEXT,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.salary_payments%ROWTYPE;
  v_existing_slip TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  -- Lock teacher row to serialize concurrent monthly salary disbursals
  PERFORM 1 FROM public.teachers WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher record not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT slip_number INTO v_existing_slip
  FROM public.salary_payments
  WHERE staff_id = p_staff_id
    AND month = p_month
    AND year = p_year
    AND COALESCE(status, 'paid') <> 'cancelled'
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Salary for % % is already paid (Slip: %)', p_month_name, p_year, v_existing_slip
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.salary_payments (
    slip_number,
    staff_id,
    staff_type,
    month,
    year,
    basic_salary,
    allowances,
    deductions,
    gross_salary,
    net_salary,
    payment_method,
    paid_by,
    payment_date,
    note,
    status
  )
  VALUES (
    p_slip_number,
    p_staff_id,
    'teacher',
    p_month,
    p_year,
    p_basic_salary,
    COALESCE(p_allowances, '{}'::jsonb),
    COALESCE(p_deductions, '{}'::jsonb),
    p_gross_salary,
    p_net_salary,
    COALESCE(p_payment_method, 'cash'),
    p_paid_by,
    COALESCE(p_payment_date, now()),
    p_note,
    'paid'
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category,
    amount,
    description,
    payment_method,
    paid_by,
    expense_date,
    month,
    year,
    reference_type,
    reference_id
  )
  VALUES (
    'salary',
    p_net_salary,
    format('Salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Teacher'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'),
    p_paid_by,
    p_expense_date,
    p_month,
    p_year,
    'salary_payment',
    v_payment.id
  );

  INSERT INTO public.finance_audit_logs (
    actor_id,
    actor_name,
    action,
    target_table,
    target_id,
    details
  )
  VALUES (
    p_paid_by,
    COALESCE(p_actor_name, 'Staff'),
    'PAY_TEACHER_SALARY',
    'salary_payments',
    v_payment.id,
    jsonb_build_object(
      'slip_number', p_slip_number,
      'staff_id', p_staff_id,
      'teacher_name', p_staff_name,
      'month', p_month,
      'year', p_year,
      'net_salary', p_net_salary,
      'payment_method', p_payment_method
    )
  );

  RETURN to_jsonb(v_payment);
END;
$$;

CREATE OR REPLACE FUNCTION public.disburse_staff_salary_atomic(
  p_slip_number TEXT,
  p_staff_id UUID,
  p_month INTEGER,
  p_year INTEGER,
  p_basic_salary NUMERIC,
  p_allowances JSONB,
  p_deductions JSONB,
  p_gross_salary NUMERIC,
  p_net_salary NUMERIC,
  p_payment_method TEXT,
  p_paid_by UUID,
  p_payment_date TIMESTAMPTZ,
  p_expense_date DATE,
  p_note TEXT,
  p_staff_name TEXT,
  p_month_name TEXT,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.staff_salary_payments%ROWTYPE;
  v_existing_slip TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  -- Lock staff row to serialize concurrent monthly salary disbursals
  PERFORM 1 FROM public.staffs WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff record not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT slip_number INTO v_existing_slip
  FROM public.staff_salary_payments
  WHERE staff_id = p_staff_id
    AND month = p_month
    AND year = p_year
    AND COALESCE(status, 'paid') <> 'cancelled'
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Salary for % % is already paid (Slip: %)', p_month_name, p_year, v_existing_slip
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.staff_salary_payments (
    slip_number,
    staff_id,
    month,
    year,
    basic_salary,
    allowances,
    deductions,
    gross_salary,
    net_salary,
    payment_method,
    paid_by,
    payment_date,
    note,
    status
  )
  VALUES (
    p_slip_number,
    p_staff_id,
    p_month,
    p_year,
    p_basic_salary,
    COALESCE(p_allowances, '{}'::jsonb),
    COALESCE(p_deductions, '{}'::jsonb),
    p_gross_salary,
    p_net_salary,
    COALESCE(p_payment_method, 'cash'),
    p_paid_by,
    COALESCE(p_payment_date, now()),
    p_note,
    'paid'
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category,
    amount,
    description,
    payment_method,
    paid_by,
    expense_date,
    month,
    year,
    reference_type,
    reference_id
  )
  VALUES (
    'salary',
    p_net_salary,
    format('Staff salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Staff'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'),
    p_paid_by,
    p_expense_date,
    p_month,
    p_year,
    'staff_salary_payment',
    v_payment.id
  );

  INSERT INTO public.finance_audit_logs (
    actor_id,
    actor_name,
    action,
    target_table,
    target_id,
    details
  )
  VALUES (
    p_paid_by,
    COALESCE(p_actor_name, 'Staff'),
    'PAY_STAFF_SALARY',
    'staff_salary_payments',
    v_payment.id,
    jsonb_build_object(
      'slip_number', p_slip_number,
      'staff_id', p_staff_id,
      'staff_name', p_staff_name,
      'month', p_month,
      'year', p_year,
      'net_salary', p_net_salary,
      'payment_method', p_payment_method
    )
  );

  RETURN to_jsonb(v_payment);
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Cancel-Only Salary Payment Reversal (Asia/Dhaka date & readable month)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_salary_payment_atomic(
  p_payment_id UUID,
  p_is_staff BOOLEAN,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_reason TEXT := TRIM(COALESCE(p_reason, ''));
  v_slip TEXT;
  v_amount NUMERIC(12,2);
  v_method TEXT;
  v_month INT;
  v_year INT;
  v_month_name TEXT;
  v_bd_date DATE := (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT public.has_permission('payroll', 'edit')
     AND public.profile_role() NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF LENGTH(v_reason) < 3 THEN
    RAISE EXCEPTION 'A cancellation reason (at least 3 characters) is required.' USING ERRCODE = '22023';
  END IF;

  IF p_is_staff THEN
    UPDATE public.staff_salary_payments
    SET status = 'cancelled', cancel_reason = v_reason, cancelled_by = auth.uid(), cancelled_at = now()
    WHERE id = p_payment_id AND COALESCE(status, 'paid') <> 'cancelled'
    RETURNING slip_number, net_salary, COALESCE(payment_method, 'cash'), month, year
      INTO v_slip, v_amount, v_method, v_month, v_year;
  ELSE
    UPDATE public.salary_payments
    SET status = 'cancelled', cancel_reason = v_reason, cancelled_by = auth.uid(), cancelled_at = now()
    WHERE id = p_payment_id AND COALESCE(status, 'paid') <> 'cancelled'
    RETURNING slip_number, net_salary, COALESCE(payment_method, 'cash'), month, year
      INTO v_slip, v_amount, v_method, v_month, v_year;
  END IF;

  IF v_slip IS NULL THEN
    RAISE EXCEPTION 'Salary voucher not found or already cancelled.' USING ERRCODE = 'P0002';
  END IF;

  v_month_name := CASE
    WHEN v_month BETWEEN 1 AND 12 THEN TO_CHAR(make_date(COALESCE(v_year, EXTRACT(YEAR FROM v_bd_date)::INT), v_month, 1), 'FMMonth')
    ELSE COALESCE(v_month::TEXT, '')
  END;

  -- Post immutable reversing income entry so monthly/yearly income vs expense reconciles cleanly
  INSERT INTO public.income_entries (
    category, amount, description, received_from, payment_method, received_by,
    income_date, academic_year, month, year, reference_type, reference_id
  ) VALUES (
    'Salary Reversal',
    v_amount,
    format('Cancelled salary slip %s (%s %s). Reason: %s', v_slip, v_month_name, v_year, v_reason),
    'Payroll Reversal',
    v_method,
    auth.uid(),
    v_bd_date,
    v_year::TEXT,
    v_month,
    v_year,
    CASE WHEN p_is_staff THEN 'staff_salary_reversal' ELSE 'salary_reversal' END,
    p_payment_id::TEXT
  );

  PERFORM public.write_activity_log(
    'CANCEL',
    'payroll',
    CASE WHEN p_is_staff THEN 'staff_salary_payments' ELSE 'salary_payments' END,
    p_payment_id::TEXT,
    format('Cancelled salary slip %s (BDT %s). Reason: %s', v_slip, v_amount, v_reason)
  );

  RETURN jsonb_build_object(
    'slip_number', v_slip,
    'reversed_amount', v_amount,
    'status', 'cancelled'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Wallet Balances Reconciliation (prevent double-counting salary reversals)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_wallet_balances()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_wallets TEXT[] := ARRAY['cash', 'bkash', 'nagad', 'bank', 'other'];
  v_w TEXT;
  v_fee_in NUMERIC;
  v_other_in NUMERIC;
  v_exp_out NUMERIC;
  v_sal_out NUMERIC;
  v_xfer_in NUMERIC;
  v_xfer_out NUMERIC;
  v_total_fee_in NUMERIC := 0;
  v_total_other_in NUMERIC := 0;
  v_total_exp_out NUMERIC := 0;
  v_total_sal_out NUMERIC := 0;
  v_result JSONB := '{}'::jsonb;
  v_breakdown JSONB := '[]'::jsonb;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT public.has_permission('finance', 'view')
     AND public.profile_role() NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  FOREACH v_w IN ARRAY v_wallets LOOP
    SELECT COALESCE(SUM(amount_paid), 0) INTO v_fee_in
    FROM public.tuition_payments
    WHERE COALESCE(status, 'paid') <> 'void'
      AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w;

    -- Avoid double-counting tuition receipts AND salary reversals (cancelled salaries are already excluded from v_sal_out)
    SELECT COALESCE(SUM(amount), 0) INTO v_other_in
    FROM public.income_entries
    WHERE COALESCE(reference_type, '') NOT IN ('tuition_payment', 'tuition', 'salary_reversal', 'staff_salary_reversal')
      AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w;

    SELECT COALESCE(SUM(amount), 0) INTO v_exp_out
    FROM public.expense_entries
    WHERE COALESCE(reference_type, '') NOT IN ('salary_payment', 'staff_salary_payment', 'salary')
      AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w;

    SELECT COALESCE(
      (SELECT COALESCE(SUM(net_salary), 0) FROM public.salary_payments WHERE COALESCE(status, 'paid') <> 'cancelled' AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w) +
      (SELECT COALESCE(SUM(net_salary), 0) FROM public.staff_salary_payments WHERE COALESCE(status, 'paid') <> 'cancelled' AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w),
      0
    ) INTO v_sal_out;

    SELECT COALESCE(SUM(amount), 0) INTO v_xfer_in FROM public.wallet_transfers WHERE to_wallet = v_w;
    SELECT COALESCE(SUM(amount), 0) INTO v_xfer_out FROM public.wallet_transfers WHERE from_wallet = v_w;

    v_total_fee_in := v_total_fee_in + v_fee_in;
    v_total_other_in := v_total_other_in + v_other_in;
    v_total_exp_out := v_total_exp_out + v_exp_out;
    v_total_sal_out := v_total_sal_out + v_sal_out;

    v_result := v_result || jsonb_build_object(v_w, ROUND(v_fee_in + v_other_in + v_xfer_in - v_exp_out - v_sal_out - v_xfer_out, 2));
    v_breakdown := v_breakdown || jsonb_build_array(jsonb_build_object(
      'wallet', v_w,
      'fee_in', ROUND(v_fee_in, 2),
      'other_in', ROUND(v_other_in, 2),
      'transfers_in', ROUND(v_xfer_in, 2),
      'expense_out', ROUND(v_exp_out, 2),
      'salary_out', ROUND(v_sal_out, 2),
      'transfers_out', ROUND(v_xfer_out, 2),
      'balance', ROUND(v_fee_in + v_other_in + v_xfer_in - v_exp_out - v_sal_out - v_xfer_out, 2)
    ));
  END LOOP;

  RETURN jsonb_build_object(
    'wallets', v_result,
    'breakdown', v_breakdown,
    'totals', jsonb_build_object(
      'fee_in', ROUND(v_total_fee_in, 2),
      'other_in', ROUND(v_total_other_in, 2),
      'expense_out', ROUND(v_total_exp_out, 2),
      'salary_out', ROUND(v_total_sal_out, 2),
      'net_in_hand', ROUND(v_total_fee_in + v_total_other_in - v_total_exp_out - v_total_sal_out, 2)
    )
  );
END;
$$;

COMMIT;

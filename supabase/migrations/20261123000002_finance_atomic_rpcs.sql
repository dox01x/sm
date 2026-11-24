-- ==============================================================================
-- MIGRATION: 20261123000002_finance_atomic_rpcs.sql
-- DESCRIPTION: Atomic Postgres RPCs with row-level FOR UPDATE locking for
--              tuition collection, payment refunds, tuition voiding, and
--              teacher/staff payroll disbursal.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Atomic Tuition Collection RPC (locks student row FOR UPDATE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.collect_tuition_atomic(
  p_receipt_number TEXT,
  p_student_id UUID,
  p_student_name TEXT,
  p_roll TEXT,
  p_class_name TEXT,
  p_section TEXT,
  p_fee_type TEXT,
  p_fee_details JSONB,
  p_month INTEGER,
  p_year INTEGER,
  p_amount_due NUMERIC,
  p_amount_paid NUMERIC,
  p_discount NUMERIC,
  p_fine NUMERIC,
  p_payment_method TEXT,
  p_collected_by UUID,
  p_payment_date TIMESTAMPTZ,
  p_note TEXT,
  p_income_category TEXT,
  p_income_description TEXT,
  p_income_date DATE,
  p_income_month INTEGER,
  p_order_id TEXT,
  p_idempotency_key TEXT,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_lock UUID;
  v_tuition public.tuition_payments%ROWTYPE;
  v_item JSONB;
  v_item_type TEXT;
  v_item_month INTEGER;
  v_item_year INTEGER;
  v_item_amount NUMERIC;
  v_scheduled_rate NUMERIC;
  v_existing_paid NUMERIC;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  -- Serialize concurrent collections for the same student
  SELECT id INTO v_student_lock
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = 'P0002';
  END IF;

  -- In-lock TOCTOU guard: verify each submitted fee item against active fee_structure & settled payments
  IF p_fee_details IS NOT NULL AND jsonb_typeof(p_fee_details) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_fee_details)
    LOOP
      v_item_type := LOWER(TRIM(COALESCE(v_item->>'type', '')));
      v_item_month := NULLIF(TRIM(COALESCE(v_item->>'month', '')), '')::INTEGER;
      v_item_year := COALESCE(NULLIF(TRIM(COALESCE(v_item->>'year', '')), '')::INTEGER, p_year);
      v_item_amount := COALESCE((v_item->>'amount')::NUMERIC, 0);

      IF v_item_type <> '' AND v_item_type <> 'arrears' THEN
        SELECT amount INTO v_scheduled_rate
        FROM public.fee_structure
        WHERE LOWER(TRIM(class_name)) = LOWER(TRIM(p_class_name))
          AND LOWER(TRIM(fee_type)) = v_item_type
          AND academic_year = v_item_year::TEXT
          AND is_active = TRUE
        LIMIT 1;

        IF v_scheduled_rate IS NOT NULL AND v_scheduled_rate > 0 AND v_item_month IS NOT NULL THEN
          SELECT COALESCE(SUM(
            GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
          ), 0)
          INTO v_existing_paid
          FROM public.tuition_payments tp
          WHERE tp.student_id = p_student_id
            AND tp.year = v_item_year
            AND COALESCE(tp.status, 'completed') NOT IN ('void', 'refunded')
            AND (
              (tp.month = v_item_month AND LOWER(TRIM(tp.fee_type)) = v_item_type)
              OR EXISTS (
                SELECT 1
                FROM jsonb_array_elements(
                  CASE WHEN jsonb_typeof(tp.fee_details) = 'array' THEN tp.fee_details ELSE '[]'::jsonb END
                ) fd
                WHERE LOWER(TRIM(COALESCE(fd->>'type', ''))) = v_item_type
                  AND NULLIF(TRIM(COALESCE(fd->>'month', '')), '')::INTEGER = v_item_month
              )
            );

          IF v_existing_paid >= v_scheduled_rate OR (v_existing_paid + v_item_amount) > v_scheduled_rate THEN
            RAISE EXCEPTION 'Duplicate/Overpayment conflict detected for % (month %)', v_item_type, v_item_month
              USING ERRCODE = '23505';
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  INSERT INTO public.tuition_payments (
    receipt_number,
    student_id,
    student_name,
    roll,
    class_name,
    section,
    fee_type,
    fee_details,
    month,
    year,
    amount_due,
    amount_paid,
    discount,
    fine,
    payment_method,
    collected_by,
    payment_date,
    note,
    status
  )
  VALUES (
    p_receipt_number,
    p_student_id,
    p_student_name,
    p_roll,
    p_class_name,
    p_section,
    p_fee_type,
    COALESCE(p_fee_details, '[]'::jsonb),
    p_month,
    p_year,
    p_amount_due,
    p_amount_paid,
    COALESCE(p_discount, 0),
    COALESCE(p_fine, 0),
    COALESCE(p_payment_method, 'cash'),
    p_collected_by,
    COALESCE(p_payment_date, now()),
    p_note,
    'completed'
  )
  RETURNING * INTO v_tuition;

  INSERT INTO public.income_entries (
    category,
    amount,
    description,
    received_from,
    payment_method,
    received_by,
    income_date,
    academic_year,
    month,
    year,
    reference_type,
    reference_id
  )
  VALUES (
    COALESCE(p_income_category, 'tuition'),
    p_amount_paid,
    p_income_description,
    p_student_id::TEXT,
    COALESCE(p_payment_method, 'cash'),
    p_collected_by,
    p_income_date,
    p_year::TEXT,
    p_income_month,
    p_year,
    'tuition_payment',
    v_tuition.id
  );

  INSERT INTO public.payment_orders (
    order_id,
    student_id,
    class_name,
    section,
    amount_due,
    amount_paid,
    discount,
    fine,
    currency,
    fee_type,
    fee_details,
    year,
    month,
    status,
    payment_method,
    gateway,
    idempotency_key,
    collected_by,
    tuition_payment_id,
    completed_at
  )
  VALUES (
    p_order_id,
    p_student_id,
    p_class_name,
    p_section,
    p_amount_due,
    p_amount_paid,
    COALESCE(p_discount, 0),
    COALESCE(p_fine, 0),
    'BDT',
    p_fee_type,
    COALESCE(p_fee_details, '[]'::jsonb),
    p_year,
    p_month,
    'SUCCESS',
    COALESCE(p_payment_method, 'cash'),
    'counter',
    p_idempotency_key,
    p_collected_by,
    v_tuition.id,
    COALESCE(p_payment_date, now())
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
    p_collected_by,
    COALESCE(p_actor_name, 'Staff'),
    'CREATE_TUITION_PAYMENT',
    'tuition_payments',
    v_tuition.id,
    jsonb_build_object(
      'receipt_number', p_receipt_number,
      'student_id', p_student_id,
      'student_name', p_student_name,
      'amount_paid', p_amount_paid,
      'amount_due', p_amount_due,
      'discount', COALESCE(p_discount, 0),
      'fine', COALESCE(p_fine, 0),
      'payment_method', COALESCE(p_payment_method, 'cash')
    )
  );

  RETURN to_jsonb(v_tuition);
END;
$$;

REVOKE ALL ON FUNCTION public.collect_tuition_atomic(
  TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER, INTEGER,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, TEXT,
  TEXT, TEXT, DATE, INTEGER, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.collect_tuition_atomic(
  TEXT, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, INTEGER, INTEGER,
  NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, TEXT,
  TEXT, TEXT, DATE, INTEGER, TEXT, TEXT, TEXT
) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. Atomic Payment Refund RPC (locks tuition_payments / payment_orders FOR UPDATE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_payment_refund_atomic(
  p_refund_id TEXT,
  p_payment_order_id UUID,
  p_tuition_payment_id UUID,
  p_amount NUMERIC,
  p_reason TEXT,
  p_gateway TEXT,
  p_gateway_refund_id TEXT,
  p_gateway_response JSONB,
  p_refunded_by UUID,
  p_actor_name TEXT,
  p_idempotency_key TEXT,
  p_expense_date DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tp public.tuition_payments%ROWTYPE;
  v_po public.payment_orders%ROWTYPE;
  v_has_tp BOOLEAN := FALSE;
  v_has_po BOOLEAN := FALSE;
  v_prev_refunded NUMERIC := 0;
  v_original_paid NUMERIC := 0;
  v_remaining NUMERIC := 0;
  v_new_total_refunded NUMERIC := 0;
  v_is_full_refund BOOLEAN := FALSE;
  v_target_order_status TEXT;
  v_refund_tag TEXT;
  v_updated_note TEXT;
  v_inserted_refund public.payment_refunds%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  IF p_tuition_payment_id IS NOT NULL THEN
    SELECT * INTO v_tp
    FROM public.tuition_payments
    WHERE id = p_tuition_payment_id
    FOR UPDATE;
    v_has_tp := FOUND;
  END IF;

  IF p_payment_order_id IS NOT NULL THEN
    SELECT * INTO v_po
    FROM public.payment_orders
    WHERE id = p_payment_order_id
    FOR UPDATE;
    v_has_po := FOUND;
  ELSIF v_has_tp THEN
    SELECT * INTO v_po
    FROM public.payment_orders
    WHERE tuition_payment_id = v_tp.id
    FOR UPDATE;
    v_has_po := FOUND;
  END IF;

  IF NOT v_has_tp AND v_has_po AND v_po.tuition_payment_id IS NOT NULL THEN
    SELECT * INTO v_tp
    FROM public.tuition_payments
    WHERE id = v_po.tuition_payment_id
    FOR UPDATE;
    v_has_tp := FOUND;
  END IF;

  IF NOT v_has_tp AND NOT v_has_po THEN
    RAISE EXCEPTION 'Target payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_has_tp AND COALESCE(v_tp.status, 'completed') IN ('void', 'refunded') THEN
    RAISE EXCEPTION 'This payment has already been refunded or voided' USING ERRCODE = '23505';
  END IF;

  SELECT COALESCE(ROUND(SUM(amount)::numeric, 2), 0)
  INTO v_prev_refunded
  FROM public.payment_refunds
  WHERE status = 'COMPLETED'
    AND (
      (v_has_tp AND tuition_payment_id = v_tp.id)
      OR (v_has_po AND payment_order_id = v_po.id)
    );

  IF v_has_tp THEN
    IF COALESCE(v_tp.note, '') LIKE '%[Partial Refund%' THEN
      v_original_paid := ROUND(COALESCE(v_tp.amount_paid, 0)::numeric + v_prev_refunded, 2);
    ELSE
      v_original_paid := ROUND(COALESCE(v_tp.amount_paid, 0)::numeric, 2);
    END IF;
  ELSE
    v_original_paid := ROUND(COALESCE(v_po.amount_paid, 0)::numeric, 2);
  END IF;

  v_remaining := ROUND(v_original_paid - v_prev_refunded, 2);
  IF p_amount > v_remaining THEN
    RAISE EXCEPTION 'Requested refund (BDT %) exceeds remaining refundable balance (BDT %)', p_amount, v_remaining
      USING ERRCODE = '22003';
  END IF;

  v_new_total_refunded := ROUND(v_prev_refunded + p_amount, 2);
  v_is_full_refund := v_new_total_refunded >= v_original_paid;
  v_target_order_status := CASE WHEN v_is_full_refund THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END;

  INSERT INTO public.payment_refunds (
    refund_id,
    payment_order_id,
    tuition_payment_id,
    amount,
    reason,
    gateway,
    gateway_refund_id,
    gateway_response,
    status,
    refunded_by,
    idempotency_key
  )
  VALUES (
    p_refund_id,
    CASE WHEN v_has_po THEN v_po.id ELSE NULL END,
    CASE WHEN v_has_tp THEN v_tp.id ELSE NULL END,
    p_amount,
    p_reason,
    COALESCE(p_gateway, 'counter'),
    p_gateway_refund_id,
    p_gateway_response,
    'COMPLETED',
    p_refunded_by,
    p_idempotency_key
  )
  RETURNING * INTO v_inserted_refund;

  IF v_has_po THEN
    UPDATE public.payment_orders
    SET status = v_target_order_status,
        updated_at = now()
    WHERE id = v_po.id;
  END IF;

  IF v_has_tp THEN
    v_refund_tag := CASE
      WHEN v_is_full_refund THEN format('[Full Refund BDT %s (%s) - Reason: %s]', p_amount, p_refund_id, p_reason)
      ELSE format('[Partial Refund BDT %s (%s) - Reason: %s]', p_amount, p_refund_id, p_reason)
    END;
    v_updated_note := CASE
      WHEN TRIM(COALESCE(v_tp.note, '')) <> '' THEN TRIM(v_tp.note) || ' | ' || v_refund_tag
      ELSE v_refund_tag
    END;

    UPDATE public.tuition_payments
    SET status = CASE WHEN v_is_full_refund THEN 'refunded' ELSE 'completed' END,
        amount_paid = CASE
          WHEN v_is_full_refund THEN v_tp.amount_paid
          ELSE GREATEST(0, ROUND(v_original_paid - v_new_total_refunded, 2))
        END,
        note = v_updated_note,
        void_reason = CASE
          WHEN v_is_full_refund THEN format('Full refund (%s): %s', p_refund_id, p_reason)
          ELSE v_tp.void_reason
        END
    WHERE id = v_tp.id;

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
      'other',
      p_amount,
      format('Fee Refund (%s) - Receipt: %s [%s]', p_reason, v_tp.receipt_number, p_refund_id),
      COALESCE(v_tp.payment_method, 'cash'),
      p_refunded_by,
      p_expense_date,
      EXTRACT(MONTH FROM p_expense_date)::INTEGER,
      EXTRACT(YEAR FROM p_expense_date)::INTEGER,
      'tuition_payment',
      v_tp.id
    );
  END IF;

  INSERT INTO public.finance_audit_logs (
    actor_id,
    actor_name,
    action,
    target_table,
    target_id,
    details
  )
  VALUES (
    p_refunded_by,
    COALESCE(p_actor_name, 'Staff'),
    'PROCESS_PAYMENT_REFUND',
    'payment_refunds',
    v_inserted_refund.id,
    jsonb_build_object(
      'refund_id', p_refund_id,
      'amount', p_amount,
      'reason', p_reason,
      'is_full_refund', v_is_full_refund,
      'gateway', COALESCE(p_gateway, 'counter')
    )
  );

  RETURN to_jsonb(v_inserted_refund);
END;
$$;

REVOKE ALL ON FUNCTION public.process_payment_refund_atomic(
  TEXT, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, JSONB, UUID, TEXT, TEXT, DATE
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_payment_refund_atomic(
  TEXT, UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, JSONB, UUID, TEXT, TEXT, DATE
) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. Atomic Tuition Void RPC (locks tuition_payments FOR UPDATE, strict reference_id delete)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.void_tuition_payment_atomic(
  p_payment_id UUID,
  p_reason TEXT,
  p_actor_id UUID,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tp public.tuition_payments%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  SELECT * INTO v_tp
  FROM public.tuition_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_tp.status, '') IN ('void', 'refunded') THEN
    RAISE EXCEPTION 'This payment has already been voided or refunded' USING ERRCODE = '22023';
  END IF;

  UPDATE public.tuition_payments
  SET status = 'void',
      void_reason = TRIM(p_reason),
      voided_at = now(),
      voided_by = p_actor_id
  WHERE id = p_payment_id
  RETURNING * INTO v_tp;

  UPDATE public.payment_orders
  SET status = 'REFUNDED',
      failure_reason = 'Voided by accountant: ' || TRIM(p_reason),
      updated_at = now()
  WHERE tuition_payment_id = p_payment_id;

  -- Strictly delete by reference_id (never use unescaped ILIKE description matching)
  DELETE FROM public.income_entries
  WHERE reference_id = p_payment_id;

  INSERT INTO public.finance_audit_logs (
    actor_id,
    actor_name,
    action,
    target_table,
    target_id,
    details
  )
  VALUES (
    p_actor_id,
    COALESCE(p_actor_name, 'Staff'),
    'VOID_TUITION_PAYMENT',
    'tuition_payments',
    p_payment_id,
    jsonb_build_object(
      'receipt_number', v_tp.receipt_number,
      'student_id', v_tp.student_id,
      'amount_paid', v_tp.amount_paid,
      'void_reason', TRIM(p_reason)
    )
  );

  RETURN to_jsonb(v_tp);
END;
$$;

REVOKE ALL ON FUNCTION public.void_tuition_payment_atomic(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_tuition_payment_atomic(UUID, TEXT, UUID, TEXT) TO authenticated, service_role;

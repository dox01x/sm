-- Comprehensive Audit v3 Hardening Migration (2026-12-21)
-- Fixes:
--   1. Proportional per-item settlement calculation inside public.collect_tuition_atomic
--      with safe regex-guarded JSONB casts, ROUND(..., 2) matching JS currency rounding,
--      and legacy fee_details IS NULL fallback for non-monthly fees.
--   2. Narrow SECURITY DEFINER RPC public.mark_finance_document_printed(TEXT, UUID) so
--      tuition receipts and salary slips can record is_printed = true under SELECT-only RLS.
--   3. Allow accountants to re-lock previously unlocked rows in public.daily_cash_closings
--      while keeping unlock strictly restricted to super_admin/admin.

BEGIN;

-- 1. Fix multi-item partial payment over-counting & JSONB cast safety in collect_tuition_atomic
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
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_student_lock UUID;
  v_tuition public.tuition_payments%ROWTYPE;
  v_item JSONB;
  v_item_type TEXT;
  v_item_month INTEGER;
  v_item_year INTEGER;
  v_item_exam TEXT;
  v_item_amount NUMERIC;
  v_scheduled_rate NUMERIC;
  v_existing_paid NUMERIC;
  v_actor_id UUID;
  v_actor_name TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    v_actor_id := p_collected_by;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  ELSE
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  END IF;

  IF p_amount_due < 0 OR p_amount_paid < 0 OR COALESCE(p_discount, 0) < 0 OR COALESCE(p_fine, 0) < 0 THEN
    RAISE EXCEPTION 'Amounts must be non-negative' USING ERRCODE = '22003';
  END IF;

  IF p_fee_details IS NULL OR jsonb_typeof(p_fee_details) <> 'array' OR jsonb_array_length(p_fee_details) < 1 THEN
    RAISE EXCEPTION 'At least one fee detail item is required' USING ERRCODE = '22023';
  END IF;

  SELECT id INTO v_student_lock
  FROM public.students
  WHERE id = p_student_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = 'P0002';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_fee_details)
  LOOP
    v_item_type := LOWER(TRIM(COALESCE(v_item->>'type', '')));
    v_item_month := CASE
      WHEN TRIM(COALESCE(v_item->>'month', '')) ~ '^[0-9]+$'
      THEN TRIM(v_item->>'month')::INTEGER
      ELSE NULL
    END;
    v_item_year := COALESCE(
      CASE
        WHEN TRIM(COALESCE(v_item->>'year', '')) ~ '^[0-9]+$'
        THEN TRIM(v_item->>'year')::INTEGER
        ELSE NULL
      END,
      p_year
    );
    v_item_exam := LOWER(TRIM(COALESCE(v_item->>'exam_name', '')));
    v_item_amount := CASE
      WHEN TRIM(COALESCE(v_item->>'amount', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
      THEN TRIM(v_item->>'amount')::NUMERIC
      ELSE 0
    END;

    IF v_item_type <> '' AND v_item_type <> 'arrears' THEN
      SELECT amount INTO v_scheduled_rate
      FROM public.fee_structure
      WHERE LOWER(TRIM(class_name)) = LOWER(TRIM(p_class_name))
        AND LOWER(TRIM(fee_type)) = v_item_type
        AND academic_year = v_item_year::TEXT
        AND is_active = TRUE
      LIMIT 1;

      IF v_scheduled_rate IS NOT NULL AND v_scheduled_rate > 0 THEN
        IF v_item_month IS NOT NULL THEN
          -- Proportionally allocate each receipt's settled amount across its fee_details items,
          -- rounded to 2 decimals to match JS roundCurrency and prevent false 23505 conflicts.
          SELECT COALESCE(SUM(
            CASE
              WHEN jsonb_typeof(tp.fee_details) = 'array' AND jsonb_array_length(tp.fee_details) > 0 THEN
                (
                  SELECT COALESCE(SUM(
                    ROUND(
                      GREATEST(
                        0,
                        CASE
                          WHEN TRIM(COALESCE(fd->>'amount', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                          THEN TRIM(fd->>'amount')::NUMERIC
                          ELSE 0
                        END
                      )
                      * LEAST(
                          1,
                          GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
                          / NULLIF((
                              SELECT SUM(
                                GREATEST(
                                  0,
                                  CASE
                                    WHEN TRIM(COALESCE(all_fd->>'amount', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                                    THEN TRIM(all_fd->>'amount')::NUMERIC
                                    ELSE 0
                                  END
                                )
                              )
                              FROM jsonb_array_elements(tp.fee_details) all_fd
                            ), 0)
                        ),
                      2
                    )
                  ), 0)
                  FROM jsonb_array_elements(tp.fee_details) fd
                  WHERE LOWER(TRIM(COALESCE(fd->>'type', ''))) = v_item_type
                    AND CASE
                          WHEN TRIM(COALESCE(fd->>'month', '')) ~ '^[0-9]+$'
                          THEN TRIM(fd->>'month')::INTEGER
                          ELSE NULL
                        END = v_item_month
                )
              WHEN tp.month = v_item_month AND LOWER(TRIM(COALESCE(tp.fee_type, ''))) = v_item_type THEN
                GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
              ELSE 0
            END
          ), 0)
          INTO v_existing_paid
          FROM public.tuition_payments tp
          WHERE tp.student_id = p_student_id
            AND tp.year = v_item_year
            AND COALESCE(tp.status, 'completed') NOT IN ('void', 'voided', 'refunded');

          IF v_existing_paid >= v_scheduled_rate OR ROUND(v_existing_paid + v_item_amount, 2) > v_scheduled_rate THEN
            RAISE EXCEPTION 'Duplicate/Overpayment conflict detected for % (month %)', v_item_type, v_item_month
              USING ERRCODE = '23505';
          END IF;
        ELSE
          SELECT COALESCE(SUM(
            CASE
              WHEN jsonb_typeof(tp.fee_details) = 'array' AND jsonb_array_length(tp.fee_details) > 0 THEN
                (
                  SELECT COALESCE(SUM(
                    ROUND(
                      GREATEST(
                        0,
                        CASE
                          WHEN TRIM(COALESCE(fd->>'amount', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                          THEN TRIM(fd->>'amount')::NUMERIC
                          ELSE 0
                        END
                      )
                      * LEAST(
                          1,
                          GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
                          / NULLIF((
                              SELECT SUM(
                                GREATEST(
                                  0,
                                  CASE
                                    WHEN TRIM(COALESCE(all_fd->>'amount', '')) ~ '^-?[0-9]+(\.[0-9]+)?$'
                                    THEN TRIM(all_fd->>'amount')::NUMERIC
                                    ELSE 0
                                  END
                                )
                              )
                              FROM jsonb_array_elements(tp.fee_details) all_fd
                            ), 0)
                        ),
                      2
                    )
                  ), 0)
                  FROM jsonb_array_elements(tp.fee_details) fd
                  WHERE LOWER(TRIM(COALESCE(fd->>'type', ''))) = v_item_type
                    AND NULLIF(TRIM(COALESCE(fd->>'month', '')), '') IS NULL
                    AND LOWER(TRIM(COALESCE(fd->>'exam_name', ''))) = v_item_exam
                )
              WHEN v_item_exam = '' AND tp.month IS NULL AND LOWER(TRIM(COALESCE(tp.fee_type, ''))) = v_item_type THEN
                GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
              ELSE 0
            END
          ), 0)
          INTO v_existing_paid
          FROM public.tuition_payments tp
          WHERE tp.student_id = p_student_id
            AND tp.year = v_item_year
            AND COALESCE(tp.status, 'completed') NOT IN ('void', 'voided', 'refunded');

          IF v_existing_paid >= v_scheduled_rate OR ROUND(v_existing_paid + v_item_amount, 2) > v_scheduled_rate THEN
            RAISE EXCEPTION 'Duplicate/Overpayment conflict detected for %', v_item_type
              USING ERRCODE = '23505';
          END IF;
        END IF;
      END IF;
    END IF;
  END LOOP;

  INSERT INTO public.tuition_payments (
    receipt_number, student_id, student_name, roll, class_name, section,
    fee_type, fee_details, month, year, amount_due, amount_paid, discount, fine,
    payment_method, collected_by, payment_date, note, status
  )
  VALUES (
    p_receipt_number, p_student_id, p_student_name, p_roll, p_class_name, p_section,
    p_fee_type, p_fee_details, p_month, p_year, p_amount_due, p_amount_paid,
    COALESCE(p_discount, 0), COALESCE(p_fine, 0), COALESCE(p_payment_method, 'cash'),
    v_actor_id, COALESCE(p_payment_date, now()), p_note, 'completed'
  )
  RETURNING * INTO v_tuition;

  INSERT INTO public.income_entries (
    category, amount, description, received_from, payment_method, received_by,
    income_date, academic_year, month, year, reference_type, reference_id
  )
  VALUES (
    COALESCE(p_income_category, 'tuition'), p_amount_paid, p_income_description,
    p_student_id::TEXT, COALESCE(p_payment_method, 'cash'), v_actor_id,
    p_income_date, p_year::TEXT, p_income_month, p_year, 'tuition_payment', v_tuition.id
  );

  INSERT INTO public.payment_orders (
    order_id, student_id, class_name, section, amount_due, amount_paid, discount, fine,
    currency, fee_type, fee_details, year, month, status, payment_method, gateway,
    idempotency_key, collected_by, tuition_payment_id, completed_at
  )
  VALUES (
    p_order_id, p_student_id, p_class_name, p_section, p_amount_due, p_amount_paid,
    COALESCE(p_discount, 0), COALESCE(p_fine, 0), 'BDT', p_fee_type, p_fee_details,
    p_year, p_month, 'SUCCESS', COALESCE(p_payment_method, 'cash'), 'counter',
    p_idempotency_key, v_actor_id, v_tuition.id, COALESCE(p_payment_date, now())
  );

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  )
  VALUES (
    v_actor_id,
    v_actor_name,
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

-- 2. Narrow SECURITY DEFINER RPC for recording is_printed = true on finance documents
CREATE OR REPLACE FUNCTION public.mark_finance_document_printed(
  p_table TEXT,
  p_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF p_table = 'tuition_payments' THEN
    UPDATE public.tuition_payments SET is_printed = TRUE WHERE id = p_id;
  ELSIF p_table = 'salary_payments' THEN
    UPDATE public.salary_payments SET is_printed = TRUE WHERE id = p_id;
  ELSIF p_table = 'staff_salary_payments' THEN
    UPDATE public.staff_salary_payments SET is_printed = TRUE WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Unsupported finance document table: %', p_table USING ERRCODE = '22023';
  END IF;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_finance_document_printed(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_finance_document_printed(TEXT, UUID) TO authenticated, service_role;

-- 3. Allow accountants to re-lock previously unlocked rows in daily_cash_closings
--    (while keeping unlock strictly restricted to super_admin / admin)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'daily_cash_closings'
  ) THEN
    DROP POLICY IF EXISTS daily_cash_closings_admin_update ON public.daily_cash_closings;
    CREATE POLICY daily_cash_closings_admin_update ON public.daily_cash_closings
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND status = 'unlocked')
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND status = 'locked')
      );
  END IF;
END $$;

COMMIT;

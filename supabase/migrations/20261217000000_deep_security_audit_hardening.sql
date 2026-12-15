-- ==============================================================================
-- MIGRATION: 20261217000000_deep_security_audit_hardening.sql
-- DESCRIPTION: Comprehensive defense-in-depth security hardening:
--   1. Prevent public self-signup role escalation (`pending` default in handle_new_user).
--   2. Add service_role-only `revoke_user_sessions(UUID)` RPC for real session revocation.
--   3. Harden storage buckets (upsert MIME/size limits) & partition storage.objects by prefix.
--   4. Add partial unique indexes on `payment_refunds` (status = 'PENDING') and harden
--      all 5 SECURITY DEFINER finance RPCs (actor attribution from auth.uid(),
--      pre-claim PENDING->COMPLETED transition, void/refund guards, salary bounds).
--   5. Restrict `verify_document_by_serial(TEXT)` to service_role and use suffix allowlist.
--   6. Tighten `school_info`, `students`, `payment_webhook_events`, `notices`,
--      `student_services`, `sms_logs`, `get_finance_overview_summary`,
--      `next_document_number`, and service-only table grants.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Profile Role Default ('pending') & Auth Session Revocation RPC
-- ------------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('super_admin', 'admin', 'exam_controller', 'accountant', 'class_teacher', 'pending'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- Least privilege: self-registered users start as 'pending' (zero access)
  -- until an administrator explicitly assigns an institutional role.
  INSERT INTO public.profiles (id, role, full_name)
  VALUES (NEW.id, 'pending', COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_user_sessions(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden: service_role required' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM auth.refresh_tokens WHERE user_id::text = p_user_id::text;
  DELETE FROM auth.sessions WHERE user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_user_sessions(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_user_sessions(UUID) TO service_role;

-- ------------------------------------------------------------------------------
-- 2. Storage Bucket Enforcement & Prefix-Partitioned storage.objects Policies
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      (
        'student-photos',
        'student-photos',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
      ),
      (
        'institution-assets',
        'institution-assets',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
      ),
      (
        'attachments',
        'attachments',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      )
    ON CONFLICT (id) DO UPDATE SET
      public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    -- Prevent unauthenticated directory listing of minor students' photos
    DROP POLICY IF EXISTS "student_photos_public_select" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_select" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_insert" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_update" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_delete" ON storage.objects;

    CREATE POLICY "student_photos_staff_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin', 'class_teacher', 'exam_controller', 'accountant')
      );

    CREATE POLICY "student_photos_staff_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      );

    CREATE POLICY "student_photos_staff_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      )
      WITH CHECK (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      );

    CREATE POLICY "student_photos_staff_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin')
      );

    -- Prefix-partitioned attachments policies (admissions/ vs finance/|expenses/ vs students/)
    DROP POLICY IF EXISTS "attachments_staff_select" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_insert" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_update" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_delete" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_select" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_insert" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_update" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_delete" ON storage.objects;

    CREATE POLICY "attachments_scoped_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      );

    CREATE POLICY "attachments_scoped_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      );

    CREATE POLICY "attachments_scoped_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      )
      WITH CHECK (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
          )
        )
      );

    CREATE POLICY "attachments_scoped_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Distributed Refund Lock Indexes & Non-Negative Financial Constraints
-- ------------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_refunds_pending_order
  ON public.payment_refunds (payment_order_id)
  WHERE status = 'PENDING' AND payment_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_refunds_pending_tuition
  ON public.payment_refunds (tuition_payment_id)
  WHERE status = 'PENDING' AND tuition_payment_id IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'salary_payments_non_negative_check' AND conrelid = 'public.salary_payments'::regclass
  ) THEN
    ALTER TABLE public.salary_payments
      ADD CONSTRAINT salary_payments_non_negative_check
      CHECK (basic_salary >= 0 AND gross_salary >= 0 AND net_salary >= 0) NOT VALID;
  END IF;

  IF to_regclass('public.staff_salary_payments') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'staff_salary_payments_non_negative_check' AND conrelid = 'public.staff_salary_payments'::regclass
  ) THEN
    ALTER TABLE public.staff_salary_payments
      ADD CONSTRAINT staff_salary_payments_non_negative_check
      CHECK (basic_salary >= 0 AND gross_salary >= 0 AND net_salary >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'expense_entries_positive_amount_check' AND conrelid = 'public.expense_entries'::regclass
  ) THEN
    ALTER TABLE public.expense_entries
      ADD CONSTRAINT expense_entries_positive_amount_check
      CHECK (amount > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tuition_payments_non_negative_check' AND conrelid = 'public.tuition_payments'::regclass
  ) THEN
    ALTER TABLE public.tuition_payments
      ADD CONSTRAINT tuition_payments_non_negative_check
      CHECK (amount_due >= 0 AND amount_paid >= 0 AND COALESCE(discount, 0) >= 0 AND COALESCE(fine, 0) >= 0) NOT VALID;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. Harden SECURITY DEFINER Finance Atomic RPCs (Actor Attribution & Bounds)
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
    v_item_month := NULLIF(TRIM(COALESCE(v_item->>'month', '')), '')::INTEGER;
    v_item_year := COALESCE(NULLIF(TRIM(COALESCE(v_item->>'year', '')), '')::INTEGER, p_year);
    v_item_exam := LOWER(TRIM(COALESCE(v_item->>'exam_name', '')));
    v_item_amount := COALESCE((v_item->>'amount')::NUMERIC, 0);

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
          SELECT COALESCE(SUM(
            GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
          ), 0)
          INTO v_existing_paid
          FROM public.tuition_payments tp
          WHERE tp.student_id = p_student_id
            AND tp.year = v_item_year
            AND COALESCE(tp.status, 'completed') NOT IN ('void', 'voided', 'refunded')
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
        ELSE
          SELECT COALESCE(SUM(
            GREATEST(0, COALESCE(tp.amount_paid, 0) + COALESCE(tp.discount, 0) - COALESCE(tp.fine, 0))
          ), 0)
          INTO v_existing_paid
          FROM public.tuition_payments tp
          WHERE tp.student_id = p_student_id
            AND tp.year = v_item_year
            AND COALESCE(tp.status, 'completed') NOT IN ('void', 'voided', 'refunded')
            AND EXISTS (
              SELECT 1
              FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(tp.fee_details) = 'array' THEN tp.fee_details ELSE '[]'::jsonb END
              ) fd
              WHERE LOWER(TRIM(COALESCE(fd->>'type', ''))) = v_item_type
                AND NULLIF(TRIM(COALESCE(fd->>'month', '')), '') IS NULL
                AND LOWER(TRIM(COALESCE(fd->>'exam_name', ''))) = v_item_exam
            );

          IF v_existing_paid >= v_scheduled_rate OR (v_existing_paid + v_item_amount) > v_scheduled_rate THEN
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
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_tp public.tuition_payments%ROWTYPE;
  v_po public.payment_orders%ROWTYPE;
  v_has_tp BOOLEAN := FALSE;
  v_has_po BOOLEAN := FALSE;
  v_prev_completed NUMERIC := 0;
  v_prev_pending NUMERIC := 0;
  v_original_paid NUMERIC := 0;
  v_remaining NUMERIC := 0;
  v_new_total_refunded NUMERIC := 0;
  v_is_full_refund BOOLEAN := FALSE;
  v_target_order_status TEXT;
  v_refund_tag TEXT;
  v_updated_note TEXT;
  v_inserted_refund public.payment_refunds%ROWTYPE;
  v_actor_id UUID;
  v_actor_name TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    v_actor_id := p_refunded_by;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  ELSE
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be positive' USING ERRCODE = '22003';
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

  IF v_has_tp AND COALESCE(v_tp.status, 'completed') IN ('void', 'voided', 'refunded') THEN
    RAISE EXCEPTION 'This payment has already been refunded or voided' USING ERRCODE = '23505';
  END IF;

  IF v_has_po AND v_po.status NOT IN ('SUCCESS', 'PARTIALLY_REFUNDED') THEN
    RAISE EXCEPTION 'Order status (%) is not eligible for refund', v_po.status USING ERRCODE = '23505';
  END IF;

  SELECT
    COALESCE(ROUND(SUM(CASE WHEN status = 'COMPLETED' THEN amount ELSE 0 END)::numeric, 2), 0),
    COALESCE(ROUND(SUM(CASE WHEN status = 'PENDING' AND refund_id <> p_refund_id THEN amount ELSE 0 END)::numeric, 2), 0)
  INTO v_prev_completed, v_prev_pending
  FROM public.payment_refunds
  WHERE status IN ('COMPLETED', 'PENDING')
    AND (
      (v_has_tp AND tuition_payment_id = v_tp.id)
      OR (v_has_po AND payment_order_id = v_po.id)
    );

  IF v_has_tp THEN
    IF COALESCE(v_tp.note, '') LIKE '%[Partial Refund%' AND v_prev_completed > 0 THEN
      v_original_paid := ROUND(COALESCE(v_tp.amount_paid, 0)::numeric + v_prev_completed, 2);
    ELSE
      v_original_paid := ROUND(COALESCE(v_tp.amount_paid, 0)::numeric, 2);
    END IF;
  ELSE
    v_original_paid := ROUND(COALESCE(v_po.amount_paid, 0)::numeric, 2);
  END IF;

  v_remaining := ROUND(v_original_paid - (v_prev_completed + v_prev_pending), 2);
  IF p_amount > v_remaining THEN
    RAISE EXCEPTION 'Requested refund (BDT %) exceeds remaining refundable balance (BDT %)', p_amount, v_remaining
      USING ERRCODE = '22003';
  END IF;

  v_new_total_refunded := ROUND(v_prev_completed + p_amount, 2);
  v_is_full_refund := v_new_total_refunded >= v_original_paid;
  v_target_order_status := CASE WHEN v_is_full_refund THEN 'REFUNDED' ELSE 'PARTIALLY_REFUNDED' END;

  -- Transition pre-claimed PENDING row when present, otherwise insert COMPLETED row
  UPDATE public.payment_refunds
  SET gateway_refund_id = p_gateway_refund_id,
      gateway_response = p_gateway_response,
      status = 'COMPLETED',
      refunded_by = v_actor_id
  WHERE refund_id = p_refund_id
    AND status = 'PENDING'
  RETURNING * INTO v_inserted_refund;

  IF NOT FOUND THEN
    INSERT INTO public.payment_refunds (
      refund_id, payment_order_id, tuition_payment_id, amount, reason, gateway,
      gateway_refund_id, gateway_response, status, refunded_by, idempotency_key
    )
    VALUES (
      p_refund_id,
      CASE WHEN v_has_po THEN v_po.id ELSE NULL END,
      CASE WHEN v_has_tp THEN v_tp.id ELSE NULL END,
      p_amount, p_reason, COALESCE(p_gateway, 'counter'),
      p_gateway_refund_id, p_gateway_response, 'COMPLETED', v_actor_id, p_idempotency_key
    )
    RETURNING * INTO v_inserted_refund;
  END IF;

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
      category, amount, description, payment_method, paid_by, expense_date,
      month, year, reference_type, reference_id
    )
    VALUES (
      'other', p_amount,
      format('Fee Refund (%s) - Receipt: %s [%s]', p_reason, v_tp.receipt_number, p_refund_id),
      COALESCE(v_tp.payment_method, 'cash'), v_actor_id, p_expense_date,
      EXTRACT(MONTH FROM p_expense_date)::INTEGER, EXTRACT(YEAR FROM p_expense_date)::INTEGER,
      'tuition_payment', v_tp.id
    );
  END IF;

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  )
  VALUES (
    v_actor_id, v_actor_name, 'PROCESS_PAYMENT_REFUND', 'payment_refunds', v_inserted_refund.id,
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

CREATE OR REPLACE FUNCTION public.void_tuition_payment_atomic(
  p_payment_id UUID,
  p_reason TEXT,
  p_actor_id UUID,
  p_actor_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_tp public.tuition_payments%ROWTYPE;
  v_actor_id UUID;
  v_actor_name TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    v_actor_id := p_actor_id;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  ELSE
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  END IF;

  SELECT * INTO v_tp
  FROM public.tuition_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment record not found' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_tp.status, '') IN ('void', 'voided', 'refunded') THEN
    RAISE EXCEPTION 'This payment has already been voided or refunded' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_refunds
    WHERE tuition_payment_id = p_payment_id
      AND status IN ('COMPLETED', 'PENDING')
  ) THEN
    RAISE EXCEPTION 'Payments with processed or pending refunds cannot be voided directly' USING ERRCODE = '23505';
  END IF;

  UPDATE public.tuition_payments
  SET status = 'void',
      void_reason = TRIM(p_reason),
      voided_at = now(),
      voided_by = v_actor_id
  WHERE id = p_payment_id
  RETURNING * INTO v_tp;

  UPDATE public.payment_orders
  SET status = 'REFUNDED',
      failure_reason = 'Voided by accountant: ' || TRIM(p_reason),
      updated_at = now()
  WHERE tuition_payment_id = p_payment_id;

  DELETE FROM public.income_entries
  WHERE reference_id = p_payment_id;

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  )
  VALUES (
    v_actor_id, v_actor_name, 'VOID_TUITION_PAYMENT', 'tuition_payments', p_payment_id,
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
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_payment public.salary_payments%ROWTYPE;
  v_existing_slip TEXT;
  v_actor_id UUID;
  v_actor_name TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    v_actor_id := p_paid_by;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  ELSE
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  END IF;

  IF p_basic_salary < 0 OR p_gross_salary < 0 OR p_net_salary <= 0 THEN
    RAISE EXCEPTION 'Salary amounts must be valid and net salary must be positive' USING ERRCODE = '22003';
  END IF;

  PERFORM 1 FROM public.teachers WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teacher record not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT slip_number INTO v_existing_slip
  FROM public.salary_payments
  WHERE staff_id = p_staff_id AND month = p_month AND year = p_year
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Salary for % % is already paid (Slip: %)', p_month_name, p_year, v_existing_slip
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.salary_payments (
    slip_number, staff_id, staff_type, month, year, basic_salary, allowances,
    deductions, gross_salary, net_salary, payment_method, paid_by, payment_date, note
  )
  VALUES (
    p_slip_number, p_staff_id, 'teacher', p_month, p_year, p_basic_salary,
    COALESCE(p_allowances, '{}'::jsonb), COALESCE(p_deductions, '{}'::jsonb),
    p_gross_salary, p_net_salary, COALESCE(p_payment_method, 'cash'),
    v_actor_id, COALESCE(p_payment_date, now()), p_note
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category, amount, description, payment_method, paid_by, expense_date,
    month, year, reference_type, reference_id
  )
  VALUES (
    'salary', p_net_salary,
    format('Salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Teacher'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'), v_actor_id, p_expense_date,
    p_month, p_year, 'salary_payment', v_payment.id
  );

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  )
  VALUES (
    v_actor_id, v_actor_name, 'PAY_TEACHER_SALARY', 'salary_payments', v_payment.id,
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
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_payment public.staff_salary_payments%ROWTYPE;
  v_existing_slip TEXT;
  v_actor_id UUID;
  v_actor_name TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(auth.role(), '') = 'service_role' THEN
    v_actor_id := p_paid_by;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  ELSE
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  END IF;

  IF p_basic_salary < 0 OR p_gross_salary < 0 OR p_net_salary <= 0 THEN
    RAISE EXCEPTION 'Salary amounts must be valid and net salary must be positive' USING ERRCODE = '22003';
  END IF;

  PERFORM 1 FROM public.staffs WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Staff record not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT slip_number INTO v_existing_slip
  FROM public.staff_salary_payments
  WHERE staff_id = p_staff_id AND month = p_month AND year = p_year
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Salary for % % is already paid (Slip: %)', p_month_name, p_year, v_existing_slip
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.staff_salary_payments (
    slip_number, staff_id, month, year, basic_salary, allowances,
    deductions, gross_salary, net_salary, payment_method, paid_by, payment_date, note
  )
  VALUES (
    p_slip_number, p_staff_id, p_month, p_year, p_basic_salary,
    COALESCE(p_allowances, '{}'::jsonb), COALESCE(p_deductions, '{}'::jsonb),
    p_gross_salary, p_net_salary, COALESCE(p_payment_method, 'cash'),
    v_actor_id, COALESCE(p_payment_date, now()), p_note
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category, amount, description, payment_method, paid_by, expense_date,
    month, year, reference_type, reference_id
  )
  VALUES (
    'salary', p_net_salary,
    format('Staff salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Staff'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'), v_actor_id, p_expense_date,
    p_month, p_year, 'staff_salary_payment', v_payment.id
  );

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  )
  VALUES (
    v_actor_id, v_actor_name, 'PAY_STAFF_SALARY', 'staff_salary_payments', v_payment.id,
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
-- 5. Lock Down verify_document_by_serial & next_document_number & get_finance_overview_summary
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_document_by_serial(p_serial TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_serial TEXT;
  v_institution_name TEXT;
  v_has_random_token BOOLEAN;
  v_cert RECORD;
  v_tuition RECORD;
  v_salary RECORD;
  v_staff_salary RECORD;
  v_is_void BOOLEAN;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Forbidden: verification RPC must be called via rate-limited server API'
      USING ERRCODE = '42501';
  END IF;

  v_serial := TRIM(COALESCE(p_serial, ''));
  SELECT COALESCE(name, '') INTO v_institution_name FROM public.school_info LIMIT 1;

  IF v_serial = '' THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'revoked', FALSE,
      'serial_number', NULL,
      'document_type', NULL,
      'holder_name', NULL,
      'class_name', NULL,
      'academic_year', NULL,
      'issued_at', NULL,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  -- Allowlist: only expose holder PII when serial ends with a random 8-hex verification token
  v_has_random_token := v_serial ~* '-(R)?[0-9A-F]{8}$';

  SELECT
    ic.serial_number, ic.certificate_type, ic.student_name, ic.class_name,
    ic.academic_year, ic.issued_at, ic.revoked_at
  INTO v_cert
  FROM public.issued_certificates ic
  WHERE ic.serial_number = v_serial OR UPPER(ic.serial_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'valid', (v_cert.revoked_at IS NULL),
      'revoked', (v_cert.revoked_at IS NOT NULL),
      'serial_number', v_cert.serial_number,
      'document_type', v_cert.certificate_type,
      'holder_name', CASE WHEN v_has_random_token THEN v_cert.student_name ELSE NULL END,
      'class_name', CASE WHEN v_has_random_token THEN v_cert.class_name ELSE NULL END,
      'academic_year', v_cert.academic_year,
      'issued_at', v_cert.issued_at,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  SELECT
    tp.receipt_number,
    COALESCE(NULLIF(tp.student_name, ''), s.name, 'Student') AS holder_name,
    tp.class_name, tp.year, tp.payment_date, tp.status
  INTO v_tuition
  FROM public.tuition_payments tp
  LEFT JOIN public.students s ON s.id = tp.student_id
  WHERE tp.receipt_number = v_serial OR UPPER(tp.receipt_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    v_is_void := COALESCE(v_tuition.status, 'completed') IN ('void', 'voided', 'refunded');
    RETURN jsonb_build_object(
      'valid', NOT v_is_void,
      'revoked', v_is_void,
      'serial_number', v_tuition.receipt_number,
      'document_type', 'tuition_receipt',
      'holder_name', CASE WHEN v_has_random_token THEN v_tuition.holder_name ELSE NULL END,
      'class_name', CASE WHEN v_has_random_token THEN v_tuition.class_name ELSE NULL END,
      'academic_year', v_tuition.year::TEXT,
      'issued_at', v_tuition.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  SELECT
    sp.slip_number, COALESCE(t.name, 'Staff') AS holder_name, sp.year, sp.payment_date
  INTO v_salary
  FROM public.salary_payments sp
  LEFT JOIN public.teachers t ON t.id = sp.staff_id
  WHERE sp.slip_number = v_serial OR UPPER(sp.slip_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'valid', TRUE,
      'revoked', FALSE,
      'serial_number', v_salary.slip_number,
      'document_type', 'salary_slip',
      'holder_name', CASE WHEN v_has_random_token THEN v_salary.holder_name ELSE NULL END,
      'class_name', NULL,
      'academic_year', v_salary.year::TEXT,
      'issued_at', v_salary.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    SELECT
      ssp.slip_number, COALESCE(st.name, 'Staff') AS holder_name, ssp.year, ssp.payment_date
    INTO v_staff_salary
    FROM public.staff_salary_payments ssp
    LEFT JOIN public.staffs st ON st.id = ssp.staff_id
    WHERE ssp.slip_number = v_serial OR UPPER(ssp.slip_number) = UPPER(v_serial)
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'valid', TRUE,
        'revoked', FALSE,
        'serial_number', v_staff_salary.slip_number,
        'document_type', 'staff_salary_slip',
        'holder_name', CASE WHEN v_has_random_token THEN v_staff_salary.holder_name ELSE NULL END,
        'class_name', NULL,
        'academic_year', v_staff_salary.year::TEXT,
        'issued_at', v_staff_salary.payment_date,
        'institution_name', COALESCE(v_institution_name, '')
      );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'valid', FALSE,
    'revoked', FALSE,
    'serial_number', v_serial,
    'document_type', NULL,
    'holder_name', NULL,
    'class_name', NULL,
    'academic_year', NULL,
    'issued_at', NULL,
    'institution_name', COALESCE(v_institution_name, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_document_by_serial(TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.next_document_number(
  p_prefix TEXT,
  p_year INT DEFAULT EXTRACT(YEAR FROM NOW())::INT,
  p_pad INT DEFAULT 6
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_clean_prefix TEXT;
  v_role TEXT;
  v_year INT;
  v_pad INT;
  v_seq_key TEXT;
  v_next_val BIGINT;
  v_token TEXT;
BEGIN
  v_clean_prefix := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_prefix, '')), '[^A-Za-z0-9_-]', '', 'g'));
  IF v_clean_prefix = '' OR LENGTH(v_clean_prefix) > 16 THEN
    RAISE EXCEPTION 'Invalid document prefix' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;
    v_role := COALESCE(public.profile_role(), '');
    IF v_role NOT IN ('super_admin', 'admin', 'accountant', 'exam_controller', 'class_teacher') THEN
      RAISE EXCEPTION 'Forbidden: staff role required' USING ERRCODE = '42501';
    END IF;

    IF v_clean_prefix IN ('RCP', 'SAL', 'STF') AND v_role NOT IN ('super_admin', 'admin', 'accountant') THEN
      RAISE EXCEPTION 'Forbidden: finance role required for prefix %', v_clean_prefix USING ERRCODE = '42501';
    ELSIF v_clean_prefix IN ('TC', 'TEST', 'CHAR') AND v_role NOT IN ('super_admin', 'admin') THEN
      RAISE EXCEPTION 'Forbidden: administrator role required for prefix %', v_clean_prefix USING ERRCODE = '42501';
    ELSIF v_clean_prefix NOT IN ('RCP', 'SAL', 'STF', 'TC', 'TEST', 'CHAR', 'ADM', 'MERIT') THEN
      RAISE EXCEPTION 'Unsupported document prefix %', v_clean_prefix USING ERRCODE = '22023';
    END IF;
  END IF;

  v_year := COALESCE(p_year, EXTRACT(YEAR FROM NOW())::INT);
  v_pad := GREATEST(1, LEAST(COALESCE(p_pad, 6), 12));
  v_seq_key := v_clean_prefix || '-' || v_year::TEXT;

  INSERT INTO public.document_sequences (prefix, last_val, updated_at)
  VALUES (v_seq_key, 1, now())
  ON CONFLICT (prefix)
  DO UPDATE SET
    last_val = public.document_sequences.last_val + 1,
    updated_at = now()
  RETURNING last_val INTO v_next_val;

  v_token := UPPER(SUBSTR(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 8));

  RETURN v_seq_key || '-' || LPAD(v_next_val::TEXT, v_pad, '0') || '-' || v_token;
END;
$$;

DO $$
BEGIN
  IF to_regprocedure('public.get_finance_overview_summary()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.get_finance_overview_summary() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_finance_overview_summary() TO authenticated, service_role';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 6. Harden school_info, students, & Residual RLS Policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "school_info_insert" ON public.school_info;
DROP POLICY IF EXISTS "school_info_delete" ON public.school_info;
CREATE POLICY "school_info_insert" ON public.school_info
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() = 'super_admin');
CREATE POLICY "school_info_delete" ON public.school_info
  FOR DELETE TO authenticated
  USING (public.profile_role() = 'super_admin');

CREATE OR REPLACE FUNCTION public.guard_school_info_appearance_super_admin()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_new JSONB := to_jsonb(NEW);
  v_old JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (
      COALESCE(v_new ->> 'site_theme', 'slate-indigo') <> 'slate-indigo'
      OR COALESCE(v_new ->> 'site_font', 'google-sans') <> 'google-sans'
      OR COALESCE(v_new ->> 'site_display_font', 'young-serif') <> 'young-serif'
    ) THEN
      IF auth.role() = 'authenticated' AND public.profile_role() IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Only Super Admin can change site theme or font settings'
          USING ERRCODE = '42501';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  v_old := to_jsonb(OLD);
  IF (
    (v_new ->> 'site_theme') IS DISTINCT FROM (v_old ->> 'site_theme')
    OR (v_new ->> 'site_font') IS DISTINCT FROM (v_old ->> 'site_font')
    OR (v_new ->> 'site_display_font') IS DISTINCT FROM (v_old ->> 'site_display_font')
  ) THEN
    IF auth.role() = 'authenticated' AND public.profile_role() IS DISTINCT FROM 'super_admin' THEN
      RAISE EXCEPTION 'Only Super Admin can change site theme or font settings'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_school_info_appearance_super_admin_only ON public.school_info;
CREATE TRIGGER tr_school_info_appearance_super_admin_only
  BEFORE INSERT OR UPDATE ON public.school_info
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_school_info_appearance_super_admin();

-- Protect sensitive student columns from class_teacher direct tampering & restrict student DELETE
CREATE OR REPLACE FUNCTION public.guard_students_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_new JSONB := to_jsonb(NEW);
  v_old JSONB := to_jsonb(OLD);
BEGIN
  IF COALESCE(auth.role(), '') = 'authenticated'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    IF COALESCE((v_new ->> 'advance_balance')::NUMERIC, 0) IS DISTINCT FROM COALESCE((v_old ->> 'advance_balance')::NUMERIC, 0) THEN
      RAISE EXCEPTION 'Only finance or admin staff can modify student advance balance' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF COALESCE(auth.role(), '') = 'authenticated'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    IF (v_new ->> 'guardian_email') IS DISTINCT FROM (v_old ->> 'guardian_email')
       OR (v_new ->> 'portal_token_version') IS DISTINCT FROM (v_old ->> 'portal_token_version') THEN
      RAISE EXCEPTION 'Only administrators can modify portal authentication settings' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_students_protect_sensitive_columns ON public.students;
CREATE TRIGGER tr_students_protect_sensitive_columns
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_students_sensitive_columns();

DROP POLICY IF EXISTS "students_delete" ON public.students;
CREATE POLICY "students_delete" ON public.students
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

-- notices: non-admins can only read published notices
DROP POLICY IF EXISTS "notices_select" ON public.notices;
CREATE POLICY "notices_select" ON public.notices
  FOR SELECT TO authenticated
  USING (
    is_published = TRUE
    OR public.profile_role() IN ('super_admin', 'admin')
  );

-- Guard optional/later-migration table policies & REVOKEs so this script executes cleanly
DO $$
BEGIN
  -- payment_webhook_events: read-only for admins; writes reserved for service_role
  IF to_regclass('public.payment_webhook_events') IS NOT NULL THEN
    EXECUTE $pol$DROP POLICY IF EXISTS "payment_webhook_staff_all" ON public.payment_webhook_events$pol$;
    EXECUTE $pol$DROP POLICY IF EXISTS "payment_webhook_admin_select" ON public.payment_webhook_events$pol$;
    EXECUTE $pol$
      CREATE POLICY "payment_webhook_admin_select" ON public.payment_webhook_events
        FOR SELECT TO authenticated
        USING (public.profile_role() IN ('super_admin', 'admin'))
    $pol$;
  END IF;

  -- student_services: scope class_teacher reads to assigned students only
  IF to_regclass('public.student_services') IS NOT NULL THEN
    EXECUTE $pol$DROP POLICY IF EXISTS "student_services_select" ON public.student_services$pol$;
    EXECUTE $pol$
      CREATE POLICY "student_services_select" ON public.student_services
        FOR SELECT TO authenticated
        USING (
          public.profile_role() IN ('super_admin', 'admin', 'accountant')
          OR (
            public.profile_role() = 'class_teacher'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE s.id = student_services.student_id
                AND cta.user_id = auth.uid()
            )
          )
        )
    $pol$;
  END IF;

  -- sms_logs: enforce actor_id = auth.uid() on direct authenticated inserts
  IF to_regclass('public.sms_logs') IS NOT NULL THEN
    EXECUTE $pol$DROP POLICY IF EXISTS "sms_logs_insert" ON public.sms_logs$pol$;
    EXECUTE $pol$
      CREATE POLICY "sms_logs_insert" ON public.sms_logs
        FOR INSERT TO authenticated
        WITH CHECK (
          sms_logs.actor_id = auth.uid()
          AND (
            public.profile_role() IN ('super_admin', 'admin', 'accountant', 'exam_controller')
            OR (
              public.profile_role() = 'class_teacher'
              AND sms_logs.student_id IS NOT NULL
              AND EXISTS (
                SELECT 1
                FROM public.students s
                JOIN public.class_teacher_assignments cta
                  ON cta.class_id = s.class_id AND cta.section_id = s.section_id
                WHERE s.id = sms_logs.student_id
                  AND cta.user_id = auth.uid()
              )
            )
          )
        )
    $pol$;
  END IF;

  -- Explicit defense-in-depth REVOKE on service-role-only tables
  IF to_regclass('public.admission_applications') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.admission_applications FROM PUBLIC, anon, authenticated';
  END IF;

  IF to_regclass('public.document_sequences') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.document_sequences FROM PUBLIC, anon, authenticated';
  END IF;

  IF to_regclass('public.rate_limit_buckets') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.rate_limit_buckets FROM PUBLIC, anon, authenticated';
  END IF;
END $$;

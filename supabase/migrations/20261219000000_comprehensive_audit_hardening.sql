-- Comprehensive Audit Security & Data Integrity Hardening Migration (2026-12-19)
-- Addresses findings: CRIT-05, CRIT-06, HIGH-13, HIGH-15, HIGH-17, MED-18, MED-22.
-- Note on HIGH-14 (student-photos bucket): intentionally NOT flipped to public=false here
-- because existing UI photo renders use getPublicUrl(); coordinate bucket privatization with
-- signed-URL reader rollout in a dedicated change.

BEGIN;

-- ============================================================================
-- 1. HIGH-13: Exclude 'pending' users from USING (true) authenticated SELECTs
-- ============================================================================
DO $$
DECLARE
  v_tbl TEXT;
  v_active_roles CONSTANT TEXT := $expr$public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'class_teacher', 'accountant')$expr$;
  v_tables TEXT[] := ARRAY[
    'classes',
    'sections',
    'subjects',
    'exams',
    'grading_rules',
    'exam_subject_config',
    'rooms',
    'class_routines',
    'exam_schedules',
    'exam_routine_configs',
    'exam_seat_plans',
    'exam_duties',
    'exam_paper_distributions',
    'teacher_shifts',
    'proxy_assignments',
    'routine_settings',
    'class_teacher_assignments',
    'fee_structure',
    'fee_settings',
    'services',
    'school_info',
    'teachers',
    'staffs'
  ];
  v_pol RECORD;
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_tbl
    ) THEN
      FOR v_pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = v_tbl
          AND cmd = 'SELECT'
          AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles))
          AND trim(qual) = 'true'
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_tbl);
      END LOOP;

      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        v_tbl || '_active_staff_select',
        v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)',
        v_tbl || '_active_staff_select',
        v_tbl,
        v_active_roles
      );
    END IF;
  END LOOP;
END $$;

-- Restrict authenticated SELECT on notices so 'pending' users cannot read teacher-only notices
DO $$
DECLARE
  v_pol RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'notices') THEN
    FOR v_pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'notices' AND cmd = 'SELECT'
        AND 'authenticated' = ANY(roles)
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.notices', v_pol.policyname);
    END LOOP;

    CREATE POLICY notices_active_staff_select ON public.notices
      FOR SELECT TO authenticated
      USING (
        (
          public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'class_teacher', 'accountant')
          AND is_published = true
        )
        OR public.profile_role() IN ('super_admin', 'admin')
      );
  END IF;
END $$;

-- Restrict sms_logs SELECT (MED-22)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sms_logs') THEN
    DROP POLICY IF EXISTS sms_logs_select_staff ON public.sms_logs;
    DROP POLICY IF EXISTS sms_logs_select_least_privilege ON public.sms_logs;
    CREATE POLICY sms_logs_select_least_privilege ON public.sms_logs
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'class_teacher')
        OR actor_id = auth.uid()
      );
  END IF;
END $$;

-- ============================================================================
-- 2. HIGH-15: Extend guard_students_sensitive_columns to BEFORE INSERT OR UPDATE
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'guard_students_sensitive_columns'
  ) THEN
    CREATE OR REPLACE FUNCTION public.guard_students_sensitive_columns()
    RETURNS TRIGGER
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
    AS $fn$
    DECLARE
      v_role TEXT;
      v_new JSONB := to_jsonb(NEW);
      v_old JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
    BEGIN
      IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
        RETURN NEW;
      END IF;

      v_role := public.profile_role();
      IF v_role IN ('super_admin', 'admin') THEN
        RETURN NEW;
      END IF;

      IF TG_OP = 'INSERT' THEN
        IF COALESCE((v_new ->> 'advance_balance')::NUMERIC, 0) <> 0 THEN
          RAISE EXCEPTION 'Only administrators may set initial advance balance.' USING ERRCODE = '42501';
        END IF;
        IF COALESCE((v_new ->> 'portal_token_version')::INT, 1) <> 1 THEN
          RAISE EXCEPTION 'Only administrators may set portal_token_version.' USING ERRCODE = '42501';
        END IF;
        IF v_role NOT IN ('accountant') AND NULLIF(btrim(COALESCE(v_new ->> 'guardian_email', '')), '') IS NOT NULL THEN
          RAISE EXCEPTION 'Only administrators may set guardian_email on student creation.' USING ERRCODE = '42501';
        END IF;
      ELSIF TG_OP = 'UPDATE' THEN
        IF COALESCE((v_new ->> 'advance_balance')::NUMERIC, 0) IS DISTINCT FROM COALESCE((v_old ->> 'advance_balance')::NUMERIC, 0) THEN
          RAISE EXCEPTION 'Only administrators may modify advance_balance.' USING ERRCODE = '42501';
        END IF;
        IF (v_new ->> 'portal_token_version') IS DISTINCT FROM (v_old ->> 'portal_token_version') THEN
          RAISE EXCEPTION 'Only administrators may modify portal_token_version.' USING ERRCODE = '42501';
        END IF;
        IF (v_new ->> 'guardian_email') IS DISTINCT FROM (v_old ->> 'guardian_email') THEN
          RAISE EXCEPTION 'Only administrators may modify guardian_email.' USING ERRCODE = '42501';
        END IF;
      END IF;

      RETURN NEW;
    END;
    $fn$;

    DROP TRIGGER IF EXISTS tr_students_protect_sensitive_columns ON public.students;
    DROP TRIGGER IF EXISTS tr_guard_students_sensitive_columns ON public.students;
    CREATE TRIGGER tr_guard_students_sensitive_columns
      BEFORE INSERT OR UPDATE ON public.students
      FOR EACH ROW
      EXECUTE FUNCTION public.guard_students_sensitive_columns();
  END IF;
END $$;

-- ============================================================================
-- 3. CRIT-06: Revoke direct client UPDATE/DELETE on atomic finance tables
-- ============================================================================
DO $$
DECLARE
  v_pol RECORD;
  v_tbl TEXT;
  v_read_only_tables TEXT[] := ARRAY[
    'tuition_payments',
    'salary_payments',
    'staff_salary_payments',
    'payment_refunds',
    'student_ledger'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_read_only_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = v_tbl) THEN
      FOR v_pol IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = v_tbl
          AND cmd IN ('ALL', 'INSERT', 'UPDATE', 'DELETE')
          AND 'authenticated' = ANY(roles)
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_tbl);
      END LOOP;

      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_finance_select', v_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))',
        v_tbl || '_finance_select',
        v_tbl
      );
    END IF;
  END LOOP;

  -- payment_idempotency_keys: lock to service_role only (no client tampering)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payment_idempotency_keys') THEN
    FOR v_pol IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'payment_idempotency_keys'
        AND 'authenticated' = ANY(roles)
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.payment_idempotency_keys', v_pol.policyname);
    END LOOP;
  END IF;
END $$;

-- ============================================================================
-- 4. MED-18: Financial CHECK constraints & month bounds (NOT VALID for safe rollout)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'income_entries') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'income_entries_positive_amount_check') THEN
      ALTER TABLE public.income_entries
        ADD CONSTRAINT income_entries_positive_amount_check CHECK (amount > 0) NOT VALID;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'income_entries_month_range_check') THEN
      ALTER TABLE public.income_entries
        ADD CONSTRAINT income_entries_month_range_check CHECK (month IS NULL OR month BETWEEN 1 AND 12) NOT VALID;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'fee_structure') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fee_structure_non_negative_amount_check') THEN
      ALTER TABLE public.fee_structure
        ADD CONSTRAINT fee_structure_non_negative_amount_check CHECK (amount >= 0) NOT VALID;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'tuition_payments') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tuition_payments_month_range_check') THEN
      ALTER TABLE public.tuition_payments
        ADD CONSTRAINT tuition_payments_month_range_check CHECK (month IS NULL OR month BETWEEN 1 AND 12) NOT VALID;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'salary_payments') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'salary_payments_month_range_check') THEN
      ALTER TABLE public.salary_payments
        ADD CONSTRAINT salary_payments_month_range_check CHECK (month BETWEEN 1 AND 12) NOT VALID;
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'staff_salary_payments') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'staff_salary_payments_month_range_check') THEN
      ALTER TABLE public.staff_salary_payments
        ADD CONSTRAINT staff_salary_payments_month_range_check CHECK (month BETWEEN 1 AND 12) NOT VALID;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 5. MED-22: Missing composite indexes & unshadowed class_routines index
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_payment_orders_gateway_status_created
  ON public.payment_orders (gateway, status, created_at);
CREATE INDEX IF NOT EXISTS idx_final_results_class_year_pos
  ON public.final_results (class_id, academic_year, position);
CREATE INDEX IF NOT EXISTS idx_salary_payments_year_month
  ON public.salary_payments (year, month);
CREATE INDEX IF NOT EXISTS idx_staff_salary_payments_year_month
  ON public.staff_salary_payments (year, month);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_status_created
  ON public.payment_refunds (status, created_at);
CREATE INDEX IF NOT EXISTS idx_income_entries_date_cat
  ON public.income_entries (income_date, category);
CREATE INDEX IF NOT EXISTS idx_expense_entries_date_cat
  ON public.expense_entries (expense_date, category);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status_start
  ON public.leave_requests (status, start_date);
CREATE INDEX IF NOT EXISTS idx_exam_seat_plans_exam_class_sec
  ON public.exam_seat_plans (exam_id, class_id, section_id);
CREATE INDEX IF NOT EXISTS idx_class_routines_class_day_start_time
  ON public.class_routines (class_id, day_of_week, start_time);

-- ============================================================================
-- 6. HIGH-17: Narrow void_tuition_payment_atomic income_entries delete
-- ============================================================================
CREATE OR REPLACE FUNCTION public.void_tuition_payment_atomic(
  p_payment_id UUID,
  p_reason TEXT,
  p_actor_id UUID,
  p_actor_name TEXT DEFAULT 'Staff'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_actor_id UUID;
  v_actor_name TEXT;
  v_payment public.tuition_payments%ROWTYPE;
  v_updated public.tuition_payments%ROWTYPE;
  v_clean_reason TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    v_role := public.profile_role();
    IF v_role NOT IN ('super_admin', 'admin', 'accountant') THEN
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
    v_actor_id := auth.uid();
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), NULLIF(TRIM(p_actor_name), ''), 'Staff')
      INTO v_actor_name
    FROM public.profiles
    WHERE id = v_actor_id;
    v_actor_name := COALESCE(v_actor_name, 'Staff');
  ELSE
    v_actor_id := p_actor_id;
    v_actor_name := COALESCE(NULLIF(TRIM(p_actor_name), ''), 'Staff');
  END IF;

  v_clean_reason := btrim(COALESCE(p_reason, ''));
  IF v_clean_reason = '' THEN
    RAISE EXCEPTION 'Void reason is required' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_payment
  FROM public.tuition_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tuition payment not found' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(lower(v_payment.status), 'completed') IN ('void', 'voided', 'refunded') THEN
    RAISE EXCEPTION 'This payment has already been voided or refunded' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payment_refunds
    WHERE tuition_payment_id = p_payment_id
      AND status IN ('COMPLETED', 'PENDING')
  ) THEN
    RAISE EXCEPTION 'Payments with processed or pending refunds cannot be voided directly' USING ERRCODE = '23505';
  END IF;

  UPDATE public.tuition_payments
  SET
    status = 'void',
    void_reason = v_clean_reason,
    voided_by = v_actor_id,
    voided_at = NOW(),
    note = TRIM(COALESCE(note, '') || E'\n[VOIDED: ' || v_clean_reason || ']')
  WHERE id = p_payment_id
  RETURNING * INTO v_updated;

  UPDATE public.payment_orders
  SET
    status = 'REFUNDED',
    failure_reason = 'Voided: ' || v_clean_reason,
    updated_at = NOW()
  WHERE tuition_payment_id = p_payment_id;

  DELETE FROM public.income_entries
  WHERE reference_id = p_payment_id
    AND reference_type = 'tuition_payment';

  INSERT INTO public.finance_audit_logs (
    actor_id, actor_name, action, target_table, target_id, details
  ) VALUES (
    v_actor_id,
    v_actor_name,
    'VOID_TUITION_PAYMENT',
    'tuition_payments',
    p_payment_id::TEXT,
    jsonb_build_object(
      'receipt_number', v_payment.receipt_number,
      'amount_paid', v_payment.amount_paid,
      'reason', v_clean_reason
    )
  );

  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.void_tuition_payment_atomic(UUID, TEXT, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.void_tuition_payment_atomic(UUID, TEXT, UUID, TEXT) TO authenticated, service_role;

COMMIT;

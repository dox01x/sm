-- ==============================================================================
-- MIGRATION: 20261227000003_security_rls_rpc_and_integrity_hardening.sql
-- DESCRIPTION:
--   Comprehensive security, RLS, RPC, and data-integrity hardening:
--   1. Revoke PUBLIC/anon EXECUTE on all SECURITY DEFINER RPCs from 20261224/20261225.
--   2. Harden write_activity_log against unauthenticated/pending audit forgery.
--   3. Restrict sync_leave_to_attendance_atomic, reorder_class_rolls_atomic, and
--      promote_individual_student_atomic strictly to super_admin/admin/service_role.
--   4. Prevent audit-actor spoofing & fix search_path in payroll disbursal RPCs.
--   5. Replace partial unique indexes on staff_attendance_records with full UNIQUE
--      constraints so PostgREST/SQL ON CONFLICT upserts succeed cleanly.
--   6. Fix guard_daily_cash_closing_lock to evaluate tuition_payments in Asia/Dhaka.
--   7. Harden get_wallet_balances() against partial-refund double-deduction,
--      legacy 'voided' rows, and non-standard payment methods.
--   8. Fix perform_yearly_promotion & undo_yearly_promotion (non-numeric rolls,
--      case-insensitive gender, academic_year update, non-destructive soft graduation).
--   9. Replace overly permissive FOR ALL RLS policies from 20261224000002 with
--      explicit INSERT/UPDATE/DELETE policies and strict tenant/role scoping.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Harden write_activity_log (block anon / pending callers)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.write_activity_log(
  p_action TEXT,
  p_module TEXT,
  p_target_table TEXT,
  p_target_id TEXT,
  p_summary TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_id UUID;
  v_auth_role TEXT := COALESCE(auth.role(), '');
  v_profile_role TEXT := COALESCE(public.profile_role(), '');
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_name TEXT;
BEGIN
  -- Any authenticated staff profile (including custom RBAC roles) may log; anon/pending/unknown may not.
  IF v_auth_role <> 'service_role'
     AND (v_actor_id IS NULL OR v_profile_role IN ('', 'pending')) THEN
    RAISE EXCEPTION 'Forbidden: authenticated staff role required' USING ERRCODE = '42501';
  END IF;

  v_actor_role := CASE
    WHEN v_auth_role = 'service_role' AND v_actor_id IS NULL THEN 'system'
    ELSE COALESCE(NULLIF(v_profile_role, ''), 'system')
  END;

  IF v_actor_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Staff') INTO v_actor_name
    FROM public.profiles WHERE id = v_actor_id;
  END IF;

  INSERT INTO public.security_audit_logs (
    actor_id, actor_role, actor_name, action, module, target_table, target_id, summary, metadata
  ) VALUES (
    v_actor_id, v_actor_role, COALESCE(v_actor_name, 'System'),
    p_action, p_module, p_target_table, p_target_id, p_summary, COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Harden prevent_audited_hard_delete search_path
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_audited_hard_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Hard delete is disabled on audited table %. Use Cancel instead.', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Fix guard_daily_cash_closing_lock timezone (Asia/Dhaka for tuition_payments)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_daily_cash_closing_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_target_date DATE;
  v_is_locked BOOLEAN;
  v_new JSONB := to_jsonb(NEW);
  v_payment_ts TIMESTAMPTZ;
BEGIN
  IF TG_TABLE_NAME = 'tuition_payments' THEN
    IF TG_OP = 'UPDATE' AND LOWER(COALESCE(v_new->>'status', '')) IN ('void', 'voided', 'refunded') THEN
      RETURN NEW;
    END IF;
    IF NULLIF(v_new->>'payment_date', '') IS NOT NULL THEN
      v_payment_ts := (v_new->>'payment_date')::TIMESTAMPTZ;
      v_target_date := (v_payment_ts AT TIME ZONE 'Asia/Dhaka')::DATE;
    END IF;
  ELSIF TG_TABLE_NAME = 'income_entries' THEN
    v_target_date := NULLIF(v_new->>'income_date', '')::DATE;
  ELSIF TG_TABLE_NAME = 'expense_entries' THEN
    v_target_date := NULLIF(v_new->>'expense_date', '')::DATE;
  ELSIF TG_TABLE_NAME = 'wallet_transfers' THEN
    v_target_date := NULLIF(v_new->>'transfer_date', '')::DATE;
  END IF;

  IF v_target_date IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.daily_cash_closings
      WHERE closing_date = v_target_date AND status = 'locked'
    ) INTO v_is_locked;

    IF v_is_locked THEN
      RAISE EXCEPTION 'Daily cash register for % is locked. Unlock it from Daily Cash Closing before recording entries.', v_target_date
        USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Fix staff_attendance_records UNIQUE constraints for ON CONFLICT support
-- ------------------------------------------------------------------------------
DROP INDEX IF EXISTS public.uq_staff_att_teacher_date;
DROP INDEX IF EXISTS public.uq_staff_att_staff_date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_staff_att_teacher_date_full'
      AND conrelid = 'public.staff_attendance_records'::regclass
  ) THEN
    ALTER TABLE public.staff_attendance_records
      ADD CONSTRAINT uq_staff_att_teacher_date_full UNIQUE (teacher_id, att_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uq_staff_att_staff_date_full'
      AND conrelid = 'public.staff_attendance_records'::regclass
  ) THEN
    ALTER TABLE public.staff_attendance_records
      ADD CONSTRAINT uq_staff_att_staff_date_full UNIQUE (staff_id, att_date);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. Restrict admin-only SECURITY DEFINER RPCs (prevent class_teacher escalation)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_leave_to_attendance_atomic(
  p_leave_id UUID,
  p_action TEXT,
  p_cancel_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
  v_d DATE;
  v_class_id UUID;
  v_section_id UUID;
  v_count INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: administrator role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_leave FROM public.leave_requests WHERE id = p_leave_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Leave request not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_action = 'approve' THEN
    UPDATE public.leave_requests
    SET status = 'approved',
        approved_by = auth.uid(),
        approved_at = now(),
        days_count = GREATEST(1, (end_date - start_date) + 1)
    WHERE id = p_leave_id;

    IF v_leave.person_type = 'student' AND v_leave.student_id IS NOT NULL THEN
      SELECT class_id, section_id INTO v_class_id, v_section_id
      FROM public.students WHERE id = v_leave.student_id;

      IF v_class_id IS NOT NULL THEN
        FOR v_d IN SELECT generate_series(v_leave.start_date, v_leave.end_date, '1 day'::interval)::DATE LOOP
          INSERT INTO public.attendance_records (student_id, class_id, section_id, att_date, status, source, locked_by_leave_id)
          VALUES (v_leave.student_id, v_class_id, v_section_id, v_d, 'LV', 'leave', p_leave_id)
          ON CONFLICT (student_id, att_date) DO UPDATE
            SET status = 'LV', source = 'leave', locked_by_leave_id = p_leave_id;
          v_count := v_count + 1;
        END LOOP;
      END IF;
    ELSIF v_leave.person_type = 'teacher' AND v_leave.teacher_id IS NOT NULL THEN
      FOR v_d IN SELECT generate_series(v_leave.start_date, v_leave.end_date, '1 day'::interval)::DATE LOOP
        INSERT INTO public.staff_attendance_records (person_type, teacher_id, att_date, status, source, locked_by_leave_id)
        VALUES ('teacher', v_leave.teacher_id, v_d, 'LV', 'leave', p_leave_id)
        ON CONFLICT (teacher_id, att_date) DO UPDATE
          SET status = 'LV', source = 'leave', locked_by_leave_id = p_leave_id;
        v_count := v_count + 1;
      END LOOP;
    ELSIF v_leave.person_type = 'staff' AND v_leave.staff_id IS NOT NULL THEN
      FOR v_d IN SELECT generate_series(v_leave.start_date, v_leave.end_date, '1 day'::interval)::DATE LOOP
        INSERT INTO public.staff_attendance_records (person_type, staff_id, att_date, status, source, locked_by_leave_id)
        VALUES ('staff', v_leave.staff_id, v_d, 'LV', 'leave', p_leave_id)
        ON CONFLICT (staff_id, att_date) DO UPDATE
          SET status = 'LV', source = 'leave', locked_by_leave_id = p_leave_id;
        v_count := v_count + 1;
      END LOOP;
    END IF;

    PERFORM public.write_activity_log('APPROVE', 'attendance', 'leave_requests', p_leave_id::TEXT,
      format('Approved leave request and locked %s attendance day(s).', v_count));
    RETURN jsonb_build_object('status', 'approved', 'synced_days', v_count);

  ELSIF p_action = 'cancel' THEN
    IF NULLIF(TRIM(COALESCE(p_cancel_reason, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Cancellation reason is required.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.leave_requests
    SET status = 'cancelled',
        cancel_reason = TRIM(p_cancel_reason),
        cancelled_by = auth.uid(),
        cancelled_at = now()
    WHERE id = p_leave_id;

    DELETE FROM public.attendance_records WHERE locked_by_leave_id = p_leave_id;
    DELETE FROM public.staff_attendance_records WHERE locked_by_leave_id = p_leave_id;

    PERFORM public.write_activity_log('CANCEL', 'attendance', 'leave_requests', p_leave_id::TEXT,
      format('Cancelled leave request: %s', TRIM(p_cancel_reason)));
    RETURN jsonb_build_object('status', 'cancelled');
  ELSE
    RAISE EXCEPTION 'Invalid action: %', p_action USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.reorder_class_rolls_atomic(
  p_class_id UUID,
  p_section_id UUID,
  p_rolls JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_item JSONB;
  v_count INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: administrator role required' USING ERRCODE = '42501';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rolls) LOOP
    UPDATE public.students
    SET roll = '__TMP_' || id::TEXT
    WHERE id = (v_item->>'student_id')::UUID
      AND class_id = p_class_id
      AND (p_section_id IS NULL OR section_id = p_section_id);
  END LOOP;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rolls) LOOP
    UPDATE public.students
    SET roll = TRIM(v_item->>'roll')
    WHERE id = (v_item->>'student_id')::UUID
      AND class_id = p_class_id
      AND (p_section_id IS NULL OR section_id = p_section_id);
    v_count := v_count + 1;
  END LOOP;

  PERFORM public.write_activity_log('UPDATE', 'students', 'students', p_class_id::TEXT,
    format('Reordered rolls for %s student(s).', v_count));
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.promote_individual_student_atomic(
  p_student_id UUID,
  p_target_year TEXT,
  p_target_class_id UUID,
  p_target_section_id UUID,
  p_new_roll TEXT,
  p_copy_optional_subjects BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_student public.students%ROWTYPE;
  v_resolved_section_id UUID := p_target_section_id;
  v_copied INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: administrator role required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_resolved_section_id IS NULL THEN
    SELECT id INTO v_resolved_section_id
    FROM public.sections
    WHERE class_id = p_target_class_id
    ORDER BY name ASC
    LIMIT 1;
    IF v_resolved_section_id IS NULL THEN
      RAISE EXCEPTION 'Target class has no sections configured. Please create a section first.' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.students
  SET class_id = p_target_class_id,
      section_id = v_resolved_section_id,
      roll = TRIM(p_new_roll),
      academic_year = TRIM(p_target_year),
      status = 'active'
  WHERE id = p_student_id;

  IF p_copy_optional_subjects THEN
    INSERT INTO public.student_optional_subjects (student_id, subject_id, academic_year, is_fourth_subject)
    SELECT p_student_id, s.subject_id, TRIM(p_target_year), s.is_fourth_subject
    FROM public.student_optional_subjects s
    WHERE s.student_id = p_student_id
      AND s.academic_year = COALESCE(v_student.academic_year, TRIM(p_target_year))
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_copied = ROW_COUNT;
  END IF;

  PERFORM public.write_activity_log('PROMOTE', 'promotion', 'students', p_student_id::TEXT,
    format('Promoted %s to session %s (Roll %s).', v_student.name, p_target_year, p_new_roll),
    jsonb_build_object('copied_optional_subjects', v_copied));

  RETURN jsonb_build_object(
    'student_id', p_student_id,
    'target_year', p_target_year,
    'target_section_id', v_resolved_section_id,
    'copied_optional_subjects', v_copied
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Harden Payroll Disbursal RPCs (search_path + derive actor from auth.uid())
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
    slip_number, staff_id, staff_type, month, year,
    basic_salary, allowances, deductions, gross_salary, net_salary,
    payment_method, paid_by, payment_date, note, status
  )
  VALUES (
    p_slip_number, p_staff_id, 'teacher', p_month, p_year,
    p_basic_salary, COALESCE(p_allowances, '{}'::jsonb), COALESCE(p_deductions, '{}'::jsonb), p_gross_salary, p_net_salary,
    COALESCE(p_payment_method, 'cash'), v_actor_id, COALESCE(p_payment_date, now()), p_note, 'paid'
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category, amount, description, payment_method, paid_by,
    expense_date, month, year, reference_type, reference_id
  )
  VALUES (
    'salary', p_net_salary,
    format('Salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Teacher'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'), v_actor_id,
    p_expense_date, p_month, p_year, 'salary_payment', v_payment.id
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
    slip_number, staff_id, month, year,
    basic_salary, allowances, deductions, gross_salary, net_salary,
    payment_method, paid_by, payment_date, note, status
  )
  VALUES (
    p_slip_number, p_staff_id, p_month, p_year,
    p_basic_salary, COALESCE(p_allowances, '{}'::jsonb), COALESCE(p_deductions, '{}'::jsonb), p_gross_salary, p_net_salary,
    COALESCE(p_payment_method, 'cash'), v_actor_id, COALESCE(p_payment_date, now()), p_note, 'paid'
  )
  RETURNING * INTO v_payment;

  INSERT INTO public.expense_entries (
    category, amount, description, payment_method, paid_by,
    expense_date, month, year, reference_type, reference_id
  )
  VALUES (
    'salary', p_net_salary,
    format('Staff salary paid to %s for %s %s (Slip: %s)', COALESCE(p_staff_name, 'Staff'), p_month_name, p_year, p_slip_number),
    COALESCE(p_payment_method, 'cash'), v_actor_id,
    p_expense_date, p_month, p_year, 'staff_salary_payment', v_payment.id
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
-- 7. Harden get_wallet_balances() (no refund double-deduction, full method map)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalize_wallet_key(p_method TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE LOWER(TRIM(COALESCE(p_method, 'cash')))
    WHEN 'cash' THEN 'cash'
    WHEN 'bkash' THEN 'bkash'
    WHEN 'mobile_banking' THEN 'bkash'
    WHEN 'nagad' THEN 'nagad'
    WHEN 'bank' THEN 'bank'
    WHEN 'card' THEN 'bank'
    WHEN 'cheque' THEN 'bank'
    WHEN 'check' THEN 'bank'
    ELSE 'other'
  END;
$$;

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
    -- Tuition payments already reflect partial refund decrements & exclude void/refunded rows
    SELECT COALESCE(SUM(amount_paid), 0) INTO v_fee_in
    FROM public.tuition_payments
    WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('void', 'voided', 'refunded')
      AND public.normalize_wallet_key(payment_method) = v_w;

    -- Exclude auto-synced tuition receipts and salary reversals
    SELECT COALESCE(SUM(amount), 0) INTO v_other_in
    FROM public.income_entries
    WHERE COALESCE(reference_type, '') NOT IN ('tuition_payment', 'tuition', 'salary_reversal', 'staff_salary_reversal')
      AND public.normalize_wallet_key(payment_method) = v_w;

    -- Exclude auto-synced salary expenses AND tuition refund expenses (already reflected in tuition_payments)
    SELECT COALESCE(SUM(amount), 0) INTO v_exp_out
    FROM public.expense_entries
    WHERE COALESCE(reference_type, '') NOT IN ('salary_payment', 'staff_salary_payment', 'salary', 'tuition_payment')
      AND public.normalize_wallet_key(payment_method) = v_w;

    SELECT COALESCE(
      (SELECT COALESCE(SUM(net_salary), 0) FROM public.salary_payments
       WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided')
         AND public.normalize_wallet_key(payment_method) = v_w) +
      (SELECT COALESCE(SUM(net_salary), 0) FROM public.staff_salary_payments
       WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided')
         AND public.normalize_wallet_key(payment_method) = v_w),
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

-- ------------------------------------------------------------------------------
-- 8. Harden perform_yearly_promotion & undo_yearly_promotion
--    (safe numeric roll cast, case-insensitive gender, update academic_year,
--     soft-graduate Examinee students instead of destructive CASCADE DELETE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.perform_yearly_promotion(
  p_target_year TEXT DEFAULT NULL,
  p_holdback_student_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_school RECORD;
  v_current_year TEXT;
  v_next_year TEXT;
  v_examinee_class_id UUID;
  v_gender_split_class_id UUID;
  v_gender_split_nv INTEGER;
  v_cls RECORD;
  v_next_cls_id UUID;
  v_sec RECORD;
  v_stu RECORD;
  v_target_section_id UUID;
  v_boys_section_id UUID;
  v_girls_section_id UUID;
  v_sorted_students RECORD;
  v_roll_counter INTEGER;
  v_promoted INTEGER := 0;
  v_archived INTEGER := 0;
  v_new_examinee INTEGER := 0;
  v_holdback_ids UUID[] := COALESCE(p_holdback_student_ids, ARRAY[]::UUID[]);
  v_held_back INTEGER := 0;
  v_snapshot JSONB;
  v_log_id UUID;
  v_marks_snap JSONB;
  v_is_class_ten BOOLEAN;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT id, current_academic_year, last_promotion_year, gender_split_class_id
  INTO v_school
  FROM public.school_info
  LIMIT 1;

  IF v_school.id IS NULL THEN
    RAISE EXCEPTION 'School info not configured';
  END IF;

  v_current_year := COALESCE(NULLIF(v_school.current_academic_year, ''), EXTRACT(YEAR FROM NOW() AT TIME ZONE 'Asia/Dhaka')::TEXT);
  IF v_school.last_promotion_year IS NOT NULL AND v_school.last_promotion_year = v_current_year THEN
    RAISE EXCEPTION 'Promotion already completed for year %. Cannot run twice.', v_current_year;
  END IF;

  v_next_year := COALESCE(p_target_year, (COALESCE(v_current_year::INTEGER, EXTRACT(YEAR FROM NOW() AT TIME ZONE 'Asia/Dhaka')::INTEGER) + 1)::TEXT);
  v_gender_split_class_id := v_school.gender_split_class_id;

  IF v_gender_split_class_id IS NOT NULL THEN
    SELECT numeric_value INTO v_gender_split_nv
    FROM public.classes
    WHERE id = v_gender_split_class_id;
  END IF;

  IF COALESCE(array_length(v_holdback_ids, 1), 0) > 0 THEN
    SELECT COUNT(*)::INTEGER INTO v_held_back
    FROM public.students
    WHERE id = ANY(v_holdback_ids);
  END IF;

  SELECT jsonb_build_object(
    'students', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id,
        'student_id', s.student_id,
        'class_id', s.class_id,
        'section_id', s.section_id,
        'roll', s.roll,
        'name', s.name,
        'gender', s.gender,
        'status', s.status,
        'academic_year', s.academic_year,
        'father_name', s.father_name,
        'mother_name', s.mother_name,
        'date_of_birth', s.date_of_birth,
        'phone', s.phone,
        'address', s.address,
        'blood_group', s.blood_group,
        'group_name', s.group_name,
        'residence_type', s.residence_type,
        'uses_transport', s.uses_transport,
        'transport_route', s.transport_route,
        'pickup_point', s.pickup_point,
        'vehicle_no', s.vehicle_no,
        'dormitory_info', s.dormitory_info,
        'advance_balance', s.advance_balance
      ))
      FROM public.students s
    ), '[]'::jsonb),
    'school_info', jsonb_build_object(
      'current_academic_year', v_school.current_academic_year,
      'last_promotion_year', v_school.last_promotion_year
    )
  ) INTO v_snapshot;

  SELECT id INTO v_examinee_class_id
  FROM public.classes
  WHERE LOWER(TRIM(name)) = 'examinee';

  IF v_examinee_class_id IS NULL THEN
    INSERT INTO public.classes (name, numeric_value)
    VALUES ('Examinee', 999)
    RETURNING id INTO v_examinee_class_id;
  END IF;

  -- Archive & soft-graduate Examinee students (preserves marks, results, attendance for history & Undo)
  FOR v_stu IN
    SELECT s.*, sec.name AS section_name, c.name AS class_name
    FROM public.students s
    JOIN public.sections sec ON sec.id = s.section_id
    JOIN public.classes c ON c.id = s.class_id
    WHERE s.class_id = v_examinee_class_id
      AND COALESCE(s.status, 'active') = 'active'
      AND NOT (s.id = ANY(v_holdback_ids))
  LOOP
    SELECT COALESCE(
      jsonb_agg(jsonb_build_object(
        'exam_id', m.exam_id,
        'subject_id', m.subject_id,
        'academic_year', m.academic_year,
        'theory', m.theory,
        'mcq', m.mcq,
        'practical', m.practical,
        'total', m.total
      )),
      '[]'::jsonb
    ) INTO v_marks_snap
    FROM public.marks m
    WHERE m.student_id = v_stu.id;

    INSERT INTO public.archived_students (
      original_student_id, student_id_text, class_name, section_name, roll, name,
      gender, father_name, mother_name, date_of_birth, phone, address, blood_group, group_name,
      final_total_marks, final_total_full_marks, final_gpa, final_grade, final_position,
      marks_snapshot, old_class_id, old_section_id, archived_year
    )
    SELECT
      v_stu.id, v_stu.student_id, v_stu.class_name, v_stu.section_name, v_stu.roll, v_stu.name,
      v_stu.gender, v_stu.father_name, v_stu.mother_name, v_stu.date_of_birth, v_stu.phone, v_stu.address, v_stu.blood_group, v_stu.group_name,
      COALESCE(fr.total_marks, 0), COALESCE(fr.total_full_marks, 0), COALESCE(fr.gpa, 0), COALESCE(fr.grade, ''), fr.position,
      v_marks_snap, v_stu.class_id, v_stu.section_id, v_current_year
    FROM (SELECT 1) AS dummy
    LEFT JOIN public.final_results fr
      ON fr.student_id = v_stu.id AND fr.academic_year = v_current_year;

    UPDATE public.students
    SET status = 'graduated'
    WHERE id = v_stu.id;

    v_archived := v_archived + 1;
  END LOOP;

  FOR v_cls IN
    SELECT c.id, c.name, c.numeric_value
    FROM public.classes c
    WHERE c.numeric_value IS NOT NULL
      AND LOWER(TRIM(c.name)) != 'examinee'
    ORDER BY c.numeric_value DESC
  LOOP
    v_is_class_ten := (v_cls.numeric_value = 10) OR LOWER(TRIM(v_cls.name)) IN ('10', 'ten', 'class 10');
    IF v_is_class_ten THEN
      v_next_cls_id := v_examinee_class_id;
    ELSE
      SELECT id INTO v_next_cls_id
      FROM public.classes
      WHERE numeric_value = v_cls.numeric_value + 1
        AND LOWER(TRIM(name)) != 'examinee';
      IF v_next_cls_id IS NULL THEN
        CONTINUE;
      END IF;
    END IF;

    FOR v_sec IN
      SELECT sec.id, sec.name
      FROM public.sections sec
      WHERE sec.class_id = v_cls.id
      ORDER BY sec.name
    LOOP
      IF v_gender_split_class_id IS NOT NULL
         AND v_gender_split_nv IS NOT NULL
         AND (SELECT numeric_value FROM public.classes WHERE id = v_next_cls_id) >= v_gender_split_nv
         AND v_next_cls_id != v_examinee_class_id THEN

        SELECT id INTO v_boys_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND LOWER(TRIM(name)) = 'boys';
        IF v_boys_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, 'Boys') RETURNING id INTO v_boys_section_id;
        END IF;

        SELECT id INTO v_girls_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND LOWER(TRIM(name)) = 'girls';
        IF v_girls_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, 'Girls') RETURNING id INTO v_girls_section_id;
        END IF;

        v_roll_counter := COALESCE((
          SELECT MAX(CASE WHEN s.roll ~ '^[0-9]+$' THEN s.roll::INTEGER ELSE 0 END)
          FROM public.students s
          WHERE s.class_id = v_next_cls_id AND s.section_id = v_boys_section_id
        ), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
            AND COALESCE(s.status, 'active') = 'active'
            AND LOWER(TRIM(COALESCE(s.gender, ''))) = 'male'
            AND NOT (s.id = ANY(v_holdback_ids))
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students
          SET class_id = v_next_cls_id, section_id = v_boys_section_id, roll = v_roll_counter::TEXT, academic_year = v_next_year
          WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;

        v_roll_counter := COALESCE((
          SELECT MAX(CASE WHEN s.roll ~ '^[0-9]+$' THEN s.roll::INTEGER ELSE 0 END)
          FROM public.students s
          WHERE s.class_id = v_next_cls_id AND s.section_id = v_girls_section_id
        ), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
            AND COALESCE(s.status, 'active') = 'active'
            AND LOWER(TRIM(COALESCE(s.gender, ''))) = 'female'
            AND NOT (s.id = ANY(v_holdback_ids))
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students
          SET class_id = v_next_cls_id, section_id = v_girls_section_id, roll = v_roll_counter::TEXT, academic_year = v_next_year
          WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;

        SELECT id INTO v_target_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND name = v_sec.name;
        IF v_target_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, v_sec.name) RETURNING id INTO v_target_section_id;
        END IF;

        v_roll_counter := COALESCE((
          SELECT MAX(CASE WHEN s.roll ~ '^[0-9]+$' THEN s.roll::INTEGER ELSE 0 END)
          FROM public.students s
          WHERE s.class_id = v_next_cls_id AND s.section_id = v_target_section_id
        ), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
            AND COALESCE(s.status, 'active') = 'active'
            AND LOWER(TRIM(COALESCE(s.gender, ''))) NOT IN ('male', 'female')
            AND NOT (s.id = ANY(v_holdback_ids))
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students
          SET class_id = v_next_cls_id, section_id = v_target_section_id, roll = v_roll_counter::TEXT, academic_year = v_next_year
          WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;
      ELSE
        SELECT id INTO v_target_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND name = v_sec.name;
        IF v_target_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, v_sec.name) RETURNING id INTO v_target_section_id;
        END IF;

        v_roll_counter := COALESCE((
          SELECT MAX(CASE WHEN s.roll ~ '^[0-9]+$' THEN s.roll::INTEGER ELSE 0 END)
          FROM public.students s
          WHERE s.class_id = v_next_cls_id AND s.section_id = v_target_section_id
        ), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
            AND COALESCE(s.status, 'active') = 'active'
            AND NOT (s.id = ANY(v_holdback_ids))
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students
          SET class_id = v_next_cls_id, section_id = v_target_section_id, roll = v_roll_counter::TEXT, academic_year = v_next_year
          WHERE id = v_sorted_students.id;
          IF v_next_cls_id = v_examinee_class_id THEN
            v_new_examinee := v_new_examinee + 1;
          END IF;
          v_promoted := v_promoted + 1;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;

  UPDATE public.school_info
  SET current_academic_year = v_next_year,
      last_promotion_year = v_current_year
  WHERE id = v_school.id;

  INSERT INTO public.promotion_logs (
    academic_year_from, academic_year_to, promoted_count, archived_count, examinee_count, snapshot
  )
  VALUES (
    v_current_year, v_next_year, v_promoted, v_archived, v_new_examinee, v_snapshot
  )
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'promotion_log_id', v_log_id,
    'promoted', v_promoted,
    'archived', v_archived,
    'new_examinee', v_new_examinee,
    'held_back', v_held_back,
    'academic_year_from', v_current_year,
    'academic_year_to', v_next_year
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_yearly_promotion(p_log_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_log RECORD;
  v_stu JSONB;
  v_school_snap JSONB;
  v_restored INTEGER := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_log FROM public.promotion_logs WHERE id = p_log_id;
  IF v_log.id IS NULL THEN
    RAISE EXCEPTION 'Promotion log not found';
  END IF;
  IF v_log.is_undone THEN
    RAISE EXCEPTION 'This promotion has already been undone';
  END IF;
  IF v_log.performed_at < NOW() - INTERVAL '24 hours' THEN
    RAISE EXCEPTION 'Undo window expired. Promotion can only be undone within 24 hours.';
  END IF;

  v_school_snap := v_log.snapshot -> 'school_info';
  UPDATE public.school_info
  SET current_academic_year = v_school_snap ->> 'current_academic_year',
      last_promotion_year = v_school_snap ->> 'last_promotion_year'
  WHERE id IS NOT NULL;

  DELETE FROM public.archived_students WHERE archived_year = v_log.academic_year_from;

  FOR v_stu IN SELECT * FROM jsonb_array_elements(v_log.snapshot -> 'students')
  LOOP
    IF EXISTS (SELECT 1 FROM public.students WHERE id = (v_stu ->> 'id')::UUID) THEN
      UPDATE public.students
      SET class_id = (v_stu ->> 'class_id')::UUID,
          section_id = (v_stu ->> 'section_id')::UUID,
          roll = v_stu ->> 'roll',
          status = COALESCE(NULLIF(v_stu ->> 'status', ''), status, 'active'),
          academic_year = COALESCE(NULLIF(v_stu ->> 'academic_year', ''), academic_year),
          residence_type = COALESCE(NULLIF(v_stu ->> 'residence_type', ''), residence_type),
          uses_transport = COALESCE((v_stu ->> 'uses_transport')::BOOLEAN, uses_transport),
          transport_route = COALESCE(v_stu ->> 'transport_route', transport_route),
          pickup_point = COALESCE(v_stu ->> 'pickup_point', pickup_point),
          vehicle_no = COALESCE(v_stu ->> 'vehicle_no', vehicle_no),
          dormitory_info = COALESCE(v_stu ->> 'dormitory_info', dormitory_info),
          advance_balance = COALESCE((v_stu ->> 'advance_balance')::NUMERIC, advance_balance)
      WHERE id = (v_stu ->> 'id')::UUID;
    ELSE
      INSERT INTO public.students (
        id, student_id, class_id, section_id, roll, name,
        gender, status, academic_year,
        father_name, mother_name, date_of_birth, phone, address, blood_group, group_name,
        residence_type, uses_transport, transport_route, pickup_point, vehicle_no, dormitory_info, advance_balance
      )
      VALUES (
        (v_stu ->> 'id')::UUID,
        v_stu ->> 'student_id',
        (v_stu ->> 'class_id')::UUID,
        (v_stu ->> 'section_id')::UUID,
        v_stu ->> 'roll',
        v_stu ->> 'name',
        COALESCE(v_stu ->> 'gender', ''),
        COALESCE(NULLIF(v_stu ->> 'status', ''), 'active'),
        COALESCE(NULLIF(v_stu ->> 'academic_year', ''), v_log.academic_year_from),
        COALESCE(v_stu ->> 'father_name', ''),
        COALESCE(v_stu ->> 'mother_name', ''),
        COALESCE(v_stu ->> 'date_of_birth', ''),
        COALESCE(v_stu ->> 'phone', ''),
        COALESCE(v_stu ->> 'address', ''),
        COALESCE(v_stu ->> 'blood_group', ''),
        v_stu ->> 'group_name',
        COALESCE(NULLIF(v_stu ->> 'residence_type', ''), 'non_residential'),
        COALESCE((v_stu ->> 'uses_transport')::BOOLEAN, FALSE),
        COALESCE(v_stu ->> 'transport_route', ''),
        COALESCE(v_stu ->> 'pickup_point', ''),
        COALESCE(v_stu ->> 'vehicle_no', ''),
        COALESCE(v_stu ->> 'dormitory_info', ''),
        COALESCE((v_stu ->> 'advance_balance')::NUMERIC, 0)
      )
      ON CONFLICT (id) DO UPDATE SET
        class_id = EXCLUDED.class_id,
        section_id = EXCLUDED.section_id,
        roll = EXCLUDED.roll,
        status = EXCLUDED.status,
        academic_year = EXCLUDED.academic_year,
        residence_type = EXCLUDED.residence_type,
        uses_transport = EXCLUDED.uses_transport,
        transport_route = EXCLUDED.transport_route,
        pickup_point = EXCLUDED.pickup_point,
        vehicle_no = EXCLUDED.vehicle_no,
        dormitory_info = EXCLUDED.dormitory_info,
        advance_balance = EXCLUDED.advance_balance;
    END IF;
    v_restored := v_restored + 1;
  END LOOP;

  UPDATE public.promotion_logs
  SET is_undone = TRUE,
      undone_at = NOW()
  WHERE id = p_log_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'restored', v_restored,
    'academic_year_restored', v_school_snap ->> 'current_academic_year'
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. REVOKE PUBLIC / anon EXECUTE on all SECURITY DEFINER RPCs
-- ------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.write_activity_log(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.write_activity_log(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.sync_leave_to_attendance_atomic(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_leave_to_attendance_atomic(UUID, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.reorder_class_rolls_atomic(UUID, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_class_rolls_atomic(UUID, UUID, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.promote_individual_student_atomic(UUID, TEXT, UUID, UUID, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.promote_individual_student_atomic(UUID, TEXT, UUID, UUID, TEXT, BOOLEAN) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.generate_class_dues_atomic(UUID, TEXT, INT, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_class_dues_atomic(UUID, TEXT, INT, INT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_salary_payment_atomic(UUID, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_salary_payment_atomic(UUID, BOOLEAN, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.move_wallet_money_atomic(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_wallet_money_atomic(TEXT, TEXT, NUMERIC, DATE, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_wallet_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_wallet_balances() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.disburse_teacher_salary_atomic(TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disburse_teacher_salary_atomic(TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.disburse_staff_salary_atomic(TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disburse_staff_salary_atomic(TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.perform_yearly_promotion(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perform_yearly_promotion(TEXT, UUID[]) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.undo_yearly_promotion(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_yearly_promotion(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 10. Harden RLS policies from 20261224000002 (explicit INSERT/UPDATE/DELETE
--     + admin-only staff attendance/biometrics/integrations + tenant scoping)
-- ------------------------------------------------------------------------------

-- 10a. Integration settings: super_admin only (contains third-party API secrets)
DROP POLICY IF EXISTS integration_settings_admin ON public.integration_settings;
CREATE POLICY integration_settings_super_admin ON public.integration_settings
  FOR ALL TO authenticated
  USING (public.profile_role() = 'super_admin')
  WITH CHECK (public.profile_role() = 'super_admin');

-- 10b. Admin-only staff attendance & biometric tables
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'staff_attendance_records',
    'biometric_device_mappings',
    'biometric_punch_logs'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_select', v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_write', v_tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_admin_all', v_tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'')) WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))',
      v_tbl || '_admin_all', v_tbl
    );
  END LOOP;
END $$;

-- 10c. student_optional_subjects: class_teacher read-scoped; write for admin/exam_controller only
DROP POLICY IF EXISTS student_optional_subjects_select ON public.student_optional_subjects;
DROP POLICY IF EXISTS student_optional_subjects_write ON public.student_optional_subjects;
DROP POLICY IF EXISTS student_optional_subjects_insert ON public.student_optional_subjects;
DROP POLICY IF EXISTS student_optional_subjects_update ON public.student_optional_subjects;
DROP POLICY IF EXISTS student_optional_subjects_delete ON public.student_optional_subjects;

CREATE POLICY student_optional_subjects_select ON public.student_optional_subjects
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = student_optional_subjects.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY student_optional_subjects_insert ON public.student_optional_subjects
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY student_optional_subjects_update ON public.student_optional_subjects
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY student_optional_subjects_delete ON public.student_optional_subjects
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 10d. message_threads & thread_messages: class_teacher scoped to assigned sections; DELETE admin-only
DROP POLICY IF EXISTS message_threads_select ON public.message_threads;
DROP POLICY IF EXISTS message_threads_write ON public.message_threads;
DROP POLICY IF EXISTS message_threads_insert ON public.message_threads;
DROP POLICY IF EXISTS message_threads_update ON public.message_threads;
DROP POLICY IF EXISTS message_threads_delete ON public.message_threads;

CREATE POLICY message_threads_select ON public.message_threads
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = message_threads.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY message_threads_insert ON public.message_threads
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = message_threads.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY message_threads_update ON public.message_threads
  FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = message_threads.student_id
          AND cta.user_id = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = message_threads.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY message_threads_delete ON public.message_threads
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS thread_messages_select ON public.thread_messages;
DROP POLICY IF EXISTS thread_messages_write ON public.thread_messages;
DROP POLICY IF EXISTS thread_messages_insert ON public.thread_messages;
DROP POLICY IF EXISTS thread_messages_update ON public.thread_messages;
DROP POLICY IF EXISTS thread_messages_delete ON public.thread_messages;

CREATE POLICY thread_messages_select ON public.thread_messages
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.message_threads mt
        JOIN public.students s ON s.id = mt.student_id
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE mt.id = thread_messages.thread_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY thread_messages_insert ON public.thread_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.message_threads mt
        JOIN public.students s ON s.id = mt.student_id
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE mt.id = thread_messages.thread_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY thread_messages_update ON public.thread_messages
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

CREATE POLICY thread_messages_delete ON public.thread_messages
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

-- 10e. Split remaining FOR ALL policies into explicit INSERT / UPDATE / DELETE
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT * FROM (VALUES
      ('academic_sessions', 'settings'),
      ('designations', 'settings'),
      ('academic_calendar_events', 'calendar'),
      ('teacher_subject_assignments', 'teachers'),
      ('exam_types', 'exams'),
      ('result_remarks_rules', 'results'),
      ('result_rule_settings', 'results'),
      ('exam_mark_combinations', 'results'),
      ('courses', 'courses'),
      ('course_teachers', 'courses'),
      ('course_enrollments', 'courses'),
      ('course_fee_dues', 'courses'),
      ('course_attendance', 'courses'),
      ('course_exams', 'courses'),
      ('course_exam_marks', 'courses'),
      ('fee_types', 'tuition'),
      ('fee_assignments', 'tuition'),
      ('student_fee_discounts', 'tuition'),
      ('student_fee_dues', 'tuition'),
      ('accounting_categories', 'finance'),
      ('wallet_transfers', 'finance')
    ) AS t(tbl, mod)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_write', v_rec.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_insert', v_rec.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_update', v_rec.tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_delete', v_rec.tbl);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''add''))',
      v_rec.tbl || '_insert', v_rec.tbl, v_rec.mod
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''edit'')) WITH CHECK (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''edit''))',
      v_rec.tbl || '_update', v_rec.tbl, v_rec.mod, v_rec.mod
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''delete''))',
      v_rec.tbl || '_delete', v_rec.tbl, v_rec.mod
    );
  END LOOP;
END $$;

COMMIT;

-- ==============================================================================
-- MIGRATION: 20261224000002_master_erp_upgrade_rpcs_and_rls.sql
-- DESCRIPTION: Dynamic RBAC helper, data-integrity guard triggers (4th subject
--   lock, result rule lock when published, certificate clearance block,
--   no-hard-delete on audited records, daily cash closing lock), atomic RPCs
--   for leave sync, roll reorder, individual promotion, due generation, group
--   fee collection, batch payroll, salary cancel reversal, wallet transfers,
--   live wallet balances, activity logging, and RLS policies.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. DYNAMIC RBAC PERMISSION CHECKER
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.has_permission(
  p_module TEXT,
  p_action TEXT DEFAULT 'view'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_row public.rbac_role_permissions%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN TRUE;
  END IF;

  v_role := public.profile_role();
  IF v_role IS NULL OR v_role = 'pending' THEN
    RETURN FALSE;
  END IF;

  IF v_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'admin' THEN
    IF p_module IN ('users', 'roles') AND p_action <> 'view' THEN
      RETURN FALSE;
    END IF;
    IF p_module = 'users' THEN
      RETURN FALSE;
    END IF;
    RETURN TRUE;
  END IF;

  SELECT * INTO v_row
  FROM public.rbac_role_permissions
  WHERE role_slug = v_role AND module_key = p_module;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  CASE LOWER(p_action)
    WHEN 'view' THEN RETURN v_row.can_view;
    WHEN 'add' THEN RETURN v_row.can_add;
    WHEN 'edit' THEN RETURN v_row.can_edit;
    WHEN 'delete' THEN RETURN v_row.can_delete;
    ELSE RETURN FALSE;
  END CASE;
END;
$$;

-- ==============================================================================
-- 2. ACTIVITY LOG HELPER
-- ==============================================================================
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
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT := COALESCE(public.profile_role(), 'system');
  v_actor_name TEXT;
BEGIN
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

GRANT EXECUTE ON FUNCTION public.write_activity_log(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated, service_role;

-- ==============================================================================
-- 3. DATA INTEGRITY & BUSINESS-RULE TRIGGERS
-- ==============================================================================

-- 3a. Block removing/changing an optional subject if marks or exam attendance exist
CREATE OR REPLACE FUNCTION public.guard_optional_subject_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_has_marks BOOLEAN := FALSE;
  v_has_att BOOLEAN := FALSE;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM public.marks
    WHERE student_id = OLD.student_id
      AND subject_id = OLD.subject_id
      AND (academic_year = OLD.academic_year OR OLD.academic_year IS NULL)
  ) INTO v_has_marks;

  SELECT EXISTS (
    SELECT 1 FROM public.exam_attendance
    WHERE student_id = OLD.student_id
      AND subject_id = OLD.subject_id
  ) INTO v_has_att;

  IF v_has_marks OR v_has_att THEN
    RAISE EXCEPTION 'Cannot remove optional subject: exam marks or attendance already exist for this student.'
      USING ERRCODE = '22023';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_optional_subject_delete ON public.student_optional_subjects;
CREATE TRIGGER tr_guard_optional_subject_delete
  BEFORE DELETE OR UPDATE OF subject_id ON public.student_optional_subjects
  FOR EACH ROW EXECUTE FUNCTION public.guard_optional_subject_delete();

-- 3b. Block editing Result Rules when any exam is published
CREATE OR REPLACE FUNCTION public.guard_result_rules_when_published()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF (
    NEW.apply_fourth_subject_rule IS DISTINCT FROM OLD.apply_fourth_subject_rule
    OR NEW.fourth_subject_gp_deduction IS DISTINCT FROM OLD.fourth_subject_gp_deduction
    OR NEW.cap_gpa_at_five IS DISTINCT FROM OLD.cap_gpa_at_five
    OR NEW.fourth_subject_fail_affects_overall IS DISTINCT FROM OLD.fourth_subject_fail_affects_overall
    OR NEW.count_fourth_subject_in_merit IS DISTINCT FROM OLD.count_fourth_subject_in_merit
  ) AND EXISTS (
    SELECT 1 FROM public.exams WHERE is_published = TRUE
  ) THEN
    RAISE EXCEPTION 'Result rules are locked while an exam result is published. Unpublish published exams first.'
      USING ERRCODE = '22023';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_result_rules_when_published ON public.result_rule_settings;
CREATE TRIGGER tr_guard_result_rules_when_published
  BEFORE UPDATE ON public.result_rule_settings
  FOR EACH ROW EXECUTE FUNCTION public.guard_result_rules_when_published();

-- 3c. Block issuing Clearance Certificate if any department is Pending
CREATE OR REPLACE FUNCTION public.guard_certificate_clearance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_item JSONB;
BEGIN
  IF NEW.certificate_type = 'CLEARANCE' THEN
    IF NEW.clearance_checklist IS NULL OR jsonb_typeof(NEW.clearance_checklist) <> 'array' THEN
      RAISE EXCEPTION 'Clearance checklist is required before issuing a Clearance Certificate.'
        USING ERRCODE = '22023';
    END IF;
    FOR v_item IN SELECT * FROM jsonb_array_elements(NEW.clearance_checklist)
    LOOP
      IF LOWER(COALESCE(v_item->>'status', 'pending')) = 'pending' THEN
        RAISE EXCEPTION 'Cannot issue Clearance Certificate: department "%" is still Pending.', COALESCE(v_item->>'department', 'Unknown')
          USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_certificate_clearance ON public.issued_certificates;
CREATE TRIGGER tr_guard_certificate_clearance
  BEFORE INSERT ON public.issued_certificates
  FOR EACH ROW EXECUTE FUNCTION public.guard_certificate_clearance();

-- 3d. Cancel-only enforcement (block hard deletes on audited tables)
CREATE OR REPLACE FUNCTION public.prevent_audited_hard_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Hard delete is disabled on audited table %. Use Cancel instead.', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS tr_no_delete_issued_certificates ON public.issued_certificates;
CREATE TRIGGER tr_no_delete_issued_certificates
  BEFORE DELETE ON public.issued_certificates
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audited_hard_delete();

DROP TRIGGER IF EXISTS tr_no_delete_leave_requests ON public.leave_requests;
CREATE TRIGGER tr_no_delete_leave_requests
  BEFORE DELETE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audited_hard_delete();

DROP TRIGGER IF EXISTS tr_no_delete_salary_payments ON public.salary_payments;
CREATE TRIGGER tr_no_delete_salary_payments
  BEFORE DELETE ON public.salary_payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audited_hard_delete();

DROP TRIGGER IF EXISTS tr_no_delete_staff_salary_payments ON public.staff_salary_payments;
CREATE TRIGGER tr_no_delete_staff_salary_payments
  BEFORE DELETE ON public.staff_salary_payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audited_hard_delete();

-- 3e. Daily cash closing lock guard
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
BEGIN
  IF TG_TABLE_NAME = 'tuition_payments' THEN
    IF TG_OP = 'UPDATE' AND (v_new->>'status') = 'void' THEN
      RETURN NEW;
    END IF;
    v_target_date := NULLIF(SUBSTRING(COALESCE(v_new->>'payment_date', '') FROM 1 FOR 10), '')::DATE;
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

DROP TRIGGER IF EXISTS tr_lock_tuition_payments ON public.tuition_payments;
CREATE TRIGGER tr_lock_tuition_payments
  BEFORE INSERT ON public.tuition_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

DROP TRIGGER IF EXISTS tr_lock_income_entries ON public.income_entries;
CREATE TRIGGER tr_lock_income_entries
  BEFORE INSERT ON public.income_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

DROP TRIGGER IF EXISTS tr_lock_expense_entries ON public.expense_entries;
CREATE TRIGGER tr_lock_expense_entries
  BEFORE INSERT ON public.expense_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

DROP TRIGGER IF EXISTS tr_lock_wallet_transfers ON public.wallet_transfers;
CREATE TRIGGER tr_lock_wallet_transfers
  BEFORE INSERT ON public.wallet_transfers
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

-- ==============================================================================
-- 4. ATOMIC OPERATIONAL RPCs
-- ==============================================================================

-- 4a. Sync Leave Approval / Cancellation to Daily Attendance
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
  IF NOT public.has_permission('attendance', 'edit') AND public.profile_role() NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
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
        ON CONFLICT (teacher_id, att_date) WHERE teacher_id IS NOT NULL DO UPDATE
          SET status = 'LV', source = 'leave', locked_by_leave_id = p_leave_id;
        v_count := v_count + 1;
      END LOOP;
    ELSIF v_leave.person_type = 'staff' AND v_leave.staff_id IS NOT NULL THEN
      FOR v_d IN SELECT generate_series(v_leave.start_date, v_leave.end_date, '1 day'::interval)::DATE LOOP
        INSERT INTO public.staff_attendance_records (person_type, staff_id, att_date, status, source, locked_by_leave_id)
        VALUES ('staff', v_leave.staff_id, v_d, 'LV', 'leave', p_leave_id)
        ON CONFLICT (staff_id, att_date) WHERE staff_id IS NOT NULL DO UPDATE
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

-- 4b. Atomic Roll Reordering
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
  IF NOT public.has_permission('students', 'edit') AND public.profile_role() NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  -- Pass 1: temporary unique roll prefix to avoid collisions
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_rolls) LOOP
    UPDATE public.students
    SET roll = '__TMP_' || id::TEXT
    WHERE id = (v_item->>'student_id')::UUID
      AND class_id = p_class_id
      AND (p_section_id IS NULL OR section_id = p_section_id);
  END LOOP;

  -- Pass 2: assign final rolls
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

-- 4c. Individual Student Promotion (with optional subject copy)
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
  v_copied INT := 0;
BEGIN
  IF NOT public.has_permission('promotion', 'edit') AND public.profile_role() NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.students
  SET class_id = p_target_class_id,
      section_id = p_target_section_id,
      roll = TRIM(p_new_roll),
      academic_year = TRIM(p_target_year)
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

  RETURN jsonb_build_object('student_id', p_student_id, 'target_year', p_target_year, 'copied_optional_subjects', v_copied);
END;
$$;

-- 4d. Generate Class Dues (respecting fees_start_month and active discounts)
CREATE OR REPLACE FUNCTION public.generate_class_dues_atomic(
  p_class_id UUID,
  p_academic_year TEXT,
  p_month INT,
  p_year INT,
  p_fee_type_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_class_name TEXT;
  v_base_amount NUMERIC(12,2);
  v_stu RECORD;
  v_disc RECORD;
  v_discount_amt NUMERIC(12,2);
  v_net_amt NUMERIC(12,2);
  v_created INT := 0;
  v_skipped INT := 0;
BEGIN
  IF NOT public.has_permission('tuition', 'add') AND public.profile_role() NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_class_name FROM public.classes WHERE id = p_class_id;
  IF v_class_name IS NULL THEN
    RAISE EXCEPTION 'Class not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT amount INTO v_base_amount
  FROM public.fee_structure
  WHERE LOWER(TRIM(class_name)) = LOWER(TRIM(v_class_name))
    AND LOWER(TRIM(fee_type)) = LOWER(TRIM(p_fee_type_code))
    AND academic_year = p_academic_year
    AND is_active = TRUE
  LIMIT 1;

  IF v_base_amount IS NULL OR v_base_amount <= 0 THEN
    RAISE EXCEPTION 'No active fee structure found for % / % in %.', v_class_name, p_fee_type_code, p_academic_year
      USING ERRCODE = '22023';
  END IF;

  FOR v_stu IN
    SELECT id, fees_start_month
    FROM public.students
    WHERE class_id = p_class_id
      AND COALESCE(status, 'active') = 'active'
  LOOP
    IF p_month IS NOT NULL AND p_month < COALESCE(v_stu.fees_start_month, 1) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_discount_amt := 0;
    SELECT discount_type, discount_value INTO v_disc
    FROM public.student_fee_discounts
    WHERE student_id = v_stu.id
      AND academic_year = p_academic_year
      AND status = 'active'
      AND (fee_type_code = 'all' OR LOWER(fee_type_code) = LOWER(p_fee_type_code))
    ORDER BY created_at DESC
    LIMIT 1;

    IF FOUND THEN
      IF v_disc.discount_type = 'percentage' THEN
        v_discount_amt := ROUND(v_base_amount * LEAST(100, v_disc.discount_value) / 100.0, 2);
      ELSE
        v_discount_amt := LEAST(v_base_amount, ROUND(v_disc.discount_value, 2));
      END IF;
    END IF;

    v_net_amt := GREATEST(0, v_base_amount - v_discount_amt);

    INSERT INTO public.student_fee_dues (
      student_id, class_id, fee_type_code, academic_year, month, year,
      gross_amount, discount_amount, net_amount, paid_amount, status
    ) VALUES (
      v_stu.id, p_class_id, LOWER(p_fee_type_code), p_academic_year, p_month, p_year,
      v_base_amount, v_discount_amt, v_net_amt, 0, CASE WHEN v_net_amt = 0 THEN 'paid' ELSE 'due' END
    )
    ON CONFLICT DO NOTHING;

    IF FOUND THEN
      v_created := v_created + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  PERFORM public.write_activity_log('GENERATE_DUES', 'tuition', 'student_fee_dues', p_class_id::TEXT,
    format('Generated %s dues (%s skipped) for %s (%s).', v_created, v_skipped, v_class_name, p_fee_type_code));

  RETURN jsonb_build_object('created', v_created, 'skipped', v_skipped, 'base_amount', v_base_amount);
END;
$$;

-- 4e. Cancel-Only Salary Payment Reversal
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
  v_month TEXT;
  v_year INT;
BEGIN
  IF NOT public.has_permission('payroll', 'edit') AND public.profile_role() NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_reason = '' THEN
    RAISE EXCEPTION 'A cancellation reason is required.' USING ERRCODE = '22023';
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

  -- Post reversing income entry so wallet balance returns accurately
  INSERT INTO public.income_entries (
    category, amount, description, received_from, payment_method, received_by,
    income_date, academic_year, month, year, reference_type, reference_id
  ) VALUES (
    'Salary Reversal', v_amount,
    format('Cancelled salary slip %s (%s %s). Reason: %s', v_slip, v_month, v_year, v_reason),
    'Payroll Reversal', v_method, auth.uid(),
    CURRENT_DATE, v_year::TEXT, EXTRACT(MONTH FROM CURRENT_DATE)::INT, EXTRACT(YEAR FROM CURRENT_DATE)::INT,
    CASE WHEN p_is_staff THEN 'staff_salary_reversal' ELSE 'salary_reversal' END,
    p_payment_id::TEXT
  );

  PERFORM public.write_activity_log('CANCEL', 'payroll',
    CASE WHEN p_is_staff THEN 'staff_salary_payments' ELSE 'salary_payments' END,
    p_payment_id::TEXT, format('Cancelled salary slip %s (BDT %s). Reason: %s', v_slip, v_amount, v_reason));

  RETURN jsonb_build_object('slip_number', v_slip, 'reversed_amount', v_amount, 'status', 'cancelled');
END;
$$;

-- 4f. Move Wallet Money (Internal Transfer)
CREATE OR REPLACE FUNCTION public.move_wallet_money_atomic(
  p_from_wallet TEXT,
  p_to_wallet TEXT,
  p_amount NUMERIC,
  p_transfer_date DATE DEFAULT CURRENT_DATE,
  p_reference TEXT DEFAULT NULL,
  p_note TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF NOT public.has_permission('finance', 'add') AND public.profile_role() NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_from_wallet = p_to_wallet THEN
    RAISE EXCEPTION 'Source and destination wallets must be different.' USING ERRCODE = '22023';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Transfer amount must be positive.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.wallet_transfers (from_wallet, to_wallet, amount, transfer_date, reference, note, created_by)
  VALUES (p_from_wallet, p_to_wallet, ROUND(p_amount, 2), COALESCE(p_transfer_date, CURRENT_DATE), p_reference, p_note, auth.uid())
  RETURNING id INTO v_id;

  PERFORM public.write_activity_log('TRANSFER', 'finance', 'wallet_transfers', v_id::TEXT,
    format('Moved BDT %s from %s to %s.', ROUND(p_amount, 2), p_from_wallet, p_to_wallet));

  RETURN jsonb_build_object('id', v_id, 'from_wallet', p_from_wallet, 'to_wallet', p_to_wallet, 'amount', ROUND(p_amount, 2));
END;
$$;

-- 4g. Live Wallet Balances & Reconciliation Breakdown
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
    SELECT COALESCE(SUM(amount), 0) INTO v_other_in
    FROM public.income_entries
    WHERE CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w;

    SELECT COALESCE(SUM(amount_paid), 0) INTO v_fee_in
    FROM public.tuition_payments
    WHERE COALESCE(status, 'paid') <> 'void'
      AND CASE WHEN payment_method = 'mobile_banking' THEN 'bkash' ELSE COALESCE(payment_method, 'cash') END = v_w;

    -- Avoid double-counting tuition receipts already synced into income_entries
    SELECT COALESCE(SUM(amount), 0) INTO v_other_in
    FROM public.income_entries
    WHERE COALESCE(reference_type, '') NOT IN ('tuition_payment', 'tuition')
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

-- ==============================================================================
-- 5. ENABLE ROW LEVEL SECURITY ON ALL NEW TABLES
-- ==============================================================================
DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'rbac_roles',
    'rbac_role_permissions',
    'academic_sessions',
    'designations',
    'student_optional_subjects',
    'academic_calendar_events',
    'message_threads',
    'thread_messages',
    'staff_attendance_records',
    'biometric_device_mappings',
    'biometric_punch_logs',
    'teacher_subject_assignments',
    'exam_types',
    'exam_attendance',
    'result_remarks_rules',
    'result_rule_settings',
    'exam_mark_combinations',
    'courses',
    'course_teachers',
    'course_enrollments',
    'course_fee_dues',
    'course_attendance',
    'course_exams',
    'course_exam_marks',
    'fee_types',
    'fee_assignments',
    'student_fee_discounts',
    'student_fee_dues',
    'accounting_categories',
    'wallet_transfers',
    'integration_settings'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_tbl);
  END LOOP;
END $$;

-- RBAC tables: authenticated staff can read; super_admin manages
DROP POLICY IF EXISTS rbac_roles_select ON public.rbac_roles;
CREATE POLICY rbac_roles_select ON public.rbac_roles FOR SELECT TO authenticated USING (public.profile_role() IS NOT NULL AND public.profile_role() <> 'pending');
DROP POLICY IF EXISTS rbac_roles_write ON public.rbac_roles;
CREATE POLICY rbac_roles_write ON public.rbac_roles FOR ALL TO authenticated USING (public.profile_role() = 'super_admin') WITH CHECK (public.profile_role() = 'super_admin');

DROP POLICY IF EXISTS rbac_perms_select ON public.rbac_role_permissions;
CREATE POLICY rbac_perms_select ON public.rbac_role_permissions FOR SELECT TO authenticated USING (public.profile_role() IS NOT NULL AND public.profile_role() <> 'pending');
DROP POLICY IF EXISTS rbac_perms_write ON public.rbac_role_permissions;
CREATE POLICY rbac_perms_write ON public.rbac_role_permissions FOR ALL TO authenticated USING (public.profile_role() = 'super_admin') WITH CHECK (public.profile_role() = 'super_admin');

-- Integration settings: admin/super_admin only
DROP POLICY IF EXISTS integration_settings_admin ON public.integration_settings;
CREATE POLICY integration_settings_admin ON public.integration_settings FOR ALL TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

-- Generic active-staff read + module-permission write helper policies
DO $$
DECLARE
  v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT * FROM (VALUES
      ('academic_sessions', 'settings'),
      ('designations', 'settings'),
      ('student_optional_subjects', 'students'),
      ('academic_calendar_events', 'calendar'),
      ('message_threads', 'messages'),
      ('thread_messages', 'messages'),
      ('staff_attendance_records', 'attendance'),
      ('biometric_device_mappings', 'attendance'),
      ('biometric_punch_logs', 'attendance'),
      ('teacher_subject_assignments', 'teachers'),
      ('exam_types', 'exams'),
      ('exam_attendance', 'exams'),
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
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_select', v_rec.tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''view''))',
      v_rec.tbl || '_select', v_rec.tbl, v_rec.mod
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_rec.tbl || '_write', v_rec.tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''edit'') OR public.has_permission(%L, ''add'')) WITH CHECK (public.profile_role() IN (''super_admin'',''admin'') OR public.has_permission(%L, ''add'') OR public.has_permission(%L, ''edit''))',
      v_rec.tbl || '_write', v_rec.tbl, v_rec.mod, v_rec.mod, v_rec.mod, v_rec.mod
    );
  END LOOP;
END $$;

COMMIT;

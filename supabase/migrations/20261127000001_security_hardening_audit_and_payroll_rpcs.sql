-- ==============================================================================
-- MIGRATION: 20261127000001_security_hardening_audit_and_payroll_rpcs.sql
-- DESCRIPTION: Adds immutable security_audit_logs, sms_logs for delivery &
--              cooldown tracking, tightens residual RLS policies, adds atomic
--              teacher/staff payroll disbursal RPCs, adds rooms layout columns,
--              and adds portal_token_version for revocable portal sessions.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Immutable Security Audit Logs (service_role / SECURITY DEFINER writes only)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  actor_role TEXT,
  action TEXT NOT NULL,
  target_table TEXT,
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_created_at
  ON public.security_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_action
  ON public.security_audit_logs (action, created_at DESC);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "security_audit_logs_select" ON public.security_audit_logs;
CREATE POLICY "security_audit_logs_select" ON public.security_audit_logs
  FOR SELECT TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

REVOKE INSERT, UPDATE, DELETE ON public.security_audit_logs FROM anon, authenticated;

-- ------------------------------------------------------------------------------
-- 2. SMS Delivery & Reminder Cooldown Log Table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sms_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  sms_type TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  gateway TEXT,
  actor_id UUID,
  sent_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sms_logs_student_type_date
  ON public.sms_logs (student_id, sms_type, sent_date DESC);

CREATE INDEX IF NOT EXISTS idx_sms_logs_created_at
  ON public.sms_logs (created_at DESC);

ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sms_logs_select" ON public.sms_logs;
CREATE POLICY "sms_logs_select" ON public.sms_logs
  FOR SELECT TO authenticated
  USING (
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
  );

DROP POLICY IF EXISTS "sms_logs_insert" ON public.sms_logs;
CREATE POLICY "sms_logs_insert" ON public.sms_logs
  FOR INSERT TO authenticated
  WITH CHECK (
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
  );

-- ------------------------------------------------------------------------------
-- 3. Residual RLS Hardening
-- ------------------------------------------------------------------------------
-- Restrict archived_students SELECT to administrative & exam roles
DROP POLICY IF EXISTS "archived_students_select" ON public.archived_students;
DROP POLICY IF EXISTS "Enable read access for all authenticated users" ON public.archived_students;
CREATE POLICY "archived_students_select" ON public.archived_students
  FOR SELECT TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- Remove accountant from attendance_records SELECT (least privilege)
DROP POLICY IF EXISTS "attendance_records_select" ON public.attendance_records;
CREATE POLICY "attendance_records_select" ON public.attendance_records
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
        WHERE s.id = attendance_records.student_id
          AND s.class_id = attendance_records.class_id
          AND s.section_id = attendance_records.section_id
          AND cta.user_id = auth.uid()
      )
    )
  );

-- Disallow direct client INSERTs on finance_audit_logs (written by SECURITY DEFINER RPCs / service_role)
DROP POLICY IF EXISTS "finance_audit_logs_insert" ON public.finance_audit_logs;
DROP POLICY IF EXISTS "Allow accountant insert finance_audit_logs" ON public.finance_audit_logs;

-- Enforce role check inside next_document_number()
CREATE OR REPLACE FUNCTION public.next_document_number(
  p_prefix TEXT,
  p_year INT DEFAULT EXTRACT(YEAR FROM NOW())::INT,
  p_pad INT DEFAULT 6
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_prefix TEXT;
  v_year INT;
  v_pad INT;
  v_seq_key TEXT;
  v_next_val BIGINT;
  v_token TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required';
    END IF;
    IF COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant', 'exam_controller', 'class_teacher') THEN
      RAISE EXCEPTION 'Forbidden: staff role required';
    END IF;
  END IF;

  v_clean_prefix := UPPER(REGEXP_REPLACE(TRIM(COALESCE(p_prefix, '')), '[^A-Za-z0-9_-]', '', 'g'));
  IF v_clean_prefix = '' THEN
    RAISE EXCEPTION 'Invalid document prefix';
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

-- Restrict get_active_portal_classes() to service_role only
REVOKE ALL ON FUNCTION public.get_active_portal_classes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_portal_classes() TO service_role;

-- ------------------------------------------------------------------------------
-- 4. Atomic Teacher & Staff Salary Disbursal RPCs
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
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  -- Lock teacher row to serialize concurrent monthly salary disbursals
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
    note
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
    p_note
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

REVOKE ALL ON FUNCTION public.disburse_teacher_salary_atomic(
  TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disburse_teacher_salary_atomic(
  TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT
) TO authenticated, service_role;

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
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  -- Lock staff row to serialize concurrent monthly salary disbursals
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
    note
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
    p_note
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

REVOKE ALL ON FUNCTION public.disburse_staff_salary_atomic(
  TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disburse_staff_salary_atomic(
  TEXT, UUID, INTEGER, INTEGER, NUMERIC, JSONB, JSONB, NUMERIC, NUMERIC, TEXT, UUID, TIMESTAMPTZ, DATE, TEXT, TEXT, TEXT, TEXT
) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Schema Enhancements for Room Layout & Portal Session Revocation
-- ------------------------------------------------------------------------------
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS columns_count INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS door_position TEXT NOT NULL DEFAULT 'front_left';

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS portal_token_version INTEGER NOT NULL DEFAULT 1;

-- ==============================================================================
-- MIGRATION: 20261123000001_security_rls_and_verification_hardening.sql
-- DESCRIPTION: Tightens RLS policies on attendance_records, promotion_logs,
--              marks/results/final_results, and issued_certificates; hardens
--              next_document_number and verify_document_by_serial against
--              sequential enumeration; adds distributed rate_limit_buckets + RPC
--              and atomic create_leave_request_with_proxies RPC.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Tighten attendance_records RLS (join public.students + class_teacher_assignments)
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "attendance_records_select" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_insert" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_update" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_delete" ON public.attendance_records;

CREATE POLICY "attendance_records_select" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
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

CREATE POLICY "attendance_records_insert" ON public.attendance_records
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
        WHERE s.id = attendance_records.student_id
          AND s.class_id = attendance_records.class_id
          AND s.section_id = attendance_records.section_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "attendance_records_update" ON public.attendance_records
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
        WHERE s.id = attendance_records.student_id
          AND s.class_id = attendance_records.class_id
          AND s.section_id = attendance_records.section_id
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
        WHERE s.id = attendance_records.student_id
          AND s.class_id = attendance_records.class_id
          AND s.section_id = attendance_records.section_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "attendance_records_delete" ON public.attendance_records
  FOR DELETE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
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

-- ------------------------------------------------------------------------------
-- 2. Restrict promotion_logs SELECT policy to super_admin and admin only
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "promotion_logs_select" ON public.promotion_logs;
CREATE POLICY "promotion_logs_select" ON public.promotion_logs
  FOR SELECT TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

-- ------------------------------------------------------------------------------
-- 3. Remove 'accountant' from marks, results, final_results, final_result_details SELECT
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "marks_select" ON public.marks;
CREATE POLICY "marks_select" ON public.marks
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
        WHERE s.id = marks.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "results_select" ON public.results;
CREATE POLICY "results_select" ON public.results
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
        WHERE s.id = results.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "final_results_select" ON public.final_results;
CREATE POLICY "final_results_select" ON public.final_results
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
        WHERE s.id = final_results.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "final_result_details_select" ON public.final_result_details;
CREATE POLICY "final_result_details_select" ON public.final_result_details
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.final_results fr
        JOIN public.students s ON s.id = fr.student_id
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE fr.id = final_result_details.final_result_id
          AND cta.user_id = auth.uid()
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 4. Tighten issued_certificates SELECT and INSERT RLS policies
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "issued_certificates_select" ON public.issued_certificates;
DROP POLICY IF EXISTS "issued_certificates_insert" ON public.issued_certificates;

CREATE POLICY "issued_certificates_select" ON public.issued_certificates
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
    OR (
      public.profile_role() = 'class_teacher'
      AND issued_certificates.student_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = issued_certificates.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "issued_certificates_insert" ON public.issued_certificates
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
    OR (
      public.profile_role() = 'class_teacher'
      AND issued_certificates.student_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = issued_certificates.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 5. Non-enumerable document serials & verify_document_by_serial hardening
-- ------------------------------------------------------------------------------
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
  IF auth.uid() IS NULL AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required';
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

REVOKE ALL ON FUNCTION public.next_document_number(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT, INT, INT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.verify_document_by_serial(p_serial TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_serial TEXT;
  v_institution_name TEXT;
  v_is_legacy_seq BOOLEAN;
  v_cert RECORD;
  v_tuition RECORD;
  v_salary RECORD;
  v_staff_salary RECORD;
  v_is_void BOOLEAN;
BEGIN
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

  -- Legacy plain sequential serials (without random suffix) must not expose holder PII
  v_is_legacy_seq := v_serial ~* '^[A-Z0-9_]+-\d{4}-\d{1,6}$';

  -- 1. Check issued_certificates
  SELECT
    ic.serial_number,
    ic.certificate_type,
    ic.student_name,
    ic.class_name,
    ic.academic_year,
    ic.issued_at,
    ic.revoked_at
  INTO v_cert
  FROM public.issued_certificates ic
  WHERE ic.serial_number = v_serial
     OR UPPER(ic.serial_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'valid', (v_cert.revoked_at IS NULL),
      'revoked', (v_cert.revoked_at IS NOT NULL),
      'serial_number', v_cert.serial_number,
      'document_type', v_cert.certificate_type,
      'holder_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_cert.student_name END,
      'class_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_cert.class_name END,
      'academic_year', v_cert.academic_year,
      'issued_at', v_cert.issued_at,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  -- 2. Check tuition_payments receipts
  SELECT
    tp.receipt_number,
    COALESCE(NULLIF(tp.student_name, ''), s.name, 'Student') AS holder_name,
    tp.class_name,
    tp.year,
    tp.payment_date,
    tp.status
  INTO v_tuition
  FROM public.tuition_payments tp
  LEFT JOIN public.students s ON s.id = tp.student_id
  WHERE tp.receipt_number = v_serial
     OR UPPER(tp.receipt_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    v_is_void := COALESCE(v_tuition.status, 'completed') IN ('void', 'refunded');
    RETURN jsonb_build_object(
      'valid', NOT v_is_void,
      'revoked', v_is_void,
      'serial_number', v_tuition.receipt_number,
      'document_type', 'tuition_receipt',
      'holder_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_tuition.holder_name END,
      'class_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_tuition.class_name END,
      'academic_year', v_tuition.year::TEXT,
      'issued_at', v_tuition.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  -- 3. Check teacher salary_payments slips
  SELECT
    sp.slip_number,
    COALESCE(t.name, 'Staff') AS holder_name,
    sp.year,
    sp.payment_date
  INTO v_salary
  FROM public.salary_payments sp
  LEFT JOIN public.teachers t ON t.id = sp.staff_id
  WHERE sp.slip_number = v_serial
     OR UPPER(sp.slip_number) = UPPER(v_serial)
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'valid', TRUE,
      'revoked', FALSE,
      'serial_number', v_salary.slip_number,
      'document_type', 'salary_slip',
      'holder_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_salary.holder_name END,
      'class_name', NULL,
      'academic_year', v_salary.year::TEXT,
      'issued_at', v_salary.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  -- 4. Check staff_salary_payments slips if table exists
  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    SELECT
      ssp.slip_number,
      COALESCE(st.name, 'Staff') AS holder_name,
      ssp.year,
      ssp.payment_date
    INTO v_staff_salary
    FROM public.staff_salary_payments ssp
    LEFT JOIN public.staffs st ON st.id = ssp.staff_id
    WHERE ssp.slip_number = v_serial
       OR UPPER(ssp.slip_number) = UPPER(v_serial)
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'valid', TRUE,
        'revoked', FALSE,
        'serial_number', v_staff_salary.slip_number,
        'document_type', 'staff_salary_slip',
        'holder_name', CASE WHEN v_is_legacy_seq THEN NULL ELSE v_staff_salary.holder_name END,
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

REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_document_by_serial(TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. Distributed Rate Limiting Table & RPC (service_role only)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key TEXT PRIMARY KEY,
  attempt_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires_at
  ON public.rate_limit_buckets (expires_at);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_key TEXT,
  p_max_attempts INTEGER DEFAULT 5,
  p_window_seconds INTEGER DEFAULT 60
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := clock_timestamp();
  v_window INTERVAL;
  v_max INTEGER;
  v_row public.rate_limit_buckets%ROWTYPE;
  v_retry_after INTEGER := 0;
  v_allowed BOOLEAN;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required';
  END IF;

  IF TRIM(COALESCE(p_key, '')) = '' THEN
    RAISE EXCEPTION 'Rate limit key is required';
  END IF;

  v_max := GREATEST(1, COALESCE(p_max_attempts, 5));
  v_window := make_interval(secs => GREATEST(1, COALESCE(p_window_seconds, 60)));

  -- Opportunistic bounded cleanup of expired buckets
  DELETE FROM public.rate_limit_buckets
  WHERE bucket_key IN (
    SELECT bucket_key
    FROM public.rate_limit_buckets
    WHERE expires_at <= v_now
    LIMIT 50
  );

  INSERT INTO public.rate_limit_buckets (bucket_key, attempt_count, window_start, expires_at)
  VALUES (p_key, 1, v_now, v_now + v_window)
  ON CONFLICT (bucket_key) DO UPDATE SET
    attempt_count = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN 1
      ELSE public.rate_limit_buckets.attempt_count + 1
    END,
    window_start = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now
      ELSE public.rate_limit_buckets.window_start
    END,
    expires_at = CASE
      WHEN public.rate_limit_buckets.expires_at <= v_now THEN v_now + v_window
      ELSE public.rate_limit_buckets.expires_at
    END
  RETURNING * INTO v_row;

  v_allowed := v_row.attempt_count <= v_max;
  IF NOT v_allowed THEN
    v_retry_after := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.expires_at - v_now)))::INTEGER);
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'count', v_row.attempt_count,
    'remaining', GREATEST(0, v_max - v_row.attempt_count),
    'retry_after', v_retry_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;

-- ------------------------------------------------------------------------------
-- 7. Atomic Leave Request + Proxy Assignments + Proxy Count RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_leave_request_with_proxies(
  p_teacher_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_reason TEXT DEFAULT '',
  p_proxies JSONB DEFAULT '[]'::jsonb
)
RETURNS public.leave_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_leave public.leave_requests%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'end_date must be on or after start_date';
  END IF;

  INSERT INTO public.leave_requests (teacher_id, start_date, end_date, reason)
  VALUES (p_teacher_id, p_start_date, p_end_date, COALESCE(p_reason, ''))
  RETURNING * INTO v_leave;

  IF p_proxies IS NOT NULL
     AND jsonb_typeof(p_proxies) = 'array'
     AND jsonb_array_length(p_proxies) > 0 THEN
    INSERT INTO public.proxy_assignments (
      leave_request_id,
      routine_id,
      assignment_date,
      original_teacher_id,
      proxy_teacher_id
    )
    SELECT
      v_leave.id,
      x.routine_id,
      x.date,
      p_teacher_id,
      x.proxy_teacher_id
    FROM jsonb_to_recordset(p_proxies) AS x(
      routine_id UUID,
      date DATE,
      proxy_teacher_id UUID
    );

    UPDATE public.teachers t
    SET proxy_count = COALESCE(t.proxy_count, 0) + agg.cnt
    FROM (
      SELECT x.proxy_teacher_id, COUNT(*)::INTEGER AS cnt
      FROM jsonb_to_recordset(p_proxies) AS x(
        routine_id UUID,
        date DATE,
        proxy_teacher_id UUID
      )
      WHERE x.proxy_teacher_id IS NOT NULL
      GROUP BY x.proxy_teacher_id
    ) agg
    WHERE t.id = agg.proxy_teacher_id;
  END IF;

  RETURN v_leave;
END;
$$;

REVOKE ALL ON FUNCTION public.create_leave_request_with_proxies(UUID, DATE, DATE, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_leave_request_with_proxies(UUID, DATE, DATE, TEXT, JSONB) TO authenticated, service_role;

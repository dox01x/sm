-- ==============================================================================
-- MIGRATION: 20261227000004_admit_card_fee_gating_and_overrides.sql
-- DESCRIPTION:
--   1. Creates public.admit_card_override_requests table scoped strictly to
--      (student_id, exam_id) with RLS + BEFORE UPDATE privilege guard so only
--      super_admin can approve or reject fee override requests.
--   2. Enhances verify_document_by_serial() to include student_roll, exam_name,
--      and safe admit-card verification metadata when verifying issued records.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Admit Card Fee Override Requests table
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admit_card_override_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL DEFAULT EXTRACT(YEAR FROM NOW())::TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) >= 3),
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  requested_by_name TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT admit_card_override_requests_student_exam_unique UNIQUE (student_id, exam_id)
);

CREATE INDEX IF NOT EXISTS idx_admit_override_exam_status
  ON public.admit_card_override_requests (exam_id, status);

CREATE INDEX IF NOT EXISTS idx_admit_override_status_requested
  ON public.admit_card_override_requests (status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_admit_override_student
  ON public.admit_card_override_requests (student_id);

-- Enforce strict state & privilege integrity at the DB trigger layer
CREATE OR REPLACE FUNCTION public.guard_admit_override_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_auth_role TEXT := COALESCE(auth.role(), '');
  v_profile_role TEXT := COALESCE(public.profile_role(), '');
  v_is_super BOOLEAN := (v_auth_role = 'service_role' OR v_profile_role = 'super_admin');
BEGIN
  NEW.updated_at := NOW();

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' AND NOT v_is_super THEN
      RAISE EXCEPTION 'Forbidden: only super_admin may create non-pending admit card overrides'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only super_admin may approve or reject requests
    IF NEW.status IN ('approved', 'rejected') AND NOT v_is_super THEN
      RAISE EXCEPTION 'Forbidden: only super_admin may approve or reject admit card fee override requests'
        USING ERRCODE = '42501';
    END IF;

    -- Prevent non-super_admin from tampering with already approved rows
    IF OLD.status = 'approved' AND NOT v_is_super THEN
      RAISE EXCEPTION 'Forbidden: approved admit card overrides cannot be modified by non-super_admin'
        USING ERRCODE = '42501';
    END IF;

    -- Prevent changing scope (student_id / exam_id) after creation
    IF NEW.student_id <> OLD.student_id OR NEW.exam_id <> OLD.exam_id THEN
      RAISE EXCEPTION 'Override scope (student_id, exam_id) is immutable'
        USING ERRCODE = '22023';
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_admit_override_integrity ON public.admit_card_override_requests;
CREATE TRIGGER trg_guard_admit_override_integrity
  BEFORE INSERT OR UPDATE ON public.admit_card_override_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_admit_override_integrity();

ALTER TABLE public.admit_card_override_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admit_override_select ON public.admit_card_override_requests;
DROP POLICY IF EXISTS admit_override_insert ON public.admit_card_override_requests;
DROP POLICY IF EXISTS admit_override_update ON public.admit_card_override_requests;
DROP POLICY IF EXISTS admit_override_delete ON public.admit_card_override_requests;

CREATE POLICY admit_override_select ON public.admit_card_override_requests
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'accountant', 'exam_controller')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = admit_card_override_requests.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY admit_override_insert ON public.admit_card_override_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      public.profile_role() IN ('accountant', 'admin', 'exam_controller')
      AND status = 'pending'
    )
    OR public.profile_role() = 'super_admin'
  );

CREATE POLICY admit_override_update ON public.admit_card_override_requests
  FOR UPDATE TO authenticated
  USING (
    public.profile_role() = 'super_admin'
    OR (
      public.profile_role() IN ('accountant', 'admin', 'exam_controller')
      AND status = 'rejected'
    )
  )
  WITH CHECK (
    public.profile_role() = 'super_admin'
    OR (
      public.profile_role() IN ('accountant', 'admin', 'exam_controller')
      AND status = 'pending'
    )
  );

CREATE POLICY admit_override_delete ON public.admit_card_override_requests
  FOR DELETE TO authenticated
  USING (public.profile_role() = 'super_admin');

-- ------------------------------------------------------------------------------
-- 2. Enhance verify_document_by_serial() to surface Admit Card exam & roll data
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_document_by_serial(p_serial TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_serial TEXT;
  v_upper_serial TEXT;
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
  v_upper_serial := UPPER(v_serial);
  SELECT COALESCE(name, '') INTO v_institution_name FROM public.school_info LIMIT 1;

  IF v_serial = '' THEN
    RETURN jsonb_build_object(
      'valid', FALSE,
      'revoked', FALSE,
      'serial_number', NULL,
      'document_type', NULL,
      'holder_name', NULL,
      'student_roll', NULL,
      'class_name', NULL,
      'exam_name', NULL,
      'academic_year', NULL,
      'issued_at', NULL,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  v_has_random_token :=
    v_upper_serial ~ '-(R)?[0-9A-F]{8}$'
    OR (
      v_upper_serial ~ '-[A-Z0-9]{8,12}$'
      AND SUBSTRING(v_upper_serial FROM '-([A-Z0-9]{8,12})$') ~ '[A-Z]'
      AND SUBSTRING(v_upper_serial FROM '-([A-Z0-9]{8,12})$') ~ '[0-9]'
    );

  SELECT
    ic.serial_number,
    ic.certificate_type,
    ic.student_name,
    ic.student_roll,
    ic.class_name,
    ic.academic_year,
    ic.metadata,
    ic.issued_at,
    ic.revoked_at
  INTO v_cert
  FROM public.issued_certificates ic
  WHERE ic.serial_number = v_serial OR UPPER(ic.serial_number) = v_upper_serial
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'valid', v_cert.revoked_at IS NULL,
      'revoked', v_cert.revoked_at IS NOT NULL,
      'serial_number', v_cert.serial_number,
      'document_type', v_cert.certificate_type,
      'holder_name', CASE WHEN v_has_random_token THEN v_cert.student_name ELSE NULL END,
      'student_roll', CASE WHEN v_has_random_token THEN v_cert.student_roll ELSE NULL END,
      'class_name', CASE WHEN v_has_random_token THEN v_cert.class_name ELSE NULL END,
      'exam_name', CASE
        WHEN v_has_random_token AND v_cert.metadata IS NOT NULL
          THEN NULLIF(TRIM(COALESCE(v_cert.metadata->>'exam_name', '')), '')
        ELSE NULL
      END,
      'academic_year', v_cert.academic_year,
      'issued_at', v_cert.issued_at,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  SELECT
    tp.receipt_number,
    COALESCE(tp.student_name, s.name, 'Student') AS holder_name,
    tp.class_name, tp.year, tp.payment_date, tp.status, tp.note, tp.void_reason
  INTO v_tuition
  FROM public.tuition_payments tp
  LEFT JOIN public.students s ON s.id = tp.student_id
  WHERE tp.receipt_number = v_serial OR UPPER(tp.receipt_number) = v_upper_serial
  LIMIT 1;

  IF FOUND THEN
    v_is_void :=
      LOWER(COALESCE(v_tuition.status, '')) IN ('void', 'voided', 'refunded')
      OR COALESCE(v_tuition.note, '') LIKE '[VOIDED%'
      OR NULLIF(TRIM(COALESCE(v_tuition.void_reason, '')), '') IS NOT NULL;

    RETURN jsonb_build_object(
      'valid', NOT v_is_void,
      'revoked', v_is_void,
      'serial_number', v_tuition.receipt_number,
      'document_type', 'tuition_receipt',
      'holder_name', CASE WHEN v_has_random_token THEN v_tuition.holder_name ELSE NULL END,
      'student_roll', NULL,
      'class_name', CASE WHEN v_has_random_token THEN v_tuition.class_name ELSE NULL END,
      'exam_name', NULL,
      'academic_year', v_tuition.year::TEXT,
      'issued_at', v_tuition.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  SELECT
    sp.slip_number,
    COALESCE(t.name, 'Staff') AS holder_name,
    sp.year,
    sp.payment_date,
    sp.status,
    sp.cancel_reason
  INTO v_salary
  FROM public.salary_payments sp
  LEFT JOIN public.teachers t ON t.id = sp.staff_id
  WHERE sp.slip_number = v_serial OR UPPER(sp.slip_number) = v_upper_serial
  LIMIT 1;

  IF FOUND THEN
    v_is_void :=
      LOWER(COALESCE(v_salary.status, 'paid')) IN ('cancelled', 'canceled', 'void', 'voided')
      OR NULLIF(TRIM(COALESCE(v_salary.cancel_reason, '')), '') IS NOT NULL;

    RETURN jsonb_build_object(
      'valid', NOT v_is_void,
      'revoked', v_is_void,
      'serial_number', v_salary.slip_number,
      'document_type', 'salary_slip',
      'holder_name', CASE WHEN v_has_random_token THEN v_salary.holder_name ELSE NULL END,
      'student_roll', NULL,
      'class_name', NULL,
      'exam_name', NULL,
      'academic_year', v_salary.year::TEXT,
      'issued_at', v_salary.payment_date,
      'institution_name', COALESCE(v_institution_name, '')
    );
  END IF;

  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    SELECT
      ssp.slip_number,
      COALESCE(st.name, 'Staff') AS holder_name,
      ssp.year,
      ssp.payment_date,
      ssp.status,
      ssp.cancel_reason
    INTO v_staff_salary
    FROM public.staff_salary_payments ssp
    LEFT JOIN public.staffs st ON st.id = ssp.staff_id
    WHERE ssp.slip_number = v_serial OR UPPER(ssp.slip_number) = v_upper_serial
    LIMIT 1;

    IF FOUND THEN
      v_is_void :=
        LOWER(COALESCE(v_staff_salary.status, 'paid')) IN ('cancelled', 'canceled', 'void', 'voided')
        OR NULLIF(TRIM(COALESCE(v_staff_salary.cancel_reason, '')), '') IS NOT NULL;

      RETURN jsonb_build_object(
        'valid', NOT v_is_void,
        'revoked', v_is_void,
        'serial_number', v_staff_salary.slip_number,
        'document_type', 'staff_salary_slip',
        'holder_name', CASE WHEN v_has_random_token THEN v_staff_salary.holder_name ELSE NULL END,
        'student_roll', NULL,
        'class_name', NULL,
        'exam_name', NULL,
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
    'student_roll', NULL,
    'class_name', NULL,
    'exam_name', NULL,
    'academic_year', NULL,
    'issued_at', NULL,
    'institution_name', COALESCE(v_institution_name, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_document_by_serial(TEXT) TO service_role;

COMMIT;

-- ==============================================================================
-- MIGRATION: 20261225000002_verify_voided_salary_slips.sql
-- DESCRIPTION: Updates verify_document_by_serial() so QR verification of
--   cancelled/voided teacher and office staff salary slips returns
--   valid = FALSE and revoked = TRUE instead of falsely reporting valid = TRUE.
-- ==============================================================================

BEGIN;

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
      'class_name', NULL,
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
    ic.serial_number, ic.certificate_type, ic.student_name, ic.class_name,
    ic.academic_year, ic.issued_at, ic.revoked_at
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
      'class_name', CASE WHEN v_has_random_token THEN v_cert.class_name ELSE NULL END,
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
      'class_name', CASE WHEN v_has_random_token THEN v_tuition.class_name ELSE NULL END,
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
      'class_name', NULL,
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

COMMIT;

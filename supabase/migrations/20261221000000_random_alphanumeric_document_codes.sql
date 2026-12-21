-- ==============================================================================
-- Migration: Random Mixed-Alphanumeric Document Codes (Non-Sequential)
-- Purpose:
--   1. Replace sequential counter generation in `next_document_number` with
--      cryptographically random mixed uppercase English letters & digits
--      (alphabet: ABCDEFGHJKLMNPQRSTUVWXYZ23456789, guaranteed letter + digit,
--      uniqueness checked against target tables — zero `document_sequences`).
--   2. Update `verify_document_by_serial` to accept both legacy random hex
--      tokens and new mixed-alphanumeric tokens while keeping legacy pure-digit
--      sequential serials PII-redacted and `service_role`-only.
-- ==============================================================================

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
  v_len INT;
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_raw_bytes BYTEA;
  v_token TEXT;
  v_candidate TEXT;
  v_exists BOOLEAN;
  v_attempt INT;
  v_idx INT;
  v_byte_val INT;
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
    ELSIF v_clean_prefix NOT IN ('RCP', 'SAL', 'STF', 'TC', 'TEST', 'CHAR', 'ADM', 'MERIT', 'MR', 'NOT') THEN
      RAISE EXCEPTION 'Unsupported document prefix %', v_clean_prefix USING ERRCODE = '22023';
    END IF;
  END IF;

  v_year := COALESCE(p_year, EXTRACT(YEAR FROM NOW())::INT);
  v_len := GREATEST(8, LEAST(COALESCE(p_pad, 8), 12));

  FOR v_attempt IN 1..12 LOOP
    -- Generate a mixed uppercase letter + digit token from native gen_random_uuid() entropy
    LOOP
      v_raw_bytes := decode(replace(gen_random_uuid()::TEXT, '-', ''), 'hex');
      v_token := '';
      FOR v_idx IN 0..(v_len - 1) LOOP
        v_byte_val := get_byte(v_raw_bytes, v_idx) & 31;
        v_token := v_token || substr(v_alphabet, v_byte_val + 1, 1);
      END LOOP;
      EXIT WHEN v_token ~ '[A-Z]' AND v_token ~ '[0-9]';
    END LOOP;

    v_candidate := v_clean_prefix || '-' || v_year::TEXT || '-' || v_token;
    v_exists := FALSE;

    IF v_clean_prefix = 'RCP' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.tuition_payments WHERE receipt_number = v_candidate
      ) INTO v_exists;
    ELSIF v_clean_prefix = 'SAL' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.salary_payments WHERE slip_number = v_candidate
      ) INTO v_exists;
    ELSIF v_clean_prefix = 'STF' THEN
      IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
        SELECT EXISTS (
          SELECT 1 FROM public.staff_salary_payments WHERE slip_number = v_candidate
        ) INTO v_exists;
      END IF;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM public.issued_certificates WHERE serial_number = v_candidate
      ) INTO v_exists;
    END IF;

    IF NOT v_exists THEN
      RETURN v_candidate;
    END IF;
  END LOOP;

  RAISE EXCEPTION 'Failed to generate a unique document code for prefix %', v_clean_prefix
    USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.next_document_number(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT, INT, INT) TO authenticated, service_role;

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

  -- Allowlist: expose holder PII only for legacy random 8-hex tokens or new
  -- mixed-alphanumeric random tokens (8-12 chars with both letter and digit).
  v_has_random_token :=
    v_upper_serial ~ '-(R)?[0-9A-F]{8}$'
    OR (
      v_upper_serial ~ '-[A-Z0-9]{8,12}$'
      AND v_upper_serial ~ '-[A-Z0-9]*[A-Z][A-Z0-9]*$'
      AND v_upper_serial ~ '-[A-Z0-9]*[0-9][A-Z0-9]*$'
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
  WHERE tp.receipt_number = v_serial OR UPPER(tp.receipt_number) = v_upper_serial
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
  WHERE sp.slip_number = v_serial OR UPPER(sp.slip_number) = v_upper_serial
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
    WHERE ssp.slip_number = v_serial OR UPPER(ssp.slip_number) = v_upper_serial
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

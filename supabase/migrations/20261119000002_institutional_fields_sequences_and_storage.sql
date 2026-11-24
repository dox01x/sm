-- ==============================================================================
-- MIGRATION: 20261119000002_institutional_fields_sequences_and_storage.sql
-- DESCRIPTION: Adds institutional metadata columns to school_info, student photo
--              column, atomic document numbering sequences, issued certificates
--              registry with public serial verification RPC, and storage buckets.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Institutional fields on school_info
-- ------------------------------------------------------------------------------
ALTER TABLE public.school_info
  ADD COLUMN IF NOT EXISTS eiin TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS school_code TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS website TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS government_text TEXT DEFAULT '';

-- ------------------------------------------------------------------------------
-- 2. Student photo URL on students
-- ------------------------------------------------------------------------------
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

-- ------------------------------------------------------------------------------
-- 3. Atomic document sequences & generator RPC
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.document_sequences (
  prefix TEXT PRIMARY KEY,
  last_val BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS with no client policies so sequences are only incremented via RPC
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;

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

  RETURN v_seq_key || '-' || LPAD(v_next_val::TEXT, v_pad, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_document_number(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_document_number(TEXT, INT, INT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 4. Issued certificates registry & public serial verification RPC
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.issued_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  serial_number TEXT NOT NULL UNIQUE,
  certificate_type TEXT NOT NULL,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  student_name TEXT NOT NULL,
  student_roll TEXT,
  class_name TEXT,
  academic_year TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  issued_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT
);

ALTER TABLE public.issued_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "issued_certificates_select" ON public.issued_certificates;
DROP POLICY IF EXISTS "issued_certificates_insert" ON public.issued_certificates;
DROP POLICY IF EXISTS "issued_certificates_update" ON public.issued_certificates;

CREATE POLICY "issued_certificates_select" ON public.issued_certificates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "issued_certificates_insert" ON public.issued_certificates
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "issued_certificates_update" ON public.issued_certificates
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE OR REPLACE FUNCTION public.verify_document_by_serial(p_serial TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_serial TEXT;
  v_institution_name TEXT;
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
      'holder_name', v_cert.student_name,
      'class_name', v_cert.class_name,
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
      'holder_name', v_tuition.holder_name,
      'class_name', v_tuition.class_name,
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
      'holder_name', v_salary.holder_name,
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
        'holder_name', v_staff_salary.holder_name,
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

REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_document_by_serial(TEXT) TO anon, authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Provision Supabase Storage buckets & idempotent storage.objects RLS policies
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
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    -- student-photos policies
    DROP POLICY IF EXISTS "student_photos_public_select" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_insert" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_update" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_delete" ON storage.objects;

    CREATE POLICY "student_photos_public_select" ON storage.objects
      FOR SELECT TO public
      USING (bucket_id = 'student-photos');

    CREATE POLICY "student_photos_staff_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin', 'class_teacher')
      );

    CREATE POLICY "student_photos_staff_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin', 'class_teacher')
      )
      WITH CHECK (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin', 'class_teacher')
      );

    CREATE POLICY "student_photos_staff_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND public.profile_role() IN ('super_admin', 'admin')
      );

    -- institution-assets policies
    DROP POLICY IF EXISTS "institution_assets_public_select" ON storage.objects;
    DROP POLICY IF EXISTS "institution_assets_admin_insert" ON storage.objects;
    DROP POLICY IF EXISTS "institution_assets_admin_update" ON storage.objects;
    DROP POLICY IF EXISTS "institution_assets_admin_delete" ON storage.objects;

    CREATE POLICY "institution_assets_public_select" ON storage.objects
      FOR SELECT TO public
      USING (bucket_id = 'institution-assets');

    CREATE POLICY "institution_assets_admin_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'institution-assets'
        AND public.profile_role() IN ('super_admin', 'admin')
      );

    CREATE POLICY "institution_assets_admin_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'institution-assets'
        AND public.profile_role() IN ('super_admin', 'admin')
      )
      WITH CHECK (
        bucket_id = 'institution-assets'
        AND public.profile_role() IN ('super_admin', 'admin')
      );

    CREATE POLICY "institution_assets_admin_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'institution-assets'
        AND public.profile_role() IN ('super_admin', 'admin')
      );

    -- attachments policies (private bucket for financial receipts & documents)
    DROP POLICY IF EXISTS "attachments_staff_select" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_insert" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_update" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_delete" ON storage.objects;

    CREATE POLICY "attachments_staff_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant', 'exam_controller')
      );

    CREATE POLICY "attachments_finance_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant')
      );

    CREATE POLICY "attachments_finance_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant')
      )
      WITH CHECK (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant')
      );

    CREATE POLICY "attachments_finance_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant')
      );
  END IF;
END $$;

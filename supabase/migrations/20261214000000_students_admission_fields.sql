-- ==============================================================================
-- MIGRATION: 20261214000000_students_admission_fields.sql
-- DESCRIPTION: Adds online-admission parity columns to public.students and
--              ensures student-photos / attachments storage buckets & policies
--              allow student attachment uploads for staff.
-- ==============================================================================

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS student_name_bangla         text,
  ADD COLUMN IF NOT EXISTS birth_certificate_no        text,
  ADD COLUMN IF NOT EXISTS religion                    text,
  ADD COLUMN IF NOT EXISTS nationality                 text NOT NULL DEFAULT 'Bangladeshi',
  ADD COLUMN IF NOT EXISTS father_nid                  text,
  ADD COLUMN IF NOT EXISTS mother_nid                  text,
  ADD COLUMN IF NOT EXISTS permanent_address           text,
  ADD COLUMN IF NOT EXISTS academic_year               text,
  ADD COLUMN IF NOT EXISTS programme                   text,
  ADD COLUMN IF NOT EXISTS shift                       text,
  ADD COLUMN IF NOT EXISTS admission_date              date,
  ADD COLUMN IF NOT EXISTS previous_institution        text,
  ADD COLUMN IF NOT EXISTS secondary_guardian_name     text,
  ADD COLUMN IF NOT EXISTS secondary_guardian_relation text,
  ADD COLUMN IF NOT EXISTS secondary_guardian_phone    text,
  ADD COLUMN IF NOT EXISTS quotas                      text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS other_quota_name            text,
  ADD COLUMN IF NOT EXISTS birth_certificate_path      text,
  ADD COLUMN IF NOT EXISTS other_document_path         text,
  ADD COLUMN IF NOT EXISTS notes                       text;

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
        'attachments',
        'attachments',
        false,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
      )
    ON CONFLICT (id) DO NOTHING;
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "attachments_finance_insert" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_finance_update" ON storage.objects;

    CREATE POLICY "attachments_finance_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant', 'class_teacher')
      );

    CREATE POLICY "attachments_finance_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant', 'class_teacher')
      )
      WITH CHECK (
        bucket_id = 'attachments'
        AND public.profile_role() IN ('super_admin', 'admin', 'accountant', 'class_teacher')
      );
  END IF;
END $$;

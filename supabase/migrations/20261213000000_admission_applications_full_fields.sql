-- Expand admission_applications for the complete institutional online admission fields
-- and ensure the private attachments storage bucket exists for uploaded photos/documents.

ALTER TABLE public.admission_applications
  ALTER COLUMN guardian_name DROP NOT NULL,
  ALTER COLUMN guardian_relation DROP NOT NULL;

ALTER TABLE public.admission_applications
  ADD COLUMN IF NOT EXISTS student_name_bangla         text,
  ADD COLUMN IF NOT EXISTS father_name                 text,
  ADD COLUMN IF NOT EXISTS father_nid                  text,
  ADD COLUMN IF NOT EXISTS mother_name                 text,
  ADD COLUMN IF NOT EXISTS mother_nid                  text,
  ADD COLUMN IF NOT EXISTS nationality                 text NOT NULL DEFAULT 'Bangladeshi',
  ADD COLUMN IF NOT EXISTS birth_certificate_no        text,
  ADD COLUMN IF NOT EXISTS religion                    text,
  ADD COLUMN IF NOT EXISTS blood_group                 text,
  ADD COLUMN IF NOT EXISTS present_address             text,
  ADD COLUMN IF NOT EXISTS permanent_address           text,
  ADD COLUMN IF NOT EXISTS academic_year               text,
  ADD COLUMN IF NOT EXISTS shift                       text,
  ADD COLUMN IF NOT EXISTS academic_group              text DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS application_date            date,
  ADD COLUMN IF NOT EXISTS secondary_guardian_name     text,
  ADD COLUMN IF NOT EXISTS secondary_guardian_relation text,
  ADD COLUMN IF NOT EXISTS secondary_guardian_phone    text,
  ADD COLUMN IF NOT EXISTS quotas                      text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS other_quota_name            text,
  ADD COLUMN IF NOT EXISTS student_photo_path          text,
  ADD COLUMN IF NOT EXISTS birth_certificate_path      text,
  ADD COLUMN IF NOT EXISTS other_document_path         text;

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'attachments',
      'attachments',
      false,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    )
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;

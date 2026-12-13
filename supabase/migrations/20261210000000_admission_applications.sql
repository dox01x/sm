-- Online admission applications submitted from the public landing page.
-- Rows are written only by the server (service role) through /api/admission.
-- RLS is enabled with no anon/authenticated policies, so the table is private.

CREATE TABLE IF NOT EXISTS public.admission_applications (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference            text NOT NULL UNIQUE,
  student_name         text NOT NULL,
  date_of_birth        date NOT NULL,
  gender               text NOT NULL CHECK (gender IN ('Male', 'Female')),
  programme            text NOT NULL,
  applying_class       text NOT NULL,
  previous_institution text,
  guardian_name        text NOT NULL,
  guardian_relation    text NOT NULL,
  guardian_phone       text NOT NULL,
  guardian_email       text,
  address              text NOT NULL,
  message              text,
  status               text NOT NULL DEFAULT 'new'
                       CHECK (status IN ('new', 'contacted', 'admitted', 'declined')),
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admission_applications_status_created_idx
  ON public.admission_applications (status, created_at DESC);

ALTER TABLE public.admission_applications ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.admission_applications IS
  'Public online admission applications. Server-side inserts only; staff review through the service role.';

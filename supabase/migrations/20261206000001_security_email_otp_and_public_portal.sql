-- ==============================================================================
-- MIGRATION: 20261206000001_security_email_otp_and_public_portal.sql
-- DESCRIPTION:
--   1. Adds `guardian_email` to `public.students` for Email OTP verification.
--   2. Adds `admission_url` to `public.school_info` for public landing links.
--   3. Creates `public.portal_otp_challenges` (RLS enabled, service_role only)
--      for short-lived hashed 6-digit email OTP verification during portal login.
--   4. Revokes residual `anon` execute permissions on public RPCs now served via
--      server-side routes (`get_public_school_branding`, `get_public_active_classes`).
-- ==============================================================================

-- 1. Student guardian email for Email OTP authentication
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS guardian_email TEXT;

CREATE INDEX IF NOT EXISTS idx_students_guardian_email_lower
  ON public.students (LOWER(guardian_email))
  WHERE guardian_email IS NOT NULL AND guardian_email <> '';

-- 2. Public institutional admission link in school_info
ALTER TABLE public.school_info
  ADD COLUMN IF NOT EXISTS admission_url TEXT;

-- 3. Portal Email OTP Challenges (strictly server-side / service_role only)
CREATE TABLE IF NOT EXISTS public.portal_otp_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_portal_otp_challenges_student_created
  ON public.portal_otp_challenges (student_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_portal_otp_challenges_expires_at
  ON public.portal_otp_challenges (expires_at);

ALTER TABLE public.portal_otp_challenges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.portal_otp_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.portal_otp_challenges TO service_role;

-- 4. Revoke residual anon EXECUTE grants on RPCs served exclusively via server-side API/SSR
DO $$
BEGIN
  IF to_regprocedure('public.get_public_school_branding()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_public_school_branding() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_public_school_branding() TO authenticated, service_role;
  END IF;

  IF to_regprocedure('public.get_public_active_classes()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_public_active_classes() FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_public_active_classes() TO authenticated, service_role;
  END IF;
END;
$$;

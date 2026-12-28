-- ==============================================================================
-- MIGRATION: 20261227000005_audit_fixes_exams_admissions.sql
-- DESCRIPTION:
--   1. Ensure public.exams.is_published defaults to FALSE so newly created
--      examinations are never published prematurely to the guardian portal.
--   2. Enable admin review of public.admission_applications:
--      - Add optional admin notes column.
--      - Expand status check constraint to support pending/reviewed/approved/rejected
--        alongside legacy new/contacted/admitted/declined values.
--      - Grant SELECT, UPDATE to authenticated with strict super_admin/admin RLS.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Examinations: default is_published to FALSE
-- ------------------------------------------------------------------------------
ALTER TABLE public.exams
  ALTER COLUMN is_published SET DEFAULT false;

-- ------------------------------------------------------------------------------
-- 2. Admission Applications: admin review columns, status values, grants & RLS
-- ------------------------------------------------------------------------------
ALTER TABLE public.admission_applications
  ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF to_regclass('public.admission_applications') IS NOT NULL THEN
    FOR v_con IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.admission_applications'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%status%'
    LOOP
      EXECUTE format(
        'ALTER TABLE public.admission_applications DROP CONSTRAINT IF EXISTS %I',
        v_con.conname
      );
    END LOOP;

    ALTER TABLE public.admission_applications
      ADD CONSTRAINT admission_applications_status_check
      CHECK (
        status IN (
          'new',
          'contacted',
          'admitted',
          'declined',
          'pending',
          'reviewed',
          'approved',
          'rejected'
        )
      );

    ALTER TABLE public.admission_applications ENABLE ROW LEVEL SECURITY;

    GRANT SELECT, UPDATE ON TABLE public.admission_applications TO authenticated;

    DROP POLICY IF EXISTS admission_applications_admin_select ON public.admission_applications;
    DROP POLICY IF EXISTS admission_applications_admin_update ON public.admission_applications;

    CREATE POLICY admission_applications_admin_select
      ON public.admission_applications
      FOR SELECT
      TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'));

    CREATE POLICY admission_applications_admin_update
      ON public.admission_applications
      FOR UPDATE
      TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));
  END IF;
END $$;

COMMIT;

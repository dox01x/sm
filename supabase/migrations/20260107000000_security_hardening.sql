-- ═══════════════════════════════════════════════════════════════
-- SECURITY HARDENING MIGRATION
-- Fixes: privilege escalation, signup-as-admin, open staff/salary
-- tables, open exam-feature tables, missing exam_paper_distributions,
-- schema drift for paper checking rates.
--
-- Fully defensive: every section checks whether the target table
-- exists first, so this runs cleanly on databases where optional
-- feature scripts (e.g. separate_staff_from_teachers.sql) have not
-- been applied yet. Re-run the hardening AFTER applying any missing
-- feature script to protect the newly created tables.
-- Idempotent: safe to run multiple times.
-- ═══════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────
-- 1. BLOCK SELF-SERVICE ROLE ESCALATION
-- A user can no longer change their own (or anyone's) `role` unless
-- they are super_admin/admin or operating via the service_role key.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- auth.uid() IS NULL ⇒ service_role/admin-key context (trusted backend)
    IF auth.uid() IS NOT NULL
       AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
      RAISE EXCEPTION 'Only super_admin or admin can change user roles';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles';
    EXECUTE 'CREATE TRIGGER trg_prevent_role_escalation
               BEFORE UPDATE ON public.profiles
               FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation()';
  END IF;
END $$;

-- ─────────────────────────────────────────────
-- 2. SIGNUP NO LONGER GRANTS ADMIN
-- New users get the least-privileged role instead of 'admin'.
-- An existing super_admin must promote users from Settings → Users.
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name)
  VALUES (NEW.id, 'class_teacher', COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END; $$;

-- ─────────────────────────────────────────────
-- 3. STAFF & SALARY TABLES — FINANCE ROLES ONLY
-- Previously ANY authenticated user had full CRUD on salary data.
-- Skipped automatically if the staff tables don't exist yet.
-- ─────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.staffs') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staffs" ON public.staffs';
    EXECUTE 'CREATE POLICY "staffs_finance_access" ON public.staffs FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;

  IF to_regclass('public.staff_salary_configs') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staff_salary_configs" ON public.staff_salary_configs';
    EXECUTE 'CREATE POLICY "staff_salary_configs_finance_access" ON public.staff_salary_configs FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;

  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staff_salary_payments" ON public.staff_salary_payments';
    EXECUTE 'CREATE POLICY "staff_salary_payments_finance_access" ON public.staff_salary_payments FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;
END $$;

-- ─────────────────────────────────────────────
-- 4. EXAM SEAT PLANS & DUTIES — WRITE-GUARD
-- Reads stay open to staff; mutations require exam roles.
-- ─────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.exam_seat_plans') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_insert" ON public.exam_seat_plans';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_update" ON public.exam_seat_plans';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_delete" ON public.exam_seat_plans';

    EXECUTE 'CREATE POLICY "exam_seat_plans_insert" ON public.exam_seat_plans FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_seat_plans_update" ON public.exam_seat_plans FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_seat_plans_delete" ON public.exam_seat_plans FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
  END IF;

  IF to_regclass('public.exam_duties') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_insert" ON public.exam_duties';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_update" ON public.exam_duties';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_delete" ON public.exam_duties';

    EXECUTE 'CREATE POLICY "exam_duties_insert" ON public.exam_duties FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_duties_update" ON public.exam_duties FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_duties_delete" ON public.exam_duties FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
  END IF;
END $$;

-- ─────────────────────────────────────────────
-- 5. SCHEMA DRIFT FIX — PAPER CHECKING RATES
-- These columns exist in code but may be missing after fresh deploys.
-- ─────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.classes') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.classes
               ADD COLUMN IF NOT EXISTS paper_checking_rate NUMERIC DEFAULT 0,
               ADD COLUMN IF NOT EXISTS paper_recheck_rate NUMERIC DEFAULT 0';
  END IF;

  IF to_regclass('public.school_info') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.school_info
               ADD COLUMN IF NOT EXISTS paper_checking_rate NUMERIC DEFAULT 0';
  END IF;
END $$;

-- ─────────────────────────────────────────────
-- 6. CREATE MISSING exam_paper_distributions TABLE
-- Actively used by the Paper Checking UI but previously absent from
-- migrations entirely (fresh deployments failed).
-- ─────────────────────────────────────────────
DO $$
BEGIN
  IF to_regclass('public.exams') IS NOT NULL
     AND to_regclass('public.classes') IS NOT NULL
     AND to_regclass('public.subjects') IS NOT NULL
     AND to_regclass('public.teachers') IS NOT NULL
     AND to_regclass('public.sections') IS NOT NULL THEN

    EXECUTE 'CREATE TABLE IF NOT EXISTS public.exam_paper_distributions (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
      class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
      section_id UUID REFERENCES public.sections(id) ON DELETE CASCADE,
      subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
      teacher_id UUID REFERENCES public.teachers(id),
      recheck_teacher_id UUID REFERENCES public.teachers(id),
      total_copies INTEGER NOT NULL DEFAULT 0,
      date_given DATE,
      date_returned DATE,
      date_received_from_hall DATE,
      date_recheck_given DATE,
      date_recheck_returned DATE,
      status TEXT DEFAULT ''pending'',
      recheck_status TEXT DEFAULT ''pending'',
      notes TEXT,
      created_at TIMESTAMPTZ DEFAULT timezone(''utc''::text, now()) NOT NULL
    )';

    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_exam_paper_distributions_exam
               ON public.exam_paper_distributions(exam_id)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_exam_paper_distributions_teacher
               ON public.exam_paper_distributions(teacher_id)';

    EXECUTE 'ALTER TABLE public.exam_paper_distributions ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "epd_select" ON public.exam_paper_distributions';
    EXECUTE 'DROP POLICY IF EXISTS "epd_insert" ON public.exam_paper_distributions';
    EXECUTE 'DROP POLICY IF EXISTS "epd_update" ON public.exam_paper_distributions';
    EXECUTE 'DROP POLICY IF EXISTS "epd_delete" ON public.exam_paper_distributions';

    EXECUTE 'CREATE POLICY "epd_select" ON public.exam_paper_distributions FOR SELECT TO authenticated USING (true)';
    EXECUTE 'CREATE POLICY "epd_insert" ON public.exam_paper_distributions FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "epd_update" ON public.exam_paper_distributions FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "epd_delete" ON public.exam_paper_distributions FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
  ELSE
    RAISE NOTICE 'Skipped exam_paper_distributions: prerequisite tables missing';
  END IF;
END $$;

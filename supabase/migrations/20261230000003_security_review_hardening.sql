-- ==============================================================================
-- MIGRATION: 20261230000003_security_review_hardening.sql
-- DESCRIPTION: Comprehensive full-site security review hardening:
--   1. Enforce profiles.status = 'active' in profile_role() & guard status columns
--      in prevent_role_escalation() against self-reactivation (VULN-007).
--   2. Fix subject_teacher RBAC role seeding & active-staff reference SELECTs.
--   3. Scope hifz_progress_logs, academic_materials, & student_discipline_health_logs
--      RLS to teacher assignments & ownership (VULN-001).
--   4. Drop orphaned "sms_logs_select" policy & scope sms_logs by role/class (VULN-002).
--   5. Enforce exams.is_published = FALSE in teacher marks RLS policies (VULN-003).
--   6. Restrict issued_certificates INSERT by type/actor & add immutability trigger (VULN-005).
--   7. Privatize student-photos bucket, rewrite public URLs to /api/students/photo,
--      and scope class_teacher storage policies to assigned students (VULN-006).
--   8. Lock payment_orders to SELECT-only, upgrade daily cash closing triggers to
--      BEFORE INSERT OR UPDATE OR DELETE, and protect auto-synced ledger rows (VULN-008).
--   9. Split exam_attendance_write & 10 residential/operational table policies (VULN-013).
--  10. Bind sender/actor columns in thread_messages, admit_card_override_requests,
--      daily_cash_closings, and bound write_activity_log inputs (VULN-014).
--  11. Upgrade legacy SECURITY DEFINER functions to SET search_path = pg_catalog, public, pg_temp.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. VULN-007: Enforce active profile status & prevent self-reactivation
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.profile_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid()
    AND COALESCE(status, 'active') = 'active'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.profile_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_role() TO authenticated, service_role;

DO $$
BEGIN
  IF to_regprocedure('public.has_permission(text, text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.has_permission(TEXT, TEXT) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, TEXT) TO authenticated, service_role;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  -- auth.uid() IS NULL indicates service_role / trusted backend execution
  IF auth.uid() IS NOT NULL THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      IF NEW.id = auth.uid() THEN
        RAISE EXCEPTION 'Forbidden: users cannot modify their own role'
          USING ERRCODE = '42501';
      END IF;
      IF COALESCE(public.profile_role(), '') <> 'super_admin' THEN
        RAISE EXCEPTION 'Forbidden: only super_admin can change user roles'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF (NEW.status IS DISTINCT FROM OLD.status)
       OR (NEW.deactivated_at IS DISTINCT FROM OLD.deactivated_at)
       OR (NEW.deactivated_by IS DISTINCT FROM OLD.deactivated_by) THEN
      IF NEW.id = auth.uid() OR COALESCE(public.profile_role(), '') <> 'super_admin' THEN
        RAISE EXCEPTION 'Forbidden: only super_admin can change account activation status'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Seed subject_teacher properly in rbac_roles & include in active-staff SELECTs
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.rbac_roles') IS NOT NULL THEN
    INSERT INTO public.rbac_roles (slug, name, description, is_system, is_locked)
    VALUES (
      'subject_teacher',
      'Subject Teacher',
      'Can enter marks for assigned subjects across multiple classes and view routines, notices, and results.',
      TRUE,
      FALSE
    )
    ON CONFLICT (slug) DO NOTHING;

    -- Remove hardcoded profiles_role_check if FK to rbac_roles is authoritative
    IF EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE table_schema = 'public'
        AND table_name = 'profiles'
        AND constraint_name = 'profiles_role_fkey'
    ) THEN
      ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
    END IF;
  END IF;
END $$;

DO $$
DECLARE
  v_tbl TEXT;
  v_tables TEXT[] := ARRAY[
    'classes',
    'sections',
    'subjects',
    'exams',
    'grading_rules',
    'exam_subject_config',
    'rooms',
    'class_routines',
    'exam_schedules',
    'exam_routine_configs',
    'routine_settings',
    'school_info',
    'teachers'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_active_staff_select', v_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller'', ''class_teacher'', ''subject_teacher'', ''accountant''))',
        v_tbl || '_active_staff_select',
        v_tbl
      );
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 3. VULN-001: Scope hifz_progress_logs, academic_materials, &
--    student_discipline_health_logs strictly by teacher assignment & ownership
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- 3a. student_discipline_health_logs
  IF to_regclass('public.student_discipline_health_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS student_discipline_health_logs_staff_select ON public.student_discipline_health_logs;
    DROP POLICY IF EXISTS student_discipline_health_logs_staff_write ON public.student_discipline_health_logs;
    DROP POLICY IF EXISTS student_discipline_health_logs_select ON public.student_discipline_health_logs;
    DROP POLICY IF EXISTS student_discipline_health_logs_insert ON public.student_discipline_health_logs;
    DROP POLICY IF EXISTS student_discipline_health_logs_update ON public.student_discipline_health_logs;
    DROP POLICY IF EXISTS student_discipline_health_logs_delete ON public.student_discipline_health_logs;

    CREATE POLICY student_discipline_health_logs_select ON public.student_discipline_health_logs
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = student_discipline_health_logs.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY student_discipline_health_logs_insert ON public.student_discipline_health_logs
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'class_teacher'
          AND recorded_by = auth.uid()
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = student_discipline_health_logs.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY student_discipline_health_logs_update ON public.student_discipline_health_logs
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

    CREATE POLICY student_discipline_health_logs_delete ON public.student_discipline_health_logs
      FOR DELETE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'));
  END IF;

  -- 3b. hifz_progress_logs
  IF to_regclass('public.hifz_progress_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS hifz_progress_logs_staff_select ON public.hifz_progress_logs;
    DROP POLICY IF EXISTS hifz_progress_logs_staff_write ON public.hifz_progress_logs;
    DROP POLICY IF EXISTS hifz_progress_logs_select ON public.hifz_progress_logs;
    DROP POLICY IF EXISTS hifz_progress_logs_insert ON public.hifz_progress_logs;
    DROP POLICY IF EXISTS hifz_progress_logs_update ON public.hifz_progress_logs;
    DROP POLICY IF EXISTS hifz_progress_logs_delete ON public.hifz_progress_logs;

    CREATE POLICY hifz_progress_logs_select ON public.hifz_progress_logs
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = hifz_progress_logs.student_id
              AND cta.user_id = auth.uid()
          )
        )
        OR (
          public.profile_role() = 'subject_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.subject_teacher_assignments sta
              ON sta.class_id = s.class_id
             AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
            WHERE s.id = hifz_progress_logs.student_id
              AND sta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY hifz_progress_logs_insert ON public.hifz_progress_logs
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'class_teacher'
          AND recorded_by = auth.uid()
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = hifz_progress_logs.student_id
              AND cta.user_id = auth.uid()
          )
        )
        OR (
          public.profile_role() = 'subject_teacher'
          AND recorded_by = auth.uid()
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.subject_teacher_assignments sta
              ON sta.class_id = s.class_id
             AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
            WHERE s.id = hifz_progress_logs.student_id
              AND sta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY hifz_progress_logs_update ON public.hifz_progress_logs
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

    CREATE POLICY hifz_progress_logs_delete ON public.hifz_progress_logs
      FOR DELETE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'));
  END IF;

  -- 3c. academic_materials (homework, syllabus, lesson_plan)
  IF to_regclass('public.academic_materials') IS NOT NULL THEN
    DROP POLICY IF EXISTS academic_materials_staff_select ON public.academic_materials;
    DROP POLICY IF EXISTS academic_materials_staff_write ON public.academic_materials;
    DROP POLICY IF EXISTS academic_materials_select ON public.academic_materials;
    DROP POLICY IF EXISTS academic_materials_insert ON public.academic_materials;
    DROP POLICY IF EXISTS academic_materials_update ON public.academic_materials;
    DROP POLICY IF EXISTS academic_materials_delete ON public.academic_materials;

    CREATE POLICY academic_materials_select ON public.academic_materials
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR created_by = auth.uid()
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.class_teacher_assignments cta
            WHERE cta.user_id = auth.uid()
              AND cta.class_id = academic_materials.class_id
              AND (academic_materials.section_id IS NULL OR cta.section_id = academic_materials.section_id)
          )
        )
        OR (
          public.profile_role() = 'subject_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.subject_teacher_assignments sta
            WHERE sta.user_id = auth.uid()
              AND sta.class_id = academic_materials.class_id
              AND (academic_materials.section_id IS NULL OR sta.section_id IS NULL OR sta.section_id = academic_materials.section_id)
          )
        )
      );

    CREATE POLICY academic_materials_insert ON public.academic_materials
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'class_teacher'
          AND created_by = auth.uid()
          AND EXISTS (
            SELECT 1
            FROM public.class_teacher_assignments cta
            WHERE cta.user_id = auth.uid()
              AND cta.class_id = academic_materials.class_id
              AND (academic_materials.section_id IS NULL OR cta.section_id = academic_materials.section_id)
          )
        )
        OR (
          public.profile_role() = 'subject_teacher'
          AND created_by = auth.uid()
          AND EXISTS (
            SELECT 1
            FROM public.subject_teacher_assignments sta
            WHERE sta.user_id = auth.uid()
              AND sta.class_id = academic_materials.class_id
              AND (academic_materials.subject_id IS NULL OR sta.subject_id = academic_materials.subject_id)
              AND (academic_materials.section_id IS NULL OR sta.section_id IS NULL OR sta.section_id = academic_materials.section_id)
          )
        )
      );

    CREATE POLICY academic_materials_update ON public.academic_materials
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() IN ('class_teacher', 'subject_teacher') AND created_by = auth.uid())
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() IN ('class_teacher', 'subject_teacher') AND created_by = auth.uid())
      );

    CREATE POLICY academic_materials_delete ON public.academic_materials
      FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() IN ('class_teacher', 'subject_teacher') AND created_by = auth.uid())
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. VULN-002: Drop orphaned "sms_logs_select" policy & tighten least-privilege
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.sms_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "sms_logs_select" ON public.sms_logs;
    DROP POLICY IF EXISTS sms_logs_select_staff ON public.sms_logs;
    DROP POLICY IF EXISTS sms_logs_select_least_privilege ON public.sms_logs;

    CREATE POLICY sms_logs_select_least_privilege ON public.sms_logs
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR actor_id = auth.uid()
        OR (
          public.profile_role() = 'accountant'
          AND (
            LOWER(COALESCE(sms_type, '')) LIKE '%overdue%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%payment%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%tuition%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%receipt%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%salary%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%payroll%'
          )
        )
        OR (
          public.profile_role() = 'exam_controller'
          AND (
            LOWER(COALESCE(sms_type, '')) LIKE '%exam_duty%'
            OR LOWER(COALESCE(sms_type, '')) LIKE '%result_publish%'
          )
        )
        OR (
          public.profile_role() = 'class_teacher'
          AND student_id IS NOT NULL
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%overdue%'
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%payment%'
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%tuition%'
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%receipt%'
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%salary%'
          AND LOWER(COALESCE(sms_type, '')) NOT LIKE '%payroll%'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = sms_logs.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. VULN-003: Enforce exams.is_published = FALSE on teacher marks writes
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.marks') IS NOT NULL THEN
    DROP POLICY IF EXISTS "marks_insert" ON public.marks;
    CREATE POLICY "marks_insert" ON public.marks
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1 FROM public.exams e
            WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
          )
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "marks_update" ON public.marks;
    CREATE POLICY "marks_update" ON public.marks
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1 FROM public.exams e
            WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
          )
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
          )
        )
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1 FROM public.exams e
            WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
          )
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS "marks_delete" ON public.marks;
    CREATE POLICY "marks_delete" ON public.marks
      FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1 FROM public.exams e
            WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
          )
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS marks_subject_teacher_insert ON public.marks;
    CREATE POLICY marks_subject_teacher_insert ON public.marks
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() = 'subject_teacher'
        AND EXISTS (
          SELECT 1 FROM public.exams e
          WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
        )
        AND EXISTS (
          SELECT 1
          FROM public.students s
          JOIN public.subject_teacher_assignments sta
            ON sta.class_id = s.class_id
           AND sta.subject_id = marks.subject_id
           AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
          WHERE s.id = marks.student_id
            AND sta.user_id = auth.uid()
        )
      );

    DROP POLICY IF EXISTS marks_subject_teacher_update ON public.marks;
    CREATE POLICY marks_subject_teacher_update ON public.marks
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() = 'subject_teacher'
        AND EXISTS (
          SELECT 1 FROM public.exams e
          WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
        )
        AND EXISTS (
          SELECT 1
          FROM public.students s
          JOIN public.subject_teacher_assignments sta
            ON sta.class_id = s.class_id
           AND sta.subject_id = marks.subject_id
           AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
          WHERE s.id = marks.student_id
            AND sta.user_id = auth.uid()
        )
      )
      WITH CHECK (
        public.profile_role() = 'subject_teacher'
        AND EXISTS (
          SELECT 1 FROM public.exams e
          WHERE e.id = marks.exam_id AND COALESCE(e.is_published, FALSE) = FALSE
        )
        AND EXISTS (
          SELECT 1
          FROM public.students s
          JOIN public.subject_teacher_assignments sta
            ON sta.class_id = s.class_id
           AND sta.subject_id = marks.subject_id
           AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
          WHERE s.id = marks.student_id
            AND sta.user_id = auth.uid()
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 6. VULN-005: Restrict issued_certificates INSERT by type/actor & immutability
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_issued_certificate_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NEW.serial_number IS DISTINCT FROM OLD.serial_number
       OR NEW.certificate_type IS DISTINCT FROM OLD.certificate_type
       OR NEW.student_id IS DISTINCT FROM OLD.student_id
       OR NEW.student_name IS DISTINCT FROM OLD.student_name
       OR NEW.issued_by IS DISTINCT FROM OLD.issued_by
       OR NEW.issued_at IS DISTINCT FROM OLD.issued_at THEN
      RAISE EXCEPTION 'Forbidden: issued certificate core fields are immutable'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL THEN
      RAISE EXCEPTION 'Forbidden: revoked certificates cannot be un-revoked'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.issued_certificates') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_guard_issued_certificate_immutability ON public.issued_certificates;
    CREATE TRIGGER trg_guard_issued_certificate_immutability
      BEFORE UPDATE ON public.issued_certificates
      FOR EACH ROW EXECUTE FUNCTION public.guard_issued_certificate_immutability();

    DROP POLICY IF EXISTS "issued_certificates_insert" ON public.issued_certificates;
    CREATE POLICY "issued_certificates_insert" ON public.issued_certificates
      FOR INSERT TO authenticated
      WITH CHECK (
        (issued_by IS NULL OR issued_by = auth.uid())
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'exam_controller'
            AND UPPER(COALESCE(certificate_type, '')) IN ('ADMIT', 'MARKSHEET', 'MERIT')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND UPPER(COALESCE(certificate_type, '')) IN ('ADMIT', 'MARKSHEET')
            AND student_id IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE s.id = issued_certificates.student_id
                AND cta.user_id = auth.uid()
            )
          )
        )
      );

    DROP POLICY IF EXISTS "issued_certificates_update" ON public.issued_certificates;
    CREATE POLICY "issued_certificates_update" ON public.issued_certificates
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 7. VULN-006: Privatize student-photos & scope class_teacher storage access
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Migrate existing direct public student-photos URLs to authenticated proxy endpoint
  IF to_regclass('public.students') IS NOT NULL THEN
    UPDATE public.students
    SET photo_url = '/api/students/photo?path=' || SUBSTRING(photo_url FROM '/storage/v1/object/public/student-photos/(.+)$')
    WHERE photo_url LIKE '%/storage/v1/object/public/student-photos/%';
  END IF;

  -- Flip student-photos bucket to private so unauthenticated /object/public/ URLs fail closed
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
    SET public = FALSE
    WHERE id = 'student-photos';
  END IF;

  -- Scope class_teacher storage policies on students/<student_uuid>/... to assigned students
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "student_photos_staff_insert" ON storage.objects;
    DROP POLICY IF EXISTS "student_photos_staff_update" ON storage.objects;

    CREATE POLICY "student_photos_staff_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      );

    CREATE POLICY "student_photos_staff_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      )
      WITH CHECK (
        bucket_id = 'student-photos'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      );

    DROP POLICY IF EXISTS "attachments_scoped_select" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_insert" ON storage.objects;
    DROP POLICY IF EXISTS "attachments_scoped_update" ON storage.objects;

    CREATE POLICY "attachments_scoped_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      );

    CREATE POLICY "attachments_scoped_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      );

    CREATE POLICY "attachments_scoped_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      )
      WITH CHECK (
        bucket_id = 'attachments'
        AND (
          public.profile_role() IN ('super_admin', 'admin')
          OR (
            public.profile_role() = 'accountant'
            AND (name LIKE 'finance/%' OR name LIKE 'expenses/%')
          )
          OR (
            public.profile_role() = 'class_teacher'
            AND name LIKE 'students/%'
            AND EXISTS (
              SELECT 1
              FROM public.students s
              JOIN public.class_teacher_assignments cta
                ON cta.class_id = s.class_id AND cta.section_id = s.section_id
              WHERE cta.user_id = auth.uid()
                AND s.id::TEXT = (storage.foldername(name))[2]
            )
          )
        )
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 8. VULN-008: Lock payment_orders, upgrade daily cash closing triggers to
--    INSERT/UPDATE/DELETE, and protect auto-synced income/expense/wallet rows
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_daily_cash_closing_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_new_date DATE;
  v_old_date DATE;
  v_is_locked BOOLEAN;
  v_new JSONB := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END;
  v_old JSONB := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END;
BEGIN
  IF TG_TABLE_NAME = 'tuition_payments' THEN
    IF TG_OP = 'UPDATE' AND (v_new->>'status') = 'void' THEN
      RETURN NEW;
    END IF;
    v_new_date := CASE WHEN v_new IS NOT NULL THEN NULLIF(SUBSTRING(COALESCE(v_new->>'payment_date', '') FROM 1 FOR 10), '')::DATE ELSE NULL END;
    v_old_date := CASE WHEN v_old IS NOT NULL THEN NULLIF(SUBSTRING(COALESCE(v_old->>'payment_date', '') FROM 1 FOR 10), '')::DATE ELSE NULL END;
  ELSIF TG_TABLE_NAME = 'income_entries' THEN
    v_new_date := CASE WHEN v_new IS NOT NULL THEN NULLIF(v_new->>'income_date', '')::DATE ELSE NULL END;
    v_old_date := CASE WHEN v_old IS NOT NULL THEN NULLIF(v_old->>'income_date', '')::DATE ELSE NULL END;
  ELSIF TG_TABLE_NAME = 'expense_entries' THEN
    v_new_date := CASE WHEN v_new IS NOT NULL THEN NULLIF(v_new->>'expense_date', '')::DATE ELSE NULL END;
    v_old_date := CASE WHEN v_old IS NOT NULL THEN NULLIF(v_old->>'expense_date', '')::DATE ELSE NULL END;
  ELSIF TG_TABLE_NAME = 'wallet_transfers' THEN
    v_new_date := CASE WHEN v_new IS NOT NULL THEN NULLIF(v_new->>'transfer_date', '')::DATE ELSE NULL END;
    v_old_date := CASE WHEN v_old IS NOT NULL THEN NULLIF(v_old->>'transfer_date', '')::DATE ELSE NULL END;
  END IF;

  IF v_new_date IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.daily_cash_closings
      WHERE closing_date = v_new_date AND status = 'locked'
    ) INTO v_is_locked;
    IF v_is_locked THEN
      RAISE EXCEPTION 'Daily cash register for % is locked. Unlock it from Daily Cash Closing before modifying entries.', v_new_date
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_old_date IS NOT NULL AND v_old_date IS DISTINCT FROM v_new_date THEN
    SELECT EXISTS (
      SELECT 1 FROM public.daily_cash_closings
      WHERE closing_date = v_old_date AND status = 'locked'
    ) INTO v_is_locked;
    IF v_is_locked THEN
      RAISE EXCEPTION 'Daily cash register for % is locked. Unlock it from Daily Cash Closing before modifying entries.', v_old_date
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.tuition_payments') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_lock_tuition_payments ON public.tuition_payments;
    CREATE TRIGGER tr_lock_tuition_payments
      BEFORE INSERT OR UPDATE OR DELETE ON public.tuition_payments
      FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();
  END IF;

  IF to_regclass('public.income_entries') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_lock_income_entries ON public.income_entries;
    CREATE TRIGGER tr_lock_income_entries
      BEFORE INSERT OR UPDATE OR DELETE ON public.income_entries
      FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

    DROP POLICY IF EXISTS "finance_income_all" ON public.income_entries;
    DROP POLICY IF EXISTS finance_income_select ON public.income_entries;
    DROP POLICY IF EXISTS finance_income_insert ON public.income_entries;
    DROP POLICY IF EXISTS finance_income_update ON public.income_entries;
    DROP POLICY IF EXISTS finance_income_delete ON public.income_entries;

    CREATE POLICY finance_income_select ON public.income_entries
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

    CREATE POLICY finance_income_insert ON public.income_entries
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'accountant')
        AND COALESCE(reference_type, 'manual') = 'manual'
      );

    CREATE POLICY finance_income_update ON public.income_entries
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND COALESCE(reference_type, 'manual') = 'manual')
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND COALESCE(reference_type, 'manual') = 'manual')
      );

    CREATE POLICY finance_income_delete ON public.income_entries
      FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        AND COALESCE(reference_type, 'manual') = 'manual'
      );
  END IF;

  IF to_regclass('public.expense_entries') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_lock_expense_entries ON public.expense_entries;
    CREATE TRIGGER tr_lock_expense_entries
      BEFORE INSERT OR UPDATE OR DELETE ON public.expense_entries
      FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

    DROP POLICY IF EXISTS "finance_expense_all" ON public.expense_entries;
    DROP POLICY IF EXISTS finance_expense_select ON public.expense_entries;
    DROP POLICY IF EXISTS finance_expense_insert ON public.expense_entries;
    DROP POLICY IF EXISTS finance_expense_update ON public.expense_entries;
    DROP POLICY IF EXISTS finance_expense_delete ON public.expense_entries;

    CREATE POLICY finance_expense_select ON public.expense_entries
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

    CREATE POLICY finance_expense_insert ON public.expense_entries
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'accountant')
        AND COALESCE(reference_type, 'manual') = 'manual'
      );

    CREATE POLICY finance_expense_update ON public.expense_entries
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND COALESCE(reference_type, 'manual') = 'manual')
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (public.profile_role() = 'accountant' AND COALESCE(reference_type, 'manual') = 'manual')
      );

    CREATE POLICY finance_expense_delete ON public.expense_entries
      FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin')
        AND COALESCE(reference_type, 'manual') = 'manual'
      );
  END IF;

  IF to_regclass('public.wallet_transfers') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_lock_wallet_transfers ON public.wallet_transfers;
    CREATE TRIGGER tr_lock_wallet_transfers
      BEFORE INSERT OR UPDATE OR DELETE ON public.wallet_transfers
      FOR EACH ROW EXECUTE FUNCTION public.guard_daily_cash_closing_lock();

    DROP POLICY IF EXISTS wallet_transfers_update ON public.wallet_transfers;
    CREATE POLICY wallet_transfers_update ON public.wallet_transfers
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));
  END IF;

  IF to_regclass('public.payment_orders') IS NOT NULL THEN
    DROP POLICY IF EXISTS payment_orders_staff_all ON public.payment_orders;
    DROP POLICY IF EXISTS payment_orders_finance_select ON public.payment_orders;
    CREATE POLICY payment_orders_finance_select ON public.payment_orders
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 9. VULN-013: Split exam_attendance_write & operational/residential policies
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_tbl TEXT;
  v_hostel_transport_tables TEXT[] := ARRAY[
    'hostel_rooms',
    'hostel_allocations',
    'hostel_daily_logs',
    'transport_vehicles',
    'transport_routes',
    'transport_assignments'
  ];
  v_library_tables TEXT[] := ARRAY[
    'library_books',
    'library_issues'
  ];
BEGIN
  IF to_regclass('public.exam_attendance') IS NOT NULL THEN
    DROP POLICY IF EXISTS exam_attendance_write ON public.exam_attendance;
    DROP POLICY IF EXISTS exam_attendance_insert ON public.exam_attendance;
    DROP POLICY IF EXISTS exam_attendance_update ON public.exam_attendance;
    DROP POLICY IF EXISTS exam_attendance_delete ON public.exam_attendance;

    CREATE POLICY exam_attendance_insert ON public.exam_attendance
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'add')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id AND cta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY exam_attendance_update ON public.exam_attendance
      FOR UPDATE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'edit')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id AND cta.user_id = auth.uid()
          )
        )
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'edit')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id AND cta.user_id = auth.uid()
          )
        )
      );

    CREATE POLICY exam_attendance_delete ON public.exam_attendance
      FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'delete')
      );
  END IF;

  -- Hostel & transport tables: accountant SELECT-only; mutations strictly admin/super_admin
  FOREACH v_tbl IN ARRAY v_hostel_transport_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I_admin_all ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I', v_tbl, v_tbl);

      EXECUTE format(
        'CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'')) WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
    END IF;
  END LOOP;

  -- Library tables: class_teacher SELECT-only; mutations strictly admin/super_admin
  FOREACH v_tbl IN ARRAY v_library_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I_admin_all ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I', v_tbl, v_tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I', v_tbl, v_tbl);

      EXECUTE format(
        'CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'', ''class_teacher''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin'')) WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
      EXECUTE format(
        'CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (public.profile_role() IN (''super_admin'', ''admin''))',
        v_tbl, v_tbl
      );
    END IF;
  END LOOP;

  -- Inventory items: accountant SELECT/INSERT/UPDATE; DELETE strictly admin/super_admin
  IF to_regclass('public.inventory_items') IS NOT NULL THEN
    DROP POLICY IF EXISTS inventory_items_admin_all ON public.inventory_items;
    DROP POLICY IF EXISTS inventory_items_select ON public.inventory_items;
    DROP POLICY IF EXISTS inventory_items_insert ON public.inventory_items;
    DROP POLICY IF EXISTS inventory_items_update ON public.inventory_items;
    DROP POLICY IF EXISTS inventory_items_delete ON public.inventory_items;

    CREATE POLICY inventory_items_select ON public.inventory_items
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
    CREATE POLICY inventory_items_insert ON public.inventory_items
      FOR INSERT TO authenticated
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
    CREATE POLICY inventory_items_update ON public.inventory_items
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
    CREATE POLICY inventory_items_delete ON public.inventory_items
      FOR DELETE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'));
  END IF;

  -- Inventory transactions: append-only for accountant (SELECT/INSERT); UPDATE/DELETE admin-only
  IF to_regclass('public.inventory_transactions') IS NOT NULL THEN
    DROP POLICY IF EXISTS inventory_transactions_admin_all ON public.inventory_transactions;
    DROP POLICY IF EXISTS inventory_transactions_select ON public.inventory_transactions;
    DROP POLICY IF EXISTS inventory_transactions_insert ON public.inventory_transactions;
    DROP POLICY IF EXISTS inventory_transactions_update ON public.inventory_transactions;
    DROP POLICY IF EXISTS inventory_transactions_delete ON public.inventory_transactions;

    CREATE POLICY inventory_transactions_select ON public.inventory_transactions
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
    CREATE POLICY inventory_transactions_insert ON public.inventory_transactions
      FOR INSERT TO authenticated
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));
    CREATE POLICY inventory_transactions_update ON public.inventory_transactions
      FOR UPDATE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'))
      WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));
    CREATE POLICY inventory_transactions_delete ON public.inventory_transactions
      FOR DELETE TO authenticated
      USING (public.profile_role() IN ('super_admin', 'admin'));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 10. VULN-014: Bind sender/actor columns & harden write_activity_log
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.thread_messages') IS NOT NULL THEN
    DROP POLICY IF EXISTS thread_messages_insert ON public.thread_messages;
    CREATE POLICY thread_messages_insert ON public.thread_messages
      FOR INSERT TO authenticated
      WITH CHECK (
        (
          public.profile_role() IN ('super_admin', 'admin')
          AND (sender_user_id IS NULL OR sender_user_id = auth.uid())
          AND COALESCE(sender_type, 'admin') IN ('admin', 'teacher', 'system')
        )
        OR (
          public.profile_role() = 'class_teacher'
          AND sender_user_id = auth.uid()
          AND sender_type = 'teacher'
          AND EXISTS (
            SELECT 1
            FROM public.message_threads mt
            JOIN public.students s ON s.id = mt.student_id
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id AND cta.section_id = s.section_id
            WHERE mt.id = thread_messages.thread_id
              AND cta.user_id = auth.uid()
          )
        )
      );
  END IF;

  IF to_regclass('public.admit_card_override_requests') IS NOT NULL THEN
    DROP POLICY IF EXISTS admit_override_insert ON public.admit_card_override_requests;
    CREATE POLICY admit_override_insert ON public.admit_card_override_requests
      FOR INSERT TO authenticated
      WITH CHECK (
        (requested_by IS NULL OR requested_by = auth.uid())
        AND (
          (
            public.profile_role() IN ('accountant', 'admin', 'exam_controller')
            AND status = 'pending'
          )
          OR public.profile_role() = 'super_admin'
        )
      );
  END IF;

  IF to_regclass('public.daily_cash_closings') IS NOT NULL THEN
    DROP POLICY IF EXISTS daily_cash_closings_finance_insert ON public.daily_cash_closings;
    CREATE POLICY daily_cash_closings_finance_insert ON public.daily_cash_closings
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin')
        OR (
          public.profile_role() = 'accountant'
          AND status = 'locked'
          AND signed_by = auth.uid()
          AND unlocked_by IS NULL
          AND unlocked_at IS NULL
        )
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.write_activity_log(
  p_action TEXT,
  p_module TEXT,
  p_target_table TEXT,
  p_target_id TEXT,
  p_summary TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_id UUID;
  v_auth_role TEXT := COALESCE(auth.role(), '');
  v_profile_role TEXT := COALESCE(public.profile_role(), '');
  v_actor_id UUID := auth.uid();
  v_actor_role TEXT;
  v_actor_name TEXT;
  v_action TEXT := LEFT(TRIM(COALESCE(p_action, '')), 64);
  v_module TEXT := LOWER(LEFT(TRIM(COALESCE(p_module, '')), 64));
  v_target_table TEXT := LEFT(TRIM(COALESCE(p_target_table, '')), 64);
  v_target_id TEXT := LEFT(TRIM(COALESCE(p_target_id, '')), 128);
  v_summary TEXT := LEFT(TRIM(COALESCE(p_summary, '')), 500);
  v_metadata JSONB := COALESCE(p_metadata, '{}'::jsonb);
BEGIN
  IF v_auth_role <> 'service_role'
     AND (v_actor_id IS NULL OR v_profile_role IN ('', 'pending')) THEN
    RAISE EXCEPTION 'Forbidden: authenticated active staff role required' USING ERRCODE = '42501';
  END IF;

  IF v_action = '' OR v_module = '' THEN
    RAISE EXCEPTION 'Action and module are required' USING ERRCODE = '22023';
  END IF;

  IF LENGTH(v_metadata::TEXT) > 8192 THEN
    RAISE EXCEPTION 'Audit metadata payload too large' USING ERRCODE = '22023';
  END IF;

  v_actor_role := CASE
    WHEN v_auth_role = 'service_role' AND v_actor_id IS NULL THEN 'system'
    ELSE COALESCE(NULLIF(v_profile_role, ''), 'system')
  END;

  IF v_actor_id IS NOT NULL THEN
    SELECT COALESCE(NULLIF(TRIM(full_name), ''), 'Staff') INTO v_actor_name
    FROM public.profiles WHERE id = v_actor_id;
  END IF;

  INSERT INTO public.security_audit_logs (
    actor_id, actor_role, actor_name, action, module, target_table, target_id, summary, metadata
  ) VALUES (
    v_actor_id, v_actor_role, COALESCE(v_actor_name, 'System'),
    v_action, v_module, v_target_table, v_target_id, v_summary, v_metadata
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. Harden search_path on remaining legacy SECURITY DEFINER functions
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.preview_yearly_promotion()',
    'public.get_finance_summary_stats(integer)',
    'public.get_public_school_branding()',
    'public.get_public_active_classes()',
    'public.check_rate_limit(text, integer, integer)',
    'public.get_active_portal_classes()',
    'public.get_finance_overview_summary()'
  ];
  v_rec RECORD;
BEGIN
  FOREACH v_sig IN ARRAY v_sigs LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, public, pg_temp', v_sig);
    END IF;
  END LOOP;

  -- Also harden any overload of create_leave_request_with_proxies
  FOR v_rec IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'create_leave_request_with_proxies'
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = pg_catalog, public, pg_temp', v_rec.sig);
  END LOOP;
END $$;

COMMIT;

-- ==============================================================================
-- MIGRATION: 20261229000001_subject_teacher_role_and_assignments.sql
-- DESCRIPTION:
--   1. Add 'subject_teacher' role support to profiles and system RBAC tables.
--   2. Create subject_teacher_assignments table so a teacher teaching specific
--      subjects across multiple classes can enter marks and view results for
--      only their assigned class+subject pairs without being a class teacher.
-- ==============================================================================

BEGIN;

-- 1. Widen profiles.role CHECK constraint if one exists
DO $$
DECLARE
  v_con RECORD;
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    FOR v_con IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.profiles'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%role%'
    LOOP
      EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END LOOP;

    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (
        role IN (
          'super_admin',
          'admin',
          'exam_controller',
          'accountant',
          'class_teacher',
          'subject_teacher',
          'pending'
        )
      );
  END IF;
END $$;

-- 2. Create subject_teacher_assignments table
CREATE TABLE IF NOT EXISTS public.subject_teacher_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_teacher_assignment
  ON public.subject_teacher_assignments (
    user_id,
    class_id,
    subject_id,
    COALESCE(section_id, '00000000-0000-0000-0000-000000000000'::uuid)
  );

CREATE INDEX IF NOT EXISTS idx_subject_teacher_assignments_user
  ON public.subject_teacher_assignments (user_id);

CREATE INDEX IF NOT EXISTS idx_subject_teacher_assignments_subject
  ON public.subject_teacher_assignments (subject_id, class_id);

ALTER TABLE public.subject_teacher_assignments ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.subject_teacher_assignments TO authenticated;

DROP POLICY IF EXISTS subject_teacher_assignments_select ON public.subject_teacher_assignments;
DROP POLICY IF EXISTS subject_teacher_assignments_admin_all ON public.subject_teacher_assignments;

CREATE POLICY subject_teacher_assignments_select
  ON public.subject_teacher_assignments
  FOR SELECT
  TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
    OR user_id = auth.uid()
  );

CREATE POLICY subject_teacher_assignments_admin_all
  ON public.subject_teacher_assignments
  FOR ALL
  TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

-- 3. Seed subject_teacher in custom roles table if present
DO $$
BEGIN
  IF to_regclass('public.roles') IS NOT NULL THEN
    INSERT INTO public.roles (slug, name, description, is_system)
    VALUES (
      'subject_teacher',
      'Subject Teacher',
      'Can enter marks for assigned subjects across multiple classes and view routines, notices, and results.',
      true
    )
    ON CONFLICT (slug) DO NOTHING;
  END IF;
END $$;

-- 4. Least-privilege RLS policies for subject_teacher & class_teacher on existing academic tables
DO $$
BEGIN
  -- marks: subject_teacher can SELECT / INSERT / UPDATE marks ONLY for assigned class + subject (+ optional section)
  IF to_regclass('public.marks') IS NOT NULL THEN
    DROP POLICY IF EXISTS marks_subject_teacher_select ON public.marks;
    CREATE POLICY marks_subject_teacher_select ON public.marks
      FOR SELECT TO authenticated
      USING (
        public.profile_role() = 'subject_teacher'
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

    DROP POLICY IF EXISTS marks_subject_teacher_insert ON public.marks;
    CREATE POLICY marks_subject_teacher_insert ON public.marks
      FOR INSERT TO authenticated
      WITH CHECK (
        public.profile_role() = 'subject_teacher'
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

  -- students: subject_teacher can SELECT students only in assigned classes/sections
  IF to_regclass('public.students') IS NOT NULL THEN
    DROP POLICY IF EXISTS students_subject_teacher_select ON public.students;
    CREATE POLICY students_subject_teacher_select ON public.students
      FOR SELECT TO authenticated
      USING (
        public.profile_role() = 'subject_teacher'
        AND EXISTS (
          SELECT 1
          FROM public.subject_teacher_assignments sta
          WHERE sta.user_id = auth.uid()
            AND sta.class_id = students.class_id
            AND (sta.section_id IS NULL OR sta.section_id = students.section_id)
        )
      );
  END IF;

  -- results & final_results: subject_teacher can SELECT results for assigned classes
  IF to_regclass('public.results') IS NOT NULL THEN
    DROP POLICY IF EXISTS results_subject_teacher_select ON public.results;
    CREATE POLICY results_subject_teacher_select ON public.results
      FOR SELECT TO authenticated
      USING (
        public.profile_role() = 'subject_teacher'
        AND EXISTS (
          SELECT 1
          FROM public.students s
          JOIN public.subject_teacher_assignments sta
            ON sta.class_id = s.class_id
           AND (sta.section_id IS NULL OR sta.section_id = s.section_id)
          WHERE s.id = results.student_id
            AND sta.user_id = auth.uid()
        )
      );
  END IF;

  -- class_routines & teacher_shifts: allow class_teacher & subject_teacher read access
  IF to_regclass('public.class_routines') IS NOT NULL THEN
    DROP POLICY IF EXISTS class_routines_teacher_select ON public.class_routines;
    CREATE POLICY class_routines_teacher_select ON public.class_routines
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('class_teacher', 'subject_teacher'));
  END IF;

  IF to_regclass('public.teacher_shifts') IS NOT NULL THEN
    DROP POLICY IF EXISTS teacher_shifts_teacher_select ON public.teacher_shifts;
    CREATE POLICY teacher_shifts_teacher_select ON public.teacher_shifts
      FOR SELECT TO authenticated
      USING (public.profile_role() IN ('class_teacher', 'subject_teacher'));
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- Examinations RLS & Data Integrity Fixes (2026-12-26)
-- Fixes:
--   1. marks_delete: allow class_teacher to clear marks for assigned sections
--      (mirrors marks_update so clear-to-blank delete never silently no-ops).
--   2. exam_attendance_select / exam_attendance_write: allow class_teacher
--      scoped to assigned (class_id, section_id) via students.
--   3. student_optional_subjects_select: allow exam_controller & marks/results
--      viewers so optional-subject scoping is identical across Admin & Exam Controller.
--   4. sms_logs_select_least_privilege: allow exam_controller so result/duty
--      SMS deduplication works across staff members.
-- ============================================================================

BEGIN;

-- 1. marks_delete: align with marks_update for class_teacher assigned sections
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'marks') THEN
    DROP POLICY IF EXISTS "marks_delete" ON public.marks;
    CREATE POLICY "marks_delete" ON public.marks FOR DELETE TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id
             AND cta.section_id = s.section_id
            WHERE s.id = marks.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );
  END IF;
END $$;

-- 2. exam_attendance: grant class_teacher scoped access to assigned sections
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'exam_attendance') THEN
    DROP POLICY IF EXISTS exam_attendance_select ON public.exam_attendance;
    CREATE POLICY exam_attendance_select ON public.exam_attendance
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'view')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id
             AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );

    DROP POLICY IF EXISTS exam_attendance_write ON public.exam_attendance;
    CREATE POLICY exam_attendance_write ON public.exam_attendance
      FOR ALL TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'edit')
        OR public.has_permission('exams', 'add')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id
             AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id
              AND cta.user_id = auth.uid()
          )
        )
      )
      WITH CHECK (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller')
        OR public.has_permission('exams', 'add')
        OR public.has_permission('exams', 'edit')
        OR (
          public.profile_role() = 'class_teacher'
          AND EXISTS (
            SELECT 1
            FROM public.students s
            JOIN public.class_teacher_assignments cta
              ON cta.class_id = s.class_id
             AND cta.section_id = s.section_id
            WHERE s.id = exam_attendance.student_id
              AND cta.user_id = auth.uid()
          )
        )
      );
  END IF;
END $$;

-- 3. student_optional_subjects: allow exam_controller and marks/results viewers to read
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'student_optional_subjects') THEN
    DROP POLICY IF EXISTS student_optional_subjects_select ON public.student_optional_subjects;
    CREATE POLICY student_optional_subjects_select ON public.student_optional_subjects
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'class_teacher')
        OR public.has_permission('students', 'view')
        OR public.has_permission('marks', 'view')
        OR public.has_permission('results', 'view')
      );
  END IF;
END $$;

-- 4. sms_logs: include exam_controller in SELECT so SMS deduplication works across staff
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'sms_logs') THEN
    DROP POLICY IF EXISTS sms_logs_select_least_privilege ON public.sms_logs;
    CREATE POLICY sms_logs_select_least_privilege ON public.sms_logs
      FOR SELECT TO authenticated
      USING (
        public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'class_teacher')
        OR actor_id = auth.uid()
      );
  END IF;
END $$;

COMMIT;

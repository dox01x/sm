-- ═══════════════════════════════════════════════════════════════
-- MIGRATION: Least Privilege Enforcement for Accountant Role
-- Removes unauthorized write (INSERT, UPDATE, DELETE) access
-- from the 'accountant' role on academic, examination, and attendance tables.
-- Accountants retain SELECT access where necessary for fee schedules.
-- ═══════════════════════════════════════════════════════════════

-- 1. classes: Allow accountants to read; write restricted to admins & exam_controllers
DROP POLICY IF EXISTS "auth_rw_classes" ON public.classes;
DROP POLICY IF EXISTS "classes_select" ON public.classes;
DROP POLICY IF EXISTS "classes_insert" ON public.classes;
DROP POLICY IF EXISTS "classes_update" ON public.classes;
DROP POLICY IF EXISTS "classes_delete" ON public.classes;

CREATE POLICY "classes_select" ON public.classes FOR SELECT TO authenticated USING (true);
CREATE POLICY "classes_insert" ON public.classes FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "classes_update" ON public.classes FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "classes_delete" ON public.classes FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 2. sections: Read open; write restricted to admins & exam_controllers
DROP POLICY IF EXISTS "auth_rw_sections" ON public.sections;
DROP POLICY IF EXISTS "sections_select" ON public.sections;
DROP POLICY IF EXISTS "sections_insert" ON public.sections;
DROP POLICY IF EXISTS "sections_update" ON public.sections;
DROP POLICY IF EXISTS "sections_delete" ON public.sections;

CREATE POLICY "sections_select" ON public.sections FOR SELECT TO authenticated USING (true);
CREATE POLICY "sections_insert" ON public.sections FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "sections_update" ON public.sections FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "sections_delete" ON public.sections FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 3. subjects: Read open; write restricted to admins & exam_controllers
DROP POLICY IF EXISTS "auth_rw_subjects" ON public.subjects;
DROP POLICY IF EXISTS "subjects_select" ON public.subjects;
DROP POLICY IF EXISTS "subjects_insert" ON public.subjects;
DROP POLICY IF EXISTS "subjects_update" ON public.subjects;
DROP POLICY IF EXISTS "subjects_delete" ON public.subjects;

CREATE POLICY "subjects_select" ON public.subjects FOR SELECT TO authenticated USING (true);
CREATE POLICY "subjects_insert" ON public.subjects FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "subjects_update" ON public.subjects FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));
CREATE POLICY "subjects_delete" ON public.subjects FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 4. marks: Revoke write from accountant; allow select, restrict mutations
DROP POLICY IF EXISTS "auth_rw_marks" ON public.marks;
DROP POLICY IF EXISTS "marks_select" ON public.marks;
DROP POLICY IF EXISTS "marks_insert" ON public.marks;
DROP POLICY IF EXISTS "marks_update" ON public.marks;
DROP POLICY IF EXISTS "marks_delete" ON public.marks;

CREATE POLICY "marks_select" ON public.marks FOR SELECT TO authenticated USING (
  public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant') OR
  (public.profile_role() = 'class_teacher' AND EXISTS (
    SELECT 1 FROM students s JOIN class_teacher_assignments cta ON cta.class_id = s.class_id AND cta.section_id = s.section_id
    WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
  ))
);

CREATE POLICY "marks_insert" ON public.marks FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM students s JOIN class_teacher_assignments cta ON cta.class_id = s.class_id AND cta.section_id = s.section_id
      WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
    ))
  );

CREATE POLICY "marks_update" ON public.marks FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM students s JOIN class_teacher_assignments cta ON cta.class_id = s.class_id AND cta.section_id = s.section_id
      WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
    ))
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM students s JOIN class_teacher_assignments cta ON cta.class_id = s.class_id AND cta.section_id = s.section_id
      WHERE s.id = marks.student_id AND cta.user_id = auth.uid()
    ))
  );

CREATE POLICY "marks_delete" ON public.marks FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 5. results & final_results: Revoke write from accountant
DROP POLICY IF EXISTS "auth_rw_results" ON public.results;
DROP POLICY IF EXISTS "results_select" ON public.results;
DROP POLICY IF EXISTS "results_modify" ON public.results;

CREATE POLICY "results_select" ON public.results FOR SELECT TO authenticated USING (true);
CREATE POLICY "results_modify" ON public.results FOR ALL TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

DROP POLICY IF EXISTS "auth_rw_final_results" ON public.final_results;
DROP POLICY IF EXISTS "final_results_select" ON public.final_results;
DROP POLICY IF EXISTS "final_results_modify" ON public.final_results;

CREATE POLICY "final_results_select" ON public.final_results FOR SELECT TO authenticated USING (true);
CREATE POLICY "final_results_modify" ON public.final_results FOR ALL TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 6. attendance_records: Revoke write from accountant
DROP POLICY IF EXISTS "auth_rw_attendance_records" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_select" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_insert" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_update" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_delete" ON public.attendance_records;

CREATE POLICY "attendance_records_select" ON public.attendance_records FOR SELECT TO authenticated USING (true);
CREATE POLICY "attendance_records_insert" ON public.attendance_records FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM class_teacher_assignments cta WHERE cta.user_id = auth.uid() AND cta.class_id = attendance_records.class_id AND cta.section_id = attendance_records.section_id
    ))
  );
CREATE POLICY "attendance_records_update" ON public.attendance_records FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM class_teacher_assignments cta WHERE cta.user_id = auth.uid() AND cta.class_id = attendance_records.class_id AND cta.section_id = attendance_records.section_id
    ))
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin') OR
    (public.profile_role() = 'class_teacher' AND EXISTS (
      SELECT 1 FROM class_teacher_assignments cta WHERE cta.user_id = auth.uid() AND cta.class_id = attendance_records.class_id AND cta.section_id = attendance_records.section_id
    ))
  );
CREATE POLICY "attendance_records_delete" ON public.attendance_records FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

-- Restore archived_students table
-- The cleanup migration 20260115000000_schema_cleanup_and_consolidation.sql dropped this table
-- assuming it was unused, but perform_yearly_promotion() and undo_yearly_promotion() still
-- INSERT/DELETE on it, so yearly promotion cannot archive or undo. This migration re-creates the
-- table exactly as in 20260101000000_initial_schema.sql (table, index, RLS and policies) and is
-- safe to run more than once.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS archived_students (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  original_student_id UUID,
  student_id_text TEXT,
  class_name TEXT NOT NULL,
  section_name TEXT NOT NULL,
  roll TEXT NOT NULL,
  name TEXT NOT NULL,
  gender TEXT DEFAULT '',
  father_name TEXT DEFAULT '',
  mother_name TEXT DEFAULT '',
  date_of_birth TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  blood_group TEXT DEFAULT '',
  group_name TEXT,
  final_total_marks NUMERIC DEFAULT 0,
  final_total_full_marks NUMERIC DEFAULT 0,
  final_gpa NUMERIC DEFAULT 0,
  final_grade TEXT DEFAULT '',
  final_position INTEGER,
  marks_snapshot JSONB DEFAULT '[]'::jsonb,
  old_class_id UUID,
  old_section_id UUID,
  archived_year TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_archived_students_year ON archived_students(archived_year);

ALTER TABLE archived_students ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "archived_students_select" ON archived_students;
CREATE POLICY "archived_students_select" ON archived_students FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "archived_students_modify" ON archived_students;
CREATE POLICY "archived_students_modify" ON archived_students FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "archived_students_update" ON archived_students;
CREATE POLICY "archived_students_update" ON archived_students FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

DROP POLICY IF EXISTS "archived_students_delete" ON archived_students;
CREATE POLICY "archived_students_delete" ON archived_students FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

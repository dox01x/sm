-- ==============================================================================
-- MIGRATION: 20261224000001_master_erp_upgrade_schema.sql
-- DESCRIPTION: Strictly additive schema upgrade adding Dynamic RBAC, Activity
--   Log columns, Academic Sessions, Designations, Optional Subjects (single 4th
--   subject guard), Academic Calendar, Admin Messages Oversight, Hybrid
--   Attendance (Biometric ZKTeco + Staff Attendance + Unified Leave), Teacher
--   Subject Assignments, Exam Types, Exam Attendance, Result Remarks & Rules,
--   Combine Marks, Certificate Snapshots & Clearance Checklists, Independent
--   Courses, Fee Types/Assignments/Discounts/Dues, Payroll Cancel-Only,
--   Accounting Categories, Wallet Transfers, and Integration Settings.
--   Zero breaking changes to live data or existing RPC signatures.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. DYNAMIC RBAC & ACTIVITY LOG (Module 15)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.rbac_roles (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.rbac_roles (slug, name, description, is_system, is_locked) VALUES
  ('super_admin', 'Super Admin', 'Full institutional ownership and system administration.', TRUE, TRUE),
  ('admin', 'Admin', 'Institutional operations administrator.', TRUE, TRUE),
  ('exam_controller', 'Exam Controller', 'Examinations, marks, results, and academic reports.', TRUE, FALSE),
  ('accountant', 'Accountant', 'Fees, payroll, ledger, daily cash closing, and financial reports.', TRUE, FALSE),
  ('class_teacher', 'Class Teacher', 'Assigned classes, attendance, students, and marks entry.', TRUE, FALSE),
  ('pending', 'Pending Approval', 'Awaiting administrator role assignment.', TRUE, TRUE)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.rbac_role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_slug TEXT NOT NULL REFERENCES public.rbac_roles(slug) ON DELETE CASCADE ON UPDATE CASCADE,
  module_key TEXT NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT FALSE,
  can_add BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(role_slug, module_key)
);

-- Seed canonical CRUD permissions matching src/lib/rbac/permissions-map.ts
INSERT INTO public.rbac_role_permissions (role_slug, module_key, can_view, can_add, can_edit, can_delete) VALUES
  -- super_admin (full)
  ('super_admin','dashboard',true,true,true,true),('super_admin','calendar',true,true,true,true),
  ('super_admin','messages',true,true,true,true),('super_admin','notices',true,true,true,true),
  ('super_admin','students',true,true,true,true),('super_admin','attendance',true,true,true,true),
  ('super_admin','classes',true,true,true,true),('super_admin','subjects',true,true,true,true),
  ('super_admin','teachers',true,true,true,true),('super_admin','routine',true,true,true,true),
  ('super_admin','exams',true,true,true,true),('super_admin','marks',true,true,true,true),
  ('super_admin','results',true,true,true,true),('super_admin','exam_schedule',true,true,true,true),
  ('super_admin','certificates',true,true,true,true),('super_admin','courses',true,true,true,true),
  ('super_admin','finance',true,true,true,true),('super_admin','tuition',true,true,true,true),
  ('super_admin','payroll',true,true,true,true),('super_admin','reports',true,true,true,true),
  ('super_admin','staff',true,true,true,true),('super_admin','teacher_shift',true,true,true,true),
  ('super_admin','promotion',true,true,true,true),('super_admin','settings',true,true,true,true),
  ('super_admin','users',true,true,true,true),('super_admin','roles',true,true,true,true),
  ('super_admin','activity_log',true,true,true,true),
  -- admin (full except user/role deletion)
  ('admin','dashboard',true,true,true,true),('admin','calendar',true,true,true,true),
  ('admin','messages',true,true,true,true),('admin','notices',true,true,true,true),
  ('admin','students',true,true,true,true),('admin','attendance',true,true,true,true),
  ('admin','classes',true,true,true,true),('admin','subjects',true,true,true,true),
  ('admin','teachers',true,true,true,true),('admin','routine',true,true,true,true),
  ('admin','exams',true,true,true,true),('admin','marks',true,true,true,true),
  ('admin','results',true,true,true,true),('admin','exam_schedule',true,true,true,true),
  ('admin','certificates',true,true,true,true),('admin','courses',true,true,true,true),
  ('admin','finance',true,true,true,true),('admin','tuition',true,true,true,true),
  ('admin','payroll',true,true,true,true),('admin','reports',true,true,true,true),
  ('admin','staff',true,true,true,true),('admin','teacher_shift',true,true,true,true),
  ('admin','promotion',true,true,true,true),('admin','settings',true,true,true,false),
  ('admin','users',false,false,false,false),('admin','roles',true,false,false,false),
  ('admin','activity_log',true,false,false,false),
  -- exam_controller
  ('exam_controller','dashboard',true,false,false,false),('exam_controller','calendar',true,false,false,false),
  ('exam_controller','notices',true,false,false,false),('exam_controller','classes',true,false,false,false),
  ('exam_controller','subjects',true,true,true,false),('exam_controller','exams',true,true,true,true),
  ('exam_controller','marks',true,true,true,false),('exam_controller','results',true,true,true,false),
  ('exam_controller','exam_schedule',true,true,true,false),('exam_controller','reports',true,false,false,false),
  ('exam_controller','certificates',true,false,false,false),
  -- accountant
  ('accountant','dashboard',true,false,false,false),('accountant','calendar',true,false,false,false),
  ('accountant','notices',true,false,false,false),('accountant','finance',true,true,true,false),
  ('accountant','tuition',true,true,true,false),('accountant','payroll',true,true,true,false),
  ('accountant','reports',true,false,false,false),
  -- class_teacher
  ('class_teacher','dashboard',true,false,false,false),('class_teacher','calendar',true,false,false,false),
  ('class_teacher','messages',true,true,false,false),('class_teacher','notices',true,false,false,false),
  ('class_teacher','students',true,false,true,false),('class_teacher','attendance',true,true,true,false),
  ('class_teacher','marks',true,true,true,false)
ON CONFLICT (role_slug, module_key) DO NOTHING;

-- Update profiles to reference dynamic rbac_roles (preserving all existing role values)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'profiles') THEN
    ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
    INSERT INTO public.rbac_roles (slug, name, description, is_system, is_locked)
    SELECT DISTINCT p.role, INITCAP(REPLACE(p.role, '_', ' ')), 'Migrated role', FALSE, FALSE
    FROM public.profiles p
    WHERE p.role IS NOT NULL
    ON CONFLICT (slug) DO NOTHING;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.table_constraints
      WHERE table_schema = 'public' AND table_name = 'profiles' AND constraint_name = 'profiles_role_fkey'
    ) THEN
      ALTER TABLE public.profiles
        ADD CONSTRAINT profiles_role_fkey FOREIGN KEY (role) REFERENCES public.rbac_roles(slug) ON UPDATE CASCADE;
    END IF;
  END IF;
END $$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS mobile TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deactivated_by UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'profiles' AND constraint_name = 'profiles_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_status_check CHECK (status IN ('active', 'inactive'));
  END IF;
END $$;

-- Extend security_audit_logs for rich Activity Log UI
ALTER TABLE public.security_audit_logs
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS module TEXT,
  ADD COLUMN IF NOT EXISTS summary TEXT;

CREATE INDEX IF NOT EXISTS idx_security_audit_logs_module_created
  ON public.security_audit_logs (module, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_audit_logs_actor_created
  ON public.security_audit_logs (actor_id, created_at DESC);

-- ==============================================================================
-- 2. ACADEMIC SESSIONS, DESIGNATIONS, CLASSES, STUDENTS, OPTIONAL SUBJECTS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.academic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  start_date DATE,
  end_date DATE,
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_academic_sessions_current
  ON public.academic_sessions (is_current) WHERE is_current = TRUE;

INSERT INTO public.academic_sessions (name, start_date, end_date, is_current, status)
VALUES (EXTRACT(YEAR FROM NOW())::INT::TEXT, make_date(EXTRACT(YEAR FROM NOW())::INT, 1, 1), make_date(EXTRACT(YEAR FROM NOW())::INT, 12, 31), TRUE, 'active')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.designations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'teaching' CHECK (category IN ('teaching', 'staff', 'administration')),
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.designations (name, category, sort_order) VALUES
  ('Principal', 'administration', 1),
  ('Vice Principal', 'administration', 2),
  ('Senior Teacher', 'teaching', 3),
  ('Assistant Teacher', 'teaching', 4),
  ('Hifz Teacher', 'teaching', 5),
  ('Accountant', 'staff', 6),
  ('Office Assistant', 'staff', 7),
  ('Security Guard', 'staff', 8)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS class_teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shift TEXT DEFAULT 'Morning',
  ADD COLUMN IF NOT EXISTS shift_time TEXT,
  ADD COLUMN IF NOT EXISTS medium TEXT DEFAULT 'English',
  ADD COLUMN IF NOT EXISTS result_mode TEXT NOT NULL DEFAULT 'gpa';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'classes' AND constraint_name = 'classes_result_mode_check'
  ) THEN
    ALTER TABLE public.classes
      ADD CONSTRAINT classes_result_mode_check CHECK (result_mode IN ('gpa', 'marks_only'));
  END IF;
END $$;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS fees_start_month INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS enrolled_in_academic BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS biometric_user_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'students' AND constraint_name = 'students_status_check'
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_status_check CHECK (status IN ('active', 'inactive', 'transferred', 'graduated'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'students' AND constraint_name = 'students_fees_start_month_check'
  ) THEN
    ALTER TABLE public.students
      ADD CONSTRAINT students_fees_start_month_check CHECK (fees_start_month BETWEEN 1 AND 12);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_students_biometric_user_id
  ON public.students (biometric_user_id) WHERE biometric_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.student_optional_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  is_fourth_subject BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(student_id, subject_id, academic_year)
);

-- Strictly enforce at most ONE 4th subject per student per academic session
CREATE UNIQUE INDEX IF NOT EXISTS uq_student_single_fourth_subject
  ON public.student_optional_subjects (student_id, academic_year)
  WHERE is_fourth_subject = TRUE;

-- ==============================================================================
-- 3. ACADEMIC CALENDAR & ADMIN MESSAGES OVERSIGHT (Module 2)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.academic_calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Holiday', 'Exam', 'Event', 'Program', 'Meeting', 'Result', 'Other')),
  visibility TEXT NOT NULL DEFAULT 'Everyone' CHECK (visibility IN ('Everyone', 'Teachers', 'Students and guardians')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_all_day BOOLEAN NOT NULL DEFAULT TRUE,
  start_time TIME,
  end_time TIME,
  color TEXT NOT NULL DEFAULT '#3B49DF',
  description TEXT,
  auto_publish_notice BOOLEAN NOT NULL DEFAULT FALSE,
  linked_notice_id UUID REFERENCES public.notices(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_dates
  ON public.academic_calendar_events (start_date, end_date);

CREATE TABLE IF NOT EXISTS public.message_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject TEXT NOT NULL,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE SET NULL,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  unread_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.thread_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.message_threads(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('teacher', 'guardian', 'student', 'admin')),
  sender_name TEXT NOT NULL,
  sender_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_thread_messages_thread_created
  ON public.thread_messages (thread_id, created_at ASC);

-- ==============================================================================
-- 4. HYBRID ATTENDANCE, BIOMETRIC, UNIFIED LEAVE & TEACHER SUBJECT MAP (Modules 4 & 5)
-- ==============================================================================
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.attendance_records'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.attendance_records DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.attendance_records
    ADD CONSTRAINT attendance_records_status_check CHECK (status IN ('P', 'A', 'L', 'LV'));
END $$;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS locked_by_leave_id UUID REFERENCES public.leave_requests(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS check_in_time TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_out_time TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.staff_attendance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  person_type TEXT NOT NULL CHECK (person_type IN ('teacher', 'staff')),
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES public.staffs(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('P', 'A', 'L', 'LV')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'biometric', 'leave')),
  check_in_time TIMESTAMPTZ,
  check_out_time TIMESTAMPTZ,
  locked_by_leave_id UUID REFERENCES public.leave_requests(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_att_teacher_date
  ON public.staff_attendance_records (teacher_id, att_date) WHERE teacher_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_att_staff_date
  ON public.staff_attendance_records (staff_id, att_date) WHERE staff_id IS NOT NULL;

-- Extend leave_requests for students, teachers, and staff + cancel-only
ALTER TABLE public.leave_requests ALTER COLUMN teacher_id DROP NOT NULL;
ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS person_type TEXT NOT NULL DEFAULT 'teacher',
  ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS staff_id UUID REFERENCES public.staffs(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS days_count INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.leave_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.leave_requests DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.leave_requests
    ADD CONSTRAINT leave_requests_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'));
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_schema = 'public' AND table_name = 'leave_requests' AND constraint_name = 'leave_requests_person_type_check'
  ) THEN
    ALTER TABLE public.leave_requests
      ADD CONSTRAINT leave_requests_person_type_check CHECK (person_type IN ('student', 'teacher', 'staff'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.biometric_device_mappings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_sn TEXT NOT NULL DEFAULT 'DEFAULT',
  device_user_id TEXT NOT NULL,
  person_type TEXT NOT NULL CHECK (person_type IN ('student', 'teacher', 'staff')),
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  teacher_id UUID REFERENCES public.teachers(id) ON DELETE CASCADE,
  staff_id UUID REFERENCES public.staffs(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(device_sn, device_user_id)
);

CREATE TABLE IF NOT EXISTS public.biometric_punch_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_sn TEXT NOT NULL DEFAULT 'DEFAULT',
  device_user_id TEXT NOT NULL,
  punch_time TIMESTAMPTZ NOT NULL,
  punch_type TEXT DEFAULT 'check_in',
  raw_payload TEXT,
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  ignored_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_biometric_punch_logs_time
  ON public.biometric_punch_logs (punch_time DESC);

CREATE TABLE IF NOT EXISTS public.teacher_subject_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.sections(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(teacher_id, class_id, section_id, subject_id, academic_year)
);

-- ==============================================================================
-- 5. EXAMS, RESULT RULES, REMARKS, COMBINE MARKS & CERTIFICATES (Modules 6, 7 & 8)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.exam_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL UNIQUE,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.exam_types (name, code, sort_order) VALUES
  ('1st MCT', '1st_mct', 1),
  ('1st Term', '1st_term', 2),
  ('2nd MCT', '2nd_mct', 3),
  ('2nd Term', '2nd_term', 4),
  ('Final Exam', 'final_exam', 5)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.exam_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  exam_date DATE,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'expelled')),
  marked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(exam_id, subject_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.result_remarks_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label TEXT NOT NULL UNIQUE,
  min_percentage NUMERIC(5,2) NOT NULL,
  max_percentage NUMERIC(5,2) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.result_remarks_rules (label, min_percentage, max_percentage, sort_order) VALUES
  ('Mumtaz', 80.00, 100.00, 1),
  ('Jayyid Jiddan', 70.00, 79.99, 2),
  ('Jayyid', 60.00, 69.99, 3),
  ('Maqbul', 33.00, 59.99, 4),
  ('Rasib', 0.00, 32.99, 5)
ON CONFLICT (label) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.result_rule_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  apply_fourth_subject_rule BOOLEAN NOT NULL DEFAULT TRUE,
  fourth_subject_gp_deduction NUMERIC(3,2) NOT NULL DEFAULT 2.00,
  cap_gpa_at_five BOOLEAN NOT NULL DEFAULT TRUE,
  fourth_subject_fail_affects_overall BOOLEAN NOT NULL DEFAULT FALSE,
  count_fourth_subject_in_merit BOOLEAN NOT NULL DEFAULT TRUE,
  admit_card_rules JSONB NOT NULL DEFAULT '["Bring this admit card to the examination hall daily.","Arrive at least 15 minutes before the scheduled exam time.","Electronic devices and calculators are strictly prohibited unless permitted."]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.result_rule_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.exam_mark_combinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  source_exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  carry_percent NUMERIC(5,2) NOT NULL CHECK (carry_percent > 0 AND carry_percent <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(target_exam_id, source_exam_id),
  CHECK (target_exam_id <> source_exam_id)
);

-- Extend issued_certificates for all 5 registers + immutable snapshot + clearance checklist
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.issued_certificates'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%certificate_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.issued_certificates DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.issued_certificates
    ADD CONSTRAINT issued_certificates_type_check
    CHECK (certificate_type IN ('TC', 'TESTIMONIAL', 'MERIT', 'CHARACTER', 'MIGRATION', 'CLEARANCE', 'ADMIT', 'MARKSHEET'));
END $$;

ALTER TABLE public.issued_certificates
  ADD COLUMN IF NOT EXISTS snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS clearance_checklist JSONB,
  ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en';

-- ==============================================================================
-- 6. INDEPENDENT COURSE MODULE (Module 10)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT UNIQUE,
  description TEXT,
  admission_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  monthly_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_teachers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
  UNIQUE(course_id, teacher_id)
);

CREATE TABLE IF NOT EXISTS public.course_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  fees_start_month INT NOT NULL DEFAULT 1 CHECK (fees_start_month BETWEEN 1 AND 12),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'dropped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(course_id, student_id)
);

CREATE TABLE IF NOT EXISTS public.course_fee_dues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enrollment_id UUID NOT NULL REFERENCES public.course_enrollments(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_kind TEXT NOT NULL CHECK (fee_kind IN ('admission', 'monthly')),
  month INT,
  year INT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'partial', 'paid', 'cancelled')),
  payment_id UUID REFERENCES public.tuition_payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_course_fee_due_period
  ON public.course_fee_dues (enrollment_id, fee_kind, year, COALESCE(month, 0));

CREATE TABLE IF NOT EXISTS public.course_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  att_date DATE NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('P', 'A', 'L', 'LV')),
  marked_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(course_id, student_id, att_date)
);

CREATE TABLE IF NOT EXISTS public.course_exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  exam_date DATE,
  full_marks NUMERIC(8,2) NOT NULL DEFAULT 100,
  pass_marks NUMERIC(8,2) NOT NULL DEFAULT 33,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_exam_marks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_exam_id UUID NOT NULL REFERENCES public.course_exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  obtained_marks NUMERIC(8,2) NOT NULL DEFAULT 0,
  remark TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(course_exam_id, student_id)
);

-- ==============================================================================
-- 7. FEES, DISCOUNTS, PAYROLL CANCEL-ONLY, WALLETS & INTEGRATIONS (Modules 11–14)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.fee_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('yearly', 'monthly', 'one_time')),
  who_pays TEXT NOT NULL DEFAULT 'All Students',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.fee_types (code, name, frequency, who_pays, sort_order) VALUES
  ('tuition', 'Monthly Tuition', 'monthly', 'All Students', 1),
  ('admission', 'Admission Fee', 'one_time', 'New Students', 2),
  ('session', 'Session Fee', 'yearly', 'All Students', 3),
  ('mct_exam', 'MCT Exam Fee', 'one_time', 'All Students', 4),
  ('semester_exam', 'Semester Exam Fee', 'one_time', 'All Students', 5),
  ('hostel', 'Hostel / Boarding Fee', 'monthly', 'Residential Students', 6),
  ('transport', 'Transport Fee', 'monthly', 'Transport Students', 7),
  ('id_card', 'ID Card Fee', 'one_time', 'All Students', 8)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.fee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_type_id UUID NOT NULL REFERENCES public.fee_types(id) ON DELETE CASCADE,
  academic_year TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('class', 'student')),
  class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_fee_discounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  fee_type_code TEXT NOT NULL DEFAULT 'all',
  academic_year TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('fixed', 'percentage')),
  discount_value NUMERIC(12,2) NOT NULL CHECK (discount_value > 0),
  reason TEXT NOT NULL,
  given_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  given_by_name TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.student_fee_dues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id UUID REFERENCES public.classes(id) ON DELETE SET NULL,
  fee_type_code TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  month INT,
  year INT NOT NULL,
  gross_amount NUMERIC(12,2) NOT NULL,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_amount NUMERIC(12,2) NOT NULL,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'partial', 'paid', 'cancelled')),
  receipt_id UUID REFERENCES public.tuition_payments(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_fee_due_period
  ON public.student_fee_dues (student_id, fee_type_code, year, COALESCE(month, 0));

-- Widen payment_method CHECK on finance tables (preserving 'mobile_banking' legacy rows)
DO $$
DECLARE
  v_tbl TEXT;
  v_con RECORD;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['tuition_payments','income_entries','expense_entries','salary_payments','staff_salary_payments'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = v_tbl) THEN
      FOR v_con IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = format('public.%I', v_tbl)::regclass
          AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%payment_method%'
      LOOP
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', v_tbl, v_con.conname);
      END LOOP;
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (payment_method IN (''cash'',''bkash'',''nagad'',''bank'',''mobile_banking'',''other''))',
        v_tbl, v_tbl || '_payment_method_check'
      );
    END IF;
  END LOOP;
END $$;

-- Extend salary_payments and staff_salary_payments for cancel-only & bonus
ALTER TABLE public.salary_payments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bonus NUMERIC(12,2) NOT NULL DEFAULT 0;

ALTER TABLE public.staff_salary_payments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'paid',
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bonus NUMERIC(12,2) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.accounting_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  name TEXT NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(kind, name)
);

INSERT INTO public.accounting_categories (kind, name, is_system) VALUES
  ('income', 'Tuition Fee', TRUE),
  ('income', 'Admission Fee', TRUE),
  ('income', 'Donation & Grant', FALSE),
  ('income', 'Book & Uniform Sales', FALSE),
  ('income', 'Other Income', FALSE),
  ('expense', 'Salary & Payroll', TRUE),
  ('expense', 'Electricity & Utilities', FALSE),
  ('expense', 'Rent & Maintenance', FALSE),
  ('expense', 'Printing & Stationery', FALSE),
  ('expense', 'Events & Hospitality', FALSE),
  ('expense', 'Other Expense', FALSE)
ON CONFLICT (kind, name) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.wallet_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_wallet TEXT NOT NULL CHECK (from_wallet IN ('cash', 'bkash', 'nagad', 'bank', 'other')),
  to_wallet TEXT NOT NULL CHECK (to_wallet IN ('cash', 'bkash', 'nagad', 'bank', 'other')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  transfer_date DATE NOT NULL DEFAULT CURRENT_DATE,
  reference TEXT,
  note TEXT,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_wallet <> to_wallet)
);

CREATE TABLE IF NOT EXISTS public.integration_settings (
  key TEXT PRIMARY KEY,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.integration_settings (key, config) VALUES
  ('biometric', '{"enabled":false,"device_token":"","late_threshold_minutes":15,"absent_cutoff_time":"10:30","debounce_minutes":5,"shift_start_time":"08:00","entry_sms_enabled":false,"exit_sms_enabled":false,"entry_sms_template":"{student_name} checked in at {time}.","exit_sms_template":"{student_name} checked out at {time}."}'::jsonb),
  ('sms', '{"provider":"bulksmsbd","api_key":"","sender_id":"BMM","send_url":"http://bulksmsbd.net/api/smsapi","balance_url":"http://bulksmsbd.net/api/getBalanceApi","enabled":false}'::jsonb),
  ('smtp', '{"host":"","port":587,"user":"","from_email":"","from_name":"","secure":false}'::jsonb),
  ('payment_gateways', '{"bkash":{"active":false,"sandbox":true,"app_key":"","app_secret":"","username":"","password":""},"sslcommerz":{"active":false,"sandbox":true,"store_id":"","store_password":""}}'::jsonb),
  ('id_card_themes', '{"student":{"primary":"#3B49DF","accent":"#e0e7ff","header_style":"solid"},"teacher":{"primary":"#0f172a","accent":"#3B49DF","header_style":"solid"}}'::jsonb),
  ('storage', '{"limit_mb":1024,"used_mb":0}'::jsonb)
ON CONFLICT (key) DO NOTHING;

COMMIT;

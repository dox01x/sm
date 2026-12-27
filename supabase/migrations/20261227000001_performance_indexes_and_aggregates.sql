-- ==============================================================================
-- Performance Audit Migration: Missing Hot Indexes, Safe Cleanup & ANALYZE
-- ==============================================================================
-- Adds focused composite B-tree indexes matching hot queries across /dashboard,
-- /students, /finance, /portal, /api/search, and /api/notifications/alerts,
-- ensures superseding indexes exist before dropping redundant duplicates, and
-- refreshes planner statistics via ANALYZE.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Ensure superseding B-tree indexes exist on core high-traffic tables
CREATE INDEX IF NOT EXISTS idx_attendance_student_date_desc
  ON public.attendance_records (student_id, att_date DESC);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_payment_date_status
  ON public.tuition_payments (payment_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_student_year_month_status
  ON public.tuition_payments (student_id, year, month, status);

CREATE INDEX IF NOT EXISTS idx_class_routines_class_day_start_time
  ON public.class_routines (class_id, day_of_week, start_time);

-- 2. Payroll date-range scans (/dashboard & /api/finance/daily-closing)
CREATE INDEX IF NOT EXISTS idx_salary_payments_payment_date
  ON public.salary_payments (payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_salary_payments_payment_date
  ON public.staff_salary_payments (payment_date DESC);

-- 3. Students directory, status filtering, and recent admissions feed
CREATE INDEX IF NOT EXISTS idx_students_created_at_desc
  ON public.students (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_students_status_class_section
  ON public.students (status, class_id, section_id);

-- 4. Targeted trigram indexes for long-string ILIKE '%q%' search on students
--    (Skip short 1-2 char roll numbers and tiny teachers/staffs/notices tables
--     where GIN indexes add write/RAM overhead without improving plans.)
CREATE INDEX IF NOT EXISTS idx_students_student_id_trgm
  ON public.students USING gin (student_id gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_students_phone_trgm
  ON public.students USING gin (phone gin_trgm_ops);

-- 5. Exam schedules (upcoming exams on /dashboard & per-class schedule on /portal)
CREATE INDEX IF NOT EXISTS idx_exam_schedules_date_start
  ON public.exam_schedules (exam_date, start_time);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_class_date_start
  ON public.exam_schedules (class_id, exam_date, start_time);

-- 6. Published notices ordered by created_at DESC (DashboardLayout & /dashboard)
CREATE INDEX IF NOT EXISTS idx_notices_published_created_desc
  ON public.notices (is_published, created_at DESC);

-- 7. Payment refunds period scan (/dashboard)
CREATE INDEX IF NOT EXISTS idx_payment_refunds_created_desc
  ON public.payment_refunds (created_at DESC);

-- 8. Fee structure active tuition lookups (/finance & overdue)
CREATE INDEX IF NOT EXISTS idx_fee_structure_active_type_year
  ON public.fee_structure (is_active, fee_type, academic_year);

-- 9. Leave requests pending queue (/dashboard & /api/notifications/alerts)
CREATE INDEX IF NOT EXISTS idx_leave_requests_status_created_desc
  ON public.leave_requests (status, created_at DESC);

-- 10. Portal & academic lookups
CREATE INDEX IF NOT EXISTS idx_results_student_exam_created_desc
  ON public.results (student_id, exam_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exams_published_created_desc
  ON public.exams (is_published, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_issued_certificates_type_issued_desc
  ON public.issued_certificates (certificate_type, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_calendar_events_visibility_start
  ON public.academic_calendar_events (visibility, start_date);

-- 11. Safely drop exact duplicate / shadowed prefix indexes ONLY when their
--     superseding index is verified present.
DO $$
BEGIN
  IF to_regclass('public.idx_attendance_student_date_desc') IS NOT NULL THEN
    DROP INDEX IF EXISTS public.idx_attendance_records_student_date;
  END IF;
  IF to_regclass('public.idx_tuition_payments_payment_date_status') IS NOT NULL THEN
    DROP INDEX IF EXISTS public.idx_tuition_payments_date_status;
  END IF;
  IF to_regclass('public.idx_tuition_payments_student_year_month_status') IS NOT NULL THEN
    DROP INDEX IF EXISTS public.idx_tuition_payments_student_year;
  END IF;
  IF to_regclass('public.idx_class_routines_class_day_start_time') IS NOT NULL THEN
    DROP INDEX IF EXISTS public.idx_class_routines_class_day;
  END IF;
END $$;

-- 12. Refresh Postgres planner statistics immediately so optimal index plans are chosen
ANALYZE public.students;
ANALYZE public.tuition_payments;
ANALYZE public.attendance_records;
ANALYZE public.class_routines;
ANALYZE public.salary_payments;
ANALYZE public.staff_salary_payments;
ANALYZE public.exam_schedules;
ANALYZE public.notices;
ANALYZE public.payment_refunds;
ANALYZE public.fee_structure;
ANALYZE public.leave_requests;
ANALYZE public.results;
ANALYZE public.exams;
ANALYZE public.issued_certificates;
ANALYZE public.academic_calendar_events;

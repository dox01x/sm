-- ==============================================================================
-- Performance Index Repair & Planner Statistics Refresh
-- ==============================================================================
-- Safe follow-up migration for databases that already executed the initial
-- version of 20261227000001_performance_indexes_and_aggregates.sql:
--   1. Drops counterproductive / unused GIN trigram indexes on short/small tables
--      that add write and shared_buffers overhead without helping query plans.
--   2. Guarantees that the 4 core superseding B-tree indexes exist in case any
--      earlier migration was partially applied before duplicates were dropped.
--   3. Runs ANALYZE on all hot ERP tables so Postgres refreshes query planner
--      statistics immediately.

-- 1. Drop counterproductive / unused GIN trigram indexes
DROP INDEX IF EXISTS public.idx_students_roll_trgm;
DROP INDEX IF EXISTS public.idx_teachers_name_trgm;
DROP INDEX IF EXISTS public.idx_staffs_name_trgm;
DROP INDEX IF EXISTS public.idx_notices_title_trgm;

-- 2. Guarantee core superseding B-tree indexes exist
CREATE INDEX IF NOT EXISTS idx_attendance_student_date_desc
  ON public.attendance_records (student_id, att_date DESC);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_payment_date_status
  ON public.tuition_payments (payment_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_student_year_month_status
  ON public.tuition_payments (student_id, year, month, status);

CREATE INDEX IF NOT EXISTS idx_class_routines_class_day_start_time
  ON public.class_routines (class_id, day_of_week, start_time);

-- 3. Refresh Postgres query planner statistics across all hot tables
ANALYZE public.students;
ANALYZE public.classes;
ANALYZE public.sections;
ANALYZE public.subjects;
ANALYZE public.tuition_payments;
ANALYZE public.payment_orders;
ANALYZE public.payment_refunds;
ANALYZE public.income_entries;
ANALYZE public.expense_entries;
ANALYZE public.salary_payments;
ANALYZE public.staff_salary_payments;
ANALYZE public.fee_structure;
ANALYZE public.attendance_records;
ANALYZE public.marks;
ANALYZE public.results;
ANALYZE public.exams;
ANALYZE public.exam_schedules;
ANALYZE public.exam_subject_config;
ANALYZE public.class_routines;
ANALYZE public.notices;
ANALYZE public.leave_requests;
ANALYZE public.teachers;
ANALYZE public.staffs;
ANALYZE public.issued_certificates;
ANALYZE public.academic_calendar_events;

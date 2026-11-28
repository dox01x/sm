-- ============================================================================
-- Phase 4: Composite Performance Indexes & Finance Summary Aggregate RPC
-- Improves hot query plans across attendance, marks, results, tuition, portal,
-- exams, and reports, and aggregates finance dashboard summary in 1 RPC call.
-- ============================================================================

-- 1. Hot composite indexes (IF NOT EXISTS for safe re-runs)
CREATE INDEX IF NOT EXISTS idx_attendance_records_date_class_section
  ON public.attendance_records (att_date, class_id, section_id, status);

CREATE INDEX IF NOT EXISTS idx_attendance_records_student_date
  ON public.attendance_records (student_id, att_date DESC);

CREATE INDEX IF NOT EXISTS idx_marks_exam_student
  ON public.marks (exam_id, student_id);

DROP INDEX IF EXISTS public.idx_results_exam_class_gpa;
CREATE INDEX IF NOT EXISTS idx_results_exam_gpa
  ON public.results (exam_id, gpa DESC, total_marks DESC);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_date_status
  ON public.tuition_payments (payment_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_student_year
  ON public.tuition_payments (student_id, year);

CREATE INDEX IF NOT EXISTS idx_payment_orders_student_status
  ON public.payment_orders (student_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notices_published_audience_created
  ON public.notices (is_published, audience, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exam_schedules_exam_date
  ON public.exam_schedules (exam_id, exam_date, start_time);

CREATE INDEX IF NOT EXISTS idx_class_routines_class_day
  ON public.class_routines (class_id, day_of_week, start_time);

CREATE INDEX IF NOT EXISTS idx_fee_structure_active_class_year
  ON public.fee_structure (is_active, class_name, academic_year);

-- 2. Single-round-trip aggregate RPC for school & finance summary metrics
CREATE OR REPLACE FUNCTION public.get_finance_overview_summary()
RETURNS TABLE (
  total_revenue numeric,
  total_tuition numeric,
  total_other_income numeric,
  total_expense numeric,
  net_balance numeric,
  total_students bigint,
  total_classes bigint,
  total_exams bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tuition numeric := 0;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_revenue numeric := 0;
BEGIN
  IF COALESCE(auth.role(), '') NOT IN ('service_role', 'authenticated') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance role required';
  END IF;

  SELECT COALESCE(SUM(amount_paid), 0)
    INTO v_tuition
  FROM public.tuition_payments
  WHERE COALESCE(LOWER(status), '') NOT IN ('void', 'refunded')
    AND COALESCE(void_reason, '') = ''
    AND COALESCE(note, '') NOT ILIKE 'VOID%'
    AND COALESCE(note, '') NOT ILIKE 'REFUNDED:%';

  SELECT COALESCE(SUM(amount), 0) INTO v_income FROM public.income_entries;
  SELECT COALESCE(SUM(amount), 0) INTO v_expense FROM public.expense_entries;

  v_revenue := CASE WHEN v_income > 0 THEN v_income ELSE v_tuition END;

  RETURN QUERY
  SELECT
    ROUND(v_revenue, 2),
    ROUND(v_tuition, 2),
    ROUND(GREATEST(0, v_revenue - v_tuition), 2),
    ROUND(v_expense, 2),
    ROUND(v_revenue - v_expense, 2),
    (SELECT COUNT(*) FROM public.students)::bigint,
    (SELECT COUNT(*) FROM public.classes)::bigint,
    (SELECT COUNT(*) FROM public.exams)::bigint;
END;
$$;

REVOKE ALL ON FUNCTION public.get_finance_overview_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_finance_overview_summary() TO authenticated, service_role;

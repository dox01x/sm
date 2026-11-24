-- ==============================================================================
-- MIGRATION: 20261119000003_performance_indexes_and_aggregates.sql
-- DESCRIPTION: Adds composite query indexes across core academic, finance, and
--              certificate tables, and introduces get_finance_summary_stats RPC
--              to avoid PostgREST 1000-row truncation on aggregate queries.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Composite performance indexes
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_students_class_section_roll
  ON public.students (class_id, section_id, roll);

-- Note: public.marks stores (exam_id, subject_id, academic_year, student_id);
-- class_id and section_id reside on students/subjects rather than marks.
CREATE INDEX IF NOT EXISTS idx_marks_exam_subject_year_student
  ON public.marks (exam_id, subject_id, academic_year, student_id);

CREATE INDEX IF NOT EXISTS idx_attendance_class_section_date
  ON public.attendance_records (class_id, section_id, att_date);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_student_year_month_status
  ON public.tuition_payments (student_id, year, month, status);

CREATE INDEX IF NOT EXISTS idx_tuition_payments_payment_date_status
  ON public.tuition_payments (payment_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_income_entries_income_date_desc
  ON public.income_entries (income_date DESC);

CREATE INDEX IF NOT EXISTS idx_expense_entries_expense_date_desc
  ON public.expense_entries (expense_date DESC);

CREATE INDEX IF NOT EXISTS idx_issued_certificates_student_type
  ON public.issued_certificates (student_id, certificate_type);

-- ------------------------------------------------------------------------------
-- 2. Finance summary aggregate RPC (avoids 1000-row PostgREST cap)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_finance_summary_stats(p_year INT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tuition_paid NUMERIC := 0;
  v_tuition_due NUMERIC := 0;
  v_tuition_discount NUMERIC := 0;
  v_tuition_fine NUMERIC := 0;
  v_tuition_count BIGINT := 0;
  v_tuition_void_count BIGINT := 0;
  v_income_total NUMERIC := 0;
  v_income_count BIGINT := 0;
  v_expense_total NUMERIC := 0;
  v_expense_count BIGINT := 0;
  v_teacher_salary_total NUMERIC := 0;
  v_teacher_salary_count BIGINT := 0;
  v_staff_salary_total NUMERIC := 0;
  v_staff_salary_count BIGINT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance access required';
  END IF;

  -- Non-void tuition payments
  SELECT
    COALESCE(SUM(amount_paid), 0),
    COALESCE(SUM(amount_due), 0),
    COALESCE(SUM(COALESCE(discount, 0)), 0),
    COALESCE(SUM(COALESCE(fine, 0)), 0),
    COUNT(*)
  INTO
    v_tuition_paid,
    v_tuition_due,
    v_tuition_discount,
    v_tuition_fine,
    v_tuition_count
  FROM public.tuition_payments
  WHERE COALESCE(status, 'completed') = 'completed'
    AND (p_year IS NULL OR year = p_year);

  -- Void/refunded tuition payment count
  SELECT COUNT(*)
  INTO v_tuition_void_count
  FROM public.tuition_payments
  WHERE COALESCE(status, 'completed') <> 'completed'
    AND (p_year IS NULL OR year = p_year);

  -- Income entries
  SELECT
    COALESCE(SUM(amount), 0),
    COUNT(*)
  INTO v_income_total, v_income_count
  FROM public.income_entries
  WHERE p_year IS NULL
     OR year = p_year
     OR (year IS NULL AND EXTRACT(YEAR FROM income_date)::INT = p_year);

  -- Expense entries
  SELECT
    COALESCE(SUM(amount), 0),
    COUNT(*)
  INTO v_expense_total, v_expense_count
  FROM public.expense_entries
  WHERE p_year IS NULL
     OR year = p_year
     OR (year IS NULL AND EXTRACT(YEAR FROM expense_date)::INT = p_year);

  -- Teacher salary payments
  SELECT
    COALESCE(SUM(COALESCE(net_salary, gross_salary, basic_salary, 0)), 0),
    COUNT(*)
  INTO v_teacher_salary_total, v_teacher_salary_count
  FROM public.salary_payments
  WHERE p_year IS NULL OR year = p_year;

  -- Staff salary payments (guarded in case table is absent)
  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    SELECT
      COALESCE(SUM(COALESCE(net_salary, gross_salary, basic_salary, 0)), 0),
      COUNT(*)
    INTO v_staff_salary_total, v_staff_salary_count
    FROM public.staff_salary_payments
    WHERE p_year IS NULL OR year = p_year;
  END IF;

  RETURN jsonb_build_object(
    'year', p_year,
    'tuition_total_paid', v_tuition_paid,
    'tuition_total_due', v_tuition_due,
    'tuition_total_discount', v_tuition_discount,
    'tuition_total_fine', v_tuition_fine,
    'tuition_count', v_tuition_count,
    'tuition_void_count', v_tuition_void_count,
    'income_total', v_income_total,
    'income_count', v_income_count,
    'expense_total', v_expense_total,
    'expense_count', v_expense_count,
    'teacher_salary_total', v_teacher_salary_total,
    'teacher_salary_count', v_teacher_salary_count,
    'staff_salary_total', v_staff_salary_total,
    'staff_salary_count', v_staff_salary_count,
    'total_salary_paid', v_teacher_salary_total + v_staff_salary_total,
    'total_salary_count', v_teacher_salary_count + v_staff_salary_count,
    'net_balance', v_income_total - v_expense_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_finance_summary_stats(INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_summary_stats(INT) TO authenticated, service_role;

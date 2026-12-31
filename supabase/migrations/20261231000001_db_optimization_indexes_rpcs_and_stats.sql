-- ==============================================================================
-- MIGRATION: 20261231000001_db_optimization_indexes_rpcs_and_stats.sql
-- DESCRIPTION: Zero-data-loss PostgreSQL optimization migration:
--   1. InitPlan caching in profile_role() to avoid per-row auth.uid()
--      re-evaluation across RLS policies, and hardened search_path on helpers.
--   2. Set-based single-pass rewrites for high-traffic RPCs:
--      - get_wallet_balances(): 35 table scans -> 6 single-pass GROUP BY CTEs
--      - get_finance_summary_stats(): single-pass FILTER aggregation & sargable dates
--      - generate_class_dues_atomic(): N+1 student loop -> 1 set-based INSERT..SELECT
--      - reorder_class_rolls_atomic(): 2*N row updates -> 2 validated set-based UPDATEs
--   3. Missing foreign-key, composite, partial, and functional indexes across
--      finance, attendance/biometrics, academics/exams, communications, and
--      residential madrasah modules (excluding PK/composite-shadowed indexes).
--   4. Verified cleanup of strictly duplicate / leftmost-prefix-shadowed indexes
--      (only dropped when a valid, non-partial covering index exists in pg_index).
--   5. Full-schema ANALYZE across all public tables to refresh planner stats.
-- DATA SAFETY: Strictly non-destructive (no table/column drops or row deletes).
--   Zero rows are modified or removed.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- 1. RLS HELPER INITPLAN OPTIMIZATION
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.profile_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = (SELECT auth.uid())
    AND COALESCE(status, 'active') = 'active'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.profile_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.profile_role() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_permission(
  p_module TEXT,
  p_action TEXT DEFAULT 'view'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role TEXT;
  v_row public.rbac_role_permissions%ROWTYPE;
BEGIN
  IF COALESCE(auth.role(), '') = 'service_role' THEN
    RETURN TRUE;
  END IF;

  v_role := public.profile_role();
  IF v_role IS NULL OR v_role = 'pending' THEN
    RETURN FALSE;
  END IF;

  IF v_role = 'super_admin' THEN
    RETURN TRUE;
  END IF;

  IF v_role = 'admin' THEN
    IF p_module IN ('users', 'roles') AND p_action <> 'view' THEN
      RETURN FALSE;
    END IF;
    IF p_module = 'users' THEN
      RETURN FALSE;
    END IF;
    RETURN TRUE;
  END IF;

  SELECT * INTO v_row
  FROM public.rbac_role_permissions
  WHERE role_slug = v_role AND module_key = p_module;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  CASE LOWER(p_action)
    WHEN 'view' THEN RETURN v_row.can_view;
    WHEN 'add' THEN RETURN v_row.can_add;
    WHEN 'edit' THEN RETURN v_row.can_edit;
    WHEN 'delete' THEN RETURN v_row.can_delete;
    ELSE RETURN FALSE;
  END CASE;
END;
$$;

REVOKE ALL ON FUNCTION public.has_permission(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT, TEXT) TO authenticated, service_role;

-- ==============================================================================
-- 2. HIGH-IMPACT SET-BASED RPC OPTIMIZATIONS
-- ==============================================================================

-- 2a. Single-pass get_wallet_balances() (35 table scans -> 6 grouped CTE scans)
CREATE OR REPLACE FUNCTION public.get_wallet_balances()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_wallets_json JSONB;
  v_breakdown_json JSONB;
  v_total_fee_in NUMERIC := 0;
  v_total_other_in NUMERIC := 0;
  v_total_exp_out NUMERIC := 0;
  v_total_sal_out NUMERIC := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT public.has_permission('finance', 'view')
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  WITH wallet_list(ord, wallet) AS (
    VALUES (1, 'cash'), (2, 'bkash'), (3, 'nagad'), (4, 'bank'), (5, 'other')
  ),
  tuition_agg AS (
    SELECT public.normalize_wallet_key(payment_method) AS wallet,
           COALESCE(SUM(amount_paid), 0) AS fee_in
    FROM public.tuition_payments
    WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('void', 'voided', 'refunded')
    GROUP BY 1
  ),
  income_agg AS (
    -- Exclude auto-synced tuition receipts and salary reversals
    SELECT public.normalize_wallet_key(payment_method) AS wallet,
           COALESCE(SUM(amount), 0) AS other_in
    FROM public.income_entries
    WHERE COALESCE(reference_type, '') NOT IN ('tuition_payment', 'tuition', 'salary_reversal', 'staff_salary_reversal')
    GROUP BY 1
  ),
  expense_agg AS (
    -- Exclude auto-synced salary expenses and tuition refund expenses
    SELECT public.normalize_wallet_key(payment_method) AS wallet,
           COALESCE(SUM(amount), 0) AS exp_out
    FROM public.expense_entries
    WHERE COALESCE(reference_type, '') NOT IN ('salary_payment', 'staff_salary_payment', 'salary', 'tuition_payment')
    GROUP BY 1
  ),
  teacher_sal_agg AS (
    SELECT public.normalize_wallet_key(payment_method) AS wallet,
           COALESCE(SUM(net_salary), 0) AS sal_out
    FROM public.salary_payments
    WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided')
    GROUP BY 1
  ),
  staff_sal_agg AS (
    SELECT public.normalize_wallet_key(payment_method) AS wallet,
           COALESCE(SUM(net_salary), 0) AS sal_out
    FROM public.staff_salary_payments
    WHERE LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided')
    GROUP BY 1
  ),
  xfer_agg AS (
    SELECT x.wallet,
           COALESCE(SUM(x.xfer_in), 0) AS xfer_in,
           COALESCE(SUM(x.xfer_out), 0) AS xfer_out
    FROM public.wallet_transfers wt
    CROSS JOIN LATERAL (
      VALUES (wt.to_wallet, wt.amount, 0::NUMERIC),
             (wt.from_wallet, 0::NUMERIC, wt.amount)
    ) AS x(wallet, xfer_in, xfer_out)
    GROUP BY 1
  ),
  combined AS (
    SELECT
      w.ord,
      w.wallet,
      COALESCE(t.fee_in, 0) AS fee_in,
      COALESCE(i.other_in, 0) AS other_in,
      COALESCE(x.xfer_in, 0) AS xfer_in,
      COALESCE(e.exp_out, 0) AS exp_out,
      COALESCE(ts.sal_out, 0) + COALESCE(ss.sal_out, 0) AS sal_out,
      COALESCE(x.xfer_out, 0) AS xfer_out
    FROM wallet_list w
    LEFT JOIN tuition_agg t ON t.wallet = w.wallet
    LEFT JOIN income_agg i ON i.wallet = w.wallet
    LEFT JOIN expense_agg e ON e.wallet = w.wallet
    LEFT JOIN teacher_sal_agg ts ON ts.wallet = w.wallet
    LEFT JOIN staff_sal_agg ss ON ss.wallet = w.wallet
    LEFT JOIN xfer_agg x ON x.wallet = w.wallet
  )
  SELECT
    jsonb_object_agg(
      wallet,
      ROUND(fee_in + other_in + xfer_in - exp_out - sal_out - xfer_out, 2)
    ),
    jsonb_agg(
      jsonb_build_object(
        'wallet', wallet,
        'fee_in', ROUND(fee_in, 2),
        'other_in', ROUND(other_in, 2),
        'transfers_in', ROUND(xfer_in, 2),
        'expense_out', ROUND(exp_out, 2),
        'salary_out', ROUND(sal_out, 2),
        'transfers_out', ROUND(xfer_out, 2),
        'balance', ROUND(fee_in + other_in + xfer_in - exp_out - sal_out - xfer_out, 2)
      )
      ORDER BY ord
    ),
    COALESCE(SUM(fee_in), 0),
    COALESCE(SUM(other_in), 0),
    COALESCE(SUM(exp_out), 0),
    COALESCE(SUM(sal_out), 0)
  INTO
    v_wallets_json,
    v_breakdown_json,
    v_total_fee_in,
    v_total_other_in,
    v_total_exp_out,
    v_total_sal_out
  FROM combined;

  RETURN jsonb_build_object(
    'wallets', COALESCE(v_wallets_json, '{}'::jsonb),
    'breakdown', COALESCE(v_breakdown_json, '[]'::jsonb),
    'totals', jsonb_build_object(
      'fee_in', ROUND(v_total_fee_in, 2),
      'other_in', ROUND(v_total_other_in, 2),
      'expense_out', ROUND(v_total_exp_out, 2),
      'salary_out', ROUND(v_total_sal_out, 2),
      'net_in_hand', ROUND(v_total_fee_in + v_total_other_in - v_total_exp_out - v_total_sal_out, 2)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_wallet_balances() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_wallet_balances() TO authenticated, service_role;

-- 2b. Single-pass get_finance_summary_stats() with sargable date predicates
CREATE OR REPLACE FUNCTION public.get_finance_summary_stats(p_year INT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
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
  v_year_start DATE := CASE WHEN p_year BETWEEN 1900 AND 2999 THEN make_date(p_year, 1, 1) ELSE NULL END;
  v_year_end DATE := CASE WHEN p_year BETWEEN 1900 AND 2999 THEN make_date(p_year + 1, 1, 1) ELSE NULL END;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden: finance access required' USING ERRCODE = '42501';
  END IF;

  -- Single-pass conditional aggregation on tuition_payments
  SELECT
    COALESCE(SUM(amount_paid) FILTER (WHERE COALESCE(status, 'completed') = 'completed'), 0),
    COALESCE(SUM(amount_due) FILTER (WHERE COALESCE(status, 'completed') = 'completed'), 0),
    COALESCE(SUM(COALESCE(discount, 0)) FILTER (WHERE COALESCE(status, 'completed') = 'completed'), 0),
    COALESCE(SUM(COALESCE(fine, 0)) FILTER (WHERE COALESCE(status, 'completed') = 'completed'), 0),
    COUNT(*) FILTER (WHERE COALESCE(status, 'completed') = 'completed'),
    COUNT(*) FILTER (WHERE COALESCE(status, 'completed') <> 'completed')
  INTO
    v_tuition_paid,
    v_tuition_due,
    v_tuition_discount,
    v_tuition_fine,
    v_tuition_count,
    v_tuition_void_count
  FROM public.tuition_payments
  WHERE p_year IS NULL OR year = p_year;

  -- Income entries (sargable date range fallback when year IS NULL)
  SELECT
    COALESCE(SUM(amount), 0),
    COUNT(*)
  INTO v_income_total, v_income_count
  FROM public.income_entries
  WHERE p_year IS NULL
     OR year = p_year
     OR (year IS NULL AND v_year_start IS NOT NULL AND income_date >= v_year_start AND income_date < v_year_end);

  -- Expense entries (sargable date range fallback when year IS NULL)
  SELECT
    COALESCE(SUM(amount), 0),
    COUNT(*)
  INTO v_expense_total, v_expense_count
  FROM public.expense_entries
  WHERE p_year IS NULL
     OR year = p_year
     OR (year IS NULL AND v_year_start IS NOT NULL AND expense_date >= v_year_start AND expense_date < v_year_end);

  -- Teacher salary payments
  SELECT
    COALESCE(SUM(COALESCE(net_salary, gross_salary, basic_salary, 0)), 0),
    COUNT(*)
  INTO v_teacher_salary_total, v_teacher_salary_count
  FROM public.salary_payments
  WHERE (p_year IS NULL OR year = p_year)
    AND LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided');

  -- Staff salary payments (guarded in case table is absent)
  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    SELECT
      COALESCE(SUM(COALESCE(net_salary, gross_salary, basic_salary, 0)), 0),
      COUNT(*)
    INTO v_staff_salary_total, v_staff_salary_count
    FROM public.staff_salary_payments
    WHERE (p_year IS NULL OR year = p_year)
      AND LOWER(COALESCE(status, 'paid')) NOT IN ('cancelled', 'void', 'voided');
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

-- 2c. Set-based generate_class_dues_atomic() (eliminates per-student N+1 loop)
CREATE OR REPLACE FUNCTION public.generate_class_dues_atomic(
  p_class_id UUID,
  p_academic_year TEXT,
  p_month INT,
  p_year INT,
  p_fee_type_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_class_name TEXT;
  v_fee_code TEXT := LOWER(TRIM(COALESCE(p_fee_type_code, '')));
  v_base_amount NUMERIC(12,2);
  v_total_active INT := 0;
  v_created INT := 0;
  v_skipped INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT public.has_permission('tuition', 'add')
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin', 'accountant') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT name INTO v_class_name FROM public.classes WHERE id = p_class_id;
  IF v_class_name IS NULL THEN
    RAISE EXCEPTION 'Class not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT amount INTO v_base_amount
  FROM public.fee_structure
  WHERE LOWER(TRIM(class_name)) = LOWER(TRIM(v_class_name))
    AND LOWER(TRIM(fee_type)) = v_fee_code
    AND academic_year = p_academic_year
    AND is_active = TRUE
  LIMIT 1;

  IF v_base_amount IS NULL OR v_base_amount <= 0 THEN
    RAISE EXCEPTION 'No active fee structure found for % / % in %.', v_class_name, p_fee_type_code, p_academic_year
      USING ERRCODE = '22023';
  END IF;

  SELECT COUNT(*) INTO v_total_active
  FROM public.students
  WHERE class_id = p_class_id
    AND COALESCE(status, 'active') = 'active';

  WITH eligible_students AS (
    SELECT s.id AS student_id
    FROM public.students s
    WHERE s.class_id = p_class_id
      AND COALESCE(s.status, 'active') = 'active'
      AND (p_month IS NULL OR p_month >= COALESCE(s.fees_start_month, 1))
  ),
  computed AS (
    SELECT
      es.student_id,
      CASE
        WHEN d.discount_type = 'percentage' THEN ROUND(v_base_amount * LEAST(100, d.discount_value) / 100.0, 2)
        WHEN d.discount_type = 'fixed' THEN LEAST(v_base_amount, ROUND(d.discount_value, 2))
        ELSE 0::NUMERIC(12,2)
      END AS discount_amt
    FROM eligible_students es
    LEFT JOIN LATERAL (
      SELECT sfd.discount_type, sfd.discount_value
      FROM public.student_fee_discounts sfd
      WHERE sfd.student_id = es.student_id
        AND sfd.academic_year = p_academic_year
        AND sfd.status = 'active'
        AND (LOWER(TRIM(sfd.fee_type_code)) = 'all' OR LOWER(TRIM(sfd.fee_type_code)) = v_fee_code)
      ORDER BY sfd.created_at DESC, sfd.id DESC
      LIMIT 1
    ) d ON TRUE
  )
  INSERT INTO public.student_fee_dues (
    student_id, class_id, fee_type_code, academic_year, month, year,
    gross_amount, discount_amount, net_amount, paid_amount, status
  )
  SELECT
    c.student_id,
    p_class_id,
    v_fee_code,
    p_academic_year,
    p_month,
    p_year,
    v_base_amount,
    c.discount_amt,
    GREATEST(0, v_base_amount - c.discount_amt),
    0,
    CASE WHEN GREATEST(0, v_base_amount - c.discount_amt) = 0 THEN 'paid' ELSE 'due' END
  FROM computed c
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_created = ROW_COUNT;
  v_skipped := GREATEST(0, v_total_active - v_created);

  PERFORM public.write_activity_log('GENERATE_DUES', 'tuition', 'student_fee_dues', p_class_id::TEXT,
    format('Generated %s dues (%s skipped) for %s (%s).', v_created, v_skipped, v_class_name, v_fee_code));

  RETURN jsonb_build_object('created', v_created, 'skipped', v_skipped, 'base_amount', v_base_amount);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_class_dues_atomic(UUID, TEXT, INT, INT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_class_dues_atomic(UUID, TEXT, INT, INT, TEXT) TO authenticated, service_role;

-- 2d. Set-based reorder_class_rolls_atomic() (2*N updates -> 2 validated bulk updates)
CREATE OR REPLACE FUNCTION public.reorder_class_rolls_atomic(
  p_class_id UUID,
  p_section_id UUID,
  p_rolls JSONB
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_count INT := 0;
  v_invalid_count INT := 0;
  v_dup_students INT := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: administrator role required' USING ERRCODE = '42501';
  END IF;

  IF p_rolls IS NULL OR jsonb_typeof(p_rolls) <> 'array' OR jsonb_array_length(p_rolls) = 0 THEN
    RETURN 0;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE r.student_id IS NULL OR NULLIF(TRIM(COALESCE(r.roll, '')), '') IS NULL),
    COUNT(*) - COUNT(DISTINCT r.student_id)
  INTO v_invalid_count, v_dup_students
  FROM jsonb_to_recordset(p_rolls) AS r(student_id UUID, roll TEXT);

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Invalid roll reorder payload: every entry requires student_id and non-empty roll.'
      USING ERRCODE = '22023';
  END IF;

  IF v_dup_students > 0 THEN
    RAISE EXCEPTION 'Duplicate student_id entries detected in roll reorder payload.'
      USING ERRCODE = '22023';
  END IF;

  -- Pass 1: temporary unique roll prefix to avoid unique(class_id, section_id, roll) collisions
  UPDATE public.students s
  SET roll = '__TMP_' || s.id::TEXT
  FROM jsonb_to_recordset(p_rolls) AS r(student_id UUID, roll TEXT)
  WHERE s.id = r.student_id
    AND s.class_id = p_class_id
    AND (p_section_id IS NULL OR s.section_id = p_section_id);

  -- Pass 2: assign final rolls in a single set-based update
  UPDATE public.students s
  SET roll = TRIM(r.roll)
  FROM jsonb_to_recordset(p_rolls) AS r(student_id UUID, roll TEXT)
  WHERE s.id = r.student_id
    AND s.class_id = p_class_id
    AND (p_section_id IS NULL OR s.section_id = p_section_id);

  GET DIAGNOSTICS v_count = ROW_COUNT;

  PERFORM public.write_activity_log('UPDATE', 'students', 'students', p_class_id::TEXT,
    format('Reordered rolls for %s student(s).', v_count));
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_class_rolls_atomic(UUID, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_class_rolls_atomic(UUID, UUID, JSONB) TO authenticated, service_role;

-- ==============================================================================
-- 3. MISSING FOREIGN-KEY, COMPOSITE, PARTIAL, & FUNCTIONAL INDEXES
-- ==============================================================================
DO $$
BEGIN
  -- 3a. Finance & Fee hot paths
  IF to_regclass('public.fee_structure') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_fee_structure_active_lower_lookup
      ON public.fee_structure (LOWER(TRIM(class_name)), LOWER(TRIM(fee_type)), academic_year)
      WHERE is_active = TRUE;
  END IF;

  IF to_regclass('public.income_entries') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_income_entries_date_created_desc
      ON public.income_entries (income_date DESC, created_at DESC);
  END IF;

  IF to_regclass('public.expense_entries') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_expense_entries_date_created_desc
      ON public.expense_entries (expense_date DESC, created_at DESC);
  END IF;

  IF to_regclass('public.payment_orders') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_payment_orders_tuition_payment_id
      ON public.payment_orders (tuition_payment_id)
      WHERE tuition_payment_id IS NOT NULL;
  END IF;

  IF to_regclass('public.fee_assignments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_fee_assignments_year_active_target
      ON public.fee_assignments (academic_year, is_active, target_type);
    CREATE INDEX IF NOT EXISTS idx_fee_assignments_class_year
      ON public.fee_assignments (class_id, academic_year)
      WHERE class_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_fee_assignments_student_year
      ON public.fee_assignments (student_id, academic_year)
      WHERE student_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_fee_assignments_fee_type
      ON public.fee_assignments (fee_type_id);
  END IF;

  IF to_regclass('public.student_fee_discounts') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_fee_discounts_student_year_status
      ON public.student_fee_discounts (student_id, academic_year, status, created_at DESC);
  END IF;

  IF to_regclass('public.student_fee_dues') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_fee_dues_class_year_status
      ON public.student_fee_dues (class_id, academic_year, status);
    CREATE INDEX IF NOT EXISTS idx_student_fee_dues_receipt
      ON public.student_fee_dues (receipt_id)
      WHERE receipt_id IS NOT NULL;
  END IF;

  IF to_regclass('public.wallet_transfers') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_wallet_transfers_date_desc
      ON public.wallet_transfers (transfer_date DESC);
    CREATE INDEX IF NOT EXISTS idx_wallet_transfers_wallets
      ON public.wallet_transfers (from_wallet, to_wallet);
  END IF;

  -- 3b. Attendance, Biometrics, Leave & Proxy Assignments
  IF to_regclass('public.attendance_records') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_attendance_records_locked_leave
      ON public.attendance_records (locked_by_leave_id)
      WHERE locked_by_leave_id IS NOT NULL;
  END IF;

  IF to_regclass('public.staff_attendance_records') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_staff_attendance_date_type
      ON public.staff_attendance_records (att_date DESC, person_type);
    CREATE INDEX IF NOT EXISTS idx_staff_attendance_locked_leave
      ON public.staff_attendance_records (locked_by_leave_id)
      WHERE locked_by_leave_id IS NOT NULL;
  END IF;

  IF to_regclass('public.biometric_punch_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_biometric_punch_logs_debounce
      ON public.biometric_punch_logs (device_sn, device_user_id, punch_time DESC);
    CREATE INDEX IF NOT EXISTS idx_biometric_punch_logs_unprocessed
      ON public.biometric_punch_logs (punch_time DESC)
      WHERE processed = FALSE;
  END IF;

  IF to_regclass('public.biometric_device_mappings') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_biometric_mappings_student
      ON public.biometric_device_mappings (student_id)
      WHERE student_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_biometric_mappings_teacher
      ON public.biometric_device_mappings (teacher_id)
      WHERE teacher_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_biometric_mappings_staff
      ON public.biometric_device_mappings (staff_id)
      WHERE staff_id IS NOT NULL;
  END IF;

  IF to_regclass('public.leave_requests') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_leave_requests_student
      ON public.leave_requests (student_id)
      WHERE student_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_leave_requests_staff
      ON public.leave_requests (staff_id)
      WHERE staff_id IS NOT NULL;
  END IF;

  IF to_regclass('public.proxy_assignments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_proxy_assignments_leave
      ON public.proxy_assignments (leave_request_id);
    CREATE INDEX IF NOT EXISTS idx_proxy_assignments_date
      ON public.proxy_assignments (assignment_date DESC);
    CREATE INDEX IF NOT EXISTS idx_proxy_assignments_original_teacher
      ON public.proxy_assignments (original_teacher_id);
    CREATE INDEX IF NOT EXISTS idx_proxy_assignments_proxy_teacher
      ON public.proxy_assignments (proxy_teacher_id);
  END IF;

  -- 3c. Academics, Exams, Optional Subjects, Routines & Courses
  IF to_regclass('public.student_optional_subjects') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_optional_subjects_subject_year
      ON public.student_optional_subjects (subject_id, academic_year);
  END IF;

  IF to_regclass('public.teacher_subject_assignments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_teacher_subject_assignments_class_sub_year
      ON public.teacher_subject_assignments (class_id, subject_id, academic_year);
    CREATE INDEX IF NOT EXISTS idx_teacher_subject_assignments_subject
      ON public.teacher_subject_assignments (subject_id);
  END IF;

  IF to_regclass('public.exam_attendance') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_exam_attendance_exam_class_subject
      ON public.exam_attendance (exam_id, class_id, subject_id);
    CREATE INDEX IF NOT EXISTS idx_exam_attendance_student_subject
      ON public.exam_attendance (student_id, subject_id);
  END IF;

  IF to_regclass('public.exam_mark_combinations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_exam_mark_combinations_source
      ON public.exam_mark_combinations (source_exam_id);
  END IF;

  IF to_regclass('public.exam_paper_distributions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_exam_paper_distributions_exam_class_sub
      ON public.exam_paper_distributions (exam_id, class_id, subject_id);
    CREATE INDEX IF NOT EXISTS idx_exam_paper_distributions_teacher
      ON public.exam_paper_distributions (teacher_id)
      WHERE teacher_id IS NOT NULL;
  END IF;

  IF to_regclass('public.exam_schedules') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_exam_schedules_subject
      ON public.exam_schedules (subject_id);
    CREATE INDEX IF NOT EXISTS idx_exam_schedules_invigilator
      ON public.exam_schedules (invigilator_id)
      WHERE invigilator_id IS NOT NULL;
  END IF;

  IF to_regclass('public.class_routines') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_class_routines_subject
      ON public.class_routines (subject_id);
    CREATE INDEX IF NOT EXISTS idx_class_routines_section
      ON public.class_routines (section_id);
  END IF;

  IF to_regclass('public.course_teachers') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_teachers_teacher
      ON public.course_teachers (teacher_id);
  END IF;

  IF to_regclass('public.course_enrollments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_enrollments_student_status
      ON public.course_enrollments (student_id, status);
  END IF;

  IF to_regclass('public.course_fee_dues') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_fee_dues_student_status
      ON public.course_fee_dues (student_id, status);
    CREATE INDEX IF NOT EXISTS idx_course_fee_dues_course_period
      ON public.course_fee_dues (course_id, year, month);
    CREATE INDEX IF NOT EXISTS idx_course_fee_dues_payment
      ON public.course_fee_dues (payment_id)
      WHERE payment_id IS NOT NULL;
  END IF;

  IF to_regclass('public.course_attendance') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_attendance_course_date
      ON public.course_attendance (course_id, att_date DESC);
    CREATE INDEX IF NOT EXISTS idx_course_attendance_student_date
      ON public.course_attendance (student_id, att_date DESC);
  END IF;

  IF to_regclass('public.course_exams') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_exams_course_date
      ON public.course_exams (course_id, exam_date DESC);
  END IF;

  IF to_regclass('public.course_exam_marks') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_course_exam_marks_student
      ON public.course_exam_marks (student_id);
  END IF;

  IF to_regclass('public.archived_students') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_archived_students_original_id
      ON public.archived_students (original_student_id)
      WHERE original_student_id IS NOT NULL;
  END IF;

  -- 3d. Communications, SMS, Messaging & Audit Logs
  IF to_regclass('public.sms_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_sms_logs_type_sent_date
      ON public.sms_logs (sms_type, sent_date DESC);
    CREATE INDEX IF NOT EXISTS idx_sms_logs_actor_created
      ON public.sms_logs (actor_id, created_at DESC)
      WHERE actor_id IS NOT NULL;
  END IF;

  IF to_regclass('public.message_threads') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_message_threads_status_last_msg
      ON public.message_threads (status, last_message_at DESC);
    CREATE INDEX IF NOT EXISTS idx_message_threads_class_last_msg
      ON public.message_threads (class_id, last_message_at DESC)
      WHERE class_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_message_threads_student_last_msg
      ON public.message_threads (student_id, last_message_at DESC)
      WHERE student_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_message_threads_teacher_last_msg
      ON public.message_threads (teacher_id, last_message_at DESC)
      WHERE teacher_id IS NOT NULL;
  END IF;

  IF to_regclass('public.thread_messages') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_thread_messages_unread
      ON public.thread_messages (thread_id)
      WHERE is_read = FALSE;
  END IF;

  IF to_regclass('public.security_audit_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_security_audit_logs_role_created
      ON public.security_audit_logs (actor_role, created_at DESC);
  END IF;

  -- 3e. Residential Madrasah Modules (Hostel, Hifz, Transport, Homework, Library, Inventory, Health)
  IF to_regclass('public.hostel_allocations') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_hostel_allocations_room_status
      ON public.hostel_allocations (room_id, status);
    CREATE INDEX IF NOT EXISTS idx_hostel_allocations_student_created
      ON public.hostel_allocations (student_id, created_at DESC);
  END IF;

  IF to_regclass('public.hostel_daily_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_hostel_daily_logs_date_room
      ON public.hostel_daily_logs (log_date DESC, room_id);
  END IF;

  IF to_regclass('public.hifz_progress_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_hifz_progress_log_date_desc
      ON public.hifz_progress_logs (log_date DESC);
    CREATE INDEX IF NOT EXISTS idx_hifz_progress_teacher
      ON public.hifz_progress_logs (teacher_id)
      WHERE teacher_id IS NOT NULL;
  END IF;

  IF to_regclass('public.transport_routes') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_transport_routes_vehicle
      ON public.transport_routes (vehicle_id)
      WHERE vehicle_id IS NOT NULL;
  END IF;

  IF to_regclass('public.transport_assignments') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_transport_assignments_route_status
      ON public.transport_assignments (route_id, status);
    CREATE INDEX IF NOT EXISTS idx_transport_assignments_student
      ON public.transport_assignments (student_id);
  END IF;

  IF to_regclass('public.academic_materials') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_academic_materials_subject_created
      ON public.academic_materials (subject_id, created_at DESC)
      WHERE subject_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_academic_materials_section
      ON public.academic_materials (section_id)
      WHERE section_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_academic_materials_created_by
      ON public.academic_materials (created_by)
      WHERE created_by IS NOT NULL;
  END IF;

  IF to_regclass('public.library_books') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_library_books_category_title
      ON public.library_books (category, title);
  END IF;

  IF to_regclass('public.library_issues') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_library_issues_book_status
      ON public.library_issues (book_id, status);
    CREATE INDEX IF NOT EXISTS idx_library_issues_student_status
      ON public.library_issues (student_id, status)
      WHERE student_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_library_issues_teacher_status
      ON public.library_issues (teacher_id, status)
      WHERE teacher_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_library_issues_open_due_date
      ON public.library_issues (due_date)
      WHERE status = 'issued';
  END IF;

  IF to_regclass('public.inventory_items') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_inventory_items_category_name
      ON public.inventory_items (category, name);
  END IF;

  IF to_regclass('public.inventory_transactions') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_inventory_transactions_item_date
      ON public.inventory_transactions (item_id, transaction_date DESC);
    CREATE INDEX IF NOT EXISTS idx_inventory_transactions_date_desc
      ON public.inventory_transactions (transaction_date DESC);
  END IF;

  IF to_regclass('public.student_discipline_health_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_student_dh_logs_type_date
      ON public.student_discipline_health_logs (record_type, record_date DESC);
  END IF;
END $$;

-- ==============================================================================
-- 4. VERIFIED CLEANUP OF STRICTLY DUPLICATE / SHADOWED PREFIX INDEXES
-- ==============================================================================
-- Each redundant index is dropped ONLY when its valid superseding covering index
-- is verified present in pg_index (zero query regression, lower write overhead).
DO $$
DECLARE
  v_pair RECORD;
  v_has_keeper BOOLEAN;
BEGIN
  FOR v_pair IN
    SELECT * FROM (VALUES
      -- (drop_index_name, required_valid_superseding_index_name)
      ('idx_students_class_section_roll',      'students_class_id_section_id_roll_key'),
      ('idx_students_class_section',           'students_class_id_section_id_roll_key'),
      ('idx_students_class_id',                'students_class_id_section_id_roll_key'),
      ('idx_students_section_id',              'idx_students_roll_section'),
      ('idx_marks_student_id',                 'idx_marks_student_exam_year'),
      ('idx_marks_exam_id',                    'idx_marks_exam_year'),
      ('idx_marks_subject_id',                 'idx_marks_subject_exam_year'),
      ('idx_results_student_id',               'idx_results_student_exam_created_desc'),
      ('idx_results_exam_id',                  'idx_results_exam_year'),
      ('idx_exam_subject_config_exam',         'exam_subject_config_exam_id_subject_id_key'),
      ('idx_exam_routine_configs_exam',        'exam_routine_configs_exam_id_key'),
      ('idx_tuition_payments_receipt_uniq',    'tuition_payments_receipt_number_key'),
      ('idx_tuition_payments_student',         'idx_tuition_payments_student_year_month_status'),
      ('idx_tuition_payments_payment_date',    'idx_tuition_payments_payment_date_status'),
      ('idx_income_entries_income_date_desc',  'idx_income_entries_date_created_desc'),
      ('idx_expense_entries_expense_date_desc','idx_expense_entries_date_created_desc'),
      ('idx_attendance_records_att_date',      'idx_attendance_records_date_class_section'),
      ('idx_final_results_student',            'final_results_student_id_class_id_academic_year_key'),
      ('idx_final_results_class',              'idx_final_results_class_year_pos'),
      ('idx_final_result_details_final',       'final_result_details_final_result_id_term_key'),
      ('idx_sections_class_id',                'sections_class_id_name_key'),
      ('idx_subjects_class_id',                'subjects_class_id_name_key'),
      ('idx_class_teacher_assignments_class',  'class_teacher_assignments_class_id_section_id_key'),
      ('idx_subject_teacher_assignments_user', 'uq_subject_teacher_assignment'),
      ('idx_exam_schedules_exam',              'idx_exam_schedules_exam_date'),
      ('idx_exam_schedules_class',             'idx_exam_schedules_class_date_start'),
      ('idx_exam_seat_plans_exam',             'idx_exam_seat_plans_exam_class_sec'),
      ('idx_payment_orders_student',           'idx_payment_orders_student_status'),
      ('idx_leave_requests_status',            'idx_leave_requests_status_created_desc'),
      ('idx_grading_rules_category',           'grading_rules_category_grade_unique_idx'),
      ('idx_services_code',                    'services_code_key')
    ) AS t(drop_idx, keep_idx)
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_index i ON i.indexrelid = c.oid
      WHERE n.nspname = 'public'
        AND c.relname = v_pair.keep_idx
        AND i.indisvalid = TRUE
        AND i.indisready = TRUE
        AND i.indpred IS NULL
    ) INTO v_has_keeper;

    IF v_has_keeper THEN
      EXECUTE format('DROP INDEX IF EXISTS public.%I', v_pair.drop_idx);
    END IF;
  END LOOP;
END $$;

-- ==============================================================================
-- 5. REFRESH POSTGRES PLANNER STATISTICS ACROSS ALL PUBLIC TABLES
-- ==============================================================================
DO $$
DECLARE
  v_tbl RECORD;
BEGIN
  FOR v_tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  LOOP
    EXECUTE format('ANALYZE public.%I', v_tbl.tablename);
  END LOOP;
END $$;

COMMIT;

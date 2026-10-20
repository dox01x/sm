-- ==============================================================================
-- MIGRATION: 20260118000000_service_master_and_student_ledger.sql
-- DESCRIPTION: Dynamic Service Master, Student Service Subscriptions,
--              Fee Structure Service Links, and Student Financial Ledger
-- ==============================================================================

-- 1. Create `services` master table
CREATE TABLE IF NOT EXISTS public.services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK (category IN ('residence', 'transport', 'food', 'academic', 'other')),
  is_mandatory BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for active services
CREATE INDEX IF NOT EXISTS idx_services_active ON public.services(is_active);
CREATE INDEX IF NOT EXISTS idx_services_code ON public.services(code);

-- 2. Seed default services
INSERT INTO public.services (code, name, description, category, is_mandatory, is_active)
VALUES
  ('residential', 'Residential (Hostel)', 'Full residential accommodation and hostel facility', 'residence', false, true),
  ('day_care', 'Day Care', 'Day boarding and day care facility', 'residence', false, true),
  ('transport', 'Transport (Bus/Van)', 'School bus and van transport service', 'transport', false, true),
  ('meal', 'Meal & Food', 'Nutritious school breakfast, lunch, or boarding dining plan', 'food', false, true),
  ('coaching', 'Coaching & Extra Class', 'Special academic care and coaching assistance', 'academic', false, true)
ON CONFLICT (code) DO UPDATE 
SET 
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  is_active = true;

-- 3. Create `student_services` subscription table
CREATE TABLE IF NOT EXISTS public.student_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  service_id UUID NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  note TEXT,
  assigned_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_services_student ON public.student_services(student_id);
CREATE INDEX IF NOT EXISTS idx_student_services_service ON public.student_services(service_id);
CREATE INDEX IF NOT EXISTS idx_student_services_status ON public.student_services(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_student_service_unique_active 
  ON public.student_services(student_id, service_id) 
  WHERE status = 'active';

-- 4. Enhance `fee_structure` table with service linking and date validity
ALTER TABLE public.fee_structure 
  ADD COLUMN IF NOT EXISTS service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS billing_frequency TEXT NOT NULL DEFAULT 'monthly' 
    CHECK (billing_frequency IN ('monthly', 'yearly', 'one_time', 'per_exam')),
  ADD COLUMN IF NOT EXISTS effective_from DATE NOT NULL DEFAULT '2026-01-01',
  ADD COLUMN IF NOT EXISTS effective_to DATE NULL;

CREATE INDEX IF NOT EXISTS idx_fee_structure_service ON public.fee_structure(service_id);
CREATE INDEX IF NOT EXISTS idx_fee_structure_active_dates ON public.fee_structure(effective_from, effective_to);

-- Link existing fee structures to their respective services
UPDATE public.fee_structure fs
SET 
  service_id = s.id,
  billing_frequency = 'monthly'
FROM public.services s
WHERE fs.fee_type = 'hostel' AND s.code = 'residential';

UPDATE public.fee_structure fs
SET 
  service_id = s.id,
  billing_frequency = 'monthly'
FROM public.services s
WHERE fs.fee_type = 'transport' AND s.code = 'transport';

UPDATE public.fee_structure
SET billing_frequency = 'monthly'
WHERE fee_type = 'tuition';

UPDATE public.fee_structure
SET billing_frequency = 'yearly'
WHERE fee_type IN ('session', 'admission', 'other');

UPDATE public.fee_structure
SET billing_frequency = 'per_exam'
WHERE fee_type IN ('exam', 'mct_exam', 'semester_exam');

-- 5. Create `student_ledger` table (Single source of truth for student balances)
CREATE TABLE IF NOT EXISTS public.student_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('charge', 'payment', 'discount', 'fine', 'refund', 'advance_deposit', 'advance_usage')
  ),
  fee_type TEXT NOT NULL,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  period_month INTEGER NULL CHECK (period_month IS NULL OR (period_month >= 1 AND period_month <= 12)),
  period_year INTEGER NOT NULL,
  exam_name TEXT NULL,
  debit_amount NUMERIC NOT NULL DEFAULT 0 CHECK (debit_amount >= 0),
  credit_amount NUMERIC NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  running_balance NUMERIC NOT NULL DEFAULT 0,
  reference_table TEXT NOT NULL,
  reference_id UUID NULL,
  receipt_number TEXT NULL,
  note TEXT NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_ledger_student_year ON public.student_ledger(student_id, period_year);
CREATE INDEX IF NOT EXISTS idx_student_ledger_created ON public.student_ledger(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_student_ledger_ref ON public.student_ledger(reference_table, reference_id);
CREATE INDEX IF NOT EXISTS idx_student_ledger_receipt ON public.student_ledger(receipt_number);

-- 6. Add advance_balance column to students table
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS advance_balance NUMERIC NOT NULL DEFAULT 0 CHECK (advance_balance >= 0);

-- 7. Add discount approval limit configuration table or settings
CREATE TABLE IF NOT EXISTS public.fee_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  value JSONB NOT NULL,
  description TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.fee_settings (key, value, description)
VALUES
  ('discount_rules', '{"max_cashier_discount_percent": 10, "max_cashier_discount_amount": 500, "require_approval_above": 500}'::jsonb, 'Rules for maximum discount cashier can provide without admin approval'),
  ('late_fee_rules', '{"enabled": false, "daily_fine": 10, "grace_days": 10}'::jsonb, 'Default late fine rules')
ON CONFLICT (key) DO NOTHING;

-- 8. Backfill student_services from legacy student columns
DO $$
DECLARE
  res_svc_id UUID;
  trans_svc_id UUID;
  daycare_svc_id UUID;
BEGIN
  SELECT id INTO res_svc_id FROM public.services WHERE code = 'residential';
  SELECT id INTO trans_svc_id FROM public.services WHERE code = 'transport';
  SELECT id INTO daycare_svc_id FROM public.services WHERE code = 'day_care';

  -- Residential students
  IF res_svc_id IS NOT NULL THEN
    INSERT INTO public.student_services (student_id, service_id, start_date, status)
    SELECT id, res_svc_id, CURRENT_DATE, 'active'
    FROM public.students
    WHERE residence_type = 'residential'
    ON CONFLICT DO NOTHING;
  END IF;

  -- Day care students
  IF daycare_svc_id IS NOT NULL THEN
    INSERT INTO public.student_services (student_id, service_id, start_date, status)
    SELECT id, daycare_svc_id, CURRENT_DATE, 'active'
    FROM public.students
    WHERE residence_type = 'day_care'
    ON CONFLICT DO NOTHING;
  END IF;

  -- Transport students
  IF trans_svc_id IS NOT NULL THEN
    INSERT INTO public.student_services (student_id, service_id, start_date, status)
    SELECT id, trans_svc_id, CURRENT_DATE, 'active'
    FROM public.students
    WHERE uses_transport = true
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- 9. Row Level Security Policies
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_settings ENABLE ROW LEVEL SECURITY;

-- services
DROP POLICY IF EXISTS "services_select_all" ON public.services;
CREATE POLICY "services_select_all" ON public.services FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "services_admin_all" ON public.services;
CREATE POLICY "services_admin_all" ON public.services FOR ALL TO authenticated 
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

-- student_services
DROP POLICY IF EXISTS "student_services_select" ON public.student_services;
CREATE POLICY "student_services_select" ON public.student_services FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "student_services_write" ON public.student_services;
CREATE POLICY "student_services_write" ON public.student_services FOR ALL TO authenticated 
  USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

-- student_ledger
DROP POLICY IF EXISTS "student_ledger_select" ON public.student_ledger;
CREATE POLICY "student_ledger_select" ON public.student_ledger FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "student_ledger_write" ON public.student_ledger;
CREATE POLICY "student_ledger_write" ON public.student_ledger FOR ALL TO authenticated 
  USING (public.profile_role() IN ('super_admin', 'admin', 'accountant'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'accountant'));

-- fee_settings
DROP POLICY IF EXISTS "fee_settings_select" ON public.fee_settings;
CREATE POLICY "fee_settings_select" ON public.fee_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "fee_settings_admin" ON public.fee_settings;
CREATE POLICY "fee_settings_admin" ON public.fee_settings FOR ALL TO authenticated 
  USING (public.profile_role() IN ('super_admin', 'admin'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin'));

-- ==============================================================================
-- ROLLBACK MIGRATION: rollback_20260118000000_service_master_and_student_ledger.sql
-- DESCRIPTION: Reverts all changes made by 20260118000000_service_master_and_student_ledger.sql
--              Restores Supabase database back to its exact previous state.
-- ==============================================================================

-- 1. Drop created tables (CASCADE automatically removes foreign keys, indexes, and RLS policies)
DROP TABLE IF EXISTS public.student_ledger CASCADE;
DROP TABLE IF EXISTS public.student_services CASCADE;
DROP TABLE IF EXISTS public.fee_settings CASCADE;
DROP TABLE IF EXISTS public.services CASCADE;

-- 2. Drop added columns and indexes from `fee_structure`
DROP INDEX IF EXISTS public.idx_fee_structure_service;
DROP INDEX IF EXISTS public.idx_fee_structure_active_dates;

ALTER TABLE public.fee_structure
  DROP COLUMN IF EXISTS service_id CASCADE,
  DROP COLUMN IF EXISTS billing_frequency CASCADE,
  DROP COLUMN IF EXISTS effective_from CASCADE,
  DROP COLUMN IF EXISTS effective_to CASCADE;

-- 3. Drop added column from `students`
ALTER TABLE public.students
  DROP COLUMN IF EXISTS advance_balance CASCADE;

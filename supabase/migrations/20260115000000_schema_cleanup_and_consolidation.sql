-- ═══════════════════════════════════════════════════════════════
-- MIGRATION: Schema Cleanup and Consolidation
-- 1. Drop unused archived_students table
-- 2. Drop obsolete employee_type column from teachers table
-- 3. Normalize final_result_details table columns to match active app usage
-- ═══════════════════════════════════════════════════════════════

-- 1. Drop unused archived_students table
DROP TABLE IF EXISTS archived_students CASCADE;

-- 2. Drop obsolete employee_type from teachers (staff are in 'staffs' table)
ALTER TABLE teachers DROP COLUMN IF EXISTS employee_type;

-- 3. Normalize final_result_details columns
ALTER TABLE final_result_details
  ADD COLUMN IF NOT EXISTS weight_percent NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS marks_obtained NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS full_marks NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gpa NUMERIC DEFAULT 0;

-- Drop legacy unpopulated columns from initial prototype if present
ALTER TABLE final_result_details
  DROP COLUMN IF EXISTS raw_marks,
  DROP COLUMN IF EXISTS raw_full_marks,
  DROP COLUMN IF EXISTS raw_gpa,
  DROP COLUMN IF EXISTS weighted_marks,
  DROP COLUMN IF EXISTS weighted_gpa;

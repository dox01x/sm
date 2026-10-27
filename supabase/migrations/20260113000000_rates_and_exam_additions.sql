-- ═══════════════════════════════════════════════════════════════
-- MIGRATION: Rates & Exam Management Additions
-- Consolidates:
-- 1. Class paper checking and rechecking rates
-- 2. School exam duty rate & guest invigilators
-- 3. Exam routine configs temporary teachers
-- 4. Exam paper distributions rechecking workflow
-- ═══════════════════════════════════════════════════════════════

-- 1. Add paper checking and rechecking rates to classes table
ALTER TABLE classes 
  ADD COLUMN IF NOT EXISTS paper_checking_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paper_recheck_rate NUMERIC DEFAULT 0;

-- 2. Add exam duty rate and guest invigilators to school_info table
ALTER TABLE school_info 
  ADD COLUMN IF NOT EXISTS paper_checking_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS exam_duty_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS guest_invigilators JSONB DEFAULT '[]'::jsonb;

-- 3. Add temp_teachers to exam_routine_configs
ALTER TABLE exam_routine_configs 
  ADD COLUMN IF NOT EXISTS temp_teachers JSONB DEFAULT '[]'::jsonb;

-- 4. Add rechecking tracking to exam_paper_distributions table
ALTER TABLE exam_paper_distributions 
  ADD COLUMN IF NOT EXISTS recheck_teacher_id UUID REFERENCES teachers(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS date_recheck_given DATE,
  ADD COLUMN IF NOT EXISTS date_recheck_returned DATE,
  ADD COLUMN IF NOT EXISTS recheck_status TEXT DEFAULT 'pending';

-- 5. Create index on recheck_teacher_id for fast lookups
CREATE INDEX IF NOT EXISTS idx_exam_paper_distributions_recheck_teacher 
  ON exam_paper_distributions(recheck_teacher_id);

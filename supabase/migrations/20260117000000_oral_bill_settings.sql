-- ═══════════════════════════════════════════════════════════════
-- MIGRATION: Oral Subjects & Checking Bill Preference
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE school_info 
  ADD COLUMN IF NOT EXISTS include_oral_in_bill BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS oral_subject_names JSONB DEFAULT '["Noorani Oral", "Quran Oral"]'::jsonb;

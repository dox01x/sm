-- ═══════════════════════════════════════════════════════════════
-- MIGRATION: Add Student Residence Type, Transport Info & Staff Address
-- Run this in your Supabase SQL Editor if you wish to persist
-- these dedicated fields directly in database columns.
-- ═══════════════════════════════════════════════════════════════

-- 1. Add residence & transport columns to students table
ALTER TABLE students 
  ADD COLUMN IF NOT EXISTS residence_type TEXT DEFAULT 'non_residential' 
    CHECK (residence_type IN ('residential', 'non_residential', 'day_care')),
  ADD COLUMN IF NOT EXISTS uses_transport BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS transport_route TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS pickup_point TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS vehicle_no TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS dormitory_info TEXT DEFAULT '';

-- 2. Add address column to teachers table if not present
ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';

-- 3. Add address column to staffs table if not present
ALTER TABLE staffs
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '';

-- 4. Update existing records with default residence_type if null
UPDATE students 
SET residence_type = 'non_residential' 
WHERE residence_type IS NULL;

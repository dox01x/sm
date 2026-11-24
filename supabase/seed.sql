-- ==============================================================================
-- Seed data for local development and testing
-- Strictly English, valid RFC-4122 hex UUIDs, aligned with current schema.
-- ==============================================================================

-- 1. School Profile
INSERT INTO public.school_info (
  id,
  name,
  address,
  phone,
  email,
  principal_name,
  established_year,
  current_academic_year,
  eiin,
  school_code,
  website,
  government_text
)
VALUES (
  'a0000000-0000-4000-8000-000000000001',
  'EduPulse Model Academy',
  'House 12, Road 4, Dhanmondi, Dhaka',
  '+880 1700-000000',
  'contact@edupulse.edu.bd',
  'Principal',
  '2010',
  '2026',
  '108001',
  'EPMA-01',
  'https://edupulse.edu.bd',
  'Approved by the Board of Intermediate and Secondary Education, Dhaka'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  address = EXCLUDED.address,
  phone = EXCLUDED.phone,
  email = EXCLUDED.email,
  principal_name = EXCLUDED.principal_name,
  established_year = EXCLUDED.established_year,
  current_academic_year = EXCLUDED.current_academic_year,
  eiin = EXCLUDED.eiin,
  school_code = EXCLUDED.school_code,
  website = EXCLUDED.website,
  government_text = EXCLUDED.government_text;

-- 2. Classes
INSERT INTO public.classes (id, name, numeric_value)
VALUES
  ('c1111111-1111-4111-8111-111111111111', 'Class 6', 6),
  ('c2222222-2222-4222-8222-222222222222', 'Class 7', 7),
  ('c3333333-3333-4333-8333-333333333333', 'Class 8', 8),
  ('c4444444-4444-4444-8444-444444444444', 'Class 9', 9),
  ('c5555555-5555-4555-8555-555555555555', 'Class 10', 10)
ON CONFLICT (id) DO NOTHING;

-- 3. Sections
INSERT INTO public.sections (id, class_id, name)
VALUES
  ('b1111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111', 'A'),
  ('b2222222-2222-4222-8222-222222222222', 'c1111111-1111-4111-8111-111111111111', 'B'),
  ('b3333333-3333-4333-8333-333333333333', 'c2222222-2222-4222-8222-222222222222', 'A')
ON CONFLICT (id) DO NOTHING;

-- 4. Subjects
INSERT INTO public.subjects (
  id,
  class_id,
  name,
  full_marks,
  pass_marks,
  has_theory,
  has_mcq,
  has_practical,
  theory_marks,
  mcq_marks,
  practical_marks,
  is_optional
)
VALUES
  ('d1111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111', 'Bangla 1st Paper', 100, 33, true, true, false, 70, 30, 0, false),
  ('d2222222-2222-4222-8222-222222222222', 'c1111111-1111-4111-8111-111111111111', 'English 1st Paper', 100, 33, true, false, false, 100, 0, 0, false),
  ('d3333333-3333-4333-8333-333333333333', 'c1111111-1111-4111-8111-111111111111', 'General Mathematics', 100, 33, true, true, false, 70, 30, 0, false),
  ('d4444444-4444-4444-8444-444444444444', 'c1111111-1111-4111-8111-111111111111', 'General Science', 100, 33, true, true, false, 70, 30, 0, false)
ON CONFLICT (id) DO NOTHING;

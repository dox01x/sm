-- ==============================================================================
-- MIGRATION: 20261221000002_homepage_content_settings.sql
-- DESCRIPTION:
--   1. Adds `homepage_content` JSONB column to `public.school_info` for the
--      public homepage About section (heading, paragraphs, principles, branches).
--      All other homepage data (school identity, established year, location,
--      contact, notices, grading rules, and working days) already comes from
--      existing database tables (`school_info`, `notices`, `grading_rules`,
--      `routine_settings`).
--   2. Seeds existing `school_info` rows when `homepage_content` is empty.
-- ==============================================================================

ALTER TABLE public.school_info
  ADD COLUMN IF NOT EXISTS homepage_content JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.school_info.homepage_content IS
  'JSONB configuration for the public homepage About section (about_heading, about_paragraphs, principles, branches_heading, branches).';

UPDATE public.school_info
SET homepage_content = jsonb_build_object(
  'about_heading', 'Islamic and general education under one roof',
  'about_paragraphs', jsonb_build_array(
    'Serving {location} since {established_year}, teaching Quran and Sunnah alongside Bangla, English, maths, science, and ICT.',
    'Daily study and personal care from admission to board exams.'
  ),
  'principles', jsonb_build_array(
    jsonb_build_object(
      'title', 'Good manners',
      'text', 'Honesty, respect, and daily habits alongside lessons.'
    ),
    jsonb_build_object(
      'title', 'Quran and general subjects',
      'text', 'Madrasah syllabus with Arabic, English, maths, science, and ICT.'
    ),
    jsonb_build_object(
      'title', 'Regular exams',
      'text', 'Daily attendance, term exams, and updates shared with parents.'
    )
  ),
  'branches_heading', 'The Basurhat Model family',
  'branches', jsonb_build_array(
    'Basurhat Model Madrasah (Boys)',
    'Basurhat Model Girls Madrasah',
    'Basurhat Model Hifzul Quran Madrasah'
  )
)
WHERE homepage_content IS NULL OR homepage_content = '{}'::jsonb;

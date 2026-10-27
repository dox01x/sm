-- Adds result-publishing support to the exams table.
-- The application's "Publish Results" toggle writes exams.is_published.
-- Safe to run multiple times (IF NOT EXISTS).

ALTER TABLE public.exams
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT true;

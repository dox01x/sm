-- ==============================================================================
-- MIGRATION: 20261120000001_data_integrity_dedup_and_guards.sql
-- DESCRIPTION: Losslessly remove duplicate empty seeded classes/sections/subjects,
--              add unique numeric_value guard on classes, deduplicate grading_rules,
--              normalize board_evaluation_classes, and expose minimal non-PII RPCs
--              for public login branding and Student Portal active class lookup.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Losslessly delete unreferenced duplicate seeded subjects, sections, classes
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_dummy_class_ids UUID[];
BEGIN
  -- Identify dummy seeded classes that coexist with populated real classes of the
  -- same numeric_value OR carry the known seed UUIDs with zero dependent rows.
  SELECT ARRAY_AGG(c.id)
  INTO v_dummy_class_ids
  FROM public.classes c
  WHERE (
    c.id IN (
      'c1111111-1111-4111-8111-111111111111'::uuid,
      'c2222222-2222-4222-8222-222222222222'::uuid,
      'c3333333-3333-4333-8333-333333333333'::uuid,
      'c4444444-4444-4444-8444-444444444444'::uuid,
      'c5555555-5555-4555-8555-555555555555'::uuid
    )
    OR EXISTS (
      SELECT 1
      FROM public.classes other
      WHERE other.id <> c.id
        AND other.numeric_value = c.numeric_value
        AND EXISTS (SELECT 1 FROM public.students s WHERE s.class_id = other.id)
    )
  )
  AND NOT EXISTS (SELECT 1 FROM public.students s WHERE s.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.attendance_records ar WHERE ar.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.class_routines cr WHERE cr.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.exam_schedules es WHERE es.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.exam_seat_plans esp WHERE esp.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.exam_paper_distributions epd WHERE epd.class_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM public.class_teacher_assignments cta WHERE cta.class_id = c.id);

  IF v_dummy_class_ids IS NOT NULL AND array_length(v_dummy_class_ids, 1) > 0 THEN
    -- Remove unreferenced subjects belonging to the dummy classes
    DELETE FROM public.subjects sub
    WHERE sub.class_id = ANY(v_dummy_class_ids)
      AND NOT EXISTS (SELECT 1 FROM public.marks m WHERE m.subject_id = sub.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_subject_config esc WHERE esc.subject_id = sub.id)
      AND NOT EXISTS (SELECT 1 FROM public.class_routines cr WHERE cr.subject_id = sub.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_schedules es WHERE es.subject_id = sub.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_paper_distributions epd WHERE epd.subject_id = sub.id);

    -- Remove unreferenced sections belonging to the dummy classes
    DELETE FROM public.sections sec
    WHERE sec.class_id = ANY(v_dummy_class_ids)
      AND NOT EXISTS (SELECT 1 FROM public.students s WHERE s.section_id = sec.id)
      AND NOT EXISTS (SELECT 1 FROM public.attendance_records ar WHERE ar.section_id = sec.id)
      AND NOT EXISTS (SELECT 1 FROM public.class_routines cr WHERE cr.section_id = sec.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_seat_plans esp WHERE esp.section_id = sec.id)
      AND NOT EXISTS (SELECT 1 FROM public.exam_paper_distributions epd WHERE epd.section_id = sec.id)
      AND NOT EXISTS (SELECT 1 FROM public.class_teacher_assignments cta WHERE cta.section_id = sec.id);

    -- Finally remove the dummy classes if no dependent sections/subjects remain
    DELETE FROM public.classes c
    WHERE c.id = ANY(v_dummy_class_ids)
      AND NOT EXISTS (SELECT 1 FROM public.sections sec WHERE sec.class_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM public.subjects sub WHERE sub.class_id = c.id);
  END IF;
END
$$;

-- Prevent future duplicate class numeric_value collisions that break promotion RPCs
CREATE UNIQUE INDEX IF NOT EXISTS classes_numeric_value_unique_idx
  ON public.classes (numeric_value)
  WHERE numeric_value IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 2. Deduplicate grading_rules and enforce (marks_category, grade) uniqueness
-- ------------------------------------------------------------------------------
DELETE FROM public.grading_rules a
USING public.grading_rules b
WHERE a.marks_category = b.marks_category
  AND a.grade = b.grade
  AND (
    a.created_at > b.created_at
    OR (a.created_at = b.created_at AND a.id > b.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS grading_rules_category_grade_unique_idx
  ON public.grading_rules (marks_category, grade);

-- ------------------------------------------------------------------------------
-- 3. Normalize school_info.board_evaluation_classes for word & numeric class names
-- ------------------------------------------------------------------------------
UPDATE public.school_info
SET board_evaluation_classes = (
  SELECT ARRAY(
    SELECT DISTINCT elem
    FROM unnest(
      COALESCE(board_evaluation_classes, ARRAY[]::text[]) ||
      ARRAY['Class 6', 'Six', 'Class 7', 'Seven', 'Class 8', 'Eight', 'Class 9', 'Nine', 'Class 10', 'Ten']
    ) AS elem
    WHERE elem IS NOT NULL AND btrim(elem) <> ''
    ORDER BY elem
  )
)
WHERE board_evaluation_classes IS NOT NULL;

-- ------------------------------------------------------------------------------
-- 4. Minimal non-PII public RPCs for unauthenticated Login & Student Portal UX
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_school_branding()
RETURNS TABLE (
  name text,
  logo_url text,
  established_year text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    si.name,
    si.logo_url,
    si.established_year
  FROM public.school_info si
  ORDER BY si.created_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_public_active_classes()
RETURNS TABLE (
  id uuid,
  name text,
  numeric_value integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.name,
    c.numeric_value
  FROM public.classes c
  WHERE EXISTS (
    SELECT 1 FROM public.students s WHERE s.class_id = c.id
  )
  ORDER BY c.numeric_value ASC NULLS LAST, c.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_public_school_branding() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_school_branding() TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_active_classes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_active_classes() TO anon, authenticated;

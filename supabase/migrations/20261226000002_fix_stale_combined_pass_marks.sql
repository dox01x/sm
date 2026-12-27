-- ==============================================================================
-- MIGRATION: 20261226000002_fix_stale_combined_pass_marks.sql
-- DESCRIPTION:
--   Repairs paired Semester rows in `public.exam_subject_config` whose
--   `pass_marks` was saved from the uncombined Semester paper alone (e.g., 26 or
--   26.40 = 33% of 80) instead of 33% of the combined term total (80 + 20 = 100
--   -> 33.00). Idempotent and safe to re-run.
-- ==============================================================================

WITH paired_totals AS (
  SELECT
    esc.id,
    esc.pass_marks AS current_pass,
    ROUND(
      GREATEST(0.01, COALESCE(esc.full_marks, 100)::numeric) *
      (COALESCE(esc.weight_percent, 100)::numeric / 100.0),
      2
    ) AS sem_weighted,
    ROUND(
      COALESCE(
        (
          SELECT SUM(
            GREATEST(0.00, COALESCE(mct_esc.full_marks, 0)::numeric) *
            (COALESCE(mct_esc.weight_percent, 100)::numeric / 100.0)
          )
          FROM public.exams mct_e
          JOIN public.exam_subject_config mct_esc
            ON mct_esc.exam_id = mct_e.id
           AND mct_esc.subject_id = esc.subject_id
          WHERE mct_e.exam_type = 'mct'
            AND mct_e.term IS NOT NULL
            AND mct_e.term = e.term
            AND COALESCE(mct_esc.full_marks, 0) > 0
        ),
        0.00
      ),
      2
    ) AS mct_weighted
  FROM public.exam_subject_config esc
  JOIN public.exams e ON e.id = esc.exam_id
  WHERE e.exam_type = 'semester'
    AND e.term IS NOT NULL
)
UPDATE public.exam_subject_config esc
SET pass_marks = ROUND((pt.sem_weighted + pt.mct_weighted) * 0.33, 2)
FROM paired_totals pt
WHERE esc.id = pt.id
  AND pt.mct_weighted > 0
  AND pt.sem_weighted > 0
  AND pt.current_pass < ROUND((pt.sem_weighted + pt.mct_weighted) * 0.33, 2) - 0.01
  AND ABS(pt.current_pass - ROUND(pt.sem_weighted * 0.33, 2)) <= 0.60;

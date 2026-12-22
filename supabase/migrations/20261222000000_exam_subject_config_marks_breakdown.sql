-- ==============================================================================
-- MIGRATION: 20261222000000_exam_subject_config_marks_breakdown.sql
-- DESCRIPTION:
--   Moves full exam mark configuration (full_marks, pass_marks, theory, mcq,
--   practical, weight_percent) to `public.exam_subject_config` with 2-decimal
--   NUMERIC(8,2) precision so Subjects page manages subjects only and each
--   examination owns its own marks, pass threshold, component split, and weight.
--   Backfills existing rows from `public.subjects` proportionally and sanitizes
--   any legacy out-of-range rows before adding defensive CHECK constraints.
-- ==============================================================================

-- 1. Widen `full_marks` to NUMERIC(8,2) so 2-decimal marks are preserved accurately
ALTER TABLE public.exam_subject_config
  ALTER COLUMN full_marks TYPE NUMERIC(8,2) USING ROUND(full_marks::numeric, 2),
  ALTER COLUMN full_marks SET DEFAULT 100.00;

-- Sanitize any legacy invalid full_marks before backfilling or adding constraints
UPDATE public.exam_subject_config
SET full_marks = 100.00
WHERE full_marks IS NULL OR full_marks <= 0;

-- 2. Add pass_marks and component breakdown columns to `exam_subject_config`
ALTER TABLE public.exam_subject_config
  ADD COLUMN IF NOT EXISTS pass_marks NUMERIC(8,2),
  ADD COLUMN IF NOT EXISTS has_theory BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS has_mcq BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS has_practical BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS theory_marks NUMERIC(8,2) NOT NULL DEFAULT 100.00,
  ADD COLUMN IF NOT EXISTS mcq_marks NUMERIC(8,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS practical_marks NUMERIC(8,2) NOT NULL DEFAULT 0.00;

COMMENT ON COLUMN public.exam_subject_config.pass_marks IS
  'Per-exam passing marks threshold (2-decimal precision).';
COMMENT ON COLUMN public.exam_subject_config.has_theory IS
  'Whether this subject includes a Theory component in this examination.';
COMMENT ON COLUMN public.exam_subject_config.has_mcq IS
  'Whether this subject includes an MCQ component in this examination.';
COMMENT ON COLUMN public.exam_subject_config.has_practical IS
  'Whether this subject includes a Practical component in this examination.';
COMMENT ON COLUMN public.exam_subject_config.theory_marks IS
  'Maximum Theory marks for this subject in this examination (2-decimal precision).';
COMMENT ON COLUMN public.exam_subject_config.mcq_marks IS
  'Maximum MCQ marks for this subject in this examination (2-decimal precision).';
COMMENT ON COLUMN public.exam_subject_config.practical_marks IS
  'Maximum Practical marks for this subject in this examination (2-decimal precision).';

-- 3. Backfill existing `exam_subject_config` rows from `public.subjects`
--    - Normalizes component proportions against their active sum so even dirty legacy
--      rows scale cleanly to target_full with 2-decimal precision and zero residual drift.
--    - Computes `pass_marks` for Semester exams from the combined term weighted total
--      (Semester weighted + paired MCT weighted) * 0.33 so existing 80+20 subjects
--      backfill directly to 33.00 instead of single-exam 26.40.
WITH base AS (
  SELECT
    esc.id,
    ROUND(GREATEST(0.01, COALESCE(esc.full_marks, s.full_marks, 100)::numeric), 2) AS target_full,
    ROUND(
      CASE
        WHEN e.exam_type = 'semester' THEN
          (
            GREATEST(0.01, COALESCE(esc.full_marks, s.full_marks, 100)::numeric) *
            (COALESCE(esc.weight_percent, 100)::numeric / 100.0)
          ) + COALESCE(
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
            ),
            0.00
          )
        WHEN e.exam_type = 'standalone' THEN
          GREATEST(0.01, COALESCE(esc.full_marks, s.full_marks, 100)::numeric) *
          (COALESCE(esc.weight_percent, 100)::numeric / 100.0)
        ELSE
          GREATEST(0.01, COALESCE(esc.full_marks, s.full_marks, 100)::numeric)
      END * 0.33,
      2
    ) AS target_pass,
    COALESCE(s.has_theory, TRUE) AND GREATEST(0, COALESCE(s.theory_marks, 0)) > 0 AS src_has_theory,
    COALESCE(s.has_mcq, FALSE) AND GREATEST(0, COALESCE(s.mcq_marks, 0)) > 0 AS src_has_mcq,
    COALESCE(s.has_practical, FALSE) AND GREATEST(0, COALESCE(s.practical_marks, 0)) > 0 AS src_has_practical,
    CASE WHEN COALESCE(s.has_theory, TRUE) THEN GREATEST(0, COALESCE(s.theory_marks, 0))::numeric ELSE 0::numeric END AS src_theory,
    CASE WHEN COALESCE(s.has_mcq, FALSE) THEN GREATEST(0, COALESCE(s.mcq_marks, 0))::numeric ELSE 0::numeric END AS src_mcq,
    CASE WHEN COALESCE(s.has_practical, FALSE) THEN GREATEST(0, COALESCE(s.practical_marks, 0))::numeric ELSE 0::numeric END AS src_practical
  FROM public.exam_subject_config esc
  JOIN public.subjects s ON s.id = esc.subject_id
  JOIN public.exams e ON e.id = esc.exam_id
  WHERE esc.pass_marks IS NULL
),
scaled AS (
  SELECT
    id,
    target_full,
    GREATEST(0.00, target_pass) AS final_pass,
    src_has_theory,
    src_has_mcq,
    src_has_practical,
    (src_theory + src_mcq + src_practical) AS src_sum,
    CASE
      WHEN (src_theory + src_mcq + src_practical) > 0 AND src_has_theory
        THEN ROUND(target_full * src_theory / (src_theory + src_mcq + src_practical), 2)
      ELSE 0.00
    END AS raw_theory,
    CASE
      WHEN (src_theory + src_mcq + src_practical) > 0 AND src_has_mcq
        THEN ROUND(target_full * src_mcq / (src_theory + src_mcq + src_practical), 2)
      ELSE 0.00
    END AS raw_mcq,
    CASE
      WHEN (src_theory + src_mcq + src_practical) > 0 AND src_has_practical
        THEN ROUND(target_full * src_practical / (src_theory + src_mcq + src_practical), 2)
      ELSE 0.00
    END AS raw_practical
  FROM base
),
balanced AS (
  SELECT
    id,
    final_pass,
    CASE WHEN src_sum <= 0 THEN TRUE ELSE src_has_theory END AS final_has_theory,
    CASE WHEN src_sum <= 0 THEN FALSE ELSE src_has_mcq END AS final_has_mcq,
    CASE WHEN src_sum <= 0 THEN FALSE ELSE src_has_practical END AS final_has_practical,
    CASE
      WHEN src_sum <= 0 THEN target_full
      WHEN src_has_theory THEN GREATEST(0.00, ROUND(raw_theory + (target_full - (raw_theory + raw_mcq + raw_practical)), 2))
      ELSE 0.00
    END AS final_theory,
    CASE
      WHEN src_sum <= 0 THEN 0.00
      WHEN NOT src_has_theory AND src_has_mcq THEN GREATEST(0.00, ROUND(raw_mcq + (target_full - (raw_mcq + raw_practical)), 2))
      WHEN src_has_mcq THEN raw_mcq
      ELSE 0.00
    END AS final_mcq,
    CASE
      WHEN src_sum <= 0 THEN 0.00
      WHEN NOT src_has_theory AND NOT src_has_mcq AND src_has_practical THEN target_full
      WHEN src_has_practical THEN raw_practical
      ELSE 0.00
    END AS final_practical
  FROM scaled
)
UPDATE public.exam_subject_config esc
SET
  pass_marks = b.final_pass,
  has_theory = b.final_has_theory,
  has_mcq = b.final_has_mcq,
  has_practical = b.final_has_practical,
  theory_marks = b.final_theory,
  mcq_marks = b.final_mcq,
  practical_marks = b.final_practical
FROM balanced b
WHERE esc.id = b.id;

-- Set sensible default and sanitize any remaining rows before NOT NULL / CHECK constraints
ALTER TABLE public.exam_subject_config
  ALTER COLUMN pass_marks SET DEFAULT 33.00;

UPDATE public.exam_subject_config
SET
  pass_marks = GREATEST(0.00, COALESCE(pass_marks, ROUND(full_marks * 0.33, 2))),
  theory_marks = GREATEST(0.00, COALESCE(theory_marks, full_marks)),
  mcq_marks = GREATEST(0.00, COALESCE(mcq_marks, 0.00)),
  practical_marks = GREATEST(0.00, COALESCE(practical_marks, 0.00));

ALTER TABLE public.exam_subject_config
  ALTER COLUMN pass_marks SET NOT NULL;

-- 4. Add defensive non-negative / range guards (idempotent)
--    Note: pass_marks is allowed to exceed a single exam's raw full_marks because
--    Semester rows store the combined term (MCT + Semester) pass mark threshold.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'exam_subject_config_full_marks_positive'
  ) THEN
    ALTER TABLE public.exam_subject_config
      ADD CONSTRAINT exam_subject_config_full_marks_positive CHECK (full_marks > 0);
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'exam_subject_config_pass_marks_valid'
  ) THEN
    ALTER TABLE public.exam_subject_config
      DROP CONSTRAINT exam_subject_config_pass_marks_valid;
  END IF;

  ALTER TABLE public.exam_subject_config
    ADD CONSTRAINT exam_subject_config_pass_marks_valid CHECK (pass_marks >= 0);

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'exam_subject_config_component_marks_non_negative'
  ) THEN
    ALTER TABLE public.exam_subject_config
      ADD CONSTRAINT exam_subject_config_component_marks_non_negative
      CHECK (theory_marks >= 0 AND mcq_marks >= 0 AND practical_marks >= 0);
  END IF;
END $$;

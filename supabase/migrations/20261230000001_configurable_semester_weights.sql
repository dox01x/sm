-- Configurable annual final result semester weights (school-wide)
-- Default matches legacy 1st (25%) + 2nd (25%) + 3rd (50%) = 100%.

ALTER TABLE public.school_info
  ADD COLUMN IF NOT EXISTS semester_weights JSONB NOT NULL DEFAULT '{"1": 25, "2": 25, "3": 50}'::jsonb;

ALTER TABLE public.school_info
  DROP CONSTRAINT IF EXISTS school_info_semester_weights_valid;

ALTER TABLE public.school_info
  ADD CONSTRAINT school_info_semester_weights_valid CHECK (
    CASE
      WHEN jsonb_typeof(semester_weights) = 'object'
        AND jsonb_typeof(semester_weights -> '1') = 'number'
        AND jsonb_typeof(semester_weights -> '2') = 'number'
        AND jsonb_typeof(semester_weights -> '3') = 'number'
      THEN
        (semester_weights ->> '1')::numeric >= 0
        AND (semester_weights ->> '1')::numeric <= 100
        AND (semester_weights ->> '2')::numeric >= 0
        AND (semester_weights ->> '2')::numeric <= 100
        AND (semester_weights ->> '3')::numeric >= 0
        AND (semester_weights ->> '3')::numeric <= 100
        AND ((semester_weights ->> '1')::numeric + (semester_weights ->> '2')::numeric + (semester_weights ->> '3')::numeric) = 100
      ELSE FALSE
    END
  );

COMMENT ON COLUMN public.school_info.semester_weights IS
  'School-wide percentage weights for 1st, 2nd, and 3rd Semester in annual final result calculation (must sum to 100).';

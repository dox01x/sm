-- Relax school_info.semester_weights constraint to support any configured
-- number of semester terms (1, 2, 3, or more) whose weights are 0..100 and sum to 100.

CREATE OR REPLACE FUNCTION public.is_valid_semester_weights(weights JSONB)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  kv RECORD;
  total NUMERIC := 0;
  entry_count INTEGER := 0;
  val NUMERIC;
BEGIN
  IF weights IS NULL OR jsonb_typeof(weights) <> 'object' THEN
    RETURN FALSE;
  END IF;

  FOR kv IN SELECT key, value FROM jsonb_each(weights) LOOP
    IF kv.key !~ '^[1-9][0-9]*$' THEN
      RETURN FALSE;
    END IF;
    IF jsonb_typeof(kv.value) <> 'number' THEN
      RETURN FALSE;
    END IF;
    val := (kv.value #>> '{}')::NUMERIC;
    IF val < 0 OR val > 100 THEN
      RETURN FALSE;
    END IF;
    total := total + val;
    entry_count := entry_count + 1;
  END LOOP;

  RETURN entry_count >= 1 AND total = 100;
END;
$$;

ALTER TABLE public.school_info
  DROP CONSTRAINT IF EXISTS school_info_semester_weights_valid;

ALTER TABLE public.school_info
  ADD CONSTRAINT school_info_semester_weights_valid
  CHECK (public.is_valid_semester_weights(semester_weights));

COMMENT ON COLUMN public.school_info.semester_weights IS
  'School-wide percentage weights per configured semester term in annual final result calculation (must sum to 100).';

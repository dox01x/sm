-- ==============================================================================
-- MIGRATION: 20261119000001_security_rls_and_rpc_hardening.sql
-- DESCRIPTION: Security hardening for extensions, promotion RPCs, role escalation
--              protection, trigger search_path, least-privilege RLS policies,
--              and payment order transaction uniqueness.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Ensure required extensions exist
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ------------------------------------------------------------------------------
-- 2. Harden public.set_updated_at() with explicit search_path
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Harden public.prevent_role_escalation()
--    Only super_admin (or trusted service_role where auth.uid() IS NULL) may
--    change profiles.role, and users can never modify their own role.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    -- auth.uid() IS NULL indicates service_role / trusted backend execution
    IF auth.uid() IS NOT NULL THEN
      IF NEW.id = auth.uid() THEN
        RAISE EXCEPTION 'Forbidden: users cannot modify their own role';
      END IF;
      IF COALESCE(public.profile_role(), '') <> 'super_admin' THEN
        RAISE EXCEPTION 'Forbidden: only super_admin can change user roles';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles';
    EXECUTE 'CREATE TRIGGER trg_prevent_role_escalation
               BEFORE UPDATE ON public.profiles
               FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation()';
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 4. Harden yearly promotion RPCs
--    - Explicit SET search_path = public
--    - Admin-only role check (super_admin, admin, or service_role)
--    - Restrict EXECUTE privileges from PUBLIC and anon
--    - Preserve residence_type, transport/dormitory fields, and advance_balance
-- ------------------------------------------------------------------------------
-- Ensure students.advance_balance exists even if 20260118000000 was skipped or rolled back
ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS advance_balance NUMERIC NOT NULL DEFAULT 0 CHECK (advance_balance >= 0);

CREATE OR REPLACE FUNCTION public.preview_yearly_promotion()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school RECORD;
  v_examinee_class_id UUID;
  v_gender_split_class_nv INTEGER;
  v_transitions JSONB := '[]'::jsonb;
  v_archive_list JSONB := '[]'::jsonb;
  v_row JSONB;
  v_cls RECORD;
  v_next_cls RECORD;
  v_sec RECORD;
  v_students_arr JSONB;
  v_total_promote INTEGER := 0;
  v_total_examinee INTEGER := 0;
  v_total_archive INTEGER := 0;
  v_already_promoted BOOLEAN := FALSE;
  v_current_year TEXT;
  v_next_year TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  SELECT id, current_academic_year, last_promotion_year, gender_split_class_id
  INTO v_school
  FROM public.school_info
  LIMIT 1;

  IF v_school.id IS NULL THEN
    RETURN jsonb_build_object('error', 'School info not configured');
  END IF;

  v_current_year := COALESCE(NULLIF(v_school.current_academic_year, ''), EXTRACT(YEAR FROM NOW())::TEXT);
  v_next_year := (COALESCE(v_current_year::INTEGER, EXTRACT(YEAR FROM NOW())::INTEGER) + 1)::TEXT;

  IF v_school.last_promotion_year = v_current_year THEN
    v_already_promoted := TRUE;
  END IF;

  IF v_school.gender_split_class_id IS NOT NULL THEN
    SELECT numeric_value INTO v_gender_split_class_nv
    FROM public.classes
    WHERE id = v_school.gender_split_class_id;
  END IF;

  SELECT id INTO v_examinee_class_id
  FROM public.classes
  WHERE LOWER(TRIM(name)) = 'examinee';

  IF v_examinee_class_id IS NOT NULL THEN
    SELECT COALESCE(
      jsonb_agg(jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'roll', s.roll,
        'student_id', s.student_id,
        'section_name', sec.name
      )),
      '[]'::jsonb
    )
    INTO v_archive_list
    FROM public.students s
    JOIN public.sections sec ON sec.id = s.section_id
    WHERE s.class_id = v_examinee_class_id;

    v_total_archive := jsonb_array_length(v_archive_list);
  END IF;

  FOR v_cls IN
    SELECT c.id, c.name, c.numeric_value
    FROM public.classes c
    WHERE c.numeric_value IS NOT NULL
      AND LOWER(TRIM(c.name)) != 'examinee'
    ORDER BY c.numeric_value ASC
  LOOP
    IF v_cls.numeric_value = 10 OR LOWER(TRIM(v_cls.name)) IN ('10', 'ten', 'class 10') THEN
      SELECT id, name INTO v_next_cls
      FROM public.classes
      WHERE LOWER(TRIM(name)) = 'examinee';
      IF v_next_cls.id IS NULL THEN
        v_next_cls.name := 'Examinee (will be created)';
      END IF;
    ELSE
      SELECT id, name INTO v_next_cls
      FROM public.classes
      WHERE numeric_value = v_cls.numeric_value + 1
        AND LOWER(TRIM(name)) != 'examinee';
      IF v_next_cls.id IS NULL THEN
        CONTINUE;
      END IF;
    END IF;

    FOR v_sec IN
      SELECT sec.id, sec.name
      FROM public.sections sec
      WHERE sec.class_id = v_cls.id
      ORDER BY sec.name
    LOOP
      SELECT COALESCE(
        jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'roll', s.roll, 'gender', s.gender)),
        '[]'::jsonb
      )
      INTO v_students_arr
      FROM public.students s
      WHERE s.class_id = v_cls.id
        AND s.section_id = v_sec.id;

      IF jsonb_array_length(v_students_arr) = 0 THEN
        CONTINUE;
      END IF;

      IF v_gender_split_class_nv IS NOT NULL
         AND v_next_cls.id IS NOT NULL
         AND (SELECT numeric_value FROM public.classes WHERE id = v_next_cls.id) >= v_gender_split_class_nv THEN
        v_row := jsonb_build_object(
          'from_class', v_cls.name,
          'from_section', v_sec.name,
          'to_class', COALESCE(v_next_cls.name, 'Unknown'),
          'to_section_boys', 'Boys',
          'to_section_girls', 'Girls',
          'gender_split', TRUE,
          'total_students', jsonb_array_length(v_students_arr),
          'boys_count', (SELECT COUNT(*) FROM public.students WHERE class_id = v_cls.id AND section_id = v_sec.id AND gender = 'Male'),
          'girls_count', (SELECT COUNT(*) FROM public.students WHERE class_id = v_cls.id AND section_id = v_sec.id AND gender = 'Female'),
          'unset_count', (SELECT COUNT(*) FROM public.students WHERE class_id = v_cls.id AND section_id = v_sec.id AND (gender IS NULL OR gender = ''))
        );
      ELSE
        v_row := jsonb_build_object(
          'from_class', v_cls.name,
          'from_section', v_sec.name,
          'to_class', COALESCE(v_next_cls.name, 'Unknown'),
          'to_section', v_sec.name,
          'gender_split', FALSE,
          'total_students', jsonb_array_length(v_students_arr)
        );
      END IF;

      v_transitions := v_transitions || v_row;

      IF LOWER(TRIM(COALESCE(v_next_cls.name, ''))) = 'examinee' THEN
        v_total_examinee := v_total_examinee + jsonb_array_length(v_students_arr);
      ELSE
        v_total_promote := v_total_promote + jsonb_array_length(v_students_arr);
      END IF;
    END LOOP;
  END LOOP;

  RETURN jsonb_build_object(
    'current_academic_year', v_current_year,
    'next_academic_year', v_next_year,
    'already_promoted', v_already_promoted,
    'transitions', v_transitions,
    'examinee_to_archive', v_archive_list,
    'total_promote', v_total_promote,
    'total_new_examinee', v_total_examinee,
    'total_archive', v_total_archive
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.perform_yearly_promotion(p_target_year TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school RECORD;
  v_current_year TEXT;
  v_next_year TEXT;
  v_examinee_class_id UUID;
  v_gender_split_class_id UUID;
  v_gender_split_nv INTEGER;
  v_cls RECORD;
  v_next_cls_id UUID;
  v_sec RECORD;
  v_stu RECORD;
  v_target_section_id UUID;
  v_boys_section_id UUID;
  v_girls_section_id UUID;
  v_sorted_students RECORD;
  v_roll_counter INTEGER;
  v_promoted INTEGER := 0;
  v_archived INTEGER := 0;
  v_new_examinee INTEGER := 0;
  v_snapshot JSONB;
  v_log_id UUID;
  v_marks_snap JSONB;
  v_is_class_ten BOOLEAN;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  SELECT id, current_academic_year, last_promotion_year, gender_split_class_id
  INTO v_school
  FROM public.school_info
  LIMIT 1;

  IF v_school.id IS NULL THEN
    RAISE EXCEPTION 'School info not configured';
  END IF;

  v_current_year := COALESCE(NULLIF(v_school.current_academic_year, ''), EXTRACT(YEAR FROM NOW())::TEXT);
  IF v_school.last_promotion_year IS NOT NULL AND v_school.last_promotion_year = v_current_year THEN
    RAISE EXCEPTION 'Promotion already completed for year %. Cannot run twice.', v_current_year;
  END IF;

  v_next_year := COALESCE(p_target_year, (COALESCE(v_current_year::INTEGER, EXTRACT(YEAR FROM NOW())::INTEGER) + 1)::TEXT);
  v_gender_split_class_id := v_school.gender_split_class_id;

  IF v_gender_split_class_id IS NOT NULL THEN
    SELECT numeric_value INTO v_gender_split_nv
    FROM public.classes
    WHERE id = v_gender_split_class_id;
  END IF;

  SELECT jsonb_build_object(
    'students', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', s.id,
        'student_id', s.student_id,
        'class_id', s.class_id,
        'section_id', s.section_id,
        'roll', s.roll,
        'name', s.name,
        'gender', s.gender,
        'father_name', s.father_name,
        'mother_name', s.mother_name,
        'date_of_birth', s.date_of_birth,
        'phone', s.phone,
        'address', s.address,
        'blood_group', s.blood_group,
        'group_name', s.group_name,
        'residence_type', s.residence_type,
        'uses_transport', s.uses_transport,
        'transport_route', s.transport_route,
        'pickup_point', s.pickup_point,
        'vehicle_no', s.vehicle_no,
        'dormitory_info', s.dormitory_info,
        'advance_balance', s.advance_balance
      ))
      FROM public.students s
    ), '[]'::jsonb),
    'school_info', jsonb_build_object(
      'current_academic_year', v_school.current_academic_year,
      'last_promotion_year', v_school.last_promotion_year
    )
  ) INTO v_snapshot;

  SELECT id INTO v_examinee_class_id
  FROM public.classes
  WHERE LOWER(TRIM(name)) = 'examinee';

  IF v_examinee_class_id IS NULL THEN
    INSERT INTO public.classes (name, numeric_value)
    VALUES ('Examinee', 999)
    RETURNING id INTO v_examinee_class_id;
  END IF;

  FOR v_stu IN
    SELECT s.*, sec.name AS section_name, c.name AS class_name
    FROM public.students s
    JOIN public.sections sec ON sec.id = s.section_id
    JOIN public.classes c ON c.id = s.class_id
    WHERE s.class_id = v_examinee_class_id
  LOOP
    SELECT COALESCE(
      jsonb_agg(jsonb_build_object(
        'exam_id', m.exam_id,
        'subject_id', m.subject_id,
        'academic_year', m.academic_year,
        'theory', m.theory,
        'mcq', m.mcq,
        'practical', m.practical,
        'total', m.total
      )),
      '[]'::jsonb
    ) INTO v_marks_snap
    FROM public.marks m
    WHERE m.student_id = v_stu.id;

    INSERT INTO public.archived_students (
      original_student_id, student_id_text, class_name, section_name, roll, name,
      gender, father_name, mother_name, date_of_birth, phone, address, blood_group, group_name,
      final_total_marks, final_total_full_marks, final_gpa, final_grade, final_position,
      marks_snapshot, old_class_id, old_section_id, archived_year
    )
    SELECT
      v_stu.id, v_stu.student_id, v_stu.class_name, v_stu.section_name, v_stu.roll, v_stu.name,
      v_stu.gender, v_stu.father_name, v_stu.mother_name, v_stu.date_of_birth, v_stu.phone, v_stu.address, v_stu.blood_group, v_stu.group_name,
      COALESCE(fr.total_marks, 0), COALESCE(fr.total_full_marks, 0), COALESCE(fr.gpa, 0), COALESCE(fr.grade, ''), fr.position,
      v_marks_snap, v_stu.class_id, v_stu.section_id, v_current_year
    FROM (SELECT 1) AS dummy
    LEFT JOIN public.final_results fr
      ON fr.student_id = v_stu.id AND fr.academic_year = v_current_year;

    DELETE FROM public.students WHERE id = v_stu.id;
    v_archived := v_archived + 1;
  END LOOP;

  FOR v_cls IN
    SELECT c.id, c.name, c.numeric_value
    FROM public.classes c
    WHERE c.numeric_value IS NOT NULL
      AND LOWER(TRIM(c.name)) != 'examinee'
    ORDER BY c.numeric_value DESC
  LOOP
    v_is_class_ten := (v_cls.numeric_value = 10) OR LOWER(TRIM(v_cls.name)) IN ('10', 'ten', 'class 10');
    IF v_is_class_ten THEN
      v_next_cls_id := v_examinee_class_id;
    ELSE
      SELECT id INTO v_next_cls_id
      FROM public.classes
      WHERE numeric_value = v_cls.numeric_value + 1
        AND LOWER(TRIM(name)) != 'examinee';
      IF v_next_cls_id IS NULL THEN
        CONTINUE;
      END IF;
    END IF;

    FOR v_sec IN
      SELECT sec.id, sec.name
      FROM public.sections sec
      WHERE sec.class_id = v_cls.id
      ORDER BY sec.name
    LOOP
      IF v_gender_split_class_id IS NOT NULL
         AND v_gender_split_nv IS NOT NULL
         AND (SELECT numeric_value FROM public.classes WHERE id = v_next_cls_id) >= v_gender_split_nv
         AND v_next_cls_id != v_examinee_class_id THEN

        SELECT id INTO v_boys_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND LOWER(TRIM(name)) = 'boys';
        IF v_boys_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, 'Boys') RETURNING id INTO v_boys_section_id;
        END IF;

        SELECT id INTO v_girls_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND LOWER(TRIM(name)) = 'girls';
        IF v_girls_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, 'Girls') RETURNING id INTO v_girls_section_id;
        END IF;

        v_roll_counter := COALESCE((SELECT MAX(s.roll::INTEGER) FROM public.students s WHERE s.class_id = v_next_cls_id AND s.section_id = v_boys_section_id), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id AND s.gender = 'Male'
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students SET class_id = v_next_cls_id, section_id = v_boys_section_id, roll = v_roll_counter::TEXT WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;

        v_roll_counter := COALESCE((SELECT MAX(s.roll::INTEGER) FROM public.students s WHERE s.class_id = v_next_cls_id AND s.section_id = v_girls_section_id), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id AND s.gender = 'Female'
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students SET class_id = v_next_cls_id, section_id = v_girls_section_id, roll = v_roll_counter::TEXT WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;

        SELECT id INTO v_target_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND name = v_sec.name;
        IF v_target_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, v_sec.name) RETURNING id INTO v_target_section_id;
        END IF;

        v_roll_counter := COALESCE((SELECT MAX(s.roll::INTEGER) FROM public.students s WHERE s.class_id = v_next_cls_id AND s.section_id = v_target_section_id), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id AND (s.gender IS NULL OR s.gender = '')
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students SET class_id = v_next_cls_id, section_id = v_target_section_id, roll = v_roll_counter::TEXT WHERE id = v_sorted_students.id;
          v_promoted := v_promoted + 1;
        END LOOP;
      ELSE
        SELECT id INTO v_target_section_id
        FROM public.sections
        WHERE class_id = v_next_cls_id AND name = v_sec.name;
        IF v_target_section_id IS NULL THEN
          INSERT INTO public.sections (class_id, name) VALUES (v_next_cls_id, v_sec.name) RETURNING id INTO v_target_section_id;
        END IF;

        v_roll_counter := 0;
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
          ORDER BY COALESCE(fr.total_marks, -1) DESC, s.name ASC
        LOOP
          v_roll_counter := v_roll_counter + 1;
          UPDATE public.students SET class_id = v_next_cls_id, section_id = v_target_section_id, roll = v_roll_counter::TEXT WHERE id = v_sorted_students.id;
          IF v_next_cls_id = v_examinee_class_id THEN
            v_new_examinee := v_new_examinee + 1;
          END IF;
          v_promoted := v_promoted + 1;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;

  UPDATE public.school_info
  SET current_academic_year = v_next_year,
      last_promotion_year = v_current_year
  WHERE id = v_school.id;

  INSERT INTO public.promotion_logs (
    academic_year_from, academic_year_to, promoted_count, archived_count, examinee_count, snapshot
  )
  VALUES (
    v_current_year, v_next_year, v_promoted, v_archived, v_new_examinee, v_snapshot
  )
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'promotion_log_id', v_log_id,
    'promoted', v_promoted,
    'archived', v_archived,
    'new_examinee', v_new_examinee,
    'academic_year_from', v_current_year,
    'academic_year_to', v_next_year
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_yearly_promotion(p_log_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log RECORD;
  v_stu JSONB;
  v_school_snap JSONB;
  v_restored INTEGER := 0;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND COALESCE(public.profile_role(), '') NOT IN ('super_admin', 'admin') THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  SELECT * INTO v_log FROM public.promotion_logs WHERE id = p_log_id;
  IF v_log.id IS NULL THEN
    RAISE EXCEPTION 'Promotion log not found';
  END IF;
  IF v_log.is_undone THEN
    RAISE EXCEPTION 'This promotion has already been undone';
  END IF;
  IF v_log.performed_at < NOW() - INTERVAL '24 hours' THEN
    RAISE EXCEPTION 'Undo window expired. Promotion can only be undone within 24 hours.';
  END IF;

  v_school_snap := v_log.snapshot -> 'school_info';
  UPDATE public.school_info
  SET current_academic_year = v_school_snap ->> 'current_academic_year',
      last_promotion_year = v_school_snap ->> 'last_promotion_year'
  WHERE id IS NOT NULL;

  DELETE FROM public.archived_students WHERE archived_year = v_log.academic_year_from;

  FOR v_stu IN SELECT * FROM jsonb_array_elements(v_log.snapshot -> 'students')
  LOOP
    IF EXISTS (SELECT 1 FROM public.students WHERE id = (v_stu ->> 'id')::UUID) THEN
      UPDATE public.students
      SET class_id = (v_stu ->> 'class_id')::UUID,
          section_id = (v_stu ->> 'section_id')::UUID,
          roll = v_stu ->> 'roll',
          residence_type = COALESCE(NULLIF(v_stu ->> 'residence_type', ''), residence_type),
          uses_transport = COALESCE((v_stu ->> 'uses_transport')::BOOLEAN, uses_transport),
          transport_route = COALESCE(v_stu ->> 'transport_route', transport_route),
          pickup_point = COALESCE(v_stu ->> 'pickup_point', pickup_point),
          vehicle_no = COALESCE(v_stu ->> 'vehicle_no', vehicle_no),
          dormitory_info = COALESCE(v_stu ->> 'dormitory_info', dormitory_info),
          advance_balance = COALESCE((v_stu ->> 'advance_balance')::NUMERIC, advance_balance)
      WHERE id = (v_stu ->> 'id')::UUID;
    ELSE
      INSERT INTO public.students (
        id, student_id, class_id, section_id, roll, name,
        gender, father_name, mother_name, date_of_birth, phone, address, blood_group, group_name,
        residence_type, uses_transport, transport_route, pickup_point, vehicle_no, dormitory_info, advance_balance
      )
      VALUES (
        (v_stu ->> 'id')::UUID,
        v_stu ->> 'student_id',
        (v_stu ->> 'class_id')::UUID,
        (v_stu ->> 'section_id')::UUID,
        v_stu ->> 'roll',
        v_stu ->> 'name',
        COALESCE(v_stu ->> 'gender', ''),
        COALESCE(v_stu ->> 'father_name', ''),
        COALESCE(v_stu ->> 'mother_name', ''),
        COALESCE(v_stu ->> 'date_of_birth', ''),
        COALESCE(v_stu ->> 'phone', ''),
        COALESCE(v_stu ->> 'address', ''),
        COALESCE(v_stu ->> 'blood_group', ''),
        v_stu ->> 'group_name',
        COALESCE(NULLIF(v_stu ->> 'residence_type', ''), 'non_residential'),
        COALESCE((v_stu ->> 'uses_transport')::BOOLEAN, FALSE),
        COALESCE(v_stu ->> 'transport_route', ''),
        COALESCE(v_stu ->> 'pickup_point', ''),
        COALESCE(v_stu ->> 'vehicle_no', ''),
        COALESCE(v_stu ->> 'dormitory_info', ''),
        COALESCE((v_stu ->> 'advance_balance')::NUMERIC, 0)
      )
      ON CONFLICT (id) DO UPDATE SET
        class_id = EXCLUDED.class_id,
        section_id = EXCLUDED.section_id,
        roll = EXCLUDED.roll,
        residence_type = EXCLUDED.residence_type,
        uses_transport = EXCLUDED.uses_transport,
        transport_route = EXCLUDED.transport_route,
        pickup_point = EXCLUDED.pickup_point,
        vehicle_no = EXCLUDED.vehicle_no,
        dormitory_info = EXCLUDED.dormitory_info,
        advance_balance = EXCLUDED.advance_balance;
    END IF;
    v_restored := v_restored + 1;
  END LOOP;

  UPDATE public.promotion_logs
  SET is_undone = TRUE,
      undone_at = NOW()
  WHERE id = p_log_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'restored', v_restored,
    'academic_year_restored', v_school_snap ->> 'current_academic_year'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_yearly_promotion() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_yearly_promotion() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.perform_yearly_promotion(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perform_yearly_promotion(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.undo_yearly_promotion(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.undo_yearly_promotion(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. Lock down RLS policies across staff, finance, academic, and exam tables
-- ------------------------------------------------------------------------------

-- 5a. staffs: SELECT for all authenticated; write restricted to super_admin, admin
DO $$
BEGIN
  IF to_regclass('public.staffs') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.staffs ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staffs" ON public.staffs';
    EXECUTE 'DROP POLICY IF EXISTS "staffs_finance_access" ON public.staffs';
    EXECUTE 'DROP POLICY IF EXISTS "staffs_select" ON public.staffs';
    EXECUTE 'DROP POLICY IF EXISTS "staffs_insert" ON public.staffs';
    EXECUTE 'DROP POLICY IF EXISTS "staffs_update" ON public.staffs';
    EXECUTE 'DROP POLICY IF EXISTS "staffs_delete" ON public.staffs';

    EXECUTE 'CREATE POLICY "staffs_select" ON public.staffs
               FOR SELECT TO authenticated USING (true)';
    EXECUTE 'CREATE POLICY "staffs_insert" ON public.staffs
               FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))';
    EXECUTE 'CREATE POLICY "staffs_update" ON public.staffs
               FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin''))';
    EXECUTE 'CREATE POLICY "staffs_delete" ON public.staffs
               FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin''))';
  END IF;
END $$;

-- 5b. Salary & student ledger tables: ALL operations restricted to finance roles only
DO $$
BEGIN
  IF to_regclass('public.staff_salary_configs') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.staff_salary_configs ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staff_salary_configs" ON public.staff_salary_configs';
    EXECUTE 'DROP POLICY IF EXISTS "staff_salary_configs_finance_access" ON public.staff_salary_configs';
    EXECUTE 'CREATE POLICY "staff_salary_configs_finance_access" ON public.staff_salary_configs
               FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;

  IF to_regclass('public.staff_salary_payments') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.staff_salary_payments ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "Allow authenticated access to staff_salary_payments" ON public.staff_salary_payments';
    EXECUTE 'DROP POLICY IF EXISTS "staff_salary_payments_finance_access" ON public.staff_salary_payments';
    EXECUTE 'CREATE POLICY "staff_salary_payments_finance_access" ON public.staff_salary_payments
               FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;

  IF to_regclass('public.staff_salary_config') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.staff_salary_config ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "finance_staff_config_select" ON public.staff_salary_config';
    EXECUTE 'DROP POLICY IF EXISTS "finance_staff_config_write" ON public.staff_salary_config';
    EXECUTE 'DROP POLICY IF EXISTS "finance_staff_config_update" ON public.staff_salary_config';
    EXECUTE 'DROP POLICY IF EXISTS "finance_staff_config_delete" ON public.staff_salary_config';
    EXECUTE 'DROP POLICY IF EXISTS "staff_salary_config_finance_access" ON public.staff_salary_config';
    EXECUTE 'CREATE POLICY "staff_salary_config_finance_access" ON public.staff_salary_config
               FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;

  IF to_regclass('public.student_ledger') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.student_ledger ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "student_ledger_select" ON public.student_ledger';
    EXECUTE 'DROP POLICY IF EXISTS "student_ledger_write" ON public.student_ledger';
    EXECUTE 'DROP POLICY IF EXISTS "student_ledger_finance_access" ON public.student_ledger';
    EXECUTE 'CREATE POLICY "student_ledger_finance_access" ON public.student_ledger
               FOR ALL TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''accountant''))';
  END IF;
END $$;

-- 5c. students: Remove accountant write access; preserve scoped class_teacher access
DROP POLICY IF EXISTS "auth_rw_students" ON public.students;
DROP POLICY IF EXISTS "students_select" ON public.students;
DROP POLICY IF EXISTS "students_insert" ON public.students;
DROP POLICY IF EXISTS "students_update" ON public.students;
DROP POLICY IF EXISTS "students_delete" ON public.students;

CREATE POLICY "students_select" ON public.students
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = students.class_id
          AND cta.section_id = students.section_id
      )
    )
  );

CREATE POLICY "students_insert" ON public.students
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = students.class_id
          AND cta.section_id = students.section_id
      )
    )
  );

CREATE POLICY "students_update" ON public.students
  FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = students.class_id
          AND cta.section_id = students.section_id
      )
    )
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = students.class_id
          AND cta.section_id = students.section_id
      )
    )
  );

CREATE POLICY "students_delete" ON public.students
  FOR DELETE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = students.class_id
          AND cta.section_id = students.section_id
      )
    )
  );

-- 5d. sheet_configs: Remove accountant write access; preserve scoped class_teacher access
DROP POLICY IF EXISTS "auth_rw_sheet_configs" ON public.sheet_configs;
DROP POLICY IF EXISTS "sheet_configs_select" ON public.sheet_configs;
DROP POLICY IF EXISTS "sheet_configs_insert" ON public.sheet_configs;
DROP POLICY IF EXISTS "sheet_configs_update" ON public.sheet_configs;
DROP POLICY IF EXISTS "sheet_configs_delete" ON public.sheet_configs;

CREATE POLICY "sheet_configs_select" ON public.sheet_configs
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = sheet_configs.class_id
          AND cta.section_id = sheet_configs.section_id
      )
    )
  );

CREATE POLICY "sheet_configs_insert" ON public.sheet_configs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = sheet_configs.class_id
          AND cta.section_id = sheet_configs.section_id
      )
    )
  );

CREATE POLICY "sheet_configs_update" ON public.sheet_configs
  FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = sheet_configs.class_id
          AND cta.section_id = sheet_configs.section_id
      )
    )
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = sheet_configs.class_id
          AND cta.section_id = sheet_configs.section_id
      )
    )
  );

CREATE POLICY "sheet_configs_delete" ON public.sheet_configs
  FOR DELETE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = sheet_configs.class_id
          AND cta.section_id = sheet_configs.section_id
      )
    )
  );

-- 5e. final_result_details: Remove accountant write access; write only for exam roles
DROP POLICY IF EXISTS "auth_rw_final_result_details" ON public.final_result_details;
DROP POLICY IF EXISTS "final_result_details_select" ON public.final_result_details;
DROP POLICY IF EXISTS "final_result_details_insert" ON public.final_result_details;
DROP POLICY IF EXISTS "final_result_details_update" ON public.final_result_details;
DROP POLICY IF EXISTS "final_result_details_delete" ON public.final_result_details;
DROP POLICY IF EXISTS "final_result_details_modify" ON public.final_result_details;

CREATE POLICY "final_result_details_select" ON public.final_result_details
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.final_results fr
        JOIN public.students s ON s.id = fr.student_id
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE fr.id = final_result_details.final_result_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "final_result_details_insert" ON public.final_result_details
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "final_result_details_update" ON public.final_result_details
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "final_result_details_delete" ON public.final_result_details
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 5f. exam_routine_configs: Drop permissive insert policy; restrict writes to exam roles
DROP POLICY IF EXISTS "exam_routine_configs_select" ON public.exam_routine_configs;
DROP POLICY IF EXISTS "exam_routine_configs_modify" ON public.exam_routine_configs;
DROP POLICY IF EXISTS "exam_routine_configs_insert" ON public.exam_routine_configs;
DROP POLICY IF EXISTS "exam_routine_configs_update" ON public.exam_routine_configs;
DROP POLICY IF EXISTS "exam_routine_configs_delete" ON public.exam_routine_configs;

CREATE POLICY "exam_routine_configs_select" ON public.exam_routine_configs
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "exam_routine_configs_insert" ON public.exam_routine_configs
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "exam_routine_configs_update" ON public.exam_routine_configs
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "exam_routine_configs_delete" ON public.exam_routine_configs
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

-- 5g. exam_seat_plans & exam_duties: Restore SELECT policy for authenticated users
DO $$
BEGIN
  IF to_regclass('public.exam_seat_plans') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.exam_seat_plans ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_select" ON public.exam_seat_plans';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_insert" ON public.exam_seat_plans';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_update" ON public.exam_seat_plans';
    EXECUTE 'DROP POLICY IF EXISTS "exam_seat_plans_delete" ON public.exam_seat_plans';

    EXECUTE 'CREATE POLICY "exam_seat_plans_select" ON public.exam_seat_plans
               FOR SELECT TO authenticated USING (true)';
    EXECUTE 'CREATE POLICY "exam_seat_plans_insert" ON public.exam_seat_plans
               FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_seat_plans_update" ON public.exam_seat_plans
               FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_seat_plans_delete" ON public.exam_seat_plans
               FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
  END IF;

  IF to_regclass('public.exam_duties') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.exam_duties ENABLE ROW LEVEL SECURITY';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_select" ON public.exam_duties';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_insert" ON public.exam_duties';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_update" ON public.exam_duties';
    EXECUTE 'DROP POLICY IF EXISTS "exam_duties_delete" ON public.exam_duties';

    EXECUTE 'CREATE POLICY "exam_duties_select" ON public.exam_duties
               FOR SELECT TO authenticated USING (true)';
    EXECUTE 'CREATE POLICY "exam_duties_insert" ON public.exam_duties
               FOR INSERT TO authenticated
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_duties_update" ON public.exam_duties
               FOR UPDATE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))
               WITH CHECK (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
    EXECUTE 'CREATE POLICY "exam_duties_delete" ON public.exam_duties
               FOR DELETE TO authenticated
               USING (public.profile_role() IN (''super_admin'', ''admin'', ''exam_controller''))';
  END IF;
END $$;

-- 5h. results, final_results, attendance_records: Restore scoped SELECT policies
DROP POLICY IF EXISTS "auth_rw_results" ON public.results;
DROP POLICY IF EXISTS "results_select" ON public.results;
DROP POLICY IF EXISTS "results_modify" ON public.results;
DROP POLICY IF EXISTS "results_insert" ON public.results;
DROP POLICY IF EXISTS "results_update" ON public.results;
DROP POLICY IF EXISTS "results_delete" ON public.results;

CREATE POLICY "results_select" ON public.results
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = results.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "results_insert" ON public.results
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "results_update" ON public.results
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "results_delete" ON public.results
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

DROP POLICY IF EXISTS "auth_rw_final_results" ON public.final_results;
DROP POLICY IF EXISTS "final_results_select" ON public.final_results;
DROP POLICY IF EXISTS "final_results_modify" ON public.final_results;
DROP POLICY IF EXISTS "final_results_insert" ON public.final_results;
DROP POLICY IF EXISTS "final_results_update" ON public.final_results;
DROP POLICY IF EXISTS "final_results_delete" ON public.final_results;

CREATE POLICY "final_results_select" ON public.final_results
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1
        FROM public.students s
        JOIN public.class_teacher_assignments cta
          ON cta.class_id = s.class_id AND cta.section_id = s.section_id
        WHERE s.id = final_results.student_id
          AND cta.user_id = auth.uid()
      )
    )
  );

CREATE POLICY "final_results_insert" ON public.final_results
  FOR INSERT TO authenticated
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "final_results_update" ON public.final_results
  FOR UPDATE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'))
  WITH CHECK (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

CREATE POLICY "final_results_delete" ON public.final_results
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin', 'exam_controller'));

DROP POLICY IF EXISTS "auth_rw_attendance_records" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_select" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_insert" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_update" ON public.attendance_records;
DROP POLICY IF EXISTS "attendance_records_delete" ON public.attendance_records;

CREATE POLICY "attendance_records_select" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin', 'exam_controller', 'accountant')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = attendance_records.class_id
          AND cta.section_id = attendance_records.section_id
      )
    )
  );

CREATE POLICY "attendance_records_insert" ON public.attendance_records
  FOR INSERT TO authenticated
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = attendance_records.class_id
          AND cta.section_id = attendance_records.section_id
      )
    )
  );

CREATE POLICY "attendance_records_update" ON public.attendance_records
  FOR UPDATE TO authenticated
  USING (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = attendance_records.class_id
          AND cta.section_id = attendance_records.section_id
      )
    )
  )
  WITH CHECK (
    public.profile_role() IN ('super_admin', 'admin')
    OR (
      public.profile_role() = 'class_teacher'
      AND EXISTS (
        SELECT 1 FROM public.class_teacher_assignments cta
        WHERE cta.user_id = auth.uid()
          AND cta.class_id = attendance_records.class_id
          AND cta.section_id = attendance_records.section_id
      )
    )
  );

CREATE POLICY "attendance_records_delete" ON public.attendance_records
  FOR DELETE TO authenticated
  USING (public.profile_role() IN ('super_admin', 'admin'));

-- ------------------------------------------------------------------------------
-- 6. Prevent duplicate gateway transaction IDs on payment_orders
-- ------------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_gateway_tx_unique
  ON public.payment_orders (gateway, gateway_transaction_id)
  WHERE gateway_transaction_id IS NOT NULL;

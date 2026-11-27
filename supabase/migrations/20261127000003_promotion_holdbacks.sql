-- ============================================================================
-- Migration: 20261127000003_promotion_holdbacks.sql
-- Purpose:   Support selective per-student holdbacks during yearly promotion
--            so failing/retained students remain in their current class while
--            remaining classmates advance normally.
-- ============================================================================

DROP FUNCTION IF EXISTS public.perform_yearly_promotion(TEXT);

CREATE OR REPLACE FUNCTION public.perform_yearly_promotion(
  p_target_year TEXT DEFAULT NULL,
  p_holdback_student_ids UUID[] DEFAULT ARRAY[]::UUID[]
)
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
  v_holdback_ids UUID[] := COALESCE(p_holdback_student_ids, ARRAY[]::UUID[]);
  v_held_back INTEGER := 0;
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

  IF COALESCE(array_length(v_holdback_ids, 1), 0) > 0 THEN
    SELECT COUNT(*)::INTEGER INTO v_held_back
    FROM public.students
    WHERE id = ANY(v_holdback_ids);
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
      AND NOT (s.id = ANY(v_holdback_ids))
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
            AND NOT (s.id = ANY(v_holdback_ids))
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
            AND NOT (s.id = ANY(v_holdback_ids))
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
            AND NOT (s.id = ANY(v_holdback_ids))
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

        v_roll_counter := COALESCE((SELECT MAX(s.roll::INTEGER) FROM public.students s WHERE s.class_id = v_next_cls_id AND s.section_id = v_target_section_id), 0);
        FOR v_sorted_students IN
          SELECT s.id
          FROM public.students s
          LEFT JOIN public.final_results fr ON fr.student_id = s.id AND fr.class_id = v_cls.id AND fr.academic_year = v_current_year
          WHERE s.class_id = v_cls.id AND s.section_id = v_sec.id
            AND NOT (s.id = ANY(v_holdback_ids))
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
    'held_back', v_held_back,
    'academic_year_from', v_current_year,
    'academic_year_to', v_next_year
  );
END;
$$;

REVOKE ALL ON FUNCTION public.perform_yearly_promotion(TEXT, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perform_yearly_promotion(TEXT, UUID[]) TO authenticated, service_role;

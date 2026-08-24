import { createServerSupabaseClient } from "@/lib/supabase/server";

/** Row shape returned by the marks + students join. */
export interface MarkWithStudentRow {
  id: string;
  student_id: string;
  exam_id: string;
  subject_id: string;
  academic_year: string;
  theory: number | null;
  mcq: number | null;
  practical: number | null;
  total: number | null;
  students: {
    id: string;
    name: string;
    roll: string;
  } | null;
}

export interface FormattedMark extends Omit<MarkWithStudentRow, "students"> {
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  students: ({ id: string; name: string; roll: string; roll_number: string }) | null;
}

export async function getMarksForExamAndSubject(examId: string, subjectId: string): Promise<FormattedMark[]> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("marks")
    .select(`
      id,
      student_id,
      exam_id,
      subject_id,
      academic_year,
      theory,
      mcq,
      practical,
      total,
      students ( id, name, roll )
    `)
    .eq("exam_id", examId)
    .eq("subject_id", subjectId);

  if (error) throw error;

  return ((data ?? []) as unknown as MarkWithStudentRow[]).map((m) => ({
    ...m,
    theory_marks: m.theory,
    practical_marks: m.practical,
    total_marks: m.total,
    students: m.students
      ? {
          ...m.students,
          roll_number: m.students.roll,
        }
      : null,
  }));
}

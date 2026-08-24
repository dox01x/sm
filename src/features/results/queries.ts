import { createServerSupabaseClient } from "@/lib/supabase/server";

/** Row shape returned by the marks + students/exams/subjects join. */
interface MarkDetailRow {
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
    class_id: string;
    classes: { id: string; name: string } | null;
    sections: { id: string; name: string } | null;
  } | null;
  exams: {
    id: string;
    name: string;
    term: number | null;
    exam_type: string;
  } | null;
  subjects: {
    id: string;
    name: string;
    full_marks: number;
    pass_marks: number;
  } | null;
}

export interface StudentResultDetail extends Omit<MarkDetailRow, "students"> {
  theory_marks: number | null;
  practical_marks: number | null;
  total_marks: number | null;
  students:
    | (NonNullable<MarkDetailRow["students"]> & { roll_number: string })
    | null;
}

export async function getStudentResultDetail(
  examId: string,
  studentId: string
): Promise<StudentResultDetail[]> {
  const supabase = await createServerSupabaseClient();
  const { data: marks, error: marksError } = await supabase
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
      students ( id, name, roll, class_id, classes ( id, name ), sections ( id, name ) ),
      exams ( id, name, term, exam_type ),
      subjects ( id, name, full_marks, pass_marks )
    `)
    .eq("exam_id", examId)
    .eq("student_id", studentId);

  if (marksError) throw marksError;

  return ((marks ?? []) as unknown as MarkDetailRow[]).map((m) => ({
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

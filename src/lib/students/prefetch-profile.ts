import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type {
  AttendanceRecord,
  Class,
  Database,
  Exam,
  Result,
  SchoolInfo,
  Section,
  Student,
} from "@/lib/database.types";
import { getCachedExamConfigs, getCachedSchoolInfo, subscribeMasterCacheInvalidation } from "@/lib/cache/master-data-cache";
import { getDhakaDateString, getDhakaYearMonth } from "@/lib/date-utils";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import type { FeeDetailItem } from "@/types/finance";

export type SubjectMark = {
  subjectId: string;
  subjectName: string;
  examId: string;
  total: number;
  passMark: number;
  fullMark: number;
};

export interface StudentFeeRow {
  id?: string;
  receipt_number: string;
  amount_due: number;
  amount_paid: number;
  discount?: number | null;
  fine?: number | null;
  payment_date: string | null;
  fee_type: string;
  status?: string;
  note?: string | null;
  void_reason?: string | null;
  fee_details?: FeeDetailItem[];
}

export function mapSubjectMarks(
  rows: ReadonlyArray<{
    subject_id: string;
    exam_id: string;
    total: number | null;
    subjects?:
      | { name?: string | null; pass_marks?: number | null; full_marks?: number | null }
      | Array<{ name?: string | null; pass_marks?: number | null; full_marks?: number | null }>
      | null;
  }> | null | undefined,
  examConfigs?: ReadonlyArray<{ exam_id: string; subject_id: string; full_marks?: number | null; pass_marks?: number | null; weight_percent?: number | null }> | null,
  exams?: ReadonlyArray<Pick<Exam, "id" | "exam_type">> | null
): SubjectMark[] {
  const configMap = new Map<string, { full_marks: number; pass_marks?: number | null; weight_percent: number }>();
  for (const cfg of examConfigs || []) {
    configMap.set(`${cfg.exam_id}:${cfg.subject_id}`, {
      full_marks: Number(cfg.full_marks || 0),
      pass_marks: cfg.pass_marks != null ? Number(cfg.pass_marks) : null,
      weight_percent: Number(cfg.weight_percent ?? 100),
    });
  }
  const examMap = new Map<string, Pick<Exam, "id" | "exam_type">>();
  for (const ex of exams || []) {
    examMap.set(ex.id, ex);
  }

  return (rows || []).map((m) => {
    const subj = Array.isArray(m.subjects) ? m.subjects[0] : m.subjects;
    const cfg = configMap.get(`${m.exam_id}:${m.subject_id}`) ?? null;
    const exam = examMap.get(m.exam_id) ?? null;
    const resolved = resolveEffectiveExamSubjectMarks({
      subject: {
        full_marks: Number(subj?.full_marks ?? 0),
        pass_marks: Number(subj?.pass_marks ?? 0),
      },
      exam: exam ? { exam_type: exam.exam_type } : null,
      examConfig: cfg,
      applyWeight: false,
    });
    return {
      subjectId: m.subject_id,
      subjectName: subj?.name || "-",
      examId: m.exam_id,
      total: Number(m.total || 0),
      passMark: resolved.passMarks,
      fullMark: resolved.fullMarks,
    };
  });
}

export interface MasterData {
  classes: Class[];
  sections: Section[];
  exams: Exam[];
  examConfigs: { exam_id: string; subject_id: string; full_marks: number; pass_marks?: number | null; weight_percent: number }[];
  schoolInfo: SchoolInfo | null;
  feeStructures: { class_name: string; fee_type: string; amount: number }[];
  timestamp: number;
}

let masterDataCache: MasterData | null = null;
const MASTER_DATA_TTL = 5 * 60 * 1000;

export function getCachedMasterDataSnapshot(): MasterData | null {
  return masterDataCache;
}

export async function getMasterData(supabase: SupabaseClient<Database>): Promise<MasterData> {
  const now = Date.now();
  if (masterDataCache && now - masterDataCache.timestamp < MASTER_DATA_TTL) {
    return masterDataCache;
  }

  const cachedSchoolInfo = await getCachedSchoolInfo();
  const currentYearStr =
    cachedSchoolInfo?.current_academic_year?.trim() || String(getDhakaYearMonth().year);
  const [classesRes, sectionsRes, examsRes, examConfigs, feeStructRes] = await Promise.all([
    supabase.from("classes").select("id,name,numeric_value,created_at").order("numeric_value"),
    supabase.from("sections").select("id,class_id,name,created_at").order("name"),
    supabase.from("exams").select("id,name,exam_type,term,created_at").order("term").order("exam_type"),
    getCachedExamConfigs().catch(() => []),
    supabase
      .from("fee_structure")
      .select("class_name,fee_type,amount")
      .eq("academic_year", currentYearStr)
      .eq("is_active", true),
  ]);

  masterDataCache = {
    classes: classesRes.data || [],
    sections: sectionsRes.data || [],
    exams: examsRes.data || [],
    examConfigs: (examConfigs || []).map((c) => ({
      exam_id: c.exam_id,
      subject_id: c.subject_id,
      full_marks: Number(c.full_marks || 0),
      pass_marks: c.pass_marks != null ? Number(c.pass_marks) : null,
      weight_percent: Number(c.weight_percent ?? 100),
    })),
    schoolInfo: cachedSchoolInfo || null,
    feeStructures: feeStructRes.data || [],
    timestamp: now,
  };
  return masterDataCache;
}

export interface CachedProfile {
  student: Student;
  results: Result[];
  attendance: AttendanceRecord[];
  fees: StudentFeeRow[];
  subjectMarks: SubjectMark[];
  timestamp: number;
}

export const studentProfileCache = new Map<string, CachedProfile>();

subscribeMasterCacheInvalidation(() => {
  masterDataCache = null;
  studentProfileCache.clear();
});

export async function prefetchStudentProfile(studentId: string) {
  if (!studentId) return;
  const cached = studentProfileCache.get(studentId);
  if (cached && Date.now() - cached.timestamp < 120000) return;

  try {
    const supabase = createClient();
    const [studentRes, resultRes, attendanceRes, feeRes, marksRes, master] = await Promise.all([
      supabase
        .from("students")
        .select(
          "id,student_id,class_id,section_id,roll,name,gender,father_name,mother_name,date_of_birth,phone,guardian_email,address,blood_group,group_name,photo_url,residence_type,uses_transport,transport_route,pickup_point,vehicle_no,dormitory_info,created_at"
        )
        .eq("id", studentId)
        .maybeSingle(),
      supabase
        .from("results")
        .select("id,student_id,exam_id,academic_year,total_marks,total_full_marks,percentage,gpa,grade,created_at")
        .eq("student_id", studentId)
        .order("created_at"),
      supabase
        .from("attendance_records")
        .select("id,student_id,class_id,section_id,att_date,status,source,created_at,updated_at")
        .eq("student_id", studentId)
        .lte("att_date", getDhakaDateString())
        .order("att_date", { ascending: false })
        .limit(300),
      supabase
        .from("tuition_payments")
        .select("id,receipt_number,amount_due,amount_paid,discount,fine,payment_date,fee_type,status,note,void_reason")
        .eq("student_id", studentId)
        .order("payment_date", { ascending: false }),
      supabase
        .from("marks")
        .select("student_id,subject_id,exam_id,total,subjects(name,pass_marks,full_marks)")
        .eq("student_id", studentId)
        .order("created_at"),
      getMasterData(supabase),
    ]);

    if (studentRes.data) {
      const processedMarks = mapSubjectMarks(marksRes.data, master.examConfigs, master.exams);

      studentProfileCache.set(studentId, {
        student: studentRes.data,
        results: resultRes.data || [],
        attendance: attendanceRes.data || [],
        fees: feeRes.data || [],
        subjectMarks: processedMarks,
        timestamp: Date.now(),
      });
    }
  } catch {
    // Ignore background prefetch errors
  }
}

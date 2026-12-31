import type { GradingRule } from "@/lib/database.types";
import type { FeeDetailItem } from "@/types/finance";

export interface PortalStudent {
  id: string;
  name: string;
  roll?: string | number;
  student_id?: string;
  phone?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  classes?: { id?: string; name?: string; numeric_value?: number | null } | null;
  sections?: { id?: string; name?: string } | null;
  residence_type?: string | null;
  address?: string | null;
  present_address?: string | null;
  permanent_address?: string | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  gender?: string | null;
  uses_transport?: boolean | null;
  transport_route?: string | null;
  pickup_point?: string | null;
  vehicle_no?: string | null;
  dormitory_info?: string | null;
}

export interface PortalSchoolInfo {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  logo_url?: string;
  established_year?: string | number;
  principal_name?: string;
  current_academic_year?: string;
  detailed_marks?: boolean | null;
  board_evaluation_mode?: string | null;
  board_evaluation_classes?: string[] | null;
  board_evaluation_exam_scope?: string | null;
  board_evaluation_exam_ids?: string[] | null;
  board_subject_pairs?: unknown[] | null;
}

export interface PortalExam {
  id: string;
  name: string;
  exam_type?: string;
  term?: number;
  academic_year?: string;
  start_date?: string;
  end_date?: string;
  is_published?: boolean;
}

export interface PortalSubject {
  id?: string;
  name?: string;
  full_marks?: number;
  pass_marks?: number;
  is_optional?: boolean | null;
}

export interface PortalMark {
  id: string;
  exam_id: string;
  subject_id: string;
  theory?: number | null;
  mcq?: number | null;
  practical?: number | null;
  total?: number | null;
  effective_full_marks?: number | null;
  effective_pass_marks?: number | null;
  effective_components?: {
    hasTheory: boolean;
    hasMcq: boolean;
    hasPractical: boolean;
    theoryMarks: number;
    mcqMarks: number;
    practicalMarks: number;
  } | null;
  subjects?: PortalSubject | null;
  exams?: PortalExam | null;
}

export interface PortalResult {
  id: string;
  exam_id: string;
  gpa?: number | string | null;
  grade?: string | null;
  total_marks?: number | null;
  total_full_marks?: number | null;
  percentage?: number | null;
  position?: number | null;
  created_at?: string | null;
  exams?: PortalExam | null;
}

export interface PortalAttendanceRecord {
  id: string;
  att_date: string;
  status: string;
  source?: string | null;
}

export interface PortalMonthlyAttendance {
  key: string;
  monthName: string;
  year: number;
  total: number;
  present: number;
  late: number;
  absent: number;
  rate: number;
}

export interface PortalPayment {
  id: string;
  receipt_number: string;
  amount_paid: number;
  amount_due?: number;
  discount?: number;
  fine?: number;
  payment_date: string;
  payment_method?: string;
  fee_type?: string;
  month?: number | null;
  year?: number | null;
  status?: string;
  fee_details?: FeeDetailItem[];
}

export interface PortalFeeStructure {
  id: string;
  fee_type: string;
  amount: number;
  description?: string | null;
  is_active?: boolean;
}

export interface PortalMonthBreakdown {
  month: number;
  monthName: string;
  scheduled: number;
  paid: number;
  remaining: number;
  status: "paid" | "partial" | "overdue" | "due" | "upcoming";
}

export interface PortalNonMonthlyFee {
  id: string;
  feeType: string;
  amount: number;
  description?: string | null;
  isPaid: boolean;
}

export interface PortalDuesSummary {
  academicYear: number;
  monthlyTuitionRate: number;
  totalScheduled: number;
  totalPaid: number;
  totalOutstanding: number;
  totalArrears: number;
  isOverdue: boolean;
  months: PortalMonthBreakdown[];
  nonMonthlyFees: PortalNonMonthlyFee[];
}

export interface PortalClassRoutinePeriod {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  subjects?: { id?: string; name?: string } | null;
  teachers?: { id?: string; name?: string; phone?: string; designation?: string } | null;
  rooms?: { id?: string; name?: string; room_type?: string } | null;
}

export interface PortalExamScheduleItem {
  id: string;
  exam_id: string;
  subject_id?: string | null;
  effective_full_marks?: number | null;
  effective_pass_marks?: number | null;
  exam_date: string;
  start_time: string;
  end_time: string;
  exams?: PortalExam | null;
  subjects?: { id?: string; name?: string; full_marks?: number; pass_marks?: number } | null;
  rooms?: { id?: string; name?: string } | null;
  teachers?: { id?: string; name?: string } | null;
}

export interface PortalPerformanceItem {
  examId: string;
  examName: string;
  term?: number | null;
  gpa: number;
  grade: string;
  totalMarks: number;
  totalFullMarks: number;
  percentage: number;
}

export interface PortalSubjectPerformance {
  subjectName: string;
  averagePercentage: number;
  status: "strength" | "average" | "needs_improvement";
}

export interface PortalNotice {
  id: string;
  title: string;
  content: string;
  created_at: string;
  priority?: string | null;
  audience?: string | null;
}

export interface PortalCalendarEvent {
  id: string;
  title: string;
  category: string;
  start_date: string;
  end_date?: string | null;
  is_all_day?: boolean | null;
  start_time?: string | null;
  end_time?: string | null;
  color?: string | null;
  description?: string | null;
}

export interface PortalStudyMaterial {
  id: string;
  material_type: "homework" | "syllabus";
  title: string;
  description: string;
  due_date?: string | null;
  attachment_url?: string | null;
  created_by_name?: string | null;
  created_at: string;
  subjects?: { name?: string } | null;
}

export interface PortalHifzLog {
  id: string;
  log_date: string;
  track_type: string;
  para_number?: number | null;
  surah_name?: string | null;
  sabaq?: string | null;
  sabqi?: string | null;
  amukhta?: string | null;
  lines_memorized: number;
  quality_rating: string;
  completed_paras: number;
  remarks?: string | null;
  teachers?: { name?: string } | null;
}

export interface StudentPortalData {
  student: PortalStudent;
  schoolInfo: PortalSchoolInfo;
  grading_rules?: GradingRule[];
  publishedExams: PortalExam[];
  marks: PortalMark[];
  results: PortalResult[];
  attendance: {
    summary: {
      totalDays: number;
      presentDays: number;
      lateDays: number;
      absentDays: number;
      attendanceRate: number;
    };
    monthly: PortalMonthlyAttendance[];
    records: PortalAttendanceRecord[];
  };
  finance: {
    payments: PortalPayment[];
    feeStructures: PortalFeeStructure[];
    dues: PortalDuesSummary;
    availableGateways?: Array<"sslcommerz" | "bkash">;
  };
  classRoutine: {
    routines: PortalClassRoutinePeriod[];
    settings?: Record<string, unknown> | null;
  };
  examSchedules: PortalExamScheduleItem[];
  performance: {
    overallGpa: number | null;
    gpaProgression: PortalPerformanceItem[];
    subjectPerformance: PortalSubjectPerformance[];
  };
  notices: PortalNotice[];
  calendarEvents?: PortalCalendarEvent[];
  studyMaterials?: PortalStudyMaterial[];
  hifzProgress?: PortalHifzLog[];
}

export type PortalTabId =
  | "dues"
  | "results"
  | "performance"
  | "attendance"
  | "class_routine"
  | "exam_routine"
  | "study"
  | "notices"
  | "messages";

export const PORTAL_DAY_NAMES = [
  "Saturday",
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
] as const;

export function getPortalSchoolDayIndex(jsDay: number): number {
  if (jsDay === 6) return 0; // Saturday
  if (jsDay === 0) return 1; // Sunday
  if (jsDay === 1) return 2; // Monday
  if (jsDay === 2) return 3; // Tuesday
  if (jsDay === 3) return 4; // Wednesday
  if (jsDay === 4) return 5; // Thursday
  return 0; // Friday weekend default to Saturday
}

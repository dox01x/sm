import type { PostgrestError } from "@supabase/supabase-js";
import type { Teacher } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { subscribeMasterCacheInvalidation } from "@/lib/cache/master-data-cache";

/** class_routines row joined with class/section/subject/room names. */
export interface TeacherRoutineRow {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  class_id: string;
  section_id: string;
  subject_id: string | null;
  classes: { name: string } | null;
  sections: { name: string } | null;
  subjects: { name: string; pass_marks: number; full_marks: number } | null;
  rooms: { name: string } | null;
}

export interface TeacherLeaveRow {
  id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  status: string;
  created_at: string;
}

export interface TeacherProxyRow {
  id: string;
  assignment_date: string;
  routine_id: string;
  original_teacher_id: string;
  proxy_teacher_id: string;
  created_at: string;
}

export interface TeacherSalaryConfigRow {
  id: string;
  basic_salary: number;
  allowances: Record<string, number> | null;
  deductions: Record<string, number> | null;
  effective_from: string;
  is_active: boolean | null;
}

export interface TeacherSalaryPaymentRow {
  id: string;
  slip_number: string;
  month: number;
  year: number;
  basic_salary?: number | null;
  allowances?: unknown;
  deductions?: unknown;
  gross_salary?: number | null;
  net_salary: number;
  payment_date: string | null;
  payment_method: string | null;
  note?: string | null;
  status?: string | null;
  cancel_reason?: string | null;
}

export interface CachedTeacherProfile {
  teacher: Teacher;
  routineRows: TeacherRoutineRow[];
  leaveRows: TeacherLeaveRow[];
  proxyRows: TeacherProxyRow[];
  salaryConfig: TeacherSalaryConfigRow | null;
  salaryPayments: TeacherSalaryPaymentRow[];
  timestamp: number;
}

export const teacherProfileCache = new Map<string, CachedTeacherProfile>();

subscribeMasterCacheInvalidation(() => {
  teacherProfileCache.clear();
});

export async function prefetchTeacherProfile(teacherId: string) {
  if (!teacherId) return;
  const cached = teacherProfileCache.get(teacherId);
  if (cached && Date.now() - cached.timestamp < 120000) return;

  try {
    const supabase = createClient();
    const [teacherRes, routineRes, leaveRes, proxyRes, configRes, salaryRes] =
      await Promise.all([
        supabase
          .from("teachers")
          .select(
            "id,name,phone,email,subject_specialty,designation,address,proxy_count,created_at"
          )
          .eq("id", teacherId)
          .maybeSingle(),
        fetchAllPages<TeacherRoutineRow>((from, to) =>
          supabase
            .from("class_routines")
            .select(
              "id,day_of_week,start_time,end_time,class_id,section_id,subject_id,classes(name),sections(name),subjects(name,pass_marks,full_marks),rooms(name)"
            )
            .eq("teacher_id", teacherId)
            .order("day_of_week")
            .order("start_time")
            .order("id")
            .range(from, to) as unknown as PromiseLike<{
            data: TeacherRoutineRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<TeacherLeaveRow>((from, to) =>
          supabase
            .from("leave_requests")
            .select("id,start_date,end_date,reason,status,created_at")
            .eq("teacher_id", teacherId)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to) as unknown as PromiseLike<{
            data: TeacherLeaveRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        fetchAllPages<TeacherProxyRow>((from, to) =>
          supabase
            .from("proxy_assignments")
            .select(
              "id,assignment_date,routine_id,original_teacher_id,proxy_teacher_id,created_at"
            )
            .or(
              `original_teacher_id.eq.${teacherId},proxy_teacher_id.eq.${teacherId}`
            )
            .order("assignment_date", { ascending: false })
            .order("id")
            .range(from, to) as unknown as PromiseLike<{
            data: TeacherProxyRow[] | null;
            error: PostgrestError | null;
          }>
        ),
        supabase
          .from("staff_salary_config")
          .select(
            "id,basic_salary,allowances,deductions,effective_from,is_active"
          )
          .eq("staff_id", teacherId)
          .eq("is_active", true)
          .maybeSingle(),
        supabase
          .from("salary_payments")
          .select(
            "id,slip_number,month,year,basic_salary,allowances,deductions,gross_salary,net_salary,payment_date,payment_method,note,status,cancel_reason"
          )
          .eq("staff_id", teacherId)
          .order("payment_date", { ascending: false })
          .limit(12),
      ]);

    if (
      teacherRes.error ||
      routineRes.error ||
      leaveRes.error ||
      proxyRes.error ||
      configRes.error ||
      salaryRes.error
    ) {
      return;
    }

    if (teacherRes.data) {
      teacherProfileCache.set(teacherId, {
        teacher: teacherRes.data,
        routineRows: routineRes.data || [],
        leaveRows: leaveRes.data || [],
        proxyRows: proxyRes.data || [],
        salaryConfig: (configRes.data as TeacherSalaryConfigRow | null) || null,
        salaryPayments: (salaryRes.data || []) as TeacherSalaryPaymentRow[],
        timestamp: Date.now(),
      });
    }
  } catch {
    // Ignore background prefetch errors
  }
}

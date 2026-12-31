import { NextResponse } from 'next/server';
import type { PostgrestError } from '@supabase/supabase-js';
import { requireRole, sanitizeApiError } from '@/lib/api-auth';
import { fetchAllPages } from '@/lib/supabase/fetch-all';
import { compareStudentRoll, matchesClassName } from '@/lib/class-normalization';
import { getBangladeshLocalDateString } from '@/lib/finance-utils';
import { ApiResponse } from '@/types/finance';
import {
  calculateStudentOverdue,
  calculateStudentCumulativeOverdue,
  StudentOverdueResult,
  StudentCumulativeOverdueResult,
  PaymentRecord,
} from '@/lib/finance/due-calculator';

interface FeeStructureRow {
  class_name: string;
  amount: number;
}

interface StudentRow {
  id: string;
  name: string;
  roll: string | null;
  phone: string | null;
  class_id: string;
  classes?: { name: string } | null;
}

export type OverdueItem = StudentOverdueResult | StudentCumulativeOverdueResult;

const STUDENT_ID_CHUNK_SIZE = 200;

export async function GET(request: Request) {
  try {
    const auth = await requireRole(['super_admin', 'admin', 'accountant']);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const today = new Date();
    const bdTodayStr = getBangladeshLocalDateString(today);
    const [bdYearStr, bdMonthStr] = bdTodayStr.split('-');
    const currentYearNum = parseInt(bdYearStr, 10);
    const currentMonthNum = parseInt(bdMonthStr, 10);

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    const year = searchParams.get('year') || bdYearStr;
    const className = searchParams.get('class_name');

    const isAllMonths = !month || month === 'all';
    const m = isAllMonths ? currentMonthNum : Number(month);
    const y = Number(year);

    if (!isAllMonths && (!Number.isInteger(m) || m < 1 || m > 12)) {
      return NextResponse.json(
        { success: false, error: "Valid month (1-12) or 'all' is required" },
        { status: 400 }
      );
    }
    if (!Number.isInteger(y) || y < 2000 || y > 2100) {
      return NextResponse.json({ success: false, error: 'Valid year (2000-2100) is required' }, { status: 400 });
    }

    // Future academic years cannot have cumulative overdue months yet
    if (isAllMonths && y > currentYearNum) {
      return NextResponse.json({ success: true, data: [] } as ApiResponse<OverdueItem[]>);
    }
    const cumulativeMaxMonth = y < currentYearNum ? 12 : currentMonthNum;

    // 1 & 2. Fetch Fee Structure and ALL students in parallel (eliminates sequential DB waterfall)
    const [feeRes, studentsRes] = await Promise.all([
      supabase
        .from('fee_structure')
        .select('class_name, amount')
        .match({ fee_type: 'tuition', is_active: true, academic_year: String(y) }),
      fetchAllPages<StudentRow>((from, to) =>
        supabase
          .from('students')
          .select('id, name, roll, phone, status, fees_start_month, class_id, classes(name)')
          .order('id', { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
            data: StudentRow[] | null;
            error: PostgrestError | null;
          }>
      ),
    ]);
    if (feeRes.error) throw feeRes.error;
    if (studentsRes.error) throw studentsRes.error;

    const allFees = (feeRes.data || []) as unknown as FeeStructureRow[];
    const fees =
      className && className !== 'all'
        ? allFees.filter(
          (f) => f.class_name === className || matchesClassName(f.class_name, className)
        )
        : allFees;

    if (fees.length === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    const resolveFeeForClass = (clsName: string): number | undefined => {
      if (!clsName) return undefined;
      const lower = clsName.trim().toLowerCase();
      const exact = fees.find((f) => f.class_name.trim().toLowerCase() === lower);
      if (exact) return Number(exact.amount);
      const normalized = fees.find((f) => matchesClassName(f.class_name, clsName));
      return normalized ? Number(normalized.amount) : undefined;
    };

    const students = (studentsRes.data || []).filter((s) => {
      const st = String((s as { status?: string | null }).status || 'active').trim().toLowerCase();
      return st === 'active';
    });
    if (students.length === 0) return NextResponse.json({ success: true, data: [] });

    const studentsWithClassName = students
      .map((s) => ({
        ...s,
        class_name: s.classes?.name || '',
      }))
      .filter(
        (s) =>
          !className ||
          className === 'all' ||
          s.class_name === className ||
          matchesClassName(s.class_name, className)
      );

    // Filter students whose classes have a tuition fee structure configured
    const targetStudents = studentsWithClassName
      .map((s) => {
        const scheduledFee = resolveFeeForClass(s.class_name);
        return scheduledFee !== undefined ? { ...s, scheduledFee } : null;
      })
      .filter((s): s is (typeof studentsWithClassName)[number] & { scheduledFee: number } => s !== null);
    const studentIds = targetStudents.map((s) => s.id);

    if (studentIds.length === 0) return NextResponse.json({ success: true, data: [] });

    // 3. Fetch detailed payments in parallel chunked .in() batches of 200 with pagination inside each chunk
    const paymentsByStudent = new Map<string, PaymentRecord[]>();
    const idChunks: string[][] = [];
    for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
      idChunks.push(studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE));
    }
    const chunkResults = await Promise.all(
      idChunks.map((idChunk) =>
        fetchAllPages<PaymentRecord>((from, to) =>
          supabase
            .from('tuition_payments')
            .select('id, student_id, year, month, fee_type, fee_details, amount_due, amount_paid, discount, fine, status, note, void_reason, payment_date')
            .in('student_id', idChunk)
            .eq('year', y)
            .order('id', { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
              data: PaymentRecord[] | null;
              error: PostgrestError | null;
            }>
        )
      )
    );
    for (const { data: chunkPayments, error: payErr } of chunkResults) {
      if (payErr) throw payErr;
      for (const p of chunkPayments || []) {
        if (!p.student_id) continue;
        const list = paymentsByStudent.get(p.student_id) || [];
        list.push(p);
        paymentsByStudent.set(p.student_id, list);
      }
    }

    // 4. Calculate Overdue List using unified due calculator
    const overdueList: OverdueItem[] = [];

    targetStudents.forEach((std) => {
      const scheduledFee = std.scheduledFee;
      const startMonth = Math.max(1, Number((std as { fees_start_month?: number | null }).fees_start_month) || 1);
      if (!isAllMonths && m < startMonth) return;
      if (isAllMonths && startMonth > cumulativeMaxMonth) return;
      const stdPayments = paymentsByStudent.get(std.id) || [];
      const item = isAllMonths
        ? calculateStudentCumulativeOverdue({
          student: { id: std.id, name: std.name, roll: std.roll, phone: std.phone },
          className: std.class_name,
          startMonth,
          maxMonth: cumulativeMaxMonth,
          year: y,
          scheduledFee,
          payments: stdPayments,
          today,
        })
        : calculateStudentOverdue({
          student: { id: std.id, name: std.name, roll: std.roll, phone: std.phone },
          className: std.class_name,
          month: m,
          year: y,
          scheduledFee,
          payments: stdPayments,
          today,
        });

      if (item) {
        overdueList.push(item);
      }
    });

    overdueList.sort((a, b) => compareStudentRoll(a.student_info.roll, b.student_info.roll));

    return NextResponse.json({ success: true, data: overdueList } as ApiResponse<OverdueItem[]>);
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, 'Internal server error') },
      { status: 500 }
    );
  }
}

import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/api-auth';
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

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "accountant"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase } = auth;

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    const year = searchParams.get('year') || new Date().getFullYear().toString();
    const className = searchParams.get('class_name');

    const isAllMonths = !month || month === 'all';
    const today = new Date();
    const currentMonthNum = today.getMonth() + 1;
    const m = isAllMonths ? currentMonthNum : parseInt(month, 10);
    const y = parseInt(year, 10);

    if (!isAllMonths && (isNaN(m) || m < 1 || m > 12)) {
      return NextResponse.json({ success: false, error: "Valid month (1-12) or 'all' is required" }, { status: 400 });
    }
    if (isNaN(y)) {
      return NextResponse.json({ success: false, error: "Valid year is required" }, { status: 400 });
    }

    // 1. Get Fee Structure for Tuition
    let feeQuery = supabase
      .from('fee_structure')
      .select('class_name, amount')
      .match({ fee_type: 'tuition', is_active: true, academic_year: year });

    if (className && className !== 'all') {
      feeQuery = feeQuery.eq('class_name', className);
    }
    const { data: rawFees } = await feeQuery;
    const fees = (rawFees || []) as unknown as FeeStructureRow[];
    
    if (fees.length === 0) {
       return NextResponse.json({ success: true, data: [] });
    }

    const feeMap = new Map(fees.map((f) => [f.class_name, Number(f.amount)]));

    // 2. Get Students — join with classes to get class name
    const stdQuery = supabase.from('students').select('id, name, roll, phone, class_id, classes(name)');
    const { data: rawStudents, error: stdErr } = await stdQuery;
    if (stdErr) throw stdErr;

    const students = (rawStudents || []) as unknown as StudentRow[];
    if (students.length === 0) return NextResponse.json({ success: true, data: [] });

    const studentsWithClassName = students.map((s) => ({
      ...s,
      class_name: s.classes?.name || ''
    })).filter(s => !className || className === 'all' || s.class_name === className);

    // Filter students whose classes have a tuition fee structure configured
    const targetStudents = studentsWithClassName.filter((s) => feeMap.has(s.class_name));
    const studentIds = targetStudents.map((s) => s.id);
    
    if (studentIds.length === 0) return NextResponse.json({ success: true, data: [] });

    // 3. Fetch detailed payments for all target students in this year
    const { data: rawDetailedPayments } = await supabase
      .from('tuition_payments')
      .select('*')
      .in('student_id', studentIds)
      .eq('year', y);

    const paymentsByStudent = new Map<string, PaymentRecord[]>();
    for (const p of (rawDetailedPayments || []) as PaymentRecord[]) {
      if (!p.student_id) continue;
      const list = paymentsByStudent.get(p.student_id) || [];
      list.push(p);
      paymentsByStudent.set(p.student_id, list);
    }

    // 4. Calculate Overdue List using unified due calculator
    const overdueList: OverdueItem[] = [];

    targetStudents.forEach((std) => {
      const scheduledFee = feeMap.get(std.class_name) || 0;
      const stdPayments = paymentsByStudent.get(std.id) || [];
      const item = isAllMonths
        ? calculateStudentCumulativeOverdue({
            student: { id: std.id, name: std.name, roll: std.roll, phone: std.phone },
            className: std.class_name,
            maxMonth: currentMonthNum,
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

    overdueList.sort((a, b) => b.outstanding - a.outstanding);

    return NextResponse.json({ success: true, data: overdueList } as ApiResponse<OverdueItem[]>);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

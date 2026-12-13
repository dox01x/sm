import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import {
  calculateDateRangeBounds,
  getFinanceMetrics,
  getAttendanceMetrics,
  getStudentMetrics,
  type DateRangePreset,
  type DashboardFilters,
  type UserRoleContext,
} from "@/lib/dashboard/dashboard-service";
import { APP_ROLES } from "@/lib/schemas/api";
import type { UserRole } from "@/lib/rbac";
import { getBangladeshLocalDateString, isPaymentVoid } from "@/lib/finance-utils";
import { csvRow } from "@/lib/csv";

export const dynamic = "force-dynamic";

interface ExportPaymentRow {
  id: string;
  receipt_number: string;
  student_name: string | null;
  roll: string | null;
  class_name: string;
  fee_type: string;
  amount_paid: number;
  payment_method: string | null;
  payment_date: string | null;
  status: string | null;
  note: string | null;
  void_reason: string | null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([...APP_ROLES]);
    if (auth instanceof NextResponse) return auth;
    const { user, supabase } = auth;
    const role = auth.role as UserRole;

    let assignedClasses: { class_id: string; section_id: string }[] | undefined;
    if (role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify class assignments") },
          { status: 500 }
        );
      }
      assignedClasses = assigned;
    }

    const roleContext: UserRoleContext = { role, userId: user.id, assignedClasses };

    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") || "csv";
    const type = searchParams.get("type") || "summary"; // 'summary' | 'due' | 'transactions' | 'finance'
    const range = (searchParams.get("range") || "30d") as DateRangePreset;
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;
    const classId = searchParams.get("classId") || undefined;
    const sectionId = searchParams.get("sectionId") || undefined;

    const filters: DashboardFilters = { range, startDate, endDate, classId, sectionId };
    const bounds = calculateDateRangeBounds(range, startDate, endDate);

    if (type === "transactions") {
      if (role === "class_teacher" || role === "exam_controller") {
        return NextResponse.json({ error: "Unauthorized to export financial transactions" }, { status: 403 });
      }

      // PostgREST caps a single response at 1,000 rows by default. Walk all pages
      // so a large date range cannot silently truncate the exported CSV.
      const PAGE_SIZE = 1000;
      const rawPayments: ExportPaymentRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from("tuition_payments")
          .select("id, receipt_number, student_name, roll, class_name, fee_type, amount_paid, payment_method, payment_date, status, note, void_reason")
          .gte("payment_date", bounds.current.startIso)
          .lte("payment_date", bounds.current.endIso)
          .order("payment_date", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (error) throw error;

        const page = (data || []) as unknown as ExportPaymentRow[];
        rawPayments.push(...page);
        if (page.length < PAGE_SIZE) break;
      }

      const payments = rawPayments.filter((p) => !isPaymentVoid(p));

      if (format === "json") {
        return NextResponse.json({ success: true, data: payments });
      }

      // Generate CSV
      const headers = csvRow(["Receipt Number", "Student Name", "Roll", "Class", "Fee Type", "Amount (BDT)", "Payment Method", "Date"]);
      const rows = payments.map((p) => csvRow([
        p.receipt_number,
        p.student_name || "",
        p.roll || "",
        p.class_name,
        p.fee_type,
        p.amount_paid,
        (p.payment_method || "cash").toUpperCase(),
        p.payment_date ? getBangladeshLocalDateString(p.payment_date) : "",
      ]));

      const csvContent = [headers, ...rows].join("\n");
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="transactions_${bounds.current.startDateStr}_to_${bounds.current.endDateStr}.csv"`,
        },
      });
    } else if (type === "due" || type === "finance") {
      if (role === "class_teacher" || role === "exam_controller") {
        return NextResponse.json({ error: "Unauthorized to export financial dues" }, { status: 403 });
      }

      const finance = await getFinanceMetrics(supabase, bounds, filters, roleContext);
      const dueList = finance?.dueByClass || [];

      if (format === "json") {
        return NextResponse.json({ success: true, data: dueList });
      }

      const headers = csvRow(["Class Name", "Expected Fees (BDT)", "Collected (BDT)", "Outstanding Due (BDT)"]);
      const rows = dueList.map((d) => csvRow([d.className, d.expected, d.collected, d.due]));

      const csvContent = [headers, ...rows].join("\n");
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="outstanding_dues_${bounds.current.endDateStr}.csv"`,
        },
      });
    } else {
      // General summary export: getStudentMetrics & getAttendanceMetrics fail closed (0 counts) when assignedClasses is empty
      const canViewFinance = role !== "class_teacher" && role !== "exam_controller";
      const [students, finance, attendance] = await Promise.all([
        getStudentMetrics(supabase, filters, roleContext),
        canViewFinance ? getFinanceMetrics(supabase, bounds, filters, roleContext) : Promise.resolve(null),
        getAttendanceMetrics(supabase, bounds, filters, roleContext),
      ]);

      const summary = {
        generatedAt: new Date().toISOString(),
        dateRange: { start: bounds.current.startDateStr, end: bounds.current.endDateStr },
        students: { total: students.totalStudents, active: students.activeStudents },
        attendance: { todayRate: attendance.today.rate, present: attendance.today.present, absent: attendance.today.absent },
        finance: finance ? {
          totalCollection: finance.totalCollection,
          cashCollection: finance.cashCollection,
          onlineCollection: finance.onlineCollection,
          outstandingDue: finance.totalOutstandingDue,
        } : null,
      };

      if (format === "json") {
        return NextResponse.json({ success: true, data: summary });
      }

      const attRateDisplay = attendance.isWeeklyHoliday
        ? "Holiday"
        : attendance.today.total === 0
          ? "Not marked"
          : `${attendance.today.rate}%`;
      const attDateScope = attendance.today.dateLabel || "Today";
      const headers = ["Metric", "Value"];
      const rows: [string, string | number][] = [
        ["Total Students", students.totalStudents],
        [`Attendance Rate (${attDateScope})`, attRateDisplay],
        [`Present (${attDateScope})`, attendance.today.present],
        [`Absent (${attDateScope})`, attendance.today.absent],
      ];

      if (finance) {
        rows.push(["Period Total Collection (BDT)", finance.totalCollection]);
        rows.push(["Period Cash Collection (BDT)", finance.cashCollection]);
        rows.push(["Period Online Collection (BDT)", finance.onlineCollection]);
        rows.push(["Total Outstanding Due (BDT)", finance.totalOutstandingDue]);
      }

      const csvContent = [csvRow(headers), ...rows.map((r) => csvRow([r[0], r[1]]))].join("\n");
      return new NextResponse(csvContent, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="dashboard_summary_${bounds.current.startDateStr}_to_${bounds.current.endDateStr}.csv"`,
        },
      });
    }
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(error, "Failed to export dashboard data") },
      { status: 500 }
    );
  }
}

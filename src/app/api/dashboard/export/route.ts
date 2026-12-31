import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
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
import { isUuid } from "@/lib/validation";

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

    const rl = await checkDistributedRateLimit({
      key: `dashboard_export:user:${user.id}`,
      maxAttempts: 15,
      windowSeconds: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Too many export requests. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
      );
    }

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
    const rawClassId = searchParams.get("classId")?.trim() || undefined;
    const rawSectionId = searchParams.get("sectionId")?.trim() || undefined;
    if (rawClassId && !isUuid(rawClassId)) {
      return NextResponse.json({ error: "Invalid classId" }, { status: 400 });
    }
    if (rawSectionId && !isUuid(rawSectionId)) {
      return NextResponse.json({ error: "Invalid sectionId" }, { status: 400 });
    }
    const classId = rawClassId;
    const sectionId = rawSectionId;

    const filters: DashboardFilters = { range, startDate, endDate, classId, sectionId };
    const bounds = calculateDateRangeBounds(range, startDate, endDate);

    const startMs = new Date(`${bounds.current.startDateStr}T00:00:00Z`).getTime();
    const endMs = new Date(`${bounds.current.endDateStr}T00:00:00Z`).getTime();
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && (endMs - startMs) / 86_400_000 > 366) {
      return NextResponse.json(
        { error: "Export date range cannot exceed 366 days" },
        { status: 400 }
      );
    }

    if (type === "transactions") {
      if (role !== "super_admin" && role !== "admin" && role !== "accountant") {
        return NextResponse.json({ error: "Unauthorized to export financial transactions" }, { status: 403 });
      }

      // Walk pages up to a bounded cap so large exports never exhaust Worker memory.
      const PAGE_SIZE = 1000;
      const MAX_EXPORT_ROWS = 10_000;
      const rawPayments: ExportPaymentRow[] = [];
      for (let from = 0; rawPayments.length < MAX_EXPORT_ROWS; from += PAGE_SIZE) {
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
        rawPayments.push(...page.slice(0, MAX_EXPORT_ROWS - rawPayments.length));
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
      if (role !== "super_admin" && role !== "admin" && role !== "accountant") {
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
      // General summary export: gate attendance & finance strictly by role permissions
      const canViewFinance = role === "super_admin" || role === "admin" || role === "accountant";
      const canViewAttendance = role === "super_admin" || role === "admin" || role === "class_teacher";
      const [students, finance, attendance] = await Promise.all([
        getStudentMetrics(supabase, filters, roleContext),
        canViewFinance ? getFinanceMetrics(supabase, bounds, filters, roleContext) : Promise.resolve(null),
        canViewAttendance ? getAttendanceMetrics(supabase, bounds, filters, roleContext) : Promise.resolve(null),
      ]);

      const summary = {
        generatedAt: new Date().toISOString(),
        dateRange: { start: bounds.current.startDateStr, end: bounds.current.endDateStr },
        students: { total: students.totalStudents, active: students.activeStudents },
        attendance: attendance
          ? { todayRate: attendance.today.rate, present: attendance.today.present, absent: attendance.today.absent }
          : null,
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

      const headers = ["Metric", "Value"];
      const rows: [string, string | number][] = [
        ["Total Students", students.totalStudents],
      ];

      if (attendance) {
        const attRateDisplay = attendance.isWeeklyHoliday
          ? "Holiday"
          : attendance.today.total === 0
            ? "Not marked"
            : `${attendance.today.rate}%`;
        const attDateScope = attendance.today.dateLabel || "Today";
        rows.push([`Attendance Rate (${attDateScope})`, attRateDisplay]);
        rows.push([`Present (${attDateScope})`, attendance.today.present]);
        rows.push([`Absent (${attDateScope})`, attendance.today.absent]);
      }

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

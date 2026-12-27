import { NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { isUuid } from "@/lib/validation";
import { matchesClassName } from "@/lib/class-normalization";
import {
  computeStudentPaymentSummary,
  isMonthlyFee,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";
import {
  getBangladeshLocalDateString,
  isPaymentVoid,
  roundCurrency,
} from "@/lib/finance-utils";
import {
  computeClassExamMeritList,
  FINAL_RESULT_ID,
} from "@/lib/certificates-merit-engine";

export const dynamic = "force-dynamic";

interface ExamRow {
  id: string;
  name: string;
  exam_type?: string | null;
  term?: number | null;
}

interface DueRow {
  net_amount: number | null;
  paid_amount: number | null;
  status: string | null;
}

interface StudentExamResultItem {
  id: string;
  exam_id: string;
  exam_name: string;
  academic_year: string;
  total_marks: number;
  total_full_marks: number;
  percentage: number;
  gpa: number;
  grade: string;
  merit_position: number | null;
  class_size: number | null;
}

export async function GET(req: Request) {
  const auth = await requireRole(["super_admin", "admin", "exam_controller"]);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(req.url);
  const studentId = (url.searchParams.get("student_id") || "").trim();

  if (!studentId || !isUuid(studentId)) {
    return NextResponse.json({ error: "Valid student_id is required" }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  const [studentRes, examsRes, certsRes, duesRes, resultExamIdsRes, markExamIdsRes, schoolRes] =
    await Promise.all([
      db
        .from("students")
        .select(
          "id, student_id, name, gender, father_name, mother_name, date_of_birth, address, phone, roll, class_id, section_id, academic_year, status, fees_start_month, photo_url, residence_type, uses_transport, classes(id, name), sections(id, name)"
        )
        .eq("id", studentId)
        .maybeSingle(),
      db.from("exams").select("id, name, exam_type, term"),
      db
        .from("issued_certificates")
        .select("id, serial_number, certificate_type, issued_at, revoked_at")
        .eq("student_id", studentId)
        .order("issued_at", { ascending: false })
        .limit(20),
      db
        .from("student_fee_dues")
        .select("net_amount, paid_amount, status")
        .eq("student_id", studentId)
        .in("status", ["due", "partial"]),
      db.from("results").select("exam_id").eq("student_id", studentId),
      db.from("marks").select("exam_id").eq("student_id", studentId).limit(500),
      db.from("school_info").select("current_academic_year").limit(1).maybeSingle(),
    ]);

  if (studentRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(studentRes.error, "Failed to load student details") },
      { status: 500 }
    );
  }
  if (!studentRes.data) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  const stu = studentRes.data;
  const classRel = Array.isArray(stu.classes) ? stu.classes[0] : stu.classes;
  const sectionRel = Array.isArray(stu.sections) ? stu.sections[0] : stu.sections;
  const exams = (examsRes.data ?? []) as ExamRow[];

  const studentExamIds = new Set<string>();
  for (const r of (resultExamIdsRes.data ?? []) as Array<{ exam_id: string }>) {
    if (r.exam_id) studentExamIds.add(r.exam_id);
  }
  for (const m of (markExamIdsRes.data ?? []) as Array<{ exam_id: string }>) {
    if (m.exam_id) studentExamIds.add(m.exam_id);
  }

  const hasSemesterData = exams.some(
    (e) => e.exam_type === "semester" && studentExamIds.has(e.id)
  );

  const examIdsToEvaluate: string[] = [];
  if (hasSemesterData && stu.class_id) {
    examIdsToEvaluate.push(FINAL_RESULT_ID);
  }

  // Order individual exams: semester desc, standalone, mct
  const orderedIndividual = exams
    .filter((e) => studentExamIds.has(e.id))
    .sort((a, b) => {
      const weight = (t?: string | null) =>
        t === "semester" ? 1 : t === "standalone" ? 2 : 3;
      const wDiff = weight(a.exam_type) - weight(b.exam_type);
      if (wDiff !== 0) return wDiff;
      return (b.term ?? 0) - (a.term ?? 0);
    });

  for (const ex of orderedIndividual) {
    examIdsToEvaluate.push(ex.id);
  }

  const formattedResults: StudentExamResultItem[] = [];
  if (stu.class_id && examIdsToEvaluate.length > 0) {
    const evaluations = await Promise.all(
      examIdsToEvaluate.slice(0, 8).map(async (exId) => {
        try {
          const res = await computeClassExamMeritList({
            db,
            examId: exId,
            classId: stu.class_id,
            academicYear: stu.academic_year || null,
          });
          const match = res.entries.find((e) => e.student_id === studentId);
          if (!match) return null;
          return {
            id: `${exId}:${studentId}`,
            exam_id: exId,
            exam_name: res.examName,
            academic_year: res.academicYear,
            total_marks: match.total_marks,
            total_full_marks: match.total_full_marks,
            percentage: match.percentage,
            gpa: match.gpa,
            grade: match.grade,
            merit_position: match.passed ? match.merit_position : null,
            class_size: res.entries.length,
          } satisfies StudentExamResultItem;
        } catch {
          return null;
        }
      })
    );

    for (const item of evaluations) {
      if (item) formattedResults.push(item);
    }
  }

  const dueRows = (duesRes.error ? [] : (duesRes.data ?? [])) as DueRow[];
  let pendingAmount = dueRows.reduce((sum, row) => {
    const remaining = Math.max(0, Number(row.net_amount || 0) - Number(row.paid_amount || 0));
    return sum + remaining;
  }, 0);

  // Fallback to fee_structure + tuition_payments when student_fee_dues has no billed entries
  if (dueRows.length === 0 && classRel?.name) {
    const bdToday = getBangladeshLocalDateString();
    const [bdYearStr, bdMonthStr] = bdToday.split("-");
    const bdYearNum = Number.parseInt(bdYearStr, 10);
    const currentMonthNum = Number.parseInt(bdMonthStr, 10);
    const activeYear =
      schoolRes.data?.current_academic_year || stu.academic_year || bdYearStr;
    const academicYearNum = Number.parseInt(String(activeYear).slice(0, 4), 10) || bdYearNum;
    const effectiveCurrentMonth =
      academicYearNum < bdYearNum ? 12 : academicYearNum > bdYearNum ? 0 : currentMonthNum;

    const [payRes, feeRes] = await Promise.all([
      db
        .from("tuition_payments")
        .select("year, month, fee_details, amount_due, amount_paid, discount, fine, fee_type, status, note, void_reason")
        .eq("student_id", studentId),
      db
        .from("fee_structure")
        .select("class_name, fee_type, amount")
        .eq("academic_year", String(activeYear))
        .eq("is_active", true),
    ]);

    const allFees = (feeRes.error ? [] : (feeRes.data ?? [])) as Array<{
      class_name?: string;
      fee_type: string;
      amount: number;
    }>;
    const exactFees = allFees.filter(
      (f) => (f.class_name || "").trim().toLowerCase() === String(classRel.name).trim().toLowerCase()
    );
    const classFees =
      exactFees.length > 0
        ? exactFees
        : allFees.filter((f) => matchesClassName(f.class_name, classRel.name));

    if (classFees.length > 0) {
      const activePayments = ((payRes.error ? [] : (payRes.data ?? [])) as Array<
        PaymentRecord & { status?: string }
      >).filter((p) => !isPaymentVoid(p));
      const isResidential = stu.residence_type === "residential";
      const usesTransport = Boolean(stu.uses_transport);

      const monthlyRate = roundCurrency(
        classFees.reduce((sum, fs) => {
          const ft = (fs.fee_type || "").toLowerCase().trim();
          if (ft === "tuition" || ft === "tuition fee") return sum + Number(fs.amount || 0);
          if ((ft === "hostel" || ft === "boarding") && isResidential) return sum + Number(fs.amount || 0);
          if (ft === "transport" && usesTransport) return sum + Number(fs.amount || 0);
          return sum;
        }, 0)
      );

      const monthlyFeeMatcher = (ft: string) => {
        const lower = ft.toLowerCase().trim();
        if (lower === "tuition" || lower === "tuition fee") return true;
        if ((lower === "hostel" || lower === "boarding") && isResidential) return true;
        if (lower === "transport" && usesTransport) return true;
        return false;
      };

      const summary = computeStudentPaymentSummary(activePayments, monthlyRate, academicYearNum, {
        monthlyFeeMatcher,
      });
      const startMonth = Math.max(1, Number(stu.fees_start_month) || 1);
      let monthlyDue = 0;
      let monthlyPaid = 0;
      for (let m = startMonth; m <= effectiveCurrentMonth; m++) {
        monthlyDue = roundCurrency(monthlyDue + monthlyRate);
        if (summary.paidMonths.includes(m)) {
          monthlyPaid = roundCurrency(monthlyPaid + monthlyRate);
        } else if (summary.partiallyPaidMonths[m]) {
          monthlyPaid = roundCurrency(monthlyPaid + summary.partiallyPaidMonths[m].paid);
        }
      }

      const nonMonthlyDue = classFees
        .filter((fs) => !isMonthlyFee(fs.fee_type))
        .reduce((sum, fs) => {
          const ft = (fs.fee_type || "").toLowerCase().trim();
          const paid =
            summary.paidYearlyFees.includes(ft) ||
            summary.paidExamFees.some((k) => k.startsWith(ft));
          return sum + (paid ? 0 : Number(fs.amount || 0));
        }, 0);

      pendingAmount = roundCurrency(
        Math.max(0, monthlyDue - monthlyPaid + summary.totalArrears + nonMonthlyDue)
      );
    }
  }

  return NextResponse.json({
    success: true,
    student: {
      id: stu.id,
      student_id: stu.student_id,
      name: stu.name,
      gender: stu.gender,
      father_name: stu.father_name,
      mother_name: stu.mother_name,
      date_of_birth: stu.date_of_birth,
      address: stu.address,
      phone: stu.phone,
      roll: stu.roll,
      class_id: stu.class_id,
      class_name: classRel?.name || "",
      section_id: stu.section_id,
      section_name: sectionRel?.name || "",
      academic_year: stu.academic_year || "",
      status: stu.status || "active",
      photo_url: stu.photo_url || null,
    },
    exam_results: formattedResults,
    dues: {
      has_pending_dues: pendingAmount > 0,
      pending_amount: Math.round(pendingAmount),
      status_label:
        pendingAmount > 0
          ? `BDT ${Math.round(pendingAmount).toLocaleString("en-US")} pending`
          : "No pending fee dues recorded",
    },
    existing_certificates: certsRes.data ?? [],
  });
}

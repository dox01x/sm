"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  Award,
  Receipt,
  Building2,
  Clock,
  School,
  Bus,
  Printer,
  CreditCard,
  GraduationCap,
  AlertCircle,
  RotateCcw,
  CalendarCheck,
  BarChart3,
  Pencil,
  UserCheck,
  UserMinus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHeader } from "@/components/layout/page-header";
import {
  SURFACE_ALERT_DANGER,
  SURFACE_MASTHEAD_OUTLINE,
} from "@/components/ui/surface";
import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AttendanceCalendar,
  type AcademicCalendarEventItem,
} from "@/components/attendance/attendance-calendar";
import {
  Credenza,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
} from "@/components/ui/credenza";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { PrintPreviewModal } from "@/components/print/print-preview-modal";
import { createClient } from "@/lib/supabase/client";
import { getCachedExams, getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import type { AttendanceRecord, Exam, Result, SchoolInfo } from "@/lib/database.types";
import type { SchoolInfo as PrintSchoolInfo } from "@/lib/print-document-builder";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import { issueCertificateSerial } from "@/lib/certificates";
import { generateDocumentCode } from "@/lib/document-codes";
import { matchesClassName } from "@/lib/class-normalization";
import {
  computeStudentPaymentSummary,
  isMonthlyFee,
  type PaymentRecord,
} from "@/lib/finance/due-calculator";
import {
  formatCurrency,
  getBangladeshLocalDateString,
  isPaymentVoid,
  roundCurrency,
} from "@/lib/finance-utils";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { updateStudentStatusAction } from "@/features/students/actions";
import {
  fetchAcademicCalendarEventsSafe,
  studentProfileCache,
} from "@/lib/students/prefetch-profile";
import {
  getStudentStatusMeta,
  normalizeStudentStatus,
  STUDENT_STATUSES,
  STUDENT_STATUS_META,
  type StudentStatus,
} from "@/lib/students/status";
import { escapeHtml, formatDate } from "@/lib/utils";
import type { Student } from "@/types/student";
import { toast } from "sonner";

interface StudentPaymentRow extends PaymentRecord {
  id: string;
  receipt_number: string;
  amount_due: number;
  amount_paid: number;
  discount: number | null;
  fine: number | null;
  payment_date: string | null;
  fee_type: string;
  status: string;
  void_reason: string | null;
  note: string | null;
}

interface StudentMarkRow {
  id: string;
  total: number;
  exam_id: string;
  subjects: { name: string } | null;
  exams: { name: string } | null;
}

interface FeeStructureRow {
  class_name?: string;
  fee_type: string;
  amount: number;
}

export default function StudentDetailPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = use(params);
  const { role, loading: roleLoading, hasClassAccess } = useUserRole();
  const [student, setStudent] = useState<Student | null>(null);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subLoadError, setSubLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [payments, setPayments] = useState<StudentPaymentRow[]>([]);
  const [marks, setMarks] = useState<StudentMarkRow[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<AcademicCalendarEventItem[]>([]);
  const [feeStructures, setFeeStructures] = useState<FeeStructureRow[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);

  // Admit Card exam selector dialog
  const [admitModalOpen, setAdmitModalOpen] = useState(false);
  const [selectedAdmitExamId, setSelectedAdmitExamId] = useState<string>("");
  const [printingAdmit, setPrintingAdmit] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusConfirm, setStatusConfirm] = useState<{
    open: boolean;
    nextStatus: StudentStatus;
  }>({ open: false, nextStatus: "inactive" });
  const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string; landscape?: boolean }>({
    open: false,
    title: "",
    html: "",
    landscape: false,
  });

  useEffect(() => {
    let cancelled = false;
    async function loadData() {
      try {
        setLoading(true);
        setPhotoFailed(false);
        setLoadError(null);
        setSubLoadError(null);
        // Guard against malformed/non-UUID URL params before firing parallel queries
        if (
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            studentId
          )
        ) {
          setStudent(null);
          return;
        }
        const supabase = createClient();
        const [
          { data: s, error: studentErr },
          sInfo,
          examList,
          { data: p, error: payErr },
          { data: m, error: marksErr },
          { data: att, error: attErr },
          { data: resRows, error: resErr },
          baseCalEvents,
        ] = await Promise.all([
          supabase
            .from("students")
            .select("*, classes(id, name), sections(id, name)")
            .eq("id", studentId)
            .maybeSingle(),
          getCachedSchoolInfo(),
          getCachedExams(),
          supabase
            .from("tuition_payments")
            .select("id, receipt_number, year, month, fee_details, amount_due, amount_paid, discount, fine, payment_date, fee_type, status, void_reason, note")
            .eq("student_id", studentId)
            .order("payment_date", { ascending: false }),
          supabase
            .from("marks")
            .select("id, total, exam_id, subjects(name), exams(name)")
            .eq("student_id", studentId)
            .order("created_at", { ascending: false }),
          supabase
            .from("attendance_records")
            .select("id, student_id, class_id, section_id, att_date, status, source, created_at, updated_at")
            .eq("student_id", studentId)
            .lte("att_date", getDhakaDateString())
            .order("att_date", { ascending: false })
            .limit(300),
          supabase
            .from("results")
            .select("id, student_id, exam_id, academic_year, total_marks, total_full_marks, percentage, gpa, grade, created_at")
            .eq("student_id", studentId)
            .order("created_at", { ascending: false }),
          fetchAcademicCalendarEventsSafe(supabase),
        ]);

        if (cancelled) return;
        if (studentErr) {
          setLoadError(studentErr.message || "Failed to load student profile.");
          return;
        }
        if (sInfo) setSchoolInfo(sInfo);
        setExams(examList);
        if (examList.length > 0) {
          setSelectedAdmitExamId(examList[examList.length - 1].id);
        }

        if (s) {
          const studentObj: Student = {
            ...(s as unknown as Student),
            roll_number: s.roll,
            guardian_name: s.father_name || s.mother_name || "",
            guardian_phone: s.phone || "",
          };
          setStudent(studentObj);

          const activeYear =
            sInfo?.current_academic_year || String(new Date().getFullYear());
          const className = (s.classes as { name?: string } | null)?.name || "";

          const [feeRes, examSchedRes] = await Promise.all([
            className
              ? supabase
                  .from("fee_structure")
                  .select("class_name, fee_type, amount")
                  .eq("academic_year", activeYear)
                  .eq("is_active", true)
              : Promise.resolve({ data: [] as FeeStructureRow[], error: null }),
            s.class_id
              ? supabase
                  .from("exam_schedules")
                  .select("id, exam_date, start_time, end_time, exams(name), subjects(name)")
                  .eq("class_id", s.class_id)
                  .order("exam_date", { ascending: true })
                  .limit(120)
              : Promise.resolve({ data: [] as Array<Record<string, unknown>>, error: null }),
          ]);

          if (cancelled) return;
          const errs = [
            payErr ? `Payments: ${payErr.message}` : null,
            marksErr ? `Marks: ${marksErr.message}` : null,
            attErr ? `Attendance: ${attErr.message}` : null,
            resErr ? `Results: ${resErr.message}` : null,
            feeRes.error ? `Fee structure: ${feeRes.error.message}` : null,
          ].filter(Boolean);
          if (errs.length > 0) {
            setSubLoadError(`Some student records failed to load (${errs.join("; ")}).`);
          }

          const allActiveFees = (feeRes.data || []) as FeeStructureRow[];
          const exactClassFees = allActiveFees.filter(
            (f) => (f.class_name || "").trim().toLowerCase() === className.trim().toLowerCase()
          );
          const matchedClassFees =
            exactClassFees.length > 0
              ? exactClassFees
              : allActiveFees.filter((f) => matchesClassName(f.class_name, className));

          setPayments((p || []) as StudentPaymentRow[]);
          setMarks((m || []) as unknown as StudentMarkRow[]);
          setAttendance((att || []) as AttendanceRecord[]);
          setResults((resRows || []) as Result[]);
          setFeeStructures(matchedClassFees);

          const seenKeys = new Set(
            baseCalEvents.map(
              (ev) => `${ev.start_date.slice(0, 10)}:${ev.title.trim().toLowerCase()}`
            )
          );
          const scheduleEvents: AcademicCalendarEventItem[] = [];
          for (const row of (examSchedRes?.data ?? []) as Array<{
            id: string;
            exam_date?: string | null;
            start_time?: string | null;
            end_time?: string | null;
            exams?: { name?: string | null } | Array<{ name?: string | null }> | null;
            subjects?: { name?: string | null } | Array<{ name?: string | null }> | null;
          }>) {
            const d = (row.exam_date || "").slice(0, 10);
            if (!d) continue;
            const exObj = Array.isArray(row.exams) ? row.exams[0] : row.exams;
            const subObj = Array.isArray(row.subjects) ? row.subjects[0] : row.subjects;
            const title = [subObj?.name, exObj?.name].filter(Boolean).join(" · ") || "Scheduled examination";
            const key = `${d}:${title.trim().toLowerCase()}`;
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            scheduleEvents.push({
              id: `exam-sched-${row.id}`,
              title,
              category: "Exam",
              start_date: d,
              end_date: d,
              is_all_day: !row.start_time,
              start_time: row.start_time ?? null,
              end_time: row.end_time ?? null,
              color: "#3B49DF",
              description: exObj?.name ? `Class examination schedule (${exObj.name})` : null,
            });
          }
          setCalendarEvents([...baseCalEvents, ...scheduleEvents]);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load student profile.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadData();
    return () => {
      cancelled = true;
    };
  }, [studentId, retryKey]);

  const feeStatus = useMemo(() => {
    const activePayments = payments.filter((p) => !isPaymentVoid(p));
    const bdToday = getBangladeshLocalDateString();
    const [bdYearStr, bdMonthStr] = bdToday.split("-");
    const bdYearNum = parseInt(bdYearStr, 10);
    const currentMonthNum = parseInt(bdMonthStr, 10);
    const academicYearNum =
      parseInt(schoolInfo?.current_academic_year || bdYearStr, 10) || bdYearNum;
    const effectiveCurrentMonth =
      academicYearNum < bdYearNum ? 12 : academicYearNum > bdYearNum ? 0 : currentMonthNum;

    const isResidential = student?.residence_type === "residential";
    const usesTransport = Boolean(student?.uses_transport);

    const monthlyRate = roundCurrency(
      feeStructures.reduce((sum, fs) => {
        const fType = (fs.fee_type || "").toLowerCase().trim();
        if (fType === "tuition" || fType === "tuition fee") {
          return sum + Number(fs.amount || 0);
        }
        if ((fType === "hostel" || fType === "boarding") && isResidential) {
          return sum + Number(fs.amount || 0);
        }
        if (fType === "transport" && usesTransport) {
          return sum + Number(fs.amount || 0);
        }
        return sum;
      }, 0)
    );

    const summary = computeStudentPaymentSummary(activePayments, monthlyRate, academicYearNum);

    const billingStartMonth = Math.min(
      12,
      Math.max(1, Number(student?.fees_start_month) || 1)
    );
    let monthlyDueToDate = 0;
    let monthlyPaidToDate = 0;
    for (let m = billingStartMonth; m <= effectiveCurrentMonth; m++) {
      monthlyDueToDate = roundCurrency(monthlyDueToDate + monthlyRate);
      if (summary.paidMonths.includes(m)) {
        monthlyPaidToDate = roundCurrency(monthlyPaidToDate + monthlyRate);
      } else if (summary.partiallyPaidMonths[m]) {
        monthlyPaidToDate = roundCurrency(monthlyPaidToDate + summary.partiallyPaidMonths[m].paid);
      }
    }

    const nonMonthlyFees = feeStructures.filter((fs) => !isMonthlyFee(fs.fee_type));
    const totalNonMonthlyBilled = roundCurrency(
      nonMonthlyFees.reduce((sum, fs) => sum + Number(fs.amount || 0), 0)
    );
    const nonMonthlyDue = nonMonthlyFees.reduce((sum, fs) => {
      const fType = (fs.fee_type || "").toLowerCase().trim();
      const isPaid =
        summary.paidYearlyFees.includes(fType) ||
        summary.paidExamFees.some((k) => k.startsWith(fType));
      return sum + (isPaid ? 0 : Number(fs.amount || 0));
    }, 0);

    const totalExpected = roundCurrency(monthlyDueToDate + summary.totalArrears + totalNonMonthlyBilled);
    const pendingDue = roundCurrency(
      Math.max(0, monthlyDueToDate - monthlyPaidToDate + summary.totalArrears + nonMonthlyDue)
    );

    return {
      pendingDue,
      totalExpected,
      hasConfiguredFees: feeStructures.length > 0,
      activePaymentsCount: activePayments.length,
    };
  }, [payments, feeStructures, schoolInfo, student]);

  const pendingDue = feeStatus.pendingDue;

  const attendanceSummary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let leave = 0;
    const monthly: Record<string, { present: number; absent: number; late: number; leave: number }> = {};
    for (const row of attendance) {
      const raw = (row.status || "").toUpperCase().trim();
      const month = (row.att_date || "").slice(0, 7);
      if (month && !monthly[month]) monthly[month] = { present: 0, absent: 0, late: 0, leave: 0 };
      if (raw === "P" || raw === "PRESENT") {
        present += 1;
        if (month) monthly[month].present += 1;
      } else if (raw === "A" || raw === "ABSENT") {
        absent += 1;
        if (month) monthly[month].absent += 1;
      } else if (raw === "L" || raw === "LATE") {
        late += 1;
        if (month) monthly[month].late += 1;
      } else if (raw === "LV" || raw === "LEAVE") {
        leave += 1;
        if (month) monthly[month].leave += 1;
      }
    }
    const total = present + absent + late;
    return {
      present,
      absent,
      late,
      leave,
      total,
      percentage: total ? Math.round(((present + late) / total) * 100) : 0,
      monthly,
    };
  }, [attendance]);

  if (loading || roleLoading) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-border">
          <div className="flex items-center gap-4">
            <Skeleton className="size-14 rounded-2xl shrink-0" />
            <div className="space-y-2">
              <Skeleton className="h-7 w-52 rounded-md" />
              <Skeleton className="h-4 w-64 rounded-md" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-32 rounded-lg" />
            <Skeleton className="h-10 w-36 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-10 w-96 max-w-full rounded-lg" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="text-center py-16 space-y-4">
        <div
          role="alert"
          className={`${SURFACE_ALERT_DANGER} max-w-md mx-auto p-4 text-sm flex items-center justify-center gap-2`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{loadError}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => setRetryKey((k) => k + 1)}>
            <RotateCcw className="w-4 h-4 mr-2" /> Retry
          </Button>
          <Button asChild variant="outline">
            <Link href="/students">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to students
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (
    student &&
    role === "class_teacher" &&
    !hasClassAccess(student.class_id, student.section_id || undefined)
  ) {
    return (
      <div className="text-center py-16 space-y-4">
        <h1 className="gw-display text-[26px] text-foreground">Access restricted</h1>
        <p className="text-sm text-text-secondary">
          You can only view student profiles in your assigned class and section.
        </p>
        <Button asChild variant="outline">
          <Link href="/students">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to students
          </Link>
        </Button>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-16 space-y-4">
        <h1 className="gw-display text-[26px] text-foreground">Student not found</h1>
        <p className="text-sm text-text-secondary">The requested student profile does not exist.</p>
        <Button asChild variant="outline">
          <Link href="/students">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to students
          </Link>
        </Button>
      </div>
    );
  }

  const printSchool = schoolInfo as unknown as PrintSchoolInfo | null;
  const currentYear =
    schoolInfo?.current_academic_year || String(new Date().getFullYear());

  const handleOpenAdmitModal = () => {
    if (exams.length === 0) {
      void executePrintAdmitCard("");
      return;
    }
    setAdmitModalOpen(true);
  };

  const executePrintAdmitCard = async (examId: string) => {
    try {
      setPrintingAdmit(true);
      const supabase = createClient();
      const chosenExam = exams.find((e) => e.id === examId) || null;

      let scheduleItems: Array<{ date: string; day: string; subject: string; time: string; room?: string }> = [];
      if (examId && student.class_id) {
        const { data: schedRows } = await supabase
          .from("exam_schedules")
          .select("exam_date, start_time, end_time, subjects(name), rooms(name)")
          .eq("exam_id", examId)
          .eq("class_id", student.class_id)
          .order("exam_date")
          .order("start_time");

        scheduleItems = (schedRows || []).map((row) => {
          const subObj = row.subjects as unknown as { name?: string } | null;
          const roomObj = row.rooms as unknown as { name?: string } | null;
          const dObj = row.exam_date ? new Date(row.exam_date) : null;
          const d = dObj && !Number.isNaN(dObj.getTime())
            ? dObj.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })
            : "TBA";
          const day = dObj && !Number.isNaN(dObj.getTime())
            ? dObj.toLocaleDateString("en-US", { weekday: "short" })
            : "";
          const start = row.start_time ? String(row.start_time).slice(0, 5) : "";
          const end = row.end_time ? String(row.end_time).slice(0, 5) : "";
          return {
            date: d,
            day,
            subject: subObj?.name || "Subject",
            time: start && end ? `${start} - ${end}` : start || "TBA",
            room: roomObj?.name || undefined,
          };
        });
      }

      const [serialNumber, { generateAdmitCardHtml }] = await Promise.all([
        issueCertificateSerial({
          certificateType: "ADMIT",
          studentId: student.id,
          studentName: student.name,
          studentRoll: student.roll,
          className: student.classes?.name || null,
          academicYear: currentYear,
        }),
        import("@/lib/print-document-builder"),
      ]);
      const html = generateAdmitCardHtml(
        {
          serialNo: serialNumber || generateDocumentCode("ADM", { year: currentYear }),
          examName: chosenExam?.name || "Upcoming Examination",
          academicYear: currentYear,
          studentName: student.name,
          fatherName: student.father_name || undefined,
          className: student.classes?.name || "—",
          sectionName: student.sections?.name || undefined,
          roll: student.roll,
          studentId: student.student_id || student.roll,
          studentPhotoUrl: student.photo_url || undefined,
          schedule: scheduleItems,
        },
        printSchool
      );
      setAdmitModalOpen(false);
      setPrintPreview({
        open: true,
        title: `Admit Card — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate admit card");
    } finally {
      setPrintingAdmit(false);
    }
  };

  const handlePrintIdCard = async () => {
    try {
      const { generateStudentIdCardHtml } = await import("@/lib/print-document-builder");
      const html = generateStudentIdCardHtml(
        {
          id: student.id,
          name: student.name,
          roll: student.roll,
          studentId: student.student_id || undefined,
          className: student.classes?.name || "",
          sectionName: student.sections?.name || undefined,
          groupName: student.group_name || undefined,
          dateOfBirth: student.date_of_birth || undefined,
          bloodGroup: student.blood_group || undefined,
          photoUrl: student.photo_url || undefined,
          guardianName: student.father_name || student.mother_name || undefined,
          emergencyPhone: student.phone || undefined,
          address: student.address || undefined,
          academicYear: currentYear,
        },
        printSchool
      );
      setPrintPreview({
        open: true,
        title: `Student ID Card (CR80) — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate student ID card. Please try again.");
    }
  };

  const handlePrintAdmissionForm = async () => {
    try {
      const { generateAdmissionFormHtml } = await import("@/lib/print-document-builder");
      const html = generateAdmissionFormHtml(
        {
          formNo: generateDocumentCode("AFM", { year: currentYear }),
          seekingClass: student.classes?.name || undefined,
          studentName: student.name,
          gender: student.gender || undefined,
          dateOfBirth: student.date_of_birth || undefined,
          bloodGroup: student.blood_group || undefined,
          fatherName: student.father_name || undefined,
          motherName: student.mother_name || undefined,
          fatherPhone: student.phone || undefined,
          emergencyContact: student.phone || undefined,
          presentAddress: student.address || undefined,
          permanentAddress: student.permanent_address || student.address || undefined,
        },
        printSchool
      );
      setPrintPreview({
        open: true,
        title: `Admission Form — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate admission form. Please try again.");
    }
  };

  const handlePrintProgressReport = async () => {
    try {
      const {
        renderCompactHeader,
        renderDocTitle,
        renderSignatureBlocks,
        renderDocFooter,
        wrapInPrintHtml,
      } = await import("@/lib/print-document-builder");

      const resultsRowsHtml = results
        .map((r) => {
          const examName = exams.find((e) => e.id === r.exam_id)?.name || "Examination";
          return `
          <tr>
            <td data-emphasis="true">${escapeHtml(examName)}</td>
            <td class="pd-text-center pd-mono">${escapeHtml(r.academic_year || currentYear)}</td>
            <td class="pd-text-center pd-mono">${Number(r.total_marks || 0)} / ${Number(r.total_full_marks || 0)}</td>
            <td class="pd-text-center pd-mono">${Number(r.percentage || 0).toFixed(2)}%</td>
            <td class="pd-text-center pd-mono" data-emphasis="true">${Number(r.gpa || 0).toFixed(2)}</td>
            <td class="pd-text-center" data-emphasis="true">${escapeHtml(r.grade || "—")}</td>
          </tr>
        `;
        })
        .join("");

      const marksRowsHtml = marks
        .map(
          (m) => `
          <tr>
            <td data-emphasis="true">${escapeHtml(m.subjects?.name || "Subject")}</td>
            <td>${escapeHtml(m.exams?.name || "Examination")}</td>
            <td class="pd-text-center pd-mono" data-emphasis="true">${m.total ?? "—"}</td>
          </tr>
        `
        )
        .join("");

      const body = `
      <div style="position: relative;">
        <div class="pd-doc-content">
          ${renderCompactHeader(printSchool)}
          ${renderDocTitle("STUDENT ACADEMIC PROGRESS REPORT")}

          <div class="pd-meta-row">
            <div><strong>STUDENT:</strong> ${escapeHtml(student.name)} &nbsp;|&nbsp; <strong>ROLL:</strong> ${escapeHtml(student.roll || "—")} &nbsp;|&nbsp; <strong>STATUS:</strong> ${escapeHtml(getStudentStatusMeta(student.status).label)}</div>
            <div><strong>CLASS:</strong> ${escapeHtml(student.classes?.name || "—")} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(student.sections?.name || "—")}</div>
            <div><strong>ATTENDANCE:</strong> ${attendanceSummary.total > 0 ? `${attendanceSummary.percentage}% (${attendanceSummary.present}P / ${attendanceSummary.absent}A${attendanceSummary.late > 0 ? ` / ${attendanceSummary.late}L` : ""}${attendanceSummary.leave > 0 ? ` / ${attendanceSummary.leave}LV` : ""})` : "No records"}</div>
            <div><strong>SESSION:</strong> ${escapeHtml(currentYear)}</div>
          </div>

          <div class="pd-section-title" style="font-size: 10pt; font-weight: 700; margin: 4mm 0 2mm; text-transform: uppercase;">Examination Summary</div>
          <table class="pd-table" style="margin-bottom: 5mm;">
            <thead>
              <tr>
                <th>Examination</th>
                <th class="pd-text-center">Session</th>
                <th class="pd-text-center">Marks</th>
                <th class="pd-text-center">Percentage</th>
                <th class="pd-text-center">GPA</th>
                <th class="pd-text-center">Grade</th>
              </tr>
            </thead>
            <tbody>
              ${resultsRowsHtml || `<tr><td colspan="6" class="pd-text-center" style="padding: 4mm; color: var(--p-ink-3);">No computed examination results recorded yet.</td></tr>`}
            </tbody>
          </table>

          <div class="pd-section-title" style="font-size: 10pt; font-weight: 700; margin: 4mm 0 2mm; text-transform: uppercase;">Subject Marks History</div>
          <table class="pd-table" style="margin-bottom: 6mm;">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Examination</th>
                <th class="pd-text-center">Obtained Marks</th>
              </tr>
            </thead>
            <tbody>
              ${marksRowsHtml || `<tr><td colspan="3" class="pd-text-center" style="padding: 4mm; color: var(--p-ink-3);">No subject marks recorded yet.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatureBlocks([
            { title: "Class Teacher" },
            { title: "Principal", name: printSchool?.principal_name || undefined },
          ])}

          ${renderDocFooter({
            docNo: generateDocumentCode("PRG", { year: currentYear }),
            website: printSchool?.website || undefined,
          })}
        </div>
      </div>
    `;

      const html = wrapInPrintHtml({
        title: `Academic_Progress_Report_${student.name.replace(/\s+/g, "_")}`,
        body,
        orientation: "portrait",
        theme: "minimal",
        minimalVariant: "flow",
        school: printSchool,
      });

      setPrintPreview({
        open: true,
        title: `Academic Progress Report — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate academic progress report. Please try again.");
    }
  };

  const attendanceKpiItems: KpiStripItem[] = [
    {
      id: "att-present",
      label: "Present",
      value: attendanceSummary.present,
      badge: {
        text: "Days attended",
        tone: attendanceSummary.present > 0 ? "success" : "neutral",
      },
      primaryFact: `${attendanceSummary.total} recorded days`,
    },
    {
      id: "att-absent",
      label: "Absent",
      value: attendanceSummary.absent,
      badge: {
        text:
          attendanceSummary.total === 0
            ? "No records yet"
            : attendanceSummary.absent > 0
              ? "Missed days"
              : "Zero absences",
        tone:
          attendanceSummary.total === 0
            ? "neutral"
            : attendanceSummary.absent > 0
              ? "danger"
              : "success",
      },
      primaryFact:
        attendanceSummary.late > 0
          ? `${attendanceSummary.late} late arrival${attendanceSummary.late === 1 ? "" : "s"}`
          : "Daily roll call status",
    },
    {
      id: "att-rate",
      label: "Attendance rate",
      value: attendanceSummary.total === 0 ? "—" : attendanceSummary.percentage,
      unit: attendanceSummary.total === 0 ? undefined : "%",
      badge: {
        text:
          attendanceSummary.total === 0
            ? "No records yet"
            : attendanceSummary.percentage >= 75
              ? "On track"
              : "Low",
        tone:
          attendanceSummary.total === 0
            ? "neutral"
            : attendanceSummary.percentage >= 75
              ? "success"
              : "warning",
      },
      primaryFact: "Minimum target 75%",
    },
  ];

  const normalizedStatus = normalizeStudentStatus(student.status);
  const statusMeta = getStudentStatusMeta(normalizedStatus);
  const canManageStatus =
    role === "super_admin" ||
    role === "admin" ||
    (role === "class_teacher" &&
      hasClassAccess(student.class_id, student.section_id || undefined));

  const executeStatusUpdate = async (nextStatus: StudentStatus) => {
    setStatusUpdating(true);
    try {
      const res = await updateStudentStatusAction({
        student_id: student.id,
        status: nextStatus,
      });
      if (res.success) {
        studentProfileCache.delete(student.id);
        setStudent((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        toast.success(
          res.message ??
            `${student.name} marked as ${STUDENT_STATUS_META[nextStatus].label}`
        );
      } else {
        toast.error(res.message ?? "Failed to update student status");
      }
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleSelectStatus = (nextStatus: StudentStatus) => {
    if (nextStatus === normalizedStatus) return;
    if (nextStatus === "active") {
      void executeStatusUpdate("active");
      return;
    }
    setStatusConfirm({ open: true, nextStatus });
  };

  return (
    <div className="space-y-6">
      {subLoadError && (
        <div
          role="alert"
          className={`${SURFACE_ALERT_DANGER} px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
        >
          <div className="flex items-start sm:items-center gap-2 text-sm">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" strokeWidth={1.75} />
            <span>{subLoadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRetryKey((k) => k + 1)}
            className="shrink-0 h-9 rounded-lg border-border-strong bg-card"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}
      <PageHeader
        className="mb-0"
        leading={
          student.photo_url && !photoFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={student.photo_url}
              alt={student.name}
              onError={() => setPhotoFailed(true)}
              className="size-14 rounded-2xl object-cover border border-border bg-card shrink-0"
            />
          ) : (
            <div className="size-14 rounded-2xl bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center font-semibold text-2xl border border-primary/20 shrink-0">
              {student.name ? student.name.charAt(0).toUpperCase() : "S"}
            </div>
          )
        }
        title={student.name}
        badge={
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusMeta.badgeVariant} dot>
              {statusMeta.label}
            </Badge>
            <Badge variant="neutral">
              {student.residence_type === "residential" ? (
                <>
                  <Building2 size={12} /> Residential
                </>
              ) : student.residence_type === "day_care" ? (
                <>
                  <Clock size={12} /> Day care
                </>
              ) : (
                <>
                  <School size={12} /> Non-residential
                </>
              )}
            </Badge>
            {student.uses_transport && (
              <Badge variant="neutral">
                <Bus size={12} /> Transport: {student.transport_route || "Yes"}
              </Badge>
            )}
          </div>
        }
        meta={
          <span className="tabular-nums">
            Roll <span className="font-semibold text-foreground">{student.roll || student.roll_number}</span>
            {student.student_id ? (
              <>
                {" "}· <span className="font-medium text-foreground">{student.student_id}</span>
              </>
            ) : null}{" "}
            · <span className="font-semibold text-foreground">{student.classes?.name || "N/A"}</span> ({student.sections?.name || "N/A"})
          </span>
        }
        actionsClassName="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full xl:w-auto"
        actions={
          <>
            {canManageStatus && (
              <Select
                value={normalizedStatus}
                disabled={statusUpdating}
                onValueChange={(val) => handleSelectStatus(val as StudentStatus)}
              >
                <SelectTrigger
                  aria-label="Change enrollment status"
                  className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-[152px] text-[13.5px] font-medium`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STUDENT_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {STUDENT_STATUS_META[st].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <DropdownMenu
              align="end"
              buttonSize="sm"
              className="col-span-2 sm:col-span-1 w-full sm:w-auto"
              triggerClassName={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto justify-center`}
              options={[
                {
                  label: "Academic progress report",
                  onClick: () => void handlePrintProgressReport(),
                  Icon: <BarChart3 className="h-4 w-4" />,
                },
                {
                  label: "Examination admit card",
                  onClick: handleOpenAdmitModal,
                  Icon: <GraduationCap className="h-4 w-4" />,
                },
                {
                  label: "Student ID card (CR80)",
                  onClick: () => void handlePrintIdCard(),
                  Icon: <CreditCard className="h-4 w-4" />,
                },
                {
                  label: "Admission form (archival)",
                  onClick: () => void handlePrintAdmissionForm(),
                  Icon: <School className="h-4 w-4" />,
                },
              ]}
            >
              <span className="inline-flex items-center gap-1.5">
                <Printer className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Print documents</span>
              </span>
            </DropdownMenu>
            <Button asChild variant="outline" size="sm" className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto min-w-0 px-2.5 sm:px-3`}>
              <Link
                href={`/students?classId=${encodeURIComponent(student.class_id || "")}&status=${encodeURIComponent(normalizedStatus)}&q=${encodeURIComponent(student.roll || student.name || "")}`}
              >
                <Pencil className="w-4 h-4" strokeWidth={1.75} />
                <span>Edit in directory</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className={`${SURFACE_MASTHEAD_OUTLINE} w-full sm:w-auto min-w-0 px-2.5 sm:px-3`}>
              <Link href={`/students${normalizedStatus !== "active" ? `?status=${encodeURIComponent(normalizedStatus)}` : ""}`}>
                <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                <span>All students</span>
              </Link>
            </Button>
          </>
        }
      />

      {normalizedStatus !== "active" && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-[13.5px] text-[var(--warning-text)]">
            <UserMinus className="size-4 shrink-0 mt-0.5 sm:mt-0" strokeWidth={1.75} />
            <span>
              <strong className="font-semibold">{statusMeta.label} record:</strong>{" "}
              {statusMeta.description}
            </span>
          </div>
          {canManageStatus && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={statusUpdating}
              onClick={() => handleSelectStatus("active")}
              className="h-9 rounded-lg border-border-strong bg-card gap-1.5"
            >
              <UserCheck className="size-3.5" strokeWidth={1.75} />
              <span>Reactivate student</span>
            </Button>
          )}
        </div>
      )}

      <Tabs defaultValue="profile" className="space-y-6">
        <div className="w-full overflow-x-auto no-scrollbar">
          <TabsList className="w-max md:w-full justify-start">
            <TabsTrigger value="profile" className="gap-2">
              <User className="h-4 w-4" strokeWidth={1.75} /> Profile info
            </TabsTrigger>
            <TabsTrigger value="academic" className="gap-2">
              <Award className="h-4 w-4" strokeWidth={1.75} /> Academic &amp; marks
            </TabsTrigger>
            <TabsTrigger value="attendance" className="gap-2">
              <CalendarCheck className="h-4 w-4" strokeWidth={1.75} /> Attendance
            </TabsTrigger>
            <TabsTrigger value="finance" className="gap-2">
              <Receipt className="h-4 w-4" strokeWidth={1.75} /> Tuition &amp; fees
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="profile" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Personal &amp; guardian details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-text-muted text-[13px] block">Father&apos;s name</span>
                  <span className="font-medium">{student.father_name || student.guardian_name || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Mother&apos;s name</span>
                  <span className="font-medium">{student.mother_name || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Phone number</span>
                  <span className="font-mono tabular-nums font-medium">{student.phone || student.guardian_phone || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Gender</span>
                  <span className="font-medium capitalize">{student.gender || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Date of birth</span>
                  <span className="font-mono tabular-nums font-medium">{formatDate(student.date_of_birth)}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Blood group</span>
                  <span className="font-semibold text-foreground">{student.blood_group || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Guardian email</span>
                  <span className="font-medium break-all">{student.guardian_email || "—"}</span>
                </div>
                <div>
                  <span className="text-text-muted text-[13px] block">Academic group</span>
                  <span className="font-medium">
                    {student.group_name && student.group_name !== "None" ? student.group_name : "General"}
                  </span>
                </div>
                {student.programme && (
                  <div>
                    <span className="text-text-muted text-[13px] block">Programme</span>
                    <span className="font-medium">{student.programme}</span>
                  </div>
                )}
                {student.shift && (
                  <div>
                    <span className="text-text-muted text-[13px] block">Shift</span>
                    <span className="font-medium">{student.shift}</span>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <span className="text-text-muted text-[13px] block mb-1">
                    Present address
                  </span>
                  <span className="font-medium leading-relaxed">{student.address || "No address provided"}</span>
                </div>
                {student.permanent_address &&
                  student.permanent_address !== student.address && (
                    <div className="sm:col-span-2">
                      <span className="text-text-muted text-[13px] block mb-1">
                        Permanent address
                      </span>
                      <span className="font-medium leading-relaxed">
                        {student.permanent_address}
                      </span>
                    </div>
                  )}
              </CardContent>
            </Card>

            {/* Residence & Transport Details Card */}
            <Card>
              <CardHeader>
                <CardTitle>Residence &amp; transport details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <span className="text-text-muted">Enrollment status</span>
                  <Badge variant={statusMeta.badgeVariant} dot>
                    {statusMeta.label}
                  </Badge>
                </div>
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <span className="text-text-muted">Residence type</span>
                  <Badge variant="outline" className="capitalize">
                    {student.residence_type === "residential"
                      ? "Residential"
                      : student.residence_type === "day_care"
                        ? "Day care"
                        : "Non-residential"}
                  </Badge>
                </div>

                {student.residence_type === "residential" ? (
                  <div className="space-y-1.5">
                    <span className="text-text-muted text-[13px]">Hostel details</span>
                    <p className="font-medium border border-border bg-background/60 p-3 rounded-lg">
                      {student.dormitory_info || "No dormitory info provided"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-text-muted">School transport service</span>
                      <Badge variant={student.uses_transport ? "success" : "neutral"}>
                        {student.uses_transport ? "Enrolled" : "Not used"}
                      </Badge>
                    </div>
                    {student.uses_transport && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-border bg-background/60 p-3 rounded-lg text-xs">
                        <div>
                          <span className="text-text-muted text-[13px] font-semibold block">Route</span>
                          <span className="font-semibold">{student.transport_route || "—"}</span>
                        </div>
                        <div>
                          <span className="text-text-muted text-[13px] font-semibold block">Pickup point</span>
                          <span className="font-semibold">{student.pickup_point || "—"}</span>
                        </div>
                        <div className="sm:col-span-2 pt-2 border-t border-border">
                          <span className="text-text-muted text-[13px] font-semibold block">Vehicle no.</span>
                          <span className="font-semibold">{student.vehicle_no || "—"}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="academic" className="space-y-4">
          {results.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Examination results summary</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-border/80">
                  {results.map((r) => {
                    const examName =
                      exams.find((e) => e.id === r.exam_id)?.name || "Examination";
                    return (
                      <div
                        key={r.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-foreground">{examName}</span>
                          <span className="text-[13px] text-text-muted block tabular-nums">
                            Session {r.academic_year || currentYear} · {Number(r.total_marks || 0)} / {Number(r.total_full_marks || 0)} marks ({Number(r.percentage || 0).toFixed(1)}%)
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge variant="neutral" className="tabular-nums">
                            GPA {Number(r.gpa || 0).toFixed(2)}
                          </Badge>
                          <Badge
                            variant={
                              String(r.grade || "").toUpperCase() === "F"
                                ? "destructive"
                                : "success"
                            }
                          >
                            {r.grade || "—"}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Marks &amp; performance history</CardTitle>
            </CardHeader>
            <CardContent>
              {marks.length === 0 ? (
                <p className="text-sm text-text-muted py-6 text-center">No examination marks recorded yet.</p>
              ) : (
                <div className="divide-y divide-border/80">
                  {marks.map((m) => (
                    <div key={m.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">{m.subjects?.name}</span>
                        <span className="text-[13px] text-text-muted block">{m.exams?.name}</span>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-primary shrink-0 text-right">
                        {m.total ?? "—"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="attendance" className="space-y-4">
          <KpiStrip items={attendanceKpiItems} columns={3} ariaLabel="Student attendance summary" />

          <Card>
            <CardContent className="p-5 sm:p-6">
              <AttendanceCalendar
                records={attendance}
                events={calendarEvents}
                title="Attendance & academic calendar"
                calendarHref="/administration/calendar"
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Monthly breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {Object.keys(attendanceSummary.monthly).length === 0 ? (
                  <p className="text-sm text-text-muted py-4 text-center">
                    No attendance records found for this student.
                  </p>
                ) : (
                  Object.entries(attendanceSummary.monthly)
                    .sort((a, b) => b[0].localeCompare(a[0]))
                    .map(([month, v]) => (
                      <div
                        key={month}
                        className="flex items-center justify-between border-b border-border pb-3 last:border-0 last:pb-0 text-sm"
                      >
                        <span className="font-medium text-foreground font-mono tabular-nums">{month}</span>
                        <span className="font-medium tabular-nums">
                          <span className="text-[var(--success-text)]">P: {v.present}</span>
                          <span className="text-border-strong mx-2">|</span>
                          <span className="text-[var(--danger-text)]">A: {v.absent}</span>
                          {v.late > 0 && (
                            <>
                              <span className="text-border-strong mx-2">|</span>
                              <span className="text-[var(--warning-text)]">L: {v.late}</span>
                            </>
                          )}
                          {v.leave > 0 && (
                            <>
                              <span className="text-border-strong mx-2">|</span>
                              <span className="text-[var(--info-text)]">LV: {v.leave}</span>
                            </>
                          )}
                        </span>
                      </div>
                    ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recent attendance records</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {attendance.length === 0 ? (
                  <p className="text-sm text-text-muted py-4 text-center">
                    No daily attendance entries recorded yet.
                  </p>
                ) : (
                  attendance.slice(0, 15).map((rec) => {
                    const st = (rec.status || "").toUpperCase().trim();
                    const isPresent = st === "P" || st === "PRESENT";
                    const isLate = st === "L" || st === "LATE";
                    const isLeave = st === "LV" || st === "LEAVE";
                    return (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between border-b border-border pb-2.5 last:border-0 last:pb-0 text-sm"
                      >
                        <span className="font-mono tabular-nums text-foreground">
                          {formatDhakaDate(rec.att_date)}
                        </span>
                        <Badge
                          variant={
                            isPresent
                              ? "success"
                              : isLate
                                ? "warning"
                                : isLeave
                                  ? "info"
                                  : "destructive"
                          }
                        >
                          {isPresent
                            ? "Present"
                            : isLate
                              ? "Late"
                              : isLeave
                                ? "Leave"
                                : "Absent"}
                        </Badge>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="finance">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>Fee &amp; tuition payment history</CardTitle>
              {pendingDue > 0 ? (
                <Badge variant="destructive" className="font-mono tabular-nums">
                  Pending due: {formatCurrency(pendingDue)}
                </Badge>
              ) : !feeStatus.hasConfiguredFees && feeStatus.activePaymentsCount === 0 ? (
                <Badge variant="neutral">
                  No fee set
                </Badge>
              ) : feeStatus.totalExpected <= 0 && feeStatus.activePaymentsCount === 0 ? (
                <Badge variant="neutral">
                  No invoices
                </Badge>
              ) : (
                <Badge variant="success">
                  Dues cleared
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-text-muted py-6 text-center">No fee payments found for this student.</p>
              ) : (
                <div className="divide-y divide-border/80">
                  {payments.map((p) => {
                    const voided = isPaymentVoid(p);
                    return (
                      <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-foreground">Receipt #{p.receipt_number}</span>
                          <span className="text-[13px] text-text-muted block">
                            {formatDate(p.payment_date)}
                            {voided && p.void_reason ? ` · Voided: ${p.void_reason}` : ""}
                          </span>
                        </div>
                        <div className="shrink-0 text-right">
                          <span
                            className={`font-mono font-semibold tabular-nums block ${
                              voided
                                ? "line-through text-text-muted"
                                : "text-[var(--success-text)]"
                            }`}
                          >
                            {formatCurrency(p.amount_paid)}
                          </span>
                          <Badge
                            variant={voided ? "destructive" : "outline"}
                            className="text-[13px] capitalize"
                          >
                            {voided ? "Void" : p.status || "Paid"}
                          </Badge>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Admit Card Exam Selector Dialog (Bottom Sheet on mobile) */}
      <Credenza open={admitModalOpen} onOpenChange={setAdmitModalOpen}>
        <CredenzaContent className="sm:max-w-md">
          <CredenzaHeader>
            <CredenzaTitle>Select examination for admit card</CredenzaTitle>
            <CredenzaDescription>
              Choose the examination term to load its official schedule, room numbers, and timings.
            </CredenzaDescription>
          </CredenzaHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="admit-exam-select">Examination</Label>
            <Select value={selectedAdmitExamId} onValueChange={setSelectedAdmitExamId}>
              <SelectTrigger id="admit-exam-select">
                <SelectValue placeholder="Select examination" />
              </SelectTrigger>
              <SelectContent>
                {exams.map((ex) => (
                  <SelectItem key={ex.id} value={ex.id}>
                    {ex.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <CredenzaFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAdmitModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={printingAdmit || !selectedAdmitExamId}
              onClick={() => void executePrintAdmitCard(selectedAdmitExamId)}
              className="gap-1.5"
            >
              <Printer className="h-4 w-4" />
              {printingAdmit ? "Preparing..." : "Print admit card"}
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>

      <ConfirmDialog
        open={statusConfirm.open}
        onOpenChange={(open) =>
          setStatusConfirm((prev) => ({ ...prev, open }))
        }
        title={`Mark "${student.name}" as ${STUDENT_STATUS_META[statusConfirm.nextStatus].label}?`}
        description={`${STUDENT_STATUS_META[statusConfirm.nextStatus].description} You can reactivate this student at any time.`}
        confirmLabel={`Mark ${STUDENT_STATUS_META[statusConfirm.nextStatus].label.toLowerCase()}`}
        variant={statusConfirm.nextStatus === "inactive" ? "destructive" : "default"}
        onConfirm={async () => {
          await executeStatusUpdate(statusConfirm.nextStatus);
          setStatusConfirm((prev) => ({ ...prev, open: false }));
        }}
      />

      <PrintPreviewModal
        open={printPreview.open}
        onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
        title={printPreview.title}
        html={printPreview.html}
        landscape={printPreview.landscape}
      />
    </div>
  );
}

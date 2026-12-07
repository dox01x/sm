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
  Home,
  MapPin,
  Printer,
  CreditCard,
  FileText,
  MoveRight,
  GraduationCap,
  AlertCircle,
  RotateCcw,
  CalendarCheck,
  BarChart3,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { HeatCalendar, type HeatCalendarDatum } from "@/components/ui/heat-calendar";
import { StatCardGroup, StatCardItem } from "@/components/ui/stat-card-group";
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
import { formatDhakaDate } from "@/lib/date-utils";
import { issueCertificateSerial } from "@/lib/certificates";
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
  const [feeStructures, setFeeStructures] = useState<FeeStructureRow[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);

  // Admit Card exam selector dialog
  const [admitModalOpen, setAdmitModalOpen] = useState(false);
  const [selectedAdmitExamId, setSelectedAdmitExamId] = useState<string>("");
  const [printingAdmit, setPrintingAdmit] = useState(false);
  const [issuingCert, setIssuingCert] = useState(false);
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
        setLoadError(null);
        setSubLoadError(null);
        const supabase = createClient();
        const [{ data: s, error: studentErr }, sInfo, examList] = await Promise.all([
          supabase
            .from("students")
            .select("*, classes(id, name), sections(id, name)")
            .eq("id", studentId)
            .maybeSingle(),
          getCachedSchoolInfo(),
          getCachedExams(),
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

          const [
            { data: p, error: payErr },
            { data: m, error: marksErr },
            { data: att, error: attErr },
            { data: resRows, error: resErr },
            feeRes,
          ] = await Promise.all([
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
              .order("att_date", { ascending: false })
              .limit(300),
            supabase
              .from("results")
              .select("id, student_id, exam_id, academic_year, total_marks, total_full_marks, percentage, gpa, grade, created_at")
              .eq("student_id", studentId)
              .order("created_at", { ascending: false }),
            className
              ? supabase
                  .from("fee_structure")
                  .select("class_name, fee_type, amount")
                  .eq("academic_year", activeYear)
                  .eq("is_active", true)
              : Promise.resolve({ data: [] as FeeStructureRow[], error: null }),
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

    let monthlyDueToDate = 0;
    let monthlyPaidToDate = 0;
    for (let m = 1; m <= effectiveCurrentMonth; m++) {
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
    const monthly: Record<string, { present: number; absent: number; late: number }> = {};
    for (const row of attendance) {
      const raw = (row.status || "").toUpperCase().trim();
      const month = (row.att_date || "").slice(0, 7);
      if (month && !monthly[month]) monthly[month] = { present: 0, absent: 0, late: 0 };
      if (raw === "P" || raw === "PRESENT") {
        present += 1;
        if (month) monthly[month].present += 1;
      } else if (raw === "A" || raw === "ABSENT") {
        absent += 1;
        if (month) monthly[month].absent += 1;
      } else if (raw === "L" || raw === "LATE") {
        late += 1;
        if (month) monthly[month].late += 1;
      }
    }
    const total = present + absent + late;
    return {
      present,
      absent,
      late,
      total,
      percentage: total ? Math.round(((present + late) / total) * 100) : 0,
      monthly,
    };
  }, [attendance]);

  const attendanceHeatmapData: HeatCalendarDatum[] = useMemo(() => {
    return attendance.map((row) => {
      const raw = (row.status || "").toUpperCase().trim();
      let status: HeatCalendarDatum["status"] = "none";
      let label = "No record";
      let value = 0;

      if (raw === "P" || raw === "PRESENT") {
        status = "present";
        label = "Present";
        value = 100;
      } else if (raw === "L" || raw === "LATE") {
        status = "late";
        label = "Late";
        value = 50;
      } else if (raw === "A" || raw === "ABSENT") {
        status = "absent";
        label = "Absent";
        value = 0;
      }

      return {
        date: (row.att_date || "").slice(0, 10),
        value,
        status,
        label,
      };
    });
  }, [attendance]);

  if (loading || roleLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-muted animate-pulse rounded-md" />
        <div className="h-48 bg-muted animate-pulse rounded-lg" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="text-center py-16 space-y-4">
        <div
          role="alert"
          className="max-w-md mx-auto rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive flex items-center justify-center gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => setRetryKey((k) => k + 1)}>
            <RotateCcw className="w-4 h-4 mr-2" /> Retry
          </Button>
          <Button asChild variant="outline">
            <Link href="/students">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to Students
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
        <h2 className="text-xl font-bold">Access Restricted</h2>
        <p className="text-sm text-muted-foreground">
          You can only view student profiles in your assigned class and section.
        </p>
        <Button asChild variant="outline">
          <Link href="/students">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Students
          </Link>
        </Button>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-16 space-y-4">
        <h2 className="text-xl font-bold">Student Not Found</h2>
        <p className="text-sm text-muted-foreground">The requested student profile does not exist.</p>
        <Button asChild variant="outline">
          <Link href="/students">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Students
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

      const { generateAdmitCardHtml } = await import("@/lib/print-document-builder");
      const html = generateAdmitCardHtml(
        {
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
    const { generateStudentIdCardHtml } = await import("@/lib/print-document-builder");
    const html = generateStudentIdCardHtml(
      {
        id: student.id,
        name: student.name,
        roll: student.roll,
        studentId: student.student_id || student.roll,
        className: student.classes?.name || "—",
        sectionName: student.sections?.name || "—",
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
  };

  const handlePrintTestimonial = async () => {
    if (issuingCert) return;
    setIssuingCert(true);
    try {
      const [serialNumber, { generateTestimonialHtml }] = await Promise.all([
        issueCertificateSerial({
          certificateType: "TESTIMONIAL",
          studentId: student.id,
          studentName: student.name,
          studentRoll: student.roll,
          className: student.classes?.name || null,
          academicYear: currentYear,
        }),
        import("@/lib/print-document-builder"),
      ]);

      const html = generateTestimonialHtml(
        {
          studentName: student.name,
          gender: student.gender || undefined,
          fatherName: student.father_name || undefined,
          motherName: student.mother_name || undefined,
          address: student.address || undefined,
          roll: student.roll,
          studentId: student.student_id || undefined,
          className: student.classes?.name || "—",
          sectionName: student.sections?.name || undefined,
          academicYear: currentYear,
          dateOfBirth: student.date_of_birth || undefined,
        },
        printSchool,
        serialNumber ? { serialNumber } : undefined
      );
      setPrintPreview({
        open: true,
        title: `Testimonial — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate testimonial.");
    } finally {
      setIssuingCert(false);
    }
  };

  const handlePrintTransferCertificate = async () => {
    if (issuingCert) return;
    setIssuingCert(true);
    try {
      const [serialNumber, { generateTransferCertificateHtml }] = await Promise.all([
        issueCertificateSerial({
          certificateType: "TC",
          studentId: student.id,
          studentName: student.name,
          studentRoll: student.roll,
          className: student.classes?.name || null,
          academicYear: currentYear,
          metadata: { duesCleared: pendingDue <= 0, pendingDue },
        }),
        import("@/lib/print-document-builder"),
      ]);

      const html = generateTransferCertificateHtml(
        {
          studentName: student.name,
          fatherName: student.father_name || undefined,
          motherName: student.mother_name || undefined,
          roll: student.roll,
          studentId: student.student_id || undefined,
          admissionNo: student.student_id || `ADM-${student.roll}`,
          lastClass: student.classes?.name || "—",
          sectionName: student.sections?.name || undefined,
          dateOfBirth: student.date_of_birth || undefined,
          academicYear: currentYear,
          duesCleared: pendingDue <= 0,
        },
        printSchool,
        serialNumber ? { serialNumber } : undefined
      );
      setPrintPreview({
        open: true,
        title: `Transfer Certificate — ${student.name}`,
        html,
        landscape: false,
      });
    } catch {
      toast.error("Failed to generate transfer certificate.");
    } finally {
      setIssuingCert(false);
    }
  };

  const handlePrintAdmissionForm = async () => {
    const { generateAdmissionFormHtml } = await import("@/lib/print-document-builder");
    const html = generateAdmissionFormHtml(
      {
        formNo: student.student_id ? `ADM-${student.student_id}` : undefined,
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
        permanentAddress: student.address || undefined,
      },
      printSchool
    );
    setPrintPreview({
      open: true,
      title: `Admission Form — ${student.name}`,
      html,
      landscape: false,
    });
  };

  const handlePrintProgressReport = async () => {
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
            <td style="font-weight: 600;">${escapeHtml(examName)}</td>
            <td class="pd-text-center pd-mono">${escapeHtml(r.academic_year || currentYear)}</td>
            <td class="pd-text-center pd-mono">${Number(r.total_marks || 0)} / ${Number(r.total_full_marks || 0)}</td>
            <td class="pd-text-center pd-mono">${Number(r.percentage || 0).toFixed(2)}%</td>
            <td class="pd-text-center pd-mono" style="font-weight: 700;">${Number(r.gpa || 0).toFixed(2)}</td>
            <td class="pd-text-center" style="font-weight: 700;">${escapeHtml(r.grade || "—")}</td>
          </tr>
        `;
      })
      .join("");

    const marksRowsHtml = marks
      .map(
        (m) => `
          <tr>
            <td style="font-weight: 600;">${escapeHtml(m.subjects?.name || "Subject")}</td>
            <td>${escapeHtml(m.exams?.name || "Examination")}</td>
            <td class="pd-text-center pd-mono" style="font-weight: 700;">${m.total ?? "—"}</td>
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
            <div><strong>STUDENT:</strong> ${escapeHtml(student.name)} &nbsp;|&nbsp; <strong>ROLL:</strong> ${escapeHtml(student.roll || "—")}</div>
            <div><strong>CLASS:</strong> ${escapeHtml(student.classes?.name || "—")} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(student.sections?.name || "—")}</div>
            <div><strong>ATTENDANCE:</strong> ${attendanceSummary.total > 0 ? `${attendanceSummary.percentage}% (${attendanceSummary.present}P / ${attendanceSummary.absent}A)` : "No records"}</div>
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
            docNo: `Progress-${currentYear}-${student.roll || student.id.slice(0, 6).toUpperCase()}`,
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
  };

  const handlePrintHonorCertificate = async () => {
    if (issuingCert) return;
    setIssuingCert(true);
    try {
      const [serialNumber, { generateHonorCertificateHtml }] = await Promise.all([
        issueCertificateSerial({
          certificateType: "MERIT",
          studentId: student.id,
          studentName: student.name,
          studentRoll: student.roll,
          className: student.classes?.name || null,
          academicYear: currentYear,
        }),
        import("@/lib/print-document-builder"),
      ]);

      const html = generateHonorCertificateHtml(
        {
          studentName: student.name,
          className: student.classes?.name || "—",
          sectionName: student.sections?.name || undefined,
          roll: student.roll,
          achievement: "Outstanding Academic Excellence & Exemplary Discipline",
          academicYear: currentYear,
        },
        printSchool,
        serialNumber ? { serialNumber } : undefined
      );
      setPrintPreview({
        open: true,
        title: `Honor Certificate — ${student.name}`,
        html,
        landscape: true,
      });
    } catch {
      toast.error("Failed to generate honor certificate.");
    } finally {
      setIssuingCert(false);
    }
  };

  return (
    <div className="space-y-6">
      {subLoadError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{subLoadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRetryKey((k) => k + 1)}
            className="shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-2xl border border-primary/20">
            {student.name ? student.name.charAt(0).toUpperCase() : "S"}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">{student.name}</h1>
              <Badge variant="outline" className="capitalize">
                {student.status || "Active"}
              </Badge>

              {/* Residence Badge */}
              <Badge variant="secondary" className="font-medium text-xs bg-[var(--surface-sunken)] text-foreground border border-border">
                {student.residence_type === "residential" ? (
                  <>
                    <Building2 size={12} /> Residential
                  </>
                ) : student.residence_type === "day_care" ? (
                  <>
                    <Clock size={12} /> Day Care
                  </>
                ) : (
                  <>
                    <School size={12} /> Non-Residential
                  </>
                )}
              </Badge>

              {/* Transport Badge */}
              {student.uses_transport && (
                <Badge variant="secondary" className="bg-[var(--surface-sunken)] text-foreground border border-border font-medium text-xs">
                  <Bus size={12} /> Transport: {student.transport_route || "Yes"}
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              Roll: <span className="font-mono tabular-nums font-semibold text-foreground">{student.roll || student.roll_number}</span> • Class:{" "}
              <span className="font-semibold text-foreground">{student.classes?.name || "N/A"}</span> ({student.sections?.name || "N/A"})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <DropdownMenu
            align="end"
            buttonSize="sm"
            triggerClassName="gap-1.5"
            options={[
              {
                label: "Academic Progress Report",
                onClick: () => void handlePrintProgressReport(),
                Icon: <BarChart3 className="h-4 w-4" />,
              },
              {
                label: "Examination Admit Card",
                onClick: handleOpenAdmitModal,
                Icon: <GraduationCap className="h-4 w-4" />,
              },
              {
                label: "Student ID Card (CR80)",
                onClick: () => void handlePrintIdCard(),
                Icon: <CreditCard className="h-4 w-4" />,
              },
              {
                label: issuingCert ? "Testimonial (Issuing...)" : "Testimonial",
                onClick: () => void handlePrintTestimonial(),
                disabled: issuingCert,
                Icon: <FileText className="h-4 w-4" />,
              },
              {
                label: issuingCert ? "Transfer Certificate (Issuing...)" : "Transfer Certificate (TC)",
                onClick: () => void handlePrintTransferCertificate(),
                disabled: issuingCert,
                Icon: <MoveRight className="h-4 w-4" />,
              },
              {
                label: "Admission Form (Archival)",
                onClick: () => void handlePrintAdmissionForm(),
                Icon: <School className="h-4 w-4" />,
              },
              {
                label: issuingCert ? "Certificate of Merit (Issuing...)" : "Certificate of Merit",
                onClick: () => void handlePrintHonorCertificate(),
                disabled: issuingCert,
                Icon: <Award className="h-4 w-4" />,
              },
            ]}
          >
            <span className="inline-flex items-center gap-1.5">
              <Printer className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>Print Documents</span>
            </span>
          </DropdownMenu>
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/students?classId=${encodeURIComponent(student.class_id || "")}&search=${encodeURIComponent(student.roll || student.name || "")}`}
            >
              <Pencil className="w-4 h-4 mr-1.5" /> Edit in Directory
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/students">
              <ArrowLeft className="w-4 h-4 mr-1.5" /> All Students
            </Link>
          </Button>
        </div>
      </div>

      <Tabs defaultValue="profile" className="space-y-6">
        <div className="w-full overflow-x-auto no-scrollbar">
          <TabsList className="w-max md:w-full justify-start">
            <TabsTrigger value="profile" className="gap-2">
              <User className="h-4 w-4" strokeWidth={1.5} /> Profile Info
            </TabsTrigger>
            <TabsTrigger value="academic" className="gap-2">
              <Award className="h-4 w-4" strokeWidth={1.5} /> Academic & Marks
            </TabsTrigger>
            <TabsTrigger value="attendance" className="gap-2">
              <CalendarCheck className="h-4 w-4" strokeWidth={1.5} /> Attendance
            </TabsTrigger>
            <TabsTrigger value="finance" className="gap-2">
              <Receipt className="h-4 w-4" strokeWidth={1.5} /> Tuition & Fees
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="profile" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Personal & Guardian Details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs block">Father&apos;s Name</span>
                  <span className="font-medium">{student.father_name || student.guardian_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Mother&apos;s Name</span>
                  <span className="font-medium">{student.mother_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Phone Number</span>
                  <span className="font-mono tabular-nums font-medium">{student.phone || student.guardian_phone || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Gender</span>
                  <span className="font-medium capitalize">{student.gender || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Date of Birth</span>
                  <span className="font-mono tabular-nums font-medium">{formatDate(student.date_of_birth)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block">Blood Group</span>
                  <span className="font-medium text-destructive">{student.blood_group || "—"}</span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground text-xs flex items-center gap-1 mb-1">
                    <MapPin size={12} className="text-primary" /> Full Address
                  </span>
                  <span className="font-medium leading-relaxed">{student.address || "No address provided"}</span>
                </div>
              </CardContent>
            </Card>

            {/* Residence & Transport Details Card */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Home size={16} className="text-primary" />
                  Residence & Transport Details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <span className="text-muted-foreground">Residence Type</span>
                  <Badge variant="outline" className="font-bold text-xs capitalize">
                    {student.residence_type === "residential"
                      ? "Residential"
                      : student.residence_type === "day_care"
                        ? "Day Care"
                        : "Non-Residential"}
                  </Badge>
                </div>

                {student.residence_type === "residential" ? (
                  <div className="space-y-1.5">
                    <span className="text-muted-foreground text-xs">Hostel Details</span>
                    <p className="font-medium bg-muted/40 p-3 rounded-lg border border-border/50">
                      {student.dormitory_info || "No dormitory info provided"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">School Transport Service</span>
                      <Badge variant="secondary" className={student.uses_transport ? "bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)]" : "bg-muted text-muted-foreground"} >
                        {student.uses_transport ? "Active (Yes)" : "Not Used (No)"}
                      </Badge>
                    </div>
                    {student.uses_transport && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/30 p-3 rounded-lg border border-border/50 text-xs">
                        <div>
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Route</span>
                          <span className="font-semibold">{student.transport_route || "—"}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Pickup Point</span>
                          <span className="font-semibold">{student.pickup_point || "—"}</span>
                        </div>
                        <div className="sm:col-span-2 pt-2 border-t border-border/40">
                          <span className="text-muted-foreground text-[10px] uppercase font-bold block">Vehicle No</span>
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

        <TabsContent value="academic">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Marks & Performance History</CardTitle>
            </CardHeader>
            <CardContent>
              {marks.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">No examination marks recorded yet.</p>
              ) : (
                <div className="divide-y divide-border/40">
                  {marks.map((m) => (
                    <div key={m.id} className="py-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-semibold text-foreground">{m.subjects?.name}</span>
                        <span className="text-xs text-muted-foreground block">{m.exams?.name}</span>
                      </div>
                      <div className="font-mono tabular-nums font-bold text-primary">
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
          <StatCardGroup columns={3}>
            <StatCardItem
              label="Present"
              value={attendanceSummary.present}
              goodDirection="up"
              deltaDirection={attendanceSummary.present > 0 ? "up" : "flat"}
              delta="Days attended"
            />
            <StatCardItem
              label="Absent"
              value={attendanceSummary.absent}
              goodDirection="down"
              deltaDirection={
                attendanceSummary.total === 0
                  ? "flat"
                  : attendanceSummary.absent > 0
                    ? "up"
                    : "down"
              }
              delta={
                attendanceSummary.total === 0
                  ? "No records yet"
                  : attendanceSummary.absent > 0
                    ? "Missed days"
                    : "Zero absences"
              }
            />
            <StatCardItem
              label="Attendance Rate"
              value={attendanceSummary.total === 0 ? "—" : attendanceSummary.percentage}
              unit={attendanceSummary.total === 0 ? undefined : "%"}
              goodDirection="up"
              deltaDirection={
                attendanceSummary.total === 0
                  ? "flat"
                  : attendanceSummary.percentage >= 75
                    ? "up"
                    : "down"
              }
              delta={
                attendanceSummary.total === 0
                  ? "No records yet"
                  : attendanceSummary.percentage >= 75
                    ? "On track"
                    : "Low"
              }
            />
          </StatCardGroup>

          <Card>
            <CardContent className="p-5">
              <HeatCalendar
                data={attendanceHeatmapData}
                mode="status"
                weeks={16}
                title="Attendance Activity"
                subtitle="Daily presence across the last 16 weeks"
              />
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Monthly Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {Object.keys(attendanceSummary.monthly).length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    No attendance records found for this student.
                  </p>
                ) : (
                  Object.entries(attendanceSummary.monthly)
                    .sort((a, b) => b[0].localeCompare(a[0]))
                    .map(([month, v]) => (
                      <div
                        key={month}
                        className="flex items-center justify-between border-b border-border/50 pb-3 last:border-0 last:pb-0 text-sm"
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
                        </span>
                      </div>
                    ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Recent Attendance Records</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {attendance.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-4 text-center">
                    No daily attendance entries recorded yet.
                  </p>
                ) : (
                  attendance.slice(0, 15).map((rec) => {
                    const st = (rec.status || "").toUpperCase().trim();
                    const isPresent = st === "P" || st === "PRESENT";
                    const isLate = st === "L" || st === "LATE";
                    return (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between border-b border-border/50 pb-2.5 last:border-0 last:pb-0 text-sm"
                      >
                        <span className="font-mono tabular-nums text-foreground">
                          {formatDhakaDate(rec.att_date)}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            isPresent
                              ? "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--success-border)] text-xs"
                              : isLate
                                ? "bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] text-xs"
                                : "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)] text-xs"
                          }
                        >
                          {isPresent ? "Present" : isLate ? "Late" : "Absent"}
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
              <CardTitle className="text-base">Fee & Tuition Payment History</CardTitle>
              {pendingDue > 0 ? (
                <Badge variant="destructive" className="font-mono tabular-nums text-xs">
                  Pending Due: {formatCurrency(pendingDue)}
                </Badge>
              ) : !feeStatus.hasConfiguredFees && feeStatus.activePaymentsCount === 0 ? (
                <Badge variant="outline" className="text-muted-foreground text-xs">
                  No Fee Configured
                </Badge>
              ) : feeStatus.totalExpected <= 0 && feeStatus.activePaymentsCount === 0 ? (
                <Badge variant="outline" className="text-muted-foreground text-xs">
                  No Invoices
                </Badge>
              ) : (
                <Badge
                  variant="secondary"
                  className="bg-[var(--success-bg)] text-[var(--success-text)] border border-[var(--success-border)] text-xs"
                >
                  Dues Cleared
                </Badge>
              )}
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">No fee payments found for this student.</p>
              ) : (
                <div className="divide-y divide-border/40">
                  {payments.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-mono font-semibold text-foreground">Receipt #{p.receipt_number}</span>
                        <span className="text-xs text-muted-foreground block">{formatDate(p.payment_date)}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-semibold text-[var(--success-text)] tabular-nums block">{formatCurrency(p.amount_paid)}</span>
                        <Badge variant="outline" className="text-[10px] uppercase">
                          {p.status || "Paid"}
                        </Badge>
                      </div>
                    </div>
                  ))}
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
            <CredenzaTitle>Select Examination for Admit Card</CredenzaTitle>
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
              {printingAdmit ? "Preparing..." : "Print Admit Card"}
            </Button>
          </CredenzaFooter>
        </CredenzaContent>
      </Credenza>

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

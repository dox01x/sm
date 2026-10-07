"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  GraduationCap,
  LogOut,
  Calendar,
  Award,
  CreditCard,
  Bell,
  Printer,
  Phone,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";
import { printHtml } from "@/lib/print-utils";
import { formatTaka } from "@/lib/finance-utils";
import { escapeHtml } from "@/lib/utils";
import { generateTuitionReceiptHtml } from "@/lib/finance-receipt-template";
import {
  renderCompactHeader,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  wrapInPrintHtml,
} from "@/lib/print-document-builder";

export interface PortalStudent {
  id: string;
  name: string;
  roll?: string | number;
  student_id?: string;
  phone?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  classes?: { id?: string; name?: string } | null;
  sections?: { id?: string; name?: string } | null;
  residence_type?: string | null;
  present_address?: string | null;
  permanent_address?: string | null;
  date_of_birth?: string | null;
  blood_group?: string | null;
  gender?: string | null;
  uses_transport?: boolean | null;
  transport_route?: string | null;
  pickup_point?: string | null;
}

export interface PortalSchoolInfo {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  logo_url?: string;
  established_year?: string | number;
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
}

export interface PortalMark {
  id: string;
  exam_id: string;
  subject_id: string;
  theory?: number | null;
  mcq?: number | null;
  practical?: number | null;
  total?: number | null;
  subjects?: PortalSubject | null;
}

export interface PortalResult {
  id: string;
  exam_id: string;
  gpa?: number | string | null;
  grade?: string | null;
  total_marks?: number | null;
  position?: number | null;
}

export interface PortalAttendanceRecord {
  id: string;
  att_date: string;
  status: string;
  source?: string | null;
}

export interface PortalPayment {
  id: string;
  receipt_number: string;
  amount_paid: number;
  payment_date: string;
  payment_method?: string;
  fee_type?: string;
  month?: number | null;
  year?: number | null;
  status?: string;
  fee_details?: Record<string, unknown>[];
}

export interface PortalFeeStructure {
  id: string;
  fee_type: string;
  amount: number;
  periodicity?: string;
}

export interface PortalNotice {
  id: string;
  title: string;
  content: string;
  created_at: string;
  priority?: string | null;
}

interface StudentPortalData {
  student: PortalStudent;
  schoolInfo: PortalSchoolInfo;
  publishedExams: PortalExam[];
  marks: PortalMark[];
  results: PortalResult[];
  attendance: {
    summary: {
      totalDays: number;
      presentDays: number;
      absentDays: number;
      attendanceRate: number;
    };
    records: PortalAttendanceRecord[];
  };
  finance: {
    payments: PortalPayment[];
    feeStructures: PortalFeeStructure[];
  };
  notices: PortalNotice[];
}

function StudentPortalDashboardContent() {
  const router = useRouter();

  const [data, setData] = useState<StudentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("results");

  useEffect(() => {
    loadPortalData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPortalData() {
    setLoading(true);
    try {
      const res = await fetch("/api/portal/data");
      if (res.status === 401 || res.status === 404) {
        toast.error("Session expired or invalid. Please sign in.");
        router.push("/portal/login");
        return;
      }
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Failed to load data");
      setData(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error loading portal data";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    // Clear server-side session cookie & local storage
    try {
      await fetch("/api/portal/auth", { method: "DELETE" });
    } catch {
      // ignore network errors during logout
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("portal_student");
    }
    toast.success("Signed out of Student Portal");
    router.push("/portal/login");
  }

  // Print Official Marksheet
  function handlePrintMarksheet(exam: PortalExam) {
    if (!data || !data.student) return;
    const { student, schoolInfo, marks, results } = data;
    const examResult = results.find((r) => r.exam_id === exam.id);
    const examMarks = marks.filter((m) => m.exam_id === exam.id);

    const totalMarks = examMarks.reduce((sum, m) => sum + (Number(m.total) || 0), 0);
    const totalFullMarks = examMarks.reduce((sum, m) => sum + (Number(m.subjects?.full_marks) || 100), 0);
    const gpa = examResult?.gpa ? Number(examResult.gpa).toFixed(2) : "-";
    const grade = examResult?.grade || "-";

    const headerHtml = renderCompactHeader(schoolInfo);
    const titleHtml = renderDocTitle("Academic Progress Report / Marksheet", `Exam: ${escapeHtml(exam.name)}`);

    const studentInfoHtml = `
      <table class="pd-table" style="margin-bottom: 4mm;">
        <tbody>
          <tr>
            <td style="width: 20%; font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Student Name</td>
            <td style="width: 30%; font-weight: 700;">${escapeHtml(student.name)}</td>
            <td style="width: 20%; font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Class & Section</td>
            <td style="width: 30%; font-weight: 600;">${escapeHtml(student.classes?.name || "")} (${escapeHtml(student.sections?.name || "")})</td>
          </tr>
          <tr>
            <td style="font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Roll Number</td>
            <td style="font-weight: 700;">${escapeHtml(student.roll)}</td>
            <td style="font-weight: 600; color: var(--p-ink-2); background: var(--p-fill);">Student ID</td>
            <td style="font-weight: 600;">${escapeHtml(student.student_id || "—")}</td>
          </tr>
        </tbody>
      </table>
    `;

    const summaryTableHtml = `
      <table class="pd-table" style="margin-top: 4mm; margin-bottom: 5mm; text-align: center;">
        <tbody>
          <tr style="background: var(--p-fill);">
            <td style="width: 33%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Total Marks Obtained</td>
            <td style="width: 33%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Grade Point Average (GPA)</td>
            <td style="width: 34%; font-size: 8.5pt; font-weight: 600; color: var(--p-ink-2);">Overall Letter Grade</td>
          </tr>
          <tr>
            <td style="font-size: 13pt; font-weight: 700;">${totalMarks} / ${totalFullMarks}</td>
            <td style="font-size: 13pt; font-weight: 700; color: var(--p-accent);">${gpa}</td>
            <td style="font-size: 13pt; font-weight: 700;">${grade}</td>
          </tr>
        </tbody>
      </table>
    `;

    const rowsFormattedHtml = examMarks
      .map(
        (m, idx) => `
      <tr>
        <td class="pd-text-center">${idx + 1}</td>
        <td style="text-align: left; font-weight: 600;">${escapeHtml(m.subjects?.name || "Subject")}</td>
        <td class="pd-num">${m.subjects?.full_marks || 100}</td>
        <td class="pd-num">${m.theory ?? "—"}</td>
        <td class="pd-num">${m.mcq ?? "—"}</td>
        <td class="pd-num">${m.practical ?? "—"}</td>
        <td class="pd-num" style="font-weight: 700;">${m.total ?? 0}</td>
      </tr>
    `
      )
      .join("");

    const tableHtml = `
      <table class="pd-table" style="margin-bottom: 4mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 10mm;">#</th>
            <th style="text-align: left;">Subject</th>
            <th class="pd-num" style="width: 22mm;">Full Marks</th>
            <th class="pd-num" style="width: 20mm;">Theory</th>
            <th class="pd-num" style="width: 20mm;">MCQ</th>
            <th class="pd-num" style="width: 20mm;">Practical</th>
            <th class="pd-num" style="width: 22mm;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${rowsFormattedHtml}
        </tbody>
      </table>
    `;

    const sigsHtml = renderSignatureBlocks([
      { title: "Class Teacher" },
      { title: "Exam Controller / Principal", showSealCircle: true },
      { title: "Guardian Signature" }
    ]);

    const footerHtml = renderDocFooter({
      docNo: `Transcript-${student.roll}-${exam.id.slice(0, 8)}`,
      website: "Official Student Academic Transcript • Verified Against Institutional Database"
    });

    const bodyContent = `
      ${headerHtml}
      ${titleHtml}
      ${studentInfoHtml}
      ${tableHtml}
      ${summaryTableHtml}
      ${sigsHtml}
      ${footerHtml}
    `;

    const html = wrapInPrintHtml({
      title: `Transcript_${student.name}_${exam.name}`,
      body: bodyContent,
      orientation: "portrait"
    });

    printHtml(html);
  }

  // Print Payment Slip
  function handlePrintPaymentReceipt(payment: PortalPayment & { fee_details?: Record<string, unknown>[] }) {
    if (!data || !data.student) return;
    const { student, schoolInfo } = data;

    const receiptHtml = generateTuitionReceiptHtml({
      receipt_number: payment.receipt_number,
      payment_date: payment.payment_date,
      payment_method: payment.payment_method || "Cash",
      fee_type: payment.fee_type || "Tuition Fee",
      amount_due: Number((payment as any).amount_due || payment.amount_paid || 0),
      amount_paid: Number(payment.amount_paid || 0),
      discount: Number((payment as any).discount || 0),
      fine: Number((payment as any).fine || 0),
      status: (payment.status as any) || "paid",
      fee_details: payment.fee_details as any,
      month_name: payment.month ? String(payment.month) : undefined,
      student: {
        name: student.name,
        roll: String(student.roll || ""),
        student_id: student.student_id,
        class_name: student.classes?.name || "",
        section: student.sections?.name || "",
      },
      year: (payment as any).year || new Date(payment.payment_date).getFullYear(),
      collected_by: "Accounts Office",
      is_computer_generated: true,
      school: {
        name: schoolInfo?.name || "Academic Institution",
        address: schoolInfo?.address || "",
        phone: schoolInfo?.phone || "",
        logo_url: schoolInfo?.logo_url,
      },
    }, { format: "standard" });

    printHtml(receiptHtml);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center space-y-3">
        <RefreshCw className="w-8 h-8 text-primary animate-spin" />
        <p className="text-sm font-semibold text-muted-foreground">Loading Student Portal...</p>
      </div>
    );
  }

  if (!data || !data.student) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h2 className="text-xl font-bold">Student Record Not Found</h2>
        <Button asChild>
          <Link href="/portal/login">Back to Portal Sign In</Link>
        </Button>
      </div>
    );
  }

  const { student, schoolInfo, publishedExams, marks, results, attendance, finance, notices } = data;

  const totalPaidAmount = finance.payments.reduce((sum: number, p: PortalPayment) => sum + (Number(p.amount_paid) || 0), 0);

  return (
    <div className="min-h-screen bg-muted/20 pb-16">
      {/* Top Portal Navigation Header */}
      <header className="sticky top-0 z-30 w-full border-b border-border bg-background">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-md bg-primary flex items-center justify-center text-primary-foreground">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-semibold text-foreground leading-tight">
                {schoolInfo?.name || "Academic Institution"}
              </h1>
              <p className="text-[11px] text-muted-foreground font-normal">Student & Guardian Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 bg-muted/40 px-3 py-1.5 rounded-md border border-border text-xs font-medium">
              <span className="text-muted-foreground">Student:</span>
              <span className="text-foreground font-semibold">{student.name}</span>
              <span className="text-muted-foreground font-mono">({student.roll})</span>
            </div>
            <Button
              onClick={handleLogout}
              variant="outline"
              size="xs"
              className="text-xs font-medium gap-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content Body */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Student Profile Hero Card */}
        <Card className="border-border shadow-xs rounded-lg overflow-hidden bg-card">
          <div className="bg-muted/30 p-5 sm:p-6 border-b border-border">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-md bg-primary text-primary-foreground font-bold text-xl flex items-center justify-center">
                  {student.name ? student.name.charAt(0).toUpperCase() : "S"}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-foreground">{student.name}</h2>
                    <Badge variant="default" className="text-xs font-medium">
                      Roll {student.roll}
                    </Badge>
                    {student.residence_type && (
                      <Badge variant="outline" className="text-xs font-normal">
                        {student.residence_type}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground font-normal mt-1">
                    Class {student.classes?.name || "-"} • Section {student.sections?.name || "-"} • ID: {student.student_id || student.roll}
                  </p>
                </div>
              </div>

              <div className="flex sm:flex-col items-end gap-1.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1 font-medium">
                  <Phone className="w-3.5 h-3.5 text-primary" /> {student.phone || "No phone listed"}
                </span>
                {student.blood_group && (
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    Blood Group: {student.blood_group}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Quick Details Sub-bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-border/60 text-xs bg-muted/10">
            <div className="p-3.5 sm:p-4">
              <span className="text-muted-foreground block text-[11px]">Father&apos;s Name</span>
              <span className="font-semibold text-foreground mt-0.5 block">{student.father_name || "N/A"}</span>
            </div>
            <div className="p-3.5 sm:p-4">
              <span className="text-muted-foreground block text-[11px]">Mother&apos;s Name</span>
              <span className="font-semibold text-foreground mt-0.5 block">{student.mother_name || "N/A"}</span>
            </div>
            <div className="p-3.5 sm:p-4">
              <span className="text-muted-foreground block text-[11px]">Date of Birth</span>
              <span className="font-semibold text-foreground mt-0.5 block">{student.date_of_birth || "N/A"}</span>
            </div>
            <div className="p-3.5 sm:p-4">
              <span className="text-muted-foreground block text-[11px]">Transport / Route</span>
              <span className="font-semibold text-foreground mt-0.5 block">
                {student.uses_transport ? `${student.transport_route || "Bus"} (${student.pickup_point || "Route"})` : "Self / No Transport"}
              </span>
            </div>
          </div>
        </Card>

        {/* Dynamic Portal Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid grid-cols-4 h-10 rounded-md bg-muted/40 p-1 border border-border">
            <TabsTrigger value="results" className="rounded text-xs sm:text-sm font-medium gap-1.5 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs">
              <Award className="w-4 h-4 text-foreground" />
              <span>Results</span>
            </TabsTrigger>
            <TabsTrigger value="attendance" className="rounded text-xs sm:text-sm font-medium gap-1.5 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs">
              <Calendar className="w-4 h-4 text-foreground" />
              <span>Attendance</span>
            </TabsTrigger>
            <TabsTrigger value="fees" className="rounded text-xs sm:text-sm font-medium gap-1.5 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs">
              <CreditCard className="w-4 h-4 text-foreground" />
              <span>Tuition Fees</span>
            </TabsTrigger>
            <TabsTrigger value="notices" className="rounded text-xs sm:text-sm font-medium gap-1.5 data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs">
              <Bell className="w-4 h-4 text-foreground" />
              <span>Notices</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: ACADEMIC RESULTS */}
          <TabsContent value="results" className="space-y-4">
            {publishedExams.length === 0 ? (
              <Card className="p-12 text-center border-border/80">
                <Award className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-foreground">No Published Exam Results</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  Examination results are currently being prepared or evaluated by the administration.
                </p>
              </Card>
            ) : (
              publishedExams.map((exam) => {
                const examResult = results.find((r) => r.exam_id === exam.id);
                const examMarks = marks.filter((m) => m.exam_id === exam.id);

                return (
                  <Card key={exam.id} className="border-border/80 shadow-sm rounded-2xl overflow-hidden bg-card">
                    <CardHeader className="bg-muted/30 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
                      <div>
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base font-bold">{exam.name}</CardTitle>
                          <Badge variant="default" className="text-[10px] bg-emerald-600 hover:bg-emerald-700">
                            Live Result
                          </Badge>
                        </div>
                        <CardDescription className="text-xs mt-0.5">
                          Academic Year {exam.academic_year || new Date().getFullYear()} {exam.term && `• Term ${exam.term}`}
                        </CardDescription>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {examResult && (
                          <div className="flex items-center gap-2 bg-background px-3 py-1 rounded-xl border text-xs font-bold">
                            <span>GPA: <span className="text-primary">{Number(examResult.gpa).toFixed(2)}</span></span>
                            <span>•</span>
                            <span>Grade: <span className="text-primary">{examResult.grade}</span></span>
                          </div>
                        )}
                        <Button
                          onClick={() => handlePrintMarksheet(exam)}
                          size="sm"
                          variant="outline"
                          className="gap-1.5 text-xs font-semibold rounded-xl"
                        >
                          <Printer className="w-3.5 h-3.5" /> Print Marksheet
                        </Button>
                      </div>
                    </CardHeader>

                    <CardContent className="p-0">
                      {examMarks.length === 0 ? (
                        <div className="p-6 text-center text-xs text-muted-foreground">
                          Marks details not published yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <Table>
                            <TableHeader>
                              <TableRow className="bg-muted/20">
                                <TableHead className="w-12 text-center text-xs">#</TableHead>
                                <TableHead className="text-xs font-bold">Subject</TableHead>
                                <TableHead className="text-center text-xs font-bold">Full Marks</TableHead>
                                <TableHead className="text-center text-xs font-bold">Theory</TableHead>
                                <TableHead className="text-center text-xs font-bold">MCQ</TableHead>
                                <TableHead className="text-center text-xs font-bold">Practical</TableHead>
                                <TableHead className="text-center text-xs font-bold text-primary">Obtained Total</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {examMarks.map((m, idx) => (
                                <TableRow key={m.id || idx}>
                                  <TableCell className="text-center text-xs text-muted-foreground">{idx + 1}</TableCell>
                                  <TableCell className="font-semibold text-xs text-foreground">{m.subjects?.name || "Subject"}</TableCell>
                                  <TableCell className="text-center text-xs text-muted-foreground">{m.subjects?.full_marks || 100}</TableCell>
                                  <TableCell className="text-center text-xs">{m.theory !== null && m.theory !== undefined ? m.theory : "—"}</TableCell>
                                  <TableCell className="text-center text-xs">{m.mcq !== null && m.mcq !== undefined ? m.mcq : "—"}</TableCell>
                                  <TableCell className="text-center text-xs">{m.practical !== null && m.practical !== undefined ? m.practical : "—"}</TableCell>
                                  <TableCell className="text-center text-xs font-bold text-primary">{m.total ?? 0}</TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </TabsContent>

          {/* TAB 2: ATTENDANCE TRACKER */}
          <TabsContent value="attendance" className="space-y-4">
            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Total Working Days</span>
                <p className="text-2xl font-bold text-foreground mt-1">{attendance.summary.totalDays}</p>
              </Card>
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Present Count</span>
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{attendance.summary.presentDays}</p>
              </Card>
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Absent Count</span>
                <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">{attendance.summary.absentDays}</p>
              </Card>
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Attendance Rate</span>
                <p className="text-2xl font-bold text-primary mt-1">{attendance.summary.attendanceRate}%</p>
              </Card>
            </div>

            {/* Attendance Records Table */}
            <Card className="border-border/80 rounded-2xl overflow-hidden bg-card">
              <CardHeader className="p-4 sm:p-5 border-b border-border/60 bg-muted/30">
                <CardTitle className="text-sm font-bold">Recent Attendance History (Last 60 Days)</CardTitle>
                <CardDescription className="text-xs">Daily verification of student presence.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {attendance.records.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">No attendance records logged yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/20">
                          <TableHead className="text-xs font-bold">Date</TableHead>
                          <TableHead className="text-xs font-bold text-center">Status</TableHead>
                          <TableHead className="text-xs font-bold">Recorded Source</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {attendance.records.map((rec) => (
                          <TableRow key={rec.id}>
                            <TableCell className="text-xs font-medium">
                              {new Date(rec.att_date).toLocaleDateString("en-US", {
                                weekday: "short",
                                year: "numeric",
                                month: "short",
                                day: "numeric",
                              })}
                            </TableCell>
                            <TableCell className="text-center">
                              {rec.status === "P" || rec.status === "present" ? (
                                <Badge variant="default" className="text-[11px] bg-emerald-600">
                                  <CheckCircle2 className="w-3 h-3 mr-1" /> Present
                                </Badge>
                              ) : rec.status === "L" || rec.status === "late" ? (
                                <Badge variant="secondary" className="text-[11px] bg-red-500/15 text-red-600 border border-red-500/25">
                                  <Clock className="w-3 h-3 mr-1 text-red-600" /> Late
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[11px] bg-red-500/10 text-red-600 border-red-500/30">
                                  <XCircle className="w-3 h-3 mr-1 text-red-600" /> Absent
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground capitalize">{rec.source || "Daily Roster"}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: FEES & INVOICES */}
          <TabsContent value="fees" className="space-y-4">
            {/* Financial Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Total Fees Paid to Date</span>
                <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                  {formatTaka(totalPaidAmount)}
                </p>
              </Card>
              <Card className="p-4 rounded-2xl border-border/80 bg-card">
                <span className="text-xs font-medium text-muted-foreground">Total Invoices & Receipts</span>
                <p className="text-2xl font-bold text-primary mt-1">{finance.payments.length} Transactions</p>
              </Card>
            </div>

            {/* Payment History Table */}
            <Card className="border-border/80 rounded-2xl overflow-hidden bg-card">
              <CardHeader className="p-4 sm:p-5 border-b border-border/60 bg-muted/30">
                <CardTitle className="text-sm font-bold">Official Payment History & Digital Receipts</CardTitle>
                <CardDescription className="text-xs">Download or print digital money receipts for tuition and school fees.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {finance.payments.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">No payment transactions recorded yet.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/20">
                          <TableHead className="text-xs font-bold">Receipt #</TableHead>
                          <TableHead className="text-xs font-bold">Fee Description</TableHead>
                          <TableHead className="text-xs font-bold">Date</TableHead>
                          <TableHead className="text-xs font-bold">Method</TableHead>
                          <TableHead className="text-right text-xs font-bold">Amount Paid</TableHead>
                          <TableHead className="text-right text-xs font-bold">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {finance.payments.map((pay: PortalPayment) => (
                          <TableRow key={pay.id}>
                            <TableCell className="text-xs font-mono font-bold text-primary">{pay.receipt_number}</TableCell>
                            <TableCell className="text-xs font-medium text-foreground">
                              {pay.fee_type || "Tuition Fee"} {pay.month ? `(${pay.month} ${pay.year || ""})` : ""}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {new Date(pay.payment_date).toLocaleDateString()}
                            </TableCell>
                            <TableCell className="text-xs capitalize text-muted-foreground">{pay.payment_method || "Cash"}</TableCell>
                            <TableCell className="text-right text-xs font-bold text-foreground">
                              {formatTaka(Number(pay.amount_paid) || 0)}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                onClick={() => handlePrintPaymentReceipt(pay)}
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs font-semibold gap-1 rounded-lg"
                              >
                                <Printer className="w-3 h-3" /> Receipt
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 4: SCHOOL NOTICES */}
          <TabsContent value="notices" className="space-y-3">
            {notices.length === 0 ? (
              <Card className="p-12 text-center border-border/80">
                <Bell className="w-12 h-12 text-muted-foreground/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-foreground">No Current Notices</h3>
                <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                  There are no announcements currently posted for students or parents.
                </p>
              </Card>
            ) : (
              notices.map((notice: PortalNotice) => (
                <Card key={notice.id} className="border-border/80 shadow-xs rounded-2xl bg-card">
                  <CardHeader className="p-4 sm:p-5 pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-sm sm:text-base font-bold">{notice.title}</CardTitle>
                      <Badge
                        variant={notice.priority === "urgent" || notice.priority === "high" ? "destructive" : "secondary"}
                        className="text-[10px] uppercase font-bold"
                      >
                        {notice.priority || "Normal"}
                      </Badge>
                    </div>
                    <CardDescription className="text-xs">
                      Posted on {new Date(notice.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-5 pt-2">
                    <p className="text-xs sm:text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
                      {notice.content}
                    </p>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

export default function StudentPortalDashboard() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="w-8 h-8 text-primary animate-spin" />
          <p className="text-sm font-semibold text-muted-foreground">Loading Student Portal...</p>
        </div>
      }
    >
      <StudentPortalDashboardContent />
    </Suspense>
  );
}

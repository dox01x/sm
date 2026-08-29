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

interface StudentPortalData {
  student: any;
  schoolInfo: any;
  publishedExams: any[];
  marks: any[];
  results: any[];
  attendance: {
    summary: {
      totalDays: number;
      presentDays: number;
      absentDays: number;
      attendanceRate: number;
    };
    records: any[];
  };
  finance: {
    payments: any[];
    feeStructures: any[];
  };
  notices: any[];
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
  function handlePrintMarksheet(exam: any) {
    if (!data || !data.student) return;
    const { student, schoolInfo, marks, results } = data;
    const examResult = results.find((r) => r.exam_id === exam.id);
    const examMarks = marks.filter((m) => m.exam_id === exam.id);

    const totalMarks = examMarks.reduce((sum, m) => sum + (Number(m.total) || 0), 0);
    const totalFullMarks = examMarks.reduce((sum, m) => sum + (Number(m.subjects?.full_marks) || 100), 0);
    const gpa = examResult?.gpa ? Number(examResult.gpa).toFixed(2) : "-";
    const grade = examResult?.grade || "-";

    const rowsHtml = examMarks
      .map(
        (m, idx) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px 10px; text-align: center;">${idx + 1}</td>
        <td style="padding: 8px 10px; font-weight: 600;">${escapeHtml(m.subjects?.name || "Subject")}</td>
        <td style="padding: 8px 10px; text-align: center;">${m.subjects?.full_marks || 100}</td>
        <td style="padding: 8px 10px; text-align: center;">${m.theory ?? "-"}</td>
        <td style="padding: 8px 10px; text-align: center;">${m.mcq ?? "-"}</td>
        <td style="padding: 8px 10px; text-align: center;">${m.practical ?? "-"}</td>
        <td style="padding: 8px 10px; text-align: center; font-weight: bold; color: #1e3a5f;">${m.total ?? 0}</td>
      </tr>
    `
      )
      .join("");

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Official Transcript - ${escapeHtml(student.name)} - ${escapeHtml(exam.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #1e293b; padding: 15px; font-size: 13px; line-height: 1.5; }
    .header { text-align: center; border-bottom: 2px solid #1e3a5f; padding-bottom: 12px; margin-bottom: 15px; }
    .header h1 { font-size: 22px; color: #1e3a5f; font-weight: bold; margin-bottom: 3px; }
    .header p { font-size: 11px; color: #64748b; }
    .title-box { background: #f0f4ff; border: 1px solid #cbd5e1; text-align: center; padding: 6px; margin-bottom: 15px; border-radius: 6px; }
    .title-box h2 { font-size: 15px; color: #1e3a5f; text-transform: uppercase; letter-spacing: 1px; }
    .student-info { display: flex; justify-content: space-between; margin-bottom: 15px; font-size: 12px; background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0; }
    .table-wrap { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
    .table-wrap th { background: #1e3a5f; color: #ffffff; padding: 8px 10px; font-size: 11px; text-transform: uppercase; }
    .summary-card { display: flex; justify-content: space-around; background: #f0fdf4; border: 1px solid #bbf7d0; padding: 10px; border-radius: 6px; margin-bottom: 30px; font-size: 13px; font-weight: bold; color: #166534; }
    .signatures { display: flex; justify-content: space-between; margin-top: 50px; padding-top: 10px; }
    .sig-line { width: 140px; border-top: 1px solid #94a3b8; text-align: center; font-size: 11px; color: #475569; padding-top: 4px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(schoolInfo?.name || "EduPulse School")}</h1>
    <p>${escapeHtml(schoolInfo?.address || "")} • ${escapeHtml(schoolInfo?.phone || "")}</p>
  </div>
  <div class="title-box">
    <h2>Academic Progress Report / Marksheet</h2>
    <p style="font-size: 11px; color: #475569; margin-top: 2px;">${escapeHtml(exam.name)}</p>
  </div>
  <div class="student-info">
    <div>
      <p><strong>Student Name:</strong> ${escapeHtml(student.name)}</p>
      <p><strong>Roll Number:</strong> ${escapeHtml(student.roll)}</p>
      <p><strong>Student ID:</strong> ${escapeHtml(student.student_id || "N/A")}</p>
    </div>
    <div style="text-align: right;">
      <p><strong>Class:</strong> ${escapeHtml(student.classes?.name || "")} (${escapeHtml(student.sections?.name || "")})</p>
      <p><strong>Father's Name:</strong> ${escapeHtml(student.father_name || "N/A")}</p>
      <p><strong>Date Issued:</strong> ${new Date().toLocaleDateString()}</p>
    </div>
  </div>
  <table class="table-wrap">
    <thead>
      <tr>
        <th style="width: 30px;">SL</th>
        <th style="text-align: left;">Subject</th>
        <th>Full</th>
        <th>Theory</th>
        <th>MCQ</th>
        <th>Practical</th>
        <th>Total</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>
  <div class="summary-card">
    <div>Total Marks: ${totalMarks} / ${totalFullMarks}</div>
    <div>Grade Point Average (GPA): ${gpa}</div>
    <div>Letter Grade: ${grade}</div>
  </div>
  <div class="signatures">
    <div class="sig-line">Class Teacher</div>
    <div class="sig-line">Headmaster / Principal</div>
    <div class="sig-line">Guardian Signature</div>
  </div>
</body>
</html>`;

    printHtml(html);
  }

  // Print Payment Slip
  function handlePrintPaymentReceipt(payment: any) {
    if (!data || !data.student) return;
    const { student, schoolInfo } = data;

    const descriptionText = Array.isArray(payment.fee_details) && payment.fee_details.length > 0
      ? payment.fee_details.map((f: any) => f.type ? `${f.type.toUpperCase()}${f.month ? ` (Month ${f.month})` : ''}` : '').filter(Boolean).join(", ")
      : (payment.fee_type || "Tuition / Educational Fees");

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Payment Receipt - ${payment.receipt_number}</title>
  <style>
    @page { size: A5 landscape; margin: 10mm; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', sans-serif; padding: 15px; font-size: 13px; color: #1e293b; }
    .receipt-box { border: 2px solid #1e3a5f; padding: 15px; border-radius: 8px; }
    .header { text-align: center; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 8px; margin-bottom: 10px; }
    .header h2 { font-size: 18px; color: #1e3a5f; }
    .title { background: #f1f5f9; text-align: center; padding: 4px; font-weight: bold; text-transform: uppercase; font-size: 12px; margin-bottom: 12px; }
    .details { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; margin-bottom: 15px; }
    .payment-table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
    .payment-table th, .payment-table td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; }
    .payment-table th { background: #f8fafc; font-size: 11px; }
    .total-row { font-weight: bold; background: #f0fdf4; color: #166534; }
    .footer { display: flex; justify-content: space-between; margin-top: 30px; font-size: 11px; }
  </style>
</head>
<body>
  <div class="receipt-box">
    <div class="header">
      <h2>${escapeHtml(schoolInfo?.name || "EduPulse School")}</h2>
      <p style="font-size: 11px; color: #64748b;">${escapeHtml(schoolInfo?.address || "")}</p>
    </div>
    <div class="title">Official Fee Payment Receipt (Guardian Copy)</div>
    <div class="details">
      <div>
        <p><strong>Receipt No:</strong> ${escapeHtml(payment.receipt_number)}</p>
        <p><strong>Student Name:</strong> ${escapeHtml(student.name)}</p>
        <p><strong>Roll No:</strong> ${escapeHtml(student.roll)} | <strong>Class:</strong> ${escapeHtml(student.classes?.name || "")}</p>
      </div>
      <div style="text-align: right;">
        <p><strong>Payment Date:</strong> ${new Date(payment.payment_date).toLocaleDateString()}</p>
        <p><strong>Fee Type:</strong> ${escapeHtml(payment.fee_type || "Tuition Fee")}</p>
        <p><strong>Month/Year:</strong> ${payment.month ? payment.month + " " : ""}${payment.year || ""}</p>
      </div>
    </div>
    <table class="payment-table">
      <thead>
        <tr>
          <th>Description</th>
          <th>Payment Method</th>
          <th style="text-align: right;">Amount Paid</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(descriptionText)}</td>
          <td style="text-transform: capitalize;">${escapeHtml(payment.payment_method || "Cash")}</td>
          <td style="text-align: right; font-weight: bold;">${formatTaka(Number(payment.amount_paid) || 0)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="2">Net Received Amount</td>
          <td style="text-align: right;">${formatTaka(Number(payment.amount_paid) || 0)}</td>
        </tr>
      </tbody>
    </table>
    <div class="footer">
      <div>Authorized Cashier / Accountant</div>
      <div>Guardian Signature</div>
    </div>
  </div>
</body>
</html>`;

    printHtml(html);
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

  const totalPaidAmount = finance.payments.reduce((sum: number, p: any) => sum + (Number(p.amount_paid) || 0), 0);

  return (
    <div className="min-h-screen bg-muted/20 pb-16">
      {/* Top Portal Navigation Header */}
      <header className="sticky top-0 z-30 w-full border-b border-border/80 bg-background/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-foreground leading-tight">
                {schoolInfo?.name || "EduPulse School"}
              </h1>
              <p className="text-[11px] text-muted-foreground font-medium">Guardian & Student Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex items-center gap-2 bg-muted/60 px-3 py-1.5 rounded-xl border border-border/60 text-xs font-semibold">
              <span className="text-muted-foreground">Student:</span>
              <span className="text-foreground">{student.name}</span>
              <span className="text-primary font-bold">({student.roll})</span>
            </div>
            <Button
              onClick={handleLogout}
              variant="outline"
              size="sm"
              className="text-xs font-semibold gap-1.5 rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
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
        <Card className="border-border/80 shadow-sm rounded-2xl overflow-hidden bg-card">
          <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-5 sm:p-6 border-b border-border/60">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-primary text-primary-foreground font-extrabold text-2xl flex items-center justify-center shadow-md">
                  {student.name ? student.name.charAt(0).toUpperCase() : "S"}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">{student.name}</h2>
                    <Badge variant="default" className="text-xs font-bold">
                      Roll {student.roll}
                    </Badge>
                    {student.residence_type && (
                      <Badge variant="outline" className="text-xs font-semibold bg-background">
                        {student.residence_type}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground font-medium mt-1">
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
          <TabsList className="grid grid-cols-4 h-12 rounded-2xl bg-muted/60 p-1 border border-border/60">
            <TabsTrigger value="results" className="rounded-xl text-xs sm:text-sm font-semibold gap-1.5 data-[state=active]:bg-card data-[state=active]:shadow-xs">
              <Award className="w-4 h-4 text-primary" />
              <span>Results</span>
            </TabsTrigger>
            <TabsTrigger value="attendance" className="rounded-xl text-xs sm:text-sm font-semibold gap-1.5 data-[state=active]:bg-card data-[state=active]:shadow-xs">
              <Calendar className="w-4 h-4 text-primary" />
              <span>Attendance</span>
            </TabsTrigger>
            <TabsTrigger value="fees" className="rounded-xl text-xs sm:text-sm font-semibold gap-1.5 data-[state=active]:bg-card data-[state=active]:shadow-xs">
              <CreditCard className="w-4 h-4 text-primary" />
              <span>Fees & Receipts</span>
            </TabsTrigger>
            <TabsTrigger value="notices" className="rounded-xl text-xs sm:text-sm font-semibold gap-1.5 data-[state=active]:bg-card data-[state=active]:shadow-xs">
              <Bell className="w-4 h-4 text-primary" />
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
                                <Badge variant="secondary" className="text-[11px] bg-amber-500/20 text-amber-600">
                                  <Clock className="w-3 h-3 mr-1" /> Late
                                </Badge>
                              ) : (
                                <Badge variant="destructive" className="text-[11px]">
                                  <XCircle className="w-3 h-3 mr-1" /> Absent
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
                        {finance.payments.map((pay: any) => (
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
              notices.map((notice: any) => (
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

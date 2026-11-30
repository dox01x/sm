"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, GraduationCap, Building2, Users, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import { SCHOOL_INFO_COLUMNS } from "@/lib/supabase/select-columns";
import { printHtml } from "@/lib/print-utils";
import {
  type SchoolInfo as PrintSchoolInfo,
  wrapInPrintHtml,
  renderCompactHeader,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
} from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";

interface ClassEnrollmentRow {
  id: string;
  name: string;
  numeric_value: number | null;
  students?: { count: number }[];
}

export default function StudentDemographicsReportPage() {
  const [classes, setClasses] = useState<ClassEnrollmentRow[]>([]);
  const [studentCount, setStudentCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const supabase = createClient();
        const [{ data: cData }, { count }] = await Promise.all([
          supabase.from("classes").select("id, name, numeric_value, students(count)").order("numeric_value", { ascending: true }),
          supabase.from("students").select("id", { count: "exact", head: true }),
        ]);

        setClasses((cData as unknown as ClassEnrollmentRow[]) || []);
        setStudentCount(count || 0);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handlePrintReport = async () => {
    const supabase = createClient();
    const { data: school } = await supabase.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle();
    const printSchool = (school || null) as unknown as PrintSchoolInfo | null;
    const yearStr = printSchool?.current_academic_year || String(new Date().getFullYear());

    const rowsHtml = classes.map((cls, idx) => `
      <tr>
        <td class="pd-text-center pd-mono" style="width: 14mm; font-weight: 400; color: var(--p-ink-3);">${idx + 1}</td>
        <td style="font-weight: 600; color: var(--p-ink);">${escapeHtml(cls.name)}</td>
        <td class="pd-text-center pd-num pd-mono" style="width: 46mm; font-weight: 600;">${cls.students?.[0]?.count || 0}</td>
      </tr>
    `).join("");

    const totalStudents = classes.reduce((sum, c) => sum + (c.students?.[0]?.count || 0), 0);

    const dateStr = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const body = `
      <div style="position: relative;">
        <div class="pd-doc-content">
          ${renderCompactHeader(printSchool)}
          ${renderDocTitle("STUDENT ENROLLMENT REPORT")}

          <div class="pd-meta-row">
            <div><strong>ACADEMIC SESSION:</strong> ${escapeHtml(yearStr)}</div>
            <div><strong>TOTAL CLASSES:</strong> ${classes.length} Grades</div>
            <div><strong>TOTAL ENROLLED:</strong> ${totalStudents} Students</div>
            <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
          </div>

          <table class="pd-table" style="margin-top: 2mm; margin-bottom: 6mm;">
            <thead>
              <tr>
                <th class="pd-text-center" style="width: 14mm;">Sl.</th>
                <th>Class</th>
                <th class="pd-text-center pd-num" style="width: 46mm; white-space: nowrap;">Enrolled Students</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || `<tr><td colspan="3" class="pd-text-center" style="padding: 5mm; color: var(--p-ink-3);">No class enrollment records found.</td></tr>`}
            </tbody>
            <tfoot>
              <tr class="pd-total-row">
                <td colspan="2" style="text-align: right;">Total Enrollment:</td>
                <td class="pd-text-center pd-num pd-mono">${totalStudents}</td>
              </tr>
            </tfoot>
          </table>

          ${renderSignatureBlocks([
            { title: "Academic In-Charge" },
            {
              title: "Head Teacher / Principal",
              name: printSchool?.principal_name || undefined,
            },
          ])}

          ${renderDocFooter({
            docNo: `EnrollmentReport-${yearStr}`,
            website: printSchool?.website || undefined,
          })}
        </div>
      </div>
    `;

    const html = wrapInPrintHtml({
      title: `Student_Enrollment_Report_${yearStr}`,
      body,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "flow",
      school: printSchool,
    });

    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={GraduationCap}
        title="Student Enrollment & Demographics"
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handlePrintReport} disabled={loading || classes.length === 0} className="gap-1.5 ">
              <Printer className="w-4 h-4" /> Print Report
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5 ">
              <Link href="/reports">
                <ArrowLeft className="w-4 h-4" /> All Reports
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border rounded-lg">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Total Enrolled Students
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="kpi-value text-3xl font-extrabold text-foreground tracking-tight tabular-nums">
              {loading ? "…" : studentCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Across all registered grades and sections</p>
          </CardContent>
        </Card>

        <Card className="border-border rounded-lg">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" /> Academic Grades Configured
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="kpi-value text-3xl font-extrabold text-foreground tracking-tight tabular-nums">
              {loading ? "…" : classes.length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Active grade level divisions</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border rounded-lg overflow-hidden">
        <CardHeader className="bg-muted/30 border-b border-border py-3 px-5">
          <CardTitle className="text-sm font-bold text-foreground">Class-wise Enrollment Distribution</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className=" px-5">Grade / Class</TableHead>
                <TableHead className=" text-center px-5">Enrolled Students</TableHead>
                <TableHead className=" text-right px-5">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={3} className="text-center py-8 text-xs text-muted-foreground">Loading enrollment statistics…</TableCell></TableRow>
              ) : classes.length === 0 ? (
                <TableRow><TableCell colSpan={3} className="text-center py-8 text-xs text-muted-foreground">No classes registered.</TableCell></TableRow>
              ) : (
                classes.map((cls) => (
                  <TableRow key={cls.id} className="border-border hover:bg-muted/30">
                    <TableCell className="font-semibold text-xs text-foreground px-5">{cls.name}</TableCell>
                    <TableCell className="text-center font-mono font-bold text-xs text-primary px-5">
                      {cls.students?.[0]?.count || 0}
                    </TableCell>
                    <TableCell className="text-right px-5">
                      <Button asChild variant="ghost" size="sm" className="h-7 text-xs text-primary">
                        <Link href={`/students?classId=${cls.id}`}>
                          View Roster →
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

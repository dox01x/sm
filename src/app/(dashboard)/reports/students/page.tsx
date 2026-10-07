"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, GraduationCap, Building2, Users, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { createClient } from "@/lib/supabase/client";
import { printHtml } from "@/lib/print-utils";
import { wrapInPrintHtml, renderCompactHeader, renderDocTitle, renderSignatureBlocks, renderDocFooter } from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";

export default function StudentDemographicsReportPage() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [classes, setClasses] = useState<any[]>([]);
  const [studentCount, setStudentCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const supabase = createClient();
        const [{ data: cData }, { count }] = await Promise.all([
          supabase.from("classes").select("*, students(id)"),
          supabase.from("students").select("*", { count: "exact", head: true }),
        ]);

        setClasses(cData || []);
        setStudentCount(count || 0);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handlePrintReport = async () => {
    const supabase = createClient();
    const { data: school } = await supabase.from("school_info").select("*").limit(1).maybeSingle();
    const yearStr = String(new Date().getFullYear());
    
    const rowsHtml = classes.map((cls, idx) => `
      <tr>
        <td class="pd-text-center pd-mono" style="width: 14mm;">${idx + 1}</td>
        <td style="font-weight: 600;">${escapeHtml(cls.name)}</td>
        <td class="pd-num pd-mono" style="font-weight: 700; width: 35mm;">${cls.students?.length || 0}</td>
      </tr>
    `).join("");

    const totalStudents = classes.reduce((sum, c) => sum + (c.students?.length || 0), 0);

    const body = `
      ${renderCompactHeader(school)}
      ${renderDocTitle("STUDENT ENROLLMENT & DEMOGRAPHICS REPORT", `Academic Session: ${yearStr} • Total Enrolled Students: ${totalStudents}`)}
      
      <table class="pd-table" style="margin-top: 4mm; margin-bottom: 6mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 14mm;">Sl</th>
            <th>Grade / Class Level</th>
            <th class="pd-num" style="width: 35mm;">Enrolled Students</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
          <tr style="border-top: 1pt solid var(--p-rule); background: var(--p-fill);">
            <td colspan="2" style="font-weight: 700; text-align: right;">Total Enrollment:</td>
            <td class="pd-num pd-mono" style="font-weight: 800; font-size: 11pt; color: var(--p-accent);">${totalStudents}</td>
          </tr>
        </tbody>
      </table>

      ${renderSignatureBlocks([
        { title: "Academic In-Charge" },
        { title: "Head Teacher / Principal", showSealCircle: true },
      ])}

      ${renderDocFooter({
        docNo: `EnrollmentReport-${yearStr}`,
        website: (school as any)?.website || "Official Institutional Academic Demographic Record",
      })}
    `;

    const html = wrapInPrintHtml({
      title: `Student_Enrollment_Report_${yearStr}`,
      body,
      orientation: "portrait",
    });

    printHtml(html);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={GraduationCap}
        title="Student Enrollment & Demographics"
        subtitle="Institutional enrollment statistics, grade distributions, and cohort capacity utilization."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handlePrintReport} disabled={loading || classes.length === 0} className="gap-1.5 font-semibold">
              <Printer className="w-4 h-4" /> Print Report
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5 font-semibold">
              <Link href="/reports">
                <ArrowLeft className="w-4 h-4" /> All Reports
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border shadow-xs rounded-xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" /> Total Enrolled Students
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-extrabold text-foreground tracking-tight tabular-nums">
              {loading ? "…" : studentCount}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Across all registered grades and sections</p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs rounded-xl">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" /> Academic Grades Configured
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-extrabold text-foreground tracking-tight tabular-nums">
              {loading ? "…" : classes.length}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Active grade level divisions</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border shadow-xs rounded-xl overflow-hidden">
        <CardHeader className="bg-muted/30 border-b border-border py-3 px-5">
          <CardTitle className="text-sm font-bold text-foreground">Class-wise Enrollment Distribution</CardTitle>
          <CardDescription className="text-xs text-muted-foreground">Roster sizes breakdown by grade</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40 border-border">
                <TableHead className="text-xs font-semibold text-muted-foreground px-5">Grade / Class</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-center px-5">Enrolled Students</TableHead>
                <TableHead className="text-xs font-semibold text-muted-foreground text-right px-5">Action</TableHead>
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
                      {cls.students?.length || 0}
                    </TableCell>
                    <TableCell className="text-right px-5">
                      <Button asChild variant="ghost" size="sm" className="h-7 text-xs font-semibold text-primary">
                        <Link href={`/classes/${cls.id}`}>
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

"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { PostgrestError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  ArrowLeft,
  GraduationCap,
  Building2,
  Users,
  Printer,
  Download,
  Search,
  Home,
  Bus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { ROUTE_TERMINOLOGY } from "@/config/terminology";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { filterDisplayClasses } from "@/lib/class-normalization";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import {
  normalizeStudentStatus,
  STUDENT_STATUS_META,
  type StudentStatusFilter,
} from "@/lib/students/status";
import { csvRow } from "@/lib/csv";
import { formatDhakaDate } from "@/lib/date-utils";
import type { SchoolInfo as PrintSchoolInfo } from "@/lib/print-document-builder";
import { escapeHtml } from "@/lib/utils";

const EnrollmentBarChart = dynamic(
  () =>
    import("./_components/demographics-charts").then(
      (mod) => mod.EnrollmentBarChart
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[230px] w-full rounded-xl" />,
  }
);

const PrintPreviewModal = dynamic(
  () =>
    import("@/components/print/print-preview-modal").then(
      (mod) => mod.PrintPreviewModal
    ),
  { ssr: false }
);

interface ClassRow {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface SectionRow {
  id: string;
  class_id: string;
  name: string;
}

interface DemographicStudentRow {
  id: string;
  class_id: string | null;
  section_id: string | null;
  gender: string | null;
  date_of_birth: string | null;
  group_name: string | null;
  residence_type: string | null;
  uses_transport: boolean | null;
  status?: string | null;
}

function computeAgeYears(dob: string | null | undefined): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1;
  return age >= 0 && age <= 40 ? age : null;
}

export default function StudentDemographicsReportPage() {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [students, setStudents] = useState<DemographicStudentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StudentStatusFilter>("active");
  const [enrollmentFilter, setEnrollmentFilter] = useState<"all" | "enrolled" | "empty">("all");
  const [printPreviewMounted, setPrintPreviewMounted] = useState(false);
  const [printPreview, setPrintPreview] = useState<{ open: boolean; title: string; html: string }>({
    open: false,
    title: "",
    html: "",
  });

  useEffect(() => {
    if (printPreview.open && !printPreviewMounted) {
      setPrintPreviewMounted(true);
    }
  }, [printPreview.open, printPreviewMounted]);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const supabase = createClient();
        const fetchStudents = (cols: string) =>
          fetchAllPages<DemographicStudentRow>((from, to) =>
            supabase
              .from("students")
              .select(cols)
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: DemographicStudentRow[] | null;
              error: PostgrestError | null;
            }>
          );

        const [classRes, sectionRes, initialStudentRes] = await Promise.all([
          supabase.from("classes").select("id, name, numeric_value").order("numeric_value", { ascending: true }),
          supabase.from("sections").select("id, class_id, name").order("name", { ascending: true }),
          fetchStudents("id, class_id, section_id, gender, date_of_birth, group_name, residence_type, uses_transport, status"),
        ]);

        let studentRes = initialStudentRes;
        if (
          studentRes.error &&
          (studentRes.error.code === "42703" ||
            studentRes.error.code === "PGRST204" ||
            /column .* does not exist|schema cache/i.test(studentRes.error.message))
        ) {
          studentRes = await fetchStudents(
            "id, class_id, section_id, gender, date_of_birth, group_name, residence_type, uses_transport"
          );
        }

        const firstError = classRes.error || sectionRes.error || studentRes.error;
        if (firstError) {
          console.error("[StudentDemographicsReport] Failed to load data:", firstError.message);
          toast.error("Failed to load student demographics data. Please refresh and try again.");
          return;
        }

        const rawStudents = studentRes.data || [];
        const countByClass = new Map<string, number>();
        for (const s of rawStudents) {
          if (s.class_id) {
            countByClass.set(s.class_id, (countByClass.get(s.class_id) ?? 0) + 1);
          }
        }
        const normalizedClasses = filterDisplayClasses(
          (classRes.data as ClassRow[] | null) || [],
          countByClass
        );
        setClasses(normalizedClasses);
        setSections((sectionRes.data as SectionRow[] | null) || []);
        setStudents(rawStudents);
      } finally {
        setLoading(false);
      }
    }
    void loadData();
  }, []);

  const scopedStudents = useMemo(
    () =>
      statusFilter === "all"
        ? students
        : students.filter((s) => normalizeStudentStatus(s.status) === statusFilter),
    [students, statusFilter]
  );

  const analytics = useMemo(() => {
    const sectionsByClass = new Map<string, SectionRow[]>();
    const sectionNameById = new Map<string, string>();
    for (const sec of sections) {
      const list = sectionsByClass.get(sec.class_id) ?? [];
      list.push(sec);
      sectionsByClass.set(sec.class_id, list);
      sectionNameById.set(sec.id, sec.name);
    }

    let male = 0;
    let female = 0;
    let unspecified = 0;
    let residential = 0;
    let dayCare = 0;
    let nonResidential = 0;
    let transportUsers = 0;

    const ageBuckets: Record<string, number> = {
      "Under 6": 0,
      "6–10 yrs": 0,
      "11–14 yrs": 0,
      "15+ yrs": 0,
      "Not recorded": 0,
    };

    const classBreakdownMap = new Map<
      string,
      { total: number; male: number; female: number; unspecified: number }
    >();

    for (const s of scopedStudents) {
      const rawGender = (s.gender || "").trim().toLowerCase();
      const sectionName = (s.section_id ? sectionNameById.get(s.section_id) || "" : "").trim().toLowerCase();

      let resolvedGender: "male" | "female" | "unspecified";
      if (rawGender === "male" || rawGender === "boy" || rawGender === "boys") {
        resolvedGender = "male";
      } else if (rawGender === "female" || rawGender === "girl" || rawGender === "girls") {
        resolvedGender = "female";
      } else if (rawGender === "other") {
        resolvedGender = "unspecified";
      } else if (sectionName.includes("boy")) {
        resolvedGender = "male";
      } else if (sectionName.includes("girl")) {
        resolvedGender = "female";
      } else {
        resolvedGender = "unspecified";
      }

      if (resolvedGender === "male") male += 1;
      else if (resolvedGender === "female") female += 1;
      else unspecified += 1;

      if (s.residence_type === "residential") residential += 1;
      else if (s.residence_type === "day_care") dayCare += 1;
      else nonResidential += 1;

      if (s.uses_transport) transportUsers += 1;

      const age = computeAgeYears(s.date_of_birth);
      if (age === null) ageBuckets["Not recorded"] += 1;
      else if (age < 6) ageBuckets["Under 6"] += 1;
      else if (age <= 10) ageBuckets["6–10 yrs"] += 1;
      else if (age <= 14) ageBuckets["11–14 yrs"] += 1;
      else ageBuckets["15+ yrs"] += 1;

      if (s.class_id) {
        const entry = classBreakdownMap.get(s.class_id) ?? {
          total: 0,
          male: 0,
          female: 0,
          unspecified: 0,
        };
        entry.total += 1;
        if (resolvedGender === "male") entry.male += 1;
        else if (resolvedGender === "female") entry.female += 1;
        else entry.unspecified += 1;
        classBreakdownMap.set(s.class_id, entry);
      }
    }

    const rows = classes.map((cls) => {
      const counts = classBreakdownMap.get(cls.id) ?? {
        total: 0,
        male: 0,
        female: 0,
        unspecified: 0,
      };
      const clsSections = sectionsByClass.get(cls.id) ?? [];
      return {
        id: cls.id,
        name: cls.name,
        sectionsCount: clsSections.length,
        sectionNames: clsSections.map((sec) => sec.name).join(", "),
        total: counts.total,
        male: counts.male,
        female: counts.female,
        unspecified: counts.unspecified,
      };
    });

    const activeClassesCount = rows.filter((r) => r.total > 0).length;
    const avgClassSize = activeClassesCount > 0 ? Math.round(scopedStudents.length / activeClassesCount) : 0;

    return {
      rows,
      total: scopedStudents.length,
      male,
      female,
      unspecified,
      residential,
      dayCare,
      nonResidential,
      transportUsers,
      activeClassesCount,
      avgClassSize,
      ageChartData: Object.entries(ageBuckets).map(([bucket, count]) => ({ bucket, count })),
    };
  }, [classes, sections, scopedStudents]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.rows.filter((row) => {
      if (enrollmentFilter === "enrolled" && row.total === 0) return false;
      if (enrollmentFilter === "empty" && row.total > 0) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.sectionNames.toLowerCase().includes(q)
      );
    });
  }, [analytics.rows, search, enrollmentFilter]);

  const handleExportCsv = () => {
    const header = csvRow([
      "Class",
      "Sections",
      "Male",
      "Female",
      "Unspecified",
      "Total Enrolled",
    ]);
    const bodyRows = filteredRows.map((row) =>
      csvRow([
        row.name,
        row.sectionNames || "—",
        row.male,
        row.female,
        row.unspecified,
        row.total,
      ])
    );
    const csv = [header, ...bodyRows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `student_demographics_report.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintReport = async () => {
    try {
      const [school, printBuilder] = await Promise.all([
        getCachedSchoolInfo(),
        import("@/lib/print-document-builder"),
      ]);
      const {
        wrapInPrintHtml,
        renderCompactHeader,
        renderDocTitle,
        renderSignatureBlocks,
        renderDocFooter,
      } = printBuilder;
      const printSchool = (school || null) as unknown as PrintSchoolInfo | null;
      const yearStr = printSchool?.current_academic_year || String(new Date().getFullYear());

      const rowsHtml = filteredRows
        .map(
          (cls, idx) => `
      <tr>
        <td class="pd-text-center pd-mono" style="width: 12mm; color: var(--p-ink-3);">${idx + 1}</td>
        <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(cls.name)}</td>
        <td>${escapeHtml(cls.sectionNames || "—")}</td>
        <td class="pd-text-center pd-num pd-mono">${cls.male}</td>
        <td class="pd-text-center pd-num pd-mono">${cls.female}</td>
        <td class="pd-text-center pd-num pd-mono" data-emphasis="true">${cls.total}</td>
      </tr>
    `
        )
        .join("");

      const totalFiltered = filteredRows.reduce((sum, c) => sum + c.total, 0);
      const totalMale = filteredRows.reduce((sum, c) => sum + c.male, 0);
      const totalFemale = filteredRows.reduce((sum, c) => sum + c.female, 0);
      const dateStr = formatDhakaDate(new Date());

      const body = `
      <div style="position: relative;">
        <div class="pd-doc-content">
          ${renderCompactHeader(printSchool)}
          ${renderDocTitle("STUDENT ENROLLMENT & DEMOGRAPHICS REPORT")}

          <div class="pd-meta-row">
            <div><strong>ACADEMIC SESSION:</strong> ${escapeHtml(yearStr)}</div>
            <div><strong>TOTAL CLASSES:</strong> ${filteredRows.length} ${filteredRows.length === 1 ? "Grade" : "Grades"}</div>
            <div><strong>TOTAL ENROLLED:</strong> ${totalFiltered} (${totalMale} Male, ${totalFemale} Female)</div>
            <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
          </div>

          <table class="pd-table" style="margin-top: 2mm; margin-bottom: 6mm;">
            <thead>
              <tr>
                <th class="pd-text-center" style="width: 12mm;">Sl.</th>
                <th>Class</th>
                <th>Sections</th>
                <th class="pd-text-center pd-num" style="width: 22mm;">Male</th>
                <th class="pd-text-center pd-num" style="width: 22mm;">Female</th>
                <th class="pd-text-center pd-num" style="width: 26mm;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || `<tr><td colspan="6" class="pd-text-center" style="padding: 5mm; color: var(--p-ink-3);">No class enrollment records found.</td></tr>`}
            </tbody>
            <tfoot>
              <tr class="pd-total-row">
                <td colspan="3" style="text-align: right;">Total Enrollment:</td>
                <td class="pd-text-center pd-num pd-mono">${totalMale}</td>
                <td class="pd-text-center pd-num pd-mono">${totalFemale}</td>
                <td class="pd-text-center pd-num pd-mono">${totalFiltered}</td>
              </tr>
            </tfoot>
          </table>

          ${renderSignatureBlocks([
            { title: "Academic In-Charge" },
            {
              title: "Principal",
              name: printSchool?.principal_name || undefined,
            },
          ])}

          ${renderDocFooter({
            docNo: generateDocumentCode("ENR", { year: yearStr }),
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

      setPrintPreview({
        open: true,
        title: `Student Enrollment & Demographics (${yearStr})`,
        html,
      });
    } catch {
      toast.error("Failed to generate student enrollment report. Please try again.");
    }
  };

  const malePct = analytics.total > 0 ? Math.round((analytics.male / analytics.total) * 100) : 0;
  const femalePct = analytics.total > 0 ? Math.round((analytics.female / analytics.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={GraduationCap}
        title={ROUTE_TERMINOLOGY["/reports/students"].title}
        actions={
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCsv}
              disabled={loading || filteredRows.length === 0}
              className="w-full sm:w-auto min-w-0 gap-1.5"
            >
              <Download className="w-4 h-4" /> Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handlePrintReport()}
              disabled={loading || filteredRows.length === 0}
              className="w-full sm:w-auto min-w-0 gap-1.5"
            >
              <Printer className="w-4 h-4" /> Print Report
            </Button>
            <Button asChild variant="outline" size="sm" className="col-span-2 sm:col-span-1 w-full sm:w-auto gap-1.5">
              <Link href="/reports">
                <ArrowLeft className="w-4 h-4" /> All Reports
              </Link>
            </Button>
          </div>
        }
      />

      {/* Demographic KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch">
        <Card className="border-border flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground flex items-center gap-2 min-h-5">
              <Users className="w-4 h-4 text-primary shrink-0" /> Total Enrolled
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="kpi-value text-3xl font-medium text-foreground tracking-tight tabular-nums min-h-9">
              {loading ? "…" : analytics.total}
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground mt-1.5 tabular-nums">
              <span className="whitespace-nowrap">{analytics.male} Male ({malePct}%)</span>
              <span aria-hidden="true" className="text-text-muted/55 select-none">·</span>
              <span className="whitespace-nowrap">{analytics.female} Female ({femalePct}%)</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground flex items-center gap-2 min-h-5">
              <Building2 className="w-4 h-4 text-primary shrink-0" /> Active Classes &amp; Sections
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="kpi-value text-3xl font-medium text-foreground tracking-tight tabular-nums min-h-9">
              {loading ? "…" : analytics.activeClassesCount}{" "}
              <span className="text-sm font-normal text-muted-foreground ml-1">
                / {classes.length} grades
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground mt-1.5 tabular-nums">
              <span className="whitespace-nowrap">{sections.length} configured sections</span>
              <span aria-hidden="true" className="text-text-muted/55 select-none">·</span>
              <span className="whitespace-nowrap">Avg {analytics.avgClassSize}/class</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground flex items-center gap-2 min-h-5">
              <Home className="w-4 h-4 text-primary shrink-0" /> Residence Profile
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="kpi-value text-3xl font-medium text-foreground tracking-tight tabular-nums min-h-9">
              {loading ? "…" : analytics.residential}{" "}
              <span className="text-sm font-normal text-muted-foreground ml-1">
                residential
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground mt-1.5 tabular-nums">
              <span className="whitespace-nowrap">{analytics.nonResidential} Non-Residential</span>
              <span aria-hidden="true" className="text-text-muted/55 select-none">·</span>
              <span className="whitespace-nowrap">{analytics.dayCare} Day Care</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border flex flex-col">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-muted-foreground flex items-center gap-2 min-h-5">
              <Bus className="w-4 h-4 text-primary shrink-0" /> School Transport
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between">
            <div className="kpi-value text-3xl font-medium text-foreground tracking-tight tabular-nums min-h-9">
              {loading ? "…" : analytics.transportUsers}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
              Students enrolled in school transport
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Demographic Charts */}
      {!loading && analytics.rows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-8 border-border">
            <CardHeader className="pb-2 flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-foreground">
                Enrollment by Class &amp; Gender
              </CardTitle>
              <div className="flex items-center gap-3 text-xs text-text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} />
                  Male
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ backgroundColor: "var(--chart-2)" }} />
                  Female
                </span>
              </div>
            </CardHeader>
            <CardContent className="h-[250px] pt-2">
              <EnrollmentBarChart rows={analytics.rows} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-foreground">
                Age Group Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-2">
              {analytics.ageChartData.map((item) => {
                const pct = analytics.total > 0 ? Math.round((item.count / analytics.total) * 100) : 0;
                return (
                  <div key={item.bucket} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">{item.bucket}</span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-sunken overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${Math.max(pct, item.count > 0 ? 4 : 0)}%`,
                          backgroundColor: "var(--chart-1)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Class Roster Breakdown Table */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="bg-surface-sunken border-b border-border py-3 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <CardTitle className="text-sm font-semibold text-foreground">
            Class-wise Enrollment &amp; Section Breakdown
          </CardTitle>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative w-full sm:w-52">
              <Search className="size-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search class or section..."
                aria-label="Search classes"
                className="h-8 pl-8"
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as StudentStatusFilter)}
            >
              <SelectTrigger className="h-8 w-36" aria-label="Filter by student status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Active only</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="transferred">Transferred</SelectItem>
                <SelectItem value="graduated">Graduated</SelectItem>
                <SelectItem value="all">All statuses</SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={enrollmentFilter}
              onValueChange={(v) => setEnrollmentFilter(v as "all" | "enrolled" | "empty")}
            >
              <SelectTrigger className="h-8 w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All classes</SelectItem>
                <SelectItem value="enrolled">With students</SelectItem>
                <SelectItem value="empty">Empty classes</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table containerClassName="border-0 rounded-none bg-transparent">
            <TableHeader>
              <TableRow className="bg-surface-sunken hover:bg-surface-hover border-border">
                <TableHead className="px-5">Class</TableHead>
                <TableHead className="px-4">Sections</TableHead>
                <TableHead className="text-center px-3">Male</TableHead>
                <TableHead className="text-center px-3">Female</TableHead>
                <TableHead className="text-center px-4">Total</TableHead>
                <TableHead className="text-right px-5">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                    Loading enrollment statistics…
                  </TableCell>
                </TableRow>
              ) : filteredRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                    {classes.length === 0 ? "No classes registered." : "No classes match the current filter."}
                  </TableCell>
                </TableRow>
              ) : (
                filteredRows.map((cls) => (
                  <TableRow key={cls.id} className="border-border hover:bg-surface-hover">
                    <TableCell className="font-semibold text-xs text-foreground px-5">
                      {cls.name}
                    </TableCell>
                    <TableCell className="px-4 text-xs text-muted-foreground">
                      {cls.sectionNames ? (
                        <span>{cls.sectionNames}</span>
                      ) : (
                        <Badge variant="outline" className="text-[13px]">No sections</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-center font-mono text-xs text-muted-foreground px-3">
                      {cls.male}
                    </TableCell>
                    <TableCell className="text-center font-mono text-xs text-muted-foreground px-3">
                      {cls.female}
                    </TableCell>
                    <TableCell className="text-center font-mono font-semibold text-xs text-primary px-4">
                      {cls.total}
                    </TableCell>
                    <TableCell className="text-right px-5">
                      {cls.total > 0 ? (
                        <Button asChild variant="ghost" size="sm" className="h-7 text-primary">
                          <Link
                            href={`/students?classId=${cls.id}${statusFilter !== "active" ? `&status=${statusFilter}` : ""}`}
                          >
                            View {statusFilter === "all" ? "roster" : STUDENT_STATUS_META[statusFilter].label.toLowerCase()}
                          </Link>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled
                          className="h-7 text-muted-foreground"
                        >
                          No Students
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {printPreviewMounted && (
        <PrintPreviewModal
          open={printPreview.open}
          onOpenChange={(open) => setPrintPreview((prev) => ({ ...prev, open }))}
          title={printPreview.title}
          html={printPreview.html}
        />
      )}
    </div>
  );
}

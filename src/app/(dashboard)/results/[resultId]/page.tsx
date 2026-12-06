"use client";

import { Suspense, use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import type { ExamSubjectConfig, GradingRule, SchoolInfo } from "@/lib/database.types";
import { getCachedGradingRules, getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import {
  calculateSubjectGrade,
  getGradeFromGpa,
  resolveEffectiveExamSubjectMarks,
} from "@/lib/academic-calculator";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";
import { printHtml } from "@/lib/print-utils";
import type { SchoolInfo as PrintSchoolInfo } from "@/lib/print-document-builder";

interface StudentWithClassSection {
  id: string;
  student_id: string | null;
  name: string;
  roll: string;
  father_name: string | null;
  mother_name: string | null;
  date_of_birth?: string | null;
  group_name?: string | null;
  photo_url?: string | null;
  classes: { name: string } | null;
  sections: { name: string } | null;
}

interface MarkWithRelations {
  id: string;
  student_id: string;
  subject_id: string;
  exam_id: string;
  academic_year: string;
  theory: number | null;
  mcq: number | null;
  practical: number | null;
  total: number;
  created_at: string;
  subjects: {
    name: string;
    full_marks: number;
    pass_marks: number;
    is_optional: boolean;
  } | null;
  exams: {
    id: string;
    name: string;
    exam_type: string;
    term: number | null;
    created_at: string;
  } | null;
}

interface ExamCohortOption {
  key: string;
  examId: string;
  examName: string;
  academicYear: string;
  createdAt: string;
}

function ResultDetailContent({ resultId }: { resultId: string }) {
  const searchParams = useSearchParams();
  const requestedExamId = searchParams.get("examId");
  const requestedYear = searchParams.get("year");

  const [student, setStudent] = useState<StudentWithClassSection | null>(null);
  const [marks, setMarks] = useState<MarkWithRelations[]>([]);
  const [examConfigs, setExamConfigs] = useState<ExamSubjectConfig[]>([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [gradingRules, setGradingRules] = useState<GradingRule[]>([]);
  const [selectedCohortKey, setSelectedCohortKey] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function loadResult() {
      try {
        setLoading(true);
        setLoadError(null);
        const supabase = createClient();
        const [{ data: st, error: stErr }, sData, gData] = await Promise.all([
          supabase
            .from("students")
            .select("id, student_id, name, roll, father_name, mother_name, date_of_birth, group_name, photo_url, classes(name), sections(name)")
            .eq("id", resultId)
            .maybeSingle(),
          getCachedSchoolInfo(),
          getCachedGradingRules(),
        ]);

        if (cancelled) return;
        if (stErr) {
          setLoadError(stErr.message || "Failed to load student record.");
          return;
        }
        if (sData) setSchoolInfo(sData);
        if (gData) setGradingRules(gData);

        if (st) {
          setStudent(st as unknown as StudentWithClassSection);
          const { data: m, error: marksErr } = await supabase
            .from("marks")
            .select(
              "id, student_id, subject_id, exam_id, academic_year, theory, mcq, practical, total, created_at, subjects(name, full_marks, pass_marks, is_optional), exams(id, name, exam_type, term, created_at)"
            )
            .eq("student_id", resultId)
            .order("created_at", { ascending: false });

          if (cancelled) return;
          if (marksErr) {
            setLoadError(marksErr.message || "Failed to load student marks.");
            return;
          }

          const markRows = (m || []) as unknown as MarkWithRelations[];
          const uniqueExamIds = Array.from(
            new Set(markRows.map((row) => row.exam_id).filter(Boolean))
          );
          let cfgRows: ExamSubjectConfig[] = [];
          if (uniqueExamIds.length > 0) {
            const { data: cfgs, error: cfgErr } = await supabase
              .from("exam_subject_config")
              .select("*")
              .in("exam_id", uniqueExamIds);
            if (cancelled) return;
            if (cfgErr) {
              setLoadError(cfgErr.message || "Failed to load exam subject configuration.");
              return;
            }
            cfgRows = (cfgs || []) as unknown as ExamSubjectConfig[];
          }

          if (!cancelled) {
            setMarks(markRows);
            setExamConfigs(cfgRows);
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load result details.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadResult();
    return () => {
      cancelled = true;
    };
  }, [resultId, retryKey]);

  const availableCohorts = useMemo<ExamCohortOption[]>(() => {
    const map = new Map<string, ExamCohortOption>();
    for (const m of marks) {
      if (!m.exam_id) continue;
      const year = m.academic_year || schoolInfo?.current_academic_year || String(new Date().getFullYear());
      const key = `${m.exam_id}::${year}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          examId: m.exam_id,
          examName: m.exams?.name || "Academic Examination",
          academicYear: year,
          createdAt: m.exams?.created_at || m.created_at || "",
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const yearCmp = b.academicYear.localeCompare(a.academicYear);
      if (yearCmp !== 0) return yearCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [marks, schoolInfo?.current_academic_year]);

  const effectiveCohortKey = useMemo(() => {
    if (selectedCohortKey && availableCohorts.some((c) => c.key === selectedCohortKey)) {
      return selectedCohortKey;
    }
    if (requestedExamId) {
      const exactMatch = availableCohorts.find(
        (c) =>
          c.examId === requestedExamId &&
          (!requestedYear || c.academicYear === requestedYear)
      );
      if (exactMatch) return exactMatch.key;
    }
    if (schoolInfo?.current_academic_year) {
      const currentYearMatch = availableCohorts.find(
        (c) => c.academicYear === schoolInfo.current_academic_year
      );
      if (currentYearMatch) return currentYearMatch.key;
    }
    return availableCohorts[0]?.key || "";
  }, [selectedCohortKey, availableCohorts, requestedExamId, requestedYear, schoolInfo?.current_academic_year]);

  const activeCohort = useMemo(
    () => availableCohorts.find((c) => c.key === effectiveCohortKey) || null,
    [availableCohorts, effectiveCohortKey]
  );

  const filteredMarks = useMemo(() => {
    if (!activeCohort) return marks;
    return marks.filter(
      (m) =>
        m.exam_id === activeCohort.examId &&
        (m.academic_year || schoolInfo?.current_academic_year || String(new Date().getFullYear())) ===
          activeCohort.academicYear
    );
  }, [marks, activeCohort, schoolInfo?.current_academic_year]);

  const activeRules = useMemo(
    () =>
      gradingRules.length > 0
        ? gradingRules
        : (ALL_DEFAULT_GRADING as unknown as GradingRule[]),
    [gradingRules]
  );

  const examConfigMap = useMemo(() => {
    const map = new Map<string, ExamSubjectConfig>();
    for (const cfg of examConfigs) {
      map.set(`${cfg.exam_id}::${cfg.subject_id}`, cfg);
    }
    return map;
  }, [examConfigs]);

  const computedSubjects = useMemo(() => {
    return filteredMarks.map((m) => {
      const cfg = examConfigMap.get(`${m.exam_id}::${m.subject_id}`) || null;
      const rawFullMarks = Number(m.subjects?.full_marks ?? 0);
      const rawPassMarks = Number(m.subjects?.pass_marks ?? 0);
      const hasConfiguredFullMarks =
        rawFullMarks > 0 || (cfg !== null && Number(cfg.full_marks) > 0);
      const effective = resolveEffectiveExamSubjectMarks({
        subject: {
          full_marks: rawFullMarks,
          pass_marks: rawPassMarks,
        },
        exam: m.exams ? { exam_type: m.exams.exam_type as "mct" | "semester" | "final" } : null,
        examConfig: cfg,
      });
      const fullMarks = hasConfiguredFullMarks ? effective.fullMarks : 0;
      const passMarks = hasConfiguredFullMarks ? effective.passMarks : 0;
      const obtainedMarks = Number(m.total) || 0;
      const gradeRes =
        fullMarks > 0
          ? calculateSubjectGrade(obtainedMarks, fullMarks, activeRules)
          : { grade: "—", gradePoint: 0, isPass: false, percentage: 0 };
      const isPassed = fullMarks > 0 && gradeRes.isPass && obtainedMarks >= passMarks;

      return {
        raw: m,
        subjectName: m.subjects?.name || "Subject",
        fullMarks,
        passMarks,
        obtainedMarks,
        theory: m.theory,
        mcq: m.mcq,
        practical: m.practical,
        grade: fullMarks > 0 ? (isPassed ? gradeRes.grade : "F") : "—",
        gradePoint: fullMarks > 0 ? (isPassed ? gradeRes.gradePoint : 0) : 0,
        isPassed,
        isOptional: Boolean(m.subjects?.is_optional),
        percentage: gradeRes.percentage,
      };
    });
  }, [filteredMarks, examConfigMap, activeRules]);

  if (loading) {
    return <div className="py-16 text-center text-muted-foreground">Loading marksheet...</div>;
  }

  if (loadError) {
    return (
      <div className="text-center py-16 space-y-4">
        <div role="alert" className="max-w-md mx-auto rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive flex items-center justify-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
        <div className="flex items-center justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => setRetryKey((k) => k + 1)}>
            <RotateCcw className="w-4 h-4 mr-2" /> Retry
          </Button>
          <Button asChild variant="outline">
            <Link href="/results">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back to Results
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!student) {
    return (
      <div className="text-center py-16 space-y-4">
        <h2 className="text-xl font-bold">Result Card Not Found</h2>
        <Button asChild variant="outline">
          <Link href="/results">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Results
          </Link>
        </Button>
      </div>
    );
  }

  const totalMarks = computedSubjects.reduce((acc, s) => acc + s.obtainedMarks, 0);
  const totalMax = computedSubjects.reduce((acc, s) => acc + s.fullMarks, 0);
  const percentage = totalMax > 0 ? (totalMarks / totalMax) * 100 : 0;

  const mandatorySubjects = computedSubjects.filter((s) => !s.isOptional);
  const optionalSubjects = computedSubjects.filter((s) => s.isOptional);
  const hasMandatoryFail = mandatorySubjects.some((s) => !s.isPassed);

  let gpa = 0;
  if (!hasMandatoryFail && mandatorySubjects.length > 0) {
    const baseTotalGp = mandatorySubjects.reduce((sum, s) => sum + s.gradePoint, 0);
    const optionalBonus = optionalSubjects.reduce(
      (sum, s) => sum + Math.max(0, s.gradePoint - 2),
      0
    );
    gpa = Math.min(5, Math.round(((baseTotalGp + optionalBonus) / mandatorySubjects.length) * 100) / 100);
  }
  const overallGrade = hasMandatoryFail ? "F" : getGradeFromGpa(gpa);
  const isPassed = !hasMandatoryFail && computedSubjects.length > 0 && overallGrade !== "F";

  const handlePrintMarksheet = async () => {
    const grading100Map = new Map<string, GradingRule>();
    activeRules
      .filter((g) => g.marks_category === 100)
      .forEach((g) => {
        if (!grading100Map.has(g.grade)) grading100Map.set(g.grade, g);
      });

    const gradingScale = Array.from(grading100Map.values())
      .sort((a, b) => b.min_marks - a.min_marks)
      .map((g) => ({
        grade: g.grade,
        minPercentage: g.min_marks,
        maxPercentage: g.max_marks,
        gradePoint: g.grade_point,
      }));

    const examName = activeCohort?.examName || "Academic Examination";
    const sessionYear =
      activeCohort?.academicYear ||
      schoolInfo?.current_academic_year ||
      String(new Date().getFullYear());

    const { generateMarksheetHtml } = await import("@/lib/print-document-builder");
    const html = generateMarksheetHtml(
      schoolInfo as unknown as PrintSchoolInfo,
      {
        studentName: student.name,
        studentId: student.student_id || null,
        rollNumber: student.roll || "—",
        className: student.classes?.name || "—",
        sectionName: student.sections?.name || null,
        groupName: student.group_name || null,
        fatherName: student.father_name || null,
        motherName: student.mother_name || null,
        dateOfBirth: student.date_of_birth || null,
        photoUrl: student.photo_url || null,
        sessionYear,
        examName,
        totalObtained: totalMarks,
        totalFullMarks: totalMax,
        percentage,
        gpa,
        overallGrade,
        isPassed,
        subjects: computedSubjects.map((s) => ({
          subjectName: s.subjectName,
          fullMarks: s.fullMarks,
          passMarks: s.passMarks,
          obtainedMarks: s.obtainedMarks,
          theoryMarks: s.theory,
          mcqMarks: s.mcq,
          practicalMarks: s.practical,
          percentage: s.percentage,
          grade: s.grade,
          gradePoint: s.gradePoint,
          isPassed: s.isPassed,
          isOptional: s.isOptional,
        })),
        gradingScale,
        verificationCode: `MR-${sessionYear}-${student.roll || student.id.slice(0, 6).toUpperCase()}`,
      }
    );

    printHtml(html);
  };

  return (
    <div className="space-y-6 w-full max-w-full min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Official Academic Transcript</h1>
          {activeCohort && (
            <p className="text-sm text-muted-foreground mt-0.5">
              {activeCohort.examName} ({activeCohort.academicYear})
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {availableCohorts.length > 1 && (
            <Select value={effectiveCohortKey} onValueChange={setSelectedCohortKey}>
              <SelectTrigger className="w-full sm:w-[230px] h-10 sm:h-9 text-xs bg-card">
                <SelectValue placeholder="Select examination" />
              </SelectTrigger>
              <SelectContent>
                {availableCohorts.map((c) => (
                  <SelectItem key={c.key} value={c.key}>
                    {c.examName} ({c.academicYear})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button onClick={() => void handlePrintMarksheet()} variant="outline" size="sm" className="gap-1.5 min-h-[44px] sm:min-h-0">
            <Printer className="w-4 h-4" /> Print Marksheet
          </Button>
          <Button asChild variant="outline" size="sm" className="min-h-[44px] sm:min-h-0">
            <Link href="/results">
              <ArrowLeft className="w-4 h-4 mr-1.5" /> All Results
            </Link>
          </Button>
        </div>
      </div>

      <Card className="w-full max-w-3xl mx-auto min-w-0 overflow-hidden border border-border p-4 sm:p-8 bg-card">
        <div className="text-center pb-5 sm:pb-6 border-b border-border/60">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-primary">Academic Transcript</h2>
          {activeCohort && (
            <p className="text-xs text-muted-foreground">
              {activeCohort.examName} • Session {activeCohort.academicYear}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 py-4 text-xs">
          <div>
            <p><span className="text-muted-foreground">Student Name:</span> <strong className="text-foreground">{student.name}</strong></p>
            <p className="mt-1"><span className="text-muted-foreground">Roll Number:</span> <strong className="font-sans tabular-nums text-foreground">{student.roll || "—"}</strong></p>
          </div>
          <div className="sm:text-right">
            <p><span className="text-muted-foreground">Class:</span> <strong className="text-foreground">{student.classes?.name || "—"}{student.sections?.name ? ` (${student.sections.name})` : ""}</strong></p>
            <p className="mt-1">
              <span className="text-muted-foreground">Total Obtained:</span>{" "}
              <strong className="font-sans tabular-nums text-primary">{totalMarks} / {totalMax > 0 ? totalMax : "—"} ({percentage.toFixed(1)}%)</strong>
              <span className="mx-1.5 text-muted-foreground">&bull;</span>
              <span className="text-muted-foreground">GPA:</span>{" "}
              <strong className="font-sans tabular-nums text-foreground">{gpa.toFixed(2)} ({overallGrade})</strong>
            </p>
          </div>
        </div>

        {/* Mobile Subject Breakdown Cards */}
        <div className="sm:hidden mt-4 border border-border/80 rounded-lg divide-y divide-border/60">
          {computedSubjects.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No marks recorded for the selected examination.
            </div>
          ) : (
            computedSubjects.map((s, idx) => (
              <div key={idx} className="p-3 space-y-1.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-foreground">
                    {s.subjectName}
                    {s.isOptional && (
                      <span className="ml-1 text-[10px] font-normal text-muted-foreground">(Optional)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className={`font-bold ${!s.isPassed ? "text-[var(--danger-text)]" : "text-primary"}`}>{s.grade}</span>
                    <span className="text-muted-foreground">GP {s.gradePoint.toFixed(2)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                  <span>Full: {s.fullMarks > 0 ? s.fullMarks : "—"} • T: {s.theory ?? "—"} • M: {s.mcq ?? "—"} • P: {s.practical ?? "—"}</span>
                  <span className="font-bold text-foreground">Total: {s.obtainedMarks}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Subject Breakdown Table */}
        <div className="hidden sm:block mt-4 w-full max-w-full overflow-x-auto border border-border/80 rounded-lg">
          <table className="w-full text-xs text-left min-w-[540px]">
            <thead className="bg-muted text-muted-foreground uppercase font-semibold">
              <tr>
                <th className="p-3">Subject</th>
                <th className="p-3 text-center">Full Marks</th>
                <th className="p-3 text-center">Theory</th>
                <th className="p-3 text-center">MCQ</th>
                <th className="p-3 text-center">Practical</th>
                <th className="p-3 text-center">Total</th>
                <th className="p-3 text-center">Grade</th>
                <th className="p-3 text-center">GP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {computedSubjects.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No marks recorded for the selected examination.
                  </td>
                </tr>
              ) : (
                computedSubjects.map((s, idx) => (
                  <tr key={idx}>
                    <td className="p-3 font-medium">
                      {s.subjectName}
                      {s.isOptional && (
                        <span className="ml-1 text-[10px] text-muted-foreground">(Optional)</span>
                      )}
                    </td>
                    <td className="p-3 text-center font-sans tabular-nums text-muted-foreground">{s.fullMarks > 0 ? s.fullMarks : "—"}</td>
                    <td className="p-3 text-center font-sans tabular-nums">{s.theory ?? "—"}</td>
                    <td className="p-3 text-center font-sans tabular-nums">{s.mcq ?? "—"}</td>
                    <td className="p-3 text-center font-sans tabular-nums">{s.practical ?? "—"}</td>
                    <td className="p-3 text-center font-sans tabular-nums font-bold text-primary">{s.obtainedMarks}</td>
                    <td className={`p-3 text-center font-bold ${!s.isPassed ? "text-[var(--danger-text)]" : ""}`}>{s.grade}</td>
                    <td className="p-3 text-center font-sans tabular-nums font-semibold">{s.gradePoint.toFixed(2)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default function ResultDetailPage({
  params,
}: {
  params: Promise<{ resultId: string }>;
}) {
  const { resultId } = use(params);
  return (
    <Suspense fallback={<div className="py-16 text-center text-muted-foreground">Loading marksheet...</div>}>
      <ResultDetailContent resultId={resultId} />
    </Suspense>
  );
}

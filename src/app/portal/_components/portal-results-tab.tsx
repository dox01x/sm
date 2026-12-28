"use client";

import { Award, BookOpen, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  calculateSubjectGrade,
  evaluateBoardComponentPass,
} from "@/lib/academic-calculator";
import { isBoardEvaluationClass } from "@/lib/class-normalization";
import type { GradingRule } from "@/lib/database.types";
import type {
  PortalExam,
  PortalMark,
  PortalResult,
  PortalSchoolInfo,
} from "@/lib/portal/types";

interface PortalResultsTabProps {
  publishedExams: PortalExam[];
  selectedExamId: string;
  onSelectExam: (examId: string) => void;
  marks: PortalMark[];
  results: PortalResult[];
  gradingRules?: GradingRule[];
  schoolInfo?: PortalSchoolInfo | null;
  studentClassName?: string | null;
  onPrintMarksheet: (exam: PortalExam) => void;
}

function resolvePortalMarkRow(
  m: PortalMark,
  gradingRules?: GradingRule[],
  enforceBoardComponentPass = false
) {
  const rawFull = Number(m.effective_full_marks ?? m.subjects?.full_marks);
  const fullM = Number.isFinite(rawFull) && rawFull > 0 ? rawFull : null;
  const rawPass = Number(m.effective_pass_marks ?? m.subjects?.pass_marks);
  const tot = Number(m.total) || 0;

  if (fullM === null) {
    return {
      fullM: null as number | null,
      tot,
      gInfo: null as ReturnType<typeof calculateSubjectGrade> | null,
      isFailed: false,
      failedComponents: [] as string[],
    };
  }

  const passM =
    Number.isFinite(rawPass) && rawPass > 0 ? rawPass : Math.round(fullM * 0.33);
  const gInfo = calculateSubjectGrade(tot, fullM, gradingRules, passM);
  const compCheck = enforceBoardComponentPass
    ? evaluateBoardComponentPass({
        components: m.effective_components,
        theoryObtained: m.theory,
        mcqObtained: m.mcq,
        practicalObtained: m.practical,
        totalObtained: tot,
        enforce: true,
      })
    : null;
  const isFailed =
    !gInfo.isPass || tot < passM || (compCheck ? !compCheck.passed : false);
  return {
    fullM,
    tot,
    gInfo,
    isFailed,
    failedComponents: compCheck?.failedComponents ?? [],
  };
}

/**
 * Exam results viewer with >= 44px exam switcher pills, responsive subject ledger,
 * grade calculation, and official marksheet printing.
 */
export function PortalResultsTab({
  publishedExams,
  selectedExamId,
  onSelectExam,
  marks,
  results,
  gradingRules,
  schoolInfo,
  studentClassName,
  onPrintMarksheet,
}: PortalResultsTabProps) {
  const currentExam =
    publishedExams.find((e) => e.id === selectedExamId) || publishedExams[0];
  const currentExamResult = currentExam
    ? results.find((r) => r.exam_id === currentExam.id)
    : null;
  const currentExamMarks = currentExam
    ? marks.filter((m) => m.exam_id === currentExam.id)
    : [];
  const showDetailedCols = Boolean(
    schoolInfo?.detailed_marks && currentExam?.exam_type !== "mct"
  );
  const enforceBoardComponentPass = Boolean(
    showDetailedCols &&
      currentExam &&
      schoolInfo?.board_evaluation_mode === "board_standard" &&
      isBoardEvaluationClass(studentClassName, schoolInfo.board_evaluation_classes) &&
      (schoolInfo.board_evaluation_exam_scope !== "specific" ||
        (schoolInfo.board_evaluation_exam_ids || []).includes(currentExam.id))
  );
  const resolvedTotalFull = (() => {
    const storedFull = Number(currentExamResult?.total_full_marks);
    if (Number.isFinite(storedFull) && storedFull > 0) return storedFull;
    return currentExamMarks.reduce((sum, m) => {
      const fm = Number(m.effective_full_marks ?? m.subjects?.full_marks);
      return sum + (Number.isFinite(fm) && fm > 0 ? fm : 0);
    }, 0);
  })();

  if (publishedExams.length === 0) {
    return (
      <EmptyState
        icons={[Award, BookOpen]}
        title="No results yet"
        description="Results will show here once published."
      />
    );
  }

  return (
    <div className="space-y-4">
      {publishedExams.length > 1 && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Select
            value={currentExam?.id ?? ""}
            onValueChange={onSelectExam}
          >
            <SelectTrigger
              aria-label="Filter results by examination"
              className="w-full sm:w-[240px] h-11 sm:h-10"
            >
              <SelectValue placeholder="Select examination" />
            </SelectTrigger>
            <SelectContent>
              {publishedExams.map((e) => (
                <SelectItem key={e.id} value={e.id}>
                  {e.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {currentExam && (
        <section className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                  {currentExam.name}
                </h2>
                <Badge variant="success" dot className="text-[13px]">
                  Published
                </Badge>
              </div>
              <p className="text-xs text-text-secondary mt-0.5">
                Session {currentExam.academic_year || new Date().getFullYear()}
                {currentExam.term ? ` · Term ${currentExam.term}` : ""}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {currentExamResult && (
                <div className="flex items-center gap-2.5 bg-background px-3.5 h-11 rounded-lg border border-border text-xs font-semibold text-foreground tabular-nums">
                  <span>
                    GPA:{" "}
                    <strong className="text-primary">
                      {Number(currentExamResult.gpa || 0).toFixed(2)}
                    </strong>
                  </span>
                  <span className="text-border-strong">·</span>
                  <span>
                    Grade:{" "}
                    <strong className="text-primary">
                      {currentExamResult.grade || "—"}
                    </strong>
                  </span>
                  {currentExamResult.position && (
                    <>
                      <span className="text-border-strong hidden sm:inline">·</span>
                      <span className="hidden sm:inline">
                        Merit #{currentExamResult.position}
                      </span>
                    </>
                  )}
                  {currentExamResult.total_marks != null && (
                    <>
                      <span className="text-border-strong hidden md:inline">·</span>
                      <span className="hidden md:inline">
                        {currentExamResult.total_marks}
                        {resolvedTotalFull > 0 ? ` / ${resolvedTotalFull}` : ""}
                      </span>
                    </>
                  )}
                </div>
              )}
              {currentExamMarks.length > 0 && (
                <Button
                  onClick={() => onPrintMarksheet(currentExam)}
                  size="default"
                  className="h-11 px-4 font-medium gap-2"
                >
                  <Printer className="size-4" /> Print Marksheet
                </Button>
              )}
            </div>
          </div>

          {currentExamMarks.length === 0 ? (
            <div className="p-6">
              <EmptyState
                compact
                icons={[Award]}
                title="Marks not ready"
                description="Marks are still being entered."
              />
            </div>
          ) : (
            <>
              {/* Mobile Stacked Subject Ledger (< 640px) */}
              <div className="sm:hidden divide-y divide-border">
                {currentExamMarks.map((m, idx) => {
                  const { fullM, tot, gInfo, isFailed, failedComponents } =
                    resolvePortalMarkRow(
                      m,
                      gradingRules,
                      enforceBoardComponentPass
                    );
                  return (
                    <div
                      key={m.id || idx}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-mono text-text-muted">
                            #{idx + 1}
                          </span>
                          <p className="text-[14px] font-semibold text-foreground truncate">
                            {m.subjects?.name || "Subject"}
                          </p>
                        </div>
                        {showDetailedCols && (
                          <p className="text-[13px] font-mono text-text-secondary mt-1">
                            CQ: {m.theory ?? "—"} · MCQ: {m.mcq ?? "—"} · Prac:{" "}
                            {m.practical ?? "—"}
                          </p>
                        )}
                        {failedComponents.length > 0 && (
                          <p className="text-xs font-medium text-destructive mt-0.5">
                            Failed {failedComponents.join(", ")} separately
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[14px] font-semibold font-mono text-primary tabular-nums">
                          {tot}
                          {fullM !== null && (
                            <span className="text-[13px] text-text-muted font-normal">
                              {" "}
                              / {fullM}
                            </span>
                          )}
                        </p>
                        <Badge
                          variant={isFailed ? "destructive" : "neutral"}
                          className="text-[13px] font-mono mt-1 h-6 px-1.5"
                        >
                          {!gInfo
                            ? "—"
                            : isFailed
                              ? "F (0.00)"
                              : `${gInfo.grade} (${gInfo.gradePoint.toFixed(2)})`}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Subject Table (>= 640px) */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-[13.5px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-surface-sunken/85 text-text-muted text-[13px] font-medium">
                      <th className="py-3 px-4 text-center w-12">#</th>
                      <th className="py-3 px-4">Subject</th>
                      <th className="py-3 px-4 text-center">Full Marks</th>
                      {showDetailedCols && (
                        <>
                          <th className="py-3 px-4 text-center">CQ</th>
                          <th className="py-3 px-4 text-center">MCQ</th>
                          <th className="py-3 px-4 text-center">Practical</th>
                        </>
                      )}
                      <th className="py-3 px-4 text-center font-medium text-primary">
                        Obtained
                      </th>
                      <th className="py-3 px-4 text-center">Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {currentExamMarks.map((m, idx) => {
                      const { fullM, tot, gInfo, isFailed, failedComponents } =
                        resolvePortalMarkRow(
                          m,
                          gradingRules,
                          enforceBoardComponentPass
                        );
                      return (
                        <tr key={m.id || idx} className="hover:bg-surface-hover h-11.5">
                          <td className="py-2.5 px-4 text-center text-text-muted font-mono">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-foreground text-[13.5px]">
                            {m.subjects?.name || "Subject"}
                            {failedComponents.length > 0 && (
                              <span className="ml-1.5 text-xs font-medium text-destructive">
                                (Failed {failedComponents.join(", ")})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-center font-mono text-text-secondary tabular-nums">
                            {fullM ?? "—"}
                          </td>
                          {showDetailedCols && (
                            <>
                              <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                                {m.theory ?? "—"}
                              </td>
                              <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                                {m.mcq ?? "—"}
                              </td>
                              <td className="py-2.5 px-4 text-center font-mono tabular-nums">
                                {m.practical ?? "—"}
                              </td>
                            </>
                          )}
                          <td className="py-2.5 px-4 text-center font-mono font-semibold text-primary text-[14px] tabular-nums">
                            {tot}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <Badge
                              variant={isFailed ? "destructive" : "neutral"}
                              className="text-[13px] font-mono h-6 px-2"
                            >
                              {!gInfo ? "—" : isFailed ? "F" : gInfo.grade}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

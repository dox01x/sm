"use client";

import { useMemo, useState } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import {
  Split,
  BarChart2,
  CheckCircle2,
  XCircle,
  Printer,
  Search,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SectionBenchmarkAnalytics } from "@/features/reports/analytics/results-analytics-engine";

interface SectionBenchmarkTabProps {
  benchmark: SectionBenchmarkAnalytics;
  onPrint: () => void;
}

export function SectionBenchmarkTab({ benchmark, onPrint }: SectionBenchmarkTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 300);

  const filteredSubjects = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return benchmark.subjectComparisons;
    return benchmark.subjectComparisons.filter((sub) =>
      sub.subjectName.toLowerCase().includes(q)
    );
  }, [benchmark.subjectComparisons, debouncedSearch]);

  if (!benchmark.hasMultipleSections) {
    return (
      <div className="rounded-xl border border-border p-12 text-center bg-card shadow-[var(--shadow-card)]">
        <div className="w-12 h-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto">
          <Split className="w-6 h-6" />
        </div>
        <h2 className="font-semibold text-[17px] tracking-[-0.015em] text-foreground mb-1">
          Single Section Cohort
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
          Cross-section benchmarking requires a class with multiple active sections. Select &quot;All Sections&quot; in the cohort filter above to compare section metrics side-by-side.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Side-by-Side Section KPI Cards */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground flex items-center gap-2">
            <Split className="w-4 h-4 text-[var(--link)]" />
            Section-Wise Performance Indicators ({benchmark.sections.length} Sections)
          </h2>
          <Button variant="outline" size="sm" onClick={onPrint} className="h-8 gap-1.5 px-3 border-border hover:bg-surface-hover shrink-0" >
            <Printer className="w-3.5 h-3.5 text-primary" />
            Print Benchmark Report
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {benchmark.sections.map((sec) => {
            const isHighPass = sec.passRate >= 80;
            const isLowPass = sec.passRate < 60;
            return (
              <Card key={sec.sectionId} className="border-border hover:border-primary/40 transition-colors">
                <CardHeader className="p-4 pb-2 border-b border-border bg-surface-sunken">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-semibold text-foreground">
                      Section {sec.sectionName}
                    </CardTitle>
                    <Badge variant="outline" className="text-[13px] font-mono">
                      {sec.totalAssessed} Candidates
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-lg bg-surface-sunken">
                      <span className="text-[13px] font-semibold text-muted-foreground">Average GPA</span>
                      <div className="kpi-value text-lg font-medium font-mono text-foreground mt-0.5">
                        {sec.averageGpa.toFixed(2)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-surface-sunken">
                      <span className="text-[13px] font-semibold text-muted-foreground">Average Total</span>
                      <div className="kpi-value text-lg font-medium font-mono text-foreground mt-0.5">
                        {sec.averageTotalMarks}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success-text)] shrink-0" />
                        Pass Rate:
                      </span>
                      <span
                        className={`font-mono font-semibold shrink-0 text-right tabular-nums ${
                          isHighPass ?"text-[var(--success-text)]" : isLowPass ?"text-[var(--danger-text)]" :"text-foreground"
                        }`}
                      >
                        {sec.passRate}% ({sec.passCount})
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-[var(--danger-text)] shrink-0" />
                        Failure Rate:
                      </span>
                      <span className="font-mono font-semibold text-[var(--danger-text)] shrink-0 text-right tabular-nums">
                        {sec.failRate}% ({sec.failCount})
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-3 text-xs pt-1 border-t border-border">
                      <span className="text-muted-foreground">Golden A+ Achievers:</span>
                      <span className="font-mono font-semibold text-[var(--warning-text)] shrink-0 text-right tabular-nums">
                        {sec.goldenAplusCount}
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Subject-by-Subject Section Comparison Matrix */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-primary" />
                Subject Variance & Instructional Parity Matrix
              </CardTitle>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input placeholder="Search subject..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
 className="pl-8 h-8"
 />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead className="w-28 text-center">Cohort Avg</TableHead>
                  <TableHead className="w-28 text-center">Cohort Pass</TableHead>
                  {benchmark.sections.map((sec) => (
                    <TableHead key={sec.sectionId} className="w-36 text-center">
                      Sec {sec.sectionName} (Average)
                    </TableHead>
                  ))}
                  <TableHead className="w-28 text-center">Variance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSubjects.length > 0 ? (
                  filteredSubjects.map((sub) => {
                    const hasHighVariance = sub.variancePercentage >= 15;
                    return (
                      <TableRow key={sub.subjectId} className="hover:bg-surface-hover">
                        <TableCell className="font-semibold text-xs">
                          {sub.subjectName}
                          {sub.isOptional && (
                            <Badge variant="outline" className="ml-1.5 text-[13px] py-0 px-1 font-mono">
                              Optional
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono font-semibold text-xs text-foreground">
                          {sub.cohortAverageMarks}
                        </TableCell>
                        <TableCell className="text-center font-mono font-semibold text-xs text-foreground">
                          {sub.cohortPassRate}%
                        </TableCell>
                        {sub.sectionStats.map((st) => (
                          <TableCell key={st.sectionId} className="text-center font-mono text-xs">
                            {st.appearedCount > 0 ? (
                              <span>
                                <strong className="text-foreground">{st.averageMarks}</strong>{" "}
                                <span className="text-muted-foreground">({st.passRate}%)</span>
                              </span>
                            ) : (
                              <span className="text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        ))}
                        <TableCell className="text-center font-mono font-semibold text-xs">
                          <span
                            className={`flex items-center justify-center gap-1 ${
                              hasHighVariance ?"text-[var(--warning-text)]" :"text-muted-foreground"
                            }`}
                          >
                            {hasHighVariance && <AlertTriangle className="w-3.5 h-3.5" />}
                            &plusmn;{sub.variancePercentage}%
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={4 + benchmark.sections.length} className="text-center py-10 text-xs text-muted-foreground">
                      No subjects matching query.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

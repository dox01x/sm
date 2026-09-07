"use client";

import { useState } from "react";
import {
  Split,
  BarChart2,
  Users,
  CheckCircle2,
  XCircle,
  Printer,
  Search,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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

  const filteredSubjects = benchmark.subjectComparisons.filter((sub) =>
    sub.subjectName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!benchmark.hasMultipleSections) {
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center bg-card/40">
        <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto">
          <Split className="w-6 h-6" />
        </div>
        <h3 className="font-bold text-base text-foreground mb-1">
          Single Section Cohort
        </h3>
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
          <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Split className="w-4 h-4 text-primary" />
            Section-Wise Performance Indicators ({benchmark.sections.length} Sections)
          </h4>
          <Button
            variant="outline"
            size="sm"
            onClick={onPrint}
            className="h-8 text-xs font-semibold gap-1.5 px-3 border-border hover:bg-muted/60 shrink-0"
          >
            <Printer className="w-3.5 h-3.5 text-primary" />
            Print Benchmark Report
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {benchmark.sections.map((sec) => {
            const isHighPass = sec.passRate >= 80;
            const isLowPass = sec.passRate < 60;
            return (
              <Card key={sec.sectionId} className="border-border shadow-xs hover:border-primary/40 transition-colors">
                <CardHeader className="p-4 pb-2 border-b border-border/60 bg-muted/10">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-bold text-foreground">
                      Section {sec.sectionName}
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px] font-mono font-bold">
                      {sec.totalAssessed} Candidates
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase">Average GPA</span>
                      <div className="text-lg font-bold font-mono text-foreground mt-0.5">
                        {sec.averageGpa.toFixed(2)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-muted/30 border border-border/50">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase">Average Total</span>
                      <div className="text-lg font-bold font-mono text-foreground mt-0.5">
                        {sec.averageTotalMarks}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Pass Rate:
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          isHighPass ? "text-emerald-600 dark:text-emerald-400" : isLowPass ? "text-rose-600 dark:text-rose-400" : "text-foreground"
                        }`}
                      >
                        {sec.passRate}% ({sec.passCount})
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <XCircle className="w-3.5 h-3.5 text-rose-600" />
                        Failure Rate:
                      </span>
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                        {sec.failRate}% ({sec.failCount})
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-border/40">
                      <span className="text-muted-foreground">Golden A+ Achievers:</span>
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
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
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-primary" />
                Subject Variance & Instructional Parity Matrix
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Compares average marks and pass percentages across sections for every subject to identify teaching imbalances.
              </CardDescription>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search subject..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="font-bold text-xs">Subject</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Cohort Avg</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Cohort Pass</TableHead>
                  {benchmark.sections.map((sec) => (
                    <TableHead key={sec.sectionId} className="w-36 font-bold text-xs text-center">
                      Sec {sec.sectionName} (Avg / Pass)
                    </TableHead>
                  ))}
                  <TableHead className="w-28 font-bold text-xs text-center">Variance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSubjects.length > 0 ? (
                  filteredSubjects.map((sub) => {
                    const hasHighVariance = sub.variancePercentage >= 15;
                    return (
                      <TableRow key={sub.subjectId} className="hover:bg-muted/40">
                        <TableCell className="font-semibold text-xs">
                          {sub.subjectName}
                          {sub.isOptional && (
                            <Badge variant="outline" className="ml-1.5 text-[9px] py-0 px-1 font-mono">
                              Optional
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold text-xs text-foreground">
                          {sub.cohortAverageMarks}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold text-xs text-foreground">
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
                        <TableCell className="text-center font-mono font-bold text-xs">
                          <span
                            className={`flex items-center justify-center gap-1 ${
                              hasHighVariance ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"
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

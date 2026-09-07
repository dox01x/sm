"use client";

import {
  Layers,
  BookOpen,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ComponentGapAnalytics } from "@/features/reports/analytics/results-analytics-engine";

interface ComponentGapTabProps {
  componentGap: ComponentGapAnalytics;
}

export function ComponentGapTab({ componentGap }: ComponentGapTabProps) {
  if (!componentGap.hasComponentData) {
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center bg-card/40">
        <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto">
          <Layers className="w-6 h-6" />
        </div>
        <h3 className="font-bold text-base text-foreground mb-1">
          No Separate Evaluation Components Configured
        </h3>
        <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
          Component gap diagnostics require subjects with distinct Theory (CQ), MCQ (Objective), or Practical configurations. To enable this view, ensure subjects have their evaluation components defined in master settings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Informative Guidance Card */}
      <div className="p-4 rounded-xl bg-muted/40 border border-border flex items-start gap-3.5">
        <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
          <Layers className="w-5 h-5" />
        </div>
        <div className="space-y-1 text-xs">
          <h4 className="font-bold text-foreground text-sm">
            Component-Wise Academic Gap Diagnostics
          </h4>
          <p className="text-muted-foreground leading-relaxed">
            This module compares student performance across distinct question formats: <strong className="text-foreground">Theory / Written (CQ)</strong>, <strong className="text-foreground">Objective (MCQ)</strong>, and <strong className="text-foreground">Practical / Laboratory</strong>.
            Disparities greater than 20% pinpoint specific pedagogical gaps (e.g. students who memorize multiple-choice facts but lack descriptive writing mastery).
          </p>
        </div>
      </div>

      {/* Component Matrix Table */}
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            Subject Component Score & Percentage Breakdown
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Displaying average marks and percentage achievement across evaluation components.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="font-bold text-xs">Subject</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Candidates</TableHead>
                  <TableHead className="w-40 font-bold text-xs text-center">Theory / CQ</TableHead>
                  <TableHead className="w-40 font-bold text-xs text-center">MCQ / Objective</TableHead>
                  <TableHead className="w-40 font-bold text-xs text-center">Practical / Lab</TableHead>
                  <TableHead className="font-bold text-xs">Diagnostic Assessment</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {componentGap.subjects.map((sub) => {
                  return (
                    <TableRow key={sub.subjectId} className="hover:bg-muted/40">
                      <TableCell className="font-semibold text-xs text-foreground">
                        {sub.subjectName}
                        <div className="text-[10px] text-muted-foreground font-mono">
                          Full: {sub.fullMarks}
                        </div>
                      </TableCell>

                      <TableCell className="text-center font-mono font-bold text-xs">
                        {sub.appearedCount}
                      </TableCell>

                      {/* Theory Cell */}
                      <TableCell className="text-center">
                        {sub.hasTheory ? (
                          <div>
                            <div className="font-mono font-bold text-xs text-foreground">
                              {sub.theoryAverage} / {sub.theoryFullMarks}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {sub.theoryPercentage}%
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground font-mono">-</span>
                        )}
                      </TableCell>

                      {/* MCQ Cell */}
                      <TableCell className="text-center">
                        {sub.hasMcq ? (
                          <div>
                            <div className="font-mono font-bold text-xs text-foreground">
                              {sub.mcqAverage} / {sub.mcqFullMarks}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {sub.mcqPercentage}%
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground font-mono">-</span>
                        )}
                      </TableCell>

                      {/* Practical Cell */}
                      <TableCell className="text-center">
                        {sub.hasPractical ? (
                          <div>
                            <div className="font-mono font-bold text-xs text-foreground">
                              {sub.practicalAverage} / {sub.practicalFullMarks}
                            </div>
                            <div className="text-[10px] font-mono text-muted-foreground">
                              {sub.practicalPercentage}%
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground font-mono">-</span>
                        )}
                      </TableCell>

                      {/* Diagnostic Notice */}
                      <TableCell>
                        {sub.componentGapNotice ? (
                          <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-medium">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                            <span>{sub.componentGapNotice}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                            <span>Balanced performance across active components.</span>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

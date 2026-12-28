"use client";

import {
  Layers,
  BookOpen,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
      <div className="rounded-2xl border border-border p-12 text-center bg-card shadow-[var(--shadow-card)]">
        <div className="w-12 h-12 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto">
          <Layers className="w-6 h-6" />
        </div>
        <h2 className="font-semibold text-[17px] tracking-[-0.015em] text-foreground mb-1">
          No Separate Mark Parts Set
        </h2>
        <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
          This view needs subjects with separate Written, MCQ, or Practical marks set in Subject setup.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Informative Guidance Card */}
      <div className="p-4 rounded-lg bg-surface-sunken flex items-start gap-3.5">
        <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
          <Layers className="w-5 h-5" />
        </div>
        <div className="space-y-1 text-xs">
          <h2 className="font-semibold text-foreground text-[15px]">
            Compare Written, MCQ, and Practical scores
          </h2>
          <p className="text-muted-foreground leading-relaxed">
            Checks how students do in <strong className="text-foreground">Written (CQ)</strong>, <strong className="text-foreground">MCQ</strong>, and <strong className="text-foreground">Practical</strong>.
            A gap over 20% shows where students need more practice.
          </p>
        </div>
      </div>

      {/* Component Matrix Table */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            Scores by Mark Part
          </CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead className="w-24 text-center">Students</TableHead>
                  <TableHead className="w-40 text-center">Written</TableHead>
                  <TableHead className="w-40 text-center">MCQ</TableHead>
                  <TableHead className="w-40 text-center">Practical</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {componentGap.subjects.map((sub) => {
                  return (
                    <TableRow key={sub.subjectId} className="hover:bg-surface-hover">
                      <TableCell className="font-semibold text-xs text-foreground">
                        {sub.subjectName}
                        <div className="text-[13px] text-muted-foreground font-mono">
                          Full: {sub.fullMarks}
                        </div>
                      </TableCell>

                      <TableCell className="text-center font-mono font-semibold text-xs">
                        {sub.appearedCount}
                      </TableCell>

                      {/* Theory Cell */}
                      <TableCell className="text-center">
                        {sub.hasTheory ? (
                          <div>
                            <div className="font-mono font-semibold text-xs text-foreground">
                              {sub.theoryAverage} / {sub.theoryFullMarks}
                            </div>
                            <div className="text-[13px] font-mono text-muted-foreground">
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
                            <div className="font-mono font-semibold text-xs text-foreground">
                              {sub.mcqAverage} / {sub.mcqFullMarks}
                            </div>
                            <div className="text-[13px] font-mono text-muted-foreground">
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
                            <div className="font-mono font-semibold text-xs text-foreground">
                              {sub.practicalAverage} / {sub.practicalFullMarks}
                            </div>
                            <div className="text-[13px] font-mono text-muted-foreground">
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
                          <div className="flex items-center gap-1.5 text-xs text-[var(--warning-text)] font-medium">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[var(--warning-text)]" />
                            <span>{sub.componentGapNotice}</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-xs text-[var(--success-text)]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--success-text)]" />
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

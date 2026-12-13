"use client";

import {
  Award,
  BookOpen,
  Users,
  Printer,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { MeritExcellenceAnalytics } from "@/features/reports/analytics/results-analytics-engine";

interface MeritExcellenceTabProps {
  merit: MeritExcellenceAnalytics;
  onPrint: () => void;
}

export function MeritExcellenceTab({ merit, onPrint }: MeritExcellenceTabProps) {
  return (
    <div className="space-y-6">
      {/* Quartile Segmentation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--success-text)]">
                Top Quartile (Q4)
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--success-bg)] text-[var(--success-text)] flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--success-text)]">
                {merit.quartiles.q4Top25Count}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Top 25% cohort (GPA &ge; {merit.quartiles.q4MinGpa.toFixed(2)})
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--info-text)]">
                Upper-Mid (Q3)
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--info-bg)] text-[var(--info-text)] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--info-text)]">
                {merit.quartiles.q3MidHighCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              50th to 75th percentile band
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--warning-text)]">
                Lower-Mid (Q2)
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--warning-bg)] text-[var(--warning-text)] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--warning-text)]">
                {merit.quartiles.q2MidLowCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              25th to 50th percentile band
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--danger-text)]">
                Bottom Quartile (Q1)
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--danger-bg)] text-[var(--danger-text)] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--danger-text)]">
                {merit.quartiles.q1Bottom25Count}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Lowest 25% (Requires targeted remediation)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Official Merit Top Rankers Table */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <Award className="w-4 h-4 text-primary" />
                Class Merit Roster (Top {merit.topRankers.length} Rankers)
              </CardTitle>
            </div>

            <Button variant="outline" size="sm" onClick={onPrint} className="h-8 gap-1.5 px-3 border-border hover:bg-surface-hover shrink-0" >
              <Printer className="w-3.5 h-3.5 text-primary" />
              Print Merit Report
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead className="w-16 text-center">Rank</TableHead>
                  <TableHead className="w-20">Roll</TableHead>
                  <TableHead>Student Name</TableHead>
                  <TableHead className="w-24 text-center">Section</TableHead>
                  <TableHead className="w-28 text-center">Total Marks</TableHead>
                  <TableHead className="w-24 text-center">Percentage</TableHead>
                  <TableHead className="w-24 text-center">GPA</TableHead>
                  <TableHead className="w-20 text-center">Grade</TableHead>
                  <TableHead className="w-32 text-center">Distinction</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merit.topRankers.map((st) => {
                  const isTop3 = st.rank <= 3;
                  return (
                    <TableRow
                      key={st.id}
                      className={`hover:bg-surface-hover ${st.rank === 1
                        ?"bg-[var(--warning-bg)] font-semibold"
                        : ""
                        }`}
                    >
                      <TableCell className="text-center font-mono font-semibold text-xs">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold ${st.rank === 1
                            ?"bg-[var(--warning)] text-primary-foreground"
                            : st.rank === 2
                              ?"bg-secondary text-primary-foreground dark:text-primary-foreground"
                              : st.rank === 3
                                ?"bg-[var(--warning)] text-primary-foreground"
                                : "text-muted-foreground"
                            }`}
                        >
                          {st.rank}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono font-semibold text-xs text-foreground">{st.roll}</TableCell>
                      <TableCell className="font-semibold text-xs text-foreground">{st.name}</TableCell>
                      <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                      <TableCell className="text-center font-mono text-xs">
                        <span className="font-semibold text-foreground">{st.totalMarks}</span>
                        <span className="text-muted-foreground text-[13px]"> / {st.totalFullMarks}</span>
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs text-[var(--success-text)]">
                        {st.percentage}%
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs text-foreground">
                        {st.gpa.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className="px-2 py-0.5">
                          {st.grade}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        {st.isGoldenAplus ? (
                          <Badge className="bg-[var(--warning)] text-primary-foreground text-[13px] py-0.5 px-2">
                            Golden A+
                          </Badge>
                        ) : isTop3 ? (
                          <Badge variant="secondary" className="text-[13px] py-0.5 px-2">
                            Top Achiever
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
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

      {/* Subject Champions Section */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            Subject Champions (Highest Scorers by Subject)
          </CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead className="w-36 text-center">Highest Score</TableHead>
                  <TableHead>Subject Champion(s)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merit.subjectChampions.map((c) => (
                  <TableRow key={c.subjectId} className="hover:bg-surface-hover">
                    <TableCell className="font-semibold text-xs text-foreground">{c.subjectName}</TableCell>
                    <TableCell className="text-center font-mono font-semibold text-xs text-foreground">
                      {c.highestMarks} / {c.fullMarks}
                    </TableCell>
                    <TableCell>
                      {c.topStudents.length > 0 ? (
                        <div className="text-xs space-y-1">
                          {c.topStudents.map((st) => (
                            <div key={st.id} className="text-foreground">
                              <span className="font-semibold text-foreground">{st.name}</span>{" "}
                              <span className="text-muted-foreground font-mono font-medium">
                                (Roll {st.roll}{st.sectionName ? `, Sec ${st.sectionName}` : ""})
                              </span>
                              <span className="text-muted-foreground mx-1.5">&mdash;</span>
                              <span className="font-mono font-semibold text-foreground">{st.marksObtained} Marks</span>{" "}
                              <span className="text-muted-foreground font-mono">({st.percentage}%)</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">No scores recorded</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

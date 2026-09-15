"use client";

import {
  Award,
  BookOpen,
  Users,
  Printer,
  CheckCircle2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                Top Quartile (Q4)
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {merit.quartiles.q4Top25Count}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Top 25% cohort (GPA &ge; {merit.quartiles.q4MinGpa.toFixed(2)})
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                Upper-Mid (Q3)
              </span>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-blue-600 dark:text-blue-400">
                {merit.quartiles.q3MidHighCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              50th to 75th percentile band
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                Lower-Mid (Q2)
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {merit.quartiles.q2MidLowCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              25th to 50th percentile band
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                Bottom Quartile (Q1)
              </span>
              <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
                {merit.quartiles.q1Bottom25Count}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Lowest 25% (Requires targeted remediation)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Official Merit Top Rankers Table */}
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <Award className="w-4 h-4 text-primary" />
                Class Merit Roster (Top {merit.topRankers.length} Rankers)
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Ranked using deterministic 4-tier priority: Pass Status &rarr; Final GPA &rarr; Total Marks &rarr; Roll.
              </CardDescription>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onPrint}
              className="h-8 text-xs font-semibold gap-1.5 px-3 border-border hover:bg-muted/60 shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-primary" />
              Print Merit Report
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs text-center">Rank</TableHead>
                  <TableHead className="w-20 font-bold text-xs">Roll</TableHead>
                  <TableHead className="font-bold text-xs">Student Name</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Section</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Total Marks</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Percentage</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">GPA</TableHead>
                  <TableHead className="w-20 font-bold text-xs text-center">Grade</TableHead>
                  <TableHead className="w-32 font-bold text-xs text-center">Distinction</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merit.topRankers.map((st) => {
                  const isTop3 = st.rank <= 3;
                  return (
                    <TableRow
                      key={st.id}
                      className={`hover:bg-muted/40 ${
                        st.rank === 1
                          ? "bg-amber-50/20 dark:bg-amber-950/10 font-semibold"
                          : ""
                      }`}
                    >
                      <TableCell className="text-center font-mono font-bold text-xs">
                        <span
                          className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                            st.rank === 1
                              ? "bg-amber-500 text-white"
                              : st.rank === 2
                              ? "bg-slate-400 text-white"
                              : st.rank === 3
                              ? "bg-amber-700 text-white"
                              : "text-muted-foreground"
                          }`}
                        >
                          {st.rank}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono font-bold text-xs text-foreground">{st.roll}</TableCell>
                      <TableCell className="font-semibold text-xs text-foreground">{st.name}</TableCell>
                      <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                      <TableCell className="text-center font-mono text-xs">
                        <span className="font-bold text-foreground">{st.totalMarks}</span>
                        <span className="text-muted-foreground text-[10px]"> / {st.totalFullMarks}</span>
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                        {st.percentage}%
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs text-foreground">
                        {st.gpa.toFixed(2)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className="font-bold text-xs px-2 py-0.5">
                          {st.grade}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        {st.isGoldenAplus ? (
                          <Badge className="bg-amber-600 text-white font-bold text-[9px] uppercase tracking-wider py-0.5 px-2">
                            Golden A+
                          </Badge>
                        ) : isTop3 ? (
                          <Badge variant="secondary" className="font-bold text-[9px] uppercase tracking-wider py-0.5 px-2">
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
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            Subject Champions (Highest Scorers by Subject)
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Students who achieved the highest numerical score in each examination subject.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="font-bold text-xs">Subject</TableHead>
                  <TableHead className="w-36 font-bold text-xs text-center">Highest Score</TableHead>
                  <TableHead className="font-bold text-xs">Subject Champion(s)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {merit.subjectChampions.map((c) => (
                  <TableRow key={c.subjectId} className="hover:bg-muted/40">
                    <TableCell className="font-semibold text-xs text-foreground">{c.subjectName}</TableCell>
                    <TableCell className="text-center font-mono font-bold text-xs text-foreground">
                      {c.highestMarks} / {c.fullMarks}
                    </TableCell>
                    <TableCell>
                      {c.topStudents.length > 0 ? (
                        <div className="text-xs space-y-1">
                          {c.topStudents.map((st) => (
                            <div key={st.id} className="text-foreground">
                              <span className="font-bold text-foreground">{st.name}</span>{" "}
                              <span className="text-muted-foreground font-mono font-medium">
                                (Roll {st.roll}{st.sectionName ? `, Sec ${st.sectionName}` : ""})
                              </span>
                              <span className="text-muted-foreground mx-1.5">&mdash;</span>
                              <span className="font-mono font-bold text-foreground">{st.marksObtained} Marks</span>{" "}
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

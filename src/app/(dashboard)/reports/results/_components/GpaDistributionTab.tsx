"use client";

import { useState } from "react";
import {
  BarChart3,
  Award,
  Users,
  CheckCircle2,
  Printer,
  Sparkles,
  Search,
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import type { GpaDistributionAnalytics, GradeDistributionTier } from "@/features/reports/analytics/results-analytics-engine";

interface GpaDistributionTabProps {
  distribution: GpaDistributionAnalytics;
  onPrint: () => void;
}

export function GpaDistributionTab({ distribution, onPrint }: GpaDistributionTabProps) {
  const [selectedTier, setSelectedTier] = useState<GradeDistributionTier | null>(null);
  const [tierSearchQuery, setTierSearchQuery] = useState("");

  const filteredStudents = selectedTier
    ? selectedTier.students.filter(
        (s) =>
          s.name.toLowerCase().includes(tierSearchQuery.toLowerCase()) ||
          s.roll.toLowerCase().includes(tierSearchQuery.toLowerCase()) ||
          s.sectionName.toLowerCase().includes(tierSearchQuery.toLowerCase())
      )
    : [];

  return (
    <div className="space-y-6">
      {/* Top Statistical Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Mean (Average) GPA
              </span>
              <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-foreground">
                {distribution.meanGpa.toFixed(2)}
              </span>
              <span className="text-xs text-muted-foreground">/ 5.00</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Median: <strong className="text-foreground">{distribution.medianGpa.toFixed(2)}</strong> &nbsp;|&nbsp; Std Dev: <strong className="text-foreground">&plusmn;{distribution.standardDeviationGpa.toFixed(2)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Quality Pass Rate
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {distribution.qualityPassRate}%
              </span>
              <Badge variant="secondary" className="font-semibold text-[11px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                {distribution.qualityPassCount} Candidates
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Candidates achieving Grade A+, A, or A-
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Overall Pass Rate
              </span>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-blue-600 dark:text-blue-400">
                {distribution.overallPassRate}%
              </span>
              <Badge variant="outline" className="font-semibold text-[11px] border-blue-200 text-blue-800 dark:text-blue-300">
                {distribution.overallPassCount} / {distribution.totalAssessed}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Passing students across grades A+ through D
            </p>
          </CardContent>
        </Card>

        <Card className="border-border shadow-xs">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Golden A+ Distinction
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {distribution.goldenAplusCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Mandatory A+ in every subject without optional boost
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Grade Tier Distribution Table with Visual Progress */}
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary" />
                Grade Distribution & Bell-Curve Cohort Analysis
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Distribution of grades across all {distribution.totalAssessed} assessed examination candidates.
              </CardDescription>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={onPrint}
              className="h-8 text-xs font-semibold gap-1.5 px-3 border-border hover:bg-muted/60 shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-primary" />
              Print Report
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs">Grade</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Grade Point</TableHead>
                  <TableHead className="font-bold text-xs">Descriptor & Range</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Candidates</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Share</TableHead>
                  <TableHead className="w-44 font-bold text-xs">Cohort Spread</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-right pr-4">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distribution.tiers.map((tier) => {
                  const isFail = tier.grade === "F";
                  const isHigh = ["A+", "A"].includes(tier.grade);
                  return (
                    <TableRow key={tier.grade} className="hover:bg-muted/40 transition-colors">
                      <TableCell className="font-bold">
                        <Badge
                          variant={isFail ? "destructive" : isHigh ? "default" : "secondary"}
                          className="font-bold text-xs px-2 py-0.5"
                        >
                          {tier.grade}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs">
                        {tier.gradePoint.toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{tier.label}</div>
                        <div className="text-[11px] text-muted-foreground">&ge; {tier.minPercentage}% marks</div>
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs text-foreground">
                        {tier.count}
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs">
                        {tier.percentage}%
                      </TableCell>
                      <TableCell>
                        <div className="w-full bg-muted/80 rounded-full h-2.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isFail
                                ? "bg-rose-500"
                                : isHigh
                                ? "bg-emerald-500"
                                : "bg-primary"
                            }`}
                            style={{ width: `${Math.min(100, Math.max(tier.percentage, tier.count > 0 ? 3 : 0))}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={tier.count === 0}
                          onClick={() => {
                            setSelectedTier(tier);
                            setTierSearchQuery("");
                          }}
                          className="h-7 text-xs font-semibold px-2 hover:bg-muted"
                        >
                          Inspect ({tier.count})
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Golden A+ Honor Roll Section */}
      {distribution.goldenAplusStudents.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-900/60 bg-amber-50/20 dark:bg-amber-950/10 shadow-xs overflow-hidden">
          <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-amber-200/60 dark:border-amber-900/40">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-sm font-bold text-amber-950 dark:text-amber-200">
                    Golden A+ Honor Roll ({distribution.goldenAplusStudents.length} Students)
                  </CardTitle>
                  <CardDescription className="text-xs text-amber-800/80 dark:text-amber-400/80">
                    Achieved A+ in all mandatory subjects independently, without depending on 4th optional subject points.
                  </CardDescription>
                </div>
              </div>
              <Badge className="bg-amber-600 text-white font-bold text-[10px] uppercase tracking-wider">
                Excellence Honor
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-amber-100/40 dark:bg-amber-950/30">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs">#</TableHead>
                  <TableHead className="w-24 font-bold text-xs">Roll</TableHead>
                  <TableHead className="font-bold text-xs">Student Name</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Section</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Total Marks</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Percentage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distribution.goldenAplusStudents.map((st, idx) => (
                  <TableRow key={st.id} className="hover:bg-amber-100/30 dark:hover:bg-amber-950/20">
                    <TableCell className="font-mono font-bold text-xs text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="font-mono font-bold text-xs text-foreground">{st.roll}</TableCell>
                    <TableCell className="font-semibold text-xs text-foreground">{st.name}</TableCell>
                    <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                    <TableCell className="text-center font-mono font-bold text-xs">{st.totalMarks}</TableCell>
                    <TableCell className="text-center font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                      {st.percentage}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Grade Tier Inspection Dialog */}
      <Dialog open={Boolean(selectedTier)} onOpenChange={(open) => !open && setSelectedTier(null)}>
        <DialogContent className="max-w-4xl lg:max-w-5xl max-h-[85vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-4 sm:p-5 border-b border-border bg-muted/20">
            <div className="flex items-center justify-between pr-8">
              <div>
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  <Badge variant="outline" className="font-bold text-xs">
                    Grade {selectedTier?.grade}
                  </Badge>
                  <span>Student Roster ({selectedTier?.count} Students)</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-1">
                  Candidates achieving {selectedTier?.label} ({selectedTier?.percentage}% of cohort).
                </DialogDescription>
              </div>
            </div>

            <div className="relative mt-3">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="Search by student name, roll, or section..."
                value={tierSearchQuery}
                onChange={(e) => setTierSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>
          </DialogHeader>

          <div className="overflow-y-auto flex-1 p-0">
            <Table>
              <TableHeader className="bg-muted/40 sticky top-0">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                  <TableHead className="font-bold text-xs">Student Name</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Section</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">GPA</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Marks</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Percentage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStudents.length > 0 ? (
                  filteredStudents.map((st) => (
                    <TableRow key={st.id} className="hover:bg-muted/30">
                      <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                      <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                      <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs">{st.gpa.toFixed(2)}</TableCell>
                      <TableCell className="text-center font-mono text-xs">{st.totalMarks}</TableCell>
                      <TableCell className="text-center font-mono font-bold text-xs text-primary">
                        {st.percentage}%
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                      No students matching query.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { useDebounce } from "@/lib/hooks/use-debounce";
import {
  BarChart3,
  Award,
  Users,
  CheckCircle2,
  Printer,
  Search,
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
  const debouncedTierSearch = useDebounce(tierSearchQuery, 300);

  const filteredStudents = useMemo(() => {
    if (!selectedTier) return [];
    const q = debouncedTierSearch.trim().toLowerCase();
    if (!q) return selectedTier.students;
    return selectedTier.students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.roll.toLowerCase().includes(q) ||
        s.sectionName.toLowerCase().includes(q)
    );
  }, [selectedTier, debouncedTierSearch]);

  return (
    <div className="space-y-6">
      {/* Top Statistical Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                Mean (Average) GPA
              </span>
              <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-foreground">
                {distribution.meanGpa.toFixed(2)}
              </span>
              <span className="text-xs text-muted-foreground">/ 5.00</span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Median: <strong className="text-foreground">{distribution.medianGpa.toFixed(2)}</strong> &nbsp;|&nbsp; Std Dev: <strong className="text-foreground">&plusmn;{distribution.standardDeviationGpa.toFixed(2)}</strong>
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                Quality Pass Rate
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--success-bg)] text-[var(--success-text)] flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--success-text)]">
                {distribution.qualityPassRate}%
              </span>
              <Badge variant="secondary" className="font-semibold text-[13px] bg-[var(--success-bg)] text-[var(--success-text)]">
                {distribution.qualityPassCount} {distribution.qualityPassCount === 1 ? "Candidate" : "Candidates"}
              </Badge>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Candidates achieving Grade A+, A, or A-
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                Overall Pass Rate
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--info-bg)] text-[var(--info-text)] flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--info-text)]">
                {distribution.overallPassRate}%
              </span>
              <Badge variant="outline" className="font-semibold text-[13px] border-[var(--info-border)] text-[var(--info-text)]">
                {distribution.overallPassCount} / {distribution.totalAssessed}
              </Badge>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Passing students across grades A+ through D
            </p>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">
                Golden A+ Distinction
              </span>
              <div className="w-7 h-7 rounded-lg bg-[var(--warning-bg)] text-[var(--warning-text)] flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="kpi-value text-2xl font-medium font-mono text-[var(--warning-text)]">
                {distribution.goldenAplusCount}
              </span>
              <span className="text-xs text-muted-foreground">
                {distribution.goldenAplusCount === 1 ? "Student" : "Students"}
              </span>
            </div>
            <p className="text-[13px] text-muted-foreground mt-1">
              Mandatory A+ in every subject without optional boost
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Grade Tier Distribution Table with Visual Progress */}
      <Card className="border-border overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-surface-sunken">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary" />
                Grade Distribution & Bell-Curve Cohort Analysis
              </CardTitle>
            </div>

            <Button variant="outline" size="sm" onClick={onPrint} className="h-8 gap-1.5 px-3 border-border hover:bg-surface-hover shrink-0" >
              <Printer className="w-3.5 h-3.5 text-primary" />
              Print Report
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-surface-sunken">
                <TableRow>
                  <TableHead className="w-16">Grade</TableHead>
                  <TableHead className="w-24 text-center">Grade Point</TableHead>
                  <TableHead>Descriptor & Range</TableHead>
                  <TableHead className="w-24 text-center">Candidates</TableHead>
                  <TableHead className="w-24 text-center">Share</TableHead>
                  <TableHead className="w-44">Cohort Spread</TableHead>
                  <TableHead className="w-28 text-right pr-4">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distribution.tiers.map((tier) => {
                  const isFail = tier.grade === "F";
                  const isHigh = ["A+", "A"].includes(tier.grade);
                  return (
                    <TableRow key={tier.grade} className="hover:bg-surface-hover transition-colors">
                      <TableCell className="font-semibold">
                        <Badge variant={isFail ?"destructive" : isHigh ?"default" :"secondary"} className="px-2 py-0.5" >
                          {tier.grade}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs">
                        {tier.gradePoint.toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium text-foreground">{tier.label}</div>
                        <div className="text-[13px] text-muted-foreground">&ge; {tier.minPercentage}% marks</div>
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs text-foreground">
                        {tier.count}
                      </TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs">
                        {tier.percentage}%
                      </TableCell>
                      <TableCell>
                        <div className="w-full bg-surface-sunken rounded-full h-2.5 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isFail
                                ?"bg-[var(--danger)]"
                                : isHigh
                                ?"bg-[var(--success)]"
                                : "bg-primary"
                            }`}
                            style={{ width: `${Math.min(100, Math.max(tier.percentage, tier.count > 0 ? 3 : 0))}%` }}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <Button variant="ghost" size="sm" disabled={tier.count === 0} onClick={() => {
 setSelectedTier(tier);
 setTierSearchQuery("");
 }}
 className="h-7 px-2 hover:bg-surface-hover"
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
        <Card className="border-[var(--warning-border)] bg-[var(--warning-bg)] overflow-hidden">
          <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-[var(--warning-border)]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-[var(--warning-bg)] text-[var(--warning-text)] flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-sm font-semibold text-[var(--warning-text)]">
                    Golden A+ Honor Roll ({distribution.goldenAplusStudents.length}{" "}
                    {distribution.goldenAplusStudents.length === 1 ? "Student" : "Students"})
                  </CardTitle>
                </div>
              </div>
              <Badge className="bg-[var(--warning)] text-primary-foreground text-[13px]">
                Excellence Honor
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader className="bg-[var(--warning-bg)]">
                <TableRow>
                  <TableHead className="w-16">#</TableHead>
                  <TableHead className="w-24">Roll</TableHead>
                  <TableHead>Student Name</TableHead>
                  <TableHead className="w-28 text-center">Section</TableHead>
                  <TableHead className="w-28 text-center">Total Marks</TableHead>
                  <TableHead className="w-28 text-center">Percentage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distribution.goldenAplusStudents.map((st, idx) => (
                  <TableRow key={st.id} className="hover:bg-[var(--warning-bg)]">
                    <TableCell className="font-mono font-semibold text-xs text-muted-foreground">{idx + 1}</TableCell>
                    <TableCell className="font-mono font-semibold text-xs text-foreground">{st.roll}</TableCell>
                    <TableCell className="font-semibold text-xs text-foreground">{st.name}</TableCell>
                    <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                    <TableCell className="text-center font-mono font-semibold text-xs">{st.totalMarks}</TableCell>
                    <TableCell className="text-center font-mono font-semibold text-xs text-[var(--success-text)]">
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
          <DialogHeader className="p-4 sm:p-5 border-b border-border bg-surface-sunken">
            <div className="flex items-center justify-between pr-8">
              <div>
                <DialogTitle className="text-base font-semibold flex items-center gap-2">
                  <Badge variant="outline">
                    Grade {selectedTier?.grade}
                  </Badge>
                  <span>
                    Student Roster ({selectedTier?.count}{" "}
                    {selectedTier?.count === 1 ? "Student" : "Students"})
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-1">
                  Candidates achieving {selectedTier?.label} ({selectedTier?.percentage}% of cohort).
                </DialogDescription>
              </div>
            </div>

            <div className="relative mt-3">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input placeholder="Search by student name, roll, or section..." value={tierSearchQuery} onChange={(e) => setTierSearchQuery(e.target.value)}
 className="pl-8 h-8"
 />
            </div>
          </DialogHeader>

          <div className="overflow-y-auto flex-1 p-0">
            <Table>
              <TableHeader className="bg-surface-sunken sticky top-0">
                <TableRow>
                  <TableHead className="w-16">Roll</TableHead>
                  <TableHead>Student Name</TableHead>
                  <TableHead className="w-24 text-center">Section</TableHead>
                  <TableHead className="w-24 text-center">GPA</TableHead>
                  <TableHead className="w-24 text-center">Marks</TableHead>
                  <TableHead className="w-24 text-center">Percentage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredStudents.length > 0 ? (
                  filteredStudents.map((st) => (
                    <TableRow key={st.id} className="hover:bg-surface-hover">
                      <TableCell className="font-mono font-semibold text-xs">{st.roll}</TableCell>
                      <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                      <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs">{st.gpa.toFixed(2)}</TableCell>
                      <TableCell className="text-center font-mono text-xs">{st.totalMarks}</TableCell>
                      <TableCell className="text-center font-mono font-semibold text-xs text-primary">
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

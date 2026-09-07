"use client";

import { useState, useMemo } from "react";
import {
  TrendingUp,
  TrendingDown,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Users,
  Search,
  RefreshCw,
  Minus,
  Printer,
  ArrowUpDown,
  LayoutList,
  Columns2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Exam } from "@/lib/database.types";
import type { LongitudinalGrowthAnalytics } from "@/features/reports/analytics/results-analytics-engine";

interface LongitudinalGrowthTabProps {
  availableExams: Exam[];
  selectedExamId: string;
  comparativeExamId: string;
  onSelectComparativeExam: (examId: string) => void;
  growth: LongitudinalGrowthAnalytics | null;
  loading: boolean;
  onCompute: () => void;
  onPrint?: () => void;
}

export function LongitudinalGrowthTab({
  availableExams,
  selectedExamId,
  comparativeExamId,
  onSelectComparativeExam,
  growth,
  loading,
  onCompute,
  onPrint,
}: LongitudinalGrowthTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterTrajectory, setFilterTrajectory] = useState<"all" | "improved" | "declined" | "unchanged">("all");
  const [sortBy, setSortBy] = useState<"roll" | "delta_desc" | "delta_asc" | "name">("roll");
  const [viewMode, setViewMode] = useState<"roster" | "split">("roster");

  const activeExam = availableExams.find((e) => e.id === selectedExamId);
  const activeExamName = activeExam?.name || "Active Exam";

  // Filter and sort all students
  const filteredStudents = useMemo(() => {
    if (!growth) return [];

    let list = growth.allStudents || [];

    if (filterTrajectory === "improved") {
      list = list.filter((s) => s.trajectory === "IMPROVED");
    } else if (filterTrajectory === "declined") {
      list = list.filter((s) => s.trajectory === "DECLINED");
    } else if (filterTrajectory === "unchanged") {
      list = list.filter((s) => s.trajectory === "UNCHANGED");
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.roll.toLowerCase().includes(q) ||
          s.sectionName.toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      if (sortBy === "delta_desc") {
        return b.gpaDelta - a.gpaDelta || b.marksDelta - a.marksDelta;
      }
      if (sortBy === "delta_asc") {
        return a.gpaDelta - b.gpaDelta || a.marksDelta - b.marksDelta;
      }
      if (sortBy === "name") {
        return a.name.localeCompare(b.name);
      }
      // Default: numerical roll ascending
      const na = parseInt(a.roll, 10);
      const nb = parseInt(b.roll, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.roll.localeCompare(b.roll, undefined, { numeric: true });
    });
  }, [growth, filterTrajectory, searchQuery, sortBy]);

  // For split view
  const filteredProgressors = useMemo(() => {
    return (growth?.progressors || []).filter(
      (s) =>
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.roll.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.sectionName.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [growth?.progressors, searchQuery]);

  const filteredRegressors = useMemo(() => {
    return (growth?.regressors || []).filter(
      (s) =>
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.roll.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.sectionName.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [growth?.regressors, searchQuery]);

  const totalCount = growth?.allStudents?.length || 0;

  return (
    <div className="space-y-6">
      {/* Comparative Selection Bar */}
      <div className="p-4 rounded-xl bg-card border border-border shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary" />
              Term-over-Term Longitudinal Growth Tracker
            </h4>
            <p className="text-xs text-muted-foreground">
              Compare current examination cohort results against an earlier or subsequent term to analyze individual student progress.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground shrink-0">
              <span>Active:</span>
              <Badge variant="secondary" className="text-xs font-semibold px-2 py-0.5 border border-border">
                {activeExamName}
              </Badge>
              <span>vs</span>
            </div>

            <Select value={comparativeExamId} onValueChange={onSelectComparativeExam}>
              <SelectTrigger className="w-60 h-8 text-xs bg-background">
                <SelectValue placeholder="Select comparative exam" />
              </SelectTrigger>
              <SelectContent>
                {availableExams.map((e) => {
                  const isActive = e.id === selectedExamId;
                  return (
                    <SelectItem
                      key={e.id}
                      value={e.id}
                      disabled={isActive}
                      className={isActive ? "opacity-60 cursor-not-allowed font-medium text-muted-foreground" : ""}
                    >
                      {e.name} {isActive ? "(Current Exam - Active)" : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            <Button
              variant="default"
              size="sm"
              disabled={!comparativeExamId || loading}
              onClick={onCompute}
              className="h-8 text-xs font-semibold gap-1.5 px-3 shadow-xs shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Comparing..." : "Compute Trajectory"}
            </Button>
          </div>
        </div>
      </div>

      {!growth && !loading && (
        <div className="rounded-xl border border-dashed border-border p-12 text-center bg-card/40">
          <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3 mx-auto">
            <TrendingUp className="w-6 h-6" />
          </div>
          <h3 className="font-bold text-base text-foreground mb-1">
            Ready for Longitudinal Comparison
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
            Select an examination term to compare with the active exam session above, then click &quot;Compute Trajectory&quot; to inspect student growth and regression trends.
          </p>
        </div>
      )}

      {growth && (
        <>
          {/* Summary KPI Cards (Clickable filters) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card
              className={`border-border shadow-xs cursor-pointer transition-all hover:border-primary/50 ${
                filterTrajectory === "all" ? "ring-2 ring-primary/20 bg-primary/5" : ""
              }`}
              onClick={() => setFilterTrajectory("all")}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Average GPA Delta
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                    <TrendingUp className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-bold font-mono ${
                      growth.averageGpaDelta >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {growth.averageGpaDelta >= 0 ? `+${growth.averageGpaDelta.toFixed(2)}` : growth.averageGpaDelta.toFixed(2)}
                  </span>
                  <span className="text-xs text-muted-foreground">GPA points</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {growth.baselineExamName && growth.comparativeExamName
                    ? `${growth.baselineExamName} ➔ ${growth.comparativeExamName}`
                    : "Net cohort movement across exams"}
                </p>
              </CardContent>
            </Card>

            <Card
              className={`border-border shadow-xs cursor-pointer transition-all hover:border-emerald-500/50 ${
                filterTrajectory === "improved" ? "ring-2 ring-emerald-500/20 bg-emerald-50/10 dark:bg-emerald-950/20" : ""
              }`}
              onClick={() => setFilterTrajectory(filterTrajectory === "improved" ? "all" : "improved")}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Improved Students
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    {growth.improvedCount}
                  </span>
                  <span className="text-xs text-muted-foreground">of {totalCount}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Demonstrated upward GPA or mark trajectory
                </p>
              </CardContent>
            </Card>

            <Card
              className={`border-border shadow-xs cursor-pointer transition-all hover:border-rose-500/50 ${
                filterTrajectory === "declined" ? "ring-2 ring-rose-500/20 bg-rose-50/10 dark:bg-rose-950/20" : ""
              }`}
              onClick={() => setFilterTrajectory(filterTrajectory === "declined" ? "all" : "declined")}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                    Performance Alerts / Drops
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                    <TrendingDown className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
                    {growth.declinedCount}
                  </span>
                  <span className="text-xs text-muted-foreground">of {totalCount}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Experienced GPA decline; counseling flagged
                </p>
              </CardContent>
            </Card>

            <Card
              className={`border-border shadow-xs cursor-pointer transition-all hover:border-muted-foreground/50 ${
                filterTrajectory === "unchanged" ? "ring-2 ring-muted-foreground/20 bg-muted/30" : ""
              }`}
              onClick={() => setFilterTrajectory(filterTrajectory === "unchanged" ? "all" : "unchanged")}
            >
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Unchanged / Stable
                  </span>
                  <div className="w-7 h-7 rounded-lg bg-muted text-muted-foreground flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-mono text-foreground">
                    {growth.unchangedCount}
                  </span>
                  <span className="text-xs text-muted-foreground">of {totalCount}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Consistent performance across examination terms
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Filter, Search & View Controls Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 flex-wrap">
            {/* Trajectory Category Pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                variant={filterTrajectory === "all" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilterTrajectory("all")}
                className="h-8 text-xs font-semibold px-3"
              >
                All Students ({totalCount})
              </Button>
              <Button
                variant={filterTrajectory === "improved" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilterTrajectory("improved")}
                className={`h-8 text-xs font-semibold px-3 ${
                  filterTrajectory === "improved"
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                }`}
              >
                Improved ({growth.improvedCount})
              </Button>
              <Button
                variant={filterTrajectory === "declined" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilterTrajectory("declined")}
                className={`h-8 text-xs font-semibold px-3 ${
                  filterTrajectory === "declined"
                    ? "bg-rose-600 hover:bg-rose-700 text-white"
                    : "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                }`}
              >
                Declined ({growth.declinedCount})
              </Button>
              <Button
                variant={filterTrajectory === "unchanged" ? "default" : "outline"}
                size="sm"
                onClick={() => setFilterTrajectory("unchanged")}
                className="h-8 text-xs font-semibold px-3"
              >
                Stable ({growth.unchangedCount})
              </Button>
            </div>

            {/* Search, Sort, View Toggle & Print */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              {/* Search Bar */}
              <div className="relative w-full sm:w-52">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search student or roll..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>

              {/* Sort Dropdown */}
              <Select value={sortBy} onValueChange={(val) => setSortBy(val as typeof sortBy)}>
                <SelectTrigger className="w-44 h-8 text-xs bg-background shrink-0">
                  <ArrowUpDown className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="roll">Roll Ascending (1 ➔ 100)</SelectItem>
                  <SelectItem value="delta_desc">Highest Growth (Delta &darr;)</SelectItem>
                  <SelectItem value="delta_asc">Steepest Decline (Delta &uarr;)</SelectItem>
                  <SelectItem value="name">Student Name (A ➔ Z)</SelectItem>
                </SelectContent>
              </Select>

              {/* View Switcher */}
              <div className="flex items-center rounded-lg border border-border bg-muted/40 p-0.5 shrink-0">
                <Button
                  variant={viewMode === "roster" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("roster")}
                  className="h-7 px-2.5 text-xs font-semibold gap-1"
                  title="Full Cohort Roster (Sorted by Roll)"
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Roster</span>
                </Button>
                <Button
                  variant={viewMode === "split" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("split")}
                  className="h-7 px-2.5 text-xs font-semibold gap-1"
                  title="Highlights Split View"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Highlights</span>
                </Button>
              </div>

              {/* Print Button */}
              {onPrint && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onPrint}
                  className="h-8 text-xs font-semibold gap-1.5 px-3 bg-background hover:bg-muted shadow-xs shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Print</span>
                </Button>
              )}
            </div>
          </div>

          {/* VIEW MODE 1: UNIFIED COHORT PROGRESS ROSTER (SORTED BY ROLL) */}
          {viewMode === "roster" && (
            <Card className="border-border shadow-xs overflow-hidden">
              <CardHeader className="py-3 px-4 border-b border-border bg-muted/20">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                      <Users className="w-4 h-4 text-primary" />
                      Cohort Longitudinal Progress Roster ({filteredStudents.length})
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground mt-0.5">
                      All students sorted numerically by Roll showing performance change from {growth.baselineExamName || "Baseline"} to {growth.comparativeExamName || "Current"}.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                    <span>Trajectory:</span>
                    <Badge variant="outline" className="font-mono text-xs font-semibold bg-background">
                      {growth.baselineExamName || "Baseline"} ➔ {growth.comparativeExamName || "Current"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader className="bg-muted/30">
                    <TableRow>
                      <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                      <TableHead className="font-bold text-xs">Student Name</TableHead>
                      <TableHead className="w-20 font-bold text-xs text-center">Sec</TableHead>
                      <TableHead className="w-36 font-bold text-xs text-center">
                        {growth.baselineExamName && growth.comparativeExamName
                          ? `${growth.baselineExamName} ➔ ${growth.comparativeExamName} (GPA)`
                          : "GPA Trajectory"}
                      </TableHead>
                      <TableHead className="w-24 font-bold text-xs text-center">GPA Delta</TableHead>
                      <TableHead className="w-36 font-bold text-xs text-center">
                        {growth.baselineExamName && growth.comparativeExamName
                          ? `${growth.baselineExamName} ➔ ${growth.comparativeExamName} (Marks)`
                          : "Marks Trajectory"}
                      </TableHead>
                      <TableHead className="w-24 font-bold text-xs text-center">Marks Delta</TableHead>
                      <TableHead className="w-28 font-bold text-xs text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.length > 0 ? (
                      filteredStudents.map((st) => (
                        <TableRow key={st.studentId} className="hover:bg-muted/40">
                          <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                          <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                          <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                          <TableCell className="text-center font-mono text-xs">
                            <span className="text-muted-foreground">{st.baselineGpa.toFixed(2)}</span>
                            <ArrowRight className="inline w-3 h-3 mx-1 text-muted-foreground" />
                            <span className="font-bold text-foreground">{st.comparativeGpa.toFixed(2)}</span>
                          </TableCell>
                          <TableCell className="text-center font-mono font-bold text-xs">
                            {st.gpaDelta > 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">+{st.gpaDelta.toFixed(2)}</span>
                            ) : st.gpaDelta < 0 ? (
                              <span className="text-rose-600 dark:text-rose-400">{st.gpaDelta.toFixed(2)}</span>
                            ) : (
                              <span className="text-muted-foreground">0.00</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center font-mono text-xs">
                            <span className="text-muted-foreground">{st.baselineMarks}</span>
                            <ArrowRight className="inline w-3 h-3 mx-1 text-muted-foreground" />
                            <span className="font-medium text-foreground">{st.comparativeMarks}</span>
                          </TableCell>
                          <TableCell className="text-center font-mono font-semibold text-xs">
                            {st.marksDelta > 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">+{st.marksDelta}</span>
                            ) : st.marksDelta < 0 ? (
                              <span className="text-rose-600 dark:text-rose-400">{st.marksDelta}</span>
                            ) : (
                              <span className="text-muted-foreground">0</span>
                            )}
                          </TableCell>
                          <TableCell className="text-center">
                            {st.trajectory === "IMPROVED" ? (
                              <Badge variant="outline" className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30">
                                <TrendingUp className="w-3 h-3 mr-1 inline" />
                                Improved
                              </Badge>
                            ) : st.trajectory === "DECLINED" ? (
                              <Badge variant="outline" className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30">
                                <TrendingDown className="w-3 h-3 mr-1 inline" />
                                Declined
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[11px] font-medium text-muted-foreground border-border bg-muted/40">
                                <Minus className="w-3 h-3 mr-1 inline" />
                                Stable
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-10 text-xs text-muted-foreground">
                          No student records found matching the active filter.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* VIEW MODE 2: SPLIT HIGHLIGHTS VIEW (TOP PROGRESSORS VS DROPS) */}
          {viewMode === "split" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Progressors Table */}
              <Card className="border-border shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border bg-emerald-50/20 dark:bg-emerald-950/10">
                  <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Top Progressors ({filteredProgressors.length})
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    Students with positive gains in GPA or overall marks.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-16 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth?.baselineExamName && growth?.comparativeExamName
                            ? `${growth.baselineExamName} ➔ ${growth.comparativeExamName}`
                            : "GPA Trajectory"}
                        </TableHead>
                        <TableHead className="w-20 font-bold text-xs text-center">Delta</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProgressors.length > 0 ? (
                        filteredProgressors.map((st) => (
                          <TableRow key={st.studentId} className="hover:bg-muted/40">
                            <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                            <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                            <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                            <TableCell className="text-center font-mono text-xs">
                              <span className="text-muted-foreground">{st.baselineGpa.toFixed(2)}</span>
                              <ArrowRight className="inline w-3 h-3 mx-1 text-muted-foreground" />
                              <span className="font-bold text-foreground">{st.comparativeGpa.toFixed(2)}</span>
                            </TableCell>
                            <TableCell className="text-center font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                              +{st.gpaDelta.toFixed(2)}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                            No progressors found.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* Performance Drops / Alert Table */}
              <Card className="border-border shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border bg-rose-50/20 dark:bg-rose-950/10">
                  <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                    <TrendingDown className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    Performance Drops & Alerts ({filteredRegressors.length})
                  </CardTitle>
                  <CardDescription className="text-xs text-muted-foreground">
                    Students with declining GPA requiring pastoral or parental consultation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-16 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth?.baselineExamName && growth?.comparativeExamName
                            ? `${growth.baselineExamName} ➔ ${growth.comparativeExamName}`
                            : "GPA Trajectory"}
                        </TableHead>
                        <TableHead className="w-20 font-bold text-xs text-center">Delta</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredRegressors.length > 0 ? (
                        filteredRegressors.map((st) => (
                          <TableRow key={st.studentId} className="hover:bg-muted/40">
                            <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                            <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                            <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                            <TableCell className="text-center font-mono text-xs">
                              <span className="text-muted-foreground">{st.baselineGpa.toFixed(2)}</span>
                              <ArrowRight className="inline w-3 h-3 mx-1 text-muted-foreground" />
                              <span className="font-bold text-foreground">{st.comparativeGpa.toFixed(2)}</span>
                            </TableCell>
                            <TableCell className="text-center font-mono font-bold text-xs text-rose-600 dark:text-rose-400">
                              {st.gpaDelta.toFixed(2)}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                            Zero performance drops recorded.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}

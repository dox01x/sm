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
  Target,
  ShieldAlert,
  ShieldCheck,
  AlertCircle,
  BookOpen,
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
import type {
  LongitudinalGrowthAnalytics,
  MarginalSubjectTransition,
  ChronicFailureTransition,
} from "@/features/reports/analytics/results-analytics-engine";

interface LongitudinalGrowthTabProps {
  availableExams: Exam[];
  selectedExamId: string;
  comparativeExamId: string;
  onSelectComparativeExam: (examId: string) => void;
  growth: LongitudinalGrowthAnalytics | null;
  loading: boolean;
  onCompute: () => void;
  onPrint?: (mode?: "roster" | "marginal" | "deteriorating") => void;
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
  const [viewMode, setViewMode] = useState<"roster" | "split" | "marginal" | "deteriorating">("roster");

  // Marginal pass tracker sub-filters
  const [marginalStatusFilter, setMarginalStatusFilter] = useState<"all" | "improved" | "retained" | "regressed">("all");
  const [marginalSubjectFilter, setMarginalSubjectFilter] = useState<string>("all");

  // Deteriorating failure tracker sub-filters
  const [chronicStatusFilter, setChronicStatusFilter] = useState<"deteriorated" | "improved_fail" | "recovered" | "all">("deteriorated");
  const [chronicSubjectFilter, setChronicSubjectFilter] = useState<string>("all");

  const activeExam = availableExams.find((e) => e.id === selectedExamId);
  const activeExamName = activeExam?.name || "Active Exam";
  const marginalAnalytics = growth?.marginalPassAnalytics;
  const chronicAnalytics = growth?.chronicFailureAnalytics;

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

    const sorted = [...list];
    if (sortBy === "roll") {
      sorted.sort((a, b) => {
        const na = parseInt(a.roll, 10);
        const nb = parseInt(b.roll, 10);
        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return a.roll.localeCompare(b.roll, undefined, { numeric: true });
      });
    } else if (sortBy === "delta_desc") {
      sorted.sort((a, b) => b.gpaDelta - a.gpaDelta);
    } else if (sortBy === "delta_asc") {
      sorted.sort((a, b) => a.gpaDelta - b.gpaDelta);
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    }

    return sorted;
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

  // Filter marginal pass transitions
  const marginalTransitions = marginalAnalytics?.transitions;
  const filteredMarginalTransitions = useMemo(() => {
    if (!marginalTransitions) return [];
    let list = marginalTransitions;

    if (marginalStatusFilter === "improved") {
      list = list.filter((t) => t.transitionStatus === "IMPROVED_SOLID");
    } else if (marginalStatusFilter === "retained") {
      list = list.filter((t) => t.transitionStatus === "RETAINED_MARGINAL");
    } else if (marginalStatusFilter === "regressed") {
      list = list.filter((t) => t.transitionStatus === "REGRESSED_FAIL");
    }

    if (marginalSubjectFilter && marginalSubjectFilter !== "all") {
      list = list.filter((t) => t.subjectId === marginalSubjectFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.roll.toLowerCase().includes(q) ||
          t.subjectName.toLowerCase().includes(q) ||
          t.sectionName.toLowerCase().includes(q)
      );
    }

    return list;
  }, [marginalTransitions, marginalStatusFilter, marginalSubjectFilter, searchQuery]);

  // Filter chronic/deteriorating failure transitions
  const chronicTransitions = chronicAnalytics?.transitions;
  const filteredChronicTransitions = useMemo(() => {
    if (!chronicTransitions) return [];
    let list = chronicTransitions;

    if (chronicStatusFilter === "deteriorated") {
      list = list.filter((t) => t.progressionStatus === "DETERIORATED_FAIL");
    } else if (chronicStatusFilter === "improved_fail") {
      list = list.filter((t) => t.progressionStatus === "IMPROVED_FAIL");
    } else if (chronicStatusFilter === "recovered") {
      list = list.filter((t) => t.progressionStatus === "RECOVERED_PASS");
    }

    if (chronicSubjectFilter && chronicSubjectFilter !== "all") {
      list = list.filter((t) => t.subjectId === chronicSubjectFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.roll.toLowerCase().includes(q) ||
          t.subjectName.toLowerCase().includes(q) ||
          t.sectionName.toLowerCase().includes(q)
      );
    }

    return list;
  }, [chronicTransitions, chronicStatusFilter, chronicSubjectFilter, searchQuery]);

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
                viewMode === "roster" && filterTrajectory === "all" ? "ring-2 ring-primary/20 bg-primary/5" : ""
              }`}
              onClick={() => {
                setViewMode("roster");
                setFilterTrajectory("all");
              }}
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
                viewMode === "roster" && filterTrajectory === "improved" ? "ring-2 ring-emerald-500/20 bg-emerald-50/10 dark:bg-emerald-950/20" : ""
              }`}
              onClick={() => {
                setViewMode("roster");
                setFilterTrajectory(filterTrajectory === "improved" ? "all" : "improved");
              }}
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
                viewMode === "roster" && filterTrajectory === "declined" ? "ring-2 ring-rose-500/20 bg-rose-50/10 dark:bg-rose-950/20" : ""
              }`}
              onClick={() => {
                setViewMode("roster");
                setFilterTrajectory(filterTrajectory === "declined" ? "all" : "declined");
              }}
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
                viewMode === "roster" && filterTrajectory === "unchanged" ? "ring-2 ring-muted-foreground/20 bg-muted/30" : ""
              }`}
              onClick={() => {
                setViewMode("roster");
                setFilterTrajectory(filterTrajectory === "unchanged" ? "all" : "unchanged");
              }}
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

          {/* Marginal-Pass Progression Highlight Banner */}
          {marginalAnalytics && (
            <div
              onClick={() => setViewMode("marginal")}
              className={`rounded-lg border p-4 cursor-pointer transition-all shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                viewMode === "marginal"
                  ? "border-amber-500 bg-amber-500/10 dark:bg-amber-950/30 ring-1 ring-amber-500/30"
                  : "border-amber-500/30 bg-amber-500/5 hover:border-amber-500/50 hover:bg-amber-500/10"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-semibold text-foreground">
                      Marginal-Pass Subject Trajectory ({marginalAnalytics.totalMarginalCases} Cases Identified in {growth.baselineExamName || "Baseline"})
                    </h4>
                    <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10 font-medium rounded-md">
                      Subject Transition Analytics
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <strong className="text-emerald-600 dark:text-emerald-400">{marginalAnalytics.improvedCount}</strong> improved to solid pass,{" "}
                    <strong className="text-amber-600 dark:text-amber-400">{marginalAnalytics.retainedCount}</strong> remained marginal, and{" "}
                    <strong className="text-rose-600 dark:text-rose-400">{marginalAnalytics.regressedCount}</strong> deteriorated to fail in {growth.comparativeExamName || "Target"}.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant={viewMode === "marginal" ? "default" : "outline"}
                  size="sm"
                  className={`h-8 text-xs font-semibold gap-1.5 rounded-md ${
                    viewMode === "marginal" ? "bg-amber-600 hover:bg-amber-700 text-white" : "border-amber-500/40 text-foreground"
                  }`}
                >
                  <span>{viewMode === "marginal" ? "Viewing Marginal Tracker" : "Inspect Marginal Transitions"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Chronic / Deteriorating Failures Highlight Banner */}
          {chronicAnalytics && chronicAnalytics.deterioratedCount > 0 && (
            <div
              onClick={() => setViewMode("deteriorating")}
              className={`rounded-lg border p-4 cursor-pointer transition-all shadow-none flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                viewMode === "deteriorating"
                  ? "border-rose-500 bg-rose-500/10 dark:bg-rose-950/30 ring-1 ring-rose-500/30"
                  : "border-rose-500/30 bg-rose-500/5 hover:border-rose-500/50 hover:bg-rose-500/10"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-md bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-bold text-foreground">
                      Deteriorating Subject Failures ({chronicAnalytics.deterioratedCount} Cases with Decreased Score in {growth.comparativeExamName || "Target"})
                    </h4>
                    <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-600 dark:text-rose-400 bg-rose-500/10 font-bold">
                      Urgent Remedial Focus
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Failed in {growth.baselineExamName || "Baseline"} and lost further marks in {growth.comparativeExamName || "Target"}. Immediate targeted remedial action plan required.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant={viewMode === "deteriorating" ? "default" : "outline"}
                  size="sm"
                  className={`h-8 text-xs font-semibold gap-1.5 ${
                    viewMode === "deteriorating" ? "bg-rose-600 hover:bg-rose-700 text-white" : "border-rose-500/40 text-foreground"
                  }`}
                >
                  <span>{viewMode === "deteriorating" ? "Viewing Deteriorating Failures" : "Inspect Deteriorating Failures"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* Filter, Search & View Controls Bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 flex-wrap">
            {/* Trajectory Category Pills / Sub-filter Pills */}
            {viewMode === "deteriorating" ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  variant={chronicStatusFilter === "deteriorated" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setChronicStatusFilter("deteriorated")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    chronicStatusFilter === "deteriorated"
                      ? "bg-rose-600 hover:bg-rose-700 text-white"
                      : "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  }`}
                >
                  Deteriorated Failures ({chronicAnalytics?.deterioratedCount || 0})
                </Button>
                <Button
                  variant={chronicStatusFilter === "improved_fail" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setChronicStatusFilter("improved_fail")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    chronicStatusFilter === "improved_fail"
                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                      : "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                  }`}
                >
                  Failed with Marks Gain ({chronicAnalytics?.improvedFailCount || 0})
                </Button>
                <Button
                  variant={chronicStatusFilter === "recovered" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setChronicStatusFilter("recovered")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    chronicStatusFilter === "recovered"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  }`}
                >
                  Recovered to Pass ({chronicAnalytics?.recoveredCount || 0})
                </Button>
                <Button
                  variant={chronicStatusFilter === "all" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setChronicStatusFilter("all")}
                  className="h-8 text-xs font-semibold px-3"
                >
                  All Baseline Failures ({chronicAnalytics?.totalBaselineFailures || 0})
                </Button>
              </div>
            ) : viewMode === "marginal" ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <Button
                  variant={marginalStatusFilter === "all" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMarginalStatusFilter("all")}
                  className="h-8 text-xs font-semibold px-3"
                >
                  All Marginal ({marginalAnalytics?.totalMarginalCases || 0})
                </Button>
                <Button
                  variant={marginalStatusFilter === "improved" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMarginalStatusFilter("improved")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    marginalStatusFilter === "improved"
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  }`}
                >
                  Solid Pass ({marginalAnalytics?.improvedCount || 0})
                </Button>
                <Button
                  variant={marginalStatusFilter === "retained" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMarginalStatusFilter("retained")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    marginalStatusFilter === "retained"
                      ? "bg-amber-600 hover:bg-amber-700 text-white"
                      : "text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                  }`}
                >
                  Still Marginal ({marginalAnalytics?.retainedCount || 0})
                </Button>
                <Button
                  variant={marginalStatusFilter === "regressed" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setMarginalStatusFilter("regressed")}
                  className={`h-8 text-xs font-semibold px-3 ${
                    marginalStatusFilter === "regressed"
                      ? "bg-rose-600 hover:bg-rose-700 text-white"
                      : "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  }`}
                >
                  Failed / Regressed ({marginalAnalytics?.regressedCount || 0})
                </Button>
              </div>
            ) : (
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
            )}

            {/* Search, Sort, View Toggle & Print */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              {/* Subject Filter (Marginal view) */}
              {viewMode === "marginal" && marginalAnalytics && (
                <Select value={marginalSubjectFilter} onValueChange={setMarginalSubjectFilter}>
                  <SelectTrigger className="w-40 h-8 text-xs bg-background shrink-0">
                    <BookOpen className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                    <SelectValue placeholder="All Subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Subjects ({marginalAnalytics.totalMarginalCases})</SelectItem>
                    {marginalAnalytics.subjectBreakdown.map((sb) => (
                      <SelectItem key={sb.subjectId} value={sb.subjectId}>
                        {sb.subjectName} ({sb.totalCases})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {/* Subject Filter (Deteriorating view) */}
              {viewMode === "deteriorating" && chronicAnalytics && (
                <Select value={chronicSubjectFilter} onValueChange={setChronicSubjectFilter}>
                  <SelectTrigger className="w-40 h-8 text-xs bg-background shrink-0">
                    <BookOpen className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                    <SelectValue placeholder="All Subjects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Subjects ({chronicAnalytics.totalBaselineFailures})</SelectItem>
                    {chronicAnalytics.subjectBreakdown.map((sb) => (
                      <SelectItem key={sb.subjectId} value={sb.subjectId}>
                        {sb.subjectName} ({sb.deterioratedCount} deteriorated)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {/* Search Bar */}
              <div className="relative w-full sm:w-48">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder={
                    viewMode === "deteriorating"
                      ? "Search student or subject..."
                      : viewMode === "marginal"
                      ? "Search student or subject..."
                      : "Search student or roll..."
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>

              {/* Sort Dropdown (For roster view) */}
              {viewMode === "roster" && (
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
              )}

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
                <Button
                  variant={viewMode === "marginal" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("marginal")}
                  className="h-7 px-2.5 text-xs font-semibold gap-1.5 relative"
                  title="Marginal-Pass Subject Trajectory Tracker"
                >
                  <Target className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden sm:inline">Marginal</span>
                  {marginalAnalytics && marginalAnalytics.totalMarginalCases > 0 && (
                    <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold">
                      {marginalAnalytics.totalMarginalCases}
                    </span>
                  )}
                </Button>
                <Button
                  variant={viewMode === "deteriorating" ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setViewMode("deteriorating")}
                  className="h-7 px-2.5 text-xs font-semibold gap-1.5 relative"
                  title="Persistent Deteriorating Failures Tracker"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                  <span className="hidden sm:inline">Deteriorating</span>
                  {chronicAnalytics && chronicAnalytics.deterioratedCount > 0 && (
                    <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold">
                      {chronicAnalytics.deterioratedCount}
                    </span>
                  )}
                </Button>
              </div>

              {/* Print Button */}
              {onPrint && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    onPrint(
                      viewMode === "deteriorating"
                        ? "deteriorating"
                        : viewMode === "marginal"
                        ? "marginal"
                        : "roster"
                    )
                  }
                  className="h-8 text-xs font-semibold gap-1.5 px-3 bg-background hover:bg-muted shadow-xs shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>
                    {viewMode === "deteriorating"
                      ? "Print Deteriorated"
                      : viewMode === "marginal"
                      ? "Print Marginal"
                      : "Print"}
                  </span>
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
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs font-mono font-bold">
                      Trajectory: {growth.baselineExamName || "Term 1"} ➔ {growth.comparativeExamName || "Term 2"}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow>
                      <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                      <TableHead className="font-bold text-xs">Student Name</TableHead>
                      <TableHead className="w-20 font-bold text-xs text-center">Sec</TableHead>
                      <TableHead className="w-44 font-bold text-xs text-center">
                        {growth.baselineExamName && growth.comparativeExamName
                          ? `${growth.baselineExamName.toUpperCase()} ➔ ${growth.comparativeExamName.toUpperCase()} (GPA)`
                          : "GPA Trajectory"}
                      </TableHead>
                      <TableHead className="w-24 font-bold text-xs text-center">GPA Delta</TableHead>
                      <TableHead className="w-44 font-bold text-xs text-center">
                        {growth.baselineExamName && growth.comparativeExamName
                          ? `${growth.baselineExamName.toUpperCase()} ➔ ${growth.comparativeExamName.toUpperCase()} (Marks)`
                          : "Marks Trajectory"}
                      </TableHead>
                      <TableHead className="w-24 font-bold text-xs text-center">Marks Delta</TableHead>
                      <TableHead className="w-28 font-bold text-xs text-center">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredStudents.length > 0 ? (
                      filteredStudents.map((st) => {
                        const isImproved = st.trajectory === "IMPROVED";
                        const isDeclined = st.trajectory === "DECLINED";

                        return (
                          <TableRow key={st.studentId} className="hover:bg-muted/40 transition-colors">
                            <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                            <TableCell className="font-semibold text-xs text-foreground">
                              {st.name}
                            </TableCell>
                            <TableCell className="text-center text-xs text-muted-foreground">
                              {st.sectionName}
                            </TableCell>

                            {/* GPA Movement */}
                            <TableCell className="text-center font-mono text-xs">
                              <span className="text-muted-foreground font-medium">{st.baselineGpa.toFixed(2)}</span>
                              <ArrowRight className="inline w-3 h-3 mx-1.5 text-muted-foreground" />
                              <span
                                className={`font-bold ${
                                  isImproved
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : isDeclined
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-foreground"
                                }`}
                              >
                                {st.comparativeGpa.toFixed(2)}
                              </span>
                            </TableCell>

                            {/* GPA Delta */}
                            <TableCell className="text-center font-mono font-bold text-xs">
                              <span
                                className={
                                  st.gpaDelta > 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : st.gpaDelta < 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-muted-foreground"
                                }
                              >
                                {st.gpaDelta > 0 ? `+${st.gpaDelta.toFixed(2)}` : st.gpaDelta.toFixed(2)}
                              </span>
                            </TableCell>

                            {/* Marks Movement */}
                            <TableCell className="text-center font-mono text-xs">
                              <span className="text-muted-foreground font-medium">{st.baselineMarks}</span>
                              <ArrowRight className="inline w-3 h-3 mx-1.5 text-muted-foreground" />
                              <span
                                className={`font-semibold ${
                                  st.marksDelta > 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : st.marksDelta < 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-foreground"
                                }`}
                              >
                                {st.comparativeMarks}
                              </span>
                            </TableCell>

                            {/* Marks Delta */}
                            <TableCell className="text-center font-mono font-semibold text-xs">
                              <span
                                className={
                                  st.marksDelta > 0
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : st.marksDelta < 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-muted-foreground"
                                }
                              >
                                {st.marksDelta > 0 ? `+${st.marksDelta}` : `${st.marksDelta}`}
                              </span>
                            </TableCell>

                            {/* Status Badge */}
                            <TableCell className="text-center">
                              {isImproved ? (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] font-semibold border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30 gap-1"
                                >
                                  <TrendingUp className="w-3 h-3" />
                                  Improved
                                </Badge>
                              ) : isDeclined ? (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] font-semibold border-rose-500/40 text-rose-700 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30 gap-1"
                                >
                                  <TrendingDown className="w-3 h-3" />
                                  Declined
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] font-semibold border-muted-foreground/30 text-muted-foreground bg-muted/40 gap-1"
                                >
                                  <Minus className="w-3 h-3" />
                                  Stable
                                </Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-10 text-xs text-muted-foreground">
                          No students found matching current filter criteria.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* VIEW MODE 2: SPLIT HIGHLIGHTS VIEW (SIDE-BY-SIDE PROGRESSORS & REGRESSORS) */}
          {viewMode === "split" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Progressors Table */}
              <Card className="border-emerald-500/30 shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 bg-emerald-50/30 dark:bg-emerald-950/20 border-b border-emerald-500/20">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                      <TrendingUp className="w-4 h-4" />
                      Improved Students ({filteredProgressors.length})
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-700 dark:text-emerald-400">
                      Upward Delta
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="w-14 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-16 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-32 font-bold text-xs text-center">
                          {growth.baselineExamName && growth.comparativeExamName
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
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {st.comparativeGpa.toFixed(2)}
                              </span>
                            </TableCell>
                            <TableCell className="text-center font-mono font-bold text-xs text-emerald-600 dark:text-emerald-400">
                              +{st.gpaDelta.toFixed(2)}
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-xs text-muted-foreground">
                            No students with positive trajectory under current filter.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>

              {/* Regressors Table */}
              <Card className="border-rose-500/30 shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 bg-rose-50/30 dark:bg-rose-950/20 border-b border-rose-500/20">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-xs sm:text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-2">
                      <TrendingDown className="w-4 h-4" />
                      Declined Students ({filteredRegressors.length})
                    </CardTitle>
                    <Badge variant="outline" className="text-[10px] border-rose-500/40 text-rose-700 dark:text-rose-400">
                      Negative Delta
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/30">
                      <TableRow>
                        <TableHead className="w-14 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-16 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-32 font-bold text-xs text-center">
                          {growth.baselineExamName && growth.comparativeExamName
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
                              <span className="font-bold text-rose-600 dark:text-rose-400">
                                {st.comparativeGpa.toFixed(2)}
                              </span>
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

          {/* VIEW MODE 3: MARGINAL-PASS SUBJECT TRAJECTORY TRACKER */}
          {viewMode === "marginal" && (
            <div className="space-y-4">
              {/* Marginal Pass Summary KPI Cards */}
              {marginalAnalytics && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card
                    className={`border-border shadow-xs cursor-pointer transition-all hover:border-amber-500/50 ${
                      marginalStatusFilter === "all" ? "ring-2 ring-amber-500/20 bg-amber-50/10 dark:bg-amber-950/20" : ""
                    }`}
                    onClick={() => setMarginalStatusFilter("all")}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                          Total Marginal Cases
                        </span>
                        <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                          <Target className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold font-mono text-foreground">
                          {marginalAnalytics.totalMarginalCases}
                        </span>
                        <span className="text-xs text-muted-foreground">subject cases</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Passed with &le; 5 marks or Grade D in {growth.baselineExamName || "Baseline"}
                      </p>
                    </CardContent>
                  </Card>

                  <Card
                    className={`border-border shadow-xs cursor-pointer transition-all hover:border-emerald-500/50 ${
                      marginalStatusFilter === "improved" ? "ring-2 ring-emerald-500/20 bg-emerald-50/10 dark:bg-emerald-950/20" : ""
                    }`}
                    onClick={() => setMarginalStatusFilter(marginalStatusFilter === "improved" ? "all" : "improved")}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                          Solid Pass (Improved)
                        </span>
                        <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                          {marginalAnalytics.improvedCount}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({marginalAnalytics.improvedPercentage}%)
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Promoted to Solid Pass (Grade C or higher)
                      </p>
                    </CardContent>
                  </Card>

                  <Card
                    className={`border-border shadow-xs cursor-pointer transition-all hover:border-amber-500/50 ${
                      marginalStatusFilter === "retained" ? "ring-2 ring-amber-500/20 bg-amber-50/10 dark:bg-amber-950/20" : ""
                    }`}
                    onClick={() => setMarginalStatusFilter(marginalStatusFilter === "retained" ? "all" : "retained")}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                          Still Marginal
                        </span>
                        <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                          <Minus className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                          {marginalAnalytics.retainedCount}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({marginalAnalytics.retainedPercentage}%)
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Remained in danger zone (&le; 5 marks above pass)
                      </p>
                    </CardContent>
                  </Card>

                  <Card
                    className={`border-border shadow-xs cursor-pointer transition-all hover:border-rose-500/50 ${
                      marginalStatusFilter === "regressed" ? "ring-2 ring-rose-500/20 bg-rose-50/10 dark:bg-rose-950/20" : ""
                    }`}
                    onClick={() => setMarginalStatusFilter(marginalStatusFilter === "regressed" ? "all" : "regressed")}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                          Failed / Regressed
                        </span>
                        <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                          <ShieldAlert className="w-4 h-4" />
                        </div>
                      </div>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
                          {marginalAnalytics.regressedCount}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({marginalAnalytics.regressedPercentage}%)
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-1">
                        Deteriorated into Grade F (Failed subject)
                      </p>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Detailed Marginal Progression Table */}
              <Card className="border-border shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border bg-muted/20">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                        <Target className="w-4 h-4 text-amber-500" />
                        Marginal-Pass Student Subject Progression Roster ({filteredMarginalTransitions.length} Records)
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground mt-0.5">
                        Students who passed with marginal marks in {growth.baselineExamName || "earlier term"} and their subsequent performance in {growth.comparativeExamName || "target term"}.
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs font-mono font-semibold border-border">
                        Threshold: &le; 5 Marks above Pass Mark or Grade D
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-20 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-44 font-bold text-xs">Subject</TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth.baselineExamName || "Base Exam"} Score
                        </TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth.comparativeExamName || "Target Exam"} Score
                        </TableHead>
                        <TableHead className="w-24 font-bold text-xs text-center">Marks Delta</TableHead>
                        <TableHead className="w-40 font-bold text-xs text-center">Transition Status</TableHead>
                        <TableHead className="w-48 font-bold text-xs">Intervention Guidance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMarginalTransitions.length > 0 ? (
                        filteredMarginalTransitions.map((t) => {
                          const isImproved = t.transitionStatus === "IMPROVED_SOLID";
                          const isRegressed = t.transitionStatus === "REGRESSED_FAIL";

                          return (
                            <TableRow key={`${t.studentId}-${t.subjectId}`} className="hover:bg-muted/40 transition-colors">
                              <TableCell className="font-mono font-bold text-xs">{t.roll}</TableCell>
                              <TableCell className="font-semibold text-xs text-foreground">
                                {t.name}
                              </TableCell>
                              <TableCell className="text-center text-xs text-muted-foreground">
                                {t.sectionName}
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-foreground">
                                {t.subjectName}
                                {t.isOptional && (
                                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">(Opt)</span>
                                )}
                              </TableCell>

                              {/* Baseline Exam Result */}
                              <TableCell className="text-center font-mono text-xs">
                                <div className="font-semibold text-foreground">
                                  {t.baselineMarks} <span className="text-muted-foreground font-normal">/ {t.fullMarks}</span>
                                </div>
                                <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                                  Grade {t.baselineGrade} (+{t.baselineDeltaFromPass})
                                </div>
                              </TableCell>

                              {/* Comparative Exam Result */}
                              <TableCell className="text-center font-mono text-xs">
                                <div className={`font-bold ${
                                  isImproved
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : isRegressed
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}>
                                  {t.comparativeMarks} <span className="text-muted-foreground font-normal">/ {t.fullMarks}</span>
                                </div>
                                <div className={`text-[10px] font-semibold ${
                                  isImproved
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : isRegressed
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-amber-600 dark:text-amber-400"
                                }`}>
                                  Grade {t.comparativeGrade} ({t.comparativeDeltaFromPass >= 0 ? `+${t.comparativeDeltaFromPass}` : t.comparativeDeltaFromPass})
                                </div>
                              </TableCell>

                              {/* Marks Delta */}
                              <TableCell className="text-center font-mono font-bold text-xs">
                                <span
                                  className={
                                    t.marksDelta > 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : t.marksDelta < 0
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-muted-foreground"
                                }
                                >
                                  {t.marksDelta > 0 ? `+${t.marksDelta}` : `${t.marksDelta}`}
                                </span>
                              </TableCell>

                              {/* Transition Status Badge */}
                              <TableCell className="text-center">
                                {isImproved ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] font-semibold border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30 gap-1"
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    Solid Pass (Improved)
                                  </Badge>
                                ) : isRegressed ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] font-semibold border-rose-500/40 text-rose-700 dark:text-rose-400 bg-rose-50/50 dark:bg-rose-950/30 gap-1"
                                  >
                                    <AlertTriangle className="w-3 h-3" />
                                    Failed (Regressed)
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[11px] font-semibold border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/30 gap-1"
                                  >
                                    <Minus className="w-3 h-3" />
                                    Still Marginal
                                  </Badge>
                                )}
                              </TableCell>

                              {/* Intervention Guidance */}
                              <TableCell className="text-xs">
                                {isRegressed ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 text-[11px]">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    Urgent Remedial Support
                                  </span>
                                ) : isImproved ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 text-[11px]">
                                    <ShieldCheck className="w-3 h-3 shrink-0" />
                                    Mastered / Pass Secured
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 text-[11px]">
                                    <Minus className="w-3 h-3 shrink-0" />
                                    Caution: Watchlist
                                  </span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center py-12 text-xs text-muted-foreground">
                            No marginal pass transitions recorded under current filter.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}

          {/* VIEW MODE 4: PERSISTENT DETERIORATING FAILURES TRACKER */}
          {viewMode === "deteriorating" && chronicAnalytics && (
            <div className="space-y-6">
              {/* 4 Summary KPI Cards for Deteriorating Failure Tracking */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card
                  className={`border-border shadow-xs cursor-pointer transition-all hover:border-rose-500/50 ${
                    chronicStatusFilter === "deteriorated" ? "ring-2 ring-rose-500/20 bg-rose-50/10 dark:bg-rose-950/20" : ""
                  }`}
                  onClick={() => setChronicStatusFilter(chronicStatusFilter === "deteriorated" ? "all" : "deteriorated")}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                        Deteriorated Failures
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
                        {chronicAnalytics.deterioratedCount}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({chronicAnalytics.deterioratedPercentage}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Failed in baseline & marks decreased in target
                    </p>
                  </CardContent>
                </Card>

                <Card
                  className={`border-border shadow-xs cursor-pointer transition-all hover:border-amber-500/50 ${
                    chronicStatusFilter === "improved_fail" ? "ring-2 ring-amber-500/20 bg-amber-50/10 dark:bg-amber-950/20" : ""
                  }`}
                  onClick={() => setChronicStatusFilter(chronicStatusFilter === "improved_fail" ? "all" : "improved_fail")}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                        Marks Gained (Still Fail)
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                        <TrendingUp className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                        {chronicAnalytics.improvedFailCount}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({chronicAnalytics.improvedFailPercentage}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Showed score progress but remained below pass mark
                    </p>
                  </CardContent>
                </Card>

                <Card
                  className={`border-border shadow-xs cursor-pointer transition-all hover:border-emerald-500/50 ${
                    chronicStatusFilter === "recovered" ? "ring-2 ring-emerald-500/20 bg-emerald-50/10 dark:bg-emerald-950/20" : ""
                  }`}
                  onClick={() => setChronicStatusFilter(chronicStatusFilter === "recovered" ? "all" : "recovered")}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                        Recovered to Pass
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                        {chronicAnalytics.recoveredCount}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        ({chronicAnalytics.recoveredPercentage}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Successfully crossed passing threshold in target term
                    </p>
                  </CardContent>
                </Card>

                <Card
                  className={`border-border shadow-xs cursor-pointer transition-all hover:border-muted-foreground/50 ${
                    chronicStatusFilter === "all" ? "ring-2 ring-muted-foreground/20 bg-muted/30" : ""
                  }`}
                  onClick={() => setChronicStatusFilter("all")}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        Total Baseline Failures
                      </span>
                      <div className="w-7 h-7 rounded-lg bg-muted text-muted-foreground flex items-center justify-center">
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-2xl font-bold font-mono text-foreground">
                        {chronicAnalytics.totalBaselineFailures}
                      </span>
                      <span className="text-xs text-muted-foreground">Total occurrences</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Subject-level failure volume in {growth.baselineExamName || "Baseline"}
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Detailed Deteriorating Failures Table */}
              <Card className="border-border shadow-xs overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border bg-muted/20">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-500" />
                        Persistent Failure Progression & Trajectory Roster ({filteredChronicTransitions.length} Records)
                      </CardTitle>
                      <CardDescription className="text-xs text-muted-foreground mt-0.5">
                        Students who failed in {growth.baselineExamName || "earlier term"} and their subsequent performance in {growth.comparativeExamName || "target term"}.
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs font-mono font-semibold border-border text-rose-600 dark:text-rose-400">
                        Filter: {chronicStatusFilter === "deteriorated" ? "Deteriorated (Score Dropped)" : chronicStatusFilter === "improved_fail" ? "Still Failed (Marks Gained)" : chronicStatusFilter === "recovered" ? "Recovered (Pass)" : "All Failures"}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow>
                        <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                        <TableHead className="font-bold text-xs">Student Name</TableHead>
                        <TableHead className="w-20 font-bold text-xs text-center">Sec</TableHead>
                        <TableHead className="w-44 font-bold text-xs">Subject</TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth.baselineExamName || "Base Exam"} Score
                        </TableHead>
                        <TableHead className="w-36 font-bold text-xs text-center">
                          {growth.comparativeExamName || "Target Exam"} Score
                        </TableHead>
                        <TableHead className="w-24 font-bold text-xs text-center">Marks Delta</TableHead>
                        <TableHead className="w-44 font-bold text-xs text-center">Progression Status</TableHead>
                        <TableHead className="w-52 font-bold text-xs">Remedial Action Guidance</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredChronicTransitions.length > 0 ? (
                        filteredChronicTransitions.map((t) => {
                          const isDeteriorated = t.progressionStatus === "DETERIORATED_FAIL";
                          const isRecovered = t.progressionStatus === "RECOVERED_PASS";

                          return (
                            <TableRow key={`${t.studentId}-${t.subjectId}`} className="hover:bg-muted/40 transition-colors">
                              <TableCell className="font-mono font-bold text-xs">{t.roll}</TableCell>
                              <TableCell className="font-semibold text-xs text-foreground">
                                {t.name}
                              </TableCell>
                              <TableCell className="text-center text-xs text-muted-foreground">
                                {t.sectionName}
                              </TableCell>
                              <TableCell className="text-xs font-semibold text-foreground">
                                {t.subjectName}
                                {t.isOptional && (
                                  <span className="ml-1 text-[10px] font-normal text-muted-foreground">(Opt)</span>
                                )}
                              </TableCell>

                              {/* Baseline Score */}
                              <TableCell className="text-center font-mono text-xs">
                                <div className="font-semibold text-rose-600 dark:text-rose-400">
                                  {t.baselineMarks} <span className="text-muted-foreground font-normal">/ {t.fullMarks}</span>
                                </div>
                                <Badge variant="outline" className="text-[10px] px-1 py-0 border-rose-500/30 text-rose-600 bg-rose-500/10 mt-0.5">
                                  Grade {t.baselineGrade}
                                </Badge>
                              </TableCell>

                              {/* Target Score */}
                              <TableCell className="text-center font-mono text-xs">
                                <div className={`font-bold ${isRecovered ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                                  {t.comparativeMarks} <span className="text-muted-foreground font-normal">/ {t.fullMarks}</span>
                                </div>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] px-1 py-0 mt-0.5 ${
                                    isRecovered
                                      ? "border-emerald-500/30 text-emerald-600 bg-emerald-500/10"
                                      : "border-rose-500/30 text-rose-600 bg-rose-500/10"
                                  }`}
                                >
                                  Grade {t.comparativeGrade}
                                </Badge>
                              </TableCell>

                              {/* Marks Delta */}
                              <TableCell className="text-center font-mono font-bold text-xs">
                                <span
                                  className={
                                    t.marksDelta > 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : t.marksDelta < 0
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-muted-foreground"
                                  }
                                >
                                  {t.marksDelta > 0 ? `+${t.marksDelta}` : `${t.marksDelta}`}
                                </span>
                              </TableCell>

                              {/* Progression Status Badge */}
                              <TableCell className="text-center">
                                {isDeteriorated ? (
                                  <Badge variant="destructive" className="text-[11px] font-bold px-2 py-0.5 shadow-xs">
                                    Still Failed (Score Dropped)
                                  </Badge>
                                ) : isRecovered ? (
                                  <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-2 py-0.5 shadow-xs">
                                    Recovered (Pass Secured)
                                  </Badge>
                                ) : (
                                  <Badge className="bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold px-2 py-0.5 shadow-xs">
                                    Failed (Marks Gained)
                                  </Badge>
                                )}
                              </TableCell>

                              {/* Remedial Guidance */}
                              <TableCell className="text-xs">
                                {isDeteriorated ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 text-[11px]">
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    Critical: Urgent Remedial Support
                                  </span>
                                ) : isRecovered ? (
                                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400 text-[11px]">
                                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                    Pass Secured / Exit Remedial
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 text-[11px]">
                                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                                    Progressing / Retain Coaching
                                  </span>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={9} className="text-center py-12 text-xs text-muted-foreground">
                            No records found under current filter.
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

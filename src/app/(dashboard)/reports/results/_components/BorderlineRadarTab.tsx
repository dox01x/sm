"use client";

import { useState, useMemo } from "react";
import {
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Target,
  BookOpen,
  Printer,
  Search,
  Users,
  Sparkles,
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
import type { BorderlineRadarAnalytics } from "@/features/reports/analytics/results-analytics-engine";

interface BorderlineRadarTabProps {
  radar: BorderlineRadarAnalytics;
  onPrintRemedial: (
    subjectFilter: string | null,
    typeFilter: "all" | "marginal_pass" | "near_fail"
  ) => void;
}

export function BorderlineRadarTab({ radar, onPrintRemedial }: BorderlineRadarTabProps) {
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "marginal_pass" | "near_fail">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [riskTierFilter, setRiskTierFilter] = useState<"all" | "HIGH" | "MODERATE" | "STABLE" | "HIGH_ACHIEVER">("all");

  // Distinct subjects in borderline records
  const uniqueSubjects = useMemo(() => {
    const subs = new Set<string>();
    radar.borderlineRecords.forEach((r) => subs.add(r.subjectName));
    return Array.from(subs).sort();
  }, [radar.borderlineRecords]);

  // Filtered borderline records
  const filteredBorderline = useMemo(() => {
    return radar.borderlineRecords.filter((r) => {
      const matchSub = subjectFilter === "all" || r.subjectName === subjectFilter;
      const matchType = typeFilter === "all" || r.type === typeFilter;
      const matchQuery =
        !searchQuery ||
        r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.roll.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.subjectName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.sectionName.toLowerCase().includes(searchQuery.toLowerCase());
      return matchSub && matchType && matchQuery;
    });
  }, [radar.borderlineRecords, subjectFilter, typeFilter, searchQuery]);

  // Filtered at-risk students (sorted numerically by Roll ascending)
  const filteredAtRiskStudents = useMemo(() => {
    return radar.atRiskStudents
      .filter((s) => {
        const matchTier = riskTierFilter === "all" || s.riskTier === riskTierFilter;
        const matchQuery =
          !searchQuery ||
          s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.roll.toLowerCase().includes(searchQuery.toLowerCase()) ||
          s.sectionName.toLowerCase().includes(searchQuery.toLowerCase());
        return matchTier && matchQuery;
      })
      .sort((a, b) => {
        const na = parseInt(a.roll, 10);
        const nb = parseInt(b.roll, 10);
        if (!isNaN(na) && !isNaN(nb)) return na - nb;
        return a.roll.localeCompare(b.roll, undefined, { numeric: true });
      });
  }, [radar.atRiskStudents, riskTierFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* 4-Tier Risk Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card
          onClick={() => setRiskTierFilter(riskTierFilter === "HIGH" ? "all" : "HIGH")}
          className={`border-border shadow-xs cursor-pointer transition-all ${
            riskTierFilter === "HIGH" ? "ring-2 ring-rose-500 bg-rose-50/20 dark:bg-rose-950/20" : "hover:border-rose-300"
          }`}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-rose-700 dark:text-rose-400 uppercase tracking-wider">
                High Risk (Tier 1)
              </span>
              <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <AlertCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-rose-600 dark:text-rose-400">
                {radar.highRiskCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Failed in 2+ subjects or GPA &lt; 2.00
            </p>
          </CardContent>
        </Card>

        <Card
          onClick={() => setRiskTierFilter(riskTierFilter === "MODERATE" ? "all" : "MODERATE")}
          className={`border-border shadow-xs cursor-pointer transition-all ${
            riskTierFilter === "MODERATE" ? "ring-2 ring-amber-500 bg-amber-50/20 dark:bg-amber-950/20" : "hover:border-amber-300"
          }`}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                Moderate Risk (Tier 2)
              </span>
              <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {radar.moderateRiskCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Failed in 1 subject or 2+ borderline subjects
            </p>
          </CardContent>
        </Card>

        <Card
          onClick={() => setRiskTierFilter(riskTierFilter === "STABLE" ? "all" : "STABLE")}
          className={`border-border shadow-xs cursor-pointer transition-all ${
            riskTierFilter === "STABLE" ? "ring-2 ring-blue-500 bg-blue-50/20 dark:bg-blue-950/20" : "hover:border-blue-300"
          }`}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                Stable / Passing (Tier 3)
              </span>
              <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-blue-600 dark:text-blue-400">
                {radar.stableCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Consistent passing record (GPA 2.00 to 3.49)
            </p>
          </CardContent>
        </Card>

        <Card
          onClick={() => setRiskTierFilter(riskTierFilter === "HIGH_ACHIEVER" ? "all" : "HIGH_ACHIEVER")}
          className={`border-border shadow-xs cursor-pointer transition-all ${
            riskTierFilter === "HIGH_ACHIEVER" ? "ring-2 ring-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20" : "hover:border-emerald-300"
          }`}
        >
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                High Achievers (Tier 4)
              </span>
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {radar.highAchieverCount}
              </span>
              <span className="text-xs text-muted-foreground">Students</span>
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Passed with GPA 3.50+ and 0 borderline subjects
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Remedial Cohort Action Banner */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Target className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-bold text-foreground">
                Remedial Intervention & Coaching Batch Generator
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Isolate students within &plusmn;5 marks of the passing mark to prepare targeted revision batches before next semester.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
            <Select value={subjectFilter} onValueChange={setSubjectFilter}>
              <SelectTrigger className="w-48 h-8 text-xs bg-background">
                <SelectValue placeholder="Filter Subject" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Subjects ({uniqueSubjects.length})</SelectItem>
                {uniqueSubjects.map((sub) => (
                  <SelectItem key={sub} value={sub}>
                    {sub}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => onPrintRemedial(subjectFilter === "all" ? null : subjectFilter, typeFilter)}
              className="h-8 text-xs font-semibold gap-1.5 px-3 border-border hover:bg-muted/60 shrink-0"
            >
              <Printer className="w-3.5 h-3.5 text-primary" />
              {typeFilter === "near_fail"
                ? `Print Near-Fail Roster (${filteredBorderline.length})`
                : typeFilter === "marginal_pass"
                ? `Print Marginal-Pass Roster (${filteredBorderline.length})`
                : `Print Remedial Roster (${filteredBorderline.length})`}
            </Button>
          </div>
        </div>
      </div>

      {/* Marginal Pass & Near Fail Radar Table */}
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <Target className="w-4 h-4 text-primary" />
                Borderline Threshold Radar ({filteredBorderline.length} Incidents)
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Students who passed by &le; 5 marks (Marginal Pass) or failed by &le; 5 marks (Near Fail).
              </CardDescription>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center border border-border rounded-lg p-0.5 bg-muted/40">
                <button
                  type="button"
                  onClick={() => setTypeFilter("all")}
                  className={`h-7 text-xs font-semibold px-2.5 rounded-md transition-all ${
                    typeFilter === "all"
                      ? "bg-background text-foreground shadow-xs border border-border font-bold"
                      : "text-muted-foreground hover:text-foreground hover:bg-background/40"
                  }`}
                >
                  All ({radar.borderlineRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTypeFilter("near_fail")}
                  className={`h-7 text-xs font-semibold px-2.5 rounded-md transition-all ${
                    typeFilter === "near_fail"
                      ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800 shadow-xs font-bold"
                      : "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  }`}
                >
                  Near Fail ({radar.nearFailCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTypeFilter("marginal_pass")}
                  className={`h-7 text-xs font-semibold px-2.5 rounded-md transition-all ${
                    typeFilter === "marginal_pass"
                      ? "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-800 shadow-xs font-bold"
                      : "text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                  }`}
                >
                  Marginal Pass ({radar.marginalPassCount})
                </button>
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search student or roll..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => onPrintRemedial(subjectFilter === "all" ? null : subjectFilter, typeFilter)}
                className="h-8 text-xs font-semibold gap-1.5 px-2.5 border-border hover:bg-muted/60 shrink-0"
                title="Print current filtered list"
              >
                <Printer className="w-3.5 h-3.5 text-primary" />
                Print A4
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                  <TableHead className="font-bold text-xs">Student Name</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Section</TableHead>
                  <TableHead className="font-bold text-xs">Subject</TableHead>
                  <TableHead className="w-28 font-bold text-xs text-center">Marks / Full</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Pass Mark</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Delta</TableHead>
                  <TableHead className="w-32 font-bold text-xs text-center">Classification</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBorderline.length > 0 ? (
                  filteredBorderline.map((record, idx) => {
                    const isNearFail = record.type === "near_fail";
                    return (
                      <TableRow key={`${record.studentId}-${record.subjectId}-${idx}`} className="hover:bg-muted/40">
                        <TableCell className="font-mono font-bold text-xs">{record.roll}</TableCell>
                        <TableCell className="font-semibold text-xs">{record.name}</TableCell>
                        <TableCell className="text-center text-xs">{record.sectionName}</TableCell>
                        <TableCell>
                          <span className="text-xs font-medium text-foreground">{record.subjectName}</span>
                          {record.isOptional && (
                            <Badge variant="outline" className="ml-1.5 text-[9px] py-0 px-1 font-mono">
                              Optional
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold text-xs">
                          {record.marksObtained} / {record.fullMarks}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs text-muted-foreground">
                          {record.passMarks}
                        </TableCell>
                        <TableCell className="text-center font-mono font-bold text-xs">
                          <span
                            className={
                              isNearFail
                                ? "text-rose-600 dark:text-rose-400 font-bold"
                                : "text-amber-600 dark:text-amber-400 font-bold"
                            }
                          >
                            {record.deltaFromPass >= 0 ? `+${record.deltaFromPass}` : record.deltaFromPass}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant={isNearFail ? "destructive" : "secondary"}
                            className={`text-[10px] font-bold py-0.5 px-2 ${
                              isNearFail
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                            }`}
                          >
                            {isNearFail ? "Near Fail" : "Marginal Pass"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-10 text-xs text-muted-foreground">
                      No borderline records matching current criteria.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Student Risk Classification Breakdown */}
      <Card className="border-border shadow-xs overflow-hidden">
        <CardHeader className="py-3.5 px-4 sm:px-5 border-b border-border bg-muted/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Comprehensive Student Risk Stratification ({filteredAtRiskStudents.length} Students)
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                Individual student risk ranking based on failed subjects and borderline vulnerabilities.
              </CardDescription>
            </div>

            <div className="flex items-center gap-2">
              <Select
                value={riskTierFilter}
                onValueChange={(val: "all" | "HIGH" | "MODERATE" | "STABLE" | "HIGH_ACHIEVER") => setRiskTierFilter(val)}
              >
                <SelectTrigger className="w-44 h-8 text-xs bg-background">
                  <SelectValue placeholder="Filter Tier" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tiers</SelectItem>
                  <SelectItem value="HIGH">High Risk ({radar.highRiskCount})</SelectItem>
                  <SelectItem value="MODERATE">Moderate Risk ({radar.moderateRiskCount})</SelectItem>
                  <SelectItem value="STABLE">Stable ({radar.stableCount})</SelectItem>
                  <SelectItem value="HIGH_ACHIEVER">High Achiever ({radar.highAchieverCount})</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow>
                  <TableHead className="w-16 font-bold text-xs">Roll</TableHead>
                  <TableHead className="font-bold text-xs">Student Name</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">Section</TableHead>
                  <TableHead className="w-24 font-bold text-xs text-center">GPA / Grade</TableHead>
                  <TableHead className="w-32 font-bold text-xs text-center">Risk Tier</TableHead>
                  <TableHead className="font-bold text-xs">Diagnosis & Academic Vulnerabilities</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAtRiskStudents.length > 0 ? (
                  filteredAtRiskStudents.map((st) => {
                    const isHigh = st.riskTier === "HIGH";
                    const isMod = st.riskTier === "MODERATE";
                    const isTop = st.riskTier === "HIGH_ACHIEVER";
                    return (
                      <TableRow key={st.studentId} className="hover:bg-muted/40">
                        <TableCell className="font-mono font-bold text-xs">{st.roll}</TableCell>
                        <TableCell className="font-semibold text-xs">{st.name}</TableCell>
                        <TableCell className="text-center text-xs">{st.sectionName}</TableCell>
                        <TableCell className="text-center font-mono text-xs">
                          <span className="font-bold">{st.gpa.toFixed(2)}</span> ({st.grade})
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge
                            variant={isHigh ? "destructive" : isMod ? "secondary" : "outline"}
                            className={`text-[10px] font-bold py-0.5 px-2 ${
                              isHigh
                                ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                                : isMod
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                : isTop
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : ""
                            }`}
                          >
                            {st.riskTier.replace("_", " ")}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs text-foreground font-medium">{st.riskDescription}</div>
                          {st.borderlineSubjects.length > 0 && (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              Borderline Subjects: {st.borderlineSubjects.join(", ")}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-10 text-xs text-muted-foreground">
                      No students matching selected tier filter.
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

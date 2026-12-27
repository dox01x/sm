import type { Subject, Section } from "@/lib/database.types";

export interface StudentEvaluatedRecord {
  studentId: string;
  name: string;
  roll: string;
  sectionId: string;
  sectionName: string;
  gender: string;
  groupName: string;
  totalMarks: number;
  totalFullMarks: number;
  percentage: number;
  gpa: number;
  grade: string;
  isPassed: boolean;
  failedSubjectCount: number;
  failedMandatoryCount: number;
  failedOptionalCount: number;
  failedSubjects: { id: string; name: string; isOptional: boolean }[];
  subjectResults: {
    subjectId: string;
    subjectName: string;
    isOptional: boolean;
    marksObtained: number;
    fullMarks: number;
    passMarks: number;
    percentage: number;
    grade: string;
    gradePoint: number;
    isPass: boolean;
    theory?: number | null;
    mcq?: number | null;
    practical?: number | null;
  }[];
}

export interface GradeDistributionTier {
  grade: string;
  gradePoint: number;
  label: string;
  minPercentage: number;
  count: number;
  percentage: number;
  students: {
    id: string;
    name: string;
    roll: string;
    sectionName: string;
    gpa: number;
    totalMarks: number;
    percentage: number;
  }[];
}

export interface GpaDistributionAnalytics {
  tiers: GradeDistributionTier[];
  totalAssessed: number;
  meanGpa: number;
  medianGpa: number;
  standardDeviationGpa: number;
  qualityPassCount: number;
  qualityPassRate: number; // A+, A, A-
  overallPassCount: number;
  overallPassRate: number; // A+ to D
  overallFailCount: number;
  overallFailRate: number; // F
  goldenAplusCount: number;
  goldenAplusStudents: {
    id: string;
    name: string;
    roll: string;
    sectionName: string;
    totalMarks: number;
    percentage: number;
  }[];
}

export interface BorderlineSubjectRecord {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  isOptional: boolean;
  marksObtained: number;
  passMarks: number;
  fullMarks: number;
  deltaFromPass: number; // e.g. +2 (marginal pass) or -2 (near fail)
  type: "marginal_pass" | "near_fail";
}

export interface AtRiskStudentSummary {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  gpa: number;
  grade: string;
  riskTier: "HIGH" | "MODERATE" | "STABLE" | "HIGH_ACHIEVER";
  riskDescription: string;
  failedCount: number;
  borderlineCount: number;
  failedSubjects: string[];
  borderlineSubjects: string[];
}

export interface BorderlineRadarAnalytics {
  marginalPassCount: number;
  nearFailCount: number;
  borderlineRecords: BorderlineSubjectRecord[];
  atRiskStudents: AtRiskStudentSummary[];
  highRiskCount: number;
  moderateRiskCount: number;
  stableCount: number;
  highAchieverCount: number;
}

export interface SectionComparisonMetric {
  sectionId: string;
  sectionName: string;
  totalEnrolled: number;
  totalAssessed: number;
  averageGpa: number;
  averageTotalMarks: number;
  passCount: number;
  passRate: number;
  failCount: number;
  failRate: number;
  goldenAplusCount: number;
}

export interface SectionSubjectComparisonRow {
  subjectId: string;
  subjectName: string;
  isOptional: boolean;
  sectionStats: {
    sectionId: string;
    sectionName: string;
    averageMarks: number;
    passRate: number;
    appearedCount: number;
  }[];
  cohortAverageMarks: number;
  cohortPassRate: number;
  variancePercentage: number; // Max difference between highest and lowest section average
}

export interface SectionBenchmarkAnalytics {
  sections: SectionComparisonMetric[];
  subjectComparisons: SectionSubjectComparisonRow[];
  hasMultipleSections: boolean;
}

export interface ComponentGapSubjectStat {
  subjectId: string;
  subjectName: string;
  fullMarks: number;
  hasTheory: boolean;
  hasMcq: boolean;
  hasPractical: boolean;
  appearedCount: number;
  theoryAverage: number;
  theoryPercentage: number;
  theoryFullMarks: number;
  mcqAverage: number;
  mcqPercentage: number;
  mcqFullMarks: number;
  practicalAverage: number;
  practicalPercentage: number;
  practicalFullMarks: number;
  componentGapNotice?: string;
}

export interface ComponentGapAnalytics {
  subjects: ComponentGapSubjectStat[];
  hasComponentData: boolean;
}

export interface SubjectChampionRecord {
  subjectId: string;
  subjectName: string;
  fullMarks: number;
  highestMarks: number;
  topStudents: {
    id: string;
    name: string;
    roll: string;
    sectionName: string;
    marksObtained: number;
    percentage: number;
    grade: string;
  }[];
}

export interface MeritExcellenceAnalytics {
  topRankers: {
    rank: number;
    id: string;
    name: string;
    roll: string;
    sectionName: string;
    totalMarks: number;
    totalFullMarks: number;
    percentage: number;
    gpa: number;
    grade: string;
    isGoldenAplus: boolean;
  }[];
  subjectChampions: SubjectChampionRecord[];
  quartiles: {
    q4Top25Count: number;
    q4MinGpa: number;
    q3MidHighCount: number;
    q2MidLowCount: number;
    q1Bottom25Count: number;
  };
}

export interface LongitudinalStudentDelta {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  baselineGpa: number;
  comparativeGpa: number;
  gpaDelta: number;
  baselineMarks: number;
  comparativeMarks: number;
  marksDelta: number;
  trajectory: "IMPROVED" | "DECLINED" | "UNCHANGED";
}

export type MarginalTransitionStatus = "IMPROVED_SOLID" | "RETAINED_MARGINAL" | "REGRESSED_FAIL";

export interface MarginalSubjectTransition {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  isOptional: boolean;
  fullMarks: number;
  passMarks: number;

  baselineMarks: number;
  baselineGrade: string;
  baselineGradePoint: number;
  baselineDeltaFromPass: number;

  comparativeMarks: number;
  comparativeGrade: string;
  comparativeGradePoint: number;
  comparativeDeltaFromPass: number;
  comparativeIsPass: boolean;

  marksDelta: number;
  gradePointDelta: number;
  transitionStatus: MarginalTransitionStatus;
}

export interface MarginalPassAnalytics {
  totalMarginalCases: number;
  improvedCount: number;
  retainedCount: number;
  regressedCount: number;
  improvedPercentage: number;
  retainedPercentage: number;
  regressedPercentage: number;
  transitions: MarginalSubjectTransition[];
  subjectBreakdown: {
    subjectId: string;
    subjectName: string;
    totalCases: number;
    improvedCount: number;
    retainedCount: number;
    regressedCount: number;
  }[];
}

export type FailureProgressionStatus =
  | "DETERIORATED_FAIL"
  | "IMPROVED_FAIL"
  | "UNCHANGED_FAIL"
  | "RECOVERED_PASS";

export interface ChronicFailureTransition {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  subjectId: string;
  subjectName: string;
  isOptional: boolean;
  fullMarks: number;
  passMarks: number;

  baselineMarks: number;
  baselineGrade: string;
  baselineGradePoint: number;

  comparativeMarks: number;
  comparativeGrade: string;
  comparativeGradePoint: number;
  comparativeIsPass: boolean;

  marksDelta: number;
  gradePointDelta: number;
  progressionStatus: FailureProgressionStatus;
}

export interface ChronicFailureAnalytics {
  totalBaselineFailures: number;
  deterioratedCount: number;
  improvedFailCount: number;
  unchangedFailCount: number;
  recoveredCount: number;
  deterioratedPercentage: number;
  improvedFailPercentage: number;
  recoveredPercentage: number;
  transitions: ChronicFailureTransition[];
  deterioratedTransitions: ChronicFailureTransition[];
  subjectBreakdown: {
    subjectId: string;
    subjectName: string;
    totalCases: number;
    deterioratedCount: number;
    recoveredCount: number;
  }[];
}

export interface LongitudinalGrowthAnalytics {
  allStudents: LongitudinalStudentDelta[];
  progressors: LongitudinalStudentDelta[];
  regressors: LongitudinalStudentDelta[];
  unchanged: LongitudinalStudentDelta[];
  averageGpaDelta: number;
  averageMarksDelta: number;
  improvedCount: number;
  declinedCount: number;
  unchangedCount: number;
  baselineExamName?: string;
  comparativeExamName?: string;
  marginalPassAnalytics?: MarginalPassAnalytics;
  chronicFailureAnalytics?: ChronicFailureAnalytics;
}

/**
 * Single-pass master analytics processor
 */
export function computeComprehensiveAnalytics(
  evaluatedStudents: StudentEvaluatedRecord[],
  subjects: Subject[],
  sections: Section[]
): {
  gpaDistribution: GpaDistributionAnalytics;
  borderlineRadar: BorderlineRadarAnalytics;
  sectionBenchmark: SectionBenchmarkAnalytics;
  componentGap: ComponentGapAnalytics;
  meritExcellence: MeritExcellenceAnalytics;
} {
  const totalAssessed = evaluatedStudents.length;

  // ─────────────────────────────────────────────────────────────
  // 1. GPA & GRADE DISTRIBUTION (BELL-CURVE)
  // ─────────────────────────────────────────────────────────────
  const standardTiers: { grade: string; gradePoint: number; label: string; minPercentage: number }[] = [
    { grade: "A+", gradePoint: 5.0, label: "A+ (Outstanding)", minPercentage: 80 },
    { grade: "A", gradePoint: 4.0, label: "A (Excellent)", minPercentage: 70 },
    { grade: "A-", gradePoint: 3.5, label: "A- (Very Good)", minPercentage: 60 },
    { grade: "B", gradePoint: 3.0, label: "B (Good)", minPercentage: 50 },
    { grade: "C", gradePoint: 2.0, label: "C (Satisfactory)", minPercentage: 40 },
    { grade: "D", gradePoint: 1.0, label: "D (Marginal Pass)", minPercentage: 33 },
    { grade: "F", gradePoint: 0.0, label: "F (Unsuccessful)", minPercentage: 0 },
  ];

  const tierBuckets: Record<string, GradeDistributionTier> = {};
  for (const t of standardTiers) {
    tierBuckets[t.grade] = {
      grade: t.grade,
      gradePoint: t.gradePoint,
      label: t.label,
      minPercentage: t.minPercentage,
      count: 0,
      percentage: 0,
      students: [],
    };
  }

  let gpaSum = 0;
  const gpaList: number[] = [];
  let qualityPassCount = 0;
  let overallPassCount = 0;
  let overallFailCount = 0;
  const goldenAplusStudents: GpaDistributionAnalytics["goldenAplusStudents"] = [];

  for (const student of evaluatedStudents) {
    const sGrade = student.grade;
    if (tierBuckets[sGrade]) {
      tierBuckets[sGrade].count++;
      tierBuckets[sGrade].students.push({
        id: student.studentId,
        name: student.name,
        roll: student.roll,
        sectionName: student.sectionName,
        gpa: student.gpa,
        totalMarks: student.totalMarks,
        percentage: student.percentage,
      });
    } else {
      tierBuckets["F"].count++;
      tierBuckets["F"].students.push({
        id: student.studentId,
        name: student.name,
        roll: student.roll,
        sectionName: student.sectionName,
        gpa: student.gpa,
        totalMarks: student.totalMarks,
        percentage: student.percentage,
      });
    }

    gpaSum += student.gpa;
    gpaList.push(student.gpa);

    if (student.isPassed) {
      overallPassCount++;
      if (["A+", "A", "A-"].includes(sGrade)) {
        qualityPassCount++;
      }
    } else {
      overallFailCount++;
    }

    // Golden A+ Check: Student got A+ (GPA 5.00) AND all mandatory subjects have grade 'A+'
    if (student.gpa === 5.0 && student.isPassed) {
      const allMandatoryAplus = student.subjectResults
        .filter((sub) => !sub.isOptional)
        .every((sub) => sub.grade === "A+");
      if (allMandatoryAplus) {
        goldenAplusStudents.push({
          id: student.studentId,
          name: student.name,
          roll: student.roll,
          sectionName: student.sectionName,
          totalMarks: student.totalMarks,
          percentage: student.percentage,
        });
      }
    }
  }

  // Calculate tier percentages
  const tiers: GradeDistributionTier[] = standardTiers.map((t) => {
    const bucket = tierBuckets[t.grade];
    const pct = totalAssessed > 0 ? Math.round((bucket.count / totalAssessed) * 1000) / 10 : 0;
    // Sort students by roll number
    bucket.students.sort((a, b) => {
      const na = parseInt(a.roll, 10);
      const nb = parseInt(b.roll, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.roll.localeCompare(b.roll);
    });
    return {
      ...bucket,
      percentage: pct,
    };
  });

  const meanGpa = totalAssessed > 0 ? Math.round((gpaSum / totalAssessed) * 100) / 100 : 0;

  // Median GPA
  gpaList.sort((a, b) => a - b);
  let medianGpa = 0;
  if (gpaList.length > 0) {
    const mid = Math.floor(gpaList.length / 2);
    medianGpa =
      gpaList.length % 2 !== 0
        ? gpaList[mid]
        : Math.round(((gpaList[mid - 1] + gpaList[mid]) / 2) * 100) / 100;
  }

  // Standard Deviation
  let stdDevSum = 0;
  for (const g of gpaList) {
    stdDevSum += Math.pow(g - meanGpa, 2);
  }
  const standardDeviationGpa =
    totalAssessed > 1 ? Math.round(Math.sqrt(stdDevSum / (totalAssessed - 1)) * 100) / 100 : 0;

  const qualityPassRate = totalAssessed > 0 ? Math.round((qualityPassCount / totalAssessed) * 1000) / 10 : 0;
  const overallPassRate = totalAssessed > 0 ? Math.round((overallPassCount / totalAssessed) * 1000) / 10 : 0;
  const overallFailRate = totalAssessed > 0 ? Math.round((overallFailCount / totalAssessed) * 1000) / 10 : 0;

  const gpaDistribution: GpaDistributionAnalytics = {
    tiers,
    totalAssessed,
    meanGpa,
    medianGpa,
    standardDeviationGpa,
    qualityPassCount,
    qualityPassRate,
    overallPassCount,
    overallPassRate,
    overallFailCount,
    overallFailRate,
    goldenAplusCount: goldenAplusStudents.length,
    goldenAplusStudents,
  };

  // ─────────────────────────────────────────────────────────────
  // 2. BORDERLINE & AT-RISK RADAR
  // ─────────────────────────────────────────────────────────────
  const borderlineRecords: BorderlineSubjectRecord[] = [];
  const atRiskStudents: AtRiskStudentSummary[] = [];

  const BORDERLINE_MARGIN = 5; // 5 marks proximity threshold

  for (const student of evaluatedStudents) {
    const studentBorderlineSubs: string[] = [];
    let studentBorderlineCount = 0;

    for (const sub of student.subjectResults) {
      const passM = sub.passMarks || Math.round(sub.fullMarks * 0.33);
      const delta = sub.marksObtained - passM;

      if (sub.isPass && delta >= 0 && delta <= BORDERLINE_MARGIN) {
        // Marginal pass: passed within 5 marks
        borderlineRecords.push({
          studentId: student.studentId,
          name: student.name,
          roll: student.roll,
          sectionName: student.sectionName,
          subjectId: sub.subjectId,
          subjectName: sub.subjectName,
          isOptional: sub.isOptional,
          marksObtained: sub.marksObtained,
          passMarks: passM,
          fullMarks: sub.fullMarks,
          deltaFromPass: Math.round(delta * 10) / 10,
          type: "marginal_pass",
        });
        studentBorderlineSubs.push(`${sub.subjectName} (+${Math.round(delta * 10) / 10})`);
        studentBorderlineCount++;
      } else if (!sub.isPass && delta < 0 && Math.abs(delta) <= BORDERLINE_MARGIN) {
        // Near fail: failed within 5 marks of pass mark
        borderlineRecords.push({
          studentId: student.studentId,
          name: student.name,
          roll: student.roll,
          sectionName: student.sectionName,
          subjectId: sub.subjectId,
          subjectName: sub.subjectName,
          isOptional: sub.isOptional,
          marksObtained: sub.marksObtained,
          passMarks: passM,
          fullMarks: sub.fullMarks,
          deltaFromPass: Math.round(delta * 10) / 10,
          type: "near_fail",
        });
        studentBorderlineSubs.push(`${sub.subjectName} (${Math.round(delta * 10) / 10})`);
        studentBorderlineCount++;
      }
    }

    // 4-Tier Risk Categorization
    let riskTier: AtRiskStudentSummary["riskTier"] = "STABLE";
    let riskDesc = "Consistently meeting standard academic criteria.";

    if (student.failedMandatoryCount >= 2 || (student.gpa < 2.0 && !student.isPassed)) {
      riskTier = "HIGH";
      riskDesc = `Failed in ${student.failedMandatoryCount} mandatory subject(s) with GPA ${student.gpa.toFixed(2)}. Critical remediation required.`;
    } else if (student.failedMandatoryCount === 1 || studentBorderlineCount >= 2) {
      riskTier = "MODERATE";
      riskDesc = student.failedMandatoryCount === 1
        ? `Failed in 1 subject (${student.failedSubjects.map((s) => s.name).join(", ")}). Subject intervention needed.`
        : `At risk with ${studentBorderlineCount} borderline passing subject(s). Vulnerable to future failure.`;
    } else if (student.gpa >= 3.5 && student.isPassed && studentBorderlineCount === 0) {
      riskTier = "HIGH_ACHIEVER";
      riskDesc = `Solid performance with GPA ${student.gpa.toFixed(2)} and zero borderline subjects.`;
    }

    atRiskStudents.push({
      studentId: student.studentId,
      name: student.name,
      roll: student.roll,
      sectionName: student.sectionName,
      gpa: student.gpa,
      grade: student.grade,
      riskTier,
      riskDescription: riskDesc,
      failedCount: student.failedSubjectCount,
      borderlineCount: studentBorderlineCount,
      failedSubjects: student.failedSubjects.map((s) => s.name),
      borderlineSubjects: studentBorderlineSubs,
    });
  }

  // Sort borderline records by subject name, then roll
  borderlineRecords.sort((a, b) => {
    const subComp = a.subjectName.localeCompare(b.subjectName);
    if (subComp !== 0) return subComp;
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll);
  });

  // Sort atRiskStudents numerically by roll ascending
  atRiskStudents.sort((a, b) => {
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll, undefined, { numeric: true });
  });

  const highRiskCount = atRiskStudents.filter((s) => s.riskTier === "HIGH").length;
  const moderateRiskCount = atRiskStudents.filter((s) => s.riskTier === "MODERATE").length;
  const stableCount = atRiskStudents.filter((s) => s.riskTier === "STABLE").length;
  const highAchieverCount = atRiskStudents.filter((s) => s.riskTier === "HIGH_ACHIEVER").length;

  const borderlineRadar: BorderlineRadarAnalytics = {
    marginalPassCount: borderlineRecords.filter((r) => r.type === "marginal_pass").length,
    nearFailCount: borderlineRecords.filter((r) => r.type === "near_fail").length,
    borderlineRecords,
    atRiskStudents,
    highRiskCount,
    moderateRiskCount,
    stableCount,
    highAchieverCount,
  };

  // ─────────────────────────────────────────────────────────────
  // 3. SECTION BENCHMARKING
  // ─────────────────────────────────────────────────────────────
  const sectionMap = new Map<string, SectionComparisonMetric>();

  // Initialize with all sections
  for (const sec of sections) {
    sectionMap.set(sec.id, {
      sectionId: sec.id,
      sectionName: sec.name,
      totalEnrolled: 0,
      totalAssessed: 0,
      averageGpa: 0,
      averageTotalMarks: 0,
      passCount: 0,
      passRate: 0,
      failCount: 0,
      failRate: 0,
      goldenAplusCount: 0,
    });
  }

  // Aggregate student data per section
  const sectionGpaSums = new Map<string, number>();
  const sectionMarksSums = new Map<string, number>();

  for (const st of evaluatedStudents) {
    let metric = sectionMap.get(st.sectionId);
    if (!metric) {
      metric = {
        sectionId: st.sectionId || "unassigned",
        sectionName: st.sectionName || "General",
        totalEnrolled: 0,
        totalAssessed: 0,
        averageGpa: 0,
        averageTotalMarks: 0,
        passCount: 0,
        passRate: 0,
        failCount: 0,
        failRate: 0,
        goldenAplusCount: 0,
      };
      sectionMap.set(st.sectionId || "unassigned", metric);
    }

    metric.totalAssessed++;
    sectionGpaSums.set(st.sectionId, (sectionGpaSums.get(st.sectionId) || 0) + st.gpa);
    sectionMarksSums.set(st.sectionId, (sectionMarksSums.get(st.sectionId) || 0) + st.totalMarks);

    if (st.isPassed) {
      metric.passCount++;
      if (st.gpa === 5.0) {
        const isGolden = st.subjectResults
          .filter((sub) => !sub.isOptional)
          .every((sub) => sub.grade === "A+");
        if (isGolden) metric.goldenAplusCount++;
      }
    } else {
      metric.failCount++;
    }
  }

  const sectionMetrics: SectionComparisonMetric[] = [];
  for (const [secId, metric] of sectionMap.entries()) {
    if (metric.totalAssessed > 0) {
      const gpaSumSec = sectionGpaSums.get(secId) || 0;
      const marksSumSec = sectionMarksSums.get(secId) || 0;
      metric.averageGpa = Math.round((gpaSumSec / metric.totalAssessed) * 100) / 100;
      metric.averageTotalMarks = Math.round((marksSumSec / metric.totalAssessed) * 10) / 10;
      metric.passRate = Math.round((metric.passCount / metric.totalAssessed) * 1000) / 10;
      metric.failRate = Math.round((metric.failCount / metric.totalAssessed) * 1000) / 10;
      sectionMetrics.push(metric);
    }
  }

  // Sort sections alphabetically
  sectionMetrics.sort((a, b) => a.sectionName.localeCompare(b.sectionName));

  // Subject-by-Subject Section Comparison Row
  const subjectComparisons: SectionSubjectComparisonRow[] = subjects.map((subj) => {
    let cohortTotalMarks = 0;
    let cohortAppeared = 0;
    let cohortPassed = 0;

    const sectionStats = sectionMetrics.map((sec) => {
      let secMarksSum = 0;
      let secAppeared = 0;
      let secPassed = 0;

      for (const st of evaluatedStudents) {
        if (st.sectionId !== sec.sectionId) continue;
        const subRes = st.subjectResults.find((s) => s.subjectId === subj.id);
        if (!subRes) continue;

        secAppeared++;
        secMarksSum += subRes.marksObtained;
        if (subRes.isPass) secPassed++;

        cohortAppeared++;
        cohortTotalMarks += subRes.marksObtained;
        if (subRes.isPass) cohortPassed++;
      }

      const avgM = secAppeared > 0 ? Math.round((secMarksSum / secAppeared) * 10) / 10 : 0;
      const pRate = secAppeared > 0 ? Math.round((secPassed / secAppeared) * 1000) / 10 : 0;

      return {
        sectionId: sec.sectionId,
        sectionName: sec.sectionName,
        averageMarks: avgM,
        passRate: pRate,
        appearedCount: secAppeared,
      };
    });

    const activeAverages = sectionStats.filter((s) => s.appearedCount > 0).map((s) => s.averageMarks);
    const maxAvg = activeAverages.length > 0 ? Math.max(...activeAverages) : 0;
    const minAvg = activeAverages.length > 0 ? Math.min(...activeAverages) : 0;
    const variancePercentage = Math.round((maxAvg - minAvg) * 10) / 10;

    const cohortAvg = cohortAppeared > 0 ? Math.round((cohortTotalMarks / cohortAppeared) * 10) / 10 : 0;
    const cohortPRate = cohortAppeared > 0 ? Math.round((cohortPassed / cohortAppeared) * 1000) / 10 : 0;

    return {
      subjectId: subj.id,
      subjectName: subj.name,
      isOptional: subj.is_optional,
      sectionStats,
      cohortAverageMarks: cohortAvg,
      cohortPassRate: cohortPRate,
      variancePercentage,
    };
  });

  const sectionBenchmark: SectionBenchmarkAnalytics = {
    sections: sectionMetrics,
    subjectComparisons,
    hasMultipleSections: sectionMetrics.length > 1,
  };

  // ─────────────────────────────────────────────────────────────
  // 4. COMPONENT-WISE GAP ANALYSIS (COMPONENTS / PRACTICAL)
  // ─────────────────────────────────────────────────────────────
  const componentSubjects: ComponentGapSubjectStat[] = [];

  for (const subj of subjects) {
    if (!subj.has_theory && !subj.has_mcq && !subj.has_practical) {
      continue;
    }

    let appearedCount = 0;
    let theorySum = 0;
    let theoryCount = 0;
    let mcqSum = 0;
    let mcqCount = 0;
    let practicalSum = 0;
    let practicalCount = 0;

    let resolvedSubjFullMarks = Number(subj.full_marks) || 100;
    for (const st of evaluatedStudents) {
      const sRes = st.subjectResults.find((s) => s.subjectId === subj.id);
      if (!sRes) continue;
      if (sRes.fullMarks > 0) {
        resolvedSubjFullMarks = sRes.fullMarks;
      }

      appearedCount++;
      if (subj.has_theory && sRes.theory !== undefined && sRes.theory !== null) {
        theorySum += Number(sRes.theory);
        theoryCount++;
      }
      if (subj.has_mcq && sRes.mcq !== undefined && sRes.mcq !== null) {
        mcqSum += Number(sRes.mcq);
        mcqCount++;
      }
      if (subj.has_practical && sRes.practical !== undefined && sRes.practical !== null) {
        practicalSum += Number(sRes.practical);
        practicalCount++;
      }
    }

    if (appearedCount === 0 || (theoryCount === 0 && mcqCount === 0 && practicalCount === 0)) continue;

    const baseSubjFull = Number(subj.full_marks) || 100;
    const scaleRatio = baseSubjFull > 0 && resolvedSubjFullMarks > 0 ? resolvedSubjFullMarks / baseSubjFull : 1;
    const tFull = Math.round((subj.theory_marks || 0) * scaleRatio * 100) / 100;
    const mFull = Math.round((subj.mcq_marks || 0) * scaleRatio * 100) / 100;
    const pFull = Math.round((subj.practical_marks || 0) * scaleRatio * 100) / 100;

    const theoryAvg = tFull > 0 && theoryCount > 0 ? Math.round((theorySum / theoryCount) * 10) / 10 : 0;
    const theoryPct = tFull > 0 && theoryCount > 0 ? Math.round((theoryAvg / tFull) * 1000) / 10 : 0;

    const mcqAvg = mFull > 0 && mcqCount > 0 ? Math.round((mcqSum / mcqCount) * 10) / 10 : 0;
    const mcqPct = mFull > 0 && mcqCount > 0 ? Math.round((mcqAvg / mFull) * 1000) / 10 : 0;

    const practicalAvg = pFull > 0 && practicalCount > 0 ? Math.round((practicalSum / practicalCount) * 10) / 10 : 0;
    const practicalPct = pFull > 0 && practicalCount > 0 ? Math.round((practicalAvg / pFull) * 1000) / 10 : 0;

    let notice: string | undefined = undefined;
    if (subj.has_theory && subj.has_mcq && mcqPct - theoryPct >= 20) {
      notice = "High MCQ recall but lagging in Theory writing (>=20% gap).";
    } else if (subj.has_theory && subj.has_mcq && theoryPct - mcqPct >= 20) {
      notice = "Creative writing is solid but MCQ objective precision needs improvement.";
    }

    componentSubjects.push({
      subjectId: subj.id,
      subjectName: subj.name,
      fullMarks: resolvedSubjFullMarks,
      hasTheory: subj.has_theory,
      hasMcq: subj.has_mcq,
      hasPractical: subj.has_practical,
      appearedCount,
      theoryAverage: theoryAvg,
      theoryPercentage: theoryPct,
      theoryFullMarks: tFull,
      mcqAverage: mcqAvg,
      mcqPercentage: mcqPct,
      mcqFullMarks: mFull,
      practicalAverage: practicalAvg,
      practicalPercentage: practicalPct,
      practicalFullMarks: pFull,
      componentGapNotice: notice,
    });
  }

  const componentGap: ComponentGapAnalytics = {
    subjects: componentSubjects,
    hasComponentData: componentSubjects.length > 0,
  };

  // ─────────────────────────────────────────────────────────────
  // 5. MERIT & EXCELLENCE ROSTER
  // ─────────────────────────────────────────────────────────────
  // Clone and sort by 4-Tier Deterministic Ranking Priority:
  // Priority 1: Pass status (Passing > Failing)
  // Priority 2: GPA (higher is better)
  // Priority 3: Total Marks (higher is better)
  // Priority 4: Roll numerical ascending
  const ranked = [...evaluatedStudents].sort((a, b) => {
    if (a.isPassed !== b.isPassed) return a.isPassed ? -1 : 1;
    if (b.gpa !== a.gpa) return b.gpa - a.gpa;
    if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll);
  });

  let currentMeritRank = 1;
  const topRankers = ranked.slice(0, 20).map((st, index) => {
    if (index > 0) {
      const prev = ranked[index - 1];
      const isTie =
        st.isPassed === prev.isPassed &&
        st.gpa === prev.gpa &&
        st.totalMarks === prev.totalMarks;
      if (!isTie) currentMeritRank = index + 1;
    }
    const isGolden =
      st.gpa === 5.0 &&
      st.isPassed &&
      st.subjectResults.filter((s) => !s.isOptional).every((s) => s.grade === "A+");

    return {
      rank: currentMeritRank,
      id: st.studentId,
      name: st.name,
      roll: st.roll,
      sectionName: st.sectionName,
      totalMarks: st.totalMarks,
      totalFullMarks: st.totalFullMarks,
      percentage: st.percentage,
      gpa: st.gpa,
      grade: st.grade,
      isGoldenAplus: isGolden,
    };
  });

  // Subject Champions (Highest scorer per subject)
  const subjectChampions: SubjectChampionRecord[] = subjects.map((subj) => {
    let highest = 0;
    const studentScores: {
      id: string;
      name: string;
      roll: string;
      sectionName: string;
      marksObtained: number;
      percentage: number;
      grade: string;
    }[] = [];

    let champFullMarks = Number(subj.full_marks) || 100;
    for (const st of evaluatedStudents) {
      const subRes = st.subjectResults.find((s) => s.subjectId === subj.id);
      if (!subRes) continue;
      if (subRes.fullMarks > 0) {
        champFullMarks = subRes.fullMarks;
      }

      if (subRes.marksObtained > highest) {
        highest = subRes.marksObtained;
      }
      studentScores.push({
        id: st.studentId,
        name: st.name,
        roll: st.roll,
        sectionName: st.sectionName,
        marksObtained: subRes.marksObtained,
        percentage: subRes.percentage,
        grade: subRes.grade,
      });
    }

    const topStudents = highest > 0 ? studentScores.filter((s) => s.marksObtained === highest) : [];

    return {
      subjectId: subj.id,
      subjectName: subj.name,
      fullMarks: champFullMarks,
      highestMarks: highest,
      topStudents,
    };
  });

  // Quartiles segmentation
  const qSize = Math.ceil(ranked.length / 4);
  const q4Students = ranked.slice(0, qSize);
  const q3Students = ranked.slice(qSize, qSize * 2);
  const q2Students = ranked.slice(qSize * 2, qSize * 3);
  const q1Students = ranked.slice(qSize * 3);

  const meritExcellence: MeritExcellenceAnalytics = {
    topRankers,
    subjectChampions,
    quartiles: {
      q4Top25Count: q4Students.length,
      q4MinGpa: q4Students.length > 0 ? q4Students[q4Students.length - 1].gpa : 0,
      q3MidHighCount: q3Students.length,
      q2MidLowCount: q2Students.length,
      q1Bottom25Count: q1Students.length,
    },
  };

  return {
    gpaDistribution,
    borderlineRadar,
    sectionBenchmark,
    componentGap,
    meritExcellence,
  };
}

/**
 * Computes Longitudinal Growth between two evaluated sets (e.g. Term 1 vs Term 2)
 */
export function computeLongitudinalGrowth(
  baselineStudents: StudentEvaluatedRecord[],
  comparativeStudents: StudentEvaluatedRecord[],
  baselineExamName?: string,
  comparativeExamName?: string
): LongitudinalGrowthAnalytics {
  const compMap = new Map(comparativeStudents.map((s) => [s.studentId, s]));
  const deltas: LongitudinalStudentDelta[] = [];

  let gpaDeltaSum = 0;
  let marksDeltaSum = 0;
  let improvedCount = 0;
  let declinedCount = 0;
  let unchangedCount = 0;

  for (const b of baselineStudents) {
    const c = compMap.get(b.studentId);
    if (!c) continue;

    const gpaDelta = Math.round((c.gpa - b.gpa) * 100) / 100;
    const marksDelta = Math.round((c.totalMarks - b.totalMarks) * 10) / 10;
    gpaDeltaSum += gpaDelta;
    marksDeltaSum += marksDelta;

    let trajectory: LongitudinalStudentDelta["trajectory"] = "UNCHANGED";
    if (gpaDelta > 0.01) {
      trajectory = "IMPROVED";
      improvedCount++;
    } else if (gpaDelta < -0.01) {
      trajectory = "DECLINED";
      declinedCount++;
    } else if (marksDelta > 0 && (b.gpa > 0 || c.gpa > 0)) {
      trajectory = "IMPROVED";
      improvedCount++;
    } else if (marksDelta < 0 && (b.gpa > 0 || c.gpa > 0)) {
      trajectory = "DECLINED";
      declinedCount++;
    } else {
      trajectory = "UNCHANGED";
      unchangedCount++;
    }

    deltas.push({
      studentId: b.studentId,
      name: b.name,
      roll: b.roll,
      sectionName: b.sectionName,
      baselineGpa: b.gpa,
      comparativeGpa: c.gpa,
      gpaDelta,
      baselineMarks: b.totalMarks,
      comparativeMarks: c.totalMarks,
      marksDelta,
      trajectory,
    });
  }

  // ── Marginal Pass Progression Tracking ──
  const BORDERLINE_MARGIN = 5;
  const marginalTransitions: MarginalSubjectTransition[] = [];

  for (const b of baselineStudents) {
    const c = compMap.get(b.studentId);
    if (!c) continue;

    for (const bSub of b.subjectResults || []) {
      const passM = bSub.passMarks || Math.round(bSub.fullMarks * 0.33);
      const bDelta = bSub.marksObtained - passM;
      const isMarginal = bSub.isPass && ((bDelta >= 0 && bDelta <= BORDERLINE_MARGIN) || bSub.grade === "D");
      if (!isMarginal) continue;

      const cSub = c.subjectResults?.find((s) => s.subjectId === bSub.subjectId);
      if (!cSub) continue;

      const cPassM = cSub.passMarks || Math.round(cSub.fullMarks * 0.33);
      const cDelta = cSub.marksObtained - cPassM;

      let transitionStatus: MarginalTransitionStatus = "RETAINED_MARGINAL";
      if (!cSub.isPass) {
        transitionStatus = "REGRESSED_FAIL";
      } else if (cDelta > BORDERLINE_MARGIN && cSub.grade !== "D") {
        transitionStatus = "IMPROVED_SOLID";
      } else {
        transitionStatus = "RETAINED_MARGINAL";
      }

      marginalTransitions.push({
        studentId: b.studentId,
        name: b.name,
        roll: b.roll,
        sectionName: b.sectionName,
        subjectId: bSub.subjectId,
        subjectName: bSub.subjectName,
        isOptional: bSub.isOptional,
        fullMarks: bSub.fullMarks,
        passMarks: passM,
        baselineMarks: bSub.marksObtained,
        baselineGrade: bSub.grade,
        baselineGradePoint: bSub.gradePoint,
        baselineDeltaFromPass: Math.round(bDelta * 10) / 10,
        comparativeMarks: cSub.marksObtained,
        comparativeGrade: cSub.grade,
        comparativeGradePoint: cSub.gradePoint,
        comparativeDeltaFromPass: Math.round(cDelta * 10) / 10,
        comparativeIsPass: cSub.isPass,
        marksDelta: Math.round((cSub.marksObtained - bSub.marksObtained) * 10) / 10,
        gradePointDelta: Math.round((cSub.gradePoint - bSub.gradePoint) * 100) / 100,
        transitionStatus,
      });
    }
  }

  // Sort transitions by numerical roll ascending
  marginalTransitions.sort((a, b) => {
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll, undefined, { numeric: true });
  });

  const totalMarginalCases = marginalTransitions.length;
  const mImprovedCount = marginalTransitions.filter((t) => t.transitionStatus === "IMPROVED_SOLID").length;
  const mRetainedCount = marginalTransitions.filter((t) => t.transitionStatus === "RETAINED_MARGINAL").length;
  const mRegressedCount = marginalTransitions.filter((t) => t.transitionStatus === "REGRESSED_FAIL").length;

  const subjectMap = new Map<string, { subjectId: string; subjectName: string; totalCases: number; improvedCount: number; retainedCount: number; regressedCount: number }>();
  for (const t of marginalTransitions) {
    let entry = subjectMap.get(t.subjectId);
    if (!entry) {
      entry = {
        subjectId: t.subjectId,
        subjectName: t.subjectName,
        totalCases: 0,
        improvedCount: 0,
        retainedCount: 0,
        regressedCount: 0,
      };
      subjectMap.set(t.subjectId, entry);
    }
    entry.totalCases++;
    if (t.transitionStatus === "IMPROVED_SOLID") entry.improvedCount++;
    else if (t.transitionStatus === "RETAINED_MARGINAL") entry.retainedCount++;
    else if (t.transitionStatus === "REGRESSED_FAIL") entry.regressedCount++;
  }

  const subjectBreakdown = Array.from(subjectMap.values()).sort((a, b) => b.totalCases - a.totalCases);

  const marginalPassAnalytics: MarginalPassAnalytics = {
    totalMarginalCases,
    improvedCount: mImprovedCount,
    retainedCount: mRetainedCount,
    regressedCount: mRegressedCount,
    improvedPercentage: totalMarginalCases > 0 ? Math.round((mImprovedCount / totalMarginalCases) * 1000) / 10 : 0,
    retainedPercentage: totalMarginalCases > 0 ? Math.round((mRetainedCount / totalMarginalCases) * 1000) / 10 : 0,
    regressedPercentage: totalMarginalCases > 0 ? Math.round((mRegressedCount / totalMarginalCases) * 1000) / 10 : 0,
    transitions: marginalTransitions,
    subjectBreakdown,
  };

  // ── Chronic / Deteriorating Failure Tracking ──
  // Evaluates students who failed a subject in the baseline examination
  const failureTransitions: ChronicFailureTransition[] = [];

  for (const b of baselineStudents) {
    const c = compMap.get(b.studentId);
    if (!c) continue;

    for (const bSub of b.subjectResults || []) {
      const passM = bSub.passMarks || Math.round(bSub.fullMarks * 0.33);
      if (bSub.isPass) continue; // Only consider baseline failures

      const cSub = c.subjectResults?.find((s) => s.subjectId === bSub.subjectId);
      if (!cSub) continue;

      const marksDelta = Math.round((cSub.marksObtained - bSub.marksObtained) * 10) / 10;
      const gpDelta = Math.round((cSub.gradePoint - bSub.gradePoint) * 100) / 100;

      let progressionStatus: FailureProgressionStatus;
      if (cSub.isPass) {
        progressionStatus = "RECOVERED_PASS";
      } else if (marksDelta < 0) {
        progressionStatus = "DETERIORATED_FAIL";
      } else if (marksDelta > 0) {
        progressionStatus = "IMPROVED_FAIL";
      } else {
        progressionStatus = "UNCHANGED_FAIL";
      }

      failureTransitions.push({
        studentId: b.studentId,
        name: b.name,
        roll: b.roll,
        sectionName: b.sectionName,
        subjectId: bSub.subjectId,
        subjectName: bSub.subjectName,
        isOptional: bSub.isOptional,
        fullMarks: bSub.fullMarks,
        passMarks: passM,
        baselineMarks: bSub.marksObtained,
        baselineGrade: bSub.grade,
        baselineGradePoint: bSub.gradePoint,
        comparativeMarks: cSub.marksObtained,
        comparativeGrade: cSub.grade,
        comparativeGradePoint: cSub.gradePoint,
        comparativeIsPass: cSub.isPass,
        marksDelta,
        gradePointDelta: gpDelta,
        progressionStatus,
      });
    }
  }

  failureTransitions.sort((a, b) => {
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll, undefined, { numeric: true });
  });

  const totalBaselineFailures = failureTransitions.length;
  const fDeterioratedCount = failureTransitions.filter((t) => t.progressionStatus === "DETERIORATED_FAIL").length;
  const fImprovedFailCount = failureTransitions.filter((t) => t.progressionStatus === "IMPROVED_FAIL").length;
  const fUnchangedFailCount = failureTransitions.filter((t) => t.progressionStatus === "UNCHANGED_FAIL").length;
  const fRecoveredCount = failureTransitions.filter((t) => t.progressionStatus === "RECOVERED_PASS").length;

  const fSubjectMap = new Map<string, { subjectId: string; subjectName: string; totalCases: number; deterioratedCount: number; recoveredCount: number }>();
  for (const t of failureTransitions) {
    let entry = fSubjectMap.get(t.subjectId);
    if (!entry) {
      entry = {
        subjectId: t.subjectId,
        subjectName: t.subjectName,
        totalCases: 0,
        deterioratedCount: 0,
        recoveredCount: 0,
      };
      fSubjectMap.set(t.subjectId, entry);
    }
    entry.totalCases++;
    if (t.progressionStatus === "DETERIORATED_FAIL") entry.deterioratedCount++;
    else if (t.progressionStatus === "RECOVERED_PASS") entry.recoveredCount++;
  }

  const chronicSubjectBreakdown = Array.from(fSubjectMap.values()).sort((a, b) => b.deterioratedCount - a.deterioratedCount);
  const deterioratedTransitions = failureTransitions.filter((t) => t.progressionStatus === "DETERIORATED_FAIL");

  const chronicFailureAnalytics: ChronicFailureAnalytics = {
    totalBaselineFailures,
    deterioratedCount: fDeterioratedCount,
    improvedFailCount: fImprovedFailCount,
    unchangedFailCount: fUnchangedFailCount,
    recoveredCount: fRecoveredCount,
    deterioratedPercentage: totalBaselineFailures > 0 ? Math.round((fDeterioratedCount / totalBaselineFailures) * 1000) / 10 : 0,
    improvedFailPercentage: totalBaselineFailures > 0 ? Math.round((fImprovedFailCount / totalBaselineFailures) * 1000) / 10 : 0,
    recoveredPercentage: totalBaselineFailures > 0 ? Math.round((fRecoveredCount / totalBaselineFailures) * 1000) / 10 : 0,
    transitions: failureTransitions,
    deterioratedTransitions,
    subjectBreakdown: chronicSubjectBreakdown,
  };

  // Sort by numerical roll ascending
  const sortByRoll = (list: LongitudinalStudentDelta[]) =>
    [...list].sort((a, b) => {
      const na = parseInt(a.roll, 10);
      const nb = parseInt(b.roll, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return a.roll.localeCompare(b.roll, undefined, { numeric: true });
    });

  const allStudents = sortByRoll(deltas);
  const progressors = sortByRoll(deltas.filter((d) => d.trajectory === "IMPROVED"));
  const regressors = sortByRoll(deltas.filter((d) => d.trajectory === "DECLINED"));
  const unchanged = sortByRoll(deltas.filter((d) => d.trajectory === "UNCHANGED"));

  const averageGpaDelta = deltas.length > 0 ? Math.round((gpaDeltaSum / deltas.length) * 100) / 100 : 0;
  const averageMarksDelta = deltas.length > 0 ? Math.round((marksDeltaSum / deltas.length) * 10) / 10 : 0;

  return {
    allStudents,
    progressors,
    regressors,
    unchanged,
    averageGpaDelta,
    averageMarksDelta,
    improvedCount,
    declinedCount,
    unchangedCount,
    baselineExamName,
    comparativeExamName,
    marginalPassAnalytics,
    chronicFailureAnalytics,
  };
}

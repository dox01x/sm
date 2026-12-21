/**
 * ═══════════════════════════════════════════════════════════════════
 * Academic Calculation & Grading Engine (Single Source of Truth)
 * ═══════════════════════════════════════════════════════════════════
 *
 * Grading Scale Standard:
 * - A+ : 5.00 (80% - 100%)
 * - A  : 4.00 (70% - 79%)
 * - A- : 3.50 (60% - 69%)
 * - B  : 3.00 (50% - 59%)
 * - C  : 2.00 (40% - 49%)
 * - D  : 1.00 (33% - 39%)
 * - F  : 0.00 (Below 33%)
 *
 * Special Rules:
 * 1. If a student receives 'F' in any mandatory subject, overall result is 'F' (GPA = 0.00).
 * 2. 4th Optional Subject: Points above 2.00 contribute to GPA ((GP - 2) added to mandatory total GP before dividing by mandatory subject count), capped at 5.00.
 * 3. 4-Tier Deterministic Ranking Priority:
 *    Priority 1: Pass/Fail status (Passing students rank above failing students)
 *    Priority 2: Final GPA (higher is better)
 *    Priority 3: Total Marks (higher is better)
 *    Priority 4: Attendance Count (higher is better), followed by numerical roll.
 *    For failing students: fewest failed subjects -> raw GPA -> total marks -> attendance.
 */

import type { GradingRule, Subject, Mark, Student, Exam, ExamSubjectConfig } from "@/lib/database.types";
import { ALL_DEFAULT_GRADING, SEMESTER_WEIGHTS } from "@/lib/constants/exam-defaults";
import { compareStudentRoll } from "@/lib/class-normalization";

export interface EffectiveExamMarksConfig {
    fullMarks: number;
    passMarks: number;
    weightPercent: number;
}

/**
 * Resolves the true full_marks and pass_marks for a subject in a specific exam,
 * respecting per-exam overrides in `exam_subject_config` (e.g., 10 or 20 for MCTs)
 * instead of blindly assuming the base subject's 100/50 full_marks.
 */
export function resolveEffectiveExamSubjectMarks(params: {
    subject: Pick<Subject, "full_marks" | "pass_marks">;
    exam?: Pick<Exam, "exam_type"> | null;
    examConfig?: Pick<ExamSubjectConfig, "full_marks" | "weight_percent"> | null;
    pairedMctConfig?: Pick<ExamSubjectConfig, "full_marks" | "weight_percent"> | null;
    isCombinedWithMct?: boolean;
    /**
     * When `false`, returns the raw exam paper full/pass marks without multiplying
     * by `weight_percent` (used for marks entry and raw paper display so marks
     * aren't double-weighted during later result aggregation). Defaults to `true`.
     */
    applyWeight?: boolean;
}): EffectiveExamMarksConfig {
    const baseFull = Number(params.subject.full_marks) > 0 ? Number(params.subject.full_marks) : 100;
    const basePass = Number(params.subject.pass_marks) > 0 ? Number(params.subject.pass_marks) : Math.round(baseFull * 0.33 * 100) / 100;
    const passRatio = baseFull > 0 ? Math.min(1, Math.max(0, basePass / baseFull)) : 0.33;

    if (params.isCombinedWithMct) {
        const mctW = params.pairedMctConfig?.weight_percent ?? 100;
        const semW = params.examConfig?.weight_percent ?? 100;
        const hasBothFull =
            params.pairedMctConfig &&
            Number(params.pairedMctConfig.full_marks) > 0 &&
            params.examConfig &&
            Number(params.examConfig.full_marks) > 0;
        const computedCombinedFull = hasBothFull
            ? Math.round(
                  (Number(params.pairedMctConfig!.full_marks) * (mctW / 100) +
                      Number(params.examConfig!.full_marks) * (semW / 100)) *
                      100
              ) / 100
            : baseFull;
        const fullMarks = computedCombinedFull > 0 ? computedCombinedFull : baseFull;
        const passMarks =
            Math.abs(fullMarks - baseFull) < 0.01
                ? basePass
                : Math.round(fullMarks * passRatio * 100) / 100;
        return { fullMarks, passMarks, weightPercent: semW };
    }

    const semW = params.examConfig?.weight_percent ?? 100;
    const configuredFull =
        params.examConfig && Number(params.examConfig.full_marks) > 0
            ? Number(params.examConfig.full_marks)
            : baseFull;

    // For standalone MCT exams or raw exam paper entry/display (`applyWeight: false`),
    // evaluate against configured full_marks directly without scaling by weight_percent.
    const shouldScale = params.applyWeight !== false && params.exam?.exam_type !== "mct";
    const effectiveWeight = shouldScale ? semW : 100;
    const scaledFull =
        effectiveWeight !== 100
            ? Math.round(configuredFull * (effectiveWeight / 100) * 100) / 100
            : configuredFull;
    const fullMarks = scaledFull > 0 ? scaledFull : baseFull;
    const passMarks =
        Math.abs(fullMarks - baseFull) < 0.01
            ? basePass
            : Math.round(fullMarks * passRatio * 100) / 100;

    return { fullMarks, passMarks, weightPercent: effectiveWeight };
}

export interface SubjectGradeResult {
    grade: string;
    gradePoint: number;
    isPass: boolean;
    percentage: number;
}

export interface SubjectPairConfig {
    name: string;
    paper1: string;
    paper2: string;
    fullMarks: number;
    passMarks: number;
    enabled?: boolean;
}

export interface PairedSubjectGroup {
    name: string;
    paper1Subject: Subject;
    paper2Subject: Subject;
    paper1Obtained: number;
    paper2Obtained: number;
    totalObtained: number;
    totalFullMarks: number;
    passMarks: number;
    percentage: number;
    grade: string;
    gradePoint: number;
    isPass: boolean;
    isOptional?: boolean;
}

export const DEFAULT_BOARD_SUBJECT_PAIRS: SubjectPairConfig[] = [
    {
        name: "Bangla",
        paper1: "Bangla 1st Paper",
        paper2: "Bangla 2nd Paper",
        fullMarks: 200,
        passMarks: 66,
        enabled: true,
    },
    {
        name: "English",
        paper1: "English 1st Paper",
        paper2: "English 2nd Paper",
        fullMarks: 200,
        passMarks: 66,
        enabled: true,
    },
    {
        name: "Arabic",
        paper1: "Arabic 1st Paper",
        paper2: "Arabic 2nd Paper",
        fullMarks: 200,
        passMarks: 66,
        enabled: true,
    },
    {
        name: "Quran & Hadith",
        paper1: "Quran Majid & Tajweed",
        paper2: "Hadith Sharif",
        fullMarks: 200,
        passMarks: 66,
        enabled: true,
    },
];

export interface StudentSubjectCalculation {
    subject: Subject;
    mark: Mark | null;
    grade: string;
    gradePoint: number;
    effectiveFullMarks: number;
    weightedObtained: number;
    weightedFull: number;
    mctObtained?: number;
    semesterObtained?: number;
    isPaired?: boolean;
    pairedGroupName?: string;
}

export interface SemesterResultBreakdown {
    term: number;
    totalMarks: number;
    totalFullMarks: number;
    percentage: number;
    baseGpa: number;
    gpa: number;
    displayGpa: number;
    grade: string;
    weight: number;
}

export interface StudentRankedResult {
    student: Student;
    subjects: StudentSubjectCalculation[];
    pairedSubjects?: PairedSubjectGroup[];
    totalMarks: number;
    totalFullMarks: number;
    percentage: number;
    baseGpa: number;
    gpa: number;
    displayGpa: number;
    grade: string;
    position?: number;
    workingDays?: number;
    attendanceCount?: number;
    absentCount?: number;
    semesterBreakdown?: SemesterResultBreakdown[];
    failedSubjectCount?: number;
    evaluationMode?: "normal" | "board_standard";
}

/**
 * Standard GPA to Grade Reverse Lookup
 */
export function getGradeFromGpa(gpa: number): string {
    if (gpa >= 5.0) return "A+";
    if (gpa >= 4.0) return "A";
    if (gpa >= 3.5) return "A-";
    if (gpa >= 3.0) return "B";
    if (gpa >= 2.0) return "C";
    if (gpa >= 1.0) return "D";
    return "F";
}

/**
 * Calculate grade and grade point for obtained marks against full marks.
 * Properly scales 100, 75, 50, 25 or custom full marks.
 */
export function calculateSubjectGrade(
    obtainedMarks: number,
    fullMarks: number = 100,
    customRules?: GradingRule[],
    passMarks?: number
): SubjectGradeResult {
    const validFullMarks = fullMarks > 0 ? fullMarks : 100;
    const safeObtained = Number.isFinite(obtainedMarks) ? Math.max(0, Math.min(obtainedMarks, validFullMarks)) : 0;
    const percentage = Math.round((safeObtained / validFullMarks) * 10000) / 100;
    const hasCustomPassMarks = typeof passMarks === "number" && Number.isFinite(passMarks) && passMarks > 0;
    const belowCustomPass = hasCustomPassMarks && safeObtained < passMarks;

    // Use custom database rules if available, matching category.
    // Only compare raw obtained marks when validFullMarks exactly equals a standard raw-rule
    // category (25, 50, or 75) and every rule in the set fits within that category.
    // For custom full marks like 10, 15, 20, 30, 40, or 80, evaluate percentage against the
    // 100-point scale so 8/10 (80%) grades as A+, never 8/25 (F).
    const exactCategory =
        validFullMarks === 25 || validFullMarks === 50 || validFullMarks === 75 || validFullMarks === 100
            ? validFullMarks
            : 100;
    const rulesToUse = (customRules && customRules.length > 0)
        ? (customRules.filter((r) => r.marks_category === exactCategory).length > 0
            ? customRules.filter((r) => r.marks_category === exactCategory)
            : customRules.filter((r) => r.marks_category === 100))
        : ALL_DEFAULT_GRADING.filter((r) => r.marks_category === exactCategory);

    if (belowCustomPass) {
        return {
            grade: "F",
            gradePoint: 0.0,
            isPass: false,
            percentage,
        };
    }

    if (rulesToUse.length > 0) {
        const sorted = [...rulesToUse].sort((a, b) => b.min_marks - a.min_marks);
        const usesRaw =
            exactCategory <= 75 &&
            validFullMarks === exactCategory &&
            sorted.every((r) => r.max_marks <= exactCategory);
        const compareVal = usesRaw ? safeObtained : percentage;

        for (const r of sorted) {
            if (compareVal >= r.min_marks && compareVal <= r.max_marks) {
                return {
                    grade: r.grade,
                    gradePoint: r.grade_point,
                    isPass: r.grade !== "F" && r.grade_point > 0,
                    percentage,
                };
            }
        }

        for (const r of sorted) {
            if (compareVal >= r.min_marks) {
                return {
                    grade: r.grade,
                    gradePoint: r.grade_point,
                    isPass: r.grade !== "F" && r.grade_point > 0,
                    percentage,
                };
            }
        }
    }

    // Default 100-scale fallback
    if (percentage >= 80) return { grade: "A+", gradePoint: 5.0, isPass: true, percentage };
    if (percentage >= 70) return { grade: "A", gradePoint: 4.0, isPass: true, percentage };
    if (percentage >= 60) return { grade: "A-", gradePoint: 3.5, isPass: true, percentage };
    if (percentage >= 50) return { grade: "B", gradePoint: 3.0, isPass: true, percentage };
    if (percentage >= 40) return { grade: "C", gradePoint: 2.0, isPass: true, percentage };
    if (percentage >= 33) return { grade: "D", gradePoint: 1.0, isPass: true, percentage };
    return { grade: "F", gradePoint: 0.0, isPass: false, percentage };
}

/**
 * Calculate student semester result from calculated subject rows.
 */
export function calculateStudentSemesterSummary(
    student: Student,
    subjectResults: StudentSubjectCalculation[],
    applicableSubjects: Subject[]
): StudentRankedResult {
    const totalObtained = subjectResults.reduce((sum, r) => sum + r.weightedObtained, 0);
    const totalFull =
        subjectResults.length > 0
            ? subjectResults.reduce(
                  (sum, r) =>
                      sum + (r.weightedFull > 0 ? r.weightedFull : r.effectiveFullMarks > 0 ? r.effectiveFullMarks : r.subject.full_marks),
                  0
              )
            : applicableSubjects.reduce((sum, s) => sum + s.full_marks, 0);
    const percentage = totalFull > 0 ? Math.round((totalObtained / totalFull) * 10000 + 0.0001) / 100 : 0;

    const mandatorySubjects = subjectResults.filter((r) => !r.subject.is_optional);
    const optionalSubjects = subjectResults.filter((r) => r.subject.is_optional);
    const totalMandatoryCount = mandatorySubjects.length;

    // Check if any mandatory subject failed
    const failedMandatory = mandatorySubjects.filter((r) => r.grade === "F" || r.gradePoint === 0);
    const hasFailed = failedMandatory.length > 0;

    let baseGpa = 0;
    let gpa = 0;

    if (totalMandatoryCount > 0) {
        const mandatoryGpSum = mandatorySubjects.reduce((sum, r) => sum + r.gradePoint, 0);
        baseGpa = Math.min(5.0, Math.round((mandatoryGpSum / totalMandatoryCount) * 100 + 0.0001) / 100);

        // 4th optional subject extra point contribution (points above 2.00)
        let extraPoints = 0;
        optionalSubjects.forEach((opt) => {
            if (opt.gradePoint > 2.0) {
                extraPoints += opt.gradePoint - 2.0;
            }
        });

        const totalGpWithOptional = mandatoryGpSum + extraPoints;
        gpa = Math.min(5.0, Math.round((totalGpWithOptional / totalMandatoryCount) * 100 + 0.0001) / 100);
    }

    const displayGpa = hasFailed ? 0.0 : gpa;
    const finalGrade = hasFailed ? "F" : getGradeFromGpa(gpa);

    return {
        student,
        subjects: subjectResults,
        totalMarks: Math.round(totalObtained * 100 + 0.0001) / 100,
        totalFullMarks: totalFull,
        percentage,
        baseGpa,
        gpa,
        displayGpa,
        grade: finalGrade,
        failedSubjectCount: failedMandatory.length,
        evaluationMode: "normal",
    };
}

/**
 * Flexible matching for subject names and aliases against configuration patterns.
 */
export function matchesSubjectPattern(subjectName: string, pattern: string): boolean {
    if (!subjectName || !pattern) return false;
    const s = subjectName.toLowerCase().replace(/[-_.]/g, " ").replace(/\s+/g, " ").trim();
    const p = pattern.toLowerCase().replace(/[-_.]/g, " ").replace(/\s+/g, " ").trim();

    if (s === p) return true;
    if (s.includes(p) || p.includes(s)) return true;

    // Bangla paper 1 / 2 matching
    if (p.includes("bangla") && (p.includes("1") || p.includes("1st")) && s.includes("bangla") && (s.includes("1") || s.includes("1st") || s.includes("first"))) return true;
    if (p.includes("bangla") && (p.includes("2") || p.includes("2nd")) && s.includes("bangla") && (s.includes("2") || s.includes("2nd") || s.includes("second"))) return true;

    // English paper 1 / 2 matching
    if (p.includes("english") && (p.includes("1") || p.includes("1st")) && s.includes("english") && (s.includes("1") || s.includes("1st") || s.includes("first"))) return true;
    if (p.includes("english") && (p.includes("2") || p.includes("2nd")) && s.includes("english") && (s.includes("2") || s.includes("2nd") || s.includes("second"))) return true;

    // Arabic paper 1 / 2 matching
    if (p.includes("arabic") && (p.includes("1") || p.includes("1st")) && s.includes("arabic") && (s.includes("1") || s.includes("1st") || s.includes("first"))) return true;
    if (p.includes("arabic") && (p.includes("2") || p.includes("2nd")) && s.includes("arabic") && (s.includes("2") || s.includes("2nd") || s.includes("second"))) return true;

    // Quran matching
    if ((p.includes("quran") || p.includes("qur'an") || p.includes("koran")) && (s.includes("quran") || s.includes("qur'an") || s.includes("koran"))) return true;

    // Hadith matching
    if ((p.includes("hadith") || p.includes("hadis") || p.includes("hadeeth")) && (s.includes("hadith") || s.includes("hadis") || s.includes("hadeeth"))) return true;

    return false;
}

/**
 * Calculate student semester result under Board Standard Regulations (Dakhil)
 *
 * Special Board Rules:
 * 1. Paired subjects (Bangla 1st & 2nd, English 1st & 2nd, Arabic 1st & 2nd, Quran & Hadith) are jointly evaluated:
 *    - Full marks = 200 (100 + 100)
 *    - Pass threshold = 66 / 200 (aggregate 33%)
 *    - Letter Grade and Grade Point are computed on the scaled average out of 100: (Paper 1 + Paper 2) / 2
 *    - Counts as ONE subject in the overall GPA divisor
 * 2. Unpaired subjects are evaluated individually as normal.
 * 3. 4th optional subject: points above 2.00 contribute to GPA numerator, capped at 5.00.
 * 4. Failure in any mandatory subject/pair leads to overall 'F' and display GPA = 0.00.
 */
export function calculateBoardStandardSemesterSummary(
    student: Student,
    subjectResults: StudentSubjectCalculation[],
    applicableSubjects: Subject[],
    pairsConfig: SubjectPairConfig[] = DEFAULT_BOARD_SUBJECT_PAIRS,
    customRules?: GradingRule[]
): StudentRankedResult {
    const totalObtained = subjectResults.reduce((sum, r) => sum + r.weightedObtained, 0);
    const totalFull =
        subjectResults.length > 0
            ? subjectResults.reduce(
                  (sum, r) =>
                      sum + (r.weightedFull > 0 ? r.weightedFull : r.effectiveFullMarks > 0 ? r.effectiveFullMarks : r.subject.full_marks),
                  0
              )
            : applicableSubjects.reduce((sum, s) => sum + s.full_marks, 0);
    const percentage = totalFull > 0 ? Math.round((totalObtained / totalFull) * 10000 + 0.0001) / 100 : 0;

    const pairedResults: PairedSubjectGroup[] = [];
    const usedSubjectIds = new Set<string>();

    const activePairs = (pairsConfig && pairsConfig.length > 0)
        ? pairsConfig.filter((p) => p.enabled !== false)
        : DEFAULT_BOARD_SUBJECT_PAIRS;

    // Identify and process pairs
    for (const pair of activePairs) {
        const p1Result = subjectResults.find(
            (r) => !usedSubjectIds.has(r.subject.id) && matchesSubjectPattern(r.subject.name, pair.paper1)
        );
        const p2Result = subjectResults.find(
            (r) => !usedSubjectIds.has(r.subject.id) && r.subject.id !== p1Result?.subject.id && matchesSubjectPattern(r.subject.name, pair.paper2)
        );

        if (p1Result && p2Result) {
            usedSubjectIds.add(p1Result.subject.id);
            usedSubjectIds.add(p2Result.subject.id);

            p1Result.isPaired = true;
            p1Result.pairedGroupName = pair.name;
            p2Result.isPaired = true;
            p2Result.pairedGroupName = pair.name;

            const p1Obtained = p1Result.weightedObtained;
            const p2Obtained = p2Result.weightedObtained;
            const combinedObtained = Math.round((p1Obtained + p2Obtained) * 100 + 0.0001) / 100;
            const derivedFull = Math.round((p1Result.weightedFull + p2Result.weightedFull) * 100 + 0.0001) / 100;
            const combinedFull = derivedFull > 0 ? derivedFull : (pair.fullMarks || 200);
            const combinedPass =
                pair.fullMarks && combinedFull === pair.fullMarks && pair.passMarks
                    ? pair.passMarks
                    : Math.round(combinedFull * 0.33 * 100) / 100;

            const isPass = combinedObtained >= combinedPass;
            const combinedPercentage = combinedFull > 0
                ? Math.round((combinedObtained / combinedFull) * 10000 + 0.0001) / 100
                : 0;

            // Scale to 100 marks for grading
            const scaledTo100 = (combinedFull > 0)
                ? (combinedObtained / combinedFull) * 100
                : combinedObtained / 2;

            const gradeInfo = calculateSubjectGrade(scaledTo100, 100, customRules);
            const finalGrade = isPass ? gradeInfo.grade : "F";
            const finalGP = isPass && finalGrade !== "F" ? gradeInfo.gradePoint : 0.0;

            const isOptional = p1Result.subject.is_optional || p2Result.subject.is_optional;

            pairedResults.push({
                name: pair.name,
                paper1Subject: p1Result.subject,
                paper2Subject: p2Result.subject,
                paper1Obtained: p1Obtained,
                paper2Obtained: p2Obtained,
                totalObtained: combinedObtained,
                totalFullMarks: combinedFull,
                passMarks: combinedPass,
                percentage: combinedPercentage,
                grade: finalGrade,
                gradePoint: finalGP,
                isPass: isPass && finalGrade !== "F",
                isOptional,
            });
        }
    }

    // Process unpaired subjects
    const unpairedResults = subjectResults.filter((r) => !usedSubjectIds.has(r.subject.id));

    // Mandatory vs Optional units
    const mandatoryPaired = pairedResults.filter((p) => !p.isOptional);
    const optionalPaired = pairedResults.filter((p) => p.isOptional);

    const mandatoryUnpaired = unpairedResults.filter((r) => !r.subject.is_optional);
    const optionalUnpaired = unpairedResults.filter((r) => r.subject.is_optional);

    const totalMandatoryCount = mandatoryPaired.length + mandatoryUnpaired.length;

    // Failure checks
    const failedMandatoryPaired = mandatoryPaired.filter((p) => !p.isPass || p.grade === "F" || p.gradePoint === 0);
    const failedMandatoryUnpaired = mandatoryUnpaired.filter((r) => r.grade === "F" || r.gradePoint === 0);
    const failedMandatoryCount = failedMandatoryPaired.length + failedMandatoryUnpaired.length;
    const hasFailed = failedMandatoryCount > 0;

    let baseGpa = 0;
    let gpa = 0;

    if (totalMandatoryCount > 0) {
        const mandatoryGpSum =
            mandatoryPaired.reduce((sum, p) => sum + p.gradePoint, 0) +
            mandatoryUnpaired.reduce((sum, r) => sum + r.gradePoint, 0);

        baseGpa = Math.min(5.0, Math.round((mandatoryGpSum / totalMandatoryCount) * 100 + 0.0001) / 100);

        // 4th optional subject extra points (points above 2.00)
        let extraPoints = 0;
        optionalPaired.forEach((opt) => {
            if (opt.gradePoint > 2.0) extraPoints += opt.gradePoint - 2.0;
        });
        optionalUnpaired.forEach((opt) => {
            if (opt.gradePoint > 2.0) extraPoints += opt.gradePoint - 2.0;
        });

        const totalGpWithOptional = mandatoryGpSum + extraPoints;
        gpa = Math.min(5.0, Math.round((totalGpWithOptional / totalMandatoryCount) * 100 + 0.0001) / 100);
    }

    const displayGpa = hasFailed ? 0.0 : gpa;
    const finalGrade = hasFailed ? "F" : getGradeFromGpa(gpa);

    return {
        student,
        subjects: subjectResults,
        pairedSubjects: pairedResults,
        totalMarks: Math.round(totalObtained * 100 + 0.0001) / 100,
        totalFullMarks: totalFull,
        percentage,
        baseGpa,
        gpa,
        displayGpa,
        grade: finalGrade,
        failedSubjectCount: failedMandatoryCount,
        evaluationMode: "board_standard",
    };
}

/**
 * Calculate final combined result across semesters (Terms 1, 2, 3)
 */
export function calculateStudentFinalSummary(
    student: Student,
    applicableSubjects: Subject[],
    semesterResultsMap: Record<number, StudentRankedResult | undefined>,
    weights: Record<number, number> = SEMESTER_WEIGHTS
): StudentRankedResult {
    let finalTotalMarks = 0;
    let weightedGpaSum = 0;
    let weightedBaseGpaSum = 0;
    let actualWeightSum = 0;
    const breakdown: SemesterResultBreakdown[] = [];

    for (const term of [1, 2, 3]) {
        const w = weights[term] ?? (term === 3 ? 0.5 : 0.25);
        const sr = semesterResultsMap[term];
        if (sr) {
            const wm = Math.round(sr.totalMarks * w * 100 + 0.0001) / 100;
            const wg = Math.round(sr.gpa * w * 100 + 0.0001) / 100;
            const wbg = Math.round(sr.baseGpa * w * 100 + 0.0001) / 100;

            finalTotalMarks += wm;
            weightedGpaSum += wg;
            weightedBaseGpaSum += wbg;
            actualWeightSum += w;

            breakdown.push({
                term,
                totalMarks: sr.totalMarks,
                totalFullMarks: sr.totalFullMarks,
                percentage: sr.percentage,
                baseGpa: sr.baseGpa,
                gpa: sr.gpa,
                displayGpa: sr.displayGpa,
                grade: sr.grade,
                weight: Math.round(w * 100),
            });
        }
    }

    finalTotalMarks =
        actualWeightSum > 0
            ? Math.round((finalTotalMarks / actualWeightSum) * 100 + 0.0001) / 100
            : Math.round(finalTotalMarks * 100 + 0.0001) / 100;
    const weightedFullFromBreakdown =
        actualWeightSum > 0
            ? Math.round(
                  (breakdown.reduce((sum, b) => sum + b.totalFullMarks * (b.weight / 100), 0) / actualWeightSum) * 100 +
                      0.0001
              ) / 100
            : 0;
    const finalTotalFull =
        weightedFullFromBreakdown > 0
            ? weightedFullFromBreakdown
            : applicableSubjects.reduce((sum, s) => sum + s.full_marks, 0);
    const finalPercentage = finalTotalFull > 0
        ? Math.round((finalTotalMarks / finalTotalFull) * 10000 + 0.0001) / 100
        : 0;

    const normalizedGpa = actualWeightSum > 0
        ? Math.round((weightedGpaSum / actualWeightSum) * 100 + 0.0001) / 100
        : 0;
    const normalizedBaseGpa = actualWeightSum > 0
        ? Math.round((weightedBaseGpaSum / actualWeightSum) * 100 + 0.0001) / 100
        : 0;

    const hasAnyFailedSemester = breakdown.some((b) => b.grade === "F");
    const finalGrade = hasAnyFailedSemester ? "F" : (normalizedGpa > 0 ? getGradeFromGpa(normalizedGpa) : "F");

    return {
        student,
        subjects: [],
        totalMarks: finalTotalMarks,
        totalFullMarks: finalTotalFull,
        percentage: finalPercentage,
        baseGpa: normalizedBaseGpa,
        gpa: normalizedGpa,
        displayGpa: hasAnyFailedSemester ? 0.0 : normalizedGpa,
        grade: finalGrade,
        semesterBreakdown: breakdown,
        failedSubjectCount: hasAnyFailedSemester ? breakdown.filter((b) => b.grade === "F").length : 0,
    };
}

/**
 * Deterministic 4-Tier Student Ranking Algorithm
 */
export function sortAndRankStudentResults(
    results: StudentRankedResult[],
    isFinalExam: boolean = false
): StudentRankedResult[] {
    const isFailed = (r: StudentRankedResult) => r.grade === "F" || r.displayGpa === 0;

    const getRawInternalGpa = (r: StudentRankedResult) => {
        if (r.gpa > 0) return r.gpa;
        if (r.subjects && r.subjects.length > 0) {
            const mandatory = r.subjects.filter((s) => !s.subject.is_optional);
            const pool = mandatory.length > 0 ? mandatory : r.subjects;
            const sumGp = pool.reduce((sum, s) => sum + s.gradePoint, 0);
            return Math.round((sumGp / pool.length) * 100 + 0.0001) / 100;
        }
        return 0;
    };

    const sorted = [...results].sort((a, b) => {
        const aFail = isFailed(a);
        const bFail = isFailed(b);

        // Priority 1: Passing students rank before failing students
        if (!aFail && bFail) return -1;
        if (aFail && !bFail) return 1;

        // Both passed: sort by GPA -> Total Marks -> Attendance -> Roll
        if (!aFail && !bFail) {
            if (b.gpa !== a.gpa) return b.gpa - a.gpa;
            if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;
            const attDiff = (b.attendanceCount || 0) - (a.attendanceCount || 0);
            if (attDiff !== 0) return attDiff;
            return compareStudentRoll(a.student.roll, b.student.roll);
        }

        // Both failed: fewer failed subjects comes first
        if (!isFinalExam) {
            const aFailCount = a.failedSubjectCount || 0;
            const bFailCount = b.failedSubjectCount || 0;
            if (aFailCount !== bFailCount) return aFailCount - bFailCount;
        }

        // Internal raw GPA comparison for failed students
        const aRaw = getRawInternalGpa(a);
        const bRaw = getRawInternalGpa(b);
        if (bRaw !== aRaw) return bRaw - aRaw;

        // Total marks comparison
        if (b.totalMarks !== a.totalMarks) return b.totalMarks - a.totalMarks;

        // Attendance tie-breaker
        const attDiff = (b.attendanceCount || 0) - (a.attendanceCount || 0);
        if (attDiff !== 0) return attDiff;

        return compareStudentRoll(a.student.roll, b.student.roll);
    });

    // Assign rank positions with tie preservation
    let currentRank = 1;
    sorted.forEach((r, i) => {
        if (i === 0) {
            r.position = 1;
        } else {
            const prev = sorted[i - 1];
            const aFail = isFailed(r);
            const bFail = isFailed(prev);

            let isSameRank = false;
            if (!aFail && !bFail) {
                isSameRank =
                    r.gpa === prev.gpa &&
                    r.totalMarks === prev.totalMarks &&
                    (r.attendanceCount || 0) === (prev.attendanceCount || 0);
            } else if (aFail && bFail) {
                const rRaw = getRawInternalGpa(r);
                const pRaw = getRawInternalGpa(prev);
                isSameRank =
                    (r.failedSubjectCount || 0) === (prev.failedSubjectCount || 0) &&
                    rRaw === pRaw &&
                    r.totalMarks === prev.totalMarks &&
                    (r.attendanceCount || 0) === (prev.attendanceCount || 0);
            }

            if (isSameRank) {
                r.position = prev.position;
            } else {
                currentRank = i + 1;
                r.position = currentRank;
            }
        }
    });

    return sorted;
}

/**
 * Format ordinal position suffix (1st, 2nd, 3rd, 4th, etc.)
 */
export function getPositionSuffix(position?: number): string {
    if (!position || position <= 0) return "-";
    const mod100 = position % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${position}th`;
    const mod10 = position % 10;
    if (mod10 === 1) return `${position}st`;
    if (mod10 === 2) return `${position}nd`;
    if (mod10 === 3) return `${position}rd`;
    return `${position}th`;
}

/**
 * Grade Badge Styling Helper
 */
export function getGradeBadgeStyle(grade: string): { bg: string; text: string; border: string } {
    switch (grade.toUpperCase()) {
        case "A+":
            return { bg: "bg-success-soft", text: "text-success font-bold", border: "border-success/30" };
        case "A":
            return { bg: "bg-primary-soft", text: "text-primary font-bold", border: "border-primary/30" };
        case "A-":
        case "B":
            return { bg: "bg-info-soft", text: "text-info font-bold", border: "border-info/30" };
        case "C":
        case "D":
            return { bg: "bg-warning-soft", text: "text-warning font-bold", border: "border-warning/30" };
        case "F":
        default:
            return { bg: "bg-error-soft", text: "text-destructive font-bold", border: "border-destructive/30" };
    }
}

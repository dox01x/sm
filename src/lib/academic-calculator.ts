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
import { ALL_DEFAULT_GRADING, DEFAULT_SEMESTER_WEIGHT_PERCENTS, SEMESTER_WEIGHTS } from "@/lib/constants/exam-defaults";
import { compareStudentRoll } from "@/lib/class-normalization";

export interface EffectiveExamMarksConfig {
    fullMarks: number;
    passMarks: number;
    weightPercent: number;
}

export interface EffectiveExamComponents {
    hasTheory: boolean;
    hasMcq: boolean;
    hasPractical: boolean;
    theoryMarks: number;
    mcqMarks: number;
    practicalMarks: number;
}

export type BoardComponentKey = "CQ" | "MCQ" | "Practical";

export interface ComponentPassCheckResult {
    enforced: boolean;
    passed: boolean;
    failedComponents: BoardComponentKey[];
    theoryPassMark: number;
    mcqPassMark: number;
    practicalPassMark: number;
}

/**
 * Computes the official Bangladesh Board (SSC/Dakhil) component pass mark (33% rounded):
 * 70 -> 23, 30 -> 10, 50 -> 17, 25 -> 8, 140 -> 46, 60 -> 20, 100 -> 33, 200 -> 66.
 */
export function calculateComponentPassThreshold(maxMarks: number): number {
    if (!Number.isFinite(maxMarks) || maxMarks <= 0) return 0;
    if (maxMarks < 1) return roundToTwoDecimals(maxMarks * DEFAULT_PASS_MARKS_RATIO);
    return Math.max(1, Math.round(maxMarks * DEFAULT_PASS_MARKS_RATIO));
}

/**
 * Evaluates separate CQ (Theory), MCQ, and Practical passing rules under
 * Bangladesh Board Standard (SSC/Dakhil) regulations.
 * Only enforced when `enforce !== false` and the subject (or combined pair)
 * defines 2 or more active components (e.g., CQ + MCQ, or CQ + MCQ + Practical).
 */
export function evaluateBoardComponentPass(params: {
    components?: EffectiveExamComponents | null;
    theoryObtained: number | null | undefined;
    mcqObtained: number | null | undefined;
    practicalObtained: number | null | undefined;
    /** Optional overall obtained total; if > 0 while all component columns are null (legacy simple-mode mark), skip component fail. */
    totalObtained?: number | null | undefined;
    enforce?: boolean;
}): ComponentPassCheckResult {
    const c = params.components;
    if (params.enforce === false || !c) {
        return {
            enforced: false,
            passed: true,
            failedComponents: [],
            theoryPassMark: 0,
            mcqPassMark: 0,
            practicalPassMark: 0,
        };
    }

    // Legacy simple-mode rows have all component columns null with a recorded total > 0;
    // do not falsely fail them as 0 CQ / 0 MCQ when Detailed Marks is toggled on later.
    const allComponentsUnrecorded =
        params.theoryObtained == null &&
        params.mcqObtained == null &&
        params.practicalObtained == null;
    if (allComponentsUnrecorded && Number(params.totalObtained ?? 0) > 0) {
        return {
            enforced: false,
            passed: true,
            failedComponents: [],
            theoryPassMark: 0,
            mcqPassMark: 0,
            practicalPassMark: 0,
        };
    }

    const hasTheory = Boolean(c.hasTheory && c.theoryMarks > 0);
    const hasMcq = Boolean(c.hasMcq && c.mcqMarks > 0);
    const hasPractical = Boolean(c.hasPractical && c.practicalMarks > 0);
    const activeCount = (hasTheory ? 1 : 0) + (hasMcq ? 1 : 0) + (hasPractical ? 1 : 0);

    if (activeCount < 2) {
        return {
            enforced: false,
            passed: true,
            failedComponents: [],
            theoryPassMark: 0,
            mcqPassMark: 0,
            practicalPassMark: 0,
        };
    }

    const theoryPassMark = hasTheory ? calculateComponentPassThreshold(c.theoryMarks) : 0;
    const mcqPassMark = hasMcq ? calculateComponentPassThreshold(c.mcqMarks) : 0;
    const practicalPassMark = hasPractical ? calculateComponentPassThreshold(c.practicalMarks) : 0;

    const failedComponents: BoardComponentKey[] = [];
    if (hasTheory && (params.theoryObtained ?? 0) + 1e-6 < theoryPassMark) {
        failedComponents.push("CQ");
    }
    if (hasMcq && (params.mcqObtained ?? 0) + 1e-6 < mcqPassMark) {
        failedComponents.push("MCQ");
    }
    if (hasPractical && (params.practicalObtained ?? 0) + 1e-6 < practicalPassMark) {
        failedComponents.push("Practical");
    }

    return {
        enforced: true,
        passed: failedComponents.length === 0,
        failedComponents,
        theoryPassMark,
        mcqPassMark,
        practicalPassMark,
    };
}

/**
 * Rounds a numeric value to the nearest 2 decimal places (half-away-from-zero)
 * so displayed and stored values remain as close as possible to the exact number
 * without IEEE-754 drift (e.g., 16.6666 -> 16.67, 1.005 -> 1.01, 24.9975 -> 25).
 */
export function roundToTwoDecimals(value: number): number {
    if (!Number.isFinite(value)) return 0;
    const rounded = Math.round(Math.abs(value) * 100 + 1e-9) / 100;
    if (rounded === 0) return 0;
    return value < 0 ? -rounded : rounded;
}

/**
 * Formats any numeric value to exactly 2 decimal places using nearest rounding
 * (e.g., 100 -> "100.00", 16.5 -> "16.50", 16.6666 -> "16.67").
 */
export function formatTwoDecimals(value: number): string {
    return roundToTwoDecimals(value).toFixed(2);
}

/**
 * Proportionally scales enabled mark components (theory, mcq, practical) to a
 * target fullMarks value, rounding each component to 2 decimal places and
 * absorbing any +/-0.01 rounding residual into the largest active component
 * so their sum matches targetFullMarks exactly.
 */
export function scaleComponentsToFullMarks(
    targetFullMarks: number,
    source: {
        hasTheory: boolean;
        hasMcq: boolean;
        hasPractical: boolean;
        theoryMarks: number;
        mcqMarks: number;
        practicalMarks: number;
    }
): EffectiveExamComponents {
    const safeFull = roundToTwoDecimals(Math.max(0, targetFullMarks));
    const hasTheory = Boolean(source.hasTheory && source.theoryMarks > 0);
    const hasMcq = Boolean(source.hasMcq && source.mcqMarks > 0);
    const hasPractical = Boolean(source.hasPractical && source.practicalMarks > 0);

    const activeTotal =
        (hasTheory ? source.theoryMarks : 0) +
        (hasMcq ? source.mcqMarks : 0) +
        (hasPractical ? source.practicalMarks : 0);

    if (safeFull <= 0 || activeTotal <= 0) {
        return {
            hasTheory: safeFull > 0,
            hasMcq: false,
            hasPractical: false,
            theoryMarks: safeFull,
            mcqMarks: 0,
            practicalMarks: 0,
        };
    }

    const ratio = safeFull / activeTotal;
    let theoryMarks = hasTheory ? roundToTwoDecimals(source.theoryMarks * ratio) : 0;
    let mcqMarks = hasMcq ? roundToTwoDecimals(source.mcqMarks * ratio) : 0;
    let practicalMarks = hasPractical ? roundToTwoDecimals(source.practicalMarks * ratio) : 0;

    const sum = roundToTwoDecimals(theoryMarks + mcqMarks + practicalMarks);
    const diff = roundToTwoDecimals(safeFull - sum);

    if (Math.abs(diff) >= 0.005) {
        const candidates: Array<{ key: "theory" | "mcq" | "practical"; val: number }> = [];
        if (hasTheory) candidates.push({ key: "theory", val: theoryMarks });
        if (hasMcq) candidates.push({ key: "mcq", val: mcqMarks });
        if (hasPractical) candidates.push({ key: "practical", val: practicalMarks });
        candidates.sort((a, b) => b.val - a.val);
        const primary = candidates[0]?.key;
        if (primary === "theory") theoryMarks = roundToTwoDecimals(Math.max(0, theoryMarks + diff));
        else if (primary === "mcq") mcqMarks = roundToTwoDecimals(Math.max(0, mcqMarks + diff));
        else if (primary === "practical") practicalMarks = roundToTwoDecimals(Math.max(0, practicalMarks + diff));
    }

    return {
        hasTheory: hasTheory && theoryMarks > 0,
        hasMcq: hasMcq && mcqMarks > 0,
        hasPractical: hasPractical && practicalMarks > 0,
        theoryMarks,
        mcqMarks,
        practicalMarks,
    };
}

type ExamSubjectConfigMarksSlice = Pick<ExamSubjectConfig, "full_marks" | "weight_percent"> &
    Partial<
        Pick<
            ExamSubjectConfig,
            | "pass_marks"
            | "has_theory"
            | "has_mcq"
            | "has_practical"
            | "theory_marks"
            | "mcq_marks"
            | "practical_marks"
        >
    >;

/**
 * Resolves the effective Theory / MCQ / Practical flags and mark caps for a
 * subject in a specific exam, preferring `exam_subject_config` over legacy
 * subject-level defaults.
 */
export function resolveEffectiveExamComponents(params: {
    subject?: Partial<
        Pick<
            Subject,
            | "full_marks"
            | "has_theory"
            | "has_mcq"
            | "has_practical"
            | "theory_marks"
            | "mcq_marks"
            | "practical_marks"
        >
    > | null;
    examConfig?: ExamSubjectConfigMarksSlice | null;
    effectiveFullMarks?: number;
}): EffectiveExamComponents {
    const cfg = params.examConfig;
    const sub = params.subject;

    const hasExplicitConfigBreakdown =
        cfg != null &&
        (cfg.theory_marks != null ||
            cfg.mcq_marks != null ||
            cfg.practical_marks != null ||
            cfg.has_theory != null ||
            cfg.has_mcq != null ||
            cfg.has_practical != null);

    const targetFull = roundToTwoDecimals(
        params.effectiveFullMarks && params.effectiveFullMarks > 0
            ? params.effectiveFullMarks
            : cfg && Number(cfg.full_marks) > 0
              ? Number(cfg.full_marks)
              : sub && Number(sub.full_marks) > 0
                ? Number(sub.full_marks)
                : 100
    );

    if (hasExplicitConfigBreakdown && cfg) {
        const cfgTheory = roundToTwoDecimals(Math.max(0, Number(cfg.theory_marks ?? 0)));
        const cfgMcq = roundToTwoDecimals(Math.max(0, Number(cfg.mcq_marks ?? 0)));
        const cfgPractical = roundToTwoDecimals(Math.max(0, Number(cfg.practical_marks ?? 0)));
        const hasTheory = cfg.has_theory ?? cfgTheory > 0;
        const hasMcq = cfg.has_mcq ?? cfgMcq > 0;
        const hasPractical = cfg.has_practical ?? cfgPractical > 0;
        const cfgSum = roundToTwoDecimals(
            (hasTheory ? cfgTheory : 0) +
                (hasMcq ? cfgMcq : 0) +
                (hasPractical ? cfgPractical : 0)
        );

        if (cfgSum > 0 && Math.abs(cfgSum - targetFull) < 0.01) {
            return {
                hasTheory: Boolean(hasTheory && cfgTheory > 0),
                hasMcq: Boolean(hasMcq && cfgMcq > 0),
                hasPractical: Boolean(hasPractical && cfgPractical > 0),
                theoryMarks: hasTheory ? cfgTheory : 0,
                mcqMarks: hasMcq ? cfgMcq : 0,
                practicalMarks: hasPractical ? cfgPractical : 0,
            };
        }

        if (cfgSum > 0) {
            return scaleComponentsToFullMarks(targetFull, {
                hasTheory: Boolean(hasTheory),
                hasMcq: Boolean(hasMcq),
                hasPractical: Boolean(hasPractical),
                theoryMarks: cfgTheory,
                mcqMarks: cfgMcq,
                practicalMarks: cfgPractical,
            });
        }
    }

    if (sub) {
        const subTheory = roundToTwoDecimals(Math.max(0, Number(sub.theory_marks ?? 0)));
        const subMcq = roundToTwoDecimals(Math.max(0, Number(sub.mcq_marks ?? 0)));
        const subPractical = roundToTwoDecimals(Math.max(0, Number(sub.practical_marks ?? 0)));
        const hasTheory = sub.has_theory ?? subTheory > 0;
        const hasMcq = sub.has_mcq ?? subMcq > 0;
        const hasPractical = sub.has_practical ?? subPractical > 0;
        return scaleComponentsToFullMarks(targetFull, {
            hasTheory: Boolean(hasTheory),
            hasMcq: Boolean(hasMcq),
            hasPractical: Boolean(hasPractical),
            theoryMarks: subTheory,
            mcqMarks: subMcq,
            practicalMarks: subPractical,
        });
    }

    return {
        hasTheory: targetFull > 0,
        hasMcq: false,
        hasPractical: false,
        theoryMarks: targetFull,
        mcqMarks: 0,
        practicalMarks: 0,
    };
}

export const DEFAULT_PASS_MARKS_RATIO = 0.33;

/**
 * Computes the weighted full marks contribution for a single exam and the
 * combined term total when paired with its sibling exam (MCT + Semester).
 */
export function computeCombinedWeightedMarks(params: {
    ownFullMarks: number;
    ownWeightPercent: number;
    pairedFullMarks?: number | null;
    pairedWeightPercent?: number | null;
}): {
    ownWeighted: number;
    pairedWeighted: number;
    combinedWeighted: number;
    autoPassMarks: number;
} {
    const ownWeighted =
        Number.isFinite(params.ownFullMarks) &&
        params.ownFullMarks > 0 &&
        Number.isFinite(params.ownWeightPercent) &&
        params.ownWeightPercent > 0
            ? roundToTwoDecimals((params.ownFullMarks * params.ownWeightPercent) / 100)
            : 0;
    const pairedWeighted =
        params.pairedFullMarks != null &&
        Number.isFinite(params.pairedFullMarks) &&
        params.pairedFullMarks > 0 &&
        params.pairedWeightPercent != null &&
        Number.isFinite(params.pairedWeightPercent) &&
        params.pairedWeightPercent > 0
            ? roundToTwoDecimals((params.pairedFullMarks * params.pairedWeightPercent) / 100)
            : 0;
    const combinedWeighted = roundToTwoDecimals(ownWeighted + pairedWeighted);
    const autoPassMarks = roundToTwoDecimals(combinedWeighted * DEFAULT_PASS_MARKS_RATIO);
    return { ownWeighted, pairedWeighted, combinedWeighted, autoPassMarks };
}

/**
 * Resolves the true full_marks and pass_marks for a subject in a specific exam,
 * respecting per-exam overrides in `exam_subject_config`.
 *
 * When a Semester exam is paired with an MCT exam in the same term
 * (`isCombinedWithMct === true`), `fullMarks` is the combined weighted sum
 * (`mct_full * mct_weight% + sem_full * sem_weight%`), and the Semester row's
 * `pass_marks` represents the combined term passing threshold directly
 * (defaulting to 33% of the combined weighted total).
 */
export function resolveEffectiveExamSubjectMarks(params: {
    subject: Pick<Subject, "full_marks" | "pass_marks">;
    exam?: Pick<Exam, "exam_type"> | null;
    examConfig?: ExamSubjectConfigMarksSlice | null;
    pairedMctConfig?: ExamSubjectConfigMarksSlice | null;
    isCombinedWithMct?: boolean;
    /**
     * When `false`, returns the raw exam paper full marks without multiplying
     * by `weight_percent` (used for marks entry and raw paper display so marks
     * aren't double-weighted during later result aggregation). Defaults to `true`.
     */
    applyWeight?: boolean;
}): EffectiveExamMarksConfig {
    const baseFull = Number(params.subject.full_marks) > 0 ? roundToTwoDecimals(Number(params.subject.full_marks)) : 100;
    const basePass =
        Number(params.subject.pass_marks) > 0
            ? roundToTwoDecimals(Number(params.subject.pass_marks))
            : roundToTwoDecimals(baseFull * DEFAULT_PASS_MARKS_RATIO);
    const basePassRatio = baseFull > 0 ? Math.min(1, Math.max(0, basePass / baseFull)) : DEFAULT_PASS_MARKS_RATIO;

    const hasExplicitExamPass =
        params.examConfig?.pass_marks != null &&
        Number.isFinite(Number(params.examConfig.pass_marks)) &&
        Number(params.examConfig.pass_marks) >= 0;

    if (params.isCombinedWithMct) {
        const mctW = params.pairedMctConfig?.weight_percent ?? 100;
        const semW = params.examConfig?.weight_percent ?? 100;
        const mctFull =
            params.pairedMctConfig && Number(params.pairedMctConfig.full_marks) > 0
                ? Number(params.pairedMctConfig.full_marks)
                : 0;
        const semFull =
            params.examConfig && Number(params.examConfig.full_marks) > 0
                ? Number(params.examConfig.full_marks)
                : 0;
        const computedCombinedFull =
            mctFull > 0 && semFull > 0
                ? roundToTwoDecimals(mctFull * (mctW / 100) + semFull * (semW / 100))
                : semFull > 0
                  ? roundToTwoDecimals(semFull * (semW / 100))
                  : mctFull > 0
                    ? roundToTwoDecimals(mctFull * (mctW / 100))
                    : baseFull;
        const fullMarks = computedCombinedFull > 0 ? computedCombinedFull : baseFull;

        // Semester examConfig.pass_marks stores the combined term pass threshold directly
        // (auto-calculated at 33% of combined weighted full marks, optionally customized).
        // Guard against legacy/stale rows where pass_marks was saved from the uncombined
        // Semester paper alone (e.g., 26 or 26.40 = 33% of 80 before pairing with 20 MCT -> 100).
        const combinedAutoPass = roundToTwoDecimals(fullMarks * DEFAULT_PASS_MARKS_RATIO);
        const semWeighted =
            semFull > 0 ? roundToTwoDecimals(semFull * (semW / 100)) : 0;
        const mctWeighted =
            mctFull > 0 ? roundToTwoDecimals(mctFull * (mctW / 100)) : 0;
        const uncombinedSemAutoPass = roundToTwoDecimals(
            semWeighted * DEFAULT_PASS_MARKS_RATIO
        );
        const rawExamPass = hasExplicitExamPass
            ? roundToTwoDecimals(Math.min(fullMarks, Math.max(0, Number(params.examConfig!.pass_marks))))
            : null;
        const isStaleUncombinedSemesterPass =
            rawExamPass !== null &&
            mctWeighted > 0 &&
            semWeighted > 0 &&
            rawExamPass < combinedAutoPass - 0.01 &&
            (Math.abs(rawExamPass - uncombinedSemAutoPass) <= 0.6 ||
                Math.abs(rawExamPass - Math.round(uncombinedSemAutoPass)) <= 0.05 ||
                Math.abs(rawExamPass - Math.floor(uncombinedSemAutoPass)) <= 0.05);

        const passMarks =
            rawExamPass !== null && !isStaleUncombinedSemesterPass
                ? rawExamPass
                : Math.abs(fullMarks - baseFull) < 0.01
                  ? Math.max(basePass, combinedAutoPass)
                  : combinedAutoPass;

        return { fullMarks, passMarks, weightPercent: roundToTwoDecimals(semW) };
    }

    const semW = params.examConfig?.weight_percent ?? 100;
    const configuredFull =
        params.examConfig && Number(params.examConfig.full_marks) > 0
            ? roundToTwoDecimals(Number(params.examConfig.full_marks))
            : baseFull;

    // For standalone MCT exams or raw exam paper entry/display (`applyWeight: false`),
    // evaluate against configured full_marks directly without scaling by weight_percent.
    const isMct = params.exam?.exam_type === "mct";
    const shouldScale = params.applyWeight !== false && !isMct;
    const effectiveWeight = shouldScale ? roundToTwoDecimals(semW) : 100;
    const scaledFull =
        effectiveWeight !== 100
            ? roundToTwoDecimals(configuredFull * (effectiveWeight / 100))
            : configuredFull;
    const fullMarks = scaledFull > 0 ? scaledFull : baseFull;

    let passMarks: number;
    if (isMct) {
        // MCT exams do not have a separate manual pass threshold; standalone MCT evaluation uses 33%.
        passMarks = roundToTwoDecimals(fullMarks * DEFAULT_PASS_MARKS_RATIO);
    } else if (hasExplicitExamPass) {
        const rawExamPass = Number(params.examConfig!.pass_marks);
        // When viewing an uncombined raw weighted Semester paper (applyWeight === false & semW < 100),
        // examConfig.pass_marks stores the combined-term pass mark (e.g. 33 out of 100 combined)
        // which would be inflated on an 80-mark raw paper; fall back to 33% of raw paper fullMarks.
        if (params.applyWeight === false && semW < 100 && rawExamPass > roundToTwoDecimals(fullMarks * DEFAULT_PASS_MARKS_RATIO) + 0.01) {
            passMarks = roundToTwoDecimals(fullMarks * DEFAULT_PASS_MARKS_RATIO);
        } else {
            passMarks = roundToTwoDecimals(Math.min(fullMarks, Math.max(0, rawExamPass)));
        }
    } else {
        passMarks =
            Math.abs(fullMarks - baseFull) < 0.01
                ? basePass
                : roundToTwoDecimals(fullMarks * basePassRatio);
    }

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
    failedComponents?: BoardComponentKey[];
    componentConfig?: EffectiveExamComponents;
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
    effectivePassMarks?: number;
    weightedObtained: number;
    weightedFull: number;
    mctObtained?: number;
    semesterObtained?: number;
    isPaired?: boolean;
    pairedGroupName?: string;
    componentConfig?: EffectiveExamComponents;
    failedComponents?: BoardComponentKey[];
    isAbsentOrExpelled?: boolean;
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
    const belowCustomPass = hasCustomPassMarks && safeObtained + 1e-6 < passMarks;

    // Use custom database rules if available, matching any exact custom marks_category
    // (including custom scales like 20, 30, 40, 60, 80, 200 created in GradingTab).
    // When no exact category match exists, evaluate percentage against the 100-point scale
    // so e.g. 8/10 (80%) grades as A+, never 8/25 (F).
    const exactCustomRules =
        customRules && customRules.length > 0
            ? customRules.filter((r) => Math.abs(r.marks_category - validFullMarks) < 0.01)
            : [];
    const exactCategory =
        validFullMarks === 25 || validFullMarks === 50 || validFullMarks === 75 || validFullMarks === 100
            ? validFullMarks
            : 100;
    const rulesToUse = (customRules && customRules.length > 0)
        ? (exactCustomRules.length > 0
            ? exactCustomRules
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
            validFullMarks !== 100 &&
            (exactCustomRules.length > 0 || (exactCategory <= 75 && validFullMarks === exactCategory)) &&
            sorted.every((r) => r.max_marks <= validFullMarks + 0.01);
        const compareVal = usesRaw ? safeObtained : percentage;
        const meetsPassThreshold = hasCustomPassMarks
            ? safeObtained + 1e-6 >= passMarks && percentage + 1e-6 >= 33
            : percentage + 1e-6 >= 33;
        const lowestPassingRule = [...sorted]
            .reverse()
            .find((r) => r.grade !== "F" && r.grade_point > 0);

        const resolveMatchedRule = (r: (typeof sorted)[number]) => {
            if (
                (r.grade === "F" || r.grade_point <= 0) &&
                meetsPassThreshold &&
                percentage + 1e-6 >= 33 &&
                lowestPassingRule
            ) {
                return {
                    grade: lowestPassingRule.grade,
                    gradePoint: lowestPassingRule.grade_point,
                    isPass: true,
                    percentage,
                };
            }
            return {
                grade: r.grade,
                gradePoint: r.grade_point,
                isPass: r.grade !== "F" && r.grade_point > 0,
                percentage,
            };
        };

        for (const r of sorted) {
            if (compareVal >= r.min_marks && compareVal <= r.max_marks) {
                return resolveMatchedRule(r);
            }
        }

        for (const r of sorted) {
            if (compareVal >= r.min_marks) {
                return resolveMatchedRule(r);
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
    customRules?: GradingRule[],
    options?: { enforceComponentPass?: boolean }
): StudentRankedResult {
    const enforceComponentPass = options?.enforceComponentPass !== false;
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

    const activePairs =
        pairsConfig != null
            ? pairsConfig.filter((p) => p.enabled !== false)
            : DEFAULT_BOARD_SUBJECT_PAIRS;

    const resolvePaperTheoryObtained = (r: StudentSubjectCalculation): number | null => {
        if (r.mark?.theory != null) return r.mark.theory;
        const c = r.componentConfig;
        if (c && c.hasTheory && !c.hasMcq && !c.hasPractical && r.mark?.total != null) {
            return r.semesterObtained ?? r.mark.total;
        }
        return null;
    };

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
            const hasExplicitPaperPass =
                typeof p1Result.effectivePassMarks === "number" &&
                Number.isFinite(p1Result.effectivePassMarks) &&
                p1Result.effectivePassMarks > 0 &&
                typeof p2Result.effectivePassMarks === "number" &&
                Number.isFinite(p2Result.effectivePassMarks) &&
                p2Result.effectivePassMarks > 0;
            const derivedPass = hasExplicitPaperPass
                ? roundToTwoDecimals(p1Result.effectivePassMarks! + p2Result.effectivePassMarks!)
                : null;
            const combinedPass =
                derivedPass != null
                    ? derivedPass
                    : pair.fullMarks && combinedFull === pair.fullMarks && pair.passMarks
                        ? pair.passMarks
                        : roundToTwoDecimals(combinedFull * DEFAULT_PASS_MARKS_RATIO);

            // Board Standard separate CQ / MCQ / Practical pass across combined pair
            const combinedComponentConfig: EffectiveExamComponents | undefined =
                p1Result.componentConfig || p2Result.componentConfig
                    ? {
                          hasTheory: Boolean(
                              (p1Result.componentConfig?.hasTheory && p1Result.componentConfig.theoryMarks > 0) ||
                                  (p2Result.componentConfig?.hasTheory && p2Result.componentConfig.theoryMarks > 0)
                          ),
                          hasMcq: Boolean(
                              (p1Result.componentConfig?.hasMcq && p1Result.componentConfig.mcqMarks > 0) ||
                                  (p2Result.componentConfig?.hasMcq && p2Result.componentConfig.mcqMarks > 0)
                          ),
                          hasPractical: Boolean(
                              (p1Result.componentConfig?.hasPractical && p1Result.componentConfig.practicalMarks > 0) ||
                                  (p2Result.componentConfig?.hasPractical && p2Result.componentConfig.practicalMarks > 0)
                          ),
                          theoryMarks: roundToTwoDecimals(
                              (p1Result.componentConfig?.hasTheory ? p1Result.componentConfig.theoryMarks : 0) +
                                  (p2Result.componentConfig?.hasTheory ? p2Result.componentConfig.theoryMarks : 0)
                          ),
                          mcqMarks: roundToTwoDecimals(
                              (p1Result.componentConfig?.hasMcq ? p1Result.componentConfig.mcqMarks : 0) +
                                  (p2Result.componentConfig?.hasMcq ? p2Result.componentConfig.mcqMarks : 0)
                          ),
                          practicalMarks: roundToTwoDecimals(
                              (p1Result.componentConfig?.hasPractical ? p1Result.componentConfig.practicalMarks : 0) +
                                  (p2Result.componentConfig?.hasPractical ? p2Result.componentConfig.practicalMarks : 0)
                          ),
                      }
                    : undefined;

            const p1Theory = resolvePaperTheoryObtained(p1Result);
            const p2Theory = resolvePaperTheoryObtained(p2Result);
            const combinedCompCheck = evaluateBoardComponentPass({
                components: combinedComponentConfig,
                theoryObtained:
                    p1Theory != null || p2Theory != null
                        ? roundToTwoDecimals((p1Theory ?? 0) + (p2Theory ?? 0))
                        : null,
                mcqObtained:
                    p1Result.mark?.mcq != null || p2Result.mark?.mcq != null
                        ? roundToTwoDecimals((p1Result.mark?.mcq ?? 0) + (p2Result.mark?.mcq ?? 0))
                        : null,
                practicalObtained:
                    p1Result.mark?.practical != null || p2Result.mark?.practical != null
                        ? roundToTwoDecimals((p1Result.mark?.practical ?? 0) + (p2Result.mark?.practical ?? 0))
                        : null,
                totalObtained: combinedObtained,
                enforce: enforceComponentPass,
            });

            // Under Board Standard regulations, Absent or Expelled in EITHER paper of a paired subject fails the pair.
            const pairHasAbsentOrExpelled = Boolean(
                p1Result.isAbsentOrExpelled || p2Result.isAbsentOrExpelled
            );
            const isPass =
                !pairHasAbsentOrExpelled &&
                combinedObtained + 1e-6 >= combinedPass &&
                combinedCompCheck.passed;
            const combinedPercentage = combinedFull > 0
                ? Math.round((combinedObtained / combinedFull) * 10000 + 0.0001) / 100
                : 0;

            // Scale to 100 marks for grading, preserving exact combinedPass ratio without upward rounding drift
            const scaledTo100 = (combinedFull > 0)
                ? (combinedObtained / combinedFull) * 100
                : combinedObtained / 2;
            const scaledPassTo100 =
                combinedFull > 0 ? (combinedPass / combinedFull) * 100 : 33;

            const gradeInfo = calculateSubjectGrade(scaledTo100, 100, customRules, scaledPassTo100);
            const finalGrade = isPass ? gradeInfo.grade : "F";
            const finalGP = isPass && finalGrade !== "F" ? gradeInfo.gradePoint : 0.0;

            const isOptional = p1Result.subject.is_optional || p2Result.subject.is_optional;

            if (combinedCompCheck.failedComponents.length > 0) {
                p1Result.failedComponents = combinedCompCheck.failedComponents;
                p2Result.failedComponents = combinedCompCheck.failedComponents;
            }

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
                failedComponents:
                    combinedCompCheck.failedComponents.length > 0
                        ? combinedCompCheck.failedComponents
                        : undefined,
                componentConfig: combinedComponentConfig,
            });
        }
    }

    // Process unpaired subjects — enforce separate CQ / MCQ / Practical pass under Board Standard
    const unpairedResults = subjectResults.filter((r) => !usedSubjectIds.has(r.subject.id));
    for (const r of unpairedResults) {
        if (r.isAbsentOrExpelled) {
            r.grade = "F";
            r.gradePoint = 0.0;
            continue;
        }
        const compCheck = evaluateBoardComponentPass({
            components: r.componentConfig,
            theoryObtained: r.mark?.theory,
            mcqObtained: r.mark?.mcq,
            practicalObtained: r.mark?.practical,
            totalObtained: r.weightedObtained,
            enforce: enforceComponentPass,
        });
        if (compCheck.enforced && !compCheck.passed) {
            r.grade = "F";
            r.gradePoint = 0.0;
            r.failedComponents = compCheck.failedComponents;
        }
    }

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

export type SemesterWeightPercents = Record<number, number>;

export interface SemesterTermOption {
    term: number;
    name: string;
}

const DEFAULT_SEMESTER_TERMS = [1, 2, 3] as const;

export function getDefaultSemesterTermLabel(term: number): string {
    if (term === 1) return "1st Semester";
    if (term === 2) return "2nd Semester";
    if (term === 3) return "3rd Semester";
    return `${term}th Semester`;
}

/**
 * Extract sorted, deduplicated semester terms from the school's exams list.
 * Only exams with exam_type === "semester" and a positive integer term are included.
 */
export function extractSemesterTerms(
    exams: ReadonlyArray<{ name: string; exam_type: string; term?: number | null }>
): SemesterTermOption[] {
    const byTerm = new Map<number, string>();
    for (const exam of exams) {
        if (exam.exam_type !== "semester") continue;
        const term = exam.term;
        if (typeof term !== "number" || !Number.isInteger(term) || term <= 0) continue;
        if (!byTerm.has(term)) {
            const cleanName = (exam.name || "").trim().replace(/\bSEMESTER\b/g, "Semester");
            byTerm.set(term, cleanName || getDefaultSemesterTermLabel(term));
        }
    }
    return Array.from(byTerm.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([term, name]) => ({ term, name }));
}

/**
 * Default percentage weights summing to 100 for a given list of term numbers:
 * - [1, 2, 3] -> 25 / 25 / 50 (legacy standard)
 * - [1, 2] -> 50 / 50
 * - [1] -> 100
 * - any other N terms -> equal integer split summing to 100
 */
export function getDefaultSemesterWeightPercents(
    terms: ReadonlyArray<number> = DEFAULT_SEMESTER_TERMS
): SemesterWeightPercents {
    const uniqueSorted = Array.from(
        new Set(terms.filter((t) => Number.isInteger(t) && t > 0))
    ).sort((a, b) => a - b);

    if (uniqueSorted.length === 0) {
        return { ...DEFAULT_SEMESTER_WEIGHT_PERCENTS };
    }
    if (
        uniqueSorted.length === 3 &&
        uniqueSorted[0] === 1 &&
        uniqueSorted[1] === 2 &&
        uniqueSorted[2] === 3
    ) {
        return { ...DEFAULT_SEMESTER_WEIGHT_PERCENTS };
    }

    const base = Math.floor(100 / uniqueSorted.length);
    const remainder = 100 - base * uniqueSorted.length;
    const result: SemesterWeightPercents = {};
    uniqueSorted.forEach((term, idx) => {
        result[term] = idx === uniqueSorted.length - 1 ? base + remainder : base;
    });
    return result;
}

function normalizeActiveTermsInput(
    activeTerms?: ReadonlyArray<number | SemesterTermOption>
): number[] {
    if (!activeTerms || activeTerms.length === 0) {
        return [...DEFAULT_SEMESTER_TERMS];
    }
    const nums = activeTerms
        .map((item) => (typeof item === "number" ? item : item.term))
        .filter((t) => Number.isInteger(t) && t > 0);
    const uniqueSorted = Array.from(new Set(nums)).sort((a, b) => a - b);
    return uniqueSorted.length > 0 ? uniqueSorted : [...DEFAULT_SEMESTER_TERMS];
}

/**
 * Resolve school-wide semester percentage weights (0-100, summing to 100)
 * for the active semester terms from school_info.semester_weights.
 *
 * - When all active terms exist in raw and sum to 100 -> uses them as-is.
 * - When all active terms exist in raw with a positive sum != 100 (e.g. a 3rd term was removed
 *   from legacy 25/25/50 leaving 25/25) -> scales proportionally to integer percents summing to 100.
 * - When raw is missing, invalid, or lacks a newly added term -> falls back to defaults for activeTerms.
 */
export function resolveSemesterWeightPercents(
    raw: unknown,
    activeTerms?: ReadonlyArray<number | SemesterTermOption>
): SemesterWeightPercents {
    const terms = normalizeActiveTermsInput(activeTerms);
    const defaults = getDefaultSemesterWeightPercents(terms);

    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return defaults;
    }

    const obj = raw as Record<string, unknown>;
    const parsed: Record<number, number> = {};
    let sum = 0;

    for (const term of terms) {
        const value = obj[String(term)] ?? obj[term as unknown as string];
        if (value === null || value === undefined || value === "") {
            return defaults;
        }
        const num = typeof value === "number" ? value : Number(value);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
            return defaults;
        }
        parsed[term] = num;
        sum += num;
    }

    if (Math.abs(sum - 100) <= 1e-6) {
        return parsed;
    }

    // If raw had weights for more terms (e.g. 25/25/50) and fewer terms are active now ([1, 2]),
    // normalize proportionally only when the full raw object was itself valid (sum == 100).
    const allRawVals = Object.values(obj).map((v) => (typeof v === "number" ? v : Number(v)));
    const allRawValid =
        allRawVals.length > terms.length &&
        allRawVals.every((n) => Number.isFinite(n) && n >= 0 && n <= 100) &&
        Math.abs(allRawVals.reduce((acc, n) => acc + n, 0) - 100) <= 1e-6;

    if (allRawValid && sum > 0) {
        const scaled: SemesterWeightPercents = {};
        let running = 0;
        let lastPositiveTerm = terms[terms.length - 1];
        for (const term of terms) {
            if (parsed[term] > 0) lastPositiveTerm = term;
            const pct = Math.round((parsed[term] / sum) * 100);
            scaled[term] = pct;
            running += pct;
        }
        if (running !== 100) {
            scaled[lastPositiveTerm] = Math.max(0, (scaled[lastPositiveTerm] ?? 0) + (100 - running));
        }
        return scaled;
    }

    return defaults;
}

/**
 * Resolve decimal semester weights (e.g. { 1: 0.4, 2: 0.6 })
 * for calculateStudentFinalSummary().
 */
export function resolveSemesterWeights(
    raw: unknown,
    activeTerms?: ReadonlyArray<number | SemesterTermOption>
): Record<number, number> {
    const pcts = resolveSemesterWeightPercents(raw, activeTerms);
    const result: Record<number, number> = {};
    for (const [termKey, pct] of Object.entries(pcts)) {
        result[Number(termKey)] = pct / 100;
    }
    return result;
}

/**
 * Human-readable summary of active (> 0%) semester weights for Results banners.
 */
export function formatSemesterWeightsSummary(
    raw: unknown,
    semesters?: ReadonlyArray<SemesterTermOption>
): string {
    const terms = semesters && semesters.length > 0 ? semesters : undefined;
    const pcts = resolveSemesterWeightPercents(raw, terms);
    const nameByTerm = new Map<number, string>(
        (terms ?? []).map((s) => [s.term, s.name])
    );
    const orderedTerms = Object.keys(pcts)
        .map(Number)
        .filter((t) => Number.isInteger(t) && t > 0)
        .sort((a, b) => a - b);

    return orderedTerms
        .filter((term) => (pcts[term] ?? 0) > 0)
        .map((term) => `${nameByTerm.get(term) || getDefaultSemesterTermLabel(term)} (${pcts[term]}%)`)
        .join(" + ");
}

/**
 * Calculate final combined result across configured semester terms.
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

    const termSet = new Set<number>();
    for (const key of Object.keys(weights)) {
        const t = Number(key);
        if (Number.isInteger(t) && t > 0) termSet.add(t);
    }
    for (const key of Object.keys(semesterResultsMap)) {
        const t = Number(key);
        if (Number.isInteger(t) && t > 0) termSet.add(t);
    }
    const orderedTerms = Array.from(termSet).sort((a, b) => a - b);

    for (const term of orderedTerms) {
        const w = weights[term] ?? 0;
        if (!Number.isFinite(w) || w <= 0) continue;
        const sr = semesterResultsMap[term];
        if (sr) {
            // Use the student's earned term GPA (sr.gpa) even when they failed the term
            // (e.g. 0.80 / Grade F), so its weighted share (25% / 25% / 50%) contributes
            // to the combined Final GPA instead of being discarded as 0.00.
            const termEarnedGpa = Math.min(5.0, Math.max(0, Number.isFinite(sr.gpa) ? sr.gpa : 0));
            const termEarnedBaseGpa = Math.min(
                5.0,
                Math.max(0, Number.isFinite(sr.baseGpa) ? sr.baseGpa : termEarnedGpa)
            );
            const termDisplayGpa = sr.grade === "F" ? 0.0 : sr.displayGpa;

            finalTotalMarks += sr.totalMarks * w;
            weightedGpaSum += termEarnedGpa * w;
            weightedBaseGpaSum += termEarnedBaseGpa * w;
            actualWeightSum += w;

            breakdown.push({
                term,
                totalMarks: sr.totalMarks,
                totalFullMarks: sr.totalFullMarks,
                percentage: sr.percentage,
                baseGpa: termEarnedBaseGpa,
                gpa: termEarnedGpa,
                displayGpa: termDisplayGpa,
                grade: sr.grade,
                weight: Math.round(w * 100),
            });
        }
    }

    finalTotalMarks =
        actualWeightSum > 0
            ? roundToTwoDecimals(finalTotalMarks / actualWeightSum)
            : roundToTwoDecimals(finalTotalMarks);
    const weightedFullFromBreakdown =
        actualWeightSum > 0
            ? roundToTwoDecimals(
                  breakdown.reduce((sum, b) => sum + b.totalFullMarks * (b.weight / 100), 0) / actualWeightSum
              )
            : 0;
    const finalTotalFull =
        weightedFullFromBreakdown > 0
            ? weightedFullFromBreakdown
            : applicableSubjects.reduce((sum, s) => sum + s.full_marks, 0);
    const finalPercentage = finalTotalFull > 0
        ? roundToTwoDecimals((finalTotalMarks / finalTotalFull) * 100)
        : 0;

    const normalizedGpa = actualWeightSum > 0
        ? Math.min(5.0, roundToTwoDecimals(weightedGpaSum / actualWeightSum))
        : 0;
    const normalizedBaseGpa = actualWeightSum > 0
        ? Math.min(5.0, roundToTwoDecimals(weightedBaseGpaSum / actualWeightSum))
        : 0;

    // Final grade & pass status follow the combined weighted GPA across terms
    // (Term1 × 25% + Term2 × 25% + Term3 × 50%): pass when Final GPA >= 1.00 (D or above).
    const finalGrade = normalizedGpa >= 1.0 ? getGradeFromGpa(normalizedGpa) : "F";
    const isFinalPass = finalGrade !== "F";

    return {
        student,
        subjects: [],
        totalMarks: finalTotalMarks,
        totalFullMarks: finalTotalFull,
        percentage: finalPercentage,
        baseGpa: normalizedBaseGpa,
        gpa: normalizedGpa,
        displayGpa: isFinalPass ? normalizedGpa : 0.0,
        grade: finalGrade,
        semesterBreakdown: breakdown,
        failedSubjectCount: isFinalPass ? 0 : breakdown.filter((b) => b.grade === "F").length,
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
                    (isFinalExam || (r.failedSubjectCount || 0) === (prev.failedSubjectCount || 0)) &&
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

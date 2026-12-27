import type { GradingRule, Student } from "@/lib/database.types";
import {
  calculateSubjectGrade,
  evaluateBoardComponentPass,
  roundToTwoDecimals,
  type BoardComponentKey,
} from "@/lib/academic-calculator";
import { csvEscape } from "@/lib/csv";

/** Editable field keys in the marks Excel sheet */
export type MarkCellField = "mct" | "marks" | "theory" | "mcq" | "practical";

/** Shape of a single student's marks data (supports paired MCT + Semester or single exam) */
export interface MarkEntryData {
  student_id: string;
  /** Paired MCT exam total score (used in combined MCT + Semester mode) */
  mct: string;
  mct_existing_id?: string;
  /** Primary exam score (Semester in combined mode, or active exam in single mode) */
  marks: string;
  theory: string;
  mcq: string;
  practical: string;
  existing_id?: string;
}

/** Column definition for Excel navigation, paste, and fill-down */
export interface EditableColumnDef {
  field: MarkCellField;
  label: string;
  shortLabel: string;
  examRole: "mct" | "primary";
  maxMarks: number;
}

/** Configuration describing how the current Excel sheet calculates totals and grades */
export interface MarksSheetCalcConfig {
  /** True when both MCT and Semester exams of the same term are displayed side-by-side */
  isCombinedMode: boolean;
  /** True when primary (Semester/Standalone) exam is split into Theory/MCQ/Practical */
  useDetailed: boolean;
  showTheory: boolean;
  showMcq: boolean;
  showPractical: boolean;
  /** Raw max marks for MCT exam paper (only relevant when isCombinedMode is true) */
  mctMaxMarks: number;
  /** Weight % for MCT exam (defaults to 100) */
  mctWeightPercent: number;
  /** Raw max marks for primary exam paper */
  primaryMaxMarks: number;
  /** Weight % for primary exam (defaults to 100) */
  primaryWeightPercent: number;
  maxTheory: number;
  maxMcq: number;
  maxPractical: number;
  /** Final evaluated full marks (combined weighted total when combined, else effective single full marks) */
  evaluatedFullMarks: number;
  /** Final evaluated pass marks threshold */
  evaluatedPassMarks: number;
  /** Custom grading rules from database (empty falls back to NCTB defaults) */
  gradingRules: GradingRule[];
  /** When true (Board Standard + Detailed Marks), CQ, MCQ, and Practical must each pass separately at 33% */
  boardComponentPass?: boolean;
}

export interface RowComputedResult {
  hasMctInput: boolean;
  hasPrimaryInput: boolean;
  hasAnyInput: boolean;
  mctRaw: number | null;
  primaryRaw: number | null;
  mctWeighted: number | null;
  primaryWeighted: number | null;
  totalObtained: number | null;
  percentage: number | null;
  grade: string;
  gradePoint: number | null;
  isPass: boolean;
  isPrimaryOverMax: boolean;
  isTotalOverMax: boolean;
  failedComponents?: BoardComponentKey[];
}

export interface SheetSummaryStats {
  totalStudents: number;
  enteredCount: number;
  mctEnteredCount: number;
  primaryEnteredCount: number;
  mctAvg: number | null;
  primaryAvg: number | null;
  theoryAvg: number | null;
  mcqAvg: number | null;
  practicalAvg: number | null;
  totalAvg: number | null;
  highestTotal: number | null;
  lowestTotal: number | null;
  passCount: number;
  failCount: number;
  passRate: number | null;
  avgGpa: number | null;
}

/** Formats numeric marks concisely like Excel (e.g., 85 -> "85", 85.5 -> "85.5", 85.25 -> "85.25") */
export function formatSheetMark(value: number): string {
  const rounded = roundToTwoDecimals(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return parseFloat(rounded.toFixed(2)).toString();
}

/** Maps letter grade to semantic Badge variant (consistent with GradingTab) */
export function getGradeBadgeVariant(
  grade: string
): "success" | "default" | "info" | "secondary" | "neutral" | "warning" | "destructive" {
  switch (grade.toUpperCase()) {
    case "A+":
      return "success";
    case "A":
      return "default";
    case "A-":
      return "info";
    case "B":
      return "secondary";
    case "C":
      return "neutral";
    case "D":
      return "warning";
    case "F":
      return "destructive";
    default:
      return "neutral";
  }
}

function parseOptionalNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === ".") return null;
  const num = Number(trimmed);
  return Number.isFinite(num) ? roundToTwoDecimals(num) : null;
}

/** Builds the ordered list of editable columns for keyboard navigation, paste, and fill-down */
export function buildEditableColumns(config: MarksSheetCalcConfig): EditableColumnDef[] {
  const cols: EditableColumnDef[] = [];

  if (config.isCombinedMode && config.mctMaxMarks > 0) {
    cols.push({
      field: "mct",
      label: "MCT",
      shortLabel: "MCT",
      examRole: "mct",
      maxMarks: config.mctMaxMarks,
    });
  }

  if (config.useDetailed) {
    if (config.showTheory) {
      cols.push({
        field: "theory",
        label: config.isCombinedMode ? "Semester Theory" : "Theory",
        shortLabel: "Theory",
        examRole: "primary",
        maxMarks: config.maxTheory,
      });
    }
    if (config.showMcq) {
      cols.push({
        field: "mcq",
        label: config.isCombinedMode ? "Semester MCQ" : "MCQ",
        shortLabel: "MCQ",
        examRole: "primary",
        maxMarks: config.maxMcq,
      });
    }
    if (config.showPractical) {
      cols.push({
        field: "practical",
        label: config.isCombinedMode ? "Semester Practical" : "Practical",
        shortLabel: "Practical",
        examRole: "primary",
        maxMarks: config.maxPractical,
      });
    }
  } else {
    cols.push({
      field: "marks",
      label: config.isCombinedMode ? "Semester" : "Marks",
      shortLabel: config.isCombinedMode ? "Sem" : "Marks",
      examRole: "primary",
      maxMarks: config.primaryMaxMarks,
    });
  }

  return cols;
}

/**
 * Computes live Total, Grade, and GPA for a single student row using the
 * exact same weighting and grading rules as the Results engine.
 */
export function computeRowResult(
  entry: MarkEntryData | undefined,
  config: MarksSheetCalcConfig
): RowComputedResult {
  if (!entry) {
    return {
      hasMctInput: false,
      hasPrimaryInput: false,
      hasAnyInput: false,
      mctRaw: null,
      primaryRaw: null,
      mctWeighted: null,
      primaryWeighted: null,
      totalObtained: null,
      percentage: null,
      grade: "—",
      gradePoint: null,
      isPass: false,
      isPrimaryOverMax: false,
      isTotalOverMax: false,
    };
  }

  const mctVal = config.isCombinedMode ? parseOptionalNumber(entry.mct) : null;
  const hasMctInput = config.isCombinedMode && mctVal !== null;

  let primaryRaw: number | null = null;
  let hasPrimaryInput = false;
  let theoryVal: number | null = null;
  let mcqVal: number | null = null;
  let practicalVal: number | null = null;

  if (config.useDetailed && (config.showTheory || config.showMcq || config.showPractical)) {
    theoryVal = config.showTheory ? parseOptionalNumber(entry.theory) : null;
    mcqVal = config.showMcq ? parseOptionalNumber(entry.mcq) : null;
    practicalVal = config.showPractical ? parseOptionalNumber(entry.practical) : null;
    hasPrimaryInput = theoryVal !== null || mcqVal !== null || practicalVal !== null;
    if (hasPrimaryInput) {
      primaryRaw = roundToTwoDecimals((theoryVal ?? 0) + (mcqVal ?? 0) + (practicalVal ?? 0));
    }
  } else {
    const mVal = parseOptionalNumber(entry.marks);
    hasPrimaryInput = mVal !== null;
    primaryRaw = mVal;
  }

  const hasAnyInput = hasMctInput || hasPrimaryInput;
  if (!hasAnyInput) {
    return {
      hasMctInput: false,
      hasPrimaryInput: false,
      hasAnyInput: false,
      mctRaw: null,
      primaryRaw: null,
      mctWeighted: null,
      primaryWeighted: null,
      totalObtained: null,
      percentage: null,
      grade: "—",
      gradePoint: null,
      isPass: false,
      isPrimaryOverMax: false,
      isTotalOverMax: false,
    };
  }

  const mctWeighted = config.isCombinedMode
    ? roundToTwoDecimals((mctVal ?? 0) * (config.mctWeightPercent / 100))
    : null;
  const primaryWeighted = roundToTwoDecimals(
    (primaryRaw ?? 0) * (config.primaryWeightPercent / 100)
  );
  const totalObtained = config.isCombinedMode
    ? roundToTwoDecimals((mctWeighted ?? 0) + primaryWeighted)
    : primaryWeighted;

  const isPrimaryOverMax =
    primaryRaw !== null &&
    config.primaryMaxMarks > 0 &&
    primaryRaw > config.primaryMaxMarks + 0.005;
  const isTotalOverMax =
    config.evaluatedFullMarks > 0 &&
    totalObtained > config.evaluatedFullMarks + 0.005;

  if (config.evaluatedFullMarks <= 0) {
    return {
      hasMctInput,
      hasPrimaryInput,
      hasAnyInput,
      mctRaw: mctVal,
      primaryRaw,
      mctWeighted,
      primaryWeighted,
      totalObtained,
      percentage: null,
      grade: "—",
      gradePoint: null,
      isPass: false,
      isPrimaryOverMax,
      isTotalOverMax,
    };
  }

  const gradeInfo = calculateSubjectGrade(
    totalObtained,
    config.evaluatedFullMarks,
    config.gradingRules.length > 0 ? config.gradingRules : undefined,
    config.evaluatedPassMarks
  );

  const compCheck =
    config.boardComponentPass && config.useDetailed && hasPrimaryInput
      ? evaluateBoardComponentPass({
          components: {
            hasTheory: config.showTheory,
            hasMcq: config.showMcq,
            hasPractical: config.showPractical,
            theoryMarks: config.maxTheory,
            mcqMarks: config.maxMcq,
            practicalMarks: config.maxPractical,
          },
          theoryObtained: theoryVal,
          mcqObtained: mcqVal,
          practicalObtained: practicalVal,
          enforce: true,
        })
      : null;

  const passedComponents = compCheck ? compCheck.passed : true;
  const isPass =
    gradeInfo.isPass &&
    totalObtained + 0.0001 >= config.evaluatedPassMarks &&
    passedComponents;

  return {
    hasMctInput,
    hasPrimaryInput,
    hasAnyInput,
    mctRaw: mctVal,
    primaryRaw,
    mctWeighted,
    primaryWeighted,
    totalObtained,
    percentage: gradeInfo.percentage,
    grade: isPass ? gradeInfo.grade : "F",
    gradePoint: isPass ? gradeInfo.gradePoint : 0,
    isPass,
    isPrimaryOverMax,
    isTotalOverMax,
    failedComponents:
      compCheck && compCheck.failedComponents.length > 0
        ? compCheck.failedComponents
        : undefined,
  };
}

/** Computes class-wide summary metrics for the sticky Excel footer row */
export function computeSheetSummary(
  students: Student[],
  markEntries: Record<string, MarkEntryData>,
  config: MarksSheetCalcConfig,
  attendanceByStudent?: Record<string, "present" | "absent" | "expelled">
): SheetSummaryStats {
  let enteredCount = 0;
  let mctEnteredCount = 0;
  let primaryEnteredCount = 0;
  let mctSum = 0;
  let primarySum = 0;
  let theorySum = 0;
  let theoryCount = 0;
  let mcqSum = 0;
  let mcqCount = 0;
  let practicalSum = 0;
  let practicalCount = 0;
  let totalSum = 0;
  let highestTotal: number | null = null;
  let lowestTotal: number | null = null;
  let passCount = 0;
  let failCount = 0;
  let gpaSum = 0;
  let gpaCount = 0;

  for (const student of students) {
    const attStatus = attendanceByStudent?.[student.id];
    if (attStatus === "absent" || attStatus === "expelled") continue;
    const entry = markEntries[student.id];
    if (!entry) continue;
    const row = computeRowResult(entry, config);

    if (row.hasMctInput && row.mctRaw !== null) {
      mctEnteredCount++;
      mctSum += row.mctRaw;
    }
    if (row.hasPrimaryInput && row.primaryRaw !== null) {
      primaryEnteredCount++;
      primarySum += row.primaryRaw;
    }
    if (config.useDetailed) {
      if (config.showTheory) {
        const t = parseOptionalNumber(entry.theory);
        if (t !== null) {
          theorySum += t;
          theoryCount++;
        }
      }
      if (config.showMcq) {
        const m = parseOptionalNumber(entry.mcq);
        if (m !== null) {
          mcqSum += m;
          mcqCount++;
        }
      }
      if (config.showPractical) {
        const p = parseOptionalNumber(entry.practical);
        if (p !== null) {
          practicalSum += p;
          practicalCount++;
        }
      }
    }

    if (row.hasAnyInput && row.totalObtained !== null) {
      enteredCount++;
      totalSum += row.totalObtained;
      if (highestTotal === null || row.totalObtained > highestTotal) {
        highestTotal = row.totalObtained;
      }
      if (lowestTotal === null || row.totalObtained < lowestTotal) {
        lowestTotal = row.totalObtained;
      }
      if (row.gradePoint !== null) {
        gpaSum += row.gradePoint;
        gpaCount++;
        if (row.isPass) passCount++;
        else failCount++;
      }
    }
  }

  return {
    totalStudents: students.length,
    enteredCount,
    mctEnteredCount,
    primaryEnteredCount,
    mctAvg: mctEnteredCount > 0 ? roundToTwoDecimals(mctSum / mctEnteredCount) : null,
    primaryAvg:
      primaryEnteredCount > 0
        ? roundToTwoDecimals(primarySum / primaryEnteredCount)
        : null,
    theoryAvg: theoryCount > 0 ? roundToTwoDecimals(theorySum / theoryCount) : null,
    mcqAvg: mcqCount > 0 ? roundToTwoDecimals(mcqSum / mcqCount) : null,
    practicalAvg:
      practicalCount > 0 ? roundToTwoDecimals(practicalSum / practicalCount) : null,
    totalAvg: enteredCount > 0 ? roundToTwoDecimals(totalSum / enteredCount) : null,
    highestTotal,
    lowestTotal,
    passCount,
    failCount,
    passRate:
      gpaCount > 0 ? Math.round((passCount / gpaCount) * 100) : null,
    avgGpa: gpaCount > 0 ? roundToTwoDecimals(gpaSum / gpaCount) : null,
  };
}

/**
 * Normalizes a single imported/pasted mark string (including Bengali digits),
 * rounds to 2 decimals, and clamps cleanly into [0, maxMarks].
 */
export function sanitizeImportedMarkValue(
  raw: string,
  maxMarks: number
): {
  value: string;
  valid: boolean;
  clampedMin: boolean;
  clampedMax: boolean;
} {
  let ascii = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code >= 0x09e6 && code <= 0x09ef) {
      ascii += String.fromCharCode(48 + (code - 0x09e6));
    } else {
      ascii += raw[i];
    }
  }
  const trimmed = ascii.trim();
  if (!trimmed) {
    return { value: "", valid: false, clampedMin: false, clampedMax: false };
  }
  const isNegative = trimmed.startsWith("-");
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned || cleaned === ".") {
    return { value: "", valid: false, clampedMin: false, clampedMax: false };
  }
  const parsed = Number(isNegative ? `-${cleaned}` : cleaned);
  if (!Number.isFinite(parsed)) {
    return { value: "", valid: false, clampedMin: false, clampedMax: false };
  }

  let finalNum = roundToTwoDecimals(parsed);
  let clampedMin = false;
  let clampedMax = false;

  if (finalNum < 0) {
    finalNum = 0;
    clampedMin = true;
  } else if (maxMarks > 0 && finalNum > maxMarks) {
    finalNum = roundToTwoDecimals(maxMarks);
    clampedMax = true;
  }

  return {
    value: formatSheetMark(finalNum),
    valid: true,
    clampedMin,
    clampedMax,
  };
}

/**
 * Maps a CSV or Google Sheets header name to a marks sheet field.
 * Supports both template headers (`mct`, `semester`, `marks`, `theory`, `mcq`, `practical`)
 * and exported sheet headers (`1st MCT (20)`, `1st Semester (80)`, `Theory (50)`),
 * while ignoring calculated summary columns (`Total (100)`, `1st Semester Total (80)`).
 */
export function matchImportedMarkColumn(rawHeader: string): MarkCellField | null {
  const k = rawHeader.replace(/^\uFEFF/, "").toLowerCase().trim();
  if (!k) return null;

  // Exclude read-only calculated total columns (e.g., "Total (100)", "1st Semester Total (80)")
  if (/\btotal\b/.test(k)) return null;

  if (k === "mct" || /\bmct\b/.test(k)) return "mct";
  if (k === "theory" || /\btheory\b/.test(k)) return "theory";
  if (k === "mcq" || /\bmcq\b/.test(k)) return "mcq";
  if (k === "practical" || /\bpractical\b/.test(k)) return "practical";
  if (
    k === "semester" ||
    k === "marks" ||
    k === "number" ||
    /\bsemester\b/.test(k) ||
    /\bmarks\b/.test(k)
  ) {
    return "marks";
  }

  return null;
}

/** Builds an Excel-compatible UTF-8 CSV (with BOM) of the active marks sheet */
export function buildMarksSheetCsv(params: {
  students: Student[];
  markEntries: Record<string, MarkEntryData>;
  config: MarksSheetCalcConfig;
  mctLabel?: string;
  primaryLabel?: string;
  attendanceByStudent?: Record<string, "present" | "absent" | "expelled">;
}): string {
  const {
    students,
    markEntries,
    config,
    mctLabel = "MCT",
    primaryLabel = "Semester",
    attendanceByStudent,
  } = params;

  const headers: string[] = ["Roll", "Student ID", "Student Name"];
  if (config.isCombinedMode) {
    headers.push(`${mctLabel} (${formatSheetMark(config.mctMaxMarks)})`);
  }
  if (config.useDetailed) {
    if (config.showTheory) headers.push(`Theory (${formatSheetMark(config.maxTheory)})`);
    if (config.showMcq) headers.push(`MCQ (${formatSheetMark(config.maxMcq)})`);
    if (config.showPractical) headers.push(`Practical (${formatSheetMark(config.maxPractical)})`);
    if (config.isCombinedMode) {
      headers.push(`${primaryLabel} Total (${formatSheetMark(config.primaryMaxMarks)})`);
    }
  } else {
    headers.push(
      `${config.isCombinedMode ? primaryLabel : "Marks"} (${formatSheetMark(config.primaryMaxMarks)})`
    );
  }
  headers.push(`Total (${formatSheetMark(config.evaluatedFullMarks)})`, "Grade", "GPA");

  const lines: string[] = [headers.map(csvEscape).join(",")];

  for (const student of students) {
    const entry = markEntries[student.id];
    const attStatus = attendanceByStudent?.[student.id];
    const isNotPresent = attStatus === "absent" || attStatus === "expelled";
    const row = computeRowResult(entry, config);
    const cells: string[] = [
      String(student.roll ?? ""),
      String(student.student_id ?? ""),
      student.name ?? "",
    ];

    if (config.isCombinedMode) {
      cells.push(entry?.mct?.trim() ?? "");
    }
    if (config.useDetailed) {
      if (config.showTheory) cells.push(isNotPresent ? "" : entry?.theory?.trim() ?? "");
      if (config.showMcq) cells.push(isNotPresent ? "" : entry?.mcq?.trim() ?? "");
      if (config.showPractical) cells.push(isNotPresent ? "" : entry?.practical?.trim() ?? "");
      if (config.isCombinedMode) {
        cells.push(!isNotPresent && row.primaryRaw !== null ? formatSheetMark(row.primaryRaw) : "");
      }
    } else {
      cells.push(isNotPresent ? "" : entry?.marks?.trim() ?? "");
    }

    if (isNotPresent) {
      cells.push("", attStatus === "expelled" ? "EX" : "AB", "0.00");
    } else {
      cells.push(
        row.totalObtained !== null ? formatSheetMark(row.totalObtained) : "",
        row.hasAnyInput ? row.grade : "",
        row.gradePoint !== null ? row.gradePoint.toFixed(2) : ""
      );
    }

    lines.push(cells.map(csvEscape).join(","));
  }

  // UTF-8 BOM ensures Microsoft Excel opens the CSV with clean encoding
  return `\uFEFF${lines.join("\r\n")}`;
}

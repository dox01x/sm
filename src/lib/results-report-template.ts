import { escapeHtml } from "@/lib/utils";
import type { SchoolInfo } from "@/lib/database.types";
import type {
  GpaDistributionAnalytics,
  BorderlineRadarAnalytics,
  SectionBenchmarkAnalytics,
  MeritExcellenceAnalytics,
  LongitudinalGrowthAnalytics,
} from "@/features/reports/analytics/results-analytics-engine";

export interface PrintStudentFailureRecord {
  studentId: string;
  name: string;
  roll: string;
  sectionName: string;
  totalSubjectsAssessed: number;
  passedCount: number;
  failedCount: number;
  failedSubjects: { name: string; isOptional: boolean }[];
  totalMarks: number;
  totalFullMarks: number;
  percentage: number;
  mctTotal?: number;
  semesterTotal?: number;
  status: "PASSED" | "FAILED" | "UNASSESSED";
}

export interface PrintSubjectStat {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  fullMarks: number;
  isOptional: boolean;
  totalAppeared: number;
  passedCount: number;
  failedCount: number;
  failureRate: number;
  passRate: number;
  averageMarks: number;
  highestMarks: number;
  lowestMarks: number;
}

export interface PrintClassOverview {
  totalStudents: number;
  totalAssessed: number;
  totalSubjects: number;
  passedAllCount: number;
  passedAllPercentage: number;
  failedAnyCount: number;
  failedAnyPercentage: number;
  overallPassedCount?: number;
  overallPassedPercentage?: number;
  overallFailedCount?: number;
  overallFailedPercentage?: number;
  mostFailedSubject: {
    subjectName: string;
    failedCount: number;
    totalAppeared: number;
    failureRate: number;
  } | null;
  isCombinedEvaluation: boolean;
  mctExamName?: string;
  semesterExamName?: string;
  termNumber?: number | null;
}

export interface PrintReportMeta {
  className: string;
  sectionName: string;
  examName: string;
  academicYear: string;
  schoolInfo: SchoolInfo | null;
  filterLabel?: string;
  orientation?: "landscape" | "portrait";
}

/**
 * Clean Academic Monochrome CSS for A4 Print outputs
 * ZERO redundant boxes, ZERO fill colors, ZERO badge boxes.
 */
function getSharedPrintCss(orientation: "landscape" | "portrait" = "portrait") {
  return `
    @import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap');

    @page {
      size: A4 ${orientation};
      margin: ${orientation === "landscape" ? "12mm" : "12mm 15mm 14mm"};
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-variant-numeric: tabular-nums;
      color: #000000;
      background-color: #ffffff;
      font-size: ${orientation === "landscape" ? "11px" : "11px"};
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
      padding: 0;
    }
    table, th, td, div, span, p, h1, h2, h3, h4, h5, h6 {
      font-family: 'Source Sans 3', system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    h1, h2, h3, h4, h5, h6 {
      font-weight: 700;
    }
    .print-container {
      width: 100%;
      margin: 0 auto;
      background: #ffffff;
    }

    /* Clean Institutional Header - No Outer Boxes */
    .header-block {
      text-align: center;
      padding-bottom: 4px;
      margin-bottom: 4px;
    }
    .header-logo {
      height: 44px;
      max-width: 140px;
      object-fit: contain;
      margin: 0 auto 4px;
      display: block;
      filter: grayscale(100%);
    }
    .school-name {
      font-size: 20px;
      font-weight: 800;
      color: #000000;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin: 0;
    }
    .school-meta {
      font-size: 11px;
      color: #000000;
      margin-top: 2px;
    }
    .report-title {
      font-size: 15px;
      font-weight: 800;
      color: #000000;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-top: 3px;
      display: block;
    }
    .report-subtitle {
      font-size: 13px;
      font-weight: 600;
      color: #000000;
      margin-top: 2px;
      margin-bottom: 3px;
      text-align: center;
      letter-spacing: 0.2px;
    }

    /* Academic Table - Standard Clean Grid, Zero Inner Boxes */
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
      border: 1px solid #000000;
      margin-bottom: 16px;
      page-break-inside: auto;
      background: #ffffff;
    }
    thead {
      display: table-header-group;
    }
    tr {
      page-break-inside: avoid;
      page-break-after: auto;
      background: #ffffff !important;
    }
    table.data-table th {
      background-color: #ffffff !important;
      color: #000000 !important;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      font-size: 11px;
      line-height: 1.25;
      padding: 6px 5px;
      border: 1px solid #000000;
      border-bottom: 2px solid #000000;
      text-align: center;
      vertical-align: middle;
      white-space: normal;
    }
    table.data-table td {
      padding: 5px 6px;
      border: 1px solid #000000;
      color: #000000;
      background: #ffffff !important;
      vertical-align: middle;
      font-size: 11px;
    }

    /* Failed Subject List - Clean comma-separated plain text, NO boxes */
    .subject-list-text {
      color: #000000;
      font-size: 10px;
      line-height: 1.35;
    }
    .subject-opt-note {
      font-size: 8.5px;
      color: #333333;
    }
    .all-passed-text {
      color: #000000;
      font-size: 10px;
      font-style: italic;
    }

    /* Formal Signatures Section */
    .signatures-block {
      display: flex;
      justify-content: space-between;
      margin-top: 30px;
      padding-top: 10px;
      page-break-inside: avoid;
    }
    .signature-item {
      width: 170px;
      text-align: center;
    }
    .sig-line {
      border-top: 1.5px solid #000000;
      padding-top: 4px;
      font-size: 11px;
      font-weight: 800;
      color: #000000;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .sig-sub {
      font-size: 9px;
      color: #000000;
    }

    /* Document Footer */
    .print-footer {
      margin-top: 18px;
      padding-top: 6px;
      border-top: 1px dashed #000000;
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      color: #000000;
      page-break-inside: avoid;
    }
  `;
}

/**
 * Institutional Header HTML - Clean, zero boxes, double rule and accent line
 */
function renderHeader(meta: PrintReportMeta, title: string): string {
  const schoolName = meta.schoolInfo?.name || "Academic Institution";
  const schoolAddress = meta.schoolInfo?.address || "";
  const schoolPhone = meta.schoolInfo?.phone || "";
  const schoolEmail = meta.schoolInfo?.email || "";
  const logoUrl = meta.schoolInfo?.logo_url;

  const contactPieces: string[] = [];
  if (schoolAddress) contactPieces.push(escapeHtml(schoolAddress));
  if (schoolPhone) contactPieces.push(`Tel: ${escapeHtml(schoolPhone)}`);
  if (schoolEmail) contactPieces.push(`Email: ${escapeHtml(schoolEmail)}`);

  const subtitlePieces: string[] = [];
  if (meta.className) {
    const classText = meta.sectionName
      ? `Class: <strong>${escapeHtml(meta.className)}</strong> (${escapeHtml(meta.sectionName)})`
      : `Class: <strong>${escapeHtml(meta.className)}</strong>`;
    subtitlePieces.push(classText);
  }
  if (meta.examName) {
    subtitlePieces.push(`Exam: <strong>${escapeHtml(meta.examName)}</strong>`);
  }
  if (meta.academicYear) {
    subtitlePieces.push(`Academic Year: <strong>${escapeHtml(meta.academicYear)}</strong>`);
  }

  return `
    <div class="header-block">
      ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" class="header-logo">` : ""}
      <h1 class="school-name">${escapeHtml(schoolName)}</h1>
      ${contactPieces.length > 0 ? `<div class="school-meta">${contactPieces.join(" • ")}</div>` : ""}
      <div style="margin: 2.5mm 0 3.5mm; border-top: 1pt solid #111111;"></div>
      <div class="report-title">${escapeHtml(title)}</div>
      <div style="width: 30mm; height: 1.2mm; background-color: #155E47; margin: 1.5mm auto 2mm;"></div>
      ${subtitlePieces.length > 0 ? `<div class="report-subtitle">${subtitlePieces.join(" &nbsp;•&nbsp; ")}</div>` : ""}
    </div>
  `;
}

/**
 * Signature Blocks HTML per Section 2.8 and 3.9
 */
function renderSignatures(teacherLabel = "Prepared By / Teacher"): string {
  return `
    <div class="signatures-block" style="display: flex; justify-content: space-between; margin-top: 12mm; page-break-inside: avoid;">
      <div class="signature-item" style="width: 45mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div style="border-top: 0.5pt solid #111; padding-top: 1.5mm; font-size: 9.5pt; font-weight: 700; text-transform: uppercase;">${escapeHtml(teacherLabel)}</div>
        <div style="font-size: 8pt; color: #555;">Evaluator</div>
      </div>
      <div class="signature-item" style="width: 45mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div style="border-top: 0.5pt solid #111; padding-top: 1.5mm; font-size: 9.5pt; font-weight: 700; text-transform: uppercase;">Exam Controller</div>
        <div style="font-size: 8pt; color: #555;">Audit & Verification</div>
      </div>
      <div class="signature-item" style="width: 45mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div style="border-top: 0.5pt solid #111; padding-top: 1.5mm; font-size: 9.5pt; font-weight: 700; text-transform: uppercase;">Headmaster / Principal</div>
        <div style="font-size: 8pt; color: #555;">Institutional Authority</div>
      </div>
    </div>
  `;
}

/**
 * Footer HTML per Section 2.8 and 3.9
 */
function renderFooter(): string {
  const currentDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return `
    <div class="print-footer" style="margin-top: 6mm; padding-top: 2mm; border-top: 0.25pt solid #666; display: flex; justify-content: space-between; font-size: 8pt; color: #555; page-break-inside: avoid;">
      <div>Official Exam Analytics & Evaluation Audit • Printed: ${currentDate}</div>
      <div>Confidential Institutional Academic Record</div>
    </div>
  `;
}

/**
 * GENERATE COMPLETE A4 HTML: Student-wise Exam Failure Breakdown Report
 * Completely box-free:
 * - NO boxes around failed count
 * - NO boxes around individual subjects (clean comma-separated text)
 * - NO box around status (plain bold Fail / Pass)
 * - NO top alert box, NO top metric cards boxes
 * - Clean standard academic tabulated sheet
 */
export function generateStudentFailureReportHtml(
  students: PrintStudentFailureRecord[],
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  const rowsHtml = students
    .map((st) => {
      const isFailed = st.failedCount > 0;

      // Clean comma-separated plain text of failed subjects, NO boxes!
      const failedSubjectsText =
        isFailed
          ? `<span class="subject-list-text">${st.failedSubjects
              .map(
                (sub) =>
                  `${escapeHtml(sub.name)}${sub.isOptional ? ` <span class="subject-opt-note">(Opt)</span>` : ""}`
              )
              .join(", ")}</span>`
          : `<span class="all-passed-text">Passed all assessed subjects</span>`;

      return `
        <tr>
          <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(st.roll)}</td>
          <td style="font-weight: 700; text-align: left;">${escapeHtml(st.name)}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600;">${st.totalSubjectsAssessed}</td>
          <td style="text-align: center; font-weight: 700;">
            ${isFailed ? `${st.failedCount} Failed` : "0"}
          </td>
          <td style="text-align: left;">
            ${failedSubjectsText}
          </td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700;">
            ${st.percentage}%
          </td>
          <td style="text-align: center; font-weight: 700;">
            ${st.status === "FAILED" ? "Fail" : st.status === "PASSED" ? "Pass" : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Student Failure Breakdown — ${escapeHtml(meta.className)} — ${escapeHtml(meta.examName)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Student-wise Examination Failure Breakdown Report")}

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 45px;">Roll</th>
                <th style="text-align: left; min-width: 150px;">Student Name</th>
                <th style="width: 65px;">Subjects</th>
                <th style="width: 85px;">Failed Count</th>
                <th style="text-align: left; min-width: 260px;">Failed Subject List</th>
                <th style="width: 55px;">Pct</th>
                <th style="width: 55px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || `<tr><td colspan="7" style="text-align:center; padding:16px;">No student records found.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE COMPLETE A4 HTML: Subject Difficulty & Failure Rankings Report
 * Clean, box-free
 */
export function generateSubjectDifficultyReportHtml(
  subjectStats: PrintSubjectStat[],
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  const tableRows = subjectStats
    .map((s, idx) => {
      return `
        <tr>
          <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">#${idx + 1}</td>
          <td style="font-weight: 700; text-align: left;">
            ${escapeHtml(s.subjectName)}
            ${s.isOptional ? ` <span style="font-size: 8.5px; font-weight: normal;">(Optional)</span>` : ""}
          </td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.fullMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.totalAppeared}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600;">${s.passedCount}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">${s.failedCount}</td>
          <td style="text-align: center; font-weight: 800;">${s.failureRate}%</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.passRate}%</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.averageMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 9.5px;">${s.highestMarks} / ${s.lowestMarks}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Subject Failure Analytics — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Subject-wise Examination Performance & Failure Rankings")}

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 40px;">Rank</th>
                <th style="text-align: left;">Subject Name</th>
                <th style="width: 45px;">Full</th>
                <th style="width: 60px;">Appeared</th>
                <th style="width: 60px;">Passed</th>
                <th style="width: 60px;">Failed</th>
                <th style="width: 65px;">Fail Rate</th>
                <th style="width: 65px;">Pass Rate</th>
                <th style="width: 50px;">Avg</th>
                <th style="width: 80px;">High / Low</th>
              </tr>
            </thead>
            <tbody>
              ${tableRows || `<tr><td colspan="10" style="text-align:center; padding:16px;">No subjects assessed.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures("Department Head / Teacher")}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE COMPREHENSIVE MULTI-PAGE REPORT
 * Clean, box-free
 */
export function generateComprehensiveAnalyticsReportHtml(
  students: PrintStudentFailureRecord[],
  subjectStats: PrintSubjectStat[],
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = `
    ${getSharedPrintCss(orientation)}
    .page-break {
      page-break-after: always;
      break-after: page;
    }
  `;

  // Section 1: Subject Rankings Rows
  const subjectRows = subjectStats
    .map((s, idx) => {
      return `
        <tr>
          <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">#${idx + 1}</td>
          <td style="font-weight: 700; text-align: left;">${escapeHtml(s.subjectName)}${s.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.fullMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.totalAppeared}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600;">${s.passedCount}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">${s.failedCount}</td>
          <td style="text-align: center; font-weight: 800;">${s.failureRate}%</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.averageMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.highestMarks} / ${s.lowestMarks}</td>
        </tr>
      `;
    })
    .join("");

  // Section 2: Student Breakdown Rows
  const studentRows = students
    .map((st) => {
      const isFailed = st.failedCount > 0;
      const failedSubjectsText =
        isFailed
          ? `<span class="subject-list-text">${st.failedSubjects
              .map(
                (sub) =>
                  `${escapeHtml(sub.name)}${sub.isOptional ? ` <span class="subject-opt-note">(Opt)</span>` : ""}`
              )
              .join(", ")}</span>`
          : `<span class="all-passed-text">Passed all assessed subjects</span>`;

      return `
        <tr>
          <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(st.roll)}</td>
          <td style="font-weight: 700; text-align: left;">${escapeHtml(st.name)}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600;">${st.totalSubjectsAssessed}</td>
          <td style="text-align: center; font-weight: 700;">
            ${isFailed ? `${st.failedCount} Failed` : "0"}
          </td>
          <td style="text-align: left;">
            ${failedSubjectsText}
          </td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">
            ${st.percentage}%
          </td>
          <td style="text-align: center; font-weight: 700;">
            ${st.status === "FAILED" ? "Fail" : st.status === "PASSED" ? "Pass" : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Comprehensive Examination Analytics — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <!-- PAGE 1: SUBJECT RANKINGS -->
        <div class="print-container page-break">
          ${renderHeader(meta, "Comprehensive Examination Analytics Report")}

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 1: Subject Performance & Failure Rankings
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 40px;">Rank</th>
                <th style="text-align: left;">Subject Name</th>
                <th style="width: 45px;">Full</th>
                <th style="width: 60px;">Appeared</th>
                <th style="width: 60px;">Passed</th>
                <th style="width: 60px;">Failed</th>
                <th style="width: 65px;">Fail Rate</th>
                <th style="width: 55px;">Avg Score</th>
                <th style="width: 80px;">High / Low</th>
              </tr>
            </thead>
            <tbody>
              ${subjectRows}
            </tbody>
          </table>

          ${renderFooter()}
        </div>

        <!-- PAGE 2: STUDENT FAILURE ROSTER -->
        <div class="print-container">
          ${renderHeader(meta, "Student-wise Failure & Performance Roster")}

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 2: Student Examination Records
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 45px;">Roll</th>
                <th style="text-align: left; min-width: 150px;">Student Name</th>
                <th style="width: 65px;">Subjects</th>
                <th style="width: 85px;">Failed Count</th>
                <th style="text-align: left; min-width: 260px;">Failed Subject List</th>
                <th style="width: 55px;">Pct</th>
                <th style="width: 55px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${studentRows}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE A4 HTML: Specific Subject Failed Students Inspection List (Clean, box-free)
 */
export function generateSubjectFailedStudentsHtml(
  subject: {
    subjectName: string;
    fullMarks: number;
    failedCount: number;
    failedStudents: {
      roll: string;
      name: string;
      sectionName: string;
      marksObtained: number;
      grade: string;
    }[];
  },
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  const rows = subject.failedStudents
    .map(
      (st) => `
      <tr>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(st.roll)}</td>
        <td style="font-weight: 700; text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">
          ${st.marksObtained} / ${subject.fullMarks}
        </td>
        <td style="text-align: center; font-weight: 700;">
          ${escapeHtml(st.grade)}
        </td>
      </tr>
    `
    )
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Failed Students List — ${escapeHtml(subject.subjectName)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, `Failed Students Roster: ${subject.subjectName}`)}

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 50px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                <th style="width: 120px;">Marks Obtained</th>
                <th style="width: 70px;">Grade</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="4" style="text-align:center; padding:16px;">No failed students.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures("Subject Teacher")}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE A4 HTML: GPA & Grade Distribution Report
 */
export function generateGpaDistributionReportHtml(
  distribution: GpaDistributionAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  const tierRows = distribution.tiers
    .map(
      (tier) => `
      <tr>
        <td style="text-align: center; font-weight: 800; font-size: 11px;">${escapeHtml(tier.grade)}</td>
        <td style="text-align: center; font-weight: 700; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${tier.gradePoint.toFixed(2)}</td>
        <td style="text-align: left;">${escapeHtml(tier.label)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">&ge; ${tier.minPercentage}%</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${tier.count}</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${tier.percentage}%</td>
      </tr>
    `
    )
    .join("");

  const goldenRows = distribution.goldenAplusStudents
    .map(
      (st, idx) => `
      <tr>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${idx + 1}</td>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(st.roll)}</td>
        <td style="font-weight: 700; text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center;">${escapeHtml(st.sectionName)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700;">${st.totalMarks}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">${st.percentage}%</td>
      </tr>
    `
    )
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Grade & GPA Distribution — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Grade & GPA Distribution Analysis")}

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 1: Statistical Cohort Summary
          </div>

          <table class="data-table" style="margin-bottom: 14px;">
            <thead>
              <tr>
                <th style="width: 16%;">Assessed Candidates</th>
                <th style="width: 16%;">Mean (Avg) GPA</th>
                <th style="width: 16%;">Median GPA</th>
                <th style="width: 16%;">Std Deviation</th>
                <th style="width: 18%;">Quality Pass (A+ to A-)</th>
                <th style="width: 18%;">Golden A+ Achievers</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${distribution.totalAssessed}</td>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${distribution.meanGpa.toFixed(2)}</td>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${distribution.medianGpa.toFixed(2)}</td>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">&plusmn;${distribution.standardDeviationGpa.toFixed(2)}</td>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${distribution.qualityPassCount} (${distribution.qualityPassRate}%)</td>
                <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${distribution.goldenAplusCount}</td>
              </tr>
            </tbody>
          </table>

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 2: Letter Grade Frequency & Percentage Breakdown
          </div>

          <table class="data-table" style="margin-bottom: 14px;">
            <thead>
              <tr>
                <th style="width: 60px;">Grade</th>
                <th style="width: 75px;">Grade Point</th>
                <th style="text-align: left;">Descriptor</th>
                <th style="width: 90px;">Threshold</th>
                <th style="width: 75px;">Students</th>
                <th style="width: 75px;">Share (%)</th>
              </tr>
            </thead>
            <tbody>
              ${tierRows}
            </tbody>
          </table>

          ${
            distribution.goldenAplusStudents.length > 0
              ? `
            <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
              Section 3: Golden A+ Honor Roll (Unassisted Mandatory A+ in All Subjects)
            </div>
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 40px;">#</th>
                  <th style="width: 50px;">Roll</th>
                  <th style="text-align: left;">Student Name</th>
                  <th style="width: 80px;">Section</th>
                  <th style="width: 80px;">Total Marks</th>
                  <th style="width: 70px;">Percentage</th>
                </tr>
              </thead>
              <tbody>
                ${goldenRows}
              </tbody>
            </table>
          `
              : ""
          }

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE A4 HTML: Remedial Action Coaching Roster
 */
export function generateRemedialRosterReportHtml(
  radar: BorderlineRadarAnalytics,
  subjectNameFilter: string | null,
  typeFilter: "all" | "marginal_pass" | "near_fail" = "all",
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  let filteredRecords = radar.borderlineRecords;

  if (subjectNameFilter) {
    filteredRecords = filteredRecords.filter((r) => r.subjectName === subjectNameFilter);
  }

  if (typeFilter && typeFilter !== "all") {
    filteredRecords = filteredRecords.filter((r) => r.type === typeFilter);
  }

  // Sort by Roll ascending
  filteredRecords = [...filteredRecords].sort((a, b) => {
    const na = parseInt(a.roll, 10);
    const nb = parseInt(b.roll, 10);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.roll.localeCompare(b.roll, undefined, { numeric: true });
  });

  const rows = filteredRecords
    .map(
      (r, idx) => `
      <tr>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${idx + 1}</td>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(r.roll)}</td>
        <td style="font-weight: 700; text-align: left;">${escapeHtml(r.name)}</td>
        <td style="text-align: left; font-weight: 600;">${escapeHtml(r.subjectName)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${r.marksObtained} / ${r.fullMarks}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${r.passMarks}</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">
          ${r.deltaFromPass >= 0 ? `+${r.deltaFromPass}` : `${r.deltaFromPass}`}
        </td>
        <td style="text-align: center; font-weight: 700;">
          ${r.type === "marginal_pass" ? "Marginal Pass" : "Near Fail"}
        </td>
      </tr>
    `
    )
    .join("");

  const reportTitle =
    typeFilter === "near_fail"
      ? `Near-Fail Remedial Coaching Roster${subjectNameFilter ? `: ${subjectNameFilter}` : ""}`
      : typeFilter === "marginal_pass"
      ? `Marginal-Pass Student Monitoring Roster${subjectNameFilter ? `: ${subjectNameFilter}` : ""}`
      : `Remedial & Borderline Intervention Roster${subjectNameFilter ? `: ${subjectNameFilter}` : ""}`;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Remedial Action Roster — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, reportTitle)}

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 35px;">#</th>
                <th style="width: 45px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                <th style="text-align: left;">Subject</th>
                <th style="width: 75px;">Score</th>
                <th style="width: 60px;">Pass Mk</th>
                <th style="width: 60px;">Delta</th>
                <th style="width: 95px;">Classification</th>
              </tr>
            </thead>
            <tbody>
              ${rows || `<tr><td colspan="8" style="text-align:center; padding:16px;">No borderline students identified.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures("Academic Coordinator")}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE A4 HTML: Section Benchmark Report
 */
export function generateSectionBenchmarkReportHtml(
  benchmark: SectionBenchmarkAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "landscape";
  const css = getSharedPrintCss(orientation);

  const sectionHeaders = benchmark.sections
    .map((s) => `<th style="text-align: center;">${escapeHtml(s.sectionName)} (Avg / Pass)</th>`)
    .join("");

  const sectionKpiRows = benchmark.sections
    .map(
      (s) => `
      <tr>
        <td style="font-weight: 800; text-align: left;">${escapeHtml(s.sectionName)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.totalAssessed}</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.averageGpa.toFixed(2)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.averageTotalMarks}</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.passRate}% (${s.passCount})</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.failRate}% (${s.failCount})</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${s.goldenAplusCount}</td>
      </tr>
    `
    )
    .join("");

  const subjectRows = benchmark.subjectComparisons
    .map((sub) => {
      const secCells = sub.sectionStats
        .map(
          (st) =>
            `<td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${st.appearedCount > 0 ? `${st.averageMarks} (${st.passRate}%)` : "-"}</td>`
        )
        .join("");

      return `
        <tr>
          <td style="font-weight: 700; text-align: left;">${escapeHtml(sub.subjectName)}</td>
          <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${sub.cohortAverageMarks}</td>
          <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${sub.cohortPassRate}%</td>
          ${secCells}
          <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">&plusmn;${sub.variancePercentage}%</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Section Benchmark — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Cross-Section Academic Comparative Benchmark")}

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 1: Section-Wise Key Performance Indicators
          </div>

          <table class="data-table" style="margin-bottom: 14px;">
            <thead>
              <tr>
                <th style="text-align: left; width: 120px;">Section</th>
                <th style="width: 80px;">Assessed</th>
                <th style="width: 85px;">Avg GPA</th>
                <th style="width: 90px;">Avg Marks</th>
                <th style="width: 110px;">Pass Rate</th>
                <th style="width: 110px;">Fail Rate</th>
                <th style="width: 100px;">Golden A+</th>
              </tr>
            </thead>
            <tbody>
              ${sectionKpiRows}
            </tbody>
          </table>

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 2: Subject-Wise Section Variance & Mean Comparison
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="text-align: left;">Subject</th>
                <th style="width: 90px;">Cohort Avg</th>
                <th style="width: 90px;">Cohort Pass</th>
                ${sectionHeaders}
                <th style="width: 80px;">Variance</th>
              </tr>
            </thead>
            <tbody>
              ${subjectRows}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * GENERATE A4 HTML: Merit & Academic Excellence Roster
 */
export function generateMeritExcellenceReportHtml(
  merit: MeritExcellenceAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);

  const topRows = merit.topRankers
    .map(
      (st) => `
      <tr>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${st.rank}</td>
        <td style="text-align: center; font-weight: bold; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${escapeHtml(st.roll)}</td>
        <td style="font-weight: 700; text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center;">${escapeHtml(st.sectionName)}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700;">${st.totalMarks} / ${st.totalFullMarks}</td>
        <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">${st.percentage}%</td>
        <td style="text-align: center; font-weight: 800; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums;">${st.gpa.toFixed(2)}</td>
        <td style="text-align: center; font-weight: 800;">${escapeHtml(st.grade)}</td>
        <td style="text-align: center; font-size: 9px; font-weight: bold;">
          ${st.isGoldenAplus ? "GOLDEN A+" : "-"}
        </td>
      </tr>
    `
    )
    .join("");

  const champRows = merit.subjectChampions
    .map((c) => {
      const topNames = c.topStudents.map((s) => `${s.name} (Roll ${s.roll}, Sec ${s.sectionName})`).join(", ");
      return `
        <tr>
          <td style="font-weight: 700; text-align: left;">${escapeHtml(c.subjectName)}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 800;">${c.highestMarks} / ${c.fullMarks}</td>
          <td style="text-align: left; font-size: 10px;">${escapeHtml(topNames || "-")}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8">
        <title>Merit & Academic Excellence — ${escapeHtml(meta.className)}</title>
        <style>
          ${css}
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Official Merit & Academic Excellence Roster")}

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 1: Class Top Rankers (Rank 1 to ${merit.topRankers.length})
          </div>

          <table class="data-table" style="margin-bottom: 14px;">
            <thead>
              <tr>
                <th style="width: 40px;">Rank</th>
                <th style="width: 50px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                <th style="width: 70px;">Section</th>
                <th style="width: 95px;">Total Marks</th>
                <th style="width: 65px;">Pct</th>
                <th style="width: 60px;">GPA</th>
                <th style="width: 50px;">Grade</th>
                <th style="width: 80px;">Distinction</th>
              </tr>
            </thead>
            <tbody>
              ${topRows}
            </tbody>
          </table>

          <div style="font-size: 11px; font-weight: bold; margin-bottom: 6px;">
            Section 2: Subject Champions (Highest Scorers by Subject)
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 160px; text-align: left;">Subject</th>
                <th style="width: 100px;">Highest Score</th>
                <th style="text-align: left;">Student Name(s)</th>
              </tr>
            </thead>
            <tbody>
              ${champRows}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * Generates Longitudinal Growth Comparison Report HTML
 */
export function generateLongitudinalGrowthReportHtml(
  growth: LongitudinalGrowthAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);
  const isSpecificSection =
    meta.sectionName &&
    meta.sectionName !== "All Sections" &&
    meta.sectionName !== "All" &&
    meta.sectionName !== "-";

  const rows = growth.allStudents
    .map((s) => {
      const gpaDeltaStr = s.gpaDelta > 0 ? `+${s.gpaDelta.toFixed(2)}` : s.gpaDelta.toFixed(2);
      const marksDeltaStr = s.marksDelta > 0 ? `+${s.marksDelta}` : `${s.marksDelta}`;
      const statusStr =
        s.trajectory === "IMPROVED" ? "Improved" : s.trajectory === "DECLINED" ? "Declined" : "Stable";

      return `
        <tr>
          <td style="text-align: center; font-weight: 700; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${escapeHtml(s.roll)}</td>
          <td style="font-weight: 600; text-align: left; font-size: 11px;">${escapeHtml(s.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 11px;">${escapeHtml(s.sectionName)}</td>` : ""}
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${s.baselineGpa.toFixed(2)}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${s.comparativeGpa.toFixed(2)}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${gpaDeltaStr}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${s.baselineMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 11px;">${s.comparativeMarks}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 600; font-size: 11px;">${marksDeltaStr}</td>
          <td style="text-align: center; font-weight: 700; font-size: 11px;">${statusStr}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8" />
        <title>${escapeHtml(meta.schoolInfo?.name || "School")} - Longitudinal Growth</title>
        <style>
          ${css}
          @media print {
            body {
              filter: grayscale(100%) !important;
              -webkit-filter: grayscale(100%) !important;
            }
          }
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Term-over-Term Longitudinal Progress Roster")}

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 10px; font-weight: 600; border: 1px solid #000000; padding: 5px 8px; background: #ffffff; color: #000000;">
            <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} ➔ ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
            <span>Avg GPA Delta: <strong>${growth.averageGpaDelta >= 0 ? `+${growth.averageGpaDelta.toFixed(2)}` : growth.averageGpaDelta.toFixed(2)}</strong> | Improved: <strong>${growth.improvedCount}</strong> | Drops: <strong>${growth.declinedCount}</strong> | Stable: <strong>${growth.unchangedCount}</strong></span>
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 38px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                ${!isSpecificSection ? `<th style="width: 46px;">Section</th>` : ""}
                <th style="width: 58px;">${escapeHtml(growth.baselineExamName || "Base")}<br/>GPA</th>
                <th style="width: 58px;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>GPA</th>
                <th style="width: 44px;">GPA<br/>&Delta;</th>
                <th style="width: 58px;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Marks</th>
                <th style="width: 58px;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Marks</th>
                <th style="width: 44px;">Marks<br/>&Delta;</th>
                <th style="width: 62px;">Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * Generates Marginal-Pass Subject Trajectory Report HTML (Monochrome A4 Portrait)
 */
export function generateMarginalPassReportHtml(
  growth: LongitudinalGrowthAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);
  const isSpecificSection =
    meta.sectionName &&
    meta.sectionName !== "All Sections" &&
    meta.sectionName !== "All" &&
    meta.sectionName !== "-";

  const mp = growth.marginalPassAnalytics;
  const transitions = mp?.transitions || [];

  const rows = transitions
    .map((t) => {
      const marksDeltaStr = t.marksDelta > 0 ? `+${t.marksDelta}` : `${t.marksDelta}`;
      const statusLabel =
        t.transitionStatus === "IMPROVED_SOLID"
          ? "Solid Pass (Improved)"
          : t.transitionStatus === "REGRESSED_FAIL"
          ? "Failed (Regressed)"
          : "Still Marginal";

      return `
        <tr>
          <td style="text-align: center; font-weight: 700; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${escapeHtml(t.roll)}</td>
          <td style="font-weight: 600; text-align: left; font-size: 11px;">${escapeHtml(t.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 11px;">${escapeHtml(t.sectionName)}</td>` : ""}
          <td style="text-align: left; font-weight: 600; font-size: 11px;">${escapeHtml(t.subjectName)}${t.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${t.baselineMarks} (${t.baselineGrade})</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${t.comparativeMarks} (${t.comparativeGrade})</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${marksDeltaStr}</td>
          <td style="text-align: center; font-weight: 700; font-size: 11px;">${statusLabel}</td>
        </tr>
      `;
    })
    .join("");

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8" />
        <title>${escapeHtml(meta.schoolInfo?.name || "School")} - Marginal Pass Trajectory</title>
        <style>
          ${css}
          @media print {
            body {
              filter: grayscale(100%) !important;
              -webkit-filter: grayscale(100%) !important;
            }
          }
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, "Marginal-Pass Subject Trajectory & Progression Report")}

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 10px; font-weight: 600; border: 1px solid #000000; padding: 5px 8px; background: #ffffff; color: #000000;">
            <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} ➔ ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
            <span>
              Total Cases: <strong>${mp?.totalMarginalCases || 0}</strong> | 
              Solid Pass: <strong>${mp?.improvedCount || 0} (${mp?.improvedPercentage || 0}%)</strong> | 
              Still Marginal: <strong>${mp?.retainedCount || 0} (${mp?.retainedPercentage || 0}%)</strong> | 
              Failed: <strong>${mp?.regressedCount || 0} (${mp?.regressedPercentage || 0}%)</strong>
            </span>
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 38px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                ${!isSpecificSection ? `<th style="width: 46px;">Section</th>` : ""}
                <th style="text-align: left;">Subject</th>
                <th style="width: 70px;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Score</th>
                <th style="width: 70px;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Score</th>
                <th style="width: 48px;">Score<br/>&Delta;</th>
                <th style="width: 105px;">Transition<br/>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length > 0 ? rows : `<tr><td colspan="${isSpecificSection ? 7 : 8}" style="text-align: center; padding: 16px; color: #000000;">No marginal pass records detected in ${escapeHtml(growth.baselineExamName || "baseline examination")}.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

/**
 * Generates Persistent Deteriorating Failures Progression Report HTML (Monochrome A4 Portrait)
 */
export function generateDeterioratingFailuresReportHtml(
  growth: LongitudinalGrowthAnalytics,
  _overview: PrintClassOverview,
  meta: PrintReportMeta,
  onlyDeteriorated: boolean = true
): string {
  const orientation = meta.orientation || "portrait";
  const css = getSharedPrintCss(orientation);
  const isSpecificSection =
    meta.sectionName &&
    meta.sectionName !== "All Sections" &&
    meta.sectionName !== "All" &&
    meta.sectionName !== "-";

  const cf = growth.chronicFailureAnalytics;
  const list = onlyDeteriorated
    ? (cf?.deterioratedTransitions || [])
    : (cf?.transitions || []);

  const rows = list
    .map((t) => {
      const marksDeltaStr = t.marksDelta > 0 ? `+${t.marksDelta}` : `${t.marksDelta}`;
      let statusLabel = "Still Failed";
      if (t.progressionStatus === "DETERIORATED_FAIL") {
        statusLabel = "Failed (Marks Decreased)";
      } else if (t.progressionStatus === "IMPROVED_FAIL") {
        statusLabel = "Failed (Marks Gained)";
      } else if (t.progressionStatus === "RECOVERED_PASS") {
        statusLabel = "Recovered (Pass)";
      }

      return `
        <tr>
          <td style="text-align: center; font-weight: 700; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${escapeHtml(t.roll)}</td>
          <td style="font-weight: 600; text-align: left; font-size: 11px;">${escapeHtml(t.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 11px;">${escapeHtml(t.sectionName)}</td>` : ""}
          <td style="text-align: left; font-weight: 600; font-size: 11px;">${escapeHtml(t.subjectName)}${t.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-size: 11px;">${t.baselineMarks} (${t.baselineGrade})</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${t.comparativeMarks} (${t.comparativeGrade})</td>
          <td style="text-align: center; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 11px;">${marksDeltaStr}</td>
          <td style="text-align: center; font-weight: 700; font-size: 11px;">${statusLabel}</td>
        </tr>
      `;
    })
    .join("");

  const reportTitle = onlyDeteriorated
    ? "Persistent Deteriorating Failures (Score Decreased) Report"
    : "Chronic Subject Failures & Trajectory Report";

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
        <meta charset="utf-8" />
        <title>${escapeHtml(meta.schoolInfo?.name || "School")} - Deteriorating Failures Trajectory</title>
        <style>
          ${css}
          @media print {
            body {
              filter: grayscale(100%) !important;
              -webkit-filter: grayscale(100%) !important;
            }
          }
        </style>
      </head>
      <body>
        <div class="print-container">
          ${renderHeader(meta, reportTitle)}

          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 10px; font-weight: 600; border: 1px solid #000000; padding: 5px 8px; background: #ffffff; color: #000000;">
            <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} ➔ ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
            <span>
              Deteriorated Failures: <strong>${cf?.deterioratedCount || 0} (${cf?.deterioratedPercentage || 0}%)</strong> | 
              Failed with Gain: <strong>${cf?.improvedFailCount || 0} (${cf?.improvedFailPercentage || 0}%)</strong> | 
              Recovered to Pass: <strong>${cf?.recoveredCount || 0} (${cf?.recoveredPercentage || 0}%)</strong> | 
              Total Base Failures: <strong>${cf?.totalBaselineFailures || 0}</strong>
            </span>
          </div>

          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 38px;">Roll</th>
                <th style="text-align: left;">Student Name</th>
                ${!isSpecificSection ? `<th style="width: 46px;">Section</th>` : ""}
                <th style="text-align: left;">Subject</th>
                <th style="width: 70px;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Score</th>
                <th style="width: 70px;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Score</th>
                <th style="width: 48px;">Score<br/>&Delta;</th>
                <th style="width: 110px;">Progression<br/>Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length > 0 ? rows : `<tr><td colspan="${isSpecificSection ? 7 : 8}" style="text-align: center; padding: 16px; color: #000000;">No deteriorating failure records detected between ${escapeHtml(growth.baselineExamName || "baseline")} and ${escapeHtml(growth.comparativeExamName || "target examination")}.</td></tr>`}
            </tbody>
          </table>

          ${renderSignatures()}
          ${renderFooter()}
        </div>
      </body>
    </html>
  `;
}

import { escapeHtml, sanitizeLogoUrl } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import {
  formatInstitutionContactLine,
  PRINT_MINIMAL_CSS,
  renderMinimalGeometricPatternSvg,
  type SchoolInfo as PrintSchoolInfo,
} from "@/lib/print/core";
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
 * Minimal Clean Institutional CSS for Results Analytics A4 Print outputs
 */
function getSharedPrintCss(orientation: "landscape" | "portrait" = "portrait") {
  return `
    :root {
      --p-font-sans: 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      --p-paper: #ffffff;
      --p-ink: #090D16;
      --p-ink-2: #111827;
      --p-ink-3: #1E293B;
      --p-rule: #0F172A;
      --p-hair: #1E293B;
      --p-table-border: #1E293B;
      --p-fill: #E2E8F0;
      --p-fill-2: #CBD5E1;
      --p-accent: #3B49DF;
    }
    @page {
      size: A4 ${orientation};
      margin: 10mm 12mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: var(--p-font-sans);
      font-weight: 450;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
      color: var(--p-ink);
      background-color: var(--p-paper);
      font-size: 8.5pt;
      line-height: 1.4;
      -webkit-font-smoothing: antialiased;
      padding: 0;
    }
    .print-container {
      width: 100%;
      margin: 0 auto;
      background: transparent;
      position: relative;
      z-index: 1;
    }
    .print-container table,
    .print-container th,
    .print-container td,
    .print-container div,
    .print-container span,
    .print-container p,
    .print-container h1,
    .print-container h2,
    .print-container h3,
    .print-container h4,
    .print-container h5,
    .print-container h6 {
      font-family: var(--p-font-sans);
    }

    /* Institutional Header */
    .header-block {
      text-align: center;
      padding-bottom: 0;
      margin-bottom: 3.5mm;
    }
    .header-logo {
      height: 11.5mm;
      max-width: 37mm;
      object-fit: contain;
      margin: 0 auto 1mm;
      display: block;
    }
    .header-gov {
      font-size: 7.2pt;
      font-weight: 450;
      text-transform: uppercase;
      letter-spacing: 0.4pt;
      color: var(--p-ink-2);
      margin-bottom: 0.5mm;
    }
    .school-name {
      font-family: var(--p-font-sans);
      font-size: 18pt;
      font-weight: 700;
      font-variation-settings: "GRAD" 200;
      line-height: 1.15;
      color: var(--p-ink);
      text-transform: uppercase;
      letter-spacing: -0.02em;
      margin: 0;
    }
    .school-address {
      font-size: 10pt;
      font-weight: 520;
      color: var(--p-ink-2);
      margin-top: 1mm;
      line-height: 1.3;
    }
    .school-meta {
      font-size: 9.5pt;
      font-weight: 520;
      color: var(--p-ink-2);
      margin-top: 0.6mm;
      line-height: 1.3;
      font-variant-numeric: tabular-nums;
    }
    .report-title {
      font-size: 12.5pt;
      font-weight: 700;
      font-variation-settings: "GRAD" 200;
      color: var(--p-ink);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      line-height: 1.35;
      margin: 1mm 0 0 0;
      display: block;
    }
    .report-subtitle {
      font-size: 8.5pt;
      font-weight: 660;
      font-variation-settings: "GRAD" 0;
      color: var(--p-ink-2);
      margin-top: 0.5mm;
      margin-bottom: 0.8mm;
      text-align: center;
      letter-spacing: 0.15pt;
    }
    .pd-meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 1.5mm 4mm;
      align-items: center;
      justify-content: space-between;
      font-size: 9.5pt;
      font-weight: 580;
      color: var(--p-ink-2);
      margin-top: 3.5mm;
      padding: 0 1mm;
      font-variant-numeric: tabular-nums;
    }
    .pd-meta-row strong {
      color: var(--p-ink);
      font-weight: 640;
    }

    /* Academic Table - Minimal Clean Institutional Grid */
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8pt;
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
      border: 0.8pt solid var(--p-table-border);
      border-top: 1.25pt solid var(--p-rule);
      margin-bottom: 4mm;
      page-break-inside: auto;
      background: transparent;
    }
    table.data-table thead {
      display: table-header-group;
    }
    table.data-table tr {
      page-break-inside: avoid;
      break-inside: avoid;
      page-break-after: auto;
      background: transparent !important;
    }
    table.data-table th {
      background-color: rgba(226, 232, 240, 0.9) !important;
      color: var(--p-ink) !important;
      font-weight: 600;
      font-variation-settings: "GRAD" 0;
      text-transform: uppercase;
      letter-spacing: 0.25pt;
      font-size: 8pt;
      line-height: 1.25;
      padding: 1.5mm 1.3mm;
      border: 0.8pt solid var(--p-table-border);
      border-bottom: 1pt solid var(--p-rule);
      text-align: center;
      vertical-align: middle;
      white-space: normal;
    }
    table.data-table thead tr:first-child th {
      border-top: 1.25pt solid var(--p-rule) !important;
    }
    table.data-table td {
      padding: 1.3mm 1.5mm;
      border: 0.8pt solid var(--p-table-border);
      color: var(--p-ink);
      background: transparent !important;
      vertical-align: middle;
      font-size: 8pt;
    }

    /* Failed Subject List - Clean comma-separated plain text, NO boxes */
    .subject-list-text {
      color: var(--p-ink);
      font-size: 7.5pt;
      line-height: 1.35;
    }
    .subject-opt-note {
      font-size: 6.5pt;
      color: var(--p-ink-2);
    }
    .all-passed-text {
      color: var(--p-ink);
      font-size: 7.5pt;
      font-style: italic;
    }

    /* Formal Signatures Section */
    .signatures-block {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      margin-top: 8mm;
      padding-top: 2.5mm;
      page-break-inside: avoid;
    }
    .signature-item {
      width: 45mm;
      text-align: center;
    }
    .sig-line {
      border-top: 0.6pt solid var(--p-rule);
      padding-top: 1mm;
      font-size: 8.5pt;
      font-weight: 450;
      color: var(--p-ink);
      text-transform: uppercase;
      letter-spacing: 0.4pt;
    }
    .sig-sub {
      font-size: 7pt;
      color: var(--p-ink-2);
    }

    /* Document Footer */
    .print-footer {
      margin-top: 5mm;
      padding-top: 1.5mm;
      border-top: 0.5pt solid var(--p-hair);
      display: flex;
      justify-content: space-between;
      font-size: 6.5pt;
      color: var(--p-ink-3);
      page-break-inside: avoid;
    }

    .pd-section-title {
      font-weight: 660;
      font-variation-settings: "GRAD" 0;
    }

    .print-container,
    .print-container * {
      font-weight: 450 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    .school-address, .school-address *,
    .school-meta, .school-meta * {
      font-weight: 520 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    .pd-meta-row, .pd-meta-row * {
      font-weight: 580 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    .pd-meta-row strong, .pd-meta-row b {
      font-weight: 640 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    .print-container th, .print-container th * {
      font-weight: 600 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    h3, h3 *,
    h4, h4 *,
    h5, h5 *,
    h6, h6 *,
    .report-subtitle, .report-subtitle *,
    .pd-section-title, .pd-section-title *,
    [data-subheading="true"], [data-subheading="true"] * {
      font-weight: 660 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    h1, h1 *,
    h2, h2 *,
    .school-name, .school-name *,
    .report-title, .report-title *,
    [data-heading="true"], [data-heading="true"] * {
      font-weight: 700 !important;
      font-variation-settings: "GRAD" 200 !important;
    }
    th [data-regular="true"], th [data-regular="true"] *,
    [data-regular="true"], [data-regular="true"] * {
      font-weight: 450 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
    .pd-total-row td, .pd-total-row td *,
    .pd-sig-title, .pd-sig-title *,
    .pd-stat-num, .pd-stat-num *,
    [data-emphasis="true"], [data-emphasis="true"] * {
      font-weight: 600 !important;
      font-variation-settings: "GRAD" 0 !important;
    }
  `;
}

function wrapResultsMinimalHtml(options: {
  title: string;
  body: string;
  orientation: "landscape" | "portrait";
  school: PrintSchoolInfo | null;
  extraCss: string;
  pages?: string[];
}): string {
  const variant = options.orientation === "landscape" ? "landscape" : "flow";
  const patternHtml = renderMinimalGeometricPatternSvg({
    variant,
    local: false,
  });

  const bodyMarkup = options.pages
    ? `<div class="pd-minimal-shell pd-minimal--${variant}">${patternHtml}${options.pages
        .map(
          (pageHtml, idx, arr) =>
            `<div class="pd-page"${idx < arr.length - 1 ? ` style="page-break-after: always; break-after: page;"` : ""}>${pageHtml}</div>`
        )
        .join("")}</div>`
    : `<div class="pd-page pd-page--minimal pd-minimal--${variant}">${patternHtml}<div class="pd-doc-content">${options.body}</div></div>`;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(options.title)}</title>
    <style>
      ${options.extraCss}
      ${PRINT_MINIMAL_CSS}
    </style>
  </head>
  <body>
    ${bodyMarkup}
  </body>
</html>`;
}

/**
 * Institutional Header HTML - Clean, zero boxes, single crisp rule, centered title, borderless metadata row
 */
function renderHeader(meta: PrintReportMeta, title: string): string {
  const schoolName = (meta.schoolInfo?.name || INSTITUTION_DEFAULTS.name).trim();
  const schoolAddress = (meta.schoolInfo?.address || (!meta.schoolInfo ? INSTITUTION_DEFAULTS.address : "")).trim();
  const eiin = (meta.schoolInfo?.eiin ?? "").toString().trim();
  const contactLine = formatInstitutionContactLine(
    meta.schoolInfo as unknown as PrintSchoolInfo | null
  );
  const fullMetaLine = [eiin ? `EIIN: ${eiin}` : "", contactLine].filter(Boolean).join(" \u00B7 ");
  const logoUrl = sanitizeLogoUrl(meta.schoolInfo?.logo_url);

  const metaPieces: string[] = [];
  if (meta.className) {
    const classText = meta.sectionName
      ? `<strong>CLASS:</strong> ${escapeHtml(meta.className)} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(meta.sectionName)}`
      : `<strong>CLASS:</strong> ${escapeHtml(meta.className)}`;
    metaPieces.push(`<span>${classText}</span>`);
  }
  if (meta.examName) {
    metaPieces.push(`<span><strong>EXAM:</strong> ${escapeHtml(meta.examName)}</span>`);
  }
  if (meta.academicYear) {
    metaPieces.push(`<span><strong>ACADEMIC YEAR:</strong> ${escapeHtml(meta.academicYear)}</span>`);
  }
  if (meta.filterLabel) {
    metaPieces.push(`<span><strong>SCOPE:</strong> ${escapeHtml(meta.filterLabel)}</span>`);
  }

  return `
    <div class="header-block" style="position: relative;">
      ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="" style="position: absolute; left: 0; top: 0; width: 16mm; height: 16mm; object-fit: contain;" />` : ""}
      <div style="${logoUrl ? "padding: 0 20mm;" : ""}">
        <h1 class="school-name">${escapeHtml(schoolName)}</h1>
        ${schoolAddress ? `<div class="school-address">${escapeHtml(schoolAddress)}</div>` : ""}
        ${fullMetaLine ? `<div class="school-meta">${escapeHtml(fullMetaLine)}</div>` : ""}
      </div>
      <div style="margin: 2.2mm 0 3.5mm; border-top: 1pt solid var(--p-rule);"></div>
      <div class="report-title">${escapeHtml(title)}</div>
      ${metaPieces.length > 0 ? `<div class="pd-meta-row" style="display: flex; flex-wrap: wrap; justify-content: center; gap: 1.5mm 6mm;">${metaPieces.join("")}</div>` : ""}
    </div>
  `;
}

/**
 * Signature Blocks HTML
 */
function renderSignatures(teacherLabel = "Prepared By", principalName?: string | null): string {
  return `
    <div class="signatures-block" style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12mm; align-items: start; justify-items: center; margin-top: 10mm; page-break-inside: avoid; break-inside: avoid;">
      <div class="signature-item" style="width: 100%; max-width: 48mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div class="pd-sig-title" style="border-top: 0.6pt solid var(--p-rule); padding-top: 1.5mm; font-size: 9pt; color: var(--p-ink);">${escapeHtml(teacherLabel)}</div>
      </div>
      <div class="signature-item" style="width: 100%; max-width: 48mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div class="pd-sig-title" style="border-top: 0.6pt solid var(--p-rule); padding-top: 1.5mm; font-size: 9pt; color: var(--p-ink);">Exam Controller</div>
      </div>
      <div class="signature-item" style="width: 100%; max-width: 48mm; text-align: center;">
        <div style="height: 18mm;"></div>
        <div class="pd-sig-title" style="border-top: 0.6pt solid var(--p-rule); padding-top: 1.5mm; font-size: 9pt; color: var(--p-ink);">Principal</div>
        ${principalName ? `<div style="font-size: 8pt; color: var(--p-ink-3);">${escapeHtml(principalName)}</div>` : ""}
      </div>
    </div>
  `;
}

/**
 * Footer HTML
 */
function renderFooter(website?: string | null, docRef?: string | null): string {
  const currentDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  return `
    <div class="print-footer" style="margin-top: 6mm; padding-top: 2mm; border-top: 0.5pt solid var(--p-hair); display: flex; justify-content: space-between; gap: 4mm; font-size: 7.5pt; color: var(--p-ink-3); page-break-inside: avoid; break-inside: avoid;">
      <div style="text-align: left;">${docRef ? `Ref: ${escapeHtml(docRef)}` : "Official Academic Report"}</div>
      <div style="text-align: center;">${escapeHtml(website || "")}</div>
      <div style="text-align: right;">Printed: ${currentDate}</div>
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
          : st.totalSubjectsAssessed === 0
            ? `<span style="color: var(--p-ink-3);">Not assessed</span>`
            : `<span class="all-passed-text">Passed all assessed subjects</span>`;

      return `
        <tr>
          <td data-emphasis="true" style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(st.roll)}</td>
          <td data-emphasis="true" style="text-align: left;">${escapeHtml(st.name)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.totalSubjectsAssessed}</td>
          <td data-emphasis="true" style="text-align: center; ${isFailed ? "color: #B91C1C;" : "color: var(--p-ink-3);"}">
            ${isFailed ? `${st.failedCount} Failed` : "0"}
          </td>
          <td style="text-align: left;">
            ${failedSubjectsText}
          </td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">
            ${st.percentage}%
          </td>
          <td data-emphasis="true" style="text-align: center; ${st.status === "FAILED" ? "color: #B91C1C;" : st.status === "PASSED" ? "color: #157A4A;" : ""}">
            ${st.status === "FAILED" ? "Fail" : st.status === "PASSED" ? "Pass" : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Student-wise Examination Failure Breakdown Report")}

      ${_overview && _overview.totalAssessed > 0 ? `
        <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1.5mm 4mm; padding: 1.6mm 1mm; margin-bottom: 2.5mm; border-top: 0.5pt solid var(--p-hair); border-bottom: 0.5pt solid var(--p-hair); font-size: 8pt; color: var(--p-ink-2);">
          <span>Assessed: <strong data-emphasis="true" style="color: var(--p-ink);">${_overview.totalAssessed}</strong> of ${_overview.totalStudents}</span>
          <span>Passed All: <strong data-emphasis="true" style="color: #157A4A;">${_overview.passedAllCount} (${_overview.passedAllPercentage}%)</strong></span>
          <span>Failed Any: <strong data-emphasis="true" style="color: #B91C1C;">${_overview.failedAnyCount} (${_overview.failedAnyPercentage}%)</strong></span>
          ${_overview.mostFailedSubject ? `<span>Most Failed: <strong data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(_overview.mostFailedSubject.subjectName)}</strong> (${_overview.mostFailedSubject.failedCount})</span>` : ""}
        </div>
      ` : ""}

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 12mm;">Roll</th>
            <th style="text-align: left; min-width: 40mm;">Student Name</th>
            <th style="width: 17mm;">Subjects</th>
            <th style="width: 22mm;">Failed Count</th>
            <th style="text-align: left; min-width: 68mm;">Failed Subject List</th>
            <th style="width: 15mm;">Pct</th>
            <th style="width: 15mm;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || `<tr><td colspan="7" style="text-align:center; padding:4mm;">No student records found.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Student Failure Breakdown — ${meta.className} — ${meta.examName}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">#${idx + 1}</td>
          <td style="text-align: left;">
            ${escapeHtml(s.subjectName)}
            ${s.isOptional ? ` <span style="font-size: 6.5pt;">(Optional)</span>` : ""}
          </td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.fullMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.totalAppeared}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.passedCount}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.failedCount}</td>
          <td style="text-align: center;">${s.failureRate}%</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.passRate}%</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.averageMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 7.2pt;">${s.highestMarks} / ${s.lowestMarks}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Subject-wise Examination Performance & Failure Rankings")}

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 11mm;">Rank</th>
            <th style="text-align: left;">Subject Name</th>
            <th style="width: 12mm;">Full</th>
            <th style="width: 16mm;">Appeared</th>
            <th style="width: 16mm;">Passed</th>
            <th style="width: 16mm;">Failed</th>
            <th style="width: 17mm;">Fail Rate</th>
            <th style="width: 17mm;">Pass Rate</th>
            <th style="width: 13mm;">Avg</th>
            <th style="width: 21mm;">Range</th>
          </tr>
        </thead>
        <tbody>
          ${tableRows || `<tr><td colspan="10" style="text-align:center; padding:4mm;">No subjects assessed.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Department Head", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Subject Failure Analytics — ${meta.className}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">#${idx + 1}</td>
          <td style="text-align: left;">${escapeHtml(s.subjectName)}${s.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.fullMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.totalAppeared}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.passedCount}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.failedCount}</td>
          <td style="text-align: center;">${s.failureRate}%</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.averageMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.highestMarks} / ${s.lowestMarks}</td>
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
          : st.totalSubjectsAssessed === 0
            ? `<span style="color: var(--p-ink-3);">Not assessed</span>`
            : `<span class="all-passed-text">Passed all assessed subjects</span>`;

      return `
        <tr>
          <td data-emphasis="true" style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(st.roll)}</td>
          <td data-emphasis="true" style="text-align: left;">${escapeHtml(st.name)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.totalSubjectsAssessed}</td>
          <td data-emphasis="true" style="text-align: center; ${isFailed ? "color: #B91C1C;" : "color: var(--p-ink-3);"}">
            ${isFailed ? `${st.failedCount} Failed` : "0"}
          </td>
          <td style="text-align: left;">
            ${failedSubjectsText}
          </td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">
            ${st.percentage}%
          </td>
          <td data-emphasis="true" style="text-align: center; ${st.status === "FAILED" ? "color: #B91C1C;" : st.status === "PASSED" ? "color: #157A4A;" : ""}">
            ${st.status === "FAILED" ? "Fail" : st.status === "PASSED" ? "Pass" : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  const page1 = `
    <div class="print-container">
      ${renderHeader(meta, "Comprehensive Examination Analytics Report")}

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 1: Subject Performance & Failure Rankings
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 11mm;">Rank</th>
            <th style="text-align: left;">Subject Name</th>
            <th style="width: 12mm;">Full</th>
            <th style="width: 16mm;">Appeared</th>
            <th style="width: 16mm;">Passed</th>
            <th style="width: 16mm;">Failed</th>
            <th style="width: 17mm;">Fail Rate</th>
            <th style="width: 15mm;">Avg Score</th>
            <th style="width: 21mm;">Range</th>
          </tr>
        </thead>
        <tbody>
          ${subjectRows}
        </tbody>
      </table>

      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  const page2 = `
    <div class="print-container">
      ${renderHeader(meta, "Student-wise Failure & Performance Roster")}

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 2: Student Examination Records
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 12mm;">Roll</th>
            <th style="text-align: left; min-width: 40mm;">Student Name</th>
            <th style="width: 17mm;">Subjects</th>
            <th style="width: 22mm;">Failed Count</th>
            <th style="text-align: left; min-width: 68mm;">Failed Subject List</th>
            <th style="width: 15mm;">Pct</th>
            <th style="width: 15mm;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${studentRows}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Comprehensive Examination Analytics — ${meta.className}`,
    body: "",
    pages: [page1, page2],
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(st.roll)}</td>
        <td style="text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">
          ${st.marksObtained} / ${subject.fullMarks}
        </td>
        <td style="text-align: center;">
          ${escapeHtml(st.grade)}
        </td>
      </tr>
    `
    )
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, `Failed Students Roster: ${subject.subjectName}`)}

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 13mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            <th style="width: 32mm;">Marks Obtained</th>
            <th style="width: 18mm;">Grade</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="4" style="text-align:center; padding:4mm;">No failed students.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Subject Teacher", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Failed Students List — ${subject.subjectName}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
        <td style="text-align: center; font-size: 8.5pt;">${escapeHtml(tier.grade)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${tier.gradePoint.toFixed(2)}</td>
        <td style="text-align: left;">${escapeHtml(tier.label)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">&ge; ${tier.minPercentage}%</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${tier.count}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${tier.percentage}%</td>
      </tr>
    `
    )
    .join("");

  const goldenRows = distribution.goldenAplusStudents
    .map(
      (st) => `
      <tr>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(st.roll)}</td>
        <td style="text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center;">${escapeHtml(st.sectionName)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.totalMarks}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.percentage}%</td>
      </tr>
    `
    )
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Grade & GPA Distribution Analysis")}

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 1: Statistical Cohort Summary
      </div>

      <table class="data-table" style="margin-bottom: 3.5mm;">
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
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${distribution.totalAssessed}</td>
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${distribution.meanGpa.toFixed(2)}</td>
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${distribution.medianGpa.toFixed(2)}</td>
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">&plusmn;${distribution.standardDeviationGpa.toFixed(2)}</td>
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${distribution.qualityPassCount} (${distribution.qualityPassRate}%)</td>
            <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${distribution.goldenAplusCount}</td>
          </tr>
        </tbody>
      </table>

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 2: Letter Grade Frequency & Percentage Breakdown
      </div>

      <table class="data-table" style="margin-bottom: 3.5mm;">
        <thead>
          <tr>
            <th style="width: 16mm;">Grade</th>
            <th style="width: 20mm;">Grade Point</th>
            <th style="text-align: left;">Descriptor</th>
            <th style="width: 24mm;">Threshold</th>
            <th style="width: 20mm;">Students</th>
            <th style="width: 20mm;">Share (%)</th>
          </tr>
        </thead>
        <tbody>
          ${tierRows}
        </tbody>
      </table>

      ${
        distribution.goldenAplusStudents.length > 0
          ? `
        <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
          Section 3: Golden A+ Honor Roll (Unassisted Mandatory A+ in All Subjects)
        </div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width: 13mm;">Roll</th>
              <th style="text-align: left;">Student Name</th>
              <th style="width: 21mm;">Section</th>
              <th style="width: 21mm;">Total Marks</th>
              <th style="width: 18mm;">Percentage</th>
            </tr>
          </thead>
          <tbody>
            ${goldenRows}
          </tbody>
        </table>
      `
          : ""
      }

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Grade & GPA Distribution — ${meta.className}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
      (r) => `
      <tr>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(r.roll)}</td>
        <td style="text-align: left;">${escapeHtml(r.name)}</td>
        <td style="text-align: left;">${escapeHtml(r.subjectName)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${r.marksObtained} / ${r.fullMarks}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${r.passMarks}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">
          ${r.deltaFromPass >= 0 ? `+${r.deltaFromPass}` : `${r.deltaFromPass}`}
        </td>
        <td style="text-align: center;">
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

  const body = `
    <div class="print-container">
      ${renderHeader(meta, reportTitle)}

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 12mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            <th style="text-align: left;">Subject</th>
            <th style="width: 20mm;">Score</th>
            <th style="width: 16mm;">Pass Mk</th>
            <th style="width: 16mm;">Delta</th>
            <th style="width: 25mm;">Classification</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="7" style="text-align:center; padding:4mm;">No borderline students identified.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Academic Coordinator", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Remedial Action Roster — ${meta.className}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
    .map((s) => `<th style="text-align: center;">${escapeHtml(s.sectionName)} (Average)</th>`)
    .join("");

  const sectionKpiRows = benchmark.sections
    .map(
      (s) => `
      <tr>
        <td style="text-align: left;">${escapeHtml(s.sectionName)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.totalAssessed}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.averageGpa.toFixed(2)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.averageTotalMarks}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.passRate}% (${s.passCount})</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.failRate}% (${s.failCount})</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${s.goldenAplusCount}</td>
      </tr>
    `
    )
    .join("");

  const subjectRows = benchmark.subjectComparisons
    .map((sub) => {
      const secCells = sub.sectionStats
        .map(
          (st) =>
            `<td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.appearedCount > 0 ? `${st.averageMarks} (${st.passRate}%)` : "-"}</td>`
        )
        .join("");

      return `
        <tr>
          <td style="text-align: left;">${escapeHtml(sub.subjectName)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${sub.cohortAverageMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${sub.cohortPassRate}%</td>
          ${secCells}
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">&plusmn;${sub.variancePercentage}%</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Cross-Section Academic Comparative Benchmark")}

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 1: Section-Wise Key Performance Indicators
      </div>

      <table class="data-table" style="margin-bottom: 3.5mm;">
        <thead>
          <tr>
            <th style="text-align: left; width: 32mm;">Section</th>
            <th style="width: 21mm;">Assessed</th>
            <th style="width: 22mm;">Avg GPA</th>
            <th style="width: 24mm;">Avg Marks</th>
            <th style="width: 29mm;">Pass Rate</th>
            <th style="width: 29mm;">Fail Rate</th>
            <th style="width: 26mm;">Golden A+</th>
          </tr>
        </thead>
        <tbody>
          ${sectionKpiRows}
        </tbody>
      </table>

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 2: Subject-Wise Section Variance & Mean Comparison
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th style="text-align: left;">Subject</th>
            <th style="width: 24mm;">Cohort Avg</th>
            <th style="width: 24mm;">Cohort Pass</th>
            ${sectionHeaders}
            <th style="width: 21mm;">Variance</th>
          </tr>
        </thead>
        <tbody>
          ${subjectRows}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Section Benchmark — ${meta.className}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.rank}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${escapeHtml(st.roll)}</td>
        <td style="text-align: left;">${escapeHtml(st.name)}</td>
        <td style="text-align: center;">${escapeHtml(st.sectionName)}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.totalMarks} / ${st.totalFullMarks}</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.percentage}%</td>
        <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${st.gpa.toFixed(2)}</td>
        <td style="text-align: center;">${escapeHtml(st.grade)}</td>
        <td style="text-align: center; font-size: 7pt;">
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
          <td style="text-align: left;">${escapeHtml(c.subjectName)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1;">${c.highestMarks} / ${c.fullMarks}</td>
          <td style="text-align: left; font-size: 7.5pt;">${escapeHtml(topNames || "-")}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Official Merit & Academic Excellence Roster")}

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 1: Class Top Rankers (Rank 1 to ${merit.topRankers.length})
      </div>

      <table class="data-table" style="margin-bottom: 3.5mm;">
        <thead>
          <tr>
            <th style="width: 11mm;">Rank</th>
            <th style="width: 13mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            <th style="width: 18mm;">Section</th>
            <th style="width: 25mm;">Total Marks</th>
            <th style="width: 17mm;">Pct</th>
            <th style="width: 16mm;">GPA</th>
            <th style="width: 13mm;">Grade</th>
            <th style="width: 21mm;">Distinction</th>
          </tr>
        </thead>
        <tbody>
          ${topRows}
        </tbody>
      </table>

      <div class="pd-section-title" style="font-size: 8.5pt; margin-bottom: 1.5mm;">
        Section 2: Subject Champions (Highest Scorers by Subject)
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 42mm; text-align: left;">Subject</th>
            <th style="width: 26mm;">Highest Score</th>
            <th style="text-align: left;">Student Name(s)</th>
          </tr>
        </thead>
        <tbody>
          ${champRows}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `Merit & Academic Excellence — ${meta.className}`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${escapeHtml(s.roll)}</td>
          <td style="text-align: left; font-size: 8.5pt;">${escapeHtml(s.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 8.5pt;">${escapeHtml(s.sectionName)}</td>` : ""}
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${s.baselineGpa.toFixed(2)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${s.comparativeGpa.toFixed(2)}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${gpaDeltaStr}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${s.baselineMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${s.comparativeMarks}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${marksDeltaStr}</td>
          <td style="text-align: center; font-size: 8.5pt;">${statusStr}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Term-over-Term Longitudinal Progress Roster")}

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2mm; font-size: 7.5pt; border-top: 0.5pt solid var(--p-hair); border-bottom: 0.5pt solid var(--p-hair); padding: 1.3mm 0; background: transparent; color: var(--p-ink);">
        <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} to ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
        <span>Avg GPA Delta: <strong>${growth.averageGpaDelta >= 0 ? `+${growth.averageGpaDelta.toFixed(2)}` : growth.averageGpaDelta.toFixed(2)}</strong> | Improved: <strong>${growth.improvedCount}</strong> | Drops: <strong>${growth.declinedCount}</strong> | Stable: <strong>${growth.unchangedCount}</strong></span>
      </div>

      <table class="data-table">
        <thead>
          <tr>
            <th style="width: 10mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            ${!isSpecificSection ? `<th style="width: 12mm;">Section</th>` : ""}
            <th style="width: 15mm;">${escapeHtml(growth.baselineExamName || "Base")}<br/>GPA</th>
            <th style="width: 15mm;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>GPA</th>
            <th style="width: 12mm;">GPA<br/>&Delta;</th>
            <th style="width: 15mm;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Marks</th>
            <th style="width: 15mm;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Marks</th>
            <th style="width: 12mm;">Marks<br/>&Delta;</th>
            <th style="width: 16mm;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `${meta.schoolInfo?.name || "School"} - Longitudinal Growth`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${escapeHtml(t.roll)}</td>
          <td style="text-align: left; font-size: 8.5pt;">${escapeHtml(t.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 8.5pt;">${escapeHtml(t.sectionName)}</td>` : ""}
          <td style="text-align: left; font-size: 8.5pt;">${escapeHtml(t.subjectName)}${t.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${t.baselineMarks} (${escapeHtml(t.baselineGrade)})</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${t.comparativeMarks} (${escapeHtml(t.comparativeGrade)})</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${marksDeltaStr}</td>
          <td style="text-align: center; font-size: 8.5pt;">${statusLabel}</td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div class="print-container">
      ${renderHeader(meta, "Marginal-Pass Subject Trajectory & Progression Report")}

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2mm; font-size: 7.5pt; border-top: 0.5pt solid var(--p-hair); border-bottom: 0.5pt solid var(--p-hair); padding: 1.3mm 0; background: transparent; color: var(--p-ink);">
        <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} to ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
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
            <th style="width: 10mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            ${!isSpecificSection ? `<th style="width: 12mm;">Section</th>` : ""}
            <th style="text-align: left;">Subject</th>
            <th style="width: 18mm;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Score</th>
            <th style="width: 18mm;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Score</th>
            <th style="width: 13mm;">Score<br/>&Delta;</th>
            <th style="width: 28mm;">Transition<br/>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="${isSpecificSection ? 7 : 8}" style="text-align: center; padding: 4mm; color: var(--p-ink);">No marginal pass records detected in ${escapeHtml(growth.baselineExamName || "baseline examination")}.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `${meta.schoolInfo?.name || "School"} - Marginal Pass Trajectory`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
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
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${escapeHtml(t.roll)}</td>
          <td style="text-align: left; font-size: 8.5pt;">${escapeHtml(t.name)}</td>
          ${!isSpecificSection ? `<td style="text-align: center; font-size: 8.5pt;">${escapeHtml(t.sectionName)}</td>` : ""}
          <td style="text-align: left; font-size: 8.5pt;">${escapeHtml(t.subjectName)}${t.isOptional ? " (Opt)" : ""}</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${t.baselineMarks} (${escapeHtml(t.baselineGrade)})</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${t.comparativeMarks} (${escapeHtml(t.comparativeGrade)})</td>
          <td style="text-align: center; font-variant-numeric: tabular-nums; font-feature-settings: 'tnum' 1; font-size: 8.5pt;">${marksDeltaStr}</td>
          <td style="text-align: center; font-size: 8.5pt;">${statusLabel}</td>
        </tr>
      `;
    })
    .join("");

  const reportTitle = onlyDeteriorated
    ? "Persistent Deteriorating Failures (Score Decreased) Report"
    : "Chronic Subject Failures & Trajectory Report";

  const body = `
    <div class="print-container">
      ${renderHeader(meta, reportTitle)}

      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 2mm; font-size: 7.5pt; border-top: 0.5pt solid var(--p-hair); border-bottom: 0.5pt solid var(--p-hair); padding: 1.3mm 0; background: transparent; color: var(--p-ink);">
        <span>Trajectory: <strong>${escapeHtml(growth.baselineExamName || "Baseline")} to ${escapeHtml(growth.comparativeExamName || "Target")}</strong></span>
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
            <th style="width: 10mm;">Roll</th>
            <th style="text-align: left;">Student Name</th>
            ${!isSpecificSection ? `<th style="width: 12mm;">Section</th>` : ""}
            <th style="text-align: left;">Subject</th>
            <th style="width: 18mm;">${escapeHtml(growth.baselineExamName || "Base")}<br/>Score</th>
            <th style="width: 18mm;">${escapeHtml(growth.comparativeExamName || "Target")}<br/>Score</th>
            <th style="width: 13mm;">Score<br/>&Delta;</th>
            <th style="width: 29mm;">Progression<br/>Status</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="${isSpecificSection ? 7 : 8}" style="text-align: center; padding: 4mm; color: var(--p-ink);">No deteriorating failure records detected between ${escapeHtml(growth.baselineExamName || "baseline")} and ${escapeHtml(growth.comparativeExamName || "target examination")}.</td></tr>`}
        </tbody>
      </table>

      ${renderSignatures("Prepared By", meta.schoolInfo?.principal_name)}
      ${renderFooter(meta.schoolInfo?.website)}
    </div>
  `;

  return wrapResultsMinimalHtml({
    title: `${meta.schoolInfo?.name || "School"} - Deteriorating Failures Trajectory`,
    body,
    orientation,
    school: meta.schoolInfo as unknown as PrintSchoolInfo | null,
    extraCss: css,
  });
}

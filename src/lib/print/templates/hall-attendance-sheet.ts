/**
 * Exam Hall Attendance & Signature Sheet Print Template
 * Generates crisp A4 Portrait printable sheets grouped by Hall and Class/Section,
 * engineered for pure black-ink monochrome & laser printing with zero grey wash,
 * a bold Hall masthead, day's exam subject, roll-ordered roster, blank write-in
 * name cells when unnamed, and spacious handwriting-ready signature boxes.
 */

import { escapeHtml } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  wrapInPrintHtml,
  type SchoolInfo,
} from "@/lib/print/core";

export type HallAttendanceLayoutMode = "per-class-section" | "per-hall";

export interface HallAttendanceCandidate {
  roll: string;
  name: string;
  className: string;
  sectionName: string;
}

export interface HallAttendanceClassGroup {
  classId: string;
  sectionId: string;
  className: string;
  sectionName: string;
  subjectName: string | null;
  rollRange: string;
  candidates: HallAttendanceCandidate[];
}

export interface HallAttendanceRoomData {
  roomId: string;
  roomName: string;
  capacity: number;
  groups: HallAttendanceClassGroup[];
  totalSeated: number;
}

export interface HallAttendancePrintOptions {
  examName: string;
  shiftLabel: string;
  examDateLabel: string | null;
  academicYear?: string;
  layoutMode: HallAttendanceLayoutMode;
}

function cleanSectionLabel(sectionName: string): string {
  return (sectionName || "").replace(/^Section\s+/i, "").trim();
}

function formatClassSection(className: string, sectionName: string): string {
  const sec = cleanSectionLabel(sectionName);
  return sec ? `${className} (${sec})` : className;
}

function resolveHallTitleSizeClass(roomName: string): string {
  const len = (roomName || "").trim().length;
  if (len <= 6) return "pd-has-hall-code--lg";
  if (len <= 14) return "pd-has-hall-code--md";
  return "pd-has-hall-code--sm";
}

function renderWriteInLine(widthMm = 34): string {
  return `<span class="pd-has-write-line" style="min-width:${widthMm}mm;"></span>`;
}

function renderCandidateTable(
  candidates: HallAttendanceCandidate[],
  compact: boolean
): string {
  const rowsHtml = candidates
    .map((candidate, index) => {
      const sl = String(index + 1).padStart(2, "0");
      const classLabel = formatClassSection(
        candidate.className,
        candidate.sectionName
      );
      const trimmedName = (candidate.name || "").trim();

      return `
        <tr>
          <td class="pd-text-center pd-num pd-has-sl">${sl}</td>
          <td class="pd-text-center pd-num pd-has-roll" data-emphasis="true">${escapeHtml(candidate.roll)}</td>
          <td class="pd-has-name" data-emphasis="true">${trimmedName ? escapeHtml(trimmedName) : ""}</td>
          <td class="pd-text-center pd-has-class">${escapeHtml(classLabel)}</td>
          <td class="pd-has-sign-cell"></td>
        </tr>
      `;
    })
    .join("");

  return `
    <table class="pd-table pd-has-table${compact ? " pd-has-table--compact" : ""}">
      <thead>
        <tr>
          <th class="pd-text-center" style="width: 7%;">SL</th>
          <th class="pd-text-center" style="width: 11%;">Roll</th>
          <th style="width: 32%;">Student Name</th>
          <th class="pd-text-center" style="width: 17%;">Class &amp; Section</th>
          <th class="pd-text-center" style="width: 33%;">Candidate Signature</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  `;
}

function renderAttendanceSummaryStrip(totalSeated: number): string {
  return `
    <div class="pd-has-tally-box">
      <div class="pd-has-tally-row">
        <div class="pd-has-tally-cell">
          <span class="pd-has-tally-label">Total Seated:</span>
          <strong class="pd-has-tally-val pd-num" data-emphasis="true">${totalSeated}</strong>
        </div>
        <div class="pd-has-tally-cell">
          <span class="pd-has-tally-label">Present:</span>
          ${renderWriteInLine(22)}
        </div>
        <div class="pd-has-tally-cell">
          <span class="pd-has-tally-label">Absent:</span>
          ${renderWriteInLine(22)}
        </div>
      </div>
      <div class="pd-has-absent-rolls">
        <span class="pd-has-tally-label">Absent Roll No(s):</span>
        <span class="pd-has-write-line pd-has-write-line--grow"></span>
      </div>
    </div>
  `;
}

export function generateHallAttendanceSheetHtml(
  roomsData: HallAttendanceRoomData[],
  schoolInfo: SchoolInfo | null,
  options: HallAttendancePrintOptions
): string {
  const { examName, shiftLabel, examDateLabel, academicYear, layoutMode } =
    options;
  const yearStr = String(
    academicYear || schoolInfo?.current_academic_year || new Date().getFullYear()
  ).trim();
  const examSubtitle =
    yearStr && !examName.includes(yearStr) ? `${examName} — ${yearStr}` : examName;
  const printedDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });
  const headerHtml = renderCompactHeader(schoolInfo);
  const titleHtml = renderDocTitle(
    "EXAM HALL ATTENDANCE & SIGNATURE SHEET",
    undefined,
    { hideAccent: true }
  );
  const sigHtml = renderSignatureBlocks([
    { title: "Room Invigilator" },
    { title: "Hall Controller" },
  ]);

  const pages: string[] = [];

  if (layoutMode === "per-class-section") {
    const flatSheets: Array<{
      room: HallAttendanceRoomData;
      group: HallAttendanceClassGroup;
    }> = [];
    for (const room of roomsData) {
      for (const group of room.groups) {
        if (group.candidates.length > 0) {
          flatSheets.push({ room, group });
        }
      }
    }

    flatSheets.forEach(({ room, group }, idx) => {
      const isLast = idx === flatSheets.length - 1;
      const isCompact = group.candidates.length > 20;
      const classSectionText = formatClassSection(
        group.className,
        group.sectionName
      );
      const subjectHtml = group.subjectName
        ? `<strong class="pd-has-subject-val" data-emphasis="true">${escapeHtml(group.subjectName)}</strong>`
        : renderWriteInLine(40);
      const dateHtml = examDateLabel
        ? `<strong data-emphasis="true">${escapeHtml(examDateLabel)}</strong>`
        : renderWriteInLine(30);
      const hallSizeCls = resolveHallTitleSizeClass(room.roomName);
      const footerHtml = renderDocFooter({
        docNo: generateDocumentCode("HAS", { year: yearStr }),
        timestamp: printedDate,
        website: schoolInfo?.website || undefined,
      });

      pages.push(`
        <div class="pd-page pd-has-page" style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"};">
          <div class="pd-doc-content">
            ${headerHtml}
            ${titleHtml}

            <div class="pd-has-masthead">
              <div class="pd-has-hall-box">
                <div class="pd-has-hall-kicker" data-emphasis="true">Hall / Room</div>
                <div class="pd-has-hall-code ${hallSizeCls}" data-emphasis="true">${escapeHtml(room.roomName)}</div>
                <div class="pd-has-hall-sub pd-num">${group.candidates.length} ${group.candidates.length === 1 ? "Candidate" : "Candidates"}</div>
              </div>
              <div class="pd-has-info-panel">
                <div class="pd-has-info-row pd-has-info-row--split">
                  <div class="pd-has-field">
                    <span class="pd-has-field-label" data-emphasis="true">Examination:</span>
                    <strong class="pd-has-field-value" data-emphasis="true">${escapeHtml(examSubtitle)}</strong>
                  </div>
                  <div class="pd-has-field pd-has-field--right">
                    <span class="pd-has-field-label" data-emphasis="true">Exam Date:</span>
                    <span class="pd-has-field-value pd-num">${dateHtml}</span>
                  </div>
                </div>
                <div class="pd-has-info-row pd-has-info-row--split">
                  <div class="pd-has-field">
                    <span class="pd-has-field-label" data-emphasis="true">Class &amp; Section:</span>
                    <strong class="pd-has-field-value" data-emphasis="true">${escapeHtml(classSectionText)}</strong>
                  </div>
                  <div class="pd-has-field pd-has-field--right">
                    <span class="pd-has-field-label" data-emphasis="true">Subject:</span>
                    <span class="pd-has-field-value">${subjectHtml}</span>
                  </div>
                </div>
                <div class="pd-has-info-row pd-has-info-row--split pd-has-info-row--last">
                  <div class="pd-has-field">
                    <span class="pd-has-field-label" data-emphasis="true">Shift:</span>
                    <span class="pd-has-field-value pd-num">${escapeHtml(shiftLabel)}</span>
                  </div>
                  <div class="pd-has-field pd-has-field--right">
                    <span class="pd-has-field-label" data-emphasis="true">Roll Range:</span>
                    <strong class="pd-has-field-value pd-num pd-has-nowrap" data-emphasis="true">${escapeHtml(group.rollRange)}</strong>
                  </div>
                </div>
              </div>
            </div>

            ${renderCandidateTable(group.candidates, isCompact)}

            <div class="pd-has-closing">
              ${renderAttendanceSummaryStrip(group.candidates.length)}
              ${sigHtml}
              ${footerHtml}
            </div>
          </div>
        </div>
      `);
    });
  } else {
    const activeRooms = roomsData.filter((r) =>
      r.groups.some((g) => g.candidates.length > 0)
    );

    activeRooms.forEach((room, roomIdx) => {
      const isLast = roomIdx === activeRooms.length - 1;
      const nonEmptyGroups = room.groups.filter((g) => g.candidates.length > 0);
      const totalRoomStudents = nonEmptyGroups.reduce(
        (sum, g) => sum + g.candidates.length,
        0
      );
      const isCompact = totalRoomStudents > 18;
      const classesSummary = nonEmptyGroups
        .map((g) => formatClassSection(g.className, g.sectionName))
        .join(", ");
      const dateHtml = examDateLabel
        ? `<strong data-emphasis="true">${escapeHtml(examDateLabel)}</strong>`
        : renderWriteInLine(30);
      const hallSizeCls = resolveHallTitleSizeClass(room.roomName);
      const footerHtml = renderDocFooter({
        docNo: generateDocumentCode("HAS", { year: yearStr }),
        timestamp: printedDate,
        website: schoolInfo?.website || undefined,
      });

      const groupsHtml = nonEmptyGroups
        .map((group) => {
          const classSectionText = formatClassSection(
            group.className,
            group.sectionName
          );
          const subjectHtml = group.subjectName
            ? `<strong class="pd-has-subject-val" data-emphasis="true">${escapeHtml(group.subjectName)}</strong>`
            : renderWriteInLine(34);

          return `
            <div class="pd-has-group">
              <div class="pd-has-group-bar">
                <div class="pd-has-group-left">
                  <span class="pd-has-group-class" data-emphasis="true">${escapeHtml(classSectionText)}</span>
                  <span class="pd-has-group-sep">|</span>
                  <span class="pd-has-group-sub-label" data-emphasis="true">Subject:</span>
                  <span class="pd-has-group-sub-val">${subjectHtml}</span>
                </div>
                <div class="pd-has-group-right pd-num">
                  <span class="pd-has-nowrap">Rolls ${escapeHtml(group.rollRange)}</span>
                  <span class="pd-has-group-sep">|</span>
                  <strong data-emphasis="true">${group.candidates.length}</strong> ${group.candidates.length === 1 ? "Student" : "Students"}
                </div>
              </div>
              ${renderCandidateTable(group.candidates, isCompact)}
            </div>
          `;
        })
        .join("");

      pages.push(`
        <div class="pd-page pd-has-page" style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"};">
          <div class="pd-doc-content">
            ${headerHtml}
            ${titleHtml}

            <div class="pd-has-masthead">
              <div class="pd-has-hall-box">
                <div class="pd-has-hall-kicker" data-emphasis="true">Hall / Room</div>
                <div class="pd-has-hall-code ${hallSizeCls}" data-emphasis="true">${escapeHtml(room.roomName)}</div>
                <div class="pd-has-hall-sub pd-num">${totalRoomStudents} Seated</div>
              </div>
              <div class="pd-has-info-panel">
                <div class="pd-has-info-row pd-has-info-row--split">
                  <div class="pd-has-field">
                    <span class="pd-has-field-label" data-emphasis="true">Examination:</span>
                    <strong class="pd-has-field-value" data-emphasis="true">${escapeHtml(examSubtitle)}</strong>
                  </div>
                  <div class="pd-has-field pd-has-field--right">
                    <span class="pd-has-field-label" data-emphasis="true">Exam Date:</span>
                    <span class="pd-has-field-value pd-num">${dateHtml}</span>
                  </div>
                </div>
                <div class="pd-has-info-row pd-has-info-row--split pd-has-info-row--last">
                  <div class="pd-has-field">
                    <span class="pd-has-field-label" data-emphasis="true">Classes in Hall:</span>
                    <strong class="pd-has-field-value" data-emphasis="true">${escapeHtml(classesSummary)}</strong>
                  </div>
                  <div class="pd-has-field pd-has-field--right">
                    <span class="pd-has-field-label" data-emphasis="true">Shift:</span>
                    <span class="pd-has-field-value pd-num">${escapeHtml(shiftLabel)}</span>
                  </div>
                </div>
              </div>
            </div>

            ${groupsHtml}

            <div class="pd-has-closing">
              ${renderAttendanceSummaryStrip(totalRoomStudents)}
              ${sigHtml}
              ${footerHtml}
            </div>
          </div>
        </div>
      `);
    });
  }

  return wrapInPrintHtml({
    title: `Hall Attendance & Signature Sheet - ${examName}`,
    orientation: "portrait",
    theme: "classic",
    school: schoolInfo,
    body: pages.join("\n"),
    extraCss: `
      @page {
        size: A4 portrait;
        margin: 11mm 13mm 12mm;
        @bottom-right {
          content: none;
        }
      }
      .pd-has-page {
        --p-paper: #ffffff;
        --p-ink: #000000;
        --p-ink-2: #000000;
        --p-ink-3: #000000;
        --p-rule: #000000;
        --p-hair: #000000;
        --p-table-border: #111827;
        --p-fill: #ffffff;
        --p-fill-2: #ffffff;
        --p-accent: #000000;
        color: #000000;
        background: #ffffff;
      }
      .pd-has-page .pd-header-compact {
        border-bottom: 1.25pt solid #000000;
      }
      .pd-has-page .pd-header-compact-info h2,
      .pd-has-page .pd-header-compact-address,
      .pd-has-page .pd-header-compact-meta,
      .pd-has-page .pd-doc-title {
        color: #000000 !important;
      }
      .pd-title-wrap {
        margin-top: 0.5mm;
        margin-bottom: 3mm;
      }
      .pd-has-masthead {
        display: flex;
        align-items: stretch;
        border: 0.9pt solid #000000;
        border-top: 1.6pt solid #000000;
        border-bottom: 1.6pt solid #000000;
        background: #ffffff !important;
        margin-bottom: 3.5mm;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .pd-has-hall-box {
        flex: 0 0 34mm;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 2mm 2.5mm;
        border-right: 1.25pt solid #000000;
        background: #ffffff !important;
      }
      .pd-has-hall-kicker {
        font-size: 7pt;
        font-weight: 700 !important;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: #000000;
        line-height: 1.2;
      }
      .pd-has-hall-code {
        font-weight: 700 !important;
        font-variation-settings: "GRAD" 180 !important;
        color: #000000;
        line-height: 1.08;
        margin: 0.8mm 0;
        word-break: break-word;
      }
      .pd-has-hall-code--lg {
        font-size: 20pt;
      }
      .pd-has-hall-code--md {
        font-size: 14.5pt;
      }
      .pd-has-hall-code--sm {
        font-size: 11pt;
      }
      .pd-has-hall-sub {
        font-size: 8pt;
        font-weight: 600;
        color: #000000;
        line-height: 1.2;
        white-space: nowrap;
      }
      .pd-has-info-panel {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .pd-has-info-row {
        padding: 2mm 3mm;
        border-bottom: 0.65pt solid #000000;
      }
      .pd-has-info-row--last {
        border-bottom: none;
      }
      .pd-has-info-row--split {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 3mm 5mm;
        flex-wrap: wrap;
      }
      .pd-has-field {
        display: inline-flex;
        align-items: baseline;
        gap: 1.5mm;
        font-size: 9.4pt;
        line-height: 1.32;
        color: #000000;
      }
      .pd-has-field--right {
        margin-left: auto;
      }
      .pd-has-field-label {
        font-size: 8.4pt;
        font-weight: 700 !important;
        color: #000000;
        white-space: nowrap;
      }
      .pd-has-field-value {
        color: #000000;
        font-weight: 500;
      }
      .pd-has-subject-val {
        font-weight: 700 !important;
        color: #000000 !important;
        text-decoration: underline;
        text-underline-offset: 2px;
        text-decoration-thickness: 0.8pt;
      }
      .pd-has-nowrap {
        white-space: nowrap;
      }
      .pd-has-write-line {
        display: inline-block;
        border-bottom: 0.8pt dashed #000000;
        height: 0;
        align-self: flex-end;
        margin-bottom: 0.7mm;
      }
      .pd-has-write-line--grow {
        flex: 1;
        min-width: 40mm;
      }
      .pd-has-group {
        margin-bottom: 3.5mm;
      }
      .pd-has-group-bar {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 3mm;
        padding: 1.7mm 2.6mm;
        background: #ffffff !important;
        border: 0.85pt solid #000000;
        border-top: 1.4pt solid #000000;
        border-bottom: none;
        break-after: avoid;
        page-break-after: avoid;
      }
      .pd-has-group-left {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 1.6mm;
        font-size: 9.6pt;
        color: #000000;
      }
      .pd-has-group-class {
        font-weight: 700 !important;
        color: #000000;
      }
      .pd-has-group-sep {
        color: #000000;
        font-weight: 400;
      }
      .pd-has-group-sub-label {
        font-size: 8.6pt;
        font-weight: 700 !important;
        color: #000000;
      }
      .pd-has-group-sub-val {
        font-size: 9.6pt;
        color: #000000;
      }
      .pd-has-group-right {
        display: inline-flex;
        align-items: baseline;
        gap: 1.6mm;
        font-size: 8.6pt;
        color: #000000;
        white-space: nowrap;
      }
      .pd-has-table {
        margin-bottom: 3mm;
        border: 0.85pt solid #000000 !important;
        background: #ffffff !important;
      }
      .pd-has-table th {
        background-color: #ffffff !important;
        color: #000000 !important;
        font-size: 8.2pt !important;
        font-weight: 700 !important;
        padding: 1.8mm 2.2mm !important;
        border: 0.75pt solid #000000 !important;
        border-bottom: 1.2pt solid #000000 !important;
      }
      .pd-has-table td {
        padding: 2.2mm 2.2mm !important;
        height: 8.2mm;
        font-size: 9.2pt !important;
        line-height: 1.25 !important;
        color: #000000 !important;
        border: 0.65pt solid #000000 !important;
        background: #ffffff !important;
      }
      .pd-has-table--compact td {
        padding: 1.5mm 2.2mm !important;
        height: 7mm;
        font-size: 8.8pt !important;
      }
      .pd-has-sl {
        color: #000000 !important;
        font-size: 8.6pt !important;
      }
      .pd-has-roll {
        font-weight: 700 !important;
        color: #000000 !important;
      }
      .pd-has-name {
        font-weight: 560 !important;
        color: #000000 !important;
      }
      .pd-has-class {
        font-size: 8.8pt !important;
        color: #000000 !important;
        white-space: nowrap;
      }
      .pd-has-sign-cell {
        background: #ffffff !important;
      }
      .pd-has-closing {
        break-inside: avoid;
        page-break-inside: avoid;
        margin-top: 2.5mm;
      }
      .pd-has-tally-box {
        border: 0.85pt solid #000000;
        background: #ffffff !important;
        padding: 2mm 3mm;
        margin-bottom: 2.5mm;
      }
      .pd-has-tally-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 6mm;
        margin-bottom: 1.6mm;
      }
      .pd-has-tally-cell {
        display: flex;
        align-items: baseline;
        gap: 2mm;
        font-size: 9pt;
        color: #000000;
      }
      .pd-has-tally-label {
        font-size: 8.3pt;
        font-weight: 700;
        color: #000000;
        text-transform: uppercase;
        letter-spacing: 0.03em;
      }
      .pd-has-tally-val {
        font-size: 10pt;
        font-weight: 700 !important;
        color: #000000;
      }
      .pd-has-absent-rolls {
        display: flex;
        align-items: baseline;
        gap: 2.5mm;
        padding-top: 1.4mm;
        border-top: 0.6pt dashed #000000;
      }
      .pd-has-page .pd-signatures {
        margin-top: 3.5mm !important;
      }
      .pd-has-page .pd-sig-line {
        border-top-color: #000000 !important;
      }
      .pd-has-page .pd-sig-title {
        color: #000000 !important;
        font-weight: 700 !important;
      }
      .pd-has-page .pd-sig-space {
        height: 11mm !important;
      }
      .pd-has-page .pd-footer {
        margin-top: 2.5mm !important;
        border-top-color: #000000 !important;
        color: #000000 !important;
      }
      .pd-has-page .pd-footer * {
        color: #000000 !important;
      }
    `,
  });
}

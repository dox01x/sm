






































/**
 * Unified Institutional Print Engine — Academic Document Templates
 * Standardized templates for Testimonials, TC, Admit Cards, ID Cards, Admission Forms,
 * Honor Certificates, and Class Rosters.
 */

import { escapeHtml, hasBengaliScript, sanitizeInstitutionalPhone, sanitizeLogoUrl } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  type SchoolInfo,
  formatInstitutionContactLine,
  renderFullHeader,
  renderCompactHeader,
  renderMetaRow,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  renderQrSvg,
  wrapInPrintHtml,
} from "../core";
import { dateInWords } from "../currency-to-words";
import { buildStudentIdCardQrCode } from "@/lib/attendance/qr-attendance";

function getSafeMediaUrl(raw: string | null | undefined): string | null {
  const safe = sanitizeLogoUrl(raw);
  return safe && !safe.startsWith("/\\") ? safe : null;
}

/* ==========================================================================
   1. Testimonial & Character Certificate
   ========================================================================== */
export interface CertificateSerialOptions {
  serialNumber?: string;
}

export interface TestimonialData {
  serialNo?: string;
  serialNumber?: string;
  date?: string;
  studentName: string;
  gender?: string | null;
  fatherName?: string;
  motherName?: string;
  address?: string;
  roll: string;
  studentId?: string;
  className: string;
  sectionName?: string;
  academicYear?: string;
  dateOfBirth?: string;
  characterConduct?: string;
  remarks?: string;
}

function formatDobDisplay(raw?: string | null): string {
  const val = (raw ?? "").trim();
  if (!val) return "";
  const iso = val.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]} / ${iso[2]} / ${iso[1]}`;
  }
  return val;
}

export function generateTestimonialHtml(
  data: TestimonialData,
  school: SchoolInfo | null,
  options?: CertificateSerialOptions
): string {
  const serialNo =
    options?.serialNumber ||
    data.serialNumber ||
    data.serialNo ||
    generateDocumentCode("TEST", { year: data.academicYear });
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const g = (data.gender ?? "").trim().toLowerCase();
  const isMale = g === "male" || g === "m" || g === "boy" || g === "boys";
  const isFemale = g === "female" || g === "f" || g === "girl" || g === "girls";
  const childWord = isMale ? "son" : isFemale ? "daughter" : "son / daughter";
  const possPronoun = isMale ? "his" : isFemale ? "her" : "his / her";
  const subjPronoun = isMale ? "he" : isFemale ? "she" : "he / she";
  const objPronoun = isMale ? "him" : isFemale ? "her" : "him / her";

  const headerHtml = renderFullHeader(school, { ornate: true });
  const metaHtml = renderMetaRow({
    serialNo,
    date: dateStr,
    ornate: true,
  });
  const titleHtml = renderDocTitle(
    "TESTIMONIAL & CHARACTER CERTIFICATE",
    "Official Institutional Attestation of Academic Standing & Conduct",
    { ornate: true, ornateVariant: "certificate" }
  );
  const qrHtml = renderQrSvg(serialNo, "Verify Certificate", { sizeMm: 17 });
  const sigHtml = renderSignatureBlocks([
    { title: "Principal", name: school?.principal_name || undefined },
  ], { justify: "flex-end", ornate: true });
  const footerHtml = renderDocFooter({
    docNo: serialNo,
    website: school?.website || "Official Institutional Permanent Record",
    ornate: true,
  });

  const body = `
    <div style="padding: 1mm 3mm; min-height: 214mm; display: flex; flex-direction: column; justify-content: space-between; position: relative; break-inside: avoid; page-break-inside: avoid;">
      <div class="pd-doc-content">
        ${headerHtml}
        ${titleHtml}
        ${metaHtml}

        <div class="pd-cert-luxury-body" style="margin: 6mm 0 10mm 0; text-align: justify;">
          <p style="margin-bottom: 5mm;">
            This is to solemnly certify that <span class="pd-cert-luxury-inline-name">${escapeHtml(data.studentName)}</span>,
            ${childWord} of <strong>${escapeHtml(data.fatherName || "—")}</strong> and <strong>${escapeHtml(data.motherName || "—")}</strong>,
            residing at <strong>${escapeHtml(data.address || "—")}</strong>, bearing Class Roll No. <strong class="pd-num">${escapeHtml(data.roll)}</strong>
            ${data.studentId ? `and Student ID: <strong class="pd-mono">${escapeHtml(data.studentId)}</strong>` : ""},
            was a bona fide and regular student of Class <strong>${escapeHtml(data.className)}</strong>${data.sectionName ? ` (Section: ${escapeHtml(data.sectionName)})` : ""}
            at this institution during the Academic Session <strong>${escapeHtml(yearStr)}</strong>.
          </p>

          ${data.dateOfBirth ? `
            <p style="margin-bottom: 5mm;">
              According to the institutional permanent admission register, ${possPronoun} recorded date of birth is
              <strong class="pd-num">${escapeHtml(formatDobDisplay(data.dateOfBirth))}</strong>
              (in words: <em>${escapeHtml(dateInWords(data.dateOfBirth))}</em>).
            </p>
          ` : ""}

          <p style="margin-bottom: 5mm;">
            During ${possPronoun} tenure of study at this institution, ${possPronoun} moral conduct, academic aptitude, and discipline have been
            ${escapeHtml(data.characterConduct || "exemplary, disciplined, and commendable")}.
            To the best of our official knowledge and records, ${subjPronoun} did not participate in any activities subversive of institutional discipline or the state.
          </p>

          <p>
            I wish ${objPronoun} continued happiness, prosperity, and outstanding success in all future educational pursuits and career endeavors.
          </p>
        </div>
      </div>

      <div class="pd-doc-content">
        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 8mm; margin-bottom: 2mm;">
          <div>
            ${qrHtml}
          </div>
          <div style="flex: 1; max-width: 120mm;">
            ${sigHtml}
          </div>
        </div>
        ${footerHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Testimonial_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
    theme: "ornate",
    ornateVariant: "certificate",
    school,
    ornateCrest: true,
    ornateSeal: true,
  });
}

/* ==========================================================================
   2. Transfer Certificate (TC)
   ========================================================================== */
export interface TransferCertificateData {
  bookNo?: string;
  serialNo?: string;
  serialNumber?: string;
  admissionNo?: string;
  date?: string;
  studentName: string;
  fatherName?: string;
  motherName?: string;
  dateOfBirth?: string;
  studentId?: string;
  roll: string;
  admissionDate?: string;
  admissionClass?: string;
  lastClass: string;
  sectionName?: string;
  academicYear?: string;
  lastExamResult?: string;
  duesCleared?: boolean | string;
  characterConduct?: string;
  applicationDate?: string;
  issueDate?: string;
  reasonForLeaving?: string;
}

export function generateTransferCertificateHtml(
  data: TransferCertificateData,
  school: SchoolInfo | null,
  options?: CertificateSerialOptions
): string {
  const serialNo =
    options?.serialNumber ||
    data.serialNumber ||
    data.serialNo ||
    generateDocumentCode("TC", { year: data.academicYear });
  const dateStr = data.date || data.issueDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const bookNo = data.bookNo || `BK-${new Date().getFullYear()}`;
  const admissionNo = data.admissionNo || data.studentId || `ADM-${data.roll || "01"}`;
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const rows = [
    { label: "1. Name of Student", value: data.studentName },
    { label: "2. Father's Name", value: data.fatherName || "—" },
    { label: "3. Mother's Name", value: data.motherName || "—" },
    {
      label: "4. Date of Birth",
      value: data.dateOfBirth
        ? `${formatDobDisplay(data.dateOfBirth)} (in words: ${dateInWords(data.dateOfBirth)})`
        : "—",
    },
    { label: "5. Student ID", value: data.studentId || data.admissionNo || data.roll },
    { label: "6. Date of Admission & Initial Class", value: `${data.admissionDate || "At Entry"} • Class: ${data.admissionClass || data.lastClass}` },
    { label: "7. Class in Which Student Last Studied", value: `Class ${data.lastClass}${data.sectionName ? ` (Section ${data.sectionName})` : ""} • Roll: ${data.roll}` },
    { label: "8. Academic Session", value: yearStr },
    { label: "9. Academic Result", value: data.lastExamResult || "Passed & Qualified for Higher Academic Advancement" },
    { label: "10. Institutional Dues & Fee Status", value: data.duesCleared === false ? "Outstanding Dues Present" : "All Institutional Dues & Fees Cleared to Date" },
    { label: "11. General Conduct and Moral Character", value: data.characterConduct || "Good and Commendable" },
    { label: "12. Date of Application for Certificate", value: data.applicationDate || dateStr },
    { label: "13. Date of Certificate Issuance", value: dateStr },
    { label: "14. Reason for Leaving Institution", value: data.reasonForLeaving || "Guardian's Request" },
  ];

  const tableRowsHtml = rows.map((r, idx) => `
    <tr>
      <td class="pd-cert-luxury-key" style="width: 68mm; background-color: var(--p-fill); padding: 1.15mm 2.6mm; border: 0.65pt solid var(--p-table-border, var(--p-hair));">${escapeHtml(r.label)}</td>
      <td class="${idx === 0 || idx === 4 ? "pd-cert-luxury-val-strong" : ""}" style="padding: 1.15mm 2.6mm; border: 0.65pt solid var(--p-table-border, var(--p-hair));">${escapeHtml(r.value)}</td>
    </tr>
  `).join("");

  const headerHtml = renderFullHeader(school, { ornate: true });
  const metaHtml = renderMetaRow({
    serialNo,
    leftExtra: `<span style="margin-left: 3mm; font-size: 8.5pt; color: var(--p-ink-2);">Book No: <strong>${escapeHtml(bookNo)}</strong> • Adm No: <strong>${escapeHtml(admissionNo)}</strong></span>`,
    date: dateStr,
    ornate: true,
  });
  const titleHtml = renderDocTitle(
    "TRANSFER CERTIFICATE",
    "Official Record of Institutional Clearance & Release",
    { ornate: true, ornateVariant: "certificate" }
  );
  const qrHtml = renderQrSvg(serialNo, "Verify TC", { sizeMm: 14.5 });
  const sigHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Accountant" },
    { title: "Principal", name: school?.principal_name || undefined },
  ], { ornate: true });
  const footerHtml = renderDocFooter({
    docNo: serialNo,
    website: school?.website || "Official Institutional Permanent Record",
    ornate: true,
  });

  const body = `
    <div class="pd-tc-sheet" style="padding: 0.5mm 1.5mm; position: relative; break-inside: avoid; page-break-inside: avoid;">
      <div class="pd-doc-content">
        ${headerHtml}
        ${titleHtml}
        ${metaHtml}

        <table class="pd-table pd-cert-luxury-table pd-cert-luxury-table--compact" style="margin-top: 2mm; margin-bottom: 2.5mm;">
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>

        <div class="pd-cert-luxury-body" style="border-left: 2pt solid var(--p-accent); padding: 1mm 3mm; margin-bottom: 2.5mm; font-size: 9.8pt !important; line-height: 1.35 !important;">
          <strong>Declaration:</strong> Certified that the above particulars are in accordance with the records of the institution's permanent admission and examination registers.
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 6mm; margin-top: 2.5mm; margin-bottom: 1.5mm;">
          <div style="flex-shrink: 0;">
            ${qrHtml}
          </div>
          <div style="flex: 1; min-width: 0;">
            ${sigHtml}
          </div>
        </div>

        ${footerHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Transfer_Certificate_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
    theme: "ornate",
    ornateVariant: "certificate",
    school,
    ornateCrest: true,
    ornateSeal: true,
    extraCss: `
      .pd-tc-sheet .pd-header-full { margin-bottom: 1mm; }
      .pd-tc-sheet .pd-double-rule { margin: 1.5mm 0 2mm; }
      .pd-tc-sheet .pd-title-wrap { margin: 1mm 0 2mm; }
      .pd-tc-sheet .pd-title-wrap--certificate .pd-doc-title { font-size: 16.5pt !important; }
      .pd-tc-sheet .pd-meta-row { margin-bottom: 1.5mm; }
      .pd-tc-sheet .pd-signatures { margin-top: 1.5mm; padding-top: 0; gap: 3mm; }
      .pd-tc-sheet .pd-sig-block { width: 39mm; }
      .pd-tc-sheet .pd-sig-space { height: 11mm; }
      .pd-tc-sheet .pd-footer { margin-top: 2.5mm; padding-top: 1.2mm; }
    `,
  });
}

/* ==========================================================================
   3. Examination Admit Card (Ornate Colorful Institutional Layout)
   ========================================================================== */
export interface ExamScheduleItem {
  date: string;
  day?: string;
  subject: string;
  subjectCode?: string;
  time: string;
  room?: string;
}

export interface AdmitCardData {
  serialNo?: string;
  examName: string;
  academicYear?: string;
  studentName: string;
  fatherName?: string;
  motherName?: string;
  dateOfBirth?: string;
  groupName?: string;
  className: string;
  sectionName?: string;
  roll: string;
  studentId?: string;
  hallOrCenter?: string;
  studentPhotoUrl?: string;
  clearanceStatus?: "Fee Cleared" | "Approved Override";
  schedule: ExamScheduleItem[];
  instructions?: string[];
}

function renderAdmitCornerSvg(): string {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true">
      <path d="M2 38 V6 Q2 2 6 2 H38" fill="none" stroke="#1E2A78" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M7 33 V10 Q7 7 10 7 H33" fill="none" stroke="#C8922E" stroke-width="1.35" stroke-linecap="round"/>
      <path d="M12 24 V14 Q12 12 14 12 H24" fill="none" stroke="#2F3EC2" stroke-width="0.9" stroke-opacity="0.7"/>
      <polygon points="10,10 14,6 18,10 14,14" fill="#C8922E"/>
      <circle cx="14" cy="10" r="1.4" fill="#FFFFFF"/>
      <circle cx="24" cy="7" r="1.3" fill="#1E2A78"/>
      <circle cx="7" cy="24" r="1.3" fill="#1E2A78"/>
    </svg>
  `;
}

function renderAdmitWatermarkSvg(logoUrl: string | null): string {
  if (logoUrl) {
    return `<img src="${escapeHtml(logoUrl)}" alt="" style="width: 48mm; height: 48mm; object-fit: contain; filter: grayscale(20%);" />`;
  }
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="46mm" height="46mm" aria-hidden="true">
      <circle cx="60" cy="60" r="54" fill="none" stroke="#1E2A78" stroke-width="2"/>
      <circle cx="60" cy="60" r="46" fill="none" stroke="#C8922E" stroke-width="1.2" stroke-dasharray="4 3"/>
      <polygon points="60,12 72,48 108,60 72,72 60,108 48,72 12,60 48,48" fill="none" stroke="#1E2A78" stroke-width="1.4"/>
      <circle cx="60" cy="60" r="14" fill="none" stroke="#C8922E" stroke-width="1.4"/>
    </svg>
  `;
}

function formatAdmitCardTitle(examName?: string | null, academicYear?: string | null): string {
  const yearStr = (academicYear || "").trim();
  let prefix = (examName || "").trim();
  if (yearStr && prefix.endsWith(yearStr)) {
    prefix = prefix.slice(0, prefix.length - yearStr.length).trim();
  }
  prefix = prefix.replace(/\b(examinations?|exams?)\s*$/i, "").trim();
  const parts = [prefix, "EXAMINATION ADMIT CARD", yearStr].filter(Boolean);
  return parts.join(" ").toUpperCase();
}

export function renderSingleAdmitCardHtml(
  data: AdmitCardData,
  school: SchoolInfo | null,
  options: { compact?: boolean } = {}
): string {
  const isCompact = Boolean(options.compact);
  const serialNo =
    data.serialNo ||
    generateDocumentCode("ADM", { year: data.academicYear });
  const schoolName = (school?.name || INSTITUTION_DEFAULTS.name).trim();
  const schoolAddress = (school?.address || INSTITUTION_DEFAULTS.address).trim();
  const contactLine = formatInstitutionContactLine(school);
  const eiin = (school?.eiin ?? "").toString().trim();
  const fullContactLine = [eiin ? `EIIN: ${eiin}` : "", contactLine]
    .filter(Boolean)
    .join(" · ");
  const logoUrl = getSafeMediaUrl(school?.logo_url);
  const safeStudentPhoto = getSafeMediaUrl(data.studentPhotoUrl);

  const schedList = data.schedule || [];
  const hasDay = schedList.some((item) => Boolean(item.day && item.day.trim()));
  const hasSubjectCode = schedList.some((item) =>
    Boolean(item.subjectCode && item.subjectCode.trim())
  );

  let scheduleBlockHtml = "";
  if (schedList.length === 0) {
    scheduleBlockHtml = `
      <table class="pd-ac-schedule-table">
        <thead>
          <tr>
            <th style="width: 24mm;">Date</th>
            <th style="width: 16mm;">Day</th>
            <th>Subject</th>
            <th style="width: 28mm;">Time</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colspan="4" class="pd-text-center" style="color: #1E293B !important; padding: 2.2mm !important;">
              Examination schedule will be notified on the official notice board.
            </td>
          </tr>
        </tbody>
      </table>
    `;
  } else if (schedList.length >= 2) {
    const mid = Math.ceil(schedList.length / 2);
    const leftItems = schedList.slice(0, mid);
    const rightItems = schedList.slice(mid);
    const tableFontSize = isCompact ? "6.5pt" : "7.6pt";
    const cellPad = isCompact ? "0.6mm 1.1mm" : "0.95mm 1.4mm";
    const renderColumnTable = (items: ExamScheduleItem[]) => `
      <table class="pd-ac-schedule-table" style="font-size: ${tableFontSize};">
        <thead>
          <tr>
            <th style="width: ${isCompact ? "17mm" : "20mm"}; padding: ${cellPad} !important; white-space: nowrap;">Date</th>
            ${hasDay ? `<th style="width: ${isCompact ? "9.5mm" : "11mm"}; padding: ${cellPad} !important; white-space: nowrap;">Day</th>` : ""}
            <th style="padding: ${cellPad} !important;">Subject</th>
            ${hasSubjectCode ? `<th style="width: 11mm; padding: ${cellPad} !important; white-space: nowrap;">Code</th>` : ""}
            <th style="width: ${isCompact ? "19mm" : "22mm"}; padding: ${cellPad} !important; white-space: nowrap;">Time</th>
          </tr>
        </thead>
        <tbody>
          ${items
        .map(
          (item) => `
            <tr>
              <td class="pd-num" style="padding: ${cellPad} !important; white-space: nowrap;">${escapeHtml(item.date)}</td>
              ${hasDay ? `<td style="padding: ${cellPad} !important; white-space: nowrap;">${escapeHtml((item.day || "—").slice(0, 3))}</td>` : ""}
              <td data-emphasis="true" style="padding: ${cellPad} !important;">${escapeHtml(item.subject)}</td>
              ${hasSubjectCode ? `<td class="pd-mono" style="padding: ${cellPad} !important; white-space: nowrap;">${escapeHtml(item.subjectCode || "—")}</td>` : ""}
              <td class="pd-num" style="padding: ${cellPad} !important; white-space: nowrap;">${escapeHtml(item.time)}</td>
            </tr>
          `
        )
        .join("")}
        </tbody>
      </table>
    `;
    scheduleBlockHtml = `
      <div class="pd-ac-schedule-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: ${isCompact ? "1.6mm" : "2.2mm"}; padding: ${isCompact ? "1.1mm" : "1.5mm"}; background: #FFFFFF !important; align-items: start;">
        ${renderColumnTable(leftItems)}
        ${renderColumnTable(rightItems)}
      </div>
    `;
  } else {
    const item = schedList[0];
    scheduleBlockHtml = `
      <table class="pd-ac-schedule-table">
        <thead>
          <tr>
            <th style="width: 24mm;">Date</th>
            ${hasDay ? `<th style="width: 16mm;">Day</th>` : ""}
            <th>Subject</th>
            ${hasSubjectCode ? `<th style="width: 15mm;">Code</th>` : ""}
            <th style="width: 28mm;">Time</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="pd-num">${escapeHtml(item.date)}</td>
            ${hasDay ? `<td>${escapeHtml(item.day || "—")}</td>` : ""}
            <td data-emphasis="true">${escapeHtml(item.subject)}</td>
            ${hasSubjectCode ? `<td class="pd-mono">${escapeHtml(item.subjectCode || "—")}</td>` : ""}
            <td class="pd-num">${escapeHtml(item.time)}</td>
          </tr>
        </tbody>
      </table>
    `;
  }

  const admitCardTitle = formatAdmitCardTitle(data.examName, data.academicYear);
  const groupLabel = (data.groupName || "").trim() || "General";
  const hasDob = Boolean(data.dateOfBirth && data.dateOfBirth.trim());
  const clearanceLabel = data.clearanceStatus || "Fee Cleared";
  const isOverrideClearance = clearanceLabel === "Approved Override";

  const extraBioRowHtml = hasDob
    ? `
      <tr>
        <td class="pd-ac-bio-label">Exam Hall</td>
        <td class="pd-ac-bio-val" data-emphasis="true">: ${escapeHtml(data.hallOrCenter || "Main Campus")}</td>
        <td class="pd-ac-bio-label">Clearance</td>
        <td class="pd-ac-bio-val pd-ms-bio-val--nowrap">: <span class="pd-ac-clearance-pill${isOverrideClearance ? " pd-ac-clearance-pill--override" : ""}" data-emphasis="true">${escapeHtml(clearanceLabel)}</span></td>
      </tr>
    `
    : "";

  const row5RightHtml = hasDob
    ? `
      <td class="pd-ac-bio-label">Date of Birth</td>
      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(formatDobDisplay(data.dateOfBirth))}</td>
    `
    : `
      <td class="pd-ac-bio-label">Exam Hall</td>
      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(data.hallOrCenter || "Main Campus")}</td>
    `;

  const signaturesHtml = isCompact
    ? `
      <div class="pd-ac-sigs">
        <div class="pd-ac-sig-item">
          <div class="pd-ac-sig-space"></div>
          <div class="pd-ac-sig-line">
            <div class="pd-ac-sig-title" data-emphasis="true">Controller of Examinations</div>
          </div>
        </div>
        <div class="pd-ac-sig-item">
          <div class="pd-ac-sig-space"></div>
          <div class="pd-ac-sig-line">
            <div class="pd-ac-sig-title" data-emphasis="true">Principal</div>
            ${school?.principal_name ? `<div class="pd-ac-sig-sub">${escapeHtml(school.principal_name)}</div>` : ""}
          </div>
        </div>
      </div>
    `
    : `
      <div class="pd-ac-sigs">
        <div class="pd-ac-sig-item">
          <div class="pd-ac-sig-space"></div>
          <div class="pd-ac-sig-line">
            <div class="pd-ac-sig-title" data-emphasis="true">Class Teacher</div>
          </div>
        </div>
        <div class="pd-ac-sig-item">
          <div class="pd-ac-sig-space"></div>
          <div class="pd-ac-sig-line">
            <div class="pd-ac-sig-title" data-emphasis="true">Controller of Examinations</div>
          </div>
        </div>
        <div class="pd-ac-sig-item">
          <div class="pd-ac-sig-space"></div>
          <div class="pd-ac-sig-line">
            <div class="pd-ac-sig-title" data-emphasis="true">Principal</div>
            ${school?.principal_name ? `<div class="pd-ac-sig-sub">${escapeHtml(school.principal_name)}</div>` : ""}
          </div>
        </div>
      </div>
    `;

  const cornerSvg = renderAdmitCornerSvg();

  return `
    <div class="pd-admit-card pd-ac-card${isCompact ? " pd-ac-card--compact" : ""}">
      <div class="pd-ac-frame-mid">
        <div class="pd-ac-frame-inner">
          <span class="pd-ac-corner pd-ac-corner--tl" aria-hidden="true">${cornerSvg}</span>
          <span class="pd-ac-corner pd-ac-corner--tr" aria-hidden="true">${cornerSvg}</span>
          <span class="pd-ac-corner pd-ac-corner--bl" aria-hidden="true">${cornerSvg}</span>
          <span class="pd-ac-corner pd-ac-corner--br" aria-hidden="true">${cornerSvg}</span>

          <div class="pd-ac-watermark" aria-hidden="true">
            ${renderAdmitWatermarkSvg(logoUrl)}
          </div>

          <div class="pd-ac-content">
            <!-- Colorful Institutional Header Banner -->
            <div class="pd-ac-header">
              ${logoUrl ? `<div class="pd-ac-logo-wrap"><img src="${escapeHtml(logoUrl)}" alt="Institution Logo" /></div>` : ""}
              <div class="pd-ac-header-text"${logoUrl ? ` style="padding-right: ${isCompact ? "9.5mm" : "13mm"};"` : ""}>
                <h1 class="pd-ac-school-name" data-heading="true">${escapeHtml(schoolName)}</h1>
                ${schoolAddress ? `<p class="pd-ac-school-address">${escapeHtml(schoolAddress)}</p>` : ""}
                ${fullContactLine ? `<p class="pd-ac-school-contact">${escapeHtml(fullContactLine)}</p>` : ""}
              </div>
            </div>

            <!-- Ornamental Title Ribbon -->
            <div class="pd-ac-title-ribbon">
              <span class="pd-ac-title-diamond" aria-hidden="true"></span>
              <h2 class="pd-doc-title pd-section-title pd-ac-title" data-heading="true">${escapeHtml(admitCardTitle)}</h2>
              <span class="pd-ac-title-diamond" aria-hidden="true"></span>
            </div>

            <!-- Serial Row -->
            <div class="pd-meta-row">
              <div><strong>SERIAL NO:</strong> <span class="pd-mono">${escapeHtml(serialNo)}</span></div>
            </div>

            <!-- Student Info (Result Card Alignment) + Photo & Signature Box -->
            <div class="pd-ac-hero-row">
              <div class="pd-ac-bio-card">
                <table class="pd-ac-bio-table">
                  <tbody>
                    <tr>
                      <td class="pd-ac-bio-label">Name of Student</td>
                      <td colspan="3" class="pd-ac-bio-val pd-ac-bio-name" data-emphasis="true">: ${escapeHtml(data.studentName)}</td>
                    </tr>
                    <tr>
                      <td class="pd-ac-bio-label">Father's Name</td>
                      <td class="pd-ac-bio-val" data-emphasis="true">: ${escapeHtml(data.fatherName || "—")}</td>
                      <td class="pd-ac-bio-label">Roll No.</td>
                      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap pd-num pd-ac-bio-roll" data-emphasis="true">: ${escapeHtml(data.roll)}</td>
                    </tr>
                    <tr>
                      <td class="pd-ac-bio-label">Mother's Name</td>
                      <td class="pd-ac-bio-val" data-emphasis="true">: ${escapeHtml(data.motherName || "—")}</td>
                      <td class="pd-ac-bio-label">Student ID</td>
                      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.studentId || "—")}</td>
                    </tr>
                    <tr>
                      <td class="pd-ac-bio-label">Class</td>
                      <td class="pd-ac-bio-val" data-emphasis="true">: ${escapeHtml(data.className)}</td>
                      <td class="pd-ac-bio-label">Section</td>
                      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(data.sectionName || "—")}</td>
                    </tr>
                    <tr>
                      <td class="pd-ac-bio-label">Group</td>
                      <td class="pd-ac-bio-val pd-ms-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(groupLabel)}</td>
                      ${row5RightHtml}
                    </tr>
                    ${extraBioRowHtml}
                  </tbody>
                </table>
              </div>

              <div class="pd-ac-media-col">
                <div class="pd-admit-photo-box pd-ac-photo-box">
                  <div class="pd-ac-photo-inner">
                    ${safeStudentPhoto
      ? `<img src="${escapeHtml(safeStudentPhoto)}" alt="Candidate Photo" />`
      : `<span style="font-size: ${isCompact ? "6.2pt" : "7pt"}; color: #1E293B; text-transform: uppercase; letter-spacing: 0.04em;">Passport<br/>Photo</span>`
    }
                  </div>
                </div>
                <div class="pd-admit-sig-box pd-ac-sig-box">
                  <div class="pd-ac-sig-rule"></div>
                  <span class="pd-ac-sig-label">Candidate's Signature</span>
                </div>
              </div>
            </div>

            <!-- Exam Routine / Schedule Section -->
            <div class="pd-ac-schedule-wrap">
              <div class="pd-ac-schedule-banner">
                <span data-emphasis="true">Examination Schedule &amp; Routine</span>
              </div>
              ${scheduleBlockHtml}
            </div>

            <!-- Verification QR & Authorized Signatures -->
            <div class="pd-ac-footer-row">
              <div class="pd-ac-qr-card">
                ${renderQrSvg(serialNo, "", { sizeMm: isCompact ? 13 : 16.5, hideCodeText: true })}
              </div>
              ${signaturesHtml}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateAdmitCardHtml(
  data: AdmitCardData,
  school: SchoolInfo | null
): string {
  const cardHtml = renderSingleAdmitCardHtml(data, school, { compact: false });

  return wrapInPrintHtml({
    title: `Admit_Card_${data.studentName}_${data.roll}`,
    body: `<div style="max-width: 194mm; margin: 0 auto;">${cardHtml}</div>`,
    orientation: "portrait",
    theme: "classic",
    school,
    extraCss: `
      @page { size: A4 portrait; margin: 8mm 8mm; @bottom-right { content: none; } }
      html, body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      @media screen {
        body { padding: 4mm; background: #F1F5F9; }
      }
    `,
  });
}

export function generateBulkAdmitCardsHtml(
  cards: AdmitCardData[],
  school: SchoolInfo | null
): string {
  if (!cards || cards.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < cards.length; i += 2) {
    const card1 = renderSingleAdmitCardHtml(cards[i], school, { compact: true });
    const card2 = cards[i + 1]
      ? renderSingleAdmitCardHtml(cards[i + 1], school, { compact: true })
      : "";
    const isLast = i + 2 >= cards.length;

    pages.push(`
      <div class="pd-page" style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"}; padding: 0; background: transparent;">
        ${card1}
        ${card2
        ? `
          <div class="pd-cut-divider" style="margin: 2.8mm 0;">
            <div class="pd-cut-line"></div>
            <div class="pd-cut-badge" style="font-size: 7.2pt;">✂ <span>Cut Along Line</span></div>
          </div>
          ${card2}
        `
        : ""
      }
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_Admit_Cards_${cards[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
    theme: "classic",
    school,
    extraCss: `
      @page { size: A4 portrait; margin: 6mm 8mm; @bottom-right { content: none; } }
      html, body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      @media screen {
        body { padding: 4mm; background: #F1F5F9; }
        .pd-page { max-width: 194mm; margin: 0 auto 6mm; }
      }
    `,
  });
}

/* ==========================================================================
   4. Student Identity Cards (Vertical CR80: 53.98mm × 85.6mm)
   ========================================================================== */
export interface StudentIdCardData {
  id: string;
  studentId?: string;
  verificationCode?: string;
  name: string;
  roll: string;
  className: string;
  sectionName?: string;
  groupName?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  emergencyPhone?: string;
  guardianName?: string;
  address?: string;
  photoUrl?: string;
  academicYear?: string;
}

function toSafeSvgIdKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned || "card";
}

function getIdCardPersonInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "ID";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function renderIdCardTwoToneNameHtml(fullName: string): string {
  const trimmed = fullName.trim() || "—";
  const len = trimmed.length;
  const fontSizePt = len <= 15 ? 9.1 : len <= 21 ? 8.1 : len <= 27 ? 7.2 : 6.5;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const content =
    parts.length >= 2
      ? `${escapeHtml(parts.slice(0, -1).join(" "))} <span class="pd-id-person-name-accent">${escapeHtml(parts[parts.length - 1])}</span>`
      : escapeHtml(trimmed);
  return `<div class="pd-section-title pd-id-person-name" style="font-size: ${fontSizePt}pt;">${content}</div>`;
}

function renderIdCardBrandMarkSvg(): string {
  return `
    <div class="pd-id-brand-mark" aria-hidden="true">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" width="100%" height="100%">
        <rect x="3" y="3" width="11" height="11" rx="2.4" fill="none" stroke="#FFFFFF" stroke-width="2" />
        <rect x="14" y="14" width="11" height="11" rx="2.4" fill="none" stroke="#DCE4FF" stroke-width="2" />
        <rect x="9.5" y="9.5" width="9" height="9" rx="2" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-width="1.6" />
      </svg>
    </div>
  `;
}

function renderIdCardTopWaveSvg(gradId: string): string {
  return `
    <svg class="pd-id-wave-top" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 204 123" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="${escapeHtml(gradId)}" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#19235C" />
          <stop offset="52%" stop-color="#2B39AF" />
          <stop offset="100%" stop-color="#3B49DF" />
        </linearGradient>
      </defs>
      <path d="M 0 0 L 204 0 L 204 72 C 198 94 184 114 168 114 C 146 114 140 53 102 53 C 64 53 58 108 36 108 C 20 108 6 92 0 74 Z" fill="url(#${escapeHtml(gradId)})" />
    </svg>
  `;
}

function renderIdCardBottomWaveSvg(gradId: string): string {
  return `
    <svg class="pd-id-wave-bottom" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 204 100" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="${escapeHtml(gradId)}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#3B49DF" />
          <stop offset="48%" stop-color="#2B39AF" />
          <stop offset="100%" stop-color="#19235C" />
        </linearGradient>
      </defs>
      <path d="M 0 100 L 0 34 C 6 18 20 6 36 6 C 58 6 64 50 102 50 C 140 50 146 10 168 10 C 184 10 198 22 204 38 L 204 100 Z" fill="url(#${escapeHtml(gradId)})" />
    </svg>
  `;
}

function cleanIdCardText(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (/^[-—–]+$/.test(trimmed)) return "";
  if (/^(n\/a|na|none|null|undefined)$/i.test(trimmed)) return "";
  return trimmed;
}

const ID_CARD_DUMMY_DOMAINS = [
  "example.com",
  "example.org",
  "example.net",
  "yourwebsite.com",
  "yourdomain.com",
  "yoursite.com",
  "institution.edu",
  "mail.com",
  "test.com",
  "localhost",
];

function cleanIdCardWebsite(raw?: string | null): string {
  const cleaned = cleanIdCardText(raw);
  if (!cleaned) return "";
  const stripped = cleaned.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const lower = stripped.toLowerCase();
  if (
    !stripped ||
    ID_CARD_DUMMY_DOMAINS.some((d) => lower === d || lower.endsWith(`.${d}`) || lower.includes(`/${d}`))
  ) {
    return "";
  }
  return stripped;
}

function cleanIdCardEmail(raw?: string | null): string {
  const cleaned = cleanIdCardText(raw);
  if (!cleaned || !cleaned.includes("@")) return "";
  const lower = cleaned.toLowerCase();
  const domain = lower.split("@")[1] || "";
  if (
    lower === "yoururl@mail.com" ||
    lower === "name@institution.edu" ||
    lower === "test@test.com" ||
    ID_CARD_DUMMY_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))
  ) {
    return "";
  }
  return cleaned;
}

const ID_CARD_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function formatIdCardDob(raw?: string | null): string {
  const cleaned = cleanIdCardText(raw);
  if (!cleaned) return "";
  const iso = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const year = iso[1];
    const monthIdx = Number(iso[2]) - 1;
    const day = iso[3];
    if (monthIdx >= 0 && monthIdx < 12) {
      return `${day} ${ID_CARD_MONTHS[monthIdx]} ${year}`;
    }
  }
  return cleaned;
}

function formatIdCardClassLine(
  className?: string | null,
  sectionName?: string | null,
  groupName?: string | null
): string {
  const rawClass = cleanIdCardText(className);
  const rawSection = cleanIdCardText(sectionName);
  const rawGroup = cleanIdCardText(groupName);
  const formattedClass = rawClass
    ? /^class\b/i.test(rawClass)
      ? rawClass
      : `Class ${rawClass}`
    : "";
  const formattedSection = rawSection
    ? /^section\b/i.test(rawSection)
      ? rawSection
      : `Section ${rawSection}`
    : "";
  const showGroup =
    Boolean(rawGroup) &&
    rawGroup.toLowerCase() !== "general" &&
    rawGroup.toLowerCase() !== "common";
  return [formattedClass, formattedSection, showGroup ? rawGroup : ""]
    .filter(Boolean)
    .join(" · ");
}

function formatIdCardFooterLine(school: SchoolInfo | null): string {
  const website = cleanIdCardWebsite(school?.website);
  if (website) {
    return website;
  }
  const schoolPhone = sanitizeInstitutionalPhone(school?.phone);
  if (schoolPhone) {
    return `Office: ${schoolPhone}`;
  }
  const rawAddress = cleanIdCardText(school?.address) || INSTITUTION_DEFAULTS.address;
  const segments = rawAddress.split(",").map((s) => s.trim()).filter(Boolean);
  return segments.length > 2 ? segments.slice(-3).join(", ") : rawAddress;
}

interface IdCardMetaRow {
  label: string;
  value: string;
  variant?: "default" | "strong" | "accent" | "mono" | "num";
  wrap?: boolean;
}

function renderIdCardMetaRowsHtml(rows: IdCardMetaRow[]): string {
  return rows
    .map((row) => {
      const baseCls =
        row.variant === "strong"
          ? "pd-id-meta-val pd-id-meta-val--strong"
          : row.variant === "accent"
            ? "pd-id-meta-val pd-id-meta-val--accent pd-num"
            : row.variant === "mono"
              ? "pd-id-meta-val pd-id-meta-val--strong pd-mono"
              : row.variant === "num"
                ? "pd-id-meta-val pd-num"
                : "pd-id-meta-val";
      const cls = row.wrap ? `${baseCls} pd-id-meta-val--wrap` : baseCls;
      const sizeStyle =
        row.value.length > 29
          ? ` style="font-size: 4.85pt;"`
          : row.value.length > 24
            ? ` style="font-size: 5.25pt;"`
            : row.value.length > 20
              ? ` style="font-size: 5.7pt;"`
              : "";
      return `
        <span class="pd-id-meta-key" data-emphasis="true">${escapeHtml(row.label)}</span>
        <span class="pd-id-meta-sep">:</span>
        <span class="${cls}"${sizeStyle} data-emphasis="${row.variant === "strong" || row.variant === "accent" || row.variant === "mono" ? "true" : "false"}">${escapeHtml(row.value)}</span>
      `;
    })
    .join("");
}

export function renderSingleIdCardFrontHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolName = cleanIdCardText(school?.name) || INSTITUTION_DEFAULTS.name;
  const logoUrl = getSafeMediaUrl(school?.logo_url);
  const photoUrl = getSafeMediaUrl(student.photoUrl);
  const footerLine = formatIdCardFooterLine(school);
  const gradId = `pd-id-sf-${toSafeSvgIdKey(student.id || student.roll)}`;
  const brandFontSize = schoolName.length > 26 ? "5.8pt" : "6.35pt";

  const classLine = formatIdCardClassLine(student.className, student.sectionName, student.groupName);
  const cleanRoll = cleanIdCardText(student.roll);
  const cleanStudentId = cleanIdCardText(student.studentId);
  const hasDistinctStudentId =
    Boolean(cleanStudentId) &&
    cleanStudentId.toLowerCase() !== cleanRoll.toLowerCase();
  const cleanDob = formatIdCardDob(student.dateOfBirth);
  const cleanBlood = cleanIdCardText(student.bloodGroup);
  const cleanGuardian = cleanIdCardText(student.guardianName);
  const cleanPhone = sanitizeInstitutionalPhone(student.emergencyPhone);

  const metaRows: IdCardMetaRow[] = [];
  if (hasDistinctStudentId) {
    metaRows.push({ label: "ID No", value: cleanStudentId, variant: "mono" });
  }
  if (cleanRoll) {
    metaRows.push({ label: "Roll No", value: cleanRoll, variant: "accent" });
  }
  if (cleanDob) {
    metaRows.push({ label: "DOB", value: cleanDob, variant: "num" });
  }
  if (cleanBlood) {
    metaRows.push({ label: "Blood", value: cleanBlood, variant: "strong" });
  }
  if (cleanGuardian) {
    metaRows.push({ label: "Guardian", value: cleanGuardian });
  }
  if (cleanPhone) {
    metaRows.push({ label: "Phone", value: cleanPhone, variant: "num" });
  }

  return `
    <div class="pd-id-card pd-minimal-card">
      ${renderIdCardTopWaveSvg(gradId)}
      <div class="pd-id-front-inner">
        <div class="pd-id-brand-header">
          ${logoUrl
      ? `<div class="pd-id-brand-logo-wrap"><img src="${escapeHtml(logoUrl)}" alt="Institution Logo" /></div>`
      : renderIdCardBrandMarkSvg()
    }
          <div class="pd-id-brand-text">
            <h3 class="pd-id-brand-name" style="font-size: ${brandFontSize};">${escapeHtml(schoolName)}</h3>
            <div class="pd-id-brand-sub">Student Identity Card</div>
          </div>
        </div>

        <div class="pd-id-avatar-wrap">
          ${photoUrl
      ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(student.name)}" />`
      : `<span class="pd-id-avatar-initials">${escapeHtml(getIdCardPersonInitials(student.name))}</span>`
    }
        </div>

        <div class="pd-id-identity">
          ${renderIdCardTwoToneNameHtml(student.name)}
          ${classLine ? `<div class="pd-id-person-role">${escapeHtml(classLine)}</div>` : ""}
        </div>

        ${metaRows.length > 0 ? `<div class="pd-id-meta-grid">${renderIdCardMetaRowsHtml(metaRows)}</div>` : ""}

        <div class="pd-id-front-footer">
          ${footerLine ? `<div class="pd-id-site-line">${escapeHtml(footerLine)}</div>` : ""}
          <div class="pd-id-bar-bottom" aria-hidden="true"></div>
        </div>
      </div>
    </div>
  `;
}

export function renderSingleIdCardBackHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolName = cleanIdCardText(school?.name) || INSTITUTION_DEFAULTS.name;
  const schoolAddress = cleanIdCardText(school?.address) || INSTITUTION_DEFAULTS.address;
  const schoolPhone = sanitizeInstitutionalPhone(school?.phone);
  const principalName = cleanIdCardText(school?.principal_name);
  const yearStr =
    cleanIdCardText(student.academicYear) ||
    cleanIdCardText(school?.current_academic_year) ||
    String(new Date().getFullYear());
  const gradId = `pd-id-sb-${toSafeSvgIdKey(student.id || student.roll)}`;
  const qrPayload =
    student.verificationCode ||
    buildStudentIdCardQrCode(student.id) ||
    generateDocumentCode("SID", { year: student.academicYear });

  const studentAddress = cleanIdCardText(student.address);
  const showStudentAddress =
    Boolean(studentAddress) &&
    studentAddress.toLowerCase() !== schoolAddress.toLowerCase();
  const qrSizeMm = showStudentAddress ? 14.2 : 15.5;

  return `
    <div class="pd-id-card pd-minimal-card">
      ${renderIdCardBottomWaveSvg(gradId)}
      <div class="pd-id-back-inner">
        <div class="pd-id-bar-top" aria-hidden="true"></div>

        <div class="pd-id-back-bullets">
          <div class="pd-id-back-bullet">
            <span class="pd-id-back-dot" aria-hidden="true"></span>
            <span>This card is the official property of ${escapeHtml(schoolName)} and is non-transferable.</span>
          </div>
          <div class="pd-id-back-bullet">
            <span class="pd-id-back-dot" aria-hidden="true"></span>
            <span>If found, please return to ${escapeHtml(schoolAddress)}${schoolPhone ? ` or call ${escapeHtml(schoolPhone)}` : ""}.</span>
          </div>
        </div>

        ${
          showStudentAddress
            ? `<div class="pd-id-back-address"><span class="pd-id-back-address-label" data-emphasis="true">Address:</span> ${escapeHtml(studentAddress)}</div>`
            : ""
        }

        <div class="pd-id-qr-wrap">
          ${renderQrSvg(qrPayload, "", { sizeMm: qrSizeMm, hideCodeText: true })}
        </div>

        <div class="pd-id-back-sig">
          <div class="pd-id-back-sig-space"></div>
          <div class="pd-id-back-sig-line"></div>
          <div class="pd-id-back-sig-title" data-emphasis="true">Principal</div>
          ${principalName ? `<div class="pd-id-back-sig-name">${escapeHtml(principalName)}</div>` : ""}
        </div>

        <div class="pd-id-back-dates-wrap">
          <div class="pd-id-back-dates">
            <span class="pd-id-back-dates-key" data-emphasis="true">Session</span>
            <span class="pd-id-back-dates-sep">:</span>
            <span class="pd-id-back-dates-val pd-num" data-emphasis="true">${escapeHtml(yearStr)}</span>

            <span class="pd-id-back-dates-key" data-emphasis="true">Valid Thru</span>
            <span class="pd-id-back-dates-sep">:</span>
            <span class="pd-id-back-dates-val pd-num" data-emphasis="true">31 Dec ${escapeHtml(yearStr)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function wrapWithIdCropMarks(cardHtml: string): string {
  return `
    <div class="pd-id-crop">
      <span class="pd-id-crop-tl" aria-hidden="true"></span>
      <span class="pd-id-crop-tr" aria-hidden="true"></span>
      <span class="pd-id-crop-bl" aria-hidden="true"></span>
      <span class="pd-id-crop-br" aria-hidden="true"></span>
      ${cardHtml}
    </div>
  `;
}

function renderEmptyIdCardSlotHtml(): string {
  return `<div class="pd-id-crop"><div class="pd-id-card" style="border-color: transparent; background: transparent !important;"></div></div>`;
}

export function generateStudentIdCardHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const frontHtml = wrapWithIdCropMarks(renderSingleIdCardFrontHtml(student, school));
  const backHtml = wrapWithIdCropMarks(renderSingleIdCardBackHtml(student, school));

  const body = `
    <div class="pd-id-single-stage">
      <div class="pd-id-single-col">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3.5mm; text-align: center;">Front Side (CR80: 53.98mm &times; 85.6mm)</div>
        ${frontHtml}
      </div>
      <div class="pd-id-single-col">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3.5mm; text-align: center;">Back Side (CR80: 53.98mm &times; 85.6mm)</div>
        ${backHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `ID_Card_${student.name}_${student.roll}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "card",
    school,
    extraCss: `@page { size: A4 portrait; margin: 10mm; @bottom-right { content: none; } }`,
  });
}

export function generateBulkIdCardsHtml(students: StudentIdCardData[], school: SchoolInfo | null): string {
  if (!students || students.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < students.length; i += 9) {
    const batch = students.slice(i, i + 9);
    const sheetNum = Math.floor(i / 9) + 1;
    const isLastBatch = i + 9 >= students.length;

    const frontCards = batch.map((s) => wrapWithIdCropMarks(renderSingleIdCardFrontHtml(s, school))).join("");

    // Mirror 3-column rows [left, mid, right] -> [right, mid, left] for double-sided duplex alignment
    const duplexBackSlots: string[] = [];
    for (let r = 0; r < 9; r += 3) {
      const c0 = batch[r];
      const c1 = batch[r + 1];
      const c2 = batch[r + 2];
      if (!c0 && !c1 && !c2) continue;
      duplexBackSlots.push(c2 ? wrapWithIdCropMarks(renderSingleIdCardBackHtml(c2, school)) : renderEmptyIdCardSlotHtml());
      duplexBackSlots.push(c1 ? wrapWithIdCropMarks(renderSingleIdCardBackHtml(c1, school)) : renderEmptyIdCardSlotHtml());
      duplexBackSlots.push(c0 ? wrapWithIdCropMarks(renderSingleIdCardBackHtml(c0, school)) : renderEmptyIdCardSlotHtml());
    }

    pages.push(`
      <div class="pd-page" style="page-break-after: always; break-after: page; padding: 2mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 7.8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3.2mm;">
          CR80 Printable Identity Sheet — Front Side (Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
      <div class="pd-page" style="page-break-after: ${isLastBatch ? "auto" : "always"}; break-after: ${isLastBatch ? "auto" : "page"}; padding: 2mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 7.8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3.2mm;">
          CR80 Printable Identity Sheet — Back Side (Duplex Aligned &bull; Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${duplexBackSlots.join("")}
        </div>
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_ID_Cards_${students[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "card",
    school,
    extraCss: `@page { size: A4 portrait; margin: 5.5mm 8mm; @bottom-right { content: none; } }`,
  });
}

/* ==========================================================================
   4B. Teacher & Staff Identity Cards (Vertical CR80: 53.98mm × 85.6mm)
   ========================================================================== */
export interface StaffIdCardData {
  id: string;
  employeeId?: string;
  name: string;
  designation: string;
  roleType?: "teacher" | "staff";
  department?: string;
  subjectSpecialty?: string;
  bloodGroup?: string;
  phone?: string;
  emergencyPhone?: string;
  email?: string;
  address?: string;
  photoUrl?: string;
  validUntil?: string;
  academicYear?: string;
  verificationCode?: string;
}

export interface StaffIdCardOptions {
  validUntil?: string;
  academicYear?: string;
  cardLabel?: string;
}

export function renderSingleStaffIdCardFrontHtml(
  person: StaffIdCardData,
  school: SchoolInfo | null,
  options: StaffIdCardOptions = {}
): string {
  const schoolName = cleanIdCardText(school?.name) || INSTITUTION_DEFAULTS.name;
  const logoUrl = getSafeMediaUrl(school?.logo_url);
  const photoUrl = getSafeMediaUrl(person.photoUrl);
  const cleanEmpId = cleanIdCardText(person.employeeId);
  const deptOrSubject =
    cleanIdCardText(person.department) ||
    cleanIdCardText(person.subjectSpecialty) ||
    (person.roleType === "staff" ? "Administration" : "Academic Faculty");
  const cardLabel =
    cleanIdCardText(options.cardLabel) ||
    (person.roleType === "staff" ? "Staff Identity Card" : "Faculty Identity Card");
  const designationLine =
    cleanIdCardText(person.designation) ||
    (person.roleType === "staff" ? "Staff Member" : "Teacher");
  const cleanBlood = cleanIdCardText(person.bloodGroup);
  const cleanPhone =
    sanitizeInstitutionalPhone(person.phone) ||
    sanitizeInstitutionalPhone(person.emergencyPhone);
  const cleanEmail = cleanIdCardEmail(person.email);
  const cleanEiin = cleanIdCardText(school?.eiin);
  const footerLine = formatIdCardFooterLine(school);
  const gradId = `pd-id-ef-${toSafeSvgIdKey(person.id || cleanEmpId || person.name)}`;
  const brandFontSize = schoolName.length > 26 ? "5.8pt" : "6.35pt";

  const metaRows: IdCardMetaRow[] = [];
  if (cleanEmpId) {
    metaRows.push({ label: "ID No", value: cleanEmpId, variant: "mono" });
  }
  if (cleanBlood) {
    metaRows.push({ label: "Blood", value: cleanBlood, variant: "strong" });
  }
  if (deptOrSubject) {
    metaRows.push({ label: "Dept", value: deptOrSubject });
  }
  if (cleanPhone) {
    metaRows.push({ label: "Phone", value: cleanPhone, variant: "num" });
  }
  if (cleanEmail) {
    metaRows.push({ label: "Email", value: cleanEmail, wrap: true });
  } else if (cleanEiin && metaRows.length < 4) {
    metaRows.push({ label: "EIIN", value: cleanEiin, variant: "mono" });
  }

  return `
    <div class="pd-id-card pd-minimal-card">
      ${renderIdCardTopWaveSvg(gradId)}
      <div class="pd-id-front-inner">
        <div class="pd-id-brand-header">
          ${logoUrl
      ? `<div class="pd-id-brand-logo-wrap"><img src="${escapeHtml(logoUrl)}" alt="Institution Logo" /></div>`
      : renderIdCardBrandMarkSvg()
    }
          <div class="pd-id-brand-text">
            <h3 class="pd-id-brand-name" style="font-size: ${brandFontSize};">${escapeHtml(schoolName)}</h3>
            <div class="pd-id-brand-sub">${escapeHtml(cardLabel)}</div>
          </div>
        </div>

        <div class="pd-id-avatar-wrap">
          ${photoUrl
      ? `<img src="${escapeHtml(photoUrl)}" alt="${escapeHtml(person.name)}" />`
      : `<span class="pd-id-avatar-initials">${escapeHtml(getIdCardPersonInitials(person.name))}</span>`
    }
        </div>

        <div class="pd-id-identity">
          ${renderIdCardTwoToneNameHtml(person.name)}
          <div class="pd-id-person-role">${escapeHtml(designationLine)}</div>
        </div>

        ${metaRows.length > 0 ? `<div class="pd-id-meta-grid">${renderIdCardMetaRowsHtml(metaRows)}</div>` : ""}

        <div class="pd-id-front-footer">
          ${footerLine ? `<div class="pd-id-site-line">${escapeHtml(footerLine)}</div>` : ""}
          <div class="pd-id-bar-bottom" aria-hidden="true"></div>
        </div>
      </div>
    </div>
  `;
}

export function renderSingleStaffIdCardBackHtml(
  person: StaffIdCardData,
  school: SchoolInfo | null,
  options: StaffIdCardOptions = {}
): string {
  const schoolName = cleanIdCardText(school?.name) || INSTITUTION_DEFAULTS.name;
  const schoolAddress = cleanIdCardText(school?.address) || INSTITUTION_DEFAULTS.address;
  const schoolPhone = sanitizeInstitutionalPhone(school?.phone);
  const principalName = cleanIdCardText(school?.principal_name);
  const yearStr =
    cleanIdCardText(person.academicYear) ||
    cleanIdCardText(options.academicYear) ||
    cleanIdCardText(school?.current_academic_year) ||
    String(new Date().getFullYear());
  const validUntil = cleanIdCardText(person.validUntil) || cleanIdCardText(options.validUntil) || `31 Dec ${yearStr}`;
  const gradId = `pd-id-eb-${toSafeSvgIdKey(person.id || person.employeeId || "staff")}`;
  const qrPayload = person.verificationCode || generateDocumentCode("EID", { year: yearStr });

  const staffAddress = cleanIdCardText(person.address);
  const showStaffAddress =
    Boolean(staffAddress) &&
    staffAddress.toLowerCase() !== schoolAddress.toLowerCase();
  const qrSizeMm = showStaffAddress ? 14.2 : 15.5;

  return `
    <div class="pd-id-card pd-minimal-card">
      ${renderIdCardBottomWaveSvg(gradId)}
      <div class="pd-id-back-inner">
        <div class="pd-id-bar-top" aria-hidden="true"></div>

        <div class="pd-id-back-bullets">
          <div class="pd-id-back-bullet">
            <span class="pd-id-back-dot" aria-hidden="true"></span>
            <span>This card is the official property of ${escapeHtml(schoolName)} and is non-transferable.</span>
          </div>
          <div class="pd-id-back-bullet">
            <span class="pd-id-back-dot" aria-hidden="true"></span>
            <span>If found, please return to ${escapeHtml(schoolAddress)}${schoolPhone ? ` or call ${escapeHtml(schoolPhone)}` : ""}.</span>
          </div>
        </div>

        ${
          showStaffAddress
            ? `<div class="pd-id-back-address"><span class="pd-id-back-address-label" data-emphasis="true">Address:</span> ${escapeHtml(staffAddress)}</div>`
            : ""
        }

        <div class="pd-id-qr-wrap">
          ${renderQrSvg(qrPayload, "", { sizeMm: qrSizeMm, hideCodeText: true })}
        </div>

        <div class="pd-id-back-sig">
          <div class="pd-id-back-sig-space"></div>
          <div class="pd-id-back-sig-line"></div>
          <div class="pd-id-back-sig-title" data-emphasis="true">Principal</div>
          ${principalName ? `<div class="pd-id-back-sig-name">${escapeHtml(principalName)}</div>` : ""}
        </div>

        <div class="pd-id-back-dates-wrap">
          <div class="pd-id-back-dates">
            <span class="pd-id-back-dates-key" data-emphasis="true">Session</span>
            <span class="pd-id-back-dates-sep">:</span>
            <span class="pd-id-back-dates-val pd-num" data-emphasis="true">${escapeHtml(yearStr)}</span>

            <span class="pd-id-back-dates-key" data-emphasis="true">Valid Thru</span>
            <span class="pd-id-back-dates-sep">:</span>
            <span class="pd-id-back-dates-val pd-num" data-emphasis="true">${escapeHtml(validUntil)}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateStaffIdCardHtml(
  person: StaffIdCardData,
  school: SchoolInfo | null,
  options?: StaffIdCardOptions
): string {
  const frontHtml = wrapWithIdCropMarks(renderSingleStaffIdCardFrontHtml(person, school, options));
  const backHtml = wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(person, school, options));

  const body = `
    <div class="pd-id-single-stage">
      <div class="pd-id-single-col">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3.5mm; text-align: center;">Front Side (CR80: 53.98mm &times; 85.6mm)</div>
        ${frontHtml}
      </div>
      <div class="pd-id-single-col">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3.5mm; text-align: center;">Back Side (CR80: 53.98mm &times; 85.6mm)</div>
        ${backHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Staff_ID_Card_${person.name.replace(/\s+/g, "_")}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "card",
    school,
    extraCss: `@page { size: A4 portrait; margin: 10mm; @bottom-right { content: none; } }`,
  });
}

export function generateBulkStaffIdCardsHtml(
  people: StaffIdCardData[],
  school: SchoolInfo | null,
  options?: StaffIdCardOptions
): string {
  if (!people || people.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < people.length; i += 9) {
    const batch = people.slice(i, i + 9);
    const sheetNum = Math.floor(i / 9) + 1;
    const isLastBatch = i + 9 >= people.length;

    const frontCards = batch
      .map((p) => wrapWithIdCropMarks(renderSingleStaffIdCardFrontHtml(p, school, options)))
      .join("");

    // Mirror 3-column rows [left, mid, right] -> [right, mid, left] for double-sided duplex alignment
    const duplexBackSlots: string[] = [];
    for (let r = 0; r < 9; r += 3) {
      const c0 = batch[r];
      const c1 = batch[r + 1];
      const c2 = batch[r + 2];
      if (!c0 && !c1 && !c2) continue;
      duplexBackSlots.push(
        c2 ? wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(c2, school, options)) : renderEmptyIdCardSlotHtml()
      );
      duplexBackSlots.push(
        c1 ? wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(c1, school, options)) : renderEmptyIdCardSlotHtml()
      );
      duplexBackSlots.push(
        c0 ? wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(c0, school, options)) : renderEmptyIdCardSlotHtml()
      );
    }

    pages.push(`
      <div class="pd-page" style="page-break-after: always; break-after: page; padding: 2mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 7.8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3.2mm;">
          Faculty &amp; Staff CR80 Identity Sheet — Front Side (Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
      <div class="pd-page" style="page-break-after: ${isLastBatch ? "auto" : "always"}; break-after: ${isLastBatch ? "auto" : "page"}; padding: 2mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 7.8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3.2mm;">
          Faculty &amp; Staff CR80 Identity Sheet — Back Side (Duplex Aligned &bull; Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${duplexBackSlots.join("")}
        </div>
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: "Bulk_Staff_ID_Cards",
    body: pages.join(""),
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "card",
    school,
    extraCss: `@page { size: A4 portrait; margin: 5.5mm 8mm; @bottom-right { content: none; } }`,
  });
}

/* ==========================================================================
   5. Student Admission / Application Form
   ========================================================================== */
export interface AdmissionFormData {
  formNo?: string;
  applicationDate?: string;
  seekingClass?: string;
  studentName?: string;
  gender?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  religion?: string;
  nationality?: string;
  birthRegNo?: string;
  fatherName?: string;
  fatherPhone?: string;
  fatherOccupation?: string;
  motherName?: string;
  motherPhone?: string;
  motherOccupation?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  presentAddress?: string;
  permanentAddress?: string;
  emergencyContact?: string;
  previousSchool?: string;
  previousClass?: string;
  previousGpa?: string;
  photoUrl?: string;
}

export function generateAdmissionFormHtml(data: AdmissionFormData | null, school: SchoolInfo | null): string {
  const formNo = data ? data.formNo || generateDocumentCode("AFM") : "";
  const dateStr = data?.applicationDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const normalizedGender = (data?.gender || "").trim().toLowerCase();
  const isMale = normalizedGender === "male" || normalizedGender === "m";
  const isFemale = normalizedGender === "female" || normalizedGender === "f";
  const isOther = normalizedGender !== "" && !isMale && !isFemale;
  const headerHtml = renderFullHeader(school);

  const body = `
    <div style="padding: 0 2mm; position: relative;">
      <div class="pd-doc-content">
      ${headerHtml}

      ${renderDocTitle("APPLICATION FOR ADMISSION")}

      <div class="pd-meta-row">
        <div><strong>FORM NO:</strong> ${formNo ? escapeHtml(formNo) : "____________"}</div>
        <div><strong>SEEKING CLASS:</strong> ${escapeHtml(data?.seekingClass || "__________")}</div>
        <div><strong>SESSION:</strong> ${new Date().getFullYear()}</div>
        <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
      </div>

      <div style="display: flex; gap: 4mm; align-items: flex-start; margin-bottom: 1mm;">
        <div style="flex: 1;">
          <div class="pd-form-section-banner">1. Candidate Information</div>
          <div class="pd-form-row">
            <div class="pd-form-field" style="flex: 2;">
              <span class="pd-form-field-label">Full Name of Student</span>
              <div class="pd-form-field-line">${escapeHtml(data?.studentName || "")}</div>
            </div>
            <div class="pd-form-field">
              <span class="pd-form-field-label">Date of Birth (DD / MM / YYYY)</span>
              <div class="pd-form-field-line pd-num">${escapeHtml(formatDobDisplay(data?.dateOfBirth))}</div>
            </div>
          </div>
        </div>

        <div style="width: 28mm; height: 32mm; border: 0.5pt solid var(--p-hair); background: transparent; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 7.5pt; color: var(--p-ink-3); padding: 1.5mm; flex-shrink: 0;">
          ${(() => {
      const safePhoto = getSafeMediaUrl(data?.photoUrl);
      return safePhoto
        ? `<img src="${escapeHtml(safePhoto)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />`
        : `Passport Photo`;
    })()}
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.45;">
          <span class="pd-form-field-label">Gender</span>
          <div class="pd-form-field-line" style="border-bottom: none; padding-left: 0;">
            <div class="pd-form-check-group">
              <span class="pd-form-check-option"><span class="pd-checkbox-square" style="margin-right: 0;">${isMale ? "✓" : ""}</span>Male</span>
              <span class="pd-form-check-option"><span class="pd-checkbox-square" style="margin-right: 0;">${isFemale ? "✓" : ""}</span>Female</span>
              <span class="pd-form-check-option"><span class="pd-checkbox-square" style="margin-right: 0;">${isOther ? "✓" : ""}</span>Other</span>
            </div>
          </div>
        </div>
        <div class="pd-form-field" style="flex: 0.75;">
          <span class="pd-form-field-label">Blood Group</span>
          <div class="pd-form-field-line">${escapeHtml(data?.bloodGroup || "")}</div>
        </div>
        <div class="pd-form-field" style="flex: 1.15;">
          <span class="pd-form-field-label">Religion &amp; Nationality</span>
          <div class="pd-form-field-line">${data && (data.religion || data.nationality) ? `${escapeHtml(data.religion || "—")} • ${escapeHtml(data.nationality || "—")}` : "&nbsp;"}</div>
        </div>
        <div class="pd-form-field" style="flex: 1.1;">
          <span class="pd-form-field-label">Birth Registration No.</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.birthRegNo || "")}</div>
        </div>
      </div>

      <div class="pd-form-section-banner">2. Parents & Guardian Particulars</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Father's Name</span>
          <div class="pd-form-field-line">${escapeHtml(data?.fatherName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Occupation</span>
          <div class="pd-form-field-line">${escapeHtml(data?.fatherOccupation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Father's Mobile No.</span>
          <div class="pd-form-field-line pd-num">${escapeHtml(data?.fatherPhone || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Mother's Name</span>
          <div class="pd-form-field-line">${escapeHtml(data?.motherName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Occupation</span>
          <div class="pd-form-field-line">${escapeHtml(data?.motherOccupation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Mother's Mobile No.</span>
          <div class="pd-form-field-line pd-num">${escapeHtml(data?.motherPhone || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 1.5;">
          <span class="pd-form-field-label">Legal Guardian (If other than parents)</span>
          <div class="pd-form-field-line">${escapeHtml(data?.guardianName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Relationship</span>
          <div class="pd-form-field-line">${escapeHtml(data?.guardianRelation || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Guardian Mobile No.</span>
          <div class="pd-form-field-line pd-num">${escapeHtml(data?.guardianPhone || "")}</div>
        </div>
      </div>

      <div class="pd-form-section-banner">3. Address & Emergency Contact Details</div>
      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Present Residential Address</span>
          <div class="pd-form-field-line">${escapeHtml(data?.presentAddress || data?.permanentAddress || "")}</div>
        </div>
      </div>
      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Permanent Home Address</span>
          <div class="pd-form-field-line">${escapeHtml(data?.permanentAddress || "")}</div>
        </div>
      </div>

      <div class="pd-form-section-banner">4. Previous Academic Record</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 2;">
          <span class="pd-form-field-label">Previous Institution</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousSchool || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Last Class Passed</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousClass || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">GPA</span>
          <div class="pd-form-field-line pd-num">${escapeHtml(data?.previousGpa || "")}</div>
        </div>
      </div>

      <div class="pd-form-section-banner">5. Declaration & Undertaking</div>
      <div style="font-family: var(--p-font-sans); font-size: 8pt; color: var(--p-ink-2); line-height: 1.4; margin-bottom: 4mm;">
        I solemnly affirm that the information provided in this admission form is complete, accurate, and truthful to the best of my knowledge.
        If admitted, the student and guardians pledge to strictly conform to all disciplinary standards, code of conduct, and fee payment regulations of the institution.
      </div>

      ${renderSignatureBlocks([
      { title: "Applicant's Signature" },
      { title: "Guardian's Signature" },
      { title: "Principal", name: school?.principal_name || undefined },
    ])}

      ${renderDocFooter({
      docNo: formNo || generateDocumentCode("AFM"),
      website: school?.website || undefined,
    })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: formNo ? `Admission_Form_${formNo}` : `Admission_Form_${new Date().getFullYear()}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
    extraCss: `@page { size: A4 portrait; margin: 9mm 13mm 10mm; } .pd-signatures { margin-top: 4mm; } .pd-sig-space { height: 15mm; }`,
  });
}

/* ==========================================================================
   6. Certificate of Merit & Excellence (Honor Certificate)
   ========================================================================== */
export interface HonorCertificateData {
  serialNo?: string;
  serialNumber?: string;
  date?: string;
  studentName: string;
  className: string;
  sectionName?: string;
  roll?: string;
  studentId?: string;
  academicYear?: string;
  title?: string;
  achievement: string;
  eventOrCategory?: string;
}

export function generateHonorCertificateHtml(
  data: HonorCertificateData,
  school: SchoolInfo | null,
  options?: CertificateSerialOptions
): string {
  const serialNo =
    options?.serialNumber ||
    data.serialNumber ||
    data.serialNo ||
    generateDocumentCode("MERIT", { year: data.academicYear });
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Award", { sizeMm: 16 });

  const body = `
    <div class="pd-cert-frame">
      <div class="pd-cert-inner-frame">
        <div class="pd-doc-content">
          ${renderFullHeader(school, { ornate: true })}
        </div>

        <div class="pd-doc-content" style="margin: 3.5mm 0;">
          ${renderDocTitle(data.title || "Certificate of Merit & Excellence", undefined, {
    ornate: true,
    ornateVariant: "certificate",
  })}

          <p class="pd-cert-luxury-caps" style="margin-top: 2mm; margin-bottom: 3mm;">
            This is proudly presented to
          </p>

          <div class="pd-cert-luxury-name" style="margin-bottom: 2.5mm;">
            ${escapeHtml(data.studentName)}
          </div>

          <div style="width: 72mm; height: 0.5pt; margin: 0 auto 2.5mm; background: linear-gradient(90deg, transparent 0%, #8A651D 50%, transparent 100%);"></div>

          <div class="pd-cert-luxury-body" style="font-size: 11.5pt !important; margin-bottom: 4mm; color: #4A391C !important;">
            Class <strong>${escapeHtml(data.className)}</strong>${data.sectionName ? ` &bull; Section <strong>${escapeHtml(data.sectionName)}</strong>` : ""}${data.roll ? ` &bull; Roll No. <strong class="pd-num">${escapeHtml(data.roll)}</strong>` : ""}
            ${data.studentId ? ` &bull; ID: <strong class="pd-mono">${escapeHtml(data.studentId)}</strong>` : ""}
          </div>

          <div class="pd-cert-luxury-body" style="max-width: 192mm; margin: 0 auto;">
            <p style="margin: 0;">
              ${escapeHtml(data.achievement || "In recognition of outstanding academic performance, exemplary dedication, and commendable conduct during the academic session.")}
            </p>
          </div>
        </div>

        <div class="pd-doc-content">
          <div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 0 10mm; margin-top: 4mm;">
            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 16mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Class Teacher</div>
                <div class="pd-sig-sub">Academic Evaluator</div>
              </div>
            </div>

            <div style="text-align: center;">
              ${qrHtml}
              <div style="font-family: var(--p-font-sans); font-size: 8pt; color: var(--p-ink-2); margin-top: 1mm;">
                Issued: <strong>${escapeHtml(dateStr)}</strong> • Session: <strong>${escapeHtml(yearStr)}</strong>
              </div>
            </div>

            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 16mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Principal</div>
                ${school?.principal_name ? `<div class="pd-sig-sub">${escapeHtml(school.principal_name)}</div>` : `<div class="pd-sig-sub">Institutional Authority</div>`}
              </div>
            </div>
          </div>

          <div style="text-align: center; font-size: 7.5pt; color: var(--p-ink-3); margin-top: 4mm; border-top: 0.25pt solid var(--p-hair); padding-top: 1.5mm;">
            Certificate Serial: <strong class="pd-mono">${escapeHtml(serialNo)}</strong> &bull; Authenticated &amp; Recorded in Institutional Register
          </div>
        </div>
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Merit_Certificate_${data.studentName}_${data.roll || "Award"}`,
    body,
    orientation: "landscape",
    theme: "ornate",
    ornateVariant: "certificate",
    school,
    ornateCrest: true,
    ornateSeal: true,
  });
}

/* ==========================================================================
   7. Student Roster / Class List Report
   ========================================================================== */
export interface StudentRosterItem {
  id?: string;
  roll?: string | number | null;
  name: string;
  student_id?: string | null;
  gender?: string | null;
  phone?: string | null;
  father_name?: string | null;
  guardian_name?: string | null;
  group_name?: string | null;
}

export interface StudentRosterOptions {
  className: string;
  sectionName?: string;
  academicYear?: string;
  students: StudentRosterItem[];
  school: SchoolInfo | null;
}

export function generateStudentRosterHtml(options: StudentRosterOptions): string {
  const { className, sectionName, academicYear, students, school } = options;
  const studentsList = Array.isArray(students) ? students : [];
  const yearStr = academicYear || String(new Date().getFullYear());
  const headerHtml = renderCompactHeader(school);
  const titleHtml = renderDocTitle("CLASS ROSTER", undefined, { hideAccent: true });

  const rows = studentsList.map((s, idx) => `
    <tr>
      <td class="pd-text-center pd-num" data-emphasis="true" style="width: 16mm; white-space: nowrap; color: var(--p-ink);">${escapeHtml(s.roll || String(idx + 1))}</td>
      <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(s.name)}</td>
      <td class="pd-mono" style="width: 28mm; white-space: nowrap;">${escapeHtml(s.student_id || "—")}</td>
      <td style="width: 18mm;">${escapeHtml(s.gender || "—")}</td>
      <td class="pd-num" style="width: 28mm; white-space: nowrap;">${escapeHtml(s.phone || "—")}</td>
      <td>${escapeHtml(s.father_name || s.guardian_name || "—")}</td>
      <td style="width: 22mm;">${escapeHtml(s.group_name && s.group_name !== "None" ? s.group_name : "General")}</td>
    </tr>
  `).join("");

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
      ${headerHtml}
      ${titleHtml}

      <div class="pd-meta-row">
        <div><strong>CLASS:</strong> ${escapeHtml(className || "All Classes")}${sectionName ? ` &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(sectionName)}` : ""}</div>
        <div><strong>SESSION:</strong> ${escapeHtml(yearStr)}</div>
        <div><strong>TOTAL STUDENTS:</strong> ${studentsList.length}</div>
      </div>

      <table class="pd-table" style="margin-top: 2mm; margin-bottom: 5mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 16mm;">Roll</th>
            <th>Student Name</th>
            <th style="width: 28mm;">Student ID</th>
            <th style="width: 18mm;">Gender</th>
            <th style="width: 28mm;">Contact</th>
            <th>Guardian</th>
            <th style="width: 22mm;">Stream</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="7" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No student records found.</td></tr>`}
        </tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="6" style="text-align: right;">Total Students</td>
            <td class="pd-num" style="font-size: 10pt;">${studentsList.length}</td>
          </tr>
        </tfoot>
      </table>

      ${renderSignatureBlocks([
    { title: "Prepared By" },
    { title: "Class Teacher" },
    { title: "Principal", name: school?.principal_name || undefined },
  ])}

      ${renderDocFooter({
    docNo: generateDocumentCode("RST", { year: academicYear }),
    website: school?.website || undefined,
  })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Student_Roster_Class_${className}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
    extraCss: `
      @page {
        @bottom-right {
          content: none;
        }
      }
      .pd-title-wrap {
        margin-bottom: 3mm;
      }
      .pd-doc-subtitle {
        margin: 0.8mm 0 0;
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// 8. MARKSHEET / ACADEMIC TRANSCRIPT (SINGLE & BULK A4 PORTRAIT)
// ---------------------------------------------------------------------------

export interface MarksheetSubjectRow {
  subjectName: string;
  subjectCode?: string | null;
  fullMarks: number | null;
  passMarks: number | null;
  obtainedMarks: number;
  theory?: number | null;
  mcq?: number | null;
  practical?: number | null;
  failedComponents?: string[];
  mctObtained?: number | null;
  mctFullMarks?: number | null;
  semesterObtained?: number | null;
  semesterFullMarks?: number | null;
  highestMarks?: number | null;
  percentage?: number | null;
  grade: string;
  gradePoint: number;
  isPassed: boolean;
  isOptional?: boolean;
  isPaired?: boolean;
  paperLabel?: string | null;
  pairedGroupName?: string | null;
  pairedCombinedObtained?: number | null;
  pairedCombinedFullMarks?: number | null;
  pairedCombinedGrade?: string | null;
  pairedCombinedGradePoint?: number | null;
  pairedCombinedPassed?: boolean | null;
  pairedRowSpan?: number;
}

export interface MarksheetSemesterBreakdownRow {
  examName: string;
  weightPercentage: number;
  obtainedMarks: number;
  fullMarks: number;
  gpa: number;
  weightedScore?: number;
  grade?: string;
}

export interface MarksheetGradingScaleItem {
  grade: string;
  minPercentage: number;
  maxPercentage: number;
  gradePoint: number;
  remarks?: string;
}

export interface MarksheetPrintData {
  studentName: string;
  studentId?: string | null;
  rollNumber?: string | number | null;
  registrationNumber?: string | null;
  className: string;
  sectionName?: string | null;
  groupName?: string | null;
  shiftName?: string | null;
  sessionYear?: string | null;
  fatherName?: string | null;
  motherName?: string | null;
  dateOfBirth?: string | null;
  photoUrl?: string | null;
  examName: string;
  examType?: string | null;
  isFinal?: boolean;
  hasMct?: boolean;
  showDetailedMarks?: boolean;
  mctLabel?: string | null;
  semesterLabel?: string | null;
  totalObtained: number;
  totalFullMarks: number | null;
  percentage: number;
  gpa: number;
  overallGrade: string;
  isPassed: boolean;
  resultStatus?: string | null;
  meritPosition?: number | null;
  classPosition?: number | null;
  totalStudentsInClass?: number | null;
  totalWorkingDays?: number | null;
  daysPresent?: number | null;
  daysAbsent?: number | null;
  remarks?: string | null;
  issueDate?: string | null;
  serialNo?: string | null;
  classTeacherName?: string | null;
  subjects: MarksheetSubjectRow[];
  semesterBreakdown?: MarksheetSemesterBreakdownRow[];
  gradingScale?: MarksheetGradingScaleItem[];
  verificationCode?: string | null;
}

const DEFAULT_MARKSHEET_GRADING_SCALE: MarksheetGradingScaleItem[] = [
  { grade: "A+", minPercentage: 80, maxPercentage: 100, gradePoint: 5.0, remarks: "Outstanding" },
  { grade: "A", minPercentage: 70, maxPercentage: 79, gradePoint: 4.0, remarks: "Excellent" },
  { grade: "A-", minPercentage: 60, maxPercentage: 69, gradePoint: 3.5, remarks: "Very Good" },
  { grade: "B", minPercentage: 50, maxPercentage: 59, gradePoint: 3.0, remarks: "Good" },
  { grade: "C", minPercentage: 40, maxPercentage: 49, gradePoint: 2.0, remarks: "Average" },
  { grade: "D", minPercentage: 33, maxPercentage: 39, gradePoint: 1.0, remarks: "Pass" },
  { grade: "F", minPercentage: 0, maxPercentage: 32, gradePoint: 0.0, remarks: "Fail" },
];

function formatOrdinalRank(rank: number | null | undefined): string {
  if (!rank || rank <= 0) return "—";
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

function formatPrintNum(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return "—";
  return Number.isInteger(num) ? String(num) : num.toFixed(decimals);
}

function formatFixed(value: unknown, decimals = 2, fallback = "0.00"): string {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(decimals) : fallback;
}

function formatMarksheetTitle(
  examName?: string | null,
  sessionYear?: string | null,
  isFinal?: boolean
): string {
  const yearStr = (sessionYear || "").trim();
  let prefix = (examName || "").trim();
  if (yearStr && prefix.endsWith(yearStr)) {
    prefix = prefix.slice(0, prefix.length - yearStr.length).trim();
  }
  prefix = prefix
    .replace(/\b(examinations?|exams?|marksheets?|transcripts?|results?)\s*$/i, "")
    .trim();

  if (isFinal) {
    const label =
      prefix && !/^(annual|final)$/i.test(prefix)
        ? `${prefix} Annual Marksheet`
        : "Annual Marksheet";
    return [label, yearStr].filter(Boolean).join(" ");
  }

  const label = prefix ? `${prefix} Marksheet` : "Academic Marksheet";
  return [label, yearStr].filter(Boolean).join(" ");
}

export function renderSingleMarksheetBodyHtml(
  school: SchoolInfo | null,
  data: MarksheetPrintData
): string {
  const scale =
    data.gradingScale && data.gradingScale.length > 0
      ? [...data.gradingScale].sort((a, b) => b.minPercentage - a.minPercentage)
      : DEFAULT_MARKSHEET_GRADING_SCALE;

  const compulsorySubjects = data.subjects.filter((s) => !s.isOptional);
  const optionalSubjects = data.subjects.filter((s) => Boolean(s.isOptional));
  const hasSubjects = data.subjects.length > 0;
  const hasMct = Boolean(data.hasMct);
  const showDetailedMarks =
    Boolean(data.showDetailedMarks) &&
    data.subjects.some(
      (s) =>
        (s.theory !== null && s.theory !== undefined) ||
        (s.mcq !== null && s.mcq !== undefined) ||
        (s.practical !== null && s.practical !== undefined)
    );
  const showDetailedPractical =
    showDetailedMarks &&
    data.subjects.some((s) => s.practical !== null && s.practical !== undefined);
  const hasHighest = data.subjects.some(
    (s) => s.highestMarks !== null && s.highestMarks !== undefined
  );
  const hasAnyPaired = data.subjects.some((s) => s.isPaired);
  const isFinalBreakdownOnly = Boolean(
    data.isFinal &&
    !hasSubjects &&
    data.semesterBreakdown &&
    data.semesterBreakdown.length > 0
  );
  const effectiveRowCount =
    data.subjects.length +
    (optionalSubjects.length > 0 ? 1 : 0) +
    (data.isFinal && hasSubjects && data.semesterBreakdown?.length
      ? data.semesterBreakdown.length + 2
      : 0);

  const sizeTier: "spacious" | "standard" | "compact" =
    isFinalBreakdownOnly || effectiveRowCount <= 9
      ? "spacious"
      : effectiveRowCount <= 15
        ? "standard"
        : "compact";
  const sheetTierClass =
    sizeTier === "spacious"
      ? " pd-ms-sheet--spacious"
      : sizeTier === "compact"
        ? " pd-ms-sheet--compact"
        : "";
  const subjectCodeFontSize =
    sizeTier === "compact" ? "6.6pt" : sizeTier === "spacious" ? "7.8pt" : "7.2pt";
  const safePhotoUrl = getSafeMediaUrl(data.photoUrl);

  const sessionText =
    data.sessionYear ||
    school?.current_academic_year ||
    String(new Date().getFullYear());

  const verificationCode =
    data.verificationCode ||
    data.serialNo ||
    generateDocumentCode("MR", { year: sessionText });
  const serialDisplay = data.serialNo || verificationCode;
  const marksheetTitle = formatMarksheetTitle(data.examName, sessionText, data.isFinal);
  const issueDateDisplay = (data.issueDate || "").trim();

  const meritText =
    data.meritPosition && data.meritPosition > 0
      ? data.totalStudentsInClass
        ? `${formatOrdinalRank(data.meritPosition)} of ${data.totalStudentsInClass}`
        : formatOrdinalRank(data.meritPosition)
      : "—";

  const totalCols =
    7 +
    (hasMct ? 2 : 0) +
    (showDetailedMarks ? (showDetailedPractical ? 3 : 2) : 0) +
    (hasHighest ? 1 : 0) +
    (hasAnyPaired ? 1 : 0);

  const formatSerialNo = (n: number) => String(n).padStart(2, "0");

  const renderSubjectRow = (
    sub: MarksheetSubjectRow,
    serialIdx: number,
    options: {
      isFirstCompulsory?: boolean;
      compulsoryRowSpan?: number;
      isOptionalSection?: boolean;
      maxPairedSpan?: number;
    } = {}
  ): string => {
    const mctCells = hasMct
      ? `
          <td class="pd-text-center pd-num">${sub.mctObtained !== null && sub.mctObtained !== undefined ? formatPrintNum(sub.mctObtained) : "—"}</td>
          <td class="pd-text-center pd-num">${sub.semesterObtained !== null && sub.semesterObtained !== undefined ? formatPrintNum(sub.semesterObtained) : "—"}</td>
        `
      : "";

    const detailedCells = showDetailedMarks
      ? `
          <td class="pd-text-center pd-num">${sub.theory !== null && sub.theory !== undefined ? formatPrintNum(sub.theory) : "—"}</td>
          <td class="pd-text-center pd-num">${sub.mcq !== null && sub.mcq !== undefined ? formatPrintNum(sub.mcq) : "—"}</td>
          ${showDetailedPractical ? `<td class="pd-text-center pd-num">${sub.practical !== null && sub.practical !== undefined ? formatPrintNum(sub.practical) : "—"}</td>` : ""}
        `
      : "";

    const highestCell = hasHighest
      ? `<td class="pd-text-center pd-num" style="color: var(--p-ink-2);">${formatPrintNum(sub.highestMarks)}</td>`
      : "";

    const effectivePairedSpan =
      sub.pairedRowSpan && sub.pairedRowSpan > 0
        ? Math.min(sub.pairedRowSpan, Math.max(1, options.maxPairedSpan ?? sub.pairedRowSpan))
        : 0;

    const failedCompNote =
      sub.failedComponents && sub.failedComponents.length > 0
        ? `<div style="font-size: 6pt; font-weight: 500; line-height: 1.1; margin-top: 0.25mm;">(${escapeHtml(sub.failedComponents.join("+"))})</div>`
        : "";

    const pairedCellHtml =
      effectivePairedSpan > 0
        ? `
            <td rowspan="${effectivePairedSpan}" class="pd-ms-paired-cell pd-num" data-emphasis="true">
              ${formatPrintNum(sub.pairedCombinedObtained)}
            </td>
            <td rowspan="${effectivePairedSpan}" class="pd-text-center pd-num${sub.pairedCombinedPassed === false ? " pd-ms-fail-cell" : ""}" data-emphasis="true" style="vertical-align: middle;">
              ${escapeHtml(sub.pairedCombinedGrade || sub.grade)}${sub.pairedCombinedPassed === false ? failedCompNote : ""}
            </td>
            <td rowspan="${effectivePairedSpan}" class="pd-text-center pd-num" style="vertical-align: middle;">
              ${formatFixed(sub.pairedCombinedGradePoint ?? sub.gradePoint)}
            </td>
          `
        : sub.isPaired
          ? ""
          : `
            <td class="pd-text-center pd-num${!sub.isPassed ? " pd-ms-fail-cell" : ""}" data-emphasis="true">
              ${escapeHtml(sub.grade)}${!sub.isPassed ? failedCompNote : ""}
            </td>
            <td class="pd-text-center pd-num">
              ${formatFixed(sub.gradePoint)}
            </td>
          `;

    const nonPairedCombinedSpacer =
      hasAnyPaired && !sub.isPaired
        ? `<td class="pd-text-center pd-num" style="color: var(--p-ink-3);">—</td>`
        : "";

    let gpaColHtml = "";
    if (options.isOptionalSection) {
      if (sub.isPaired && effectivePairedSpan === 0) {
        gpaColHtml = "";
      } else {
        const gpNum = Number(
          sub.isPaired && sub.pairedCombinedGradePoint != null
            ? sub.pairedCombinedGradePoint
            : sub.gradePoint
        );
        const optPassed =
          sub.isPaired && sub.pairedCombinedPassed !== undefined
            ? Boolean(sub.pairedCombinedPassed)
            : sub.isPassed;
        const bonus = optPassed && Number.isFinite(gpNum) && gpNum > 2 ? gpNum - 2 : 0;
        const spanAttr = effectivePairedSpan > 1 ? ` rowspan="${effectivePairedSpan}"` : "";
        gpaColHtml = `
          <td${spanAttr} class="pd-ms-bonus-cell pd-num">
            <span data-emphasis="true">${bonus > 0 ? `+${bonus.toFixed(2)}` : "0.00"}</span>
            <span class="pd-ms-bonus-sub" data-regular="true">Above 2</span>
          </td>
        `;
      }
    } else if (options.isFirstCompulsory && (options.compulsoryRowSpan ?? 0) > 0) {
      const failColorStyle = !data.isPassed ? ' style="color: var(--p-danger);"' : "";
      gpaColHtml = `
        <td rowspan="${options.compulsoryRowSpan}" class="pd-ms-gpa-cell">
          <div class="pd-ms-gpa-val pd-num" data-heading="true"${failColorStyle}>${formatFixed(data.gpa)}</div>
        </td>
      `;
    }

    const isObtainedFail =
      sub.isPaired && sub.pairedCombinedPassed !== undefined
        ? !sub.pairedCombinedPassed
        : !sub.isPassed;

    return `
      <tr>
        <td class="pd-text-center pd-num" style="color: var(--p-ink-3); width: 7.5mm;">${formatSerialNo(serialIdx)}</td>
        <td>
          <span data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(sub.subjectName)}</span>${sub.subjectCode ? ` <span class="pd-mono" data-regular="true" style="font-size: ${subjectCodeFontSize}; color: var(--p-ink-3);">(${escapeHtml(sub.subjectCode)})</span>` : ""}
        </td>
        <td class="pd-text-center pd-num">${formatPrintNum(sub.fullMarks)}</td>
        ${mctCells}
        ${detailedCells}
        <td class="pd-text-center pd-num${isObtainedFail ? " pd-ms-fail-cell" : ""}" data-emphasis="true">
          ${formatPrintNum(sub.obtainedMarks)}
        </td>
        ${highestCell}
        ${nonPairedCombinedSpacer}
        ${pairedCellHtml}
        ${gpaColHtml}
      </tr>
    `;
  };

  const compulsoryRowsHtml = compulsorySubjects
    .map((sub, idx) =>
      renderSubjectRow(sub, idx + 1, {
        isFirstCompulsory: idx === 0,
        compulsoryRowSpan: compulsorySubjects.length,
        maxPairedSpan: compulsorySubjects.length - idx,
      })
    )
    .join("");

  const optionalRowsHtml =
    optionalSubjects.length > 0
      ? `
        <tr class="pd-ms-subhead-row">
          <td colspan="${totalCols}"><span data-emphasis="true">Additional Subject</span> <span data-regular="true" style="text-transform: none; letter-spacing: 0; color: var(--p-ink-2);">(GP above 2.00 adds to GPA)</span></td>
        </tr>
        ${optionalSubjects
        .map((sub, idx) =>
          renderSubjectRow(sub, compulsorySubjects.length + idx + 1, {
            isOptionalSection: true,
            maxPairedSpan: optionalSubjects.length - idx,
          })
        )
        .join("")}
      `
      : "";

  const gradingScaleHtml = scale
    .map(
      (g) => `
      <tr>
        <td data-emphasis="true">${escapeHtml(g.grade)}</td>
        <td>${g.minPercentage}–${g.maxPercentage}%</td>
        <td data-emphasis="true">${formatFixed(g.gradePoint)}</td>
      </tr>
    `
    )
    .join("");

  const groupShiftLabel =
    [data.groupName, data.shiftName].filter(Boolean).join(" / ") || "General";

  const hasWorkingDays =
    data.totalWorkingDays != null &&
    Number.isFinite(Number(data.totalWorkingDays)) &&
    Number(data.totalWorkingDays) > 0;
  const workingDaysDisplay = hasWorkingDays
    ? String(Math.round(Number(data.totalWorkingDays)))
    : "—";
  const presentDisplay =
    hasWorkingDays &&
      data.daysPresent != null &&
      Number.isFinite(Number(data.daysPresent))
      ? String(Math.round(Number(data.daysPresent)))
      : "—";
  const absentDisplay = hasWorkingDays
    ? data.daysAbsent != null && Number.isFinite(Number(data.daysAbsent))
      ? String(Math.round(Number(data.daysAbsent)))
      : data.daysPresent != null && Number.isFinite(Number(data.daysPresent))
        ? String(
          Math.max(
            0,
            Math.round(Number(data.totalWorkingDays)) -
            Math.round(Number(data.daysPresent))
          )
        )
        : "—"
    : "—";

  const hasDob = Boolean(data.dateOfBirth);
  const hasReg = Boolean(data.registrationNumber);

  const groupRowRightHtml = hasDob
    ? `
      <td class="pd-ms-bio-label">Date of Birth</td>
      <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(formatDobDisplay(data.dateOfBirth))}</td>
    `
    : hasReg
      ? `
        <td class="pd-ms-bio-label">Reg. No.</td>
        <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.registrationNumber)}</td>
      `
      : `
        <td class="pd-ms-bio-label">Working Days</td>
        <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${workingDaysDisplay}</td>
      `;

  const extraBioRowHtml =
    hasDob && hasReg
      ? `
        <tr>
          <td class="pd-ms-bio-label">Reg. No.</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.registrationNumber)}</td>
          <td class="pd-ms-bio-label">Working Days</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${workingDaysDisplay}</td>
        </tr>
        <tr>
          <td class="pd-ms-bio-label">Present</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${presentDisplay}</td>
          <td class="pd-ms-bio-label">Absent</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${absentDisplay}</td>
        </tr>
      `
      : hasDob || hasReg
        ? `
        <tr>
          <td colspan="4">
            <div class="pd-ms-bio-att-grid">
              <span class="pd-ms-bio-att-item"><span class="pd-ms-bio-label">Working Days</span> <span class="pd-ms-bio-val pd-num" data-emphasis="true">: ${workingDaysDisplay}</span></span>
              <span class="pd-ms-bio-att-item"><span class="pd-ms-bio-label">Present</span> <span class="pd-ms-bio-val pd-num" data-emphasis="true">: ${presentDisplay}</span></span>
              <span class="pd-ms-bio-att-item"><span class="pd-ms-bio-label">Absent</span> <span class="pd-ms-bio-val pd-num" data-emphasis="true">: ${absentDisplay}</span></span>
            </div>
          </td>
        </tr>
      `
        : `
        <tr>
          <td class="pd-ms-bio-label">Present</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${presentDisplay}</td>
          <td class="pd-ms-bio-label">Absent</td>
          <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${absentDisplay}</td>
        </tr>
      `;

  const termBreakdownRowsHtml = (data.semesterBreakdown || [])
    .map(
      (sem, idx) => {
        const failColorStyle = !data.isPassed ? ' style="color: var(--p-danger);"' : "";
        const isTermFailed = sem.grade?.toUpperCase() === "F";
        return `
        <tr>
          <td class="pd-text-center pd-num" style="color: var(--p-ink-3); width: 7.5mm;">${formatSerialNo(idx + 1)}</td>
          <td data-emphasis="true">${escapeHtml(sem.examName)}</td>
          <td class="pd-text-center pd-num">${sem.weightPercentage}%</td>
          <td class="pd-text-center pd-num">${formatPrintNum(sem.fullMarks, 0)}</td>
          <td class="pd-text-center pd-num" data-emphasis="true">${formatPrintNum(sem.obtainedMarks)}</td>
          <td class="pd-text-center pd-num${isTermFailed ? " pd-ms-fail-cell" : ""}" data-emphasis="true" style="white-space: nowrap;">${formatFixed(sem.gpa)}${isTermFailed ? " (F)" : ""}</td>
          <td class="pd-text-center pd-num">${sem.weightedScore !== undefined ? formatFixed(sem.weightedScore) : "—"}</td>
          ${isFinalBreakdownOnly && idx === 0
            ? `<td rowspan="${data.semesterBreakdown!.length}" class="pd-ms-gpa-cell">
                <div class="pd-ms-gpa-val pd-num" data-heading="true"${failColorStyle}>${formatFixed(data.gpa)}</div>
              </td>`
            : ""}
        </tr>
      `;
      }
    )
    .join("");

  const mainTableHtml = isFinalBreakdownOnly
    ? `
      <table class="pd-table pd-ms-table">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 7.5mm;">Sl.</th>
            <th style="text-align: left;">Terminal Assessment</th>
            <th class="pd-text-center">Weightage</th>
            <th class="pd-text-center">Full Marks</th>
            <th class="pd-text-center">Obtained</th>
            <th class="pd-text-center">Term GPA</th>
            <th class="pd-text-center">Weighted</th>
            <th class="pd-text-center" style="width: 17mm;">Final GPA</th>
          </tr>
        </thead>
        <tbody>
          ${termBreakdownRowsHtml}
        </tbody>
      </table>
    `
    : `
      <table class="pd-table pd-ms-table">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 7.5mm;">Sl.</th>
            <th style="text-align: left;">Name of Subjects</th>
            <th class="pd-text-center">Full</th>
            ${hasMct
      ? `
              <th class="pd-text-center">${escapeHtml(data.mctLabel || "MCT")}</th>
              <th class="pd-text-center">${escapeHtml(data.semesterLabel || "Semester")}</th>
            `
      : ""}
            ${showDetailedMarks
      ? `
              <th class="pd-text-center">CQ</th>
              <th class="pd-text-center">MCQ</th>
              ${showDetailedPractical ? `<th class="pd-text-center">Prac</th>` : ""}
            `
      : ""}
            <th class="pd-text-center">Obtained</th>
            ${hasHighest ? `<th class="pd-text-center">Highest</th>` : ""}
            ${hasAnyPaired ? `<th class="pd-text-center">Combined</th>` : ""}
            <th class="pd-text-center">LG</th>
            <th class="pd-text-center">GP</th>
            <th class="pd-text-center" style="width: 17mm;">GPA</th>
          </tr>
        </thead>
        <tbody>
          ${compulsoryRowsHtml}
          ${optionalRowsHtml}
          ${!hasSubjects ? `<tr><td colspan="${totalCols}" class="pd-text-center">No subject marks recorded.</td></tr>` : ""}
        </tbody>
      </table>
    `;

  const secondaryTermBreakdownHtml =
    data.isFinal && hasSubjects && data.semesterBreakdown && data.semesterBreakdown.length > 0
      ? `
        <div class="pd-ms-term-wrap">
          <div class="pd-section-title" style="font-size: 7.4pt; text-transform: uppercase; letter-spacing: 0.05em; color: var(--p-ink); margin-bottom: 1.2mm;">
            Term Performance Breakdown
          </div>
          <table class="pd-table pd-ms-table">
            <thead>
              <tr>
                <th class="pd-text-center" style="width: 7.5mm;">Sl.</th>
                <th style="text-align: left;">Terminal Assessment</th>
                <th class="pd-text-center">Weightage</th>
                <th class="pd-text-center">Full Marks</th>
                <th class="pd-text-center">Obtained</th>
                <th class="pd-text-center">Term GPA</th>
                <th class="pd-text-center">Weighted</th>
              </tr>
            </thead>
            <tbody>
              ${termBreakdownRowsHtml}
            </tbody>
          </table>
        </div>
      `
      : "";

  const notesBarHtml = data.remarks
    ? `
        <div class="pd-ms-notes-bar">
          <div style="flex: 1; text-align: left;">
            <span>Remarks:</span> <strong data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(data.remarks)}</strong>
          </div>
        </div>
      `
    : "";

  return `
    <div class="pd-ms-sheet${sheetTierClass}">
      <div class="pd-ms-frame">
        <span class="pd-ms-corner pd-ms-corner--tl" aria-hidden="true"></span>
        <span class="pd-ms-corner pd-ms-corner--tr" aria-hidden="true"></span>
        <span class="pd-ms-corner pd-ms-corner--bl" aria-hidden="true"></span>
        <span class="pd-ms-corner pd-ms-corner--br" aria-hidden="true"></span>

        <div class="pd-doc-content">
          ${renderFullHeader(school)}
          ${renderDocTitle(marksheetTitle)}

          <div class="pd-meta-row${issueDateDisplay ? "" : " pd-ms-meta-row--end"}">
            ${issueDateDisplay ? `<div><strong>ISSUE DATE:</strong> <span class="pd-num">${escapeHtml(issueDateDisplay)}</span></div>` : ""}
            <div><strong>SERIAL NO:</strong> <span class="pd-mono">${escapeHtml(serialDisplay)}</span></div>
          </div>

          <div class="pd-ms-top-grid">
            <div class="pd-ms-bio-card${safePhotoUrl ? " pd-ms-bio-card--has-photo" : ""}" style="background: var(--p-paper);">
              <div style="flex: 1; min-width: 0;">
                <table class="pd-ms-bio-table">
                  <tbody>
                    <tr>
                      <td class="pd-ms-bio-label">Name of Student</td>
                      <td colspan="3" class="pd-ms-bio-val pd-ms-bio-name" data-emphasis="true">: ${escapeHtml(data.studentName)}</td>
                    </tr>
                    <tr>
                      <td class="pd-ms-bio-label">Father's Name</td>
                      <td class="pd-ms-bio-val" data-emphasis="true">: ${escapeHtml(data.fatherName || "—")}</td>
                      <td class="pd-ms-bio-label">Roll No.</td>
                      <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-num" data-emphasis="true">: ${escapeHtml(String(data.rollNumber ?? "—"))}</td>
                    </tr>
                    <tr>
                      <td class="pd-ms-bio-label">Mother's Name</td>
                      <td class="pd-ms-bio-val" data-emphasis="true">: ${escapeHtml(data.motherName || "—")}</td>
                      <td class="pd-ms-bio-label">Student ID</td>
                      <td class="pd-ms-bio-val pd-ms-bio-val--nowrap pd-mono" data-emphasis="true">: ${escapeHtml(data.studentId || "—")}</td>
                    </tr>
                    <tr>
                      <td class="pd-ms-bio-label">Class</td>
                      <td class="pd-ms-bio-val" data-emphasis="true">: ${escapeHtml(data.className)}</td>
                      <td class="pd-ms-bio-label">Section</td>
                      <td class="pd-ms-bio-val pd-ms-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(data.sectionName || "—")}</td>
                    </tr>
                    <tr>
                      <td class="pd-ms-bio-label">Group</td>
                      <td class="pd-ms-bio-val pd-ms-bio-val--nowrap" data-emphasis="true">: ${escapeHtml(groupShiftLabel)}</td>
                      ${groupRowRightHtml}
                    </tr>
                    ${extraBioRowHtml}
                  </tbody>
                </table>
              </div>
              ${safePhotoUrl
      ? `
                <div class="pd-ms-photo-box">
                  <img src="${escapeHtml(safePhotoUrl)}" alt="Student" />
                </div>
              `
      : ""}
            </div>

            <div class="pd-ms-scale-box" style="background: var(--p-paper);">
              <table class="pd-ms-scale-table">
                <thead>
                  <tr>
                    <th>Grade</th>
                    <th>Marks</th>
                    <th>GP</th>
                  </tr>
                </thead>
                <tbody>
                  ${gradingScaleHtml}
                </tbody>
              </table>
            </div>
          </div>

          ${mainTableHtml}

          <table class="pd-ms-summary" style="background: var(--p-fill);">
            <tbody>
              <tr>
                <td>
                  <div class="pd-ms-summary-label">Total Marks</div>
                  <div class="pd-ms-summary-val pd-num" data-emphasis="true">${formatPrintNum(data.totalObtained)} / ${formatPrintNum(data.totalFullMarks)}</div>
                </td>
                <td>
                  <div class="pd-ms-summary-label">GPA</div>
                  <div class="pd-ms-summary-val pd-num" data-emphasis="true"${!data.isPassed ? ' style="color: var(--p-danger);"' : ""}>${formatFixed(data.gpa)}</div>
                </td>
                <td>
                  <div class="pd-ms-summary-label">Grade</div>
                  <div class="pd-ms-summary-val" data-emphasis="true"${!data.isPassed ? ' style="color: var(--p-danger);"' : ""}>${escapeHtml(data.overallGrade)}</div>
                </td>
                <td>
                  <div class="pd-ms-summary-label">Merit Position</div>
                  <div class="pd-ms-summary-val pd-num" data-emphasis="true">${escapeHtml(meritText)}</div>
                </td>
              </tr>
            </tbody>
          </table>

          ${secondaryTermBreakdownHtml}
          ${notesBarHtml}

          <div class="pd-ms-bottom">
            <div class="pd-ms-auth-row">
              <div class="pd-ms-qr-col">
                ${renderQrSvg(verificationCode, "", { sizeMm: sizeTier === "compact" ? 12 : 14.5, hideCodeText: true })}
              </div>
              <div style="flex: 1; max-width: 132mm;">
                ${renderSignatureBlocks([
        {
          title: "Class Teacher",
          name: data.classTeacherName || undefined,
        },
        { title: "Controller of Examinations" },
        {
          title: "Principal",
          name: school?.principal_name || undefined,
        },
      ])}
              </div>
            </div>

            ${renderDocFooter({
        docNo: verificationCode,
        website: school?.website || undefined,
      })}
          </div>
        </div>
      </div>
    </div>
  `;
}

const MARKSHEET_PAGE_EXTRA_CSS = `@page { size: A4 portrait; margin: 6mm 8mm; @bottom-right { content: none; } }`;

export function generateMarksheetHtml(
  school: SchoolInfo | null,
  data: MarksheetPrintData
): string {
  const body = renderSingleMarksheetBodyHtml(school, data);
  return wrapInPrintHtml({
    title: `Marksheet_${data.studentName.replace(/\s+/g, "_")}_${data.examName.replace(/\s+/g, "_")}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "document",
    school,
    extraCss: MARKSHEET_PAGE_EXTRA_CSS,
  });
}

export function generateBulkMarksheetsHtml(
  school: SchoolInfo | null,
  items: MarksheetPrintData[],
  options: { title?: string } = {}
): string {
  const body = items
    .map((item, idx) => {
      const isLast = idx === items.length - 1;
      return `
        <div class="pd-page" style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"};">
          ${renderSingleMarksheetBodyHtml(school, item)}
        </div>
      `;
    })
    .join("");

  return wrapInPrintHtml({
    title: options.title || "Bulk_Academic_Marksheets",
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "document",
    school,
    extraCss: MARKSHEET_PAGE_EXTRA_CSS,
  });
}

// ---------------------------------------------------------------------------
// 9. OFFICIAL TABULATION SHEET (A4 LANDSCAPE)
// ---------------------------------------------------------------------------

export interface TabulationSheetSubjectCol {
  subjectId?: string;
  subjectName: string;
  shortName?: string | null;
  fullMarks: number;
}

export interface TabulationSheetStudentRow {
  rollNumber?: string | number | null;
  studentId?: string | null;
  studentName: string;
  subjectScores: Array<{
    obtainedMarks: number | null;
    grade?: string | null;
    isPassed?: boolean;
  }>;
  totalObtained: number;
  totalFullMarks: number | null;
  percentage: number;
  gpa: number;
  overallGrade: string;
  isPassed: boolean;
  meritPosition?: number | null;
}

export interface TabulationSheetPrintData {
  examName: string;
  className: string;
  sectionName?: string | null;
  sessionYear?: string | null;
  generatedDate?: string | null;
  subjects: TabulationSheetSubjectCol[];
  rows: TabulationSheetStudentRow[];
  gradingScale?: MarksheetGradingScaleItem[];
  summary?: {
    totalCandidates: number;
    passedCount: number;
    failedCount: number;
    passRate: number;
    highestTotal?: number | null;
  };
}

export function generateTabulationSheetHtml(
  school: SchoolInfo | null,
  data: TabulationSheetPrintData
): string {
  const sessionText =
    data.sessionYear ||
    school?.current_academic_year ||
    String(new Date().getFullYear());

  const compactFont = data.subjects.length > 8;
  const cellPad = compactFont ? "1mm 0.8mm" : "1.3mm 1.4mm";
  const fontSize = compactFont ? "6.8pt" : "7.5pt";

  const totalCandidates = data.summary?.totalCandidates ?? data.rows.length;
  const passedCount =
    data.summary?.passedCount ?? data.rows.filter((r) => r.isPassed).length;
  const failedCount = data.summary?.failedCount ?? totalCandidates - passedCount;
  const passRate =
    data.summary?.passRate ??
    (totalCandidates > 0 ? (passedCount / totalCandidates) * 100 : 0);

  const subjectHeadersHtml = data.subjects
    .map(
      (sub) => `
      <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize}; line-height: 1.15;">
        <div>${escapeHtml(sub.shortName || sub.subjectName)}</div>
        <div class="pd-num" style="font-size: 6.2pt; font-weight: 500; color: var(--p-ink-2);">(${sub.fullMarks})</div>
      </th>
    `
    )
    .join("");

  const rowsHtml = data.rows
    .map((row, idx) => {
      const subjectCells = row.subjectScores
        .map((sc) => {
          const failed = sc.isPassed === false;
          const val =
            sc.obtainedMarks === null || sc.obtainedMarks === undefined
              ? "—"
              : formatPrintNum(sc.obtainedMarks);
          return `
            <td class="pd-text-center pd-num" ${failed ? 'data-emphasis="true"' : ""} style="padding: ${cellPad}; font-size: ${fontSize}; ${failed ? "color: #991b1b; text-decoration: underline; background: rgba(254, 242, 242, 0.72);" : "color: var(--p-ink);"
            }">
              ${val}${sc.grade ? `<div data-regular="true" style="font-size: 5.8pt; color: var(--p-ink-3);">${escapeHtml(sc.grade)}</div>` : ""}
            </td>
          `;
        })
        .join("");

      const isTopThree = row.isPassed && row.meritPosition && row.meritPosition <= 3;

      return `
        <tr style="break-inside: avoid; page-break-inside: avoid; ${isTopThree ? "background: rgba(226, 232, 240, 0.78);" : ""}">
          <td class="pd-text-center pd-num" data-emphasis="true" style="padding: ${cellPad}; font-size: ${fontSize};">
            ${escapeHtml(String(row.rollNumber ?? idx + 1))}
          </td>
          <td style="padding: ${cellPad}; font-size: ${fontSize}; color: var(--p-ink); white-space: nowrap; max-width: 40mm; overflow: hidden; text-overflow: ellipsis;">
            <span data-emphasis="true">${escapeHtml(row.studentName)}</span>
            ${row.studentId ? `<div class="pd-mono" style="font-size: 6pt; color: var(--p-ink-3);">${escapeHtml(row.studentId)}</div>` : ""}
          </td>
          ${subjectCells}
          <td class="pd-text-center pd-num" data-emphasis="true" style="padding: ${cellPad}; font-size: ${fontSize}; background: rgba(226, 232, 240, 0.78);">
            ${formatPrintNum(row.totalObtained)}
          </td>
          <td class="pd-text-center pd-num" data-emphasis="true" style="padding: ${cellPad}; font-size: ${fontSize};">
            ${row.gpa.toFixed(2)}
          </td>
          <td class="pd-text-center pd-num" data-emphasis="true" style="padding: ${cellPad}; font-size: ${fontSize};">
            ${escapeHtml(row.overallGrade)}
          </td>
          <td class="pd-text-center pd-num" data-emphasis="true" style="padding: ${cellPad}; font-size: ${fontSize};">
            ${row.meritPosition ? formatOrdinalRank(row.meritPosition) : "—"}
          </td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div style="position: relative;">
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}
        ${renderDocTitle("EXAMINATION TABULATION SHEET")}

        <div class="pd-meta-row">
          <div><strong>CLASS:</strong> ${escapeHtml(data.className)}${data.sectionName ? ` &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(data.sectionName)}` : ""}</div>
          <div><strong>EXAMINATION:</strong> ${escapeHtml(data.examName)} &nbsp;|&nbsp; <strong>SESSION:</strong> ${escapeHtml(sessionText)}</div>
          <div><strong>CANDIDATES:</strong> ${totalCandidates} &nbsp;|&nbsp; <strong>PASSED:</strong> ${passedCount} &nbsp;|&nbsp; <strong>FAILED:</strong> ${failedCount}</div>
          <div><strong>PASS RATE:</strong> ${passRate.toFixed(1)}%${data.summary?.highestTotal !== null && data.summary?.highestTotal !== undefined ? ` &nbsp;|&nbsp; <strong>HIGHEST:</strong> ${formatPrintNum(data.summary.highestTotal)}` : ""}</div>
        </div>

        <table class="pd-table" style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize}; width: 9mm;">Roll</th>
              <th style="padding: ${cellPad}; font-size: ${fontSize}; text-align: left;">Student Name</th>
              ${subjectHeadersHtml}
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Total</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">GPA</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Grade</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Rank</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <!-- Grading Scale Strip -->
        <div style="border-top: 0.5pt solid var(--p-hair); border-bottom: 0.5pt solid var(--p-hair); padding: 1.2mm 0; margin-top: 2mm; margin-bottom: 2mm; font-size: 7pt; color: var(--p-ink-2); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2mm; break-inside: avoid; page-break-inside: avoid;">
          <span style="text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink);">Grading Scale:</span>
          <div style="display: flex; flex-wrap: wrap; gap: 3mm; align-items: center;">
            ${(data.gradingScale && data.gradingScale.length > 0
      ? [...data.gradingScale].sort((a, b) => b.minPercentage - a.minPercentage)
      : DEFAULT_MARKSHEET_GRADING_SCALE
    )
      .map(
        (g) =>
          `<span class="pd-num"><strong style="color: var(--p-ink);">${escapeHtml(g.grade)}</strong> (${g.minPercentage}–${g.maxPercentage}%: ${Number(g.gradePoint).toFixed(2)})</span>`
      )
      .join(`<span style="color: var(--p-hair);">|</span>`)}
          </div>
        </div>

        <div style="margin-top: 6mm; break-inside: avoid; page-break-inside: avoid;">
          ${renderSignatureBlocks([
        { title: "Tabulator" },
        { title: "Controller of Examinations" },
        {
          title: "Principal",
          name: school?.principal_name || undefined,
        },
      ])}
        </div>

        ${renderDocFooter({
        docNo: generateDocumentCode("TAB", { year: data.sessionYear }),
        website: school?.website || undefined,
      })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Tabulation_Sheet_${data.className.replace(/\s+/g, "_")}_${data.examName.replace(/\s+/g, "_")}`,
    body,
    orientation: "landscape",
    theme: "minimal",
    minimalVariant: "landscape",
    school,
  });
}

// ---------------------------------------------------------------------------
// 10. OFFICIAL INSTITUTIONAL NOTICE / CIRCULAR (A4 PORTRAIT)
// ---------------------------------------------------------------------------

export interface OfficialNoticePrintData {
  title: string;
  content: string;
  memoNo?: string | null;
  referenceId?: string | null;
  category?: string | null;
  priority?: string | null;
  targetAudience?: string | null;
  publishedDate?: string | null;
  effectiveDate?: string | null;
  venue?: string | null;
  issuedBy?: string | null;
  issuerDesignation?: string | null;
  copyForwardedTo?: string[];
}

export function generateOfficialNoticeHtml(
  school: SchoolInfo | null,
  data: OfficialNoticePrintData
): string {
  const refNo = data.memoNo || generateDocumentCode("NOT");

  const dateText =
    data.publishedDate ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

  const paragraphs = (data.content || "")
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const hasBengaliTitle = hasBengaliScript(data.title);
  const hasBengaliContent = hasBengaliScript(data.content);
  const paragraphTypography = hasBengaliContent
    ? "line-height: 1.85; letter-spacing: 0; font-size: 11pt;"
    : "line-height: 1.72; font-size: 10.5pt;";
  const subjectTypography = hasBengaliTitle
    ? "font-size: 11.5pt; letter-spacing: 0; line-height: 1.6;"
    : "font-size: 11pt;";

  const bodyParagraphsHtml =
    paragraphs.length > 0
      ? paragraphs
        .map(
          (para) =>
            `<p style="margin: 0 0 4mm 0; text-align: justify; ${paragraphTypography} color: var(--p-ink);">${escapeHtml(para).replace(/\r?\n/g, "<br/>")}</p>`
        )
        .join("")
      : `<p style="margin: 0 0 4mm 0; ${paragraphTypography} color: var(--p-ink);">—</p>`;

  const ccList =
    data.copyForwardedTo && data.copyForwardedTo.length > 0
      ? data.copyForwardedTo
      : [
        "All Concerned Faculty & Staff Members",
        "Institutional Notice Board & Student Portal",
        "Office Record File",
      ];

  const hasExtraMeta = Boolean(data.effectiveDate || data.venue || data.targetAudience);

  const body = `
    <div class="pd-notice-frame">
      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle("OFFICIAL NOTICE")}

        <div class="pd-meta-row">
          <div><strong>MEMO NO:</strong> ${escapeHtml(refNo)}</div>
          ${data.category ? `<div><strong>CATEGORY:</strong> ${escapeHtml(data.category)}</div>` : ""}
          ${data.priority ? `<div><strong>PRIORITY:</strong> ${escapeHtml(data.priority)}</div>` : ""}
          <div><strong>DATE:</strong> ${escapeHtml(dateText)}</div>
        </div>

        <div class="pd-section-title" style="${subjectTypography} color: var(--p-ink); border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 2mm; margin-bottom: 4mm;">
          Subject: ${escapeHtml(data.title)}
        </div>

        ${hasExtraMeta
      ? `
          <div style="border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 2.5mm; margin-bottom: 4.5mm; font-size: 8.8pt; display: flex; flex-wrap: wrap; gap: 5mm; color: var(--p-ink-2);">
            ${data.targetAudience ? `<div><span>Audience:</span> <strong style="color: var(--p-ink);">${escapeHtml(data.targetAudience)}</strong></div>` : ""}
            ${data.effectiveDate ? `<div><span>Effective Date:</span> <strong style="color: var(--p-ink);">${escapeHtml(data.effectiveDate)}</strong></div>` : ""}
            ${data.venue ? `<div><span>Venue:</span> <strong style="color: var(--p-ink);">${escapeHtml(data.venue)}</strong></div>` : ""}
          </div>
        `
      : ""
    }

        <!-- Formal Body Content -->
        <div style="margin-top: 2mm; color: var(--p-ink);">
          ${bodyParagraphsHtml}
        </div>
      </div>

      <!-- Distribution & Signatory Footer -->
      <div class="pd-doc-content pd-notice-footer-block">
        <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm;">
          <div style="flex: 1;">
            <div style="font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-bottom: 1.5mm;">
              Copy Forwarded To:
            </div>
            <ol style="margin: 0; padding-left: 4.5mm; font-size: 8.5pt; line-height: 1.45; color: var(--p-ink-2);">
              ${ccList.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
            </ol>
            <div style="margin-top: 3.5mm;">
              ${renderQrSvg(refNo, "Verify", { sizeMm: 14, hideCodeText: true })}
            </div>
          </div>

          <div style="flex-shrink: 0;">
            ${renderSignatureBlocks(
      [
        {
          title: data.issuerDesignation || "Principal",
          name: data.issuedBy || school?.principal_name || undefined,
        },
      ],
      { justify: "flex-end" }
    )}
          </div>
        </div>

        ${renderDocFooter({
      docNo: refNo,
      website: school?.website || undefined,
    })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Official_Notice_${refNo.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
    body,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school,
  });
}


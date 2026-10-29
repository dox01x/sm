/**
 * Unified Institutional Print Engine — Academic Document Templates
 * Standardized templates for Testimonials, TC, Admit Cards, ID Cards, Admission Forms,
 * Honor Certificates, and Class Rosters.
 */

import { escapeHtml } from "@/lib/utils";
import {
  type SchoolInfo,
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

/* ==========================================================================
   1. Testimonial & Character Certificate
   ========================================================================== */
export interface TestimonialData {
  serialNo?: string;
  date?: string;
  studentName: string;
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

export function generateTestimonialHtml(data: TestimonialData, school: SchoolInfo | null): string {
  const rollStr = String(data.roll ?? "01").padStart(4, "0");
  const serialNo = data.serialNo || `TEST-${new Date().getFullYear()}-${rollStr}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const headerHtml = renderFullHeader(school, { hideRule: true });
  const metaHtml = renderMetaRow({
    serialNo,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TESTIMONIAL & CHARACTER CERTIFICATE", undefined, { hideAccent: true });
  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Certificate");
  const sigHtml = renderSignatureBlocks([
    { title: "Head Teacher / Principal", showSealCircle: true },
  ], { justify: "flex-end" });

  const body = `
    <div style="padding: 2mm 4mm;">
      ${headerHtml}
      ${metaHtml}
      ${titleHtml}

      <div style="font-family: var(--p-font-serif); font-size: 12pt; line-height: 1.85; margin: 8mm 0 14mm 0; text-align: justify; color: var(--p-ink);">
        <p style="margin-bottom: 5mm;">
          This is to solemnly certify that <strong style="font-weight: 700; color: var(--p-ink); font-size: 13pt;">${escapeHtml(data.studentName)}</strong>,
          son / daughter of <strong>${escapeHtml(data.fatherName || "—")}</strong> and <strong>${escapeHtml(data.motherName || "—")}</strong>,
          residing at <strong>${escapeHtml(data.address || "—")}</strong>, bearing Class Roll No. <strong class="pd-mono">${escapeHtml(data.roll)}</strong>
          ${data.studentId ? `and Student ID: <strong class="pd-mono">${escapeHtml(data.studentId)}</strong>` : ""},
          was a bona fide and regular student of Class <strong>${escapeHtml(data.className)}</strong>${data.sectionName ? ` (Section: ${escapeHtml(data.sectionName)})` : ""}
          at this institution during the Academic Session <strong>${escapeHtml(yearStr)}</strong>.
        </p>

        ${data.dateOfBirth ? `
          <p style="margin-bottom: 5mm;">
            According to the institutional permanent admission register, his / her recorded date of birth is
            <strong class="pd-mono">${escapeHtml(data.dateOfBirth)}</strong>
            (in words: <em>${dateInWords(data.dateOfBirth)}</em>).
          </p>
        ` : ""}

        <p style="margin-bottom: 5mm;">
          During his / her tenure of study at this institution, his / her moral conduct, academic aptitude, and discipline have been
          <strong>${escapeHtml(data.characterConduct || "exemplary, disciplined, and commendable")}</strong>.
          To the best of our official knowledge and records, he / she did not participate in any activities subversive of institutional discipline or the state.
        </p>

        <p>
          I wish him / her continued happiness, prosperity, and outstanding success in all future educational pursuits and career endeavors.
        </p>
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 14mm; margin-bottom: 4mm;">
        <div>
          ${qrHtml}
        </div>
        <div style="flex: 1; max-width: 130mm;">
          ${sigHtml}
        </div>
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Testimonial_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   2. Transfer Certificate (TC)
   ========================================================================== */
export interface TransferCertificateData {
  bookNo?: string;
  serialNo?: string;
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

export function generateTransferCertificateHtml(data: TransferCertificateData, school: SchoolInfo | null): string {
  const rollStr = String(data.roll ?? "01").padStart(4, "0");
  const serialNo = data.serialNo || `TC-${new Date().getFullYear()}-${rollStr}`;
  const dateStr = data.date || data.issueDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const bookNo = data.bookNo || `BK-${new Date().getFullYear()}`;
  const admissionNo = data.admissionNo || data.studentId || `ADM-${data.roll || "01"}`;
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const rows = [
    { label: "1. Name of Student", value: data.studentName },
    { label: "2. Father / Guardian's Name", value: data.fatherName || "—" },
    { label: "3. Mother's Name", value: data.motherName || "—" },
    {
      label: "4. Date of Birth",
      value: data.dateOfBirth
        ? `${data.dateOfBirth} (in words: ${dateInWords(data.dateOfBirth)})`
        : "—",
    },
    { label: "5. Student ID / Registration No.", value: data.studentId || data.roll },
    { label: "6. Date of Admission & Initial Class", value: `${data.admissionDate || "At Entry"} • Class: ${data.admissionClass || data.lastClass}` },
    { label: "7. Class in Which Student Last Studied", value: `Class ${data.lastClass}${data.sectionName ? ` (Section ${data.sectionName})` : ""} • Roll: ${data.roll}` },
    { label: "8. Academic Session / Year", value: yearStr },
    { label: "9. Academic Evaluation / Result", value: data.lastExamResult || "Passed & Qualified for Higher Academic Advancement" },
    { label: "10. Institutional Dues & Fee Status", value: data.duesCleared === false ? "Outstanding Dues Present" : "All Institutional Dues & Fees Cleared to Date" },
    { label: "11. General Conduct and Moral Character", value: data.characterConduct || "Good and Commendable" },
    { label: "12. Date of Application for Certificate", value: data.applicationDate || dateStr },
    { label: "13. Date of Certificate Issuance", value: dateStr },
    { label: "14. Reason for Leaving Institution", value: data.reasonForLeaving || "Guardian's Request / Change of Residence" },
  ];

  const tableRowsHtml = rows.map((r) => `
    <tr>
      <td style="width: 70mm; background-color: var(--p-fill); font-size: 8.5pt; font-weight: 600; text-transform: uppercase; color: var(--p-ink-2); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.label)}</td>
      <td style="font-size: 9.5pt; font-weight: 600; color: var(--p-ink); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.value)}</td>
    </tr>
  `).join("");

  const headerHtml = renderFullHeader(school);
  const metaHtml = renderMetaRow({
    serialNo,
    leftExtra: `<span style="margin-left: 3mm; font-size: 8.5pt; color: var(--p-ink-2);">Book No: <strong>${escapeHtml(bookNo)}</strong> • Adm No: <strong>${escapeHtml(admissionNo)}</strong></span>`,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TRANSFER CERTIFICATE", "Official Record of Institutional Clearance & Release");
  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Certificate");
  const sigHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Accountant / Bursar" },
    { title: "Head Teacher / Principal", showSealCircle: true },
  ]);
  const footerHtml = renderDocFooter({
    docNo: `Transfer Certificate #${serialNo}`,
    website: school?.website || "Official Institutional Permanent Record",
  });

  const body = `
    <div style="padding: 2mm 4mm;">
      ${headerHtml}
      ${metaHtml}
      ${titleHtml}

      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 4mm;">
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      <div style="border-left: 2pt solid var(--p-accent); padding: 1.5mm 3.5mm; margin-bottom: 5mm; font-family: var(--p-font-serif); font-size: 9pt; color: var(--p-ink-2);">
        <strong>Declaration:</strong> Certified that the above particulars are in accordance with the records of the institution's permanent admission and examination registers.
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10mm; margin-bottom: 3mm;">
        <div>
          ${qrHtml}
        </div>
        <div style="flex: 1; max-width: 150mm;">
          ${sigHtml}
        </div>
      </div>

      ${footerHtml}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Transfer_Certificate_${data.studentName}_${data.roll}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   3. Examination Admit Card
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
  className: string;
  sectionName?: string;
  roll: string;
  studentId?: string;
  hallOrCenter?: string;
  studentPhotoUrl?: string;
  schedule: ExamScheduleItem[];
  instructions?: string[];
}

export function renderSingleAdmitCardHtml(data: AdmitCardData, school: SchoolInfo | null): string {
  const rollStr = String(data.roll ?? "01").padStart(4, "0");
  const serialNo = data.serialNo || `ADM-${rollStr}`;
  const headerHtml = renderCompactHeader(school, {
    rightSlotHtml: `<div style="text-align: right; font-size: 8pt; font-family: var(--p-font-serif);">
      <span>Serial:</span> <strong class="pd-mono" style="font-size: 9pt;">${escapeHtml(serialNo)}</strong>
    </div>`,
  });

  const scheduleRows = (data.schedule && data.schedule.length > 0)
    ? data.schedule.map((item) => `
        <tr>
          <td class="pd-mono">${escapeHtml(item.date)}</td>
          <td>${escapeHtml(item.day || "")}</td>
          <td style="font-weight: 600;">${escapeHtml(item.subject)}</td>
          <td class="pd-mono">${escapeHtml(item.subjectCode || "—")}</td>
          <td class="pd-mono">${escapeHtml(item.time)}</td>
          <td>${escapeHtml(item.room || data.hallOrCenter || "Main Hall")}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="6" class="pd-text-center" style="color: var(--p-ink-3);">Examination schedule will be notified on the notice board.</td></tr>`;

  const instructions = data.instructions && data.instructions.length > 0
    ? data.instructions
    : [
        "Candidates must present this admit card for entrance to each examination session.",
        "Candidates must be seated in their designated hall at least 30 minutes before commencement.",
        "Mobile phones, electronic watches, digital devices, and loose papers are strictly forbidden.",
        "Any candidate found adopting unfair means will be subject to immediate disciplinary expulsion.",
      ];

  const instructionsHtml = instructions.map((ins, i) => `<div>${i + 1}. ${escapeHtml(ins)}</div>`).join("");

  return `
    <div class="pd-admit-card">
      ${headerHtml}

      <div style="text-align: center; margin-bottom: 2.5mm; border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 1.5mm;">
        <span style="font-family: var(--p-font-serif); font-size: 13pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">Examination Admit Card</span>
        <div style="font-family: var(--p-font-serif); font-size: 9.5pt; font-weight: 600; color: var(--p-accent); margin-top: 0.5mm;">
          ${escapeHtml(data.examName)} ${data.academicYear ? `• Session ${escapeHtml(data.academicYear)}` : ""}
        </div>
      </div>

      <div style="display: flex; gap: 4mm; margin-bottom: 3mm;">
        <div style="flex: 1;">
          <div class="pd-info-grid pd-info-grid-2" style="background: #fafafa; border: 0.5pt solid var(--p-hair); padding: 2mm 3mm; border-radius: 2px;">
            <div class="pd-info-item">
              <span class="pd-info-label">Candidate Name</span>
              <span class="pd-info-value" style="font-size: 10.5pt;">${escapeHtml(data.studentName)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Father's Name</span>
              <span class="pd-info-value">${escapeHtml(data.fatherName || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Class & Section</span>
              <span class="pd-info-value">${escapeHtml(data.className)}${data.sectionName ? ` (${escapeHtml(data.sectionName)})` : ""}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Roll Number</span>
              <span class="pd-info-value pd-mono" style="font-size: 11pt; font-weight: 700; color: var(--p-accent);">${escapeHtml(data.roll)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Student ID</span>
              <span class="pd-info-value pd-mono">${escapeHtml(data.studentId || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label">Exam Center / Hall</span>
              <span class="pd-info-value">${escapeHtml(data.hallOrCenter || "Main Academic Campus")}</span>
            </div>
          </div>
        </div>

        <div style="width: 32mm; display: flex; flex-direction: column; align-items: center; flex-shrink: 0;">
          <div class="pd-admit-photo-box">
            ${data.studentPhotoUrl ? `<img src="${escapeHtml(data.studentPhotoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `<span>Affix Photo</span>`}
          </div>
          <div class="pd-admit-sig-box">
            <span>Candidate's Signature</span>
          </div>
        </div>
      </div>

      <table class="pd-table" style="font-size: 8.5pt; margin-bottom: 2.5mm;">
        <thead>
          <tr>
            <th style="width: 22mm;">Date</th>
            <th style="width: 20mm;">Day</th>
            <th>Subject</th>
            <th style="width: 18mm;">Code</th>
            <th style="width: 28mm;">Time</th>
            <th style="width: 22mm;">Room / Hall</th>
          </tr>
        </thead>
        <tbody>
          ${scheduleRows}
        </tbody>
      </table>

      <div style="border: 0.5pt solid var(--p-hair); background: #fafafa; padding: 1.5mm 2.5mm; font-family: var(--p-font-serif); font-size: 7.5pt; color: var(--p-ink-2); line-height: 1.35; margin-bottom: 2.5mm;">
        <strong style="text-transform: uppercase; color: var(--p-ink); display: block; margin-bottom: 0.5mm;">Candidate Rules:</strong>
        ${instructionsHtml}
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end;">
        <div>
          ${renderQrSvg(serialNo, "Verify Admit Card")}
        </div>
        <div style="flex: 1; max-width: 110mm;">
          ${renderSignatureBlocks([
            { title: "Controller of Examinations" },
            { title: "Head Teacher / Principal", showSealCircle: true },
          ])}
        </div>
      </div>
    </div>
  `;
}

export function generateAdmitCardHtml(data: AdmitCardData, school: SchoolInfo | null): string {
  const cardHtml = renderSingleAdmitCardHtml(data, school);

  return wrapInPrintHtml({
    title: `Admit_Card_${data.studentName}_${data.roll}`,
    body: cardHtml,
    orientation: "a5l",
  });
}

export function generateBulkAdmitCardsHtml(cards: AdmitCardData[], school: SchoolInfo | null): string {
  if (!cards || cards.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < cards.length; i += 2) {
    const card1 = renderSingleAdmitCardHtml(cards[i], school);
    const card2 = cards[i + 1] ? renderSingleAdmitCardHtml(cards[i + 1], school) : "";

    pages.push(`
      <div class="pd-page" style="page-break-after: always; padding: 2mm 0;">
        ${card1}
        ${card2 ? `
          <div class="pd-cut-divider" style="margin: 4mm 0;">
            <div class="pd-cut-line"></div>
            <div class="pd-cut-badge">✂ <span>Cut Along Perforation Line</span></div>
          </div>
          ${card2}
        ` : ""}
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_Admit_Cards_${cards[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
  });
}

/* ==========================================================================
   4. Student Identity Cards (CR80: 85.6mm × 54mm)
   ========================================================================== */
export interface StudentIdCardData {
  id: string;
  studentId?: string;
  name: string;
  roll: string;
  className: string;
  sectionName?: string;
  bloodGroup?: string;
  emergencyPhone?: string;
  guardianName?: string;
  address?: string;
  photoUrl?: string;
  academicYear?: string;
}

export function renderSingleIdCardFrontHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolName = school?.name || "ACADEMIC INSTITUTION";
  const logoUrl = school?.logo_url;
  const yearStr = student.academicYear || String(new Date().getFullYear());

  return `
    <div class="pd-id-card">
      <div class="pd-id-stripe"></div>
      <div style="padding: 2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 2mm; border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 1.2mm;">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 8mm; height: 8mm; object-fit: contain;" />` : ""}
          <div style="flex: 1; text-align: center; min-width: 0;">
            <h3 style="font-family: var(--p-font-serif); font-size: 7.5pt; font-weight: 700; color: var(--p-ink); margin: 0; text-transform: uppercase; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(schoolName)}
            </h3>
            <div style="font-size: 6pt; font-weight: 600; color: var(--p-accent); letter-spacing: 0.4px; text-transform: uppercase;">
              Student Identity Card
            </div>
          </div>
        </div>

        <div style="display: flex; gap: 2.5mm; align-items: flex-start; margin: 1mm 0;">
          <div class="pd-id-photo">
            ${student.photoUrl ? `<img src="${escapeHtml(student.photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Photo`}
          </div>

          <div style="flex: 1; min-width: 0; font-family: var(--p-font-serif); font-size: 7pt; line-height: 1.35;">
            <div style="font-size: 8.5pt; font-weight: 700; color: var(--p-ink); margin-bottom: 0.8mm; line-height: 1.2; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(student.name)}
            </div>
            <div style="display: grid; grid-template-columns: 14mm 1fr; gap: 0.5mm 1mm;">
              <span style="color: var(--p-ink-2); font-weight: 500;">Class:</span>
              <strong style="color: var(--p-ink);">${escapeHtml(student.className)}${student.sectionName ? ` (${escapeHtml(student.sectionName)})` : ""}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Roll No:</span>
              <strong class="pd-mono" style="color: var(--p-accent);">${escapeHtml(student.roll)}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Student ID:</span>
              <strong class="pd-mono">${escapeHtml(student.studentId || student.roll)}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Blood Grp:</span>
              <strong>${escapeHtml(student.bloodGroup || "—")}</strong>
            </div>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.25pt solid var(--p-hair); padding-top: 1mm;">
          <span style="font-size: 6.5pt; color: var(--p-ink-2); font-weight: 600;">Session: ${escapeHtml(yearStr)}</span>
          <div style="text-align: center;">
            <div style="width: 20mm; border-top: 0.35pt solid var(--p-rule); margin-bottom: 0.5mm;"></div>
            <span style="font-size: 6pt; color: var(--p-ink); font-weight: 600;">Principal</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderSingleIdCardBackHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const schoolAddress = school?.address || "Institution Campus Address";
  const schoolPhone = school?.phone || "";

  return `
    <div class="pd-id-card">
      <div style="padding: 3mm; height: 100%; display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
        <div style="font-family: var(--p-font-serif); font-size: 7pt; line-height: 1.35;">
          <div style="font-weight: 700; text-transform: uppercase; font-size: 7.5pt; color: var(--p-accent); border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 1mm; margin-bottom: 1.5mm;">
            Emergency Contact Information
          </div>
          <div style="display: grid; grid-template-columns: 20mm 1fr; gap: 1mm;">
            <span style="color: var(--p-ink-2); font-weight: 500;">Guardian:</span>
            <strong style="color: var(--p-ink);">${escapeHtml(student.guardianName || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Emergency Tel:</span>
            <strong class="pd-mono" style="color: var(--p-ink);">${escapeHtml(student.emergencyPhone || schoolPhone || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Address:</span>
            <span style="color: var(--p-ink);">${escapeHtml(student.address || "—")}</span>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.35pt solid var(--p-hair); padding-top: 1.5mm;">
          <div style="flex: 1; padding-right: 2mm; font-size: 6pt; color: var(--p-ink-3); line-height: 1.25;">
            <strong>Notice:</strong> This identity card is institutional property. If found, please return to:
            <div style="color: var(--p-ink-2); font-weight: 600; margin-top: 0.5mm;">${escapeHtml(schoolAddress)} ${schoolPhone ? `• Tel: ${escapeHtml(schoolPhone)}` : ""}</div>
          </div>
          <div>
            ${renderQrSvg(student.studentId || student.id, "ID Verification")}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function generateStudentIdCardHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const frontHtml = renderSingleIdCardFrontHtml(student, school);
  const backHtml = renderSingleIdCardBackHtml(student, school);

  const body = `
    <div style="display: flex; flex-direction: column; gap: 8mm; align-items: center; justify-content: center; min-height: 100vh; padding: 10mm;">
      <div>
        <div style="font-family: var(--p-font-serif); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 2mm; text-align: center;">Front Side</div>
        ${frontHtml}
      </div>
      <div>
        <div style="font-family: var(--p-font-serif); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 2mm; text-align: center;">Back Side</div>
        ${backHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `ID_Card_${student.name}_${student.roll}`,
    body,
    orientation: "portrait",
  });
}

export function generateBulkIdCardsHtml(students: StudentIdCardData[], school: SchoolInfo | null): string {
  if (!students || students.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < students.length; i += 8) {
    const batch = students.slice(i, i + 8);
    const frontCards = batch.map((s) => renderSingleIdCardFrontHtml(s, school)).join("");

    pages.push(`
      <div class="pd-page" style="page-break-after: always; padding: 6mm 0;">
        <div style="font-family: var(--p-font-serif); font-size: 8pt; font-weight: 600; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 3mm;">
          CR80 Printable Identity Sheet — Sheet ${Math.floor(i / 8) + 1}
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
    `);
  }

  return wrapInPrintHtml({
    title: `Bulk_ID_Cards_${students[0]?.className || "Class"}`,
    body: pages.join(""),
    orientation: "portrait",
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
  const formNo = data?.formNo || `ADM-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const dateStr = data?.applicationDate || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const normalizedGender = (data?.gender || "").trim().toLowerCase();
  const isMale = normalizedGender === "male" || normalizedGender === "m";
  const isFemale = normalizedGender === "female" || normalizedGender === "f";
  const isOther = normalizedGender !== "" && !isMale && !isFemale;
  const headerHtml = renderFullHeader(school);

  const body = `
    <div style="padding: 0 3mm;">
      ${headerHtml}

      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3mm;">
        <div style="flex: 1;">
          <h2 class="pd-doc-title" style="font-size: 14pt; text-align: left;">APPLICATION FOR ADMISSION</h2>
          <div style="font-family: var(--p-font-serif); font-size: 8.5pt; color: var(--p-ink-2); margin-top: 1mm;">
            Academic Session: <strong>${new Date().getFullYear()}</strong> • Please write in English BLOCK LETTERS clearly.
          </div>
          <div style="display: flex; gap: 4mm; margin-top: 2.5mm; font-family: var(--p-font-serif); font-size: 8.5pt;">
            <div><span>Form No:</span> <strong class="pd-mono">${escapeHtml(formNo)}</strong></div>
            <div><span>Date:</span> <strong>${escapeHtml(dateStr)}</strong></div>
            <div><span>Admission to Class:</span> <strong style="color: var(--p-accent);">${escapeHtml(data?.seekingClass || "__________")}</strong></div>
          </div>
        </div>

        <div style="width: 32mm; height: 38mm; border: 0.5pt solid var(--p-hair); background: #fafafa; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 7.5pt; color: var(--p-ink-3); padding: 2mm; flex-shrink: 0;">
          ${data?.photoUrl ? `<img src="${escapeHtml(data.photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Affix Passport Size Photograph Here`}
        </div>
      </div>

      <div class="pd-form-section-banner">1. Candidate Information</div>
      <div class="pd-form-row">
        <div class="pd-form-field" style="flex: 2;">
          <span class="pd-form-field-label">Full Name of Student</span>
          <div class="pd-form-field-line">${escapeHtml(data?.studentName || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Date of Birth (DD / MM / YYYY)</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.dateOfBirth || "")}</div>
        </div>
      </div>

      <div class="pd-form-row">
        <div class="pd-form-field">
          <span class="pd-form-field-label">Gender</span>
          <div class="pd-form-field-line">
            <span class="pd-checkbox-square">${isMale ? "✓" : ""}</span> Male &nbsp;&nbsp;&nbsp;
            <span class="pd-checkbox-square">${isFemale ? "✓" : ""}</span> Female &nbsp;&nbsp;&nbsp;
            <span class="pd-checkbox-square">${isOther ? "✓" : ""}</span> Other
          </div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Blood Group</span>
          <div class="pd-form-field-line">${escapeHtml(data?.bloodGroup || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Religion / Nationality</span>
          <div class="pd-form-field-line">${escapeHtml(data?.religion || "Islam")} • ${escapeHtml(data?.nationality || "Bangladeshi")}</div>
        </div>
        <div class="pd-form-field">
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
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.fatherPhone || "")}</div>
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
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.motherPhone || "")}</div>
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
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.guardianPhone || "")}</div>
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
          <span class="pd-form-field-label">Previous School / Institution Attended</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousSchool || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Last Class Passed</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousClass || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">GPA / Marks</span>
          <div class="pd-form-field-line pd-mono">${escapeHtml(data?.previousGpa || "")}</div>
        </div>
      </div>

      <div class="pd-form-section-banner">5. Declaration & Undertaking</div>
      <div style="font-family: var(--p-font-serif); font-size: 8pt; color: var(--p-ink-2); line-height: 1.4; margin-bottom: 4mm;">
        I solemnly affirm that the information provided in this admission form is complete, accurate, and truthful to the best of my knowledge.
        If admitted, the student and guardians pledge to strictly conform to all disciplinary standards, code of conduct, and fee payment regulations of the institution.
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 4mm;">
        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Applicant's Signature</div>
            <div class="pd-sig-sub">Date: ____________</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Guardian's Signature</div>
            <div class="pd-sig-sub">Date: ____________</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 16mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Principal Approval</div>
            <div class="pd-sig-sub">Signature & Date</div>
          </div>
        </div>
      </div>

      ${renderDocFooter({
        docNo: `Admission Application Form #${formNo}`,
        website: school?.website || "Official Institutional Admission Office",
      })}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Admission_Form_${formNo}`,
    body,
    orientation: "portrait",
  });
}

/* ==========================================================================
   6. Certificate of Merit & Excellence (Honor Certificate)
   ========================================================================== */
export interface HonorCertificateData {
  serialNo?: string;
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

export function generateHonorCertificateHtml(data: HonorCertificateData, school: SchoolInfo | null): string {
  const serialNo = data.serialNo || `MERIT-${new Date().getFullYear()}-${(data.roll || "01").padStart(4, "0")}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());
  const schoolName = school?.name || "ACADEMIC INSTITUTION";
  const logoUrl = school?.logo_url;

  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Award");

  const body = `
    <div class="pd-cert-frame">
      <div class="pd-cert-inner-frame">
        <div>
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 22mm; height: 22mm; object-fit: contain; margin: 0 auto 2mm auto; display: block;" />` : ""}
          <h1 style="font-family: var(--p-font-serif); font-size: 18pt; font-weight: 700; color: var(--p-ink); text-transform: uppercase; letter-spacing: 0.5px; margin: 0;">
            ${escapeHtml(schoolName)}
          </h1>
          <div style="font-family: var(--p-font-serif); font-size: 9pt; color: var(--p-ink-3); margin-top: 1mm;">
            ${escapeHtml(school?.address || "")}
          </div>
        </div>

        <div style="margin: 6mm 0;">
          <h2 style="font-family: var(--p-font-serif); font-size: 26pt; font-weight: 700; color: var(--p-ink); text-transform: uppercase; letter-spacing: 1.5px; margin: 0;">
            ${escapeHtml(data.title || "Certificate of Merit & Excellence")}
          </h2>
          <div class="pd-title-accent" style="width: 35mm; height: 1.5mm; margin: 3mm auto 5mm auto;"></div>

          <p style="font-family: var(--p-font-serif); font-size: 12pt; color: var(--p-ink-2); margin-bottom: 3mm;">
            This certificate of distinction is proudly conferred upon
          </p>

          <div style="font-family: var(--p-font-serif); font-size: 26pt; font-weight: 700; color: var(--p-ink); margin-bottom: 2mm; letter-spacing: 0.5px;">
            ${escapeHtml(data.studentName)}
          </div>

          <div style="font-family: var(--p-font-serif); font-size: 11pt; font-weight: 600; color: var(--p-ink-2); margin-bottom: 5mm;">
            Class ${escapeHtml(data.className)}${data.sectionName ? ` • Section ${escapeHtml(data.sectionName)}` : ""}${data.roll ? ` • Roll No. ${escapeHtml(data.roll)}` : ""}
            ${data.studentId ? ` • Student ID: ${escapeHtml(data.studentId)}` : ""}
          </div>

          <p style="font-family: var(--p-font-serif); font-size: 12pt; color: var(--p-ink); max-width: 190mm; margin: 0 auto; line-height: 1.7;">
            ${escapeHtml(data.achievement || "In recognition of outstanding academic performance, exemplary dedication, and commendable conduct during the academic session.")}
          </p>
        </div>

        <div>
          <div style="display: flex; justify-content: space-between; align-items: flex-end; padding: 0 10mm; margin-top: 6mm;">
            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 18mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Class Teacher</div>
                <div class="pd-sig-sub">Academic Evaluator</div>
              </div>
            </div>

            <div style="text-align: center;">
              ${qrHtml}
              <div style="font-family: var(--p-font-serif); font-size: 8pt; color: var(--p-ink-2); margin-top: 1mm;">
                Issued: <strong>${escapeHtml(dateStr)}</strong> • Session: <strong>${escapeHtml(yearStr)}</strong>
              </div>
            </div>

            <div class="pd-sig-block">
              <div class="pd-sig-space" style="height: 18mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Head Teacher / Principal</div>
                <div class="pd-sig-sub">Institutional Authority</div>
              </div>
            </div>
          </div>

          <div style="text-align: center; font-size: 7.5pt; color: var(--p-ink-3); margin-top: 5mm; border-top: 0.25pt solid var(--p-hair); padding-top: 1.5mm;">
            Certificate Serial: <strong class="pd-mono">${escapeHtml(serialNo)}</strong> &bull; Authenticated & Recorded in Institutional Register
          </div>
        </div>
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Merit_Certificate_${data.studentName}_${data.roll || "Award"}`,
    body,
    orientation: "landscape",
  });
}

/* ==========================================================================
   7. Student Roster / Class List Report
   ========================================================================== */
export interface StudentRosterOptions {
  className: string;
  sectionName?: string;
  academicYear?: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  students: any[];
  school: SchoolInfo | null;
}

export function generateStudentRosterHtml(options: StudentRosterOptions): string {
  const { className, sectionName, academicYear, students, school } = options;
  const studentsList = Array.isArray(students) ? students : [];
  const yearStr = academicYear || String(new Date().getFullYear());
  const headerHtml = renderCompactHeader(school);
  const titleHtml = renderDocTitle("CLASS ROSTER & STUDENT REGISTER", `Class: ${className || "All Classes"}${sectionName ? ` • Section: ${sectionName}` : ""} • Academic Session: ${yearStr} • Total Students: ${studentsList.length}`);

  const rows = studentsList.map((s, idx) => `
    <tr>
      <td class="pd-text-center pd-mono" style="width: 10mm;">${idx + 1}</td>
      <td class="pd-text-center pd-mono" style="width: 14mm; font-weight: 700; color: var(--p-accent);">${escapeHtml(s.roll || String(idx + 1))}</td>
      <td style="font-weight: 600; color: var(--p-ink);">${escapeHtml(s.name)}</td>
      <td class="pd-mono" style="width: 25mm;">${escapeHtml(s.student_id || s.roll || "—")}</td>
      <td style="width: 18mm;">${escapeHtml(s.gender || "—")}</td>
      <td class="pd-mono" style="width: 28mm;">${escapeHtml(s.phone || "—")}</td>
      <td>${escapeHtml(s.father_name || s.guardian_name || "—")}</td>
      <td style="width: 22mm;">${escapeHtml(s.group_name && s.group_name !== "None" ? s.group_name : "General")}</td>
    </tr>
  `).join("");

  const body = `
    <div style="padding: 2mm 3mm;">
      ${headerHtml}
      ${titleHtml}

      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 5mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 10mm;">#</th>
            <th class="pd-text-center" style="width: 14mm;">Roll</th>
            <th>Student Name</th>
            <th style="width: 25mm;">Student ID</th>
            <th style="width: 18mm;">Gender</th>
            <th style="width: 28mm;">Contact Phone</th>
            <th>Parent / Guardian</th>
            <th style="width: 22mm;">Stream</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="8" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No student records found.</td></tr>`}
        </tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="7" style="font-weight: 700; text-align: right;">Total Enrolled Candidates:</td>
            <td class="pd-mono" style="font-weight: 800; font-size: 10pt;">${students.length}</td>
          </tr>
        </tfoot>
      </table>

      <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 10mm;">
        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Prepared By</div>
            <div class="pd-sig-sub">Office Administrator</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Verified By</div>
            <div class="pd-sig-sub">Class Teacher</div>
          </div>
        </div>

        <div class="pd-sig-block">
          <div class="pd-sig-space" style="height: 18mm;"></div>
          <div class="pd-sig-line">
            <div class="pd-sig-title">Head Teacher / Principal</div>
            <div class="pd-sig-sub">Institutional Authority</div>
          </div>
        </div>
      </div>

      ${renderDocFooter({
        docNo: `Class Roster — Class ${className}${sectionName ? ` (${sectionName})` : ""}`,
        website: school?.website || "Official Institutional Academic Record",
      })}
    </div>
  `;

  return wrapInPrintHtml({
    title: `Student_Roster_Class_${className}`,
    body,
    orientation: "portrait",
  });
}

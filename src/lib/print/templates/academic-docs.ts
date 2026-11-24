/**
 * Unified Institutional Print Engine — Academic Document Templates
 * Standardized templates for Testimonials, TC, Admit Cards, ID Cards, Admission Forms,
 * Honor Certificates, and Class Rosters.
 */

import { escapeHtml, sanitizeLogoUrl } from "@/lib/utils";
import {
  type SchoolInfo,
  renderFullHeader,
  renderCompactHeader,
  renderWatermark,
  renderMetaRow,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  renderQrSvg,
  wrapInPrintHtml,
} from "../core";
import { dateInWords } from "../currency-to-words";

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

export function generateTestimonialHtml(
  data: TestimonialData,
  school: SchoolInfo | null,
  options?: CertificateSerialOptions
): string {
  const rollStr = String(data.roll ?? "01").padStart(4, "0");
  const serialNo =
    options?.serialNumber ||
    data.serialNumber ||
    data.serialNo ||
    `TEST-${new Date().getFullYear()}-${rollStr}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const headerHtml = renderFullHeader(school);
  const watermarkHtml = renderWatermark(school);
  const metaHtml = renderMetaRow({
    serialNo,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TESTIMONIAL & CHARACTER CERTIFICATE", "Official Institutional Attestation of Academic Standing & Conduct");
  const qrHtml = renderQrSvg(serialNo, "Verify Certificate", { sizeMm: 17 });
  const sigHtml = renderSignatureBlocks([
    { title: "Head Teacher / Principal", name: school?.principal_name || undefined, showSealCircle: true },
  ], { justify: "flex-end" });
  const footerHtml = renderDocFooter({
    docNo: serialNo,
    website: school?.website || "Official Institutional Permanent Record",
  });

  const body = `
    <div style="border: 1.5pt solid var(--p-rule); padding: 2.5mm; background: var(--p-paper); position: relative; break-inside: avoid; page-break-inside: avoid;">
      <div style="border: 0.75pt solid var(--p-accent); padding: 5mm 7mm; min-height: 238mm; display: flex; flex-direction: column; justify-content: space-between; position: relative;">
        ${watermarkHtml}
        <div class="pd-doc-content">
          ${headerHtml}
          ${titleHtml}
          ${metaHtml}

          <div style="font-family: var(--p-font-sans); font-size: 11.5pt; font-weight: 400; line-height: 1.85; margin: 6mm 0 10mm 0; text-align: justify; color: var(--p-ink);">
            <p style="margin-bottom: 5mm;">
              This is to solemnly certify that <strong style="font-weight: 600; color: var(--p-ink);">${escapeHtml(data.studentName)}</strong>,
              son / daughter of <strong style="font-weight: 600;">${escapeHtml(data.fatherName || "—")}</strong> and <strong style="font-weight: 600;">${escapeHtml(data.motherName || "—")}</strong>,
              residing at <strong style="font-weight: 600;">${escapeHtml(data.address || "—")}</strong>, bearing Class Roll No. <strong class="pd-num" style="font-weight: 600;">${escapeHtml(data.roll)}</strong>
              ${data.studentId ? `and Student ID: <strong class="pd-mono" style="font-weight: 600;">${escapeHtml(data.studentId)}</strong>` : ""},
              was a bona fide and regular student of Class <strong style="font-weight: 600;">${escapeHtml(data.className)}</strong>${data.sectionName ? ` (Section: ${escapeHtml(data.sectionName)})` : ""}
              at this institution during the Academic Session <strong style="font-weight: 600;">${escapeHtml(yearStr)}</strong>.
            </p>

            ${data.dateOfBirth ? `
              <p style="margin-bottom: 5mm;">
                According to the institutional permanent admission register, his / her recorded date of birth is
                <strong class="pd-num" style="font-weight: 600;">${escapeHtml(data.dateOfBirth)}</strong>
                (in words: <em>${dateInWords(data.dateOfBirth)}</em>).
              </p>
            ` : ""}

            <p style="margin-bottom: 5mm;">
              During his / her tenure of study at this institution, his / her moral conduct, academic aptitude, and discipline have been
              ${escapeHtml(data.characterConduct || "exemplary, disciplined, and commendable")}.
              To the best of our official knowledge and records, he / she did not participate in any activities subversive of institutional discipline or the state.
            </p>

            <p>
              I wish him / her continued happiness, prosperity, and outstanding success in all future educational pursuits and career endeavors.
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
  const rollStr = String(data.roll ?? "01").padStart(4, "0");
  const serialNo =
    options?.serialNumber ||
    data.serialNumber ||
    data.serialNo ||
    `TC-${new Date().getFullYear()}-${rollStr}`;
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

  const tableRowsHtml = rows.map((r, idx) => `
    <tr>
      <td style="width: 70mm; background-color: var(--p-fill); font-size: 9pt; font-weight: 500; color: var(--p-ink-2); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.label)}</td>
      <td style="font-size: 9.5pt; font-weight: ${idx === 0 || idx === 4 ? "600" : "400"}; color: var(--p-ink); padding: 1.8mm 3mm; border: 0.25pt solid var(--p-hair);">${escapeHtml(r.value)}</td>
    </tr>
  `).join("");

  const headerHtml = renderFullHeader(school);
  const watermarkHtml = renderWatermark(school);
  const metaHtml = renderMetaRow({
    serialNo,
    leftExtra: `<span style="margin-left: 3mm; font-size: 8.5pt; color: var(--p-ink-2);">Book No: <strong>${escapeHtml(bookNo)}</strong> • Adm No: <strong>${escapeHtml(admissionNo)}</strong></span>`,
    date: dateStr,
  });
  const titleHtml = renderDocTitle("TRANSFER CERTIFICATE", "Official Record of Institutional Clearance & Release");
  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Certificate", { sizeMm: 17 });
  const sigHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Accountant / Bursar" },
    { title: "Head Teacher / Principal", name: school?.principal_name || undefined, showSealCircle: true },
  ]);
  const footerHtml = renderDocFooter({
    docNo: `TC #${serialNo}`,
    website: school?.website || "Official Institutional Permanent Record",
  });

  const body = `
    <div style="padding: 2mm 4mm; position: relative;">
      ${watermarkHtml}
      <div class="pd-doc-content">
        ${headerHtml}
        ${titleHtml}
        ${metaHtml}

        <table class="pd-table" style="margin-top: 3mm; margin-bottom: 4mm;">
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>

        <div style="border-left: 2pt solid var(--p-accent); padding: 1.5mm 3.5mm; margin-bottom: 4mm; font-family: var(--p-font-sans); font-size: 9pt; color: var(--p-ink-2);">
          <strong>Declaration:</strong> Certified that the above particulars are in accordance with the records of the institution's permanent admission and examination registers.
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 6mm; margin-bottom: 3mm;">
          <div>
            ${qrHtml}
          </div>
          <div style="flex: 1; max-width: 150mm;">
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
    rightSlotHtml: `<div style="text-align: right; font-size: 7.5pt; font-family: var(--p-font-sans);">
      <span>Serial:</span> <strong class="pd-mono" style="font-size: 8.5pt;">${escapeHtml(serialNo)}</strong>
    </div>`,
  });

  const schedList = data.schedule || [];
  const isDenseSchedule = schedList.length > 6;
  const hasDay = schedList.some((item) => Boolean(item.day && item.day.trim()));
  const hasSubjectCode = schedList.some((item) => Boolean(item.subjectCode && item.subjectCode.trim()));
  const hasRoom = schedList.some((item) => Boolean(item.room && item.room.trim())) || Boolean(data.hallOrCenter);

  let scheduleBlockHtml = "";
  if (schedList.length === 0) {
    scheduleBlockHtml = `
      <table class="pd-table" style="font-size: 8pt; margin-bottom: 1.5mm;">
        <thead>
          <tr>
            <th style="width: 22mm;">Date</th>
            <th style="width: 18mm;">Day</th>
            <th>Subject</th>
            <th style="width: 16mm;">Code</th>
            <th style="width: 28mm;">Time</th>
            <th style="width: 22mm;">Room / Hall</th>
          </tr>
        </thead>
        <tbody>
          <tr><td colspan="6" class="pd-text-center" style="color: var(--p-ink-3); padding: 1.5mm;">Examination schedule will be notified on the official notice board.</td></tr>
        </tbody>
      </table>
    `;
  } else if (isDenseSchedule) {
    const mid = Math.ceil(schedList.length / 2);
    const leftItems = schedList.slice(0, mid);
    const rightItems = schedList.slice(mid);
    const renderMiniTable = (items: ExamScheduleItem[]) => `
      <table class="pd-table" style="font-size: 6.8pt; margin-bottom: 0; line-height: 1.25;">
        <thead>
          <tr>
            <th style="padding: 0.7mm 1.2mm; font-size: 6.8pt; width: 16mm;">Date</th>
            ${hasDay ? `<th style="padding: 0.7mm 1mm; font-size: 6.8pt; width: 10mm;">Day</th>` : ""}
            <th style="padding: 0.7mm 1.2mm; font-size: 6.8pt;">Subject</th>
            ${hasSubjectCode ? `<th style="padding: 0.7mm 1mm; font-size: 6.8pt; width: 11mm;">Code</th>` : ""}
            <th style="padding: 0.7mm 1.2mm; font-size: 6.8pt; width: 19mm;">Time</th>
            ${hasRoom ? `<th style="padding: 0.7mm 1mm; font-size: 6.8pt; width: 13mm;">Room</th>` : ""}
          </tr>
        </thead>
        <tbody>
          ${items.map((item) => `
            <tr>
              <td class="pd-num" style="padding: 0.65mm 1.2mm;">${escapeHtml(item.date)}</td>
              ${hasDay ? `<td style="padding: 0.65mm 1mm;">${escapeHtml((item.day || "—").slice(0, 3))}</td>` : ""}
              <td style="padding: 0.65mm 1.2mm; font-weight: 600;">${escapeHtml(item.subject)}</td>
              ${hasSubjectCode ? `<td class="pd-mono" style="padding: 0.65mm 1mm;">${escapeHtml(item.subjectCode || "—")}</td>` : ""}
              <td class="pd-num" style="padding: 0.65mm 1.2mm;">${escapeHtml(item.time)}</td>
              ${hasRoom ? `<td style="padding: 0.65mm 1mm;">${escapeHtml(item.room || data.hallOrCenter || "—")}</td>` : ""}
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    scheduleBlockHtml = `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2mm; margin-bottom: 1.5mm;">
        ${renderMiniTable(leftItems)}
        ${renderMiniTable(rightItems)}
      </div>
    `;
  } else {
    const scheduleRows = schedList.map((item) => `
      <tr>
        <td class="pd-num" style="padding: 0.9mm 2mm;">${escapeHtml(item.date)}</td>
        ${hasDay ? `<td style="padding: 0.9mm 2mm;">${escapeHtml(item.day || "—")}</td>` : ""}
        <td style="font-weight: 600; padding: 0.9mm 2mm;">${escapeHtml(item.subject)}</td>
        ${hasSubjectCode ? `<td class="pd-mono" style="padding: 0.9mm 2mm;">${escapeHtml(item.subjectCode || "—")}</td>` : ""}
        <td class="pd-num" style="padding: 0.9mm 2mm;">${escapeHtml(item.time)}</td>
        ${hasRoom ? `<td style="padding: 0.9mm 2mm;">${escapeHtml(item.room || data.hallOrCenter || "Main Hall")}</td>` : ""}
      </tr>
    `).join("");
    scheduleBlockHtml = `
      <table class="pd-table" style="font-size: 7.8pt; margin-bottom: 1.5mm; line-height: 1.25;">
        <thead>
          <tr>
            <th style="width: 21mm; padding: 1mm 2mm; font-size: 7.5pt;">Date</th>
            ${hasDay ? `<th style="width: 17mm; padding: 1mm 2mm; font-size: 7.5pt;">Day</th>` : ""}
            <th style="padding: 1mm 2mm; font-size: 7.5pt;">Subject</th>
            ${hasSubjectCode ? `<th style="width: 15mm; padding: 1mm 2mm; font-size: 7.5pt;">Code</th>` : ""}
            <th style="width: 26mm; padding: 1mm 2mm; font-size: 7.5pt;">Time</th>
            ${hasRoom ? `<th style="width: 22mm; padding: 1mm 2mm; font-size: 7.5pt;">Room / Hall</th>` : ""}
          </tr>
        </thead>
        <tbody>
          ${scheduleRows}
        </tbody>
      </table>
    `;
  }

  const instructions = data.instructions && data.instructions.length > 0
    ? data.instructions
    : [
        "Present this admit card at the examination hall entrance before each paper.",
        "Be seated at least 20 minutes prior to commencement; electronic devices are strictly prohibited.",
      ];

  const instructionsHtml = instructions.map((ins, i) => `<span><strong>${i + 1}.</strong> ${escapeHtml(ins)}</span>`).join(" &nbsp;•&nbsp; ");

  return `
    <div class="pd-admit-card" style="border: 0.75pt solid var(--p-rule); padding: 2.5mm 4mm; break-inside: avoid; page-break-inside: avoid;">
      ${headerHtml}

      <div style="text-align: center; margin-bottom: 1.5mm; border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 1mm;">
        <span class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 10.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">Examination Admit Card</span>
        <span style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 600; color: var(--p-accent); margin-left: 2.5mm;">
          (${escapeHtml(data.examName)}${data.academicYear ? ` • Session ${escapeHtml(data.academicYear)}` : ""})
        </span>
      </div>

      <div style="display: flex; gap: 3mm; margin-bottom: 1.8mm;">
        <div style="flex: 1;">
          <div class="pd-info-grid pd-info-grid-2" style="background: var(--p-fill); border: 0.5pt solid var(--p-hair); padding: 1.5mm 2.5mm; border-radius: 2px; gap: 1mm 3mm; margin-bottom: 0;">
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Candidate Name</span>
              <span class="pd-info-value" style="font-size: 9.5pt;">${escapeHtml(data.studentName)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Father's Name</span>
              <span class="pd-info-value" style="font-size: 8.5pt;">${escapeHtml(data.fatherName || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Class & Section</span>
              <span class="pd-info-value" style="font-size: 8.5pt;">${escapeHtml(data.className)}${data.sectionName ? ` (${escapeHtml(data.sectionName)})` : ""}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Roll Number</span>
              <span class="pd-info-value pd-num" style="font-size: 10pt; font-weight: 700; color: var(--p-accent);">${escapeHtml(data.roll)}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Student ID</span>
              <span class="pd-info-value pd-mono" style="font-size: 8.5pt;">${escapeHtml(data.studentId || "—")}</span>
            </div>
            <div class="pd-info-item">
              <span class="pd-info-label" style="font-size: 7pt; margin-bottom: 0;">Exam Center / Hall</span>
              <span class="pd-info-value" style="font-size: 8.5pt;">${escapeHtml(data.hallOrCenter || "Main Academic Campus")}</span>
            </div>
          </div>
        </div>

        <div style="width: 24mm; display: flex; flex-direction: column; align-items: center; flex-shrink: 0;">
          <div class="pd-admit-photo-box" style="width: 24mm; height: 26mm; margin-bottom: 1mm; font-size: 7pt;">
            ${(() => {
              const safeStudentPhoto = getSafeMediaUrl(data.studentPhotoUrl);
              return safeStudentPhoto
                ? `<img src="${escapeHtml(safeStudentPhoto)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />`
                : `<span>Affix<br/>Photo</span>`;
            })()}
          </div>
          <div class="pd-admit-sig-box" style="width: 24mm; height: 7mm; font-size: 6pt; padding-bottom: 0.5mm;">
            <span>Candidate Sign</span>
          </div>
        </div>
      </div>

      ${scheduleBlockHtml}

      <div style="border: 0.5pt solid var(--p-hair); background: var(--p-fill); padding: 1mm 2mm; font-family: var(--p-font-sans); font-size: 7pt; color: var(--p-ink-2); line-height: 1.3; margin-bottom: 1.5mm;">
        <strong style="text-transform: uppercase; color: var(--p-ink);">Rules:</strong> ${instructionsHtml}
      </div>

      <div style="display: flex; justify-content: space-between; align-items: flex-end;">
        <div>
          ${renderQrSvg(serialNo, "Verify", { sizeMm: 12, hideCodeText: true })}
        </div>
        <div style="flex: 1; max-width: 115mm;">
          <div class="pd-signatures" style="margin-top: 1mm; padding-top: 0;">
            <div class="pd-sig-block" style="width: 40mm;">
              <div class="pd-sig-space" style="height: 10mm;"></div>
              <div class="pd-sig-line">
                <div class="pd-sig-title" style="font-size: 8pt;">Controller of Examinations</div>
              </div>
            </div>
            <div class="pd-sig-block" style="width: 40mm;">
              <div class="pd-sig-space" style="height: 10mm;">
                <div class="pd-seal-circle" style="width: 9mm; height: 9mm; font-size: 4.5pt;"><span>Seal</span></div>
              </div>
              <div class="pd-sig-line">
                <div class="pd-sig-title" style="font-size: 8pt;">Head Teacher / Principal</div>
              </div>
            </div>
          </div>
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
    const isLast = i + 2 >= cards.length;

    pages.push(`
      <div class="pd-page" style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"}; padding: 0;">
        ${card1}
        ${card2 ? `
          <div class="pd-cut-divider" style="margin: 3.5mm 0;">
            <div class="pd-cut-line"></div>
            <div class="pd-cut-badge" style="font-size: 7.5pt;">✂ <span>Cut Along Perforation Line</span></div>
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
    extraCss: `@page { size: A4 portrait; margin: 8mm 10mm; }`,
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
  const schoolName = school?.name || "Academic Institution";
  const logoUrl = getSafeMediaUrl(school?.logo_url);
  const photoUrl = getSafeMediaUrl(student.photoUrl);
  const yearStr = student.academicYear || String(new Date().getFullYear());

  return `
    <div class="pd-id-card">
      <div class="pd-id-stripe"></div>
      <div style="padding: 2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 2mm; border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 1.2mm;">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 8mm; height: 8mm; object-fit: contain;" />` : ""}
          <div style="flex: 1; text-align: center; min-width: 0;">
            <h3 style="font-family: var(--p-font-sans); font-size: 8.2pt; font-weight: 700; color: var(--p-ink); margin: 0; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(schoolName)}
            </h3>
            <div style="font-size: 6pt; font-weight: 600; color: var(--p-accent); letter-spacing: 0.4px; text-transform: uppercase;">
              Student Identity Card
            </div>
          </div>
        </div>

        <div style="display: flex; gap: 2.5mm; align-items: flex-start; margin: 1mm 0;">
          <div class="pd-id-photo">
            ${photoUrl ? `<img src="${escapeHtml(photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Photo`}
          </div>

          <div style="flex: 1; min-width: 0; font-family: var(--p-font-sans); font-size: 7pt; line-height: 1.35;">
            <div class="pd-section-title" style="font-size: 8.5pt; font-weight: 700; color: var(--p-ink); margin-bottom: 0.8mm; line-height: 1.2; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(student.name)}
            </div>
            <div style="display: grid; grid-template-columns: 14mm 1fr; gap: 0.5mm 1mm;">
              <span style="color: var(--p-ink-2); font-weight: 500;">Class:</span>
              <strong style="color: var(--p-ink);">${escapeHtml(student.className)}${student.sectionName ? ` (${escapeHtml(student.sectionName)})` : ""}</strong>

              <span style="color: var(--p-ink-2); font-weight: 500;">Roll No:</span>
              <strong class="pd-num" style="color: var(--p-accent);">${escapeHtml(student.roll)}</strong>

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
      <div class="pd-id-stripe"></div>
      <div style="padding: 2.2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
        <div style="font-family: var(--p-font-sans); font-size: 6.5pt; line-height: 1.25;">
          <div class="pd-section-title" style="font-weight: 700; text-transform: uppercase; font-size: 7pt; color: var(--p-accent); border-bottom: 0.35pt solid var(--p-hair); padding-bottom: 0.7mm; margin-bottom: 1.2mm;">
            Emergency Contact Information
          </div>
          <div style="display: grid; grid-template-columns: 18mm 1fr; gap: 0.6mm 1mm;">
            <span style="color: var(--p-ink-2); font-weight: 500;">Guardian:</span>
            <strong style="color: var(--p-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(student.guardianName || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Emergency Tel:</span>
            <strong class="pd-num" style="color: var(--p-ink);">${escapeHtml(student.emergencyPhone || schoolPhone || "—")}</strong>

            <span style="color: var(--p-ink-2); font-weight: 500;">Address:</span>
            <span style="color: var(--p-ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">${escapeHtml(student.address || "—")}</span>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.35pt solid var(--p-hair); padding-top: 1.2mm; gap: 2mm;">
          <div style="flex: 1; font-size: 5.8pt; color: var(--p-ink-3); line-height: 1.2;">
            <strong>Notice:</strong> This identity card is institutional property. If found, please return to:
            <div style="color: var(--p-ink-2); font-weight: 600; margin-top: 0.4mm;">${escapeHtml(schoolAddress)} ${schoolPhone ? `• Mobile: ${escapeHtml(schoolPhone)}` : ""}</div>
          </div>
          <div style="flex-shrink: 0;">
            ${renderQrSvg(student.studentId || student.id, "Verify ID", { sizeMm: 12, hideCodeText: true })}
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

export function generateStudentIdCardHtml(student: StudentIdCardData, school: SchoolInfo | null): string {
  const frontHtml = wrapWithIdCropMarks(renderSingleIdCardFrontHtml(student, school));
  const backHtml = wrapWithIdCropMarks(renderSingleIdCardBackHtml(student, school));

  const body = `
    <div style="display: flex; flex-direction: column; gap: 10mm; align-items: center; justify-content: center; min-height: 85vh; padding: 10mm;">
      <div>
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3mm; text-align: center;">Front Side (CR80: 85.6mm &times; 53.98mm)</div>
        ${frontHtml}
      </div>
      <div>
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3mm; text-align: center;">Back Side (CR80: 85.6mm &times; 53.98mm)</div>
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
    const sheetNum = Math.floor(i / 8) + 1;
    const isLastBatch = i + 8 >= students.length;

    const frontCards = batch.map((s) => wrapWithIdCropMarks(renderSingleIdCardFrontHtml(s, school))).join("");

    // Swap columns per 2-card row so double-sided duplex printing aligns Front & Back
    const duplexBackSlots: string[] = [];
    for (let r = 0; r < 8; r += 2) {
      const leftCard = batch[r];
      const rightCard = batch[r + 1];
      if (!leftCard && !rightCard) continue;
      duplexBackSlots.push(
        rightCard
          ? wrapWithIdCropMarks(renderSingleIdCardBackHtml(rightCard, school))
          : `<div class="pd-id-crop"><div class="pd-id-card" style="border-color: transparent; background: transparent;"></div></div>`
      );
      duplexBackSlots.push(
        leftCard
          ? wrapWithIdCropMarks(renderSingleIdCardBackHtml(leftCard, school))
          : `<div class="pd-id-crop"><div class="pd-id-card" style="border-color: transparent; background: transparent;"></div></div>`
      );
    }

    pages.push(`
      <div class="pd-page" style="page-break-after: always; break-after: page; padding: 4mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 4mm;">
          CR80 Printable Identity Sheet — Front Side (Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
      <div class="pd-page" style="page-break-after: ${isLastBatch ? "auto" : "always"}; break-after: ${isLastBatch ? "auto" : "page"}; padding: 4mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 4mm;">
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
    extraCss: `@page { size: A4 portrait; margin: 10mm 12mm; }`,
  });
}

/* ==========================================================================
   4B. Teacher & Staff Identity Cards (CR80: 85.6mm × 53.98mm)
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
  const schoolName = school?.name || "Academic Institution";
  const logoUrl = getSafeMediaUrl(school?.logo_url);
  const photoUrl = getSafeMediaUrl(person.photoUrl);
  const yearStr = person.academicYear || options.academicYear || school?.current_academic_year || String(new Date().getFullYear());
  const validUntil = person.validUntil || options.validUntil || `31 Dec ${yearStr}`;
  const empId = person.employeeId || person.id.slice(0, 8).toUpperCase();
  const deptOrSubject = person.department || person.subjectSpecialty || (person.roleType === "staff" ? "Administration" : "Academic Faculty");
  const cardLabel =
    options.cardLabel ||
    (person.roleType === "staff" ? "Staff Identity Card" : "Faculty Identity Card");

  return `
    <div class="pd-id-card">
      <div class="pd-id-stripe"></div>
      <div style="padding: 2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 2mm; border-bottom: 0.4pt solid var(--p-hair); padding-bottom: 1.1mm;">
          ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" alt="Logo" style="width: 7.5mm; height: 7.5mm; object-fit: contain; flex-shrink: 0;" />` : ""}
          <div style="flex: 1; text-align: center; min-width: 0;">
            <h3 style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; color: var(--p-ink); margin: 0; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(schoolName)}
            </h3>
            <div style="font-size: 5.8pt; font-weight: 700; color: var(--p-accent); letter-spacing: 0.45px; text-transform: uppercase;">
              ${escapeHtml(cardLabel)}
            </div>
          </div>
        </div>

        <div style="display: flex; gap: 2.5mm; align-items: flex-start; margin: 1mm 0;">
          <div class="pd-id-photo">
            ${photoUrl ? `<img src="${escapeHtml(photoUrl)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />` : `Photo`}
          </div>

          <div style="flex: 1; min-width: 0; font-family: var(--p-font-sans); font-size: 6.7pt; line-height: 1.32;">
            <div class="pd-section-title" style="font-size: 8.2pt; font-weight: 700; color: var(--p-ink); margin-bottom: 0.5mm; line-height: 1.15; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(person.name)}
            </div>
            <div style="font-size: 6.8pt; font-weight: 600; color: var(--p-accent); margin-bottom: 1mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
              ${escapeHtml(person.designation || (person.roleType === "staff" ? "Staff Member" : "Teacher"))}
            </div>
            <div style="display: grid; grid-template-columns: 15mm 1fr; gap: 0.45mm 1mm;">
              <span style="color: var(--p-ink-3); font-weight: 500;">Emp ID:</span>
              <strong class="pd-mono" style="color: var(--p-ink);">${escapeHtml(empId)}</strong>

              <span style="color: var(--p-ink-3); font-weight: 500;">Dept / Sub:</span>
              <strong style="color: var(--p-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(deptOrSubject)}</strong>

              <span style="color: var(--p-ink-3); font-weight: 500;">Blood Grp:</span>
              <strong class="pd-sans" style="color: var(--p-ink);">${escapeHtml(person.bloodGroup || "—")}</strong>
            </div>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.35pt solid var(--p-hair); padding-top: 1mm;">
          <span class="pd-num" style="font-size: 6pt; color: var(--p-ink-2); font-weight: 600;">Valid: ${escapeHtml(validUntil)}</span>
          <div style="text-align: center;">
            <div style="width: 21mm; border-top: 0.4pt solid var(--p-rule); margin-bottom: 0.4mm;"></div>
            <span style="font-size: 5.8pt; color: var(--p-ink); font-weight: 600;">Principal</span>
          </div>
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
  const schoolName = school?.name || "Academic Institution";
  const schoolAddress = school?.address || "Institution Campus Address";
  const schoolPhone = school?.phone || "";
  const schoolWebsite = school?.website || "";
  const eiin = school?.eiin || "";
  const schoolCode = school?.school_code || "";
  const yearStr = person.academicYear || options.academicYear || school?.current_academic_year || String(new Date().getFullYear());
  const validUntil = person.validUntil || options.validUntil || `31 Dec ${yearStr}`;
  const empId = person.employeeId || person.id;
  const emergencyPhone = person.emergencyPhone || person.phone || schoolPhone || "—";

  const instMeta = [
    eiin ? `EIIN: ${eiin}` : "",
    schoolCode ? `Code: ${schoolCode}` : "",
  ].filter(Boolean).join(" • ");

  return `
    <div class="pd-id-card">
      <div class="pd-id-stripe"></div>
      <div style="padding: 2mm 3mm; height: calc(100% - 1.5mm); display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box;">
        <div style="font-family: var(--p-font-sans); font-size: 6.3pt; line-height: 1.25;">
          <div class="pd-section-title" style="font-weight: 700; text-transform: uppercase; font-size: 6.8pt; color: var(--p-accent); border-bottom: 0.4pt solid var(--p-hair); padding-bottom: 0.6mm; margin-bottom: 1mm;">
            Institution &amp; Emergency Information
          </div>
          <div style="font-weight: 700; color: var(--p-ink); font-size: 6.8pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(schoolName)}
          </div>
          ${instMeta ? `<div class="pd-mono" style="font-size: 5.8pt; color: var(--p-ink-2); margin-bottom: 0.7mm;">${escapeHtml(instMeta)}</div>` : ""}
          <div style="display: grid; grid-template-columns: 18mm 1fr; gap: 0.45mm 1mm; margin-top: 0.6mm;">
            <span style="color: var(--p-ink-3); font-weight: 500;">Emergency Tel:</span>
            <strong class="pd-num" style="color: var(--p-ink);">${escapeHtml(emergencyPhone)}</strong>

            <span style="color: var(--p-ink-3); font-weight: 500;">Valid Through:</span>
            <strong class="pd-num" style="color: var(--p-ink);">${escapeHtml(validUntil)}</strong>

            ${person.email ? `
              <span style="color: var(--p-ink-3); font-weight: 500;">Email:</span>
              <span style="color: var(--p-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(person.email)}</span>
            ` : ""}
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: flex-end; border-top: 0.35pt solid var(--p-hair); padding-top: 1mm; gap: 2mm;">
          <div style="flex: 1; font-size: 5.5pt; color: var(--p-ink-3); line-height: 1.2;">
            <strong style="color: var(--p-ink);">If found, please return to:</strong>
            <div style="color: var(--p-ink-2); font-weight: 600; margin-top: 0.3mm;">
              ${escapeHtml(schoolAddress)}${schoolPhone ? ` • Mobile: ${escapeHtml(schoolPhone)}` : ""}${schoolWebsite ? ` • ${escapeHtml(schoolWebsite)}` : ""}
            </div>
            <div style="margin-top: 1.2mm; display: inline-block; text-align: left;">
              <span style="display: inline-block; width: 22mm; border-top: 0.35pt solid var(--p-rule); padding-top: 0.3mm; font-weight: 600; color: var(--p-ink);">
                ${escapeHtml(school?.principal_name || "Head Teacher / Principal")}
              </span>
            </div>
          </div>
          <div style="flex-shrink: 0;">
            ${renderQrSvg(empId, "Verify ID", { sizeMm: 11.5, hideCodeText: true })}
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
    <div style="display: flex; flex-direction: column; gap: 10mm; align-items: center; justify-content: center; min-height: 85vh; padding: 10mm;">
      <div>
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3mm; text-align: center;">Front Side (CR80: 85.6mm &times; 53.98mm)</div>
        ${frontHtml}
      </div>
      <div>
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8.5pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); margin-bottom: 3mm; text-align: center;">Back Side (CR80: 85.6mm &times; 53.98mm)</div>
        ${backHtml}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Staff_ID_Card_${person.name.replace(/\s+/g, "_")}`,
    body,
    orientation: "portrait",
  });
}

export function generateBulkStaffIdCardsHtml(
  people: StaffIdCardData[],
  school: SchoolInfo | null,
  options?: StaffIdCardOptions
): string {
  if (!people || people.length === 0) return "";

  const pages: string[] = [];
  for (let i = 0; i < people.length; i += 8) {
    const batch = people.slice(i, i + 8);
    const sheetNum = Math.floor(i / 8) + 1;
    const isLastBatch = i + 8 >= people.length;

    const frontCards = batch
      .map((p) => wrapWithIdCropMarks(renderSingleStaffIdCardFrontHtml(p, school, options)))
      .join("");

    // Swap columns per 2-card row so double-sided duplex printing aligns Front & Back
    const duplexBackSlots: string[] = [];
    for (let r = 0; r < 8; r += 2) {
      const leftCard = batch[r];
      const rightCard = batch[r + 1];
      if (!leftCard && !rightCard) continue;
      duplexBackSlots.push(
        rightCard
          ? wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(rightCard, school, options))
          : `<div class="pd-id-crop"><div class="pd-id-card" style="border-color: transparent; background: transparent;"></div></div>`
      );
      duplexBackSlots.push(
        leftCard
          ? wrapWithIdCropMarks(renderSingleStaffIdCardBackHtml(leftCard, school, options))
          : `<div class="pd-id-crop"><div class="pd-id-card" style="border-color: transparent; background: transparent;"></div></div>`
      );
    }

    pages.push(`
      <div class="pd-page" style="page-break-after: always; break-after: page; padding: 4mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 4mm;">
          Faculty &amp; Staff CR80 Identity Sheet — Front Side (Sheet ${sheetNum})
        </div>
        <div class="pd-id-sheet">
          ${frontCards}
        </div>
      </div>
      <div class="pd-page" style="page-break-after: ${isLastBatch ? "auto" : "always"}; break-after: ${isLastBatch ? "auto" : "page"}; padding: 4mm 0;">
        <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 8pt; font-weight: 700; text-transform: uppercase; color: var(--p-ink-3); text-align: center; margin-bottom: 4mm;">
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
    extraCss: `@page { size: A4 portrait; margin: 10mm 12mm; }`,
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
  const watermarkHtml = renderWatermark(school);

  const body = `
    <div style="padding: 0 3mm; position: relative;">
      ${watermarkHtml}
      <div class="pd-doc-content">
      ${headerHtml}

      <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 3mm;">
        <div style="flex: 1;">
          <h2 class="pd-doc-title" style="font-size: 12.5pt; text-align: left;">APPLICATION FOR ADMISSION</h2>
          <div style="font-family: var(--p-font-sans); font-size: 8.5pt; color: var(--p-ink-2); margin-top: 1mm;">
            Academic Session: <strong>${new Date().getFullYear()}</strong> • Please write in English BLOCK LETTERS clearly.
          </div>
          <div style="display: flex; gap: 4mm; margin-top: 2.5mm; font-family: var(--p-font-sans); font-size: 8.5pt;">
            <div><span>Form No:</span> <strong class="pd-mono">${escapeHtml(formNo)}</strong></div>
            <div><span>Date:</span> <strong>${escapeHtml(dateStr)}</strong></div>
            <div><span>Admission to Class:</span> <strong style="color: var(--p-accent);">${escapeHtml(data?.seekingClass || "__________")}</strong></div>
          </div>
        </div>

        <div style="width: 32mm; height: 38mm; border: 0.5pt solid var(--p-hair); background: var(--p-fill); display: flex; align-items: center; justify-content: center; text-align: center; font-size: 7.5pt; color: var(--p-ink-3); padding: 2mm; flex-shrink: 0;">
          ${(() => {
            const safePhoto = getSafeMediaUrl(data?.photoUrl);
            return safePhoto
              ? `<img src="${escapeHtml(safePhoto)}" alt="Photo" style="width:100%;height:100%;object-fit:cover;" />`
              : `Affix Passport Size Photograph Here`;
          })()}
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
          <div class="pd-form-field-line pd-num">${escapeHtml(data?.dateOfBirth || "")}</div>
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
          <span class="pd-form-field-label">Previous School / Institution Attended</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousSchool || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">Last Class Passed</span>
          <div class="pd-form-field-line">${escapeHtml(data?.previousClass || "")}</div>
        </div>
        <div class="pd-form-field">
          <span class="pd-form-field-label">GPA / Marks</span>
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
        { title: "Head Teacher / Principal", name: school?.principal_name || undefined, showSealCircle: true },
      ])}

      ${renderDocFooter({
        docNo: `Admission Application Form #${formNo}`,
        website: school?.website || "Official Institutional Admission Office",
      })}
      </div>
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
    `MERIT-${new Date().getFullYear()}-${(data.roll || "01").padStart(4, "0")}`;
  const dateStr = data.date || new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
  const yearStr = data.academicYear || String(new Date().getFullYear());

  const qrHtml = renderQrSvg(serialNo, "Scan to Verify Award", { sizeMm: 16 });
  const watermarkHtml = renderWatermark(school);

  const body = `
    <div class="pd-cert-frame">
      <div class="pd-cert-inner-frame">
        ${watermarkHtml}
        <div class="pd-doc-content">
          ${renderFullHeader(school)}
        </div>

        <div class="pd-doc-content" style="margin: 5mm 0;">
          <h2 class="pd-doc-title" style="font-size: 15pt; margin: 0 0 4mm 0;">
            ${escapeHtml(data.title || "Certificate of Merit & Excellence")}
          </h2>

          <p style="font-family: var(--p-font-sans); font-size: 12pt; color: var(--p-ink-2); margin-bottom: 3mm;">
            This certificate of distinction is proudly conferred upon
          </p>

          <div class="pd-section-title" style="font-family: var(--p-font-sans); font-size: 17pt; font-weight: 700; color: var(--p-ink); margin-bottom: 2mm; letter-spacing: 0.4px;">
            ${escapeHtml(data.studentName)}
          </div>

          <div style="font-family: var(--p-font-sans); font-size: 11pt; font-weight: 600; color: var(--p-ink-2); margin-bottom: 5mm;">
            Class ${escapeHtml(data.className)}${data.sectionName ? ` • Section ${escapeHtml(data.sectionName)}` : ""}${data.roll ? ` • Roll No. ${escapeHtml(data.roll)}` : ""}
            ${data.studentId ? ` • Student ID: ${escapeHtml(data.studentId)}` : ""}
          </div>

          <p style="font-family: var(--p-font-sans); font-size: 11.5pt; color: var(--p-ink); max-width: 190mm; margin: 0 auto; line-height: 1.65;">
            ${escapeHtml(data.achievement || "In recognition of outstanding academic performance, exemplary dedication, and commendable conduct during the academic session.")}
          </p>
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
              <div class="pd-sig-space" style="height: 16mm;">
                <div class="pd-seal-circle" style="width: 13mm; height: 13mm; font-size: 5.5pt;"><span>Official<br/>Seal</span></div>
              </div>
              <div class="pd-sig-line">
                <div class="pd-sig-title">Head Teacher / Principal</div>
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
  const titleHtml = renderDocTitle("CLASS ROSTER & STUDENT REGISTER", `Class: ${className || "All Classes"}${sectionName ? ` • Section: ${sectionName}` : ""} • Academic Session: ${yearStr} • Total Students: ${studentsList.length}`);

  const rows = studentsList.map((s, idx) => `
    <tr>
      <td class="pd-text-center pd-num" style="width: 16mm; white-space: nowrap; font-weight: 600; color: var(--p-accent);">${escapeHtml(s.roll || String(idx + 1))}</td>
      <td style="font-weight: 600; color: var(--p-ink);">${escapeHtml(s.name)}</td>
      <td class="pd-mono" style="width: 28mm; white-space: nowrap;">${escapeHtml(s.student_id || s.roll || "—")}</td>
      <td style="width: 18mm;">${escapeHtml(s.gender || "—")}</td>
      <td class="pd-num" style="width: 28mm; white-space: nowrap;">${escapeHtml(s.phone || "—")}</td>
      <td>${escapeHtml(s.father_name || s.guardian_name || "—")}</td>
      <td style="width: 22mm;">${escapeHtml(s.group_name && s.group_name !== "None" ? s.group_name : "General")}</td>
    </tr>
  `).join("");

  const body = `
    <div style="padding: 2mm 3mm; position: relative;">
      ${renderWatermark(school)}
      <div class="pd-doc-content">
      ${headerHtml}
      ${titleHtml}

      <table class="pd-table" style="margin-top: 3mm; margin-bottom: 5mm;">
        <thead>
          <tr>
            <th class="pd-text-center" style="width: 16mm;">Roll</th>
            <th>Student Name</th>
            <th style="width: 28mm;">Student ID</th>
            <th style="width: 18mm;">Gender</th>
            <th style="width: 28mm;">Contact Phone</th>
            <th>Parent / Guardian</th>
            <th style="width: 22mm;">Stream</th>
          </tr>
        </thead>
        <tbody>
          ${rows.length > 0 ? rows : `<tr><td colspan="7" class="pd-text-center" style="padding: 6mm; color: var(--p-ink-3);">No student records found.</td></tr>`}
        </tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="6" style="font-weight: 700; text-align: right;">Total Enrolled Candidates:</td>
            <td class="pd-num" style="font-weight: 700; font-size: 10pt;">${students.length}</td>
          </tr>
        </tfoot>
      </table>

      ${renderSignatureBlocks([
        { title: "Prepared By", designation: "Office Administrator" },
        { title: "Verified By", designation: "Class Teacher" },
        { title: "Head Teacher / Principal", name: school?.principal_name || undefined, showSealCircle: true },
      ])}

      ${renderDocFooter({
        docNo: `Class Roster — Class ${className}${sectionName ? ` (${sectionName})` : ""}`,
        website: school?.website || "Official Institutional Academic Record",
      })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Student_Roster_Class_${className}`,
    body,
    orientation: "portrait",
  });
}

// ---------------------------------------------------------------------------
// 8. MARKSHEET / ACADEMIC TRANSCRIPT (SINGLE & BULK A4 PORTRAIT)
// ---------------------------------------------------------------------------

export interface MarksheetSubjectRow {
  subjectName: string;
  subjectCode?: string | null;
  fullMarks: number;
  passMarks: number;
  obtainedMarks: number;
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
  mctLabel?: string | null;
  semesterLabel?: string | null;
  totalObtained: number;
  totalFullMarks: number;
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
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(decimals);
}

export function renderSingleMarksheetBodyHtml(
  school: SchoolInfo | null,
  data: MarksheetPrintData
): string {
  const scale =
    data.gradingScale && data.gradingScale.length > 0
      ? [...data.gradingScale].sort((a, b) => b.minPercentage - a.minPercentage)
      : DEFAULT_MARKSHEET_GRADING_SCALE;

  const hasHighest = data.subjects.some(
    (s) => s.highestMarks !== null && s.highestMarks !== undefined
  );
  const showMct = Boolean(data.hasMct);
  const compactMode = data.subjects.length > 10 || Boolean(data.isFinal && data.semesterBreakdown?.length);
  const safePhotoUrl = getSafeMediaUrl(data.photoUrl);

  const issueDateFormatted =
    data.issueDate ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

  const sessionText =
    data.sessionYear ||
    school?.current_academic_year ||
    String(new Date().getFullYear());

  const statusText = (
    data.resultStatus || (data.isPassed ? "PASSED" : "FAILED")
  ).toUpperCase();

  const verificationCode =
    data.verificationCode ||
    `${data.serialNo || "TR"}-${data.rollNumber || "0"}-${sessionText}`;

  const meritText =
    data.meritPosition && data.meritPosition > 0
      ? data.totalStudentsInClass
        ? `${formatOrdinalRank(data.meritPosition)} of ${data.totalStudentsInClass}`
        : formatOrdinalRank(data.meritPosition)
      : "—";

  const subjectRowsHtml = data.subjects
    .map((sub, idx) => {
      const rowStyle = compactMode
        ? "font-size: 8pt; padding: 1.2mm 1.8mm;"
        : "font-size: 8.5pt; padding: 1.6mm 2.2mm;";

      const pairedCellHtml =
        sub.pairedRowSpan && sub.pairedRowSpan > 0
          ? `
            <td rowspan="${sub.pairedRowSpan}" class="pd-text-center pd-num" style="${rowStyle} vertical-align: middle; font-weight: 700; background: var(--p-fill);">
              ${formatPrintNum(sub.pairedCombinedObtained)} / ${formatPrintNum(sub.pairedCombinedFullMarks, 0)}
            </td>
            <td rowspan="${sub.pairedRowSpan}" class="pd-text-center pd-num" style="${rowStyle} vertical-align: middle; font-weight: 700; ${
              sub.pairedCombinedPassed === false ? "color: #991b1b;" : "color: var(--p-ink);"
            }">
              ${escapeHtml(sub.pairedCombinedGrade || sub.grade)}
            </td>
            <td rowspan="${sub.pairedRowSpan}" class="pd-text-center pd-num" style="${rowStyle} vertical-align: middle; font-weight: 500;">
              ${Number(sub.pairedCombinedGradePoint ?? sub.gradePoint).toFixed(2)}
            </td>
          `
          : sub.isPaired
          ? ""
          : `
            <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 700; ${
              !sub.isPassed ? "color: #991b1b;" : "color: var(--p-ink);"
            }">
              ${escapeHtml(sub.grade)}
            </td>
            <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 500;">
              ${Number(sub.gradePoint).toFixed(2)}
            </td>
          `;

      const hasAnyPaired = data.subjects.some((s) => s.isPaired);
      const nonPairedCombinedSpacer =
        hasAnyPaired && !sub.isPaired
          ? `<td class="pd-text-center pd-num" style="${rowStyle} color: var(--p-ink-3);">—</td>`
          : "";

      const mctCells = showMct
        ? `
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400;">
            ${sub.mctObtained !== null && sub.mctObtained !== undefined ? formatPrintNum(sub.mctObtained) : "—"}
          </td>
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400;">
            ${sub.semesterObtained !== null && sub.semesterObtained !== undefined ? formatPrintNum(sub.semesterObtained) : "—"}
          </td>
        `
        : "";

      const highestCell = hasHighest
        ? `<td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400; color: var(--p-ink-2);">${formatPrintNum(sub.highestMarks)}</td>`
        : "";

      return `
        <tr>
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400; color: var(--p-ink-3); width: 7mm;">${idx + 1}</td>
          <td style="${rowStyle}">
            <div style="font-weight: 600; color: var(--p-ink);">
              ${escapeHtml(sub.subjectName)}
              ${sub.isOptional ? `<span style="font-size: 7pt; color: var(--p-ink-2); font-weight: 400;"> (4th / Optional)</span>` : ""}
            </div>
            ${sub.subjectCode ? `<div class="pd-mono" style="font-size: 7pt; font-weight: 400; color: var(--p-ink-3);">Code: ${escapeHtml(sub.subjectCode)}</div>` : ""}
          </td>
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400;">${formatPrintNum(sub.fullMarks, 0)}</td>
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 400; color: var(--p-ink-3);">${formatPrintNum(sub.passMarks, 0)}</td>
          ${mctCells}
          <td class="pd-text-center pd-num" style="${rowStyle} font-weight: 700; ${
            !sub.isPassed ? "color: #991b1b; background: #fef2f2;" : "color: var(--p-ink);"
          }">
            ${formatPrintNum(sub.obtainedMarks)}
          </td>
          ${highestCell}
          ${nonPairedCombinedSpacer}
          ${pairedCellHtml}
        </tr>
      `;
    })
    .join("");

  const hasAnyPaired = data.subjects.some((s) => s.isPaired);

  const semesterBreakdownHtml =
    data.isFinal && data.semesterBreakdown && data.semesterBreakdown.length > 0
      ? `
        <div style="margin-top: 3mm; border: 0.5pt solid var(--p-hair); background: var(--p-fill); padding: 2mm 2.5mm;">
          <div class="pd-section-title" style="font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--p-ink); margin-bottom: 1.5mm;">
            Cumulative Term Performance Breakdown
          </div>
          <table class="pd-table" style="margin: 0; font-size: 7.5pt;">
            <thead>
              <tr>
                <th>Terminal Assessment</th>
                <th class="pd-text-center">Weightage</th>
                <th class="pd-text-center">Obtained / Full</th>
                <th class="pd-text-center">Term GPA</th>
                <th class="pd-text-center">Weighted Score</th>
              </tr>
            </thead>
            <tbody>
              ${data.semesterBreakdown
                .map(
                  (sem) => `
                  <tr>
                    <td style="font-weight: 600;">${escapeHtml(sem.examName)}</td>
                    <td class="pd-text-center pd-num" style="font-weight: 400;">${sem.weightPercentage}%</td>
                    <td class="pd-text-center pd-num" style="font-weight: 400;">${formatPrintNum(sem.obtainedMarks)} / ${formatPrintNum(sem.fullMarks, 0)}</td>
                    <td class="pd-text-center pd-num" style="font-weight: 600;">${sem.gpa.toFixed(2)}</td>
                    <td class="pd-text-center pd-num" style="font-weight: 400;">${sem.weightedScore !== undefined ? formatPrintNum(sem.weightedScore) : "—"}</td>
                  </tr>
                `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      : "";

  const gradingScaleHtml = scale
    .map(
      (g) => `
      <tr>
        <td class="pd-text-center pd-num" style="font-weight: 600; padding: 0.6mm 1.5mm;">${escapeHtml(g.grade)}</td>
        <td class="pd-text-center pd-num" style="font-weight: 400; padding: 0.6mm 1.5mm;">${g.minPercentage}% – ${g.maxPercentage}%</td>
        <td class="pd-text-center pd-num" style="font-weight: 500; padding: 0.6mm 1.5mm;">${Number(g.gradePoint).toFixed(2)}</td>
      </tr>
    `
    )
    .join("");

  const thStyle = compactMode
    ? "font-size: 7.2pt; padding: 1.4mm 1.6mm;"
    : "font-size: 7.5pt; padding: 1.8mm 2mm;";

  return `
    <div style="position: relative; border: 0.75pt solid var(--p-rule); padding: 4.5mm 5mm; background: var(--p-paper);">
      ${renderWatermark(school)}

      <div class="pd-doc-content">
        ${renderFullHeader(school)}
        ${renderDocTitle(
          data.isFinal ? "ANNUAL ACADEMIC TRANSCRIPT" : "OFFICIAL ACADEMIC MARKSHEET",
          `${data.examName} • Academic Session ${sessionText}`
        )}

        <!-- Student Particulars & Grading Key Header Band -->
        <div style="display: flex; gap: 3mm; align-items: stretch; margin-bottom: 3mm;">
          <div style="flex: 1; border: 0.5pt solid var(--p-hair); background: var(--p-fill); padding: 2mm 2.8mm;">
            <table style="width: 100%; border-collapse: collapse; font-size: 8.5pt; line-height: 1.4;">
              <tbody>
                <tr>
                  <td style="width: 22%; color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Student Name</td>
                  <td style="width: 34%; font-weight: 600; color: var(--p-ink); padding: 0.6mm 1mm;">: ${escapeHtml(data.studentName)}</td>
                  <td style="width: 19%; color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Roll Number</td>
                  <td class="pd-num" style="width: 25%; font-weight: 600; color: var(--p-ink); padding: 0.6mm 0;">: ${escapeHtml(String(data.rollNumber ?? "—"))}</td>
                </tr>
                <tr>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Class &amp; Section</td>
                  <td style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 1mm;">: ${escapeHtml(data.className)}${data.sectionName ? ` (${escapeHtml(data.sectionName)})` : ""}</td>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Student ID</td>
                  <td class="pd-mono" style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 0;">: ${escapeHtml(data.studentId || "—")}</td>
                </tr>
                <tr>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Father's Name</td>
                  <td style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 1mm;">: ${escapeHtml(data.fatherName || "—")}</td>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Group / Shift</td>
                  <td style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 0;">: ${escapeHtml([data.groupName, data.shiftName].filter(Boolean).join(" / ") || "General")}</td>
                </tr>
                <tr>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">Mother's Name</td>
                  <td style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 1mm;">: ${escapeHtml(data.motherName || "—")}</td>
                  <td style="color: var(--p-ink-2); font-weight: 500; padding: 0.6mm 0;">${data.registrationNumber ? "Reg. Number" : "Issue Date"}</td>
                  <td class="${data.registrationNumber ? "pd-mono" : "pd-num"}" style="font-weight: 600; color: var(--p-ink); padding: 0.6mm 0;">: ${escapeHtml(data.registrationNumber || issueDateFormatted)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          ${
            safePhotoUrl
              ? `
            <div style="width: 22mm; border: 0.5pt solid var(--p-hair); padding: 1mm; background: var(--p-paper); display: flex; align-items: center; justify-content: center;">
              <img src="${escapeHtml(safePhotoUrl)}" alt="Student" style="width: 20mm; height: 24mm; object-fit: cover; display: block;" />
            </div>
          `
              : `
            <div style="width: 44mm; border: 0.5pt solid var(--p-hair); background: var(--p-paper);">
              <table style="width: 100%; border-collapse: collapse; font-size: 6.7pt; line-height: 1.2;">
                <thead>
                  <tr style="background: var(--p-fill); border-bottom: 0.5pt solid var(--p-hair);">
                    <th style="padding: 0.7mm 1mm; font-weight: 700;">Grade</th>
                    <th style="padding: 0.7mm 1mm; font-weight: 700;">Interval</th>
                    <th style="padding: 0.7mm 1mm; font-weight: 700;">GP</th>
                  </tr>
                </thead>
                <tbody>
                  ${gradingScaleHtml}
                </tbody>
              </table>
            </div>
          `
          }
        </div>

        <!-- Subject-wise Marks Table -->
        <table class="pd-table" style="width: 100%; margin: 0;">
          <thead>
            <tr>
              <th class="pd-text-center" style="${thStyle}">#</th>
              <th style="${thStyle} text-align: left;">Subject Name</th>
              <th class="pd-text-center" style="${thStyle}">Full Marks</th>
              <th class="pd-text-center" style="${thStyle}">Pass Marks</th>
              ${
                showMct
                  ? `
                <th class="pd-text-center" style="${thStyle}">${escapeHtml(data.mctLabel || "MCT")}</th>
                <th class="pd-text-center" style="${thStyle}">${escapeHtml(data.semesterLabel || "Semester")}</th>
              `
                  : ""
              }
              <th class="pd-text-center" style="${thStyle}">Obtained</th>
              ${hasHighest ? `<th class="pd-text-center" style="${thStyle}">Highest</th>` : ""}
              ${hasAnyPaired ? `<th class="pd-text-center" style="${thStyle}">Combined</th>` : ""}
              <th class="pd-text-center" style="${thStyle}">Grade</th>
              <th class="pd-text-center" style="${thStyle}">GP</th>
            </tr>
          </thead>
          <tbody>
            ${subjectRowsHtml}
          </tbody>
          <tfoot>
            <tr class="pd-total-row">
              <td colspan="2" style="${thStyle} text-align: right; text-transform: uppercase; letter-spacing: 0.04em;">
                Grand Total &amp; Academic Standing
              </td>
              <td class="pd-text-center pd-num" style="${thStyle}">${formatPrintNum(data.totalFullMarks, 0)}</td>
              <td class="pd-text-center pd-num" style="${thStyle}">—</td>
              ${showMct ? `<td colspan="2" class="pd-text-center" style="${thStyle}">—</td>` : ""}
              <td class="pd-text-center pd-num" style="${thStyle} font-size: 9pt; color: var(--p-ink);">${formatPrintNum(data.totalObtained)}</td>
              ${hasHighest ? `<td class="pd-text-center" style="${thStyle}">—</td>` : ""}
              ${hasAnyPaired ? `<td class="pd-text-center" style="${thStyle}">—</td>` : ""}
              <td class="pd-text-center pd-num" style="${thStyle} font-size: 9pt;">${escapeHtml(data.overallGrade)}</td>
              <td class="pd-text-center pd-num" style="${thStyle} font-size: 9pt;">${data.gpa.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        <!-- Executive Summary Metric Strip -->
        <div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 2mm; margin-top: 3mm;">
          <div style="border: 0.5pt solid var(--p-hair); padding: 1.5mm 2mm; text-align: center; background: var(--p-fill);">
            <div style="font-size: 7pt; text-transform: uppercase; color: var(--p-ink-2); font-weight: 500;">Total Marks</div>
            <div class="pd-num" style="font-size: 9.5pt; font-weight: 700; color: var(--p-ink);">${formatPrintNum(data.totalObtained)} / ${formatPrintNum(data.totalFullMarks, 0)}</div>
          </div>
          <div style="border: 0.5pt solid var(--p-hair); padding: 1.5mm 2mm; text-align: center; background: var(--p-fill);">
            <div style="font-size: 7pt; text-transform: uppercase; color: var(--p-ink-2); font-weight: 500;">GPA Earned</div>
            <div class="pd-num" style="font-size: 9.5pt; font-weight: 700; color: var(--p-accent);">${data.gpa.toFixed(2)}</div>
          </div>
          <div style="border: 0.5pt solid var(--p-hair); padding: 1.5mm 2mm; text-align: center; background: var(--p-fill);">
            <div style="font-size: 7pt; text-transform: uppercase; color: var(--p-ink-2); font-weight: 500;">Letter Grade</div>
            <div class="pd-num" style="font-size: 9.5pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(data.overallGrade)} (${data.percentage.toFixed(1)}%)</div>
          </div>
          <div style="border: 0.5pt solid var(--p-hair); padding: 1.5mm 2mm; text-align: center; background: var(--p-fill);">
            <div style="font-size: 7pt; text-transform: uppercase; color: var(--p-ink-2); font-weight: 500;">Merit Position</div>
            <div class="pd-num" style="font-size: 9pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(meritText)}</div>
          </div>
          <div style="border: 0.75pt solid ${data.isPassed ? "#166534" : "#991b1b"}; padding: 1.5mm 2mm; text-align: center; background: ${data.isPassed ? "#f0fdf4" : "#fef2f2"};">
            <div style="font-size: 7pt; text-transform: uppercase; color: ${data.isPassed ? "#166534" : "#991b1b"}; font-weight: 500;">Result Status</div>
            <div style="font-size: 9.5pt; font-weight: 700; letter-spacing: 0.06em; color: ${data.isPassed ? "#166534" : "#991b1b"};">${escapeHtml(statusText)}</div>
          </div>
        </div>

        ${semesterBreakdownHtml}

        <!-- Grading Reference (when photo is used) & QR Verification -->
        <div style="display: flex; gap: 3mm; align-items: stretch; justify-content: flex-end; margin-top: 3mm;">
          ${
            safePhotoUrl
              ? `
            <div style="width: 46mm; border: 0.5pt solid var(--p-hair); background: var(--p-paper);">
              <table style="width: 100%; border-collapse: collapse; font-size: 6.4pt; line-height: 1.15;">
                <thead>
                  <tr style="background: var(--p-fill); border-bottom: 0.5pt solid var(--p-hair);">
                    <th style="padding: 0.5mm 0.8mm; font-weight: 700;">Grade</th>
                    <th style="padding: 0.5mm 0.8mm; font-weight: 700;">Marks</th>
                    <th style="padding: 0.5mm 0.8mm; font-weight: 700;">GP</th>
                  </tr>
                </thead>
                <tbody>${gradingScaleHtml}</tbody>
              </table>
            </div>
          `
              : ""
          }
          <div style="display: flex; align-items: center; justify-content: center;">
            ${renderQrSvg(verificationCode, "Verify Transcript", { sizeMm: 14 })}
          </div>
        </div>

        <!-- Official Signatures -->
        <div style="margin-top: 5mm;">
          ${renderSignatureBlocks([
            {
              title: "Class Teacher",
              name: data.classTeacherName || undefined,
            },
            { title: "Controller of Examinations" },
            {
              title: "Head Teacher / Principal",
              name: school?.principal_name || undefined,
              showSealCircle: true,
            },
          ])}
        </div>

        ${renderDocFooter({
          docNo: `Transcript ID: ${verificationCode}`,
          website: school?.website || "Official Institutional Academic Transcript",
        })}
      </div>
    </div>
  `;
}

export function generateMarksheetHtml(
  school: SchoolInfo | null,
  data: MarksheetPrintData
): string {
  const body = renderSingleMarksheetBodyHtml(school, data);
  return wrapInPrintHtml({
    title: `Marksheet_${data.studentName.replace(/\s+/g, "_")}_${data.examName.replace(/\s+/g, "_")}`,
    body,
    orientation: "portrait",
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
        <div style="page-break-after: ${isLast ? "auto" : "always"}; break-after: ${isLast ? "auto" : "page"};">
          ${renderSingleMarksheetBodyHtml(school, item)}
        </div>
      `;
    })
    .join("");

  return wrapInPrintHtml({
    title: options.title || "Bulk_Academic_Marksheets",
    body,
    orientation: "portrait",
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
  totalFullMarks: number;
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
  const dateText =
    data.generatedDate ||
    new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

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
            <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: ${
              failed ? "700" : "400"
            }; ${
              failed ? "color: #991b1b; text-decoration: underline; background: #fef2f2;" : "color: var(--p-ink);"
            }">
              ${val}${sc.grade ? `<div style="font-size: 5.8pt; font-weight: 400; color: var(--p-ink-3);">${escapeHtml(sc.grade)}</div>` : ""}
            </td>
          `;
        })
        .join("");

      const isTopThree = row.isPassed && row.meritPosition && row.meritPosition <= 3;

      return `
        <tr style="break-inside: avoid; page-break-inside: avoid; ${isTopThree ? "background: var(--p-fill);" : ""}">
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 600;">
            ${escapeHtml(String(row.rollNumber ?? idx + 1))}
          </td>
          <td style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 600; color: var(--p-ink); white-space: nowrap; max-width: 36mm; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(row.studentName)}
            ${row.studentId ? `<div class="pd-mono" style="font-size: 6pt; color: var(--p-ink-3); font-weight: 400;">${escapeHtml(row.studentId)}</div>` : ""}
          </td>
          ${subjectCells}
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 700; background: var(--p-fill);">
            ${formatPrintNum(row.totalObtained)}
          </td>
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 400;">
            ${row.percentage.toFixed(1)}%
          </td>
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 700;">
            ${row.gpa.toFixed(2)}
          </td>
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 700;">
            ${escapeHtml(row.overallGrade)}
          </td>
          <td class="pd-text-center pd-num" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 600;">
            ${row.meritPosition ? formatOrdinalRank(row.meritPosition) : "—"}
          </td>
          <td class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize}; font-weight: 700; color: ${
            row.isPassed ? "#166534" : "#991b1b"
          };">
            ${row.isPassed ? "PASS" : "FAIL"}
          </td>
        </tr>
      `;
    })
    .join("");

  const body = `
    <div style="position: relative;">
      ${renderWatermark(school)}
      <div class="pd-doc-content">
        ${renderCompactHeader(school)}
        ${renderDocTitle(
          "OFFICIAL EXAMINATION TABULATION SHEET",
          `${data.examName} — Class ${data.className}${data.sectionName ? ` (${data.sectionName})` : ""} • Session ${sessionText}`
        )}

        <div class="pd-meta-row" style="margin-bottom: 2.5mm; font-size: 8.5pt;">
          <div>
            <strong>Candidates:</strong> <span class="pd-num">${totalCandidates}</span> &nbsp;|&nbsp;
            <strong style="color: #166534;">Passed:</strong> <span class="pd-num">${passedCount}</span> &nbsp;|&nbsp;
            <strong style="color: #991b1b;">Failed:</strong> <span class="pd-num">${failedCount}</span> &nbsp;|&nbsp;
            <strong>Pass Rate:</strong> <span class="pd-num">${passRate.toFixed(1)}%</span>
            ${
              data.summary?.highestTotal !== null && data.summary?.highestTotal !== undefined
                ? `&nbsp;|&nbsp; <strong>Class Highest:</strong> <span class="pd-num">${formatPrintNum(data.summary.highestTotal)}</span>`
                : ""
            }
          </div>
          <div class="pd-num"><strong>Prepared:</strong> ${escapeHtml(dateText)}</div>
        </div>

        <table class="pd-table" style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize}; width: 9mm;">Roll</th>
              <th style="padding: ${cellPad}; font-size: ${fontSize}; text-align: left;">Student Name</th>
              ${subjectHeadersHtml}
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Total</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">%</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">GPA</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Grade</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Rank</th>
              <th class="pd-text-center" style="padding: ${cellPad}; font-size: ${fontSize};">Result</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <!-- Compact Grading Scale Reference Strip -->
        <div style="border: 0.5pt solid var(--p-hair); background: var(--p-fill); padding: 1.4mm 2.8mm; margin-top: 2mm; margin-bottom: 2mm; font-size: 7pt; color: var(--p-ink-2); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2mm; break-inside: avoid; page-break-inside: avoid;">
          <span style="font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink);">Grading Scale:</span>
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
            { title: "Prepared & Verified By", designation: "Tabulator" },
            { title: "Controller of Examinations" },
            {
              title: "Head Teacher / Principal",
              name: school?.principal_name || undefined,
              showSealCircle: true,
            },
          ])}
        </div>

        ${renderDocFooter({
          docNo: `Tabulation — ${data.examName} (${data.className})`,
          website: school?.website || "Official Institutional Tabulation Register",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Tabulation_Sheet_${data.className.replace(/\s+/g, "_")}_${data.examName.replace(/\s+/g, "_")}`,
    body,
    orientation: "landscape",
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
  const refNo =
    data.memoNo ||
    (data.referenceId ? `REF/${new Date().getFullYear()}/${data.referenceId.slice(0, 8).toUpperCase()}` : `MEMO/${new Date().getFullYear()}`);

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

  const bodyParagraphsHtml =
    paragraphs.length > 0
      ? paragraphs
          .map(
            (para) =>
              `<p style="margin: 0 0 4mm 0; text-align: justify; line-height: 1.72; font-size: 10.5pt; color: var(--p-ink);">${escapeHtml(para).replace(/\r?\n/g, "<br/>")}</p>`
          )
          .join("")
      : `<p style="margin: 0 0 4mm 0; line-height: 1.72; font-size: 10.5pt; color: var(--p-ink);">—</p>`;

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
      ${renderWatermark(school)}

      <div class="pd-doc-content">
        ${renderFullHeader(school)}

        ${renderDocTitle(
          "OFFICIAL NOTICE",
          data.category ? `${data.category} Circular` : "Official Institutional Circular"
        )}

        ${renderMetaRow({
          serialNo: refNo,
          date: dateText,
          rightExtra:
            data.category || data.priority
              ? `<span style="margin-left: 3mm; border: 0.5pt solid var(--p-hair); padding: 0.3mm 2mm; font-size: 7.5pt; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; background: var(--p-fill); color: var(--p-ink);">${escapeHtml([data.category, data.priority].filter(Boolean).join(" • "))}</span>`
              : "",
        })}

        <div class="pd-section-title" style="font-size: 11pt; font-weight: 700; color: var(--p-ink); border-bottom: 0.5pt solid var(--p-hair); padding-bottom: 2mm; margin-bottom: 4mm;">
          Subject: ${escapeHtml(data.title)}
        </div>

        ${
          hasExtraMeta
            ? `
          <div style="border: 0.5pt solid var(--p-hair); background: var(--p-fill); padding: 2.5mm 3.5mm; margin-bottom: 5mm; font-size: 8.8pt; display: flex; flex-wrap: wrap; gap: 5mm; color: var(--p-ink-2);">
            ${data.targetAudience ? `<div><span style="font-weight: 500;">Audience:</span> <strong style="font-weight: 600; color: var(--p-ink);">${escapeHtml(data.targetAudience)}</strong></div>` : ""}
            ${data.effectiveDate ? `<div><span style="font-weight: 500;">Effective Date:</span> <strong style="font-weight: 600; color: var(--p-ink);">${escapeHtml(data.effectiveDate)}</strong></div>` : ""}
            ${data.venue ? `<div><span style="font-weight: 500;">Venue / Location:</span> <strong style="font-weight: 600; color: var(--p-ink);">${escapeHtml(data.venue)}</strong></div>` : ""}
          </div>
        `
            : ""
        }

        <!-- Formal Body Content (flows cleanly across pages without clipped box borders) -->
        <div style="margin-top: 2mm; font-weight: 400; color: var(--p-ink);">
          ${bodyParagraphsHtml}
        </div>
      </div>

      <!-- Official Distribution & Signatory Footer -->
      <div class="pd-doc-content pd-notice-footer-block">
        <div style="display: flex; justify-content: space-between; align-items: flex-end; gap: 8mm;">
          <div style="flex: 1;">
            <div style="font-size: 8.5pt; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-bottom: 1.5mm;">
              Copy Forwarded For Necessary Action:
            </div>
            <ol style="margin: 0; padding-left: 4.5mm; font-size: 8.5pt; font-weight: 400; line-height: 1.45; color: var(--p-ink-2);">
              ${ccList.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
            </ol>
            <div style="margin-top: 3.5mm;">
              ${renderQrSvg(refNo, "Verify Notice", { sizeMm: 14 })}
            </div>
          </div>

          <div style="flex-shrink: 0;">
            ${renderSignatureBlocks(
              [
                {
                  title: data.issuerDesignation || "Head Teacher / Principal",
                  name: data.issuedBy || school?.principal_name || undefined,
                  showSealCircle: true,
                },
              ],
              { justify: "flex-end" }
            )}
          </div>
        </div>

        ${renderDocFooter({
          docNo: refNo,
          website: school?.website || "Official Institutional Circular",
        })}
      </div>
    </div>
  `;

  return wrapInPrintHtml({
    title: `Official_Notice_${refNo.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
    body,
    orientation: "portrait",
  });
}


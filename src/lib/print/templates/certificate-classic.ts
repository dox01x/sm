/**
 * Institutional Certificate Print Engine (Multi-Variant Authentic Designs)
 * - MERIT: Classic Baroque Ornate Award Certificate (A4 Landscape)
 * - TC: Official Institutional Transfer Certificate with numbered particulars table (A4 Portrait)
 * - TESTIMONIAL / CHARACTER: Classical Academic Attestation with fleur-de-lis dividers & crimson wax seal (A4 Landscape)
 * - MIGRATION / CLEARANCE: Official Administrative Record with structured student/clearance table (A4 Landscape)
 * All variants feature a subtle guilloche silk wave background pattern, prominent institution masthead,
 * zero placeholder monogram circles, and QR-verifiable serial numbers.
 */

import { escapeHtml, sanitizeLogoUrl } from "@/lib/utils";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import { renderQrSvg } from "../core";
import { dateInWords } from "../currency-to-words";

export type ClassicCertificateType =
  | "MERIT"
  | "TESTIMONIAL"
  | "CHARACTER"
  | "MIGRATION"
  | "TC"
  | "CLEARANCE";

export interface ClassicCertificateData {
  serialNumber: string;
  certificateType: ClassicCertificateType;
  issuedDate: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
  student: {
    name: string;
    studentId?: string | null;
    gender?: string | null;
    fatherName?: string | null;
    motherName?: string | null;
    dateOfBirth?: string | null;
    address?: string | null;
    roll?: string | null;
    className?: string | null;
    sectionName?: string | null;
    academicYear?: string | null;
  };
  institution: {
    name?: string | null;
    address?: string | null;
    establishedYear?: string | number | null;
    principalName?: string | null;
    logoUrl?: string | null;
    eiin?: string | null;
  };
  details?: {
    categoryTitle?: string | null;
    confirmationLine?: string | null;
    highlightTitle?: string | null;
    bodyText?: string | null;
    badgeLine1?: string | null;
    badgeLine2?: string | null;
    examName?: string | null;
    meritPosition?: number | null;
    gpa?: number | null;
    grade?: string | null;
    conduct?: string | null;
    reasonForLeaving?: string | null;
    duesCleared?: boolean;
    leftSignatoryName?: string | null;
    leftSignatoryTitle?: string | null;
    rightSignatoryName?: string | null;
    rightSignatoryTitle?: string | null;
  };
  clearanceChecklist?: Array<{ department: string; status: string }> | null;
  remarks?: string | null;
}

export interface ClassicCertificateRenderOptions {
  previewMode?: boolean;
}

export function isCertificatePortrait(type: ClassicCertificateType): boolean {
  return type === "TC";
}

const CERTIFICATE_MAIN_TITLES: Record<ClassicCertificateType, string> = {
  MERIT: "Certificate of Merit",
  TESTIMONIAL: "Official Testimonial",
  CHARACTER: "Character Certificate",
  MIGRATION: "Migration Certificate",
  TC: "Transfer Certificate",
  CLEARANCE: "Departmental Clearance Certificate",
};

const CERTIFICATE_PRESENTATION_LINES: Record<ClassicCertificateType, string> = {
  MERIT: "This certificate is proudly presented to",
  TESTIMONIAL: "This is to certify that",
  CHARACTER: "This is to certify that",
  MIGRATION: "Official Academic Migration Record",
  TC: "Official Institutional Clearance & Release Record",
  CLEARANCE: "Official Departmental No-Dues Attestation",
};

const CERTIFICATE_BADGE_DEFAULTS: Record<ClassicCertificateType, { line1: string; line2: string }> = {
  MERIT: { line1: "MERIT", line2: "EXCELLENCE" },
  TESTIMONIAL: { line1: "OFFICIAL", line2: "TESTIMONIAL" },
  CHARACTER: { line1: "HONOUR", line2: "CHARACTER" },
  MIGRATION: { line1: "ACADEMIC", line2: "MIGRATION" },
  TC: { line1: "OFFICIAL", line2: "TRANSFER" },
  CLEARANCE: { line1: "VERIFIED", line2: "CLEARANCE" },
};

export function formatOrdinal(rank: number): string {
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

export function getPronouns(gender?: string | null): {
  child: string;
  subj: string;
  poss: string;
  obj: string;
} {
  const g = (gender ?? "").trim().toLowerCase();
  if (g === "male" || g === "m" || g === "boy" || g === "boys") {
    return { child: "son", subj: "he", poss: "his", obj: "him" };
  }
  if (g === "female" || g === "f" || g === "girl" || g === "girls") {
    return { child: "daughter", subj: "she", poss: "her", obj: "her" };
  }
  return { child: "son / daughter", subj: "he / she", poss: "his / her", obj: "him / her" };
}

function formatDobForCert(raw?: string | null): string {
  const val = (raw ?? "").trim();
  if (!val) return "—";
  const iso = val.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const display = iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : val;
  const words = dateInWords(val);
  return words ? `${display} (${words})` : display;
}

export function resolveClassicCertificateCopy(data: ClassicCertificateData): {
  mainTitle: string;
  presentationLine: string;
  categoryTitle: string;
  confirmationLine: string;
  highlightTitle: string;
  bodyText: string;
  badgeLine1: string;
  badgeLine2: string;
  leftSignatoryName: string;
  leftSignatoryTitle: string;
  rightSignatoryName: string;
  rightSignatoryTitle: string;
} {
  const p = getPronouns(data.student.gender);
  const year = data.student.academicYear || String(new Date().getFullYear());
  const classLabel = data.student.className || "this institution";
  const sectionSuffix = data.student.sectionName ? ` (${data.student.sectionName})` : "";
  const rollLabel = data.student.roll ? `Roll ${data.student.roll}` : "";
  const parentClause =
    data.student.fatherName && data.student.motherName
      ? `${p.child} of ${data.student.fatherName} and ${data.student.motherName}`
      : data.student.fatherName
        ? `${p.child} of ${data.student.fatherName}`
        : "";

  const d = data.details ?? {};
  const badgeDefaults = CERTIFICATE_BADGE_DEFAULTS[data.certificateType];

  let defaultCategory = `${classLabel}${sectionSuffix}${rollLabel ? ` · ${rollLabel}` : ""} · Session ${year}`;
  let defaultConfirmation = `Confirming that ${p.subj} has fulfilled all institutional standards for`;
  let defaultHighlight = `Academic Session ${year}`;
  let defaultBody = "";
  let defaultLeftTitle = "Class Teacher";

  switch (data.certificateType) {
    case "MERIT": {
      const examText = d.examName ? d.examName : `Academic Session ${year}`;
      const rankText =
        d.meritPosition && d.meritPosition > 0
          ? `${formatOrdinal(d.meritPosition)} Merit Position`
          : "Distinguished Academic Merit";
      const gpaText =
        d.gpa !== null && d.gpa !== undefined && Number.isFinite(d.gpa)
          ? `GPA ${Number(d.gpa).toFixed(2)}${d.grade ? ` (${d.grade})` : ""}`
          : d.grade
            ? `Grade ${d.grade}`
            : "";

      defaultCategory = `Outstanding academic performance in ${examText}`;
      defaultConfirmation = `Confirming that ${p.subj} has achieved exemplary distinction in`;
      defaultHighlight = [rankText, classLabel, gpaText].filter(Boolean).join(" · ");
      defaultBody = `${data.student.name}${parentClause ? `, ${parentClause}` : ""}, a student of ${classLabel}${sectionSuffix}${rollLabel ? ` (${rollLabel})` : ""}, is hereby commended for outstanding scholastic achievement, dedication, and exemplary discipline during ${examText}. We wish ${p.obj} continued excellence in all future academic pursuits.`;
      defaultLeftTitle = "Controller of Examinations";
      break;
    }
    case "TESTIMONIAL": {
      const conductPhrase = d.conduct
        ? d.conduct.charAt(0).toLowerCase() + d.conduct.slice(1)
        : "exemplary and commendable";
      defaultCategory = `Academic Standing & Good Conduct · Session ${year}`;
      defaultConfirmation = `has successfully studied as a bona fide regular student in`;
      defaultHighlight = `${classLabel}${sectionSuffix}${rollLabel ? ` · ${rollLabel}` : ""} · Session ${year}`;
      defaultBody = `This is to certify that ${data.student.name}${parentClause ? `, ${parentClause}` : ""}, bearing ${rollLabel || "registered class roll"}${data.student.studentId ? ` and Student ID ${data.student.studentId}` : ""}, was a bona fide student of ${classLabel}${sectionSuffix} during the academic session ${year}. Throughout ${p.poss} tenure at this institution, ${p.poss} moral character and conduct were found to be ${conductPhrase}. We wish ${p.obj} every success in future studies.`;
      defaultLeftTitle = "Class Teacher";
      break;
    }
    case "CHARACTER": {
      defaultCategory = `Institutional Attestation of Moral Conduct · Session ${year}`;
      defaultConfirmation = `has demonstrated exemplary discipline and good moral character in`;
      defaultHighlight = `${classLabel}${sectionSuffix} · ${d.conduct || "Exemplary Conduct"}`;
      defaultBody = `This is to certify that ${data.student.name}${parentClause ? `, ${parentClause}` : ""}, of ${classLabel}${sectionSuffix}${rollLabel ? ` (${rollLabel})` : ""}, has been known to this institution during the academic session ${year}. To the best of our official knowledge and records, ${p.subj} bears good moral character and did not participate in any activity contrary to institutional discipline.`;
      defaultLeftTitle = "Class Teacher";
      break;
    }
    case "MIGRATION": {
      defaultCategory = `Official Academic Migration Record · Session ${year}`;
      defaultConfirmation = `Institutional No-Objection for Academic Migration`;
      defaultHighlight = `${classLabel}${sectionSuffix} · Session ${year}`;
      defaultBody = `This certifies that ${data.student.name}${parentClause ? `, ${parentClause}` : ""}, a bona fide student of ${classLabel}${sectionSuffix}${rollLabel ? ` (${rollLabel})` : ""}, has cleared all academic and administrative obligations. The institution has no objection to ${p.poss} admission to another recognized institution for further studies.`;
      defaultLeftTitle = "Academic Coordinator";
      break;
    }
    case "TC": {
      const duesText =
        d.duesCleared === false
          ? "Outstanding dues pending settlement"
          : "All institutional dues and fees cleared to date";
      const reasonText = d.reasonForLeaving || "Guardian's request";
      defaultCategory = `Official Transfer & Release Record · Session ${year}`;
      defaultConfirmation = `Transfer granted upon`;
      defaultHighlight = reasonText;
      defaultBody = `Certified that the above particulars of ${data.student.name} are verified against the permanent admission and examination registers of the institution. ${duesText}.`;
      defaultLeftTitle = "Accountant / Office";
      break;
    }
    case "CLEARANCE": {
      defaultCategory = `Departmental No-Dues Clearance · Session ${year}`;
      defaultConfirmation = `Confirming full departmental clearance for`;
      defaultHighlight = `${classLabel}${sectionSuffix}${rollLabel ? ` · ${rollLabel}` : ""}`;
      defaultBody = `This certifies that ${data.student.name}${parentClause ? `, ${parentClause}` : ""}, of ${classLabel}${sectionSuffix}${rollLabel ? ` (${rollLabel})` : ""}, has settled all obligations across every required institutional department for the academic session ${year} and holds no outstanding dues or library liabilities.`;
      defaultLeftTitle = "Accounts Officer";
      break;
    }
  }

  const customBody = (d.bodyText || data.remarks || "").trim();

  return {
    mainTitle: CERTIFICATE_MAIN_TITLES[data.certificateType],
    presentationLine: CERTIFICATE_PRESENTATION_LINES[data.certificateType],
    categoryTitle: (d.categoryTitle || "").trim() || defaultCategory,
    confirmationLine: (d.confirmationLine || "").trim() || defaultConfirmation,
    highlightTitle: (d.highlightTitle || "").trim() || defaultHighlight,
    bodyText: customBody || defaultBody,
    badgeLine1: (d.badgeLine1 || "").trim() || badgeDefaults.line1,
    badgeLine2: (d.badgeLine2 || "").trim() || badgeDefaults.line2,
    leftSignatoryName: (d.leftSignatoryName || "").trim(),
    leftSignatoryTitle: (d.leftSignatoryTitle || "").trim() || defaultLeftTitle,
    rightSignatoryName:
      (d.rightSignatoryName || "").trim() || (data.institution.principalName || "").trim(),
    rightSignatoryTitle: (d.rightSignatoryTitle || "").trim() || "Principal",
  };
}

/**
 * Flowing Guilloche Silk Wave Background Pattern SVG (inspired by diplomatic & academic certificates).
 * Uses finely spaced, sweeping cubic Bezier ribbon waves along the top-left and bottom-right corners.
 */
function renderGuillocheWavePatternSvg(
  strokeColor: string,
  orientation: "landscape" | "portrait"
): string {
  const w = orientation === "portrait" ? 794 : 1123;
  const h = orientation === "portrait" ? 1123 : 794;
  const leftPaths: string[] = [];
  const rightPaths: string[] = [];

  const count = 24;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const offset = i * 9.5;
    const op = (0.19 - Math.abs(t - 0.5) * 0.14).toFixed(3);

    // Sweeping silk ribbon wave from top-left curving gently down left margin to bottom-left
    const x0 = -30 + offset * 0.65;
    const y0 = -20;
    const cx1 = w * 0.18 + offset * 0.9;
    const cy1 = h * 0.28 + offset * 0.4;
    const cx2 = w * 0.04 + offset * 1.15;
    const cy2 = h * 0.72 - offset * 0.35;
    const x1 = w * 0.36 + offset * 0.75;
    const y1 = h + 30;
    leftPaths.push(
      `<path d="M ${x0.toFixed(1)} ${y0} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x1.toFixed(1)} ${y1}" stroke="${strokeColor}" stroke-width="0.65" opacity="${op}" />`
    );

    // Counter-balanced silk ribbon wave sweeping from lower-center/right up toward top-right corner
    const rx0 = w * 0.42 + offset * 0.7;
    const ry0 = h + 30;
    const rcx1 = w * 0.72 + offset * 0.55;
    const rcy1 = h * 0.74 - offset * 0.45;
    const rcx2 = w * 0.88 - offset * 0.4;
    const rcy2 = h * 0.26 + offset * 0.55;
    const rx1 = w + 30;
    const ry1 = h * 0.06 + offset * 0.9;
    rightPaths.push(
      `<path d="M ${rx0.toFixed(1)} ${ry0} C ${rcx1.toFixed(1)} ${rcy1.toFixed(1)}, ${rcx2.toFixed(1)} ${rcy2.toFixed(1)}, ${rx1} ${ry1.toFixed(1)}" stroke="${strokeColor}" stroke-width="0.65" opacity="${op}" />`
    );
  }

  return `
    <svg class="cc-guilloche-bg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g>${leftPaths.join("")}</g>
      <g>${rightPaths.join("")}</g>
    </svg>
  `;
}

/**
 * Vintage Baroque Botanical Corner Filigree SVG (used for Merit Certificate).
 */
function renderCornerFiligreeSvg(): string {
  return `
    <svg viewBox="0 0 210 210" width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g stroke="#1E1E1E" stroke-linecap="round" stroke-linejoin="round">
        <path d="M4 4 L4 78 M4 4 L78 4" stroke-width="1.3" opacity="0.85" />
        <path d="M9 9 L9 46 M9 9 L46 9" stroke-width="0.7" opacity="0.6" />
        <circle cx="24" cy="24" r="13.5" fill="#FFFEF9" stroke="#1E1E1E" stroke-width="1.35" />
        <circle cx="24" cy="24" r="10.2" stroke="#333333" stroke-width="0.8" stroke-dasharray="2.2 1.8" />
        <circle cx="24" cy="24" r="5.5" fill="#1E1E1E" />
        <circle cx="24" cy="24" r="2.3" fill="#FFFEF9" />
        <path d="M24 11 C26 15, 22 15, 24 19 M24 37 C22 33, 26 33, 24 29 M11 24 C15 22, 15 26, 19 24 M37 24 C33 26, 33 22, 29 24" stroke-width="1.1" />
        <path d="M15 15 C18.5 16.5, 16.5 18.5, 20 20 M33 33 C29.5 31.5, 31.5 29.5, 28 28 M33 15 C31.5 18.5, 29.5 16.5, 28 20 M15 33 C16.5 29.5, 18.5 31.5, 20 28" stroke-width="1.05" />
        <path d="M34 34 C44 40, 48 49, 43 56 C39 61, 32 58, 34 52 C36 47, 42 48, 40 53" stroke-width="1.45" />
        <path d="M35 32 C47 34, 57 42, 54 52 C52 57, 46 56, 47 51" stroke-width="1.1" />
        <path d="M32 35 C34 47, 42 57, 52 54" stroke-width="1.05" />
        <circle cx="57" cy="57" r="2.1" fill="#2A2A2A" />
        <path d="M38 14 C48 6, 62 7, 70 16 C76 23, 71 33, 63 31 C57 30, 56 23, 61 20 C65 18, 69 22, 66 26" stroke-width="1.5" />
        <path d="M46 11 C53 2, 66 3, 74 11 C80 17, 92 22, 102 15 C110 10, 106 2, 99 5 C94 7, 96 13, 101 12" stroke-width="1.35" />
        <path d="M72 22 C82 28, 94 27, 106 19 C117 12, 130 9, 144 16 C152 20, 150 28, 144 26 C139 24, 141 18, 146 19" stroke-width="1.25" />
        <path d="M108 15 C118 5, 132 5, 141 11 C150 17, 160 19, 172 15" stroke-width="1.05" />
        <path d="M84 12 C87 5, 95 6, 92 13 Z" fill="#1E1E1E" stroke-width="0.7" />
        <path d="M123 9 C128 3, 136 6, 131 12 Z" fill="#1E1E1E" stroke-width="0.7" />
        <path d="M168 15 Q176 11 182 15 T194 15 T206 15" stroke-width="0.75" opacity="0.75" />
        <path d="M14 38 C6 48, 7 62, 16 70 C23 76, 33 71, 31 63 C30 57, 23 56, 20 61 C18 65, 22 69, 26 66" stroke-width="1.5" />
        <path d="M11 46 C2 53, 3 66, 11 74 C17 80, 22 92, 15 102 C10 110, 2 106, 5 99 C7 94, 13 96, 12 101" stroke-width="1.35" />
        <path d="M22 72 C28 82, 27 94, 19 106 C12 117, 9 130, 16 144 C20 152, 28 150, 26 144 C24 139, 18 141, 19 146" stroke-width="1.25" />
        <path d="M15 108 C5 118, 5 132, 11 141 C17 150, 19 160, 15 172" stroke-width="1.05" />
        <path d="M12 84 C5 87, 6 95, 13 92 Z" fill="#1E1E1E" stroke-width="0.7" />
        <path d="M9 123 C3 128, 6 136, 12 131 Z" fill="#1E1E1E" stroke-width="0.7" />
        <path d="M15 168 Q11 176 15 182 T15 194 T15 206" stroke-width="0.75" opacity="0.75" />
      </g>
    </svg>
  `;
}

/**
 * Classic Fleur-de-lis Horizontal Ornamental Flourish (used on Testimonial & Character certificates).
 */
function renderFleurDividerSvg(color = "#3B5B7C", flipped = false): string {
  return `
    <svg viewBox="0 0 360 28" width="112mm" height="8.5mm" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="${flipped ? "transform: scaleY(-1);" : ""}">
      <line x1="8" y1="22" x2="352" y2="22" stroke="${color}" stroke-width="0.9" opacity="0.75" />
      <g stroke="${color}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
        <path d="M180 4 C182 10, 184 15, 180 20 C176 15, 178 10, 180 4 Z" fill="${color}" />
        <path d="M180 17 C174 11, 168 12, 167 16 C167 19, 171 19, 174 17" />
        <path d="M180 17 C186 11, 192 12, 193 16 C193 19, 189 19, 186 17" />
        <path d="M167 18 C158 21, 148 16, 145 10 C142 5, 134 6, 134 12 C134 16, 139 17, 141 14" />
        <path d="M193 18 C202 21, 212 16, 215 10 C218 5, 226 6, 226 12 C226 16, 221 17, 219 14" />
        <path d="M150 18 C142 22, 128 21, 120 14" opacity="0.8" />
        <path d="M210 18 C218 22, 232 21, 240 14" opacity="0.8" />
        <circle cx="114" cy="17" r="1.6" fill="${color}" />
        <circle cx="246" cy="17" r="1.6" fill="${color}" />
      </g>
    </svg>
  `;
}

/**
 * Embossed Crimson Wax Seal SVG (used on Testimonial & Character certificates).
 */
function renderCrimsonWaxSealSvg(estYear: string, uniqueId: string): string {
  return `
    <svg viewBox="0 0 100 100" width="23mm" height="23mm" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="waxOuter-${uniqueId}" cx="36%" cy="32%" r="68%">
          <stop offset="0%" stop-color="#A8242E" />
          <stop offset="55%" stop-color="#7F1620" />
          <stop offset="100%" stop-color="#530B12" />
        </radialGradient>
        <radialGradient id="waxInner-${uniqueId}" cx="42%" cy="38%" r="60%">
          <stop offset="0%" stop-color="#8C1A24" />
          <stop offset="100%" stop-color="#600E16" />
        </radialGradient>
      </defs>
      <path d="M50 5 C57 4, 64 9, 71 10 C78 12, 85 18, 88 25 C92 32, 95 40, 94 48 C94 56, 92 65, 87 72 C82 80, 76 86, 68 90 C60 94, 52 96, 44 94 C36 93, 27 91, 21 85 C14 79, 9 72, 7 63 C5 55, 4 46, 8 38 C11 29, 14 21, 21 15 C28 9, 36 8, 43 6 Z" fill="url(#waxOuter-${uniqueId})" stroke="#4A0910" stroke-width="1.2" />
      <circle cx="50" cy="50" r="33" fill="url(#waxInner-${uniqueId})" stroke="#B83B44" stroke-width="1.2" opacity="0.92" />
      <circle cx="50" cy="50" r="28" fill="none" stroke="#D16D74" stroke-width="0.7" stroke-dasharray="2.2 1.6" opacity="0.65" />
      <polygon points="50,27 51.8,31.8 57,32 53,35.2 54.4,40.2 50,37.2 45.6,40.2 47,35.2 43,32 48.2,31.8" fill="#E2A4A8" opacity="0.82" />
      <text x="50" y="54" text-anchor="middle" fill="#F2CFD1" font-family="'Cormorant Garamond', Georgia, serif" font-size="11" font-weight="600" letter-spacing="1.4">OFFICIAL</text>
      <text x="50" y="65" text-anchor="middle" fill="#E3B3B6" font-family="'Google Sans', Arial, sans-serif" font-size="7" font-weight="600" letter-spacing="1.2">EST. ${escapeHtml(estYear)}</text>
    </svg>
  `;
}

/**
 * Metallic Gold Starburst Medal with Crimson Medallion & Dual Swallowtail Ribbons (for Merit Certificate).
 */
function renderGoldAwardSealSvg(line1: string, line2: string, year: string, uniqueId: string): string {
  const points: string[] = [];
  const totalTips = 28;
  const cx = 60;
  const cy = 54;
  const outerR = 45;
  const innerR = 39;

  for (let i = 0; i < totalTips * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI * i) / totalTips - Math.PI / 2;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    points.push(`${x.toFixed(2)},${y.toFixed(2)}`);
  }

  return `
    <svg viewBox="0 0 120 150" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="goldOuter-${uniqueId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FCE38A" />
          <stop offset="35%" stop-color="#E4B33C" />
          <stop offset="70%" stop-color="#B88318" />
          <stop offset="100%" stop-color="#EBD06C" />
        </linearGradient>
        <linearGradient id="goldInner-${uniqueId}" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFF0A8" />
          <stop offset="50%" stop-color="#D49E2A" />
          <stop offset="100%" stop-color="#8C5D0C" />
        </linearGradient>
        <radialGradient id="crimsonCore-${uniqueId}" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#C1272D" />
          <stop offset="65%" stop-color="#9B1B1E" />
          <stop offset="100%" stop-color="#6B0E11" />
        </radialGradient>
        <linearGradient id="ribbonLeft-${uniqueId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#7B1316" />
          <stop offset="50%" stop-color="#A81F23" />
          <stop offset="100%" stop-color="#6E0F12" />
        </linearGradient>
        <linearGradient id="ribbonRight-${uniqueId}" x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#A81F23" />
          <stop offset="60%" stop-color="#851518" />
          <stop offset="100%" stop-color="#5E0C0F" />
        </linearGradient>
      </defs>

      <polygon points="36,84 55,88 43,144 33,131 20,138" fill="url(#ribbonLeft-${uniqueId})" stroke="#580B0E" stroke-width="0.9" />
      <polygon points="84,84 65,88 77,144 87,131 100,138" fill="url(#ribbonRight-${uniqueId})" stroke="#580B0E" stroke-width="0.9" />
      <line x1="39" y1="90" x2="29" y2="134" stroke="#EBC65D" stroke-width="0.8" opacity="0.65" />
      <line x1="81" y1="90" x2="91" y2="134" stroke="#EBC65D" stroke-width="0.8" opacity="0.65" />

      <polygon points="${points.join(" ")}" fill="url(#goldOuter-${uniqueId})" stroke="#8C5D0C" stroke-width="0.9" />
      <circle cx="${cx}" cy="${cy}" r="35.5" fill="url(#goldInner-${uniqueId})" stroke="#FFF2B2" stroke-width="0.8" />
      <circle cx="${cx}" cy="${cy}" r="31.5" fill="none" stroke="#8C5D0C" stroke-width="0.7" stroke-dasharray="1.8 1.4" />

      <circle cx="${cx}" cy="${cy}" r="28" fill="url(#crimsonCore-${uniqueId})" stroke="#F5D576" stroke-width="1.3" />
      <circle cx="${cx}" cy="${cy}" r="24.5" fill="none" stroke="#E8C25B" stroke-width="0.6" opacity="0.8" />

      <path d="M40,65 C43,72 51,76 58,76" fill="none" stroke="#F4D375" stroke-width="1.3" stroke-linecap="round" />
      <path d="M80,65 C77,72 69,76 62,76" fill="none" stroke="#F4D375" stroke-width="1.3" stroke-linecap="round" />
      <circle cx="60" cy="76.5" r="1.4" fill="#F4D375" />
      <polygon points="60,31 61.3,34.4 64.9,34.6 62.1,36.8 63,40.2 60,38.2 57,40.2 57.9,36.8 55.1,34.6 58.7,34.4" fill="#F9DC7E" />

      <text x="60" y="48.5" text-anchor="middle" fill="#FFF7D6" font-family="'Google Sans', Arial, sans-serif" font-size="7.2" font-weight="700" letter-spacing="0.8">${escapeHtml(line1.slice(0, 12).toUpperCase())}</text>
      <text x="60" y="57.5" text-anchor="middle" fill="#FFFFFF" font-family="'Google Sans', Arial, sans-serif" font-size="6.6" font-weight="700" letter-spacing="0.6">${escapeHtml(line2.slice(0, 13).toUpperCase())}</text>
      <text x="60" y="66.5" text-anchor="middle" fill="#F6D776" font-family="'Google Sans', Arial, sans-serif" font-size="6.4" font-weight="600" letter-spacing="0.8">${escapeHtml(year.slice(0, 9))}</text>
    </svg>
  `;
}

function renderDottedOrnamentRow(): string {
  const sizes = [2.6, 3.1, 3.6, 4.1, 4.5, 4.8, 5.0, 4.8, 4.5, 4.1, 3.6, 3.1, 2.6];
  const dots = sizes
    .map(
      (sz) =>
        `<span style="display:inline-block;width:${sz}px;height:${sz}px;border-radius:9999px;background:#6B6558;"></span>`
    )
    .join("");
  return `<div class="cc-dots" aria-hidden="true">${dots}</div>`;
}

/* ==========================================================================
   VARIANT A: MERIT CERTIFICATE (Baroque Ornate Award — A4 Landscape)
   ========================================================================== */
function renderMeritCertificateSheet(data: ClassicCertificateData, idx: number): string {
  const instName = (data.institution.name || INSTITUTION_DEFAULTS.name).trim();
  const instAddress = (data.institution.address || INSTITUTION_DEFAULTS.address).trim();
  const estYear = data.institution.establishedYear || INSTITUTION_DEFAULTS.establishedYear;
  const sessionYear = data.student.academicYear || String(new Date().getFullYear());
  const copy = resolveClassicCertificateCopy(data);

  const safeLogo = sanitizeLogoUrl(data.institution.logoUrl);
  const cornerSvg = renderCornerFiligreeSvg();
  const sealSvg = renderGoldAwardSealSvg(copy.badgeLine1, copy.badgeLine2, sessionYear, `m${idx}`);
  const qrHtml = renderQrSvg(data.serialNumber, "", { sizeMm: 13.5, hideCodeText: true });

  const nameLen = data.student.name.trim().length;
  const recipientFontSize = nameLen > 34 ? "26pt" : nameLen > 24 ? "31pt" : "38pt";
  const bodyFontSize = copy.bodyText.length > 340 ? "11pt" : "12pt";

  return `
    <div class="cc-sheet cc-sheet--landscape cc-variant-merit">
      <div class="cc-frame cc-frame--merit">
        ${renderGuillocheWavePatternSvg("#5C564A", "landscape")}
        <div class="cc-corner cc-corner--tl">${cornerSvg}</div>
        <div class="cc-corner cc-corner--tr">${cornerSvg}</div>
        <div class="cc-corner cc-corner--bl">${cornerSvg}</div>
        <div class="cc-corner cc-corner--br">${cornerSvg}</div>

        <div class="cc-dots-wrap cc-dots-wrap--top">${renderDottedOrnamentRow()}</div>
        <div class="cc-dots-wrap cc-dots-wrap--bottom">${renderDottedOrnamentRow()}</div>

        ${safeLogo ? `<div class="cc-real-logo-left"><img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(instName)} logo" /></div>` : ""}
        <div class="cc-seal-right">${sealSvg}</div>
        ${data.revokedAt ? `<div class="cc-cancelled-stamp">CANCELLED</div>` : ""}

        <div class="cc-content">
          <header class="cc-inst-header">
            <div class="cc-inst-name">${escapeHtml(instName)}</div>
            <div class="cc-inst-meta">EST. ${escapeHtml(String(estYear))} · ${escapeHtml(instAddress)}</div>
            <div class="cc-inst-session">ACADEMIC SESSION ${escapeHtml(sessionYear)}</div>
          </header>

          <h1 class="cc-merit-title">${escapeHtml(copy.mainTitle)}</h1>
          <div class="cc-present-line">${escapeHtml(copy.presentationLine)}</div>
          <div class="cc-category-line">${escapeHtml(copy.categoryTitle)}</div>

          <div class="cc-recipient-script" style="font-size:${recipientFontSize};">${escapeHtml(data.student.name)}</div>

          <div class="cc-confirm-line">${escapeHtml(copy.confirmationLine)}</div>
          <div class="cc-highlight-line">${escapeHtml(copy.highlightTitle)}</div>

          <p class="cc-body-italic" style="font-size:${bodyFontSize};">${escapeHtml(copy.bodyText)}</p>

          <footer class="cc-footer">
            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="cc-sig-rule"></div>
              ${copy.leftSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.leftSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.leftSignatoryTitle)}</div>
            </div>

            <div class="cc-verify-col">
              <div class="cc-qr-wrap">${qrHtml}</div>
              <div class="cc-serial-line">Serial: <strong>${escapeHtml(data.serialNumber)}</strong></div>
              <div class="cc-date-line">Issued: ${escapeHtml(data.issuedDate)}</div>
            </div>

            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="cc-sig-rule"></div>
              ${copy.rightSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.rightSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.rightSignatoryTitle)}</div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   VARIANT B: TRANSFER CERTIFICATE (Official Institutional Sheet — A4 Portrait)
   ========================================================================== */
function renderTransferCertificateSheet(data: ClassicCertificateData): string {
  const instName = (data.institution.name || INSTITUTION_DEFAULTS.name).trim();
  const instAddress = (data.institution.address || INSTITUTION_DEFAULTS.address).trim();
  const estYear = data.institution.establishedYear || INSTITUTION_DEFAULTS.establishedYear;
  const sessionYear = data.student.academicYear || String(new Date().getFullYear());
  const copy = resolveClassicCertificateCopy(data);
  const safeLogo = sanitizeLogoUrl(data.institution.logoUrl);
  const qrHtml = renderQrSvg(data.serialNumber, "", { sizeMm: 16, hideCodeText: true });

  const d = data.details ?? {};
  const duesText =
    d.duesCleared === false
      ? "Outstanding dues pending settlement"
      : "All institutional dues and fees cleared to date";

  const rows: Array<{ num: string; label: string; value: string; strong?: boolean }> = [
    { num: "01", label: "Name of Student", value: data.student.name, strong: true },
    { num: "02", label: "Father's Name", value: data.student.fatherName || "—" },
    { num: "03", label: "Mother's Name", value: data.student.motherName || "—" },
    { num: "04", label: "Date of Birth", value: formatDobForCert(data.student.dateOfBirth) },
    {
      num: "05",
      label: "Student ID & Roll No.",
      value: [
        data.student.studentId ? `ID: ${data.student.studentId}` : null,
        data.student.roll ? `Roll: ${data.student.roll}` : null,
      ]
        .filter(Boolean)
        .join("  ·  ") || "—",
      strong: true,
    },
    {
      num: "06",
      label: "Class & Section Last Attended",
      value: `${data.student.className || "—"}${data.student.sectionName ? ` (Section: ${data.student.sectionName})` : ""}`,
      strong: true,
    },
    { num: "07", label: "Academic Session", value: sessionYear },
    { num: "08", label: "Residential Address", value: data.student.address || "—" },
    { num: "09", label: "Institutional Dues & Fee Status", value: duesText },
    { num: "10", label: "General Conduct & Moral Character", value: d.conduct || "Good and commendable" },
    { num: "11", label: "Date of Certificate Issuance", value: data.issuedDate },
    { num: "12", label: "Reason for Leaving Institution", value: d.reasonForLeaving || "Guardian's request" },
  ];

  const rowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td class="tc-col-num">${r.num}</td>
        <td class="tc-col-label">${escapeHtml(r.label)}</td>
        <td class="tc-col-val${r.strong ? " tc-col-val--strong" : ""}">${escapeHtml(r.value)}</td>
      </tr>
    `
    )
    .join("");

  return `
    <div class="cc-sheet cc-sheet--portrait cc-variant-tc">
      <div class="cc-frame cc-frame--tc">
        ${renderGuillocheWavePatternSvg("#334155", "portrait")}
        <span class="tc-corner tc-corner--tl" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--tr" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--bl" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--br" aria-hidden="true"></span>
        ${data.revokedAt ? `<div class="cc-cancelled-stamp">CANCELLED</div>` : ""}

        <div class="tc-inner">
          <div>
            <header class="tc-header">
              ${safeLogo ? `<img class="tc-logo" src="${escapeHtml(safeLogo)}" alt="${escapeHtml(instName)} logo" />` : ""}
              <div class="tc-inst-name">${escapeHtml(instName)}</div>
              <div class="tc-inst-address">${escapeHtml(instAddress)}</div>
              <div class="tc-inst-meta">
                Established: ${escapeHtml(String(estYear))}${data.institution.eiin ? `  ·  EIIN: ${escapeHtml(data.institution.eiin)}` : ""}
              </div>
            </header>

            <div class="tc-title-band">
              <div class="tc-title-rule"></div>
              <h1 class="tc-main-title">TRANSFER CERTIFICATE</h1>
              <div class="tc-title-sub">Official Record of Institutional Clearance &amp; Release</div>
            </div>

            <div class="tc-meta-strip">
              <div><strong>Serial No:</strong> <span class="cc-mono">${escapeHtml(data.serialNumber)}</span></div>
              <div><strong>Session:</strong> ${escapeHtml(sessionYear)}</div>
              <div><strong>Issue Date:</strong> ${escapeHtml(data.issuedDate)}</div>
            </div>

            <table class="tc-table">
              <tbody>${rowsHtml}</tbody>
            </table>

            <div class="tc-declaration">
              <strong>Official Declaration:</strong> ${escapeHtml(copy.bodyText)}
            </div>
          </div>

          <footer class="tc-footer">
            <div class="tc-footer-top">
              <div class="tc-qr-box">
                <div class="cc-qr-wrap">${qrHtml}</div>
                <div class="cc-serial-line">Scan to verify</div>
              </div>
              <div class="tc-sig-grid">
                <div class="cc-sig-col">
                  <div class="cc-sig-space"></div>
                  <div class="tc-sig-rule"></div>
                  <div class="cc-sig-title">Class Teacher</div>
                </div>
                <div class="cc-sig-col">
                  <div class="cc-sig-space"></div>
                  <div class="tc-sig-rule"></div>
                  ${copy.leftSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.leftSignatoryName)}</div>` : ""}
                  <div class="cc-sig-title">${escapeHtml(copy.leftSignatoryTitle)}</div>
                </div>
                <div class="cc-sig-col">
                  <div class="cc-sig-space"></div>
                  <div class="tc-sig-rule"></div>
                  ${copy.rightSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.rightSignatoryName)}</div>` : ""}
                  <div class="cc-sig-title">${escapeHtml(copy.rightSignatoryTitle)}</div>
                </div>
              </div>
            </div>
            <div class="tc-footer-bar">
              <span>Serial: <strong class="cc-mono">${escapeHtml(data.serialNumber)}</strong></span>
              <span>Permanent Institutional Register · Verified Online</span>
            </div>
          </footer>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   VARIANT C: TESTIMONIAL & CHARACTER (Classical Formal Attestation — Landscape)
   Inspired by the refined navy-slate typography, fleur-de-lis dividers & wax seal
   ========================================================================== */
function renderAttestationCertificateSheet(data: ClassicCertificateData, idx: number): string {
  const instName = (data.institution.name || INSTITUTION_DEFAULTS.name).trim();
  const instAddress = (data.institution.address || INSTITUTION_DEFAULTS.address).trim();
  const estYear = data.institution.establishedYear || INSTITUTION_DEFAULTS.establishedYear;
  const sessionYear = data.student.academicYear || String(new Date().getFullYear());
  const copy = resolveClassicCertificateCopy(data);
  const safeLogo = sanitizeLogoUrl(data.institution.logoUrl);
  const qrHtml = renderQrSvg(data.serialNumber, "", { sizeMm: 13, hideCodeText: true });

  const titlePrimary = data.certificateType === "CHARACTER" ? "CHARACTER" : "OFFICIAL";
  const titleSecondary =
    data.certificateType === "CHARACTER" ? "CERTIFICATE" : "TESTIMONIAL";
  const nameLen = data.student.name.trim().length;
  const attestNameSize = nameLen > 32 ? "20pt" : nameLen > 22 ? "24pt" : "28pt";
  const attestBodySize = copy.bodyText.length > 340 ? "11.4pt" : "12.6pt";

  return `
    <div class="cc-sheet cc-sheet--landscape cc-variant-attest">
      <div class="cc-frame cc-frame--attest">
        ${renderGuillocheWavePatternSvg("#334155", "landscape")}
        ${safeLogo ? `<div class="cc-real-logo-left"><img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(instName)} logo" /></div>` : ""}
        ${data.revokedAt ? `<div class="cc-cancelled-stamp">CANCELLED</div>` : ""}

        <div class="cc-content cc-content--attest">
          <header class="cc-inst-header">
            <div class="cc-inst-name cc-inst-name--navy">${escapeHtml(instName)}</div>
            <div class="cc-inst-meta">EST. ${escapeHtml(String(estYear))} · ${escapeHtml(instAddress)}</div>
          </header>

          <div class="att-title-block">
            ${renderFleurDividerSvg("#3B5B7C", false)}
            <h1 class="att-main-title">
              <span class="att-title-l1">${titlePrimary}</span>
              <span class="att-title-l2">${titleSecondary}</span>
            </h1>
            ${renderFleurDividerSvg("#3B5B7C", true)}
          </div>

          <div class="att-certify-label">${escapeHtml(copy.presentationLine)}</div>
          <div class="att-recipient-name" style="font-size:${attestNameSize};">${escapeHtml(data.student.name)}</div>

          <div class="att-confirm-line">${escapeHtml(copy.confirmationLine)}</div>
          <div class="att-highlight-line">${escapeHtml(copy.highlightTitle)}</div>

          <p class="att-body" style="font-size:${attestBodySize};">${escapeHtml(copy.bodyText)}</p>

          <footer class="att-footer">
            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="att-sig-rule"></div>
              ${copy.leftSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.leftSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.leftSignatoryTitle)}</div>
            </div>

            <div class="att-seal-center">
              ${renderCrimsonWaxSealSvg(String(estYear), `wax${idx}`)}
              <div class="att-verify-meta">
                <div class="cc-qr-wrap">${qrHtml}</div>
                <div class="att-verify-text">
                  <div class="cc-serial-line">Serial: <strong>${escapeHtml(data.serialNumber)}</strong></div>
                  <div class="cc-date-line">Issued: ${escapeHtml(data.issuedDate)}</div>
                  <div class="cc-date-line">Session: ${escapeHtml(sessionYear)}</div>
                </div>
              </div>
            </div>

            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="att-sig-rule"></div>
              ${copy.rightSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.rightSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.rightSignatoryTitle)}</div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   VARIANT D: MIGRATION & CLEARANCE (Official Administrative Record — Landscape)
   ========================================================================== */
function renderAdministrativeCertificateSheet(data: ClassicCertificateData): string {
  const instName = (data.institution.name || INSTITUTION_DEFAULTS.name).trim();
  const instAddress = (data.institution.address || INSTITUTION_DEFAULTS.address).trim();
  const estYear = data.institution.establishedYear || INSTITUTION_DEFAULTS.establishedYear;
  const sessionYear = data.student.academicYear || String(new Date().getFullYear());
  const copy = resolveClassicCertificateCopy(data);
  const safeLogo = sanitizeLogoUrl(data.institution.logoUrl);
  const qrHtml = renderQrSvg(data.serialNumber, "", { sizeMm: 14, hideCodeText: true });

  const isClearance = data.certificateType === "CLEARANCE";
  const checklist = data.clearanceChecklist ?? [];

  const clearanceTableHtml =
    isClearance && checklist.length > 0
      ? `
        <table class="adm-table">
          <thead>
            <tr>
              <th>Department / Office</th>
              <th style="text-align:center;">Clearance Status</th>
              <th style="text-align:center;">Authorized Verification</th>
            </tr>
          </thead>
          <tbody>
            ${checklist
              .map(
                (item) => `
              <tr>
                <td class="adm-dept">${escapeHtml(item.department)}</td>
                <td style="text-align:center;">
                  <span class="adm-status-pill">${escapeHtml(
                    item.status === "not_applicable"
                      ? "Not Applicable"
                      : item.status.charAt(0).toUpperCase() + item.status.slice(1)
                  )}</span>
                </td>
                <td style="text-align:center;color:#1E293B;font-size:8.5pt;">Verified in Register</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      `
      : "";

  return `
    <div class="cc-sheet cc-sheet--landscape cc-variant-adm">
      <div class="cc-frame cc-frame--adm">
        ${renderGuillocheWavePatternSvg("#334155", "landscape")}
        <span class="tc-corner tc-corner--tl" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--tr" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--bl" aria-hidden="true"></span>
        <span class="tc-corner tc-corner--br" aria-hidden="true"></span>
        ${safeLogo ? `<div class="cc-real-logo-left"><img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(instName)} logo" /></div>` : ""}
        ${data.revokedAt ? `<div class="cc-cancelled-stamp">CANCELLED</div>` : ""}

        <div class="adm-inner">
          <div>
            <header class="cc-inst-header">
              <div class="cc-inst-name cc-inst-name--navy">${escapeHtml(instName)}</div>
              <div class="cc-inst-meta">EST. ${escapeHtml(String(estYear))} · ${escapeHtml(instAddress)}</div>
            </header>

            <div class="adm-title-wrap">
              <h1 class="adm-main-title">${escapeHtml(copy.mainTitle.toUpperCase())}</h1>
              <div class="adm-subtitle">${escapeHtml(copy.presentationLine)}</div>
            </div>

            <div class="adm-student-grid">
              <div class="adm-cell">
                <span class="adm-cell-label">Student Name</span>
                <span class="adm-cell-val">${escapeHtml(data.student.name)}</span>
              </div>
              <div class="adm-cell">
                <span class="adm-cell-label">Father's Name</span>
                <span class="adm-cell-val">${escapeHtml(data.student.fatherName || "—")}</span>
              </div>
              <div class="adm-cell">
                <span class="adm-cell-label">Class &amp; Roll</span>
                <span class="adm-cell-val">${escapeHtml(data.student.className || "—")}${data.student.sectionName ? ` (${escapeHtml(data.student.sectionName)})` : ""}${data.student.roll ? ` · Roll ${escapeHtml(data.student.roll)}` : ""}</span>
              </div>
              <div class="adm-cell">
                <span class="adm-cell-label">Session &amp; ID</span>
                <span class="adm-cell-val">${escapeHtml(sessionYear)}${data.student.studentId ? ` · ${escapeHtml(data.student.studentId)}` : ""}</span>
              </div>
            </div>

            ${clearanceTableHtml}

            <p class="adm-body">${escapeHtml(copy.bodyText)}</p>
          </div>

          <footer class="cc-footer">
            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="tc-sig-rule"></div>
              ${copy.leftSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.leftSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.leftSignatoryTitle)}</div>
            </div>

            <div class="cc-verify-col">
              <div class="cc-qr-wrap">${qrHtml}</div>
              <div class="cc-serial-line">Serial: <strong class="cc-mono">${escapeHtml(data.serialNumber)}</strong></div>
              <div class="cc-date-line">Issued: ${escapeHtml(data.issuedDate)}</div>
            </div>

            <div class="cc-sig-col">
              <div class="cc-sig-space"></div>
              <div class="tc-sig-rule"></div>
              ${copy.rightSignatoryName ? `<div class="cc-sig-name">${escapeHtml(copy.rightSignatoryName)}</div>` : ""}
              <div class="cc-sig-title">${escapeHtml(copy.rightSignatoryTitle)}</div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  `;
}

function renderSingleCertificateSheetHtml(data: ClassicCertificateData, idx: number): string {
  switch (data.certificateType) {
    case "MERIT":
      return renderMeritCertificateSheet(data, idx);
    case "TC":
      return renderTransferCertificateSheet(data);
    case "TESTIMONIAL":
    case "CHARACTER":
      return renderAttestationCertificateSheet(data, idx);
    case "MIGRATION":
    case "CLEARANCE":
      return renderAdministrativeCertificateSheet(data);
  }
}

function buildCertificateCss(options: {
  pageOrientation: "landscape" | "portrait";
  previewMode?: boolean;
}): string {
  const screenBodyRule = options.previewMode
    ? `
      body {
        background: #FFFFFF;
        padding: 0;
        margin: 0;
        overflow: hidden;
      }
      .cc-sheet {
        box-shadow: none;
      }
    `
    : `
      @media screen {
        body {
          background: #F1F5F9;
          padding: 12px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
        }
        .cc-sheet {
          box-shadow: 0 12px 32px -12px rgba(15, 23, 42, 0.22);
        }
      }
    `;

  return `
  @page {
    size: A4 ${options.pageOrientation};
    margin: 0;
  }

  @page cert-landscape {
    size: A4 landscape;
    margin: 0;
  }

  @page cert-portrait {
    size: A4 portrait;
    margin: 0;
  }

  *, *::before, *::after {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  html, body {
    margin: 0;
    padding: 0;
    background: #FFFFFF;
    color: #161616;
    font-family: "Google Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
  }

  .cc-mono {
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.02em;
  }

  .cc-sheet {
    position: relative;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
  }

  .cc-sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }

  .cc-sheet--landscape {
    width: 297mm;
    height: 210mm;
    padding: 5.5mm;
    page: cert-landscape;
  }

  .cc-sheet--portrait {
    width: 210mm;
    height: 297mm;
    padding: 7mm;
    page: cert-portrait;
  }

  .cc-variant-merit { background: #FFFEF9; }
  .cc-variant-attest { background: #FDFEFE; }
  .cc-variant-tc, .cc-variant-adm { background: #FFFFFF; }

  .cc-frame {
    width: 100%;
    height: 100%;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .cc-guilloche-bg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 1;
  }

  /* ---- Shared Institution Header (Highlighted & Slightly Larger) ---- */
  .cc-inst-header {
    text-align: center;
    margin-top: 0.5mm;
    margin-bottom: 1mm;
  }

  .cc-inst-name {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 16.5pt;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #111827;
    line-height: 1.2;
  }

  .cc-inst-name--navy {
    color: #162D4C;
  }

  .cc-inst-meta {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 8.6pt;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #1E293B;
    margin-top: 0.8mm;
  }

  .cc-inst-session {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 9pt;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #111827;
    margin-top: 0.5mm;
  }

  .cc-real-logo-left {
    position: absolute;
    top: 17mm;
    left: 18mm;
    width: 19mm;
    height: 19mm;
    z-index: 4;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .cc-real-logo-left img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }

  .cc-cancelled-stamp {
    position: absolute;
    top: 48%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(-18deg);
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 42pt;
    font-weight: 700;
    letter-spacing: 0.18em;
    color: rgba(185, 28, 28, 0.22);
    border: 3pt solid rgba(185, 28, 28, 0.28);
    padding: 3mm 12mm;
    border-radius: 3mm;
    pointer-events: none;
    z-index: 12;
  }

  .cc-content {
    position: relative;
    z-index: 4;
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    text-align: center;
    padding: 1mm 16mm 0;
  }

  /* ---- Variant A: Merit (Baroque Award) ---- */
  .cc-frame--merit {
    border: 1.1pt solid #262626;
    background: #FFFEF9;
    padding: 12.5mm 20mm 11mm;
  }

  .cc-corner {
    position: absolute;
    width: 47mm;
    height: 47mm;
    pointer-events: none;
    z-index: 2;
  }
  .cc-corner--tl { top: 0.8mm; left: 0.8mm; }
  .cc-corner--tr { top: 0.8mm; right: 0.8mm; transform: scaleX(-1); }
  .cc-corner--bl { bottom: 0.8mm; left: 0.8mm; transform: scaleY(-1); }
  .cc-corner--br { bottom: 0.8mm; right: 0.8mm; transform: scale(-1, -1); }

  .cc-dots-wrap {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2;
    pointer-events: none;
  }
  .cc-dots-wrap--top { top: 4.8mm; }
  .cc-dots-wrap--bottom { bottom: 4.8mm; }
  .cc-dots { display: inline-flex; align-items: center; gap: 3.2mm; }

  .cc-seal-right {
    position: absolute;
    top: 15mm;
    right: 17mm;
    width: 27mm;
    height: 34mm;
    z-index: 4;
  }

  .cc-merit-title {
    font-family: "UnifrakturMaguntia", "Old English Text MT", Georgia, serif;
    font-size: 37pt;
    font-weight: 400;
    line-height: 1.1;
    color: #111111;
    margin: 1.5mm 0 1mm;
  }

  .cc-present-line {
    font-family: "Satisfy", Georgia, cursive;
    font-size: 18.5pt;
    font-weight: 400;
    color: #1A1A1A;
    line-height: 1.22;
    margin-top: 0.8mm;
  }

  .cc-category-line {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 10.5pt;
    font-weight: 450;
    color: #262626;
    margin-top: 1mm;
    max-width: 175mm;
    line-height: 1.35;
  }

  .cc-recipient-script {
    font-family: "Great Vibes", Georgia, cursive;
    font-size: 38pt;
    font-weight: 400;
    color: #121212;
    line-height: 1.15;
    margin: 2mm 0 1mm;
    padding: 0 6mm;
  }

  .cc-confirm-line {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 10.5pt;
    font-weight: 450;
    color: #262626;
  }

  .cc-highlight-line {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 15pt;
    font-weight: 500;
    color: #141414;
    margin-top: 0.8mm;
    max-width: 196mm;
  }

  .cc-body-italic {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-style: italic;
    font-size: 12pt;
    font-weight: 500;
    line-height: 1.48;
    color: #262626;
    max-width: 194mm;
    margin: 2mm auto 0;
  }

  /* ---- Variant B: Transfer Certificate (Official Portrait) ---- */
  .cc-frame--tc {
    border: 2pt solid #0F172A;
    outline: 0.6pt solid #334155;
    outline-offset: -3.8mm;
    background: #FFFFFF;
    padding: 11mm 13mm 10mm;
  }

  .tc-corner {
    position: absolute;
    width: 7mm;
    height: 7mm;
    border: 1.2pt solid #0F172A;
    z-index: 3;
    pointer-events: none;
  }
  .tc-corner--tl { top: 2.2mm; left: 2.2mm; border-right: none; border-bottom: none; }
  .tc-corner--tr { top: 2.2mm; right: 2.2mm; border-left: none; border-bottom: none; }
  .tc-corner--bl { bottom: 2.2mm; left: 2.2mm; border-right: none; border-top: none; }
  .tc-corner--br { bottom: 2.2mm; right: 2.2mm; border-left: none; border-top: none; }

  .tc-inner {
    position: relative;
    z-index: 4;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .tc-header {
    text-align: center;
    padding-bottom: 3mm;
    border-bottom: 1.4pt solid #0F172A;
  }

  .tc-logo {
    width: 15mm;
    height: 15mm;
    object-fit: contain;
    margin: 0 auto 1.5mm;
    display: block;
  }

  .tc-inst-name {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 18pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #0F172A;
    line-height: 1.18;
  }

  .tc-inst-address {
    font-size: 9.2pt;
    font-weight: 500;
    color: #111827;
    margin-top: 1mm;
  }

  .tc-inst-meta {
    font-size: 8.4pt;
    font-weight: 500;
    color: #1E293B;
    margin-top: 0.6mm;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .tc-title-band {
    text-align: center;
    margin: 4.5mm 0 3.5mm;
  }

  .tc-title-rule {
    width: 34mm;
    height: 1.5pt;
    background: #3B49DF;
    margin: 0 auto 2mm;
  }

  .tc-main-title {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-size: 21pt;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #0F172A;
    margin: 0;
    line-height: 1.15;
  }

  .tc-title-sub {
    font-size: 8.8pt;
    font-weight: 500;
    color: #1E293B;
    margin-top: 1mm;
    letter-spacing: 0.04em;
  }

  .tc-meta-strip {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4mm;
    padding: 2mm 3.5mm;
    background: rgba(226, 232, 240, 0.72);
    border: 0.6pt solid #475569;
    border-radius: 1.5mm;
    font-size: 8.8pt;
    color: #111827;
    margin-bottom: 4mm;
  }

  .tc-meta-strip strong {
    color: #0F172A;
    font-weight: 600;
  }

  .tc-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.6pt;
    background: rgba(255, 255, 255, 0.86);
    border: 0.75pt solid #1E293B;
  }

  .tc-table td {
    padding: 2.35mm 3mm;
    border: 0.6pt solid #475569;
    vertical-align: middle;
    line-height: 1.35;
  }

  .tc-col-num {
    width: 10mm;
    text-align: center;
    font-weight: 600;
    color: #1E293B;
    background: rgba(226, 232, 240, 0.72);
    font-variant-numeric: tabular-nums;
  }

  .tc-col-label {
    width: 62mm;
    font-weight: 600;
    color: #0F172A;
    background: rgba(226, 232, 240, 0.72);
  }

  .tc-col-val {
    color: #0F172A;
    font-weight: 450;
  }

  .tc-col-val--strong {
    font-weight: 650;
    color: #0F172A;
  }

  .tc-declaration {
    margin-top: 4mm;
    padding: 2.8mm 3.5mm;
    border-left: 2pt solid #3B49DF;
    background: rgba(226, 232, 240, 0.65);
    font-size: 9.2pt;
    line-height: 1.5;
    color: #111827;
  }

  .tc-declaration strong {
    color: #0F172A;
  }

  .tc-footer {
    margin-top: 6mm;
  }

  .tc-footer-top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 6mm;
  }

  .tc-qr-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    flex-shrink: 0;
  }

  .tc-sig-grid {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 5mm;
    align-items: end;
  }

  .tc-sig-rule {
    width: 100%;
    max-width: 44mm;
    border-top: 0.75pt solid #0F172A;
    margin-bottom: 1.5mm;
  }

  .tc-footer-bar {
    margin-top: 4mm;
    padding-top: 2mm;
    border-top: 0.5pt solid #475569;
    display: flex;
    justify-content: space-between;
    font-size: 7.5pt;
    color: #1E293B;
  }

  /* ---- Variant C: Testimonial & Character (Classical Attestation) ---- */
  .cc-frame--attest {
    border: 1.6pt solid #2B4560;
    outline: 0.6pt solid #7A95B0;
    outline-offset: -3.2mm;
    background: #FDFEFE;
    padding: 13mm 22mm 11mm;
  }

  .cc-content--attest {
    padding: 0 10mm;
  }

  .att-title-block {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1.5mm;
    margin: 1mm 0;
  }

  .att-main-title {
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    font-family: "Cormorant Garamond", Georgia, serif;
    color: #1E3A5F;
    line-height: 1.08;
  }

  .att-title-l1 {
    font-size: 29pt;
    font-weight: 600;
    letter-spacing: 0.16em;
  }

  .att-title-l2 {
    font-size: 20pt;
    font-weight: 600;
    letter-spacing: 0.14em;
    margin-top: 0.8mm;
  }

  .att-certify-label {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 10.8pt;
    font-weight: 450;
    color: #1E293B;
    margin-top: 1.5mm;
  }

  .att-recipient-name {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-size: 28pt;
    font-weight: 700;
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: #0F172A;
    margin: 1.5mm 0 1mm;
    line-height: 1.15;
  }

  .att-confirm-line {
    font-size: 10.5pt;
    color: #1E293B;
  }

  .att-highlight-line {
    font-size: 13.5pt;
    font-weight: 600;
    color: #1E3A5F;
    margin-top: 1mm;
    letter-spacing: 0.03em;
  }

  .att-body {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-size: 12.6pt;
    font-weight: 500;
    line-height: 1.55;
    color: #111827;
    max-width: 205mm;
    margin: 2.5mm auto 0;
  }

  .att-footer {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: end;
    gap: 8mm;
    margin-top: 3mm;
    padding: 0 6mm;
  }

  .att-sig-rule {
    width: 52mm;
    border-top: 0.75pt solid #1E293B;
    margin-bottom: 1.5mm;
  }

  .att-seal-center {
    display: flex;
    align-items: center;
    gap: 4mm;
  }

  .att-verify-meta {
    display: flex;
    align-items: center;
    gap: 2.2mm;
    text-align: left;
  }

  .att-verify-text {
    display: flex;
    flex-direction: column;
  }

  /* ---- Variant D: Migration & Clearance (Administrative Record) ---- */
  .cc-frame--adm {
    border: 1.8pt solid #0F172A;
    outline: 0.6pt solid #3B49DF;
    outline-offset: -3.5mm;
    background: #FFFFFF;
    padding: 13mm 20mm 11mm;
  }

  .adm-inner {
    position: relative;
    z-index: 4;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .adm-title-wrap {
    text-align: center;
    margin: 3mm 0 4mm;
  }

  .adm-main-title {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-size: 22pt;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #0F172A;
    margin: 0;
  }

  .adm-subtitle {
    font-size: 9pt;
    font-weight: 500;
    color: #1E293B;
    margin-top: 0.8mm;
  }

  .adm-student-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 3mm;
    padding: 3mm 4mm;
    border: 0.75pt solid #475569;
    border-radius: 2mm;
    background: rgba(226, 232, 240, 0.72);
    margin-bottom: 4.5mm;
  }

  .adm-cell {
    display: flex;
    flex-direction: column;
    text-align: left;
  }

  .adm-cell-label {
    font-size: 7.5pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #1E293B;
  }

  .adm-cell-val {
    font-size: 10pt;
    font-weight: 600;
    color: #0F172A;
    margin-top: 0.8mm;
  }

  .adm-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 4.5mm;
    background: rgba(255, 255, 255, 0.88);
    border: 0.75pt solid #1E293B;
    font-size: 9.5pt;
  }

  .adm-table th {
    background: rgba(226, 232, 240, 0.92);
    color: #0F172A;
    font-size: 8.5pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 2mm 3.5mm;
    border: 0.6pt solid #475569;
    text-align: left;
  }

  .adm-table td {
    padding: 2mm 3.5mm;
    border: 0.6pt solid #475569;
    color: #0F172A;
  }

  .adm-dept {
    font-weight: 600;
  }

  .adm-status-pill {
    display: inline-block;
    padding: 0.5mm 3mm;
    border-radius: 999px;
    font-size: 8.2pt;
    font-weight: 600;
    color: #157A4A;
    background: #ECFDF5;
    border: 0.5pt solid #A7F3D0;
  }

  .adm-body {
    font-family: "Cormorant Garamond", Georgia, serif;
    font-size: 12.6pt;
    font-weight: 500;
    line-height: 1.6;
    color: #0F172A;
    text-align: center;
    max-width: 215mm;
    margin: 3mm auto 0;
  }

  /* ---- Shared Footer & Signatories ---- */
  .cc-footer {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: end;
    gap: 8mm;
    margin-top: 3mm;
    padding: 0 8mm 1mm;
  }

  .cc-sig-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .cc-sig-space {
    height: 11mm;
    width: 48mm;
  }

  .cc-sig-rule {
    width: 52mm;
    border-top: 0.75pt solid #0F172A;
    margin-bottom: 1.5mm;
  }

  .cc-sig-name {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 9.8pt;
    font-weight: 600;
    color: #0F172A;
    line-height: 1.25;
  }

  .cc-sig-title {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 8.6pt;
    font-weight: 500;
    color: #1E293B;
    line-height: 1.25;
  }

  .cc-verify-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    padding-bottom: 0.5mm;
  }

  .cc-qr-wrap {
    display: inline-flex;
    padding: 0.8mm;
    background: #FFFFFF;
    border: 0.5pt solid #475569;
    border-radius: 1mm;
  }

  .cc-serial-line {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 7.4pt;
    color: #111827;
    margin-top: 0.8mm;
    font-variant-numeric: tabular-nums;
  }

  .cc-date-line {
    font-family: "Google Sans", Arial, sans-serif;
    font-size: 6.9pt;
    color: #1E293B;
    margin-top: 0.25mm;
    font-variant-numeric: tabular-nums;
  }

  ${screenBodyRule}
`;
}

const CERTIFICATE_GOOGLE_FONTS_LINK =
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Google+Sans:ital,GRAD,wght@0,0..200,400..700;1,0..200,400..700&family=Great+Vibes&family=Satisfy&family=UnifrakturMaguntia&display=swap" />';

export function generateClassicCertificateHtml(
  data: ClassicCertificateData,
  options: ClassicCertificateRenderOptions = {}
): string {
  const copy = resolveClassicCertificateCopy(data);
  const title = `${copy.mainTitle} - ${data.student.name} (${data.serialNumber})`;
  const orientation = isCertificatePortrait(data.certificateType) ? "portrait" : "landscape";
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    ${CERTIFICATE_GOOGLE_FONTS_LINK}
    <style>${buildCertificateCss({ pageOrientation: orientation, previewMode: options.previewMode })}</style>
  </head>
  <body>
    ${renderSingleCertificateSheetHtml(data, 0)}
  </body>
</html>`;
}

export function generateBatchClassicCertificatesHtml(
  items: ClassicCertificateData[],
  title = "Certificates Batch Print"
): string {
  if (!items.length) return "";
  const allPortrait = items.every((i) => isCertificatePortrait(i.certificateType));
  const sheets = items.map((item, idx) => renderSingleCertificateSheetHtml(item, idx)).join("\n");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    ${CERTIFICATE_GOOGLE_FONTS_LINK}
    <style>${buildCertificateCss({ pageOrientation: allPortrait ? "portrait" : "landscape" })}</style>
  </head>
  <body>
    ${sheets}
  </body>
</html>`;
}

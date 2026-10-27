import fs from "fs";
import path from "path";
import { escapeHtml } from "../src/lib/utils";
import {
  calculateSubjectGrade,
  calculateStudentSemesterSummary,
  sortAndRankStudentResults,
  getPositionSuffix,
  type StudentSubjectCalculation,
  type StudentRankedResult,
} from "../src/lib/academic-calculator";
import type { Subject, Student, Mark } from "../src/lib/database.types";

const OUT_DIR = path.resolve("./scratch/test-docs");

const mockSchool = {
  name: "Ideal Academy High School",
  address: "12/A College Road, Dhanmondi, Dhaka-1205",
  phone: "+880 1712-345678",
  email: "info@idealacademy.edu.bd",
  logo_url: "",
};

const mockSubjects: Subject[] = [
  { id: "s1", name: "Bangla", full_marks: 100, is_optional: false } as Subject,
  { id: "s2", name: "English", full_marks: 100, is_optional: false } as Subject,
  { id: "s3", name: "Mathematics", full_marks: 100, is_optional: false } as Subject,
  { id: "s4", name: "General Science", full_marks: 100, is_optional: false } as Subject,
  { id: "s5", name: "Social Science", full_marks: 100, is_optional: false } as Subject,
  { id: "s6", name: "Religion & Moral Ed.", full_marks: 100, is_optional: false } as Subject,
  { id: "s7", name: "Higher Mathematics (4th)", full_marks: 100, is_optional: true } as Subject,
];

const mockStudents: Student[] = [
  { id: "st1", name: "Tanzir Ahmed Al-Amin", roll: "01", class_id: "c1", section_id: "sec1" } as Student,
  { id: "st2", name: "Afrina Jahan Chowdhury", roll: "02", class_id: "c1", section_id: "sec1" } as Student,
  { id: "st3", name: "Sayed Mohammad Mustafizur Rahman", roll: "03", class_id: "c1", section_id: "sec1" } as Student,
  { id: "st4", name: "Nusrat Fariha", roll: "04", class_id: "c1", section_id: "sec1" } as Student,
  { id: "st5", name: "Raihan Kabir", roll: "05", class_id: "c1", section_id: "sec1" } as Student,
];

// Generate results
const studentMarks = [
  [92, 88, 95, 90, 85, 94, 98], // Top
  [80, 82, 85, 78, 80, 88, 85],
  [70, 72, 75, 68, 74, 80, 75],
  [55, 60, 58, 62, 59, 65, 60],
  [45, 50, 28, 48, 52, 55, 50], // Fail in math (28)
];

const results: StudentRankedResult[] = mockStudents.map((st, idx) => {
  const marks = studentMarks[idx];
  const calcs: StudentSubjectCalculation[] = mockSubjects.map((sub, i) => {
    const obt = marks[i];
    const gr = calculateSubjectGrade(obt, sub.full_marks);
    return {
      subject: sub,
      mark: { marks_obtained: obt } as unknown as Mark,
      grade: gr.grade,
      gradePoint: gr.gradePoint,
      effectiveFullMarks: sub.full_marks,
      weightedObtained: obt,
      weightedFull: sub.full_marks,
    };
  });
  const res = calculateStudentSemesterSummary(st, calcs, mockSubjects);
  res.attendanceCount = 22 - idx;
  return res;
});

const rankedResults = sortAndRankStudentResults(results);

// 1. Generate Result Card HTML for Student 1
function generateCard(r: StudentRankedResult): string {
  const cn = "Class 10";
  const sn = "Science A";
  const en = "Annual Examination 2026";
  const studentName = escapeHtml(r.student.name);
  const studentRoll = escapeHtml(r.student.roll);
  const schoolName = escapeHtml(mockSchool.name);
  const schoolAddress = escapeHtml(mockSchool.address);
  const schoolPhone = escapeHtml(mockSchool.phone);
  const schoolEmail = escapeHtml(mockSchool.email);
  const schoolHeaderMeta = [
    schoolAddress,
    `Phone: <span class="num">${schoolPhone}</span>`,
    `Email: ${schoolEmail}`,
  ].join(" &bull; ");

  const hasOptional = r.subjects.some((s) => s.subject.is_optional);

  const marksRows = r.subjects.map((sc, i) => {
    const isOpt = sc.subject.is_optional;
    return `<tr class="${i % 2 === 0 ? "e" : "o"}">
      <td style="text-align:center" class="num">${i + 1}</td>
      <td style="font-weight:600">${escapeHtml(sc.subject.name)}${isOpt ? ' <span style="font-size:7.5pt;color:#155E47;font-weight:700;">(4th)</span>' : ""}</td>
      <td style="text-align:center" class="num">${sc.effectiveFullMarks}</td>
      <td style="text-align:center;font-weight:700" class="num">${sc.weightedObtained}</td>
      <td style="text-align:center;font-weight:700" class="num">${sc.gradePoint.toFixed(2)}</td>
      <td style="text-align:center;font-weight:700;${sc.grade === "F" ? "color:#dc2626;" : ""}">${sc.grade}</td>
    </tr>`;
  }).join("");

  const css = `
@import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap');
:root {
    --p-font-serif: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    --p-font-sans: 'Source Sans 3', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
* { margin:0; padding:0; box-sizing:border-box; font-family: var(--p-font-sans); }
body { color: #111111; background: #ffffff; font-size: 10pt; line-height: 1.4; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
.rc-view { max-width: 720px; margin: 0 auto; padding: 6mm 8mm; }
.hdr { text-align: center; margin-bottom: 2mm; }
.hdr h1 { font-size: 16pt; font-weight: 700; color: #111111; text-transform: uppercase; letter-spacing: 0.3px; line-height: 1.2; }
.hdr .ad { font-size: 8.5pt; font-weight: 500; color: #333333; margin-top: 1mm; }
.pd-double-rule { position: relative; width: 100%; margin-top: 2.5mm; margin-bottom: 3.5mm; border-top: 1pt solid #111111; }
.tbar { text-align: center; margin-top: 1.5mm; margin-bottom: 3.5mm; }
.tbar h2 { font-size: 13.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #111111; line-height: 1.25; }
.tbar .en { font-size: 9.5pt; font-weight: 700; color: #155E47; margin-top: 1mm; }
.tbar .yr { font-size: 8.5pt; font-weight: 600; color: #555555; margin-top: 0.5mm; }
.title-accent { width: 30mm; height: 1.2mm; background-color: #155E47; margin: 1.5mm auto 0 auto; border-radius: 0.5px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
.itbl { width: 100%; border-collapse: collapse; margin: 3mm 0 4mm 0; font-size: 9pt; border: 0.75pt solid #111111; }
.itbl td { padding: 1.8mm 2.5mm; border: 0.25pt solid #CBD5E1; color: #111111; }
.itbl .lb { background: #F2F2F2 !important; color: #333333; width: 22%; font-weight: 600; text-transform: uppercase; font-size: 8pt; letter-spacing: 0.02em; border-right: 0.25pt solid #CBD5E1; }
.itbl .vl { font-weight: 700; width: 28%; color: #111111; }
.slabel { font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #333333; margin-bottom: 1.5mm; margin-top: 3.5mm; }
.mtbl { width: 100%; border-collapse: collapse; margin-bottom: 3.5mm; font-size: 9pt; border: 0.75pt solid #111111; font-variant-numeric: tabular-nums; }
.mtbl th { background: #F2F2F2 !important; color: #111111 !important; padding: 1.8mm 2.5mm; border: 0.35pt solid #666666; border-bottom: 0.75pt solid #111111; font-size: 8.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.03em; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
.mtbl td { padding: 1.6mm 2.5mm; border: 0.25pt solid #CBD5E1; font-size: 9pt; color: #111111; font-weight: 500; }
.mtbl tr.e { background: #ffffff; }
.mtbl tr.o { background: #fafafa; }
.stbl { width: 100%; border-collapse: collapse; border: 0.75pt solid #111111; margin-bottom: 3.5mm; background: #ffffff; font-variant-numeric: tabular-nums; }
.stbl td { padding: 2mm 2.5mm; text-align: center; border-right: 0.35pt solid #666666; background: #ffffff; color: #111111; }
.stbl td:last-child { border-right: none; }
.sl { font-size: 8pt; font-weight: 700; color: #555555; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 1mm; }
.sv { font-size: 14pt; font-weight: 800; color: #111111; font-variant-numeric: tabular-nums; }
.sv-accent { color: #155E47 !important; }
.sigs { width: 100%; table-layout: fixed; margin-top: 7mm; border-collapse: collapse; }
.sigs td { text-align: center; vertical-align: bottom; color: #111111; padding: 0 4mm; }
.sig-space { height: 16mm; }
.sigb { width: 45mm; margin: 0 auto; border-top: 0.5pt solid #111111; padding-top: 1.5mm; font-size: 9pt; font-weight: 700; color: #111111; }
.pd-footer { margin-top: 6mm; padding-top: 2mm; border-top: 0.25pt solid #666666; display: flex; justify-content: space-between; align-items: center; font-size: 8pt; color: #555555; }
`;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Report Card - ${studentName}</title><style>${css}</style></head>
<body><div class="rc-view">
<div class="hdr">
  <h1>${schoolName}</h1>
  <div class="ad">${schoolHeaderMeta}</div>
</div>
<div class="pd-double-rule"></div>
<div class="tbar">
  <h2>Academic Report Card</h2>
  <div class="en">${en}</div>
  <div class="yr">Academic Session: <span class="num">2026</span></div>
  <div class="title-accent"></div>
</div>
<table class="itbl">
  <tr><td class="lb">Student Name</td><td class="vl">${studentName}</td><td class="lb">Class</td><td class="vl">${cn}</td></tr>
  <tr><td class="lb">Roll No.</td><td class="vl num">${studentRoll}</td><td class="lb">Section</td><td class="vl">${sn}</td></tr>
  <tr><td class="lb">Position</td><td class="vl num">${getPositionSuffix(r.position)}</td><td class="lb">Total Students</td><td class="vl num">${results.length}</td></tr>
</table>
<div class="slabel">Academic Marks Details</div>
<table class="mtbl">
  <thead>
    <tr>
      <th style="width:36px;text-align:center">#</th>
      <th style="text-align:left">Subject Name</th>
      <th style="text-align:center">Full Marks</th>
      <th style="text-align:center">Obtained</th>
      <th style="text-align:center">Grade Point</th>
      <th style="text-align:center">Letter Grade</th>
    </tr>
  </thead>
  <tbody>${marksRows}</tbody>
</table>
<table class="stbl">
  <tr>
    <td style="width:${hasOptional ? "20%" : "25%"}"><div class="sl">Total Marks</div><div class="sv">${r.totalMarks}/${r.totalFullMarks}</div></td>
    <td style="width:${hasOptional ? "20%" : "25%"}"><div class="sl">Percentage</div><div class="sv">${r.percentage.toFixed(2)}%</div></td>
    ${hasOptional ? `<td style="width:20%"><div class="sl">Base GPA</div><div class="sv">${r.baseGpa.toFixed(2)}</div></td>` : ""}
    <td style="width:${hasOptional ? "20%" : "25%"}"><div class="sl">${hasOptional ? "Final GPA" : "GPA"}</div><div class="sv sv-accent">${r.displayGpa.toFixed(2)}</div></td>
    <td style="width:${hasOptional ? "20%" : "25%"}"><div class="sl">Grade</div><div class="sv">${r.grade}</div></td>
  </tr>
</table>
<table class="sigs">
  <tr>
    <td><div class="sig-space"></div><div class="sigb">Class Teacher</div></td>
    <td><div class="sig-space"></div><div class="sigb">Principal</div></td>
    <td><div class="sig-space"></div><div class="sigb">Guardian</div></td>
  </tr>
</table>
<div class="pd-footer">
  <span>Document ID: RC-2026-1001-01</span>
  <span>Printed: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}</span>
  <span>Page 1 of 1</span>
</div>
</div></body></html>`;
}

// 2. Generate Tabulation Sheet HTML
function generateTabulation(ranked: StudentRankedResult[]): string {
  const schoolName = escapeHtml(mockSchool.name);
  const schoolAddress = escapeHtml(mockSchool.address);
  const schoolPhone = escapeHtml(mockSchool.phone);
  const schoolEmail = escapeHtml(mockSchool.email);
  const schoolHeaderMeta = [
    schoolAddress,
    `Phone: <span class="num">${schoolPhone}</span>`,
    `Email: ${schoolEmail}`,
  ].join(" &bull; ");

  const gradesList = ["A+", "A", "A-", "B", "C", "D", "F"];
  const gradeCounts: Record<string, number> = {};
  gradesList.forEach((g) => (gradeCounts[g] = 0));
  ranked.forEach((r) => {
    gradeCounts[r.grade] = (gradeCounts[r.grade] || 0) + 1;
  });

  const rows = ranked.map((r, i) => `
    <tr class="${i % 2 === 0 ? "e" : "o"}">
      <td style="font-weight:700" class="num">${escapeHtml(r.student.roll)}</td>
      <td style="text-align:left !important;font-weight:600">${escapeHtml(r.student.name)}</td>
      <td>Science A</td>
      <td style="font-weight:700" class="num">${r.totalMarks}</td>
      <td style="font-weight:700" class="num">${r.displayGpa.toFixed(2)}</td>
      <td style="font-weight:700;${r.grade === "F" ? "color:#dc2626;" : ""}">${r.grade}</td>
      <td style="font-weight:700" class="num">${getPositionSuffix(r.position)}</td>
    </tr>
  `).join("");

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tabulation Sheet - Class 10</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@300;400;500;600;700;800;900&display=swap');
@page { size: A4 portrait; margin: 8mm 10mm; }
* { margin:0; padding:0; box-sizing:border-box; font-family: 'Source Sans 3', -apple-system, BlinkMacSystemFont, sans-serif; }
body { color: #111111; background: #ffffff; font-size: 9.5pt; line-height: 1.4; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
.pg { max-width: 750px; margin: 0 auto; padding: 6mm 8mm; }
.hdr { text-align: center; margin-bottom: 2mm; }
.hdr h1 { font-size: 16pt; font-weight: 700; color: #111111; text-transform: uppercase; margin: 0; line-height: 1.2; letter-spacing: 0.3px; }
.hdr .ad { font-size: 8.5pt; color: #333333; margin-top: 1mm; }
.pd-double-rule { position: relative; width: 100%; margin-top: 2.5mm; margin-bottom: 3.5mm; border-top: 1pt solid #111111; }
.tbar { text-align: center; margin-top: 1.5mm; margin-bottom: 3.5mm; }
.tbar h2 { font-size: 13.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #111111; }
.tbar .en { font-size: 9.5pt; font-weight: 700; color: #155E47; margin-top: 1mm; }
.tbar .yr { font-size: 8.5pt; font-weight: 600; color: #555555; margin-top: 0.5mm; }
.title-accent { width: 30mm; height: 1.2mm; background-color: #155E47; margin: 1.5mm auto 0 auto; border-radius: 0.5px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; border: 0.75pt solid #111111; font-variant-numeric: tabular-nums; }
th { background: #F2F2F2 !important; color: #111111 !important; padding: 1.8mm 2.5mm; border: 0.35pt solid #666666; border-bottom: 0.75pt solid #111111; text-align: center; font-weight: 700; text-transform: uppercase; font-size: 8.5pt; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
td { text-align: center; padding: 1.6mm 2.5mm; border: 0.25pt solid #CBD5E1; color: #111111; font-weight: 500; font-size: 9pt; }
tr.e { background: #ffffff !important; }
tr.o { background: #fafafa !important; }
.sigs { width: 100%; table-layout: fixed; margin-top: 7mm; border-collapse: collapse; border: none; }
.sigs td { text-align: center; vertical-align: bottom; color: #111111; padding: 0 4mm; border: none; }
.sig-space { height: 16mm; }
.sigb { width: 45mm; margin: 0 auto; border-top: 0.5pt solid #111111; padding-top: 1.5mm; font-size: 9pt; font-weight: 700; color: #111111; }
.pd-footer { margin-top: 6mm; padding-top: 2mm; border-top: 0.25pt solid #666666; display: flex; justify-content: space-between; align-items: center; font-size: 8pt; color: #555555; }
</style>
</head><body><div class="pg">
<div class="hdr">
  <h1>${schoolName}</h1>
  <div class="ad">${schoolHeaderMeta}</div>
</div>
<div class="pd-double-rule"></div>
<div class="tbar">
  <h2>Marks Tabulation Sheet</h2>
  <div class="en">Annual Examination 2026 — Class 10 (Science A)</div>
  <div class="yr">Academic Session: 2026</div>
  <div class="title-accent"></div>
</div>
<table>
  <thead>
    <tr>
      <th style="width:45px">Roll</th>
      <th style="text-align:left !important">Student Name</th>
      <th style="width:75px">Section</th>
      <th style="width:70px">Total Marks</th>
      <th style="width:55px">GPA</th>
      <th style="width:55px">Grade</th>
      <th style="width:55px">Position</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
</table>
<div style="margin-top:14px;text-align:center;">
  <div style="font-size:8.5pt;font-weight:700;color:#333333;text-transform:uppercase;margin-bottom:6px;letter-spacing:0.05em;">Grade Performance Summary</div>
  <table style="width:100%;max-width:650px;border:0.75pt solid #111111;margin:0 auto;">
    <tr>
      <th style="background:#F2F2F2 !important;padding:5px 8px;font-size:8pt;text-align:center;">Grade</th>
      ${gradesList.map((g) => `<th style="background:#F2F2F2 !important;padding:5px 8px;font-size:8pt;text-align:center;">${g}</th>`).join("")}
      <th style="background:#F2F2F2 !important;padding:5px 8px;font-size:8pt;text-align:center;">Total</th>
    </tr>
    <tr>
      <td style="background:#F2F2F2 !important;padding:5px 8px;font-size:8pt;font-weight:700;text-align:center;">Count</td>
      ${gradesList.map((g) => `<td style="padding:5px 8px;font-size:8.5pt;font-weight:700;text-align:center;">${gradeCounts[g]}</td>`).join("")}
      <td style="background:#F2F2F2 !important;padding:5px 8px;font-size:8.5pt;font-weight:700;text-align:center;">${ranked.length}</td>
    </tr>
  </table>
</div>
<table class="sigs">
  <tr>
    <td><div class="sig-space"></div><div class="sigb">Prepared By</div></td>
    <td><div class="sig-space"></div><div class="sigb">Checked By</div></td>
    <td><div class="sig-space"></div><div class="sigb">Principal</div></td>
  </tr>
</table>
</div></body></html>`;
}

// Write Result Card & Tabulation Sheet
fs.writeFileSync(path.join(OUT_DIR, "11-result-card.html"), generateCard(rankedResults[0]));
fs.writeFileSync(path.join(OUT_DIR, "12-tabulation-sheet.html"), generateTabulation(rankedResults));

// Also generate edge cases for baseline:
// 1) Failed student result card
fs.writeFileSync(path.join(OUT_DIR, "11-result-card-failed.html"), generateCard(rankedResults[4]));
// 2) Save to baseline/ as well
fs.writeFileSync(path.resolve("./baseline/result-card-baseline.html"), generateCard(rankedResults[0]));
fs.writeFileSync(path.resolve("./baseline/result-card-failed-baseline.html"), generateCard(rankedResults[4]));
fs.writeFileSync(path.resolve("./baseline/tabulation-sheet-baseline.html"), generateTabulation(rankedResults));

console.log("Successfully generated Result Card and Tabulation Sheet into scratch/test-docs and baseline/!");

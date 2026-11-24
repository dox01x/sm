import { printHtml } from "@/lib/print-utils";
import { getMonthName } from "@/lib/finance-utils";
import { escapeHtml } from "@/lib/utils";
import { calculateSubjectGrade } from "@/lib/academic-calculator";
import { generateTuitionReceiptHtml } from "@/lib/finance-receipt-template";
import type { PaymentStatus } from "@/types/finance";
import {
  type MarksheetGradingScaleItem,
  type SchoolInfo as PrintSchoolInfo,
  renderFullHeader,
  renderMetaRow,
  renderDocTitle,
  renderSignatureBlocks,
  renderDocFooter,
  wrapInPrintHtml,
  generateMarksheetHtml,
  generateAdmitCardHtml,
} from "@/lib/print-document-builder";
import {
  PORTAL_DAY_NAMES,
  type PortalExam,
  type PortalPayment,
  type StudentPortalData,
} from "./types";

/**
 * Generates and prints an official institutional marksheet for the selected published exam.
 */
export function printPortalMarksheet(data: StudentPortalData, exam: PortalExam): void {
  if (!data?.student) return;
  const { student, schoolInfo, marks, results } = data;
  const examResult = results.find((r) => r.exam_id === exam.id);
  const examMarks = marks.filter((m) => m.exam_id === exam.id);

  const totalMarks = examMarks.reduce((sum, m) => sum + (Number(m.total) || 0), 0);
  const totalFullMarks = examMarks.reduce(
    (sum, m) => sum + (Number(m.subjects?.full_marks) || 100),
    0
  );
  const percentage =
    examResult?.percentage !== null && examResult?.percentage !== undefined
      ? Number(examResult.percentage)
      : totalFullMarks > 0
        ? (totalMarks / totalFullMarks) * 100
        : 0;
  const gpa =
    examResult?.gpa !== null && examResult?.gpa !== undefined ? Number(examResult.gpa) : 0;
  const overallGrade = examResult?.grade || (gpa > 0 ? "PASS" : "F");

  const subjectRows = examMarks.map((m) => {
    const fullM = Number(m.subjects?.full_marks) || 100;
    const passM = Number(m.subjects?.pass_marks) || Math.round(fullM * 0.33);
    const tot = Number(m.total) || 0;
    const gradeInfo = calculateSubjectGrade(tot, fullM, data.grading_rules);
    const isPassed = gradeInfo.isPass && tot >= passM;

    return {
      subjectName: m.subjects?.name || "Subject",
      fullMarks: fullM,
      passMarks: passM,
      obtainedMarks: tot,
      percentage: gradeInfo.percentage,
      grade: isPassed ? gradeInfo.grade : "F",
      gradePoint: isPassed ? gradeInfo.gradePoint : 0,
      isPassed,
    };
  });

  const isOverallPassed =
    overallGrade !== "F" &&
    gpa > 0 &&
    (subjectRows.length === 0 || subjectRows.every((s) => s.isPassed));

  const rules100 = (data.grading_rules || [])
    .filter((r) => r.marks_category === 100)
    .sort((a, b) => b.min_marks - a.min_marks);
  const gradingScale: MarksheetGradingScaleItem[] | undefined =
    rules100.length > 0
      ? rules100.map((r) => ({
          grade: r.grade,
          minPercentage: r.min_marks,
          maxPercentage: r.max_marks,
          gradePoint: r.grade_point,
        }))
      : undefined;

  const sessionYear = String(
    exam.academic_year || schoolInfo?.current_academic_year || new Date().getFullYear()
  );
  const serialNo = `TR-${sessionYear}-${String(student.roll || "01").padStart(4, "0")}`;

  const html = generateMarksheetHtml(
    (schoolInfo || null) as unknown as PrintSchoolInfo,
    {
      studentName: student.name,
      studentId: student.student_id || String(student.roll || ""),
      rollNumber: student.roll || "—",
      className: student.classes?.name || "—",
      sectionName: student.sections?.name || null,
      sessionYear,
      fatherName: student.father_name || null,
      motherName: student.mother_name || null,
      dateOfBirth: student.date_of_birth || null,
      examName: exam.name,
      totalObtained: totalMarks,
      totalFullMarks,
      percentage,
      gpa,
      overallGrade,
      isPassed: isOverallPassed,
      meritPosition: examResult?.position ?? null,
      serialNo,
      subjects: subjectRows,
      gradingScale,
      verificationCode: serialNo,
    }
  );

  printHtml(html);
}

/**
 * Generates and prints an official tuition / fee payment receipt.
 */
export function printPortalPaymentReceipt(
  data: StudentPortalData,
  payment: PortalPayment,
  format: "standard" | "dual" = "standard"
): void {
  if (!data?.student) return;
  const { student, schoolInfo } = data;

  const normalizedStatus: PaymentStatus =
    payment.status === "void" || payment.status === "voided"
      ? "void"
      : payment.status === "refunded"
        ? "refunded"
        : "completed";

  const receiptHtml = generateTuitionReceiptHtml(
    {
      receipt_number: payment.receipt_number,
      payment_date: payment.payment_date,
      payment_method: payment.payment_method || "Cash",
      fee_type: payment.fee_type || "Tuition Fee",
      amount_due: Number(payment.amount_due || payment.amount_paid || 0),
      amount_paid: Number(payment.amount_paid || 0),
      discount: Number(payment.discount || 0),
      fine: Number(payment.fine || 0),
      status: normalizedStatus,
      fee_details: payment.fee_details,
      month_name: payment.month
        ? getMonthName(payment.month) || String(payment.month)
        : undefined,
      student: {
        name: student.name,
        roll: String(student.roll || ""),
        student_id: student.student_id,
        class_name: student.classes?.name || "",
        section: student.sections?.name || "",
      },
      year: payment.year || new Date(payment.payment_date).getFullYear(),
      collected_by: "Accounts Office",
      is_computer_generated: true,
      school: {
        name: schoolInfo?.name || "Academic Institution",
        address: schoolInfo?.address || "",
        phone: schoolInfo?.phone || "",
        email: schoolInfo?.email || undefined,
        established_year: schoolInfo?.established_year || undefined,
        logo_url: schoolInfo?.logo_url,
        principal_name: schoolInfo?.principal_name || undefined,
      },
    },
    { format }
  );

  printHtml(receiptHtml);
}

/**
 * Generates and prints the weekly class timetable document.
 */
export function printPortalClassRoutine(data: StudentPortalData): void {
  if (!data?.student) return;
  const { student, schoolInfo, classRoutine } = data;
  const yearStr = String(schoolInfo?.current_academic_year || new Date().getFullYear());
  const serialNo = `ROUTINE-${(student.classes?.name || "CLASS").toUpperCase()}-${String(student.roll || "01").padStart(4, "0")}`;
  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const headerHtml = renderFullHeader(schoolInfo);
  const metaHtml = renderMetaRow({ serialNo, date: dateStr });
  const titleHtml = renderDocTitle(
    "OFFICIAL CLASS ROUTINE & WEEKLY TIMETABLE",
    `Class: ${student.classes?.name || ""} (${student.sections?.name || "All Sections"}) • Academic Session: ${yearStr}`
  );

  const studentInfoHtml = `
    <table class="pd-table" style="margin-bottom: 4mm;">
      <tbody>
        <tr>
          <td style="width: 18%; background: var(--p-fill); color: var(--p-ink-2);">Student Name</td>
          <td style="width: 32%; font-size: 10.5pt;">${escapeHtml(student.name)}</td>
          <td style="width: 18%; background: var(--p-fill); color: var(--p-ink-2);">Class & Section</td>
          <td style="width: 32%;">${escapeHtml(student.classes?.name || "")} (${escapeHtml(student.sections?.name || "All")})</td>
        </tr>
        <tr>
          <td style="background: var(--p-fill); color: var(--p-ink-2);">Roll Number</td>
          <td class="pd-num">${escapeHtml(student.roll)}</td>
          <td style="background: var(--p-fill); color: var(--p-ink-2);">Student ID</td>
          <td class="pd-num">${escapeHtml(student.student_id || student.roll)}</td>
        </tr>
      </tbody>
    </table>
  `;

  const daysWithRoutines = [0, 1, 2, 3, 4, 5].map((dIdx) => {
    const periods = classRoutine.routines.filter((r) => r.day_of_week === dIdx);
    return { dIdx, dayName: PORTAL_DAY_NAMES[dIdx], periods };
  });

  const dayRowsHtml = daysWithRoutines
    .map((d) => {
      if (d.periods.length === 0) {
        return `
          <tr>
            <td style="background: var(--p-fill); color: var(--p-ink-2); text-align: center; vertical-align: middle;">${d.dayName}</td>
            <td colspan="2" class="pd-text-center" style="color: var(--p-ink-3); font-style: italic;">No periods scheduled</td>
          </tr>
        `;
      }

      const periodCards = d.periods
        .map(
          (p, pIdx) => `
          <div style="border: 0.5pt solid var(--p-hair); border-radius: 3px; padding: 1.5mm 2.5mm; margin-bottom: 1.5mm; background: var(--p-paper);">
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.5mm;">
              <span style="font-size: 9pt; color: var(--p-ink);">${pIdx + 1}. ${escapeHtml(p.subjects?.name || "Subject")}</span>
              <span class="pd-num" style="font-size: 8pt; color: var(--p-accent);">${escapeHtml(p.start_time)} - ${escapeHtml(p.end_time)}</span>
            </div>
            <div style="font-size: 8pt; color: var(--p-ink-2);">
              Teacher: <strong>${escapeHtml(p.teachers?.name || "Assigned Teacher")}</strong>${p.rooms?.name ? ` &bull; Room: <strong class="pd-mono">${escapeHtml(p.rooms.name)}</strong>` : ""}
            </div>
          </div>
        `
        )
        .join("");

      return `
        <tr>
          <td style="width: 22%; background: var(--p-fill); text-align: center; vertical-align: top; padding-top: 3mm; font-size: 10pt;">
            ${d.dayName}
            <div style="font-size: 8pt; color: var(--p-ink-3); margin-top: 1mm;">${d.periods.length} Periods</div>
          </td>
          <td style="vertical-align: top; padding: 2.5mm 3mm;">
            ${periodCards}
          </td>
        </tr>
      `;
    })
    .join("");

  const routineTableHtml = `
    <table class="pd-table" style="margin-bottom: 5mm;">
      <thead>
        <tr style="background: var(--p-fill);">
          <th style="width: 22%; text-align: center;">Day of Week</th>
          <th style="text-align: left;">Scheduled Class Periods & Faculty Assignments</th>
        </tr>
      </thead>
      <tbody>
        ${dayRowsHtml}
      </tbody>
    </table>
  `;

  const instructionsHtml = `
    <div style="border: 0.5pt solid var(--p-hair); border-radius: 3px; padding: 2.5mm 3.5mm; margin-bottom: 5mm; background: var(--p-fill); font-size: 8.5pt;">
      <strong style="color: var(--p-ink);">Routine Guidelines:</strong>
      <span style="color: var(--p-ink-2);"> Students must arrive at the school premises at least 15 minutes before the first period commences with the required subject textbooks and exercise books. Routine is subject to administrative revision by the Academic Committee.</span>
    </div>
  `;

  const sigsHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Academic Coordinator" },
    { title: "Head Teacher / Principal", showSealCircle: true },
  ]);

  const footerHtml = renderDocFooter({
    docNo: serialNo,
    website: "Official Student Class Timetable • Verified Against Institutional Roster",
  });

  const bodyContent = `
    ${headerHtml}
    ${metaHtml}
    ${titleHtml}
    ${studentInfoHtml}
    ${routineTableHtml}
    ${instructionsHtml}
    ${sigsHtml}
    ${footerHtml}
  `;

  const html = wrapInPrintHtml({
    title: `Class_Routine_${student.classes?.name}_${student.roll}_${student.name}`,
    body: bodyContent,
    orientation: "portrait",
  });

  printHtml(html);
}

/**
 * Generates and prints the examination schedule document.
 */
export function printPortalExamRoutine(
  data: StudentPortalData,
  targetExamName?: string
): void {
  if (!data?.student) return;
  const { student, schoolInfo, examSchedules } = data;

  const uniqueExamsCount = new Set(
    examSchedules.map((s) => s.exams?.name).filter((name): name is string => Boolean(name))
  ).size;

  const relevantSchedules =
    targetExamName && targetExamName !== "all"
      ? examSchedules.filter((s) => s.exams?.name === targetExamName)
      : examSchedules;

  const examTitle =
    targetExamName && targetExamName !== "all"
      ? targetExamName
      : "Official Examination Routine";
  const yearStr = String(schoolInfo?.current_academic_year || new Date().getFullYear());
  const serialNo = `EXAM-${(student.classes?.name || "CLASS").toUpperCase()}-${String(student.roll || "01").padStart(4, "0")}`;
  const dateStr = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const headerHtml = renderFullHeader(schoolInfo);
  const metaHtml = renderMetaRow({ serialNo, date: dateStr });
  const titleHtml = renderDocTitle(
    "OFFICIAL EXAMINATION ROUTINE & HALL SCHEDULE",
    `Exam: ${examTitle} • Class: ${student.classes?.name || ""} (${student.sections?.name || "All"}) • Session: ${yearStr}`
  );

  const studentInfoHtml = `
    <table class="pd-table" style="margin-bottom: 4mm;">
      <tbody>
        <tr>
          <td style="width: 18%; background: var(--p-fill); color: var(--p-ink-2);">Candidate Name</td>
          <td style="width: 32%; font-size: 10.5pt;">${escapeHtml(student.name)}</td>
          <td style="width: 18%; background: var(--p-fill); color: var(--p-ink-2);">Class & Section</td>
          <td style="width: 32%;">${escapeHtml(student.classes?.name || "")} (${escapeHtml(student.sections?.name || "All")})</td>
        </tr>
        <tr>
          <td style="background: var(--p-fill); color: var(--p-ink-2);">Class Roll</td>
          <td class="pd-num">${escapeHtml(student.roll)}</td>
          <td style="background: var(--p-fill); color: var(--p-ink-2);">Student ID</td>
          <td class="pd-num">${escapeHtml(student.student_id || student.roll)}</td>
        </tr>
      </tbody>
    </table>
  `;

  const showExamCol = (!targetExamName || targetExamName === "all") && uniqueExamsCount > 1;

  const rowsFormattedHtml = relevantSchedules
    .map((s, idx) => {
      const d = s.exam_date ? new Date(s.exam_date) : null;
      const examDateStr = d
        ? d.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "TBA";
      return `
        <tr>
          <td class="pd-text-center pd-num">${idx + 1}</td>
          ${showExamCol ? `<td>${escapeHtml(s.exams?.name || "Exam")}</td>` : ""}
          <td>${escapeHtml(examDateStr)}</td>
          <td class="pd-text-center pd-num">${escapeHtml(s.start_time)} - ${escapeHtml(s.end_time)}</td>
          <td style="color: var(--p-ink);">${escapeHtml(s.subjects?.name || "Subject")}</td>
          <td class="pd-num">${s.subjects?.full_marks || 100}</td>
          <td class="pd-text-center pd-mono">${escapeHtml(s.rooms?.name || "Assigned Hall")}</td>
        </tr>
      `;
    })
    .join("");

  const tableHtml = `
    <table class="pd-table" style="margin-bottom: 4.5mm;">
      <thead>
        <tr style="background: var(--p-fill);">
          <th class="pd-text-center" style="width: 8mm;">#</th>
          ${showExamCol ? `<th style="width: 25mm;">Exam</th>` : ""}
          <th style="width: 32mm;">Exam Date</th>
          <th class="pd-text-center" style="width: 30mm;">Time Window</th>
          <th>Subject Name</th>
          <th class="pd-num" style="width: 20mm;">Full Marks</th>
          <th class="pd-text-center" style="width: 25mm;">Hall / Room</th>
        </tr>
      </thead>
      <tbody>
        ${rowsFormattedHtml || `<tr><td colspan="${showExamCol ? 7 : 6}" class="pd-text-center">No exam schedules announced yet.</td></tr>`}
      </tbody>
    </table>
  `;

  const instructionsHtml = `
    <div style="border: 0.5pt solid var(--p-hair); border-radius: 3px; padding: 3mm 4mm; margin-bottom: 5mm; background: var(--p-fill); font-size: 8.5pt;">
      <strong class="pd-section-title" style="color: var(--p-ink); display: block; margin-bottom: 1.5mm; font-size: 9pt;">Important Instructions for Candidates & Guardians:</strong>
      <ol style="margin: 0; padding-left: 18px; color: var(--p-ink-2); line-height: 1.5;">
        <li>Candidates must arrive at the examination hall at least 15 minutes before the scheduled start time.</li>
        <li>Student ID Card / Admit Card must be displayed clearly on the candidate's desk.</li>
        <li>Candidates must bring their own pens, pencils, geometry boxes, and necessary stationery; borrowing inside the exam hall is strictly prohibited.</li>
        <li>Mobile phones, programmable calculators, smart watches, or unauthorized papers are strictly prohibited inside the hall.</li>
      </ol>
    </div>
  `;

  const sigsHtml = renderSignatureBlocks([
    { title: "Exam Controller" },
    { title: "Class Teacher" },
    { title: "Head Teacher / Principal", showSealCircle: true },
  ]);

  const footerHtml = renderDocFooter({
    docNo: serialNo,
    website: "Official Institutional Examination Schedule • Subject to Exam Controller Regulations",
  });

  const bodyContent = `
    ${headerHtml}
    ${metaHtml}
    ${titleHtml}
    ${studentInfoHtml}
    ${tableHtml}
    ${instructionsHtml}
    ${sigsHtml}
    ${footerHtml}
  `;

  const html = wrapInPrintHtml({
    title: `Exam_Routine_${student.classes?.name}_${student.roll}_${student.name}`,
    body: bodyContent,
    orientation: "portrait",
  });

  printHtml(html);
}

/**
 * Generates and prints an official admit card for the selected exam.
 */
export function printPortalAdmitCard(
  data: StudentPortalData,
  targetExamName?: string
): void {
  if (!data?.student) return;
  const { student, schoolInfo, examSchedules } = data;

  const scheduleExamsList = Array.from(
    new Set(
      examSchedules.map((es) => es.exams?.name).filter((name): name is string => Boolean(name))
    )
  );

  const relevantSchedules =
    targetExamName && targetExamName !== "all"
      ? examSchedules.filter((s) => s.exams?.name === targetExamName)
      : examSchedules;

  const examTitle =
    targetExamName && targetExamName !== "all"
      ? targetExamName
      : scheduleExamsList[0] || "Upcoming Examination";
  const yearStr = String(schoolInfo?.current_academic_year || new Date().getFullYear());

  const scheduleItems = relevantSchedules.map((s) => {
    const d = s.exam_date
      ? new Date(s.exam_date).toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
      : "TBA";
    const start = s.start_time ? String(s.start_time).slice(0, 5) : "";
    const end = s.end_time ? String(s.end_time).slice(0, 5) : "";
    return {
      date: d,
      subject: s.subjects?.name || "Subject",
      time: start && end ? `${start} - ${end}` : start || "TBA",
      room: s.rooms?.name || undefined,
    };
  });

  const html = generateAdmitCardHtml(
    {
      examName: examTitle,
      academicYear: yearStr,
      studentName: student.name,
      fatherName: student.father_name || undefined,
      className: student.classes?.name || "—",
      sectionName: student.sections?.name || undefined,
      roll: String(student.roll || "—"),
      studentId: String(student.student_id || student.roll || ""),
      schedule: scheduleItems,
    },
    (schoolInfo || null) as unknown as PrintSchoolInfo
  );

  printHtml(html);
}

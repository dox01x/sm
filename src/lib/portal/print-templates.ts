import { printHtml } from "@/lib/print-utils";
import { formatDhakaDate, getDhakaDateString } from "@/lib/date-utils";
import {
  resolveSemesterAttendanceWindow,
  summarizeSingleStudentAttendance,
  type ExamMetaLike,
} from "@/lib/attendance/semester-attendance";
import { getMonthName } from "@/lib/finance-utils";
import { escapeHtml, sanitizeInstitutionalPhone } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import {
  calculateBoardStandardSemesterSummary,
  calculateSubjectGrade,
  DEFAULT_BOARD_SUBJECT_PAIRS,
  evaluateBoardComponentPass,
  type StudentSubjectCalculation,
  type SubjectPairConfig,
} from "@/lib/academic-calculator";
import type { Mark, Student, Subject } from "@/lib/database.types";
import { isBoardEvaluationClass } from "@/lib/class-normalization";
import { generateTuitionReceiptHtml } from "@/lib/finance-receipt-template";
import type { PaymentStatus } from "@/types/finance";
import {
  type MarksheetGradingScaleItem,
  type SchoolInfo as PrintSchoolInfo,
  renderFullHeader,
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
  const hasConfiguredFullMarks =
    examMarks.length > 0 &&
    examMarks.every((m) => {
      const fm = Number(m.effective_full_marks ?? m.subjects?.full_marks ?? 0);
      return Number.isFinite(fm) && fm > 0;
    });
  const totalFullMarksSum = examMarks.reduce((sum, m) => {
    const fm = Number(m.effective_full_marks ?? m.subjects?.full_marks ?? 0);
    return sum + (Number.isFinite(fm) && fm > 0 ? fm : 0);
  }, 0);
  const percentage =
    examResult?.percentage !== null && examResult?.percentage !== undefined
      ? Number(examResult.percentage)
      : totalFullMarksSum > 0
        ? (totalMarks / totalFullMarksSum) * 100
        : 0;
  const gpa =
    examResult?.gpa !== null && examResult?.gpa !== undefined ? Number(examResult.gpa) : 0;
  const overallGrade = examResult?.grade || (gpa > 0 ? "PASS" : "F");

  const showDetailedMarks = Boolean(
    schoolInfo?.detailed_marks && exam.exam_type !== "mct"
  );
  const isBoardStandard = Boolean(
    schoolInfo?.board_evaluation_mode === "board_standard" &&
    isBoardEvaluationClass(
      student.classes?.name,
      schoolInfo.board_evaluation_classes,
      student.classes?.numeric_value
    ) &&
    (schoolInfo.board_evaluation_exam_scope !== "specific" ||
      (schoolInfo.board_evaluation_exam_ids || []).includes(exam.id))
  );
  const enforceBoardComponentPass = Boolean(showDetailedMarks && isBoardStandard);

  const rawRows = examMarks.map((m) => {
    const rawFull = Number(m.effective_full_marks ?? m.subjects?.full_marks ?? 0);
    const fullM = Number.isFinite(rawFull) && rawFull > 0 ? rawFull : null;
    const rawPass = Number(m.effective_pass_marks ?? m.subjects?.pass_marks ?? 0);
    const passM =
      Number.isFinite(rawPass) && rawPass > 0
        ? rawPass
        : fullM !== null
          ? Math.round(fullM * 0.33 * 100) / 100
          : null;
    const tot = Number(m.total) || 0;
    const gradeInfo =
      fullM !== null
        ? calculateSubjectGrade(tot, fullM, data.grading_rules, passM ?? undefined)
        : null;
    const compCheck = enforceBoardComponentPass
      ? evaluateBoardComponentPass({
        components: m.effective_components,
        theoryObtained: m.theory,
        mcqObtained: m.mcq,
        practicalObtained: m.practical,
        totalObtained: tot,
        enforce: true,
      })
      : null;
    const isPassed = gradeInfo
      ? gradeInfo.isPass &&
      (passM === null || tot >= passM) &&
      (compCheck ? compCheck.passed : true)
      : true;

    return {
      raw: m,
      subjectId: m.subject_id || m.subjects?.id || m.id,
      subjectName: m.subjects?.name || "Subject",
      fullMarks: fullM,
      passMarks: passM,
      obtainedMarks: tot,
      theory: m.theory ?? null,
      mcq: m.mcq ?? null,
      practical: m.practical ?? null,
      failedComponents: compCheck?.failedComponents,
      percentage: gradeInfo ? gradeInfo.percentage : null,
      grade: gradeInfo ? (isPassed ? gradeInfo.grade : "F") : "—",
      gradePoint: gradeInfo ? (isPassed ? gradeInfo.gradePoint : 0) : 0,
      isPassed,
      isOptional: Boolean(m.subjects?.is_optional),
    };
  });

  // Apply Board Standard paired-subject grouping when active so paired papers render jointly
  const boardSummary =
    isBoardStandard && rawRows.length > 0
      ? (() => {
        const mockSubjects: Subject[] = rawRows.map((r) => ({
          id: r.subjectId,
          class_id: student.classes?.id || "",
          name: r.subjectName,
          full_marks: r.fullMarks ?? 0,
          pass_marks: r.passMarks ?? 0,
          has_theory: r.raw.effective_components?.hasTheory ?? r.theory !== null,
          has_mcq: r.raw.effective_components?.hasMcq ?? r.mcq !== null,
          has_practical: r.raw.effective_components?.hasPractical ?? r.practical !== null,
          theory_marks: r.raw.effective_components?.theoryMarks ?? 0,
          mcq_marks: r.raw.effective_components?.mcqMarks ?? 0,
          practical_marks: r.raw.effective_components?.practicalMarks ?? 0,
          is_optional: r.isOptional,
          group_name: null,
          created_at: "",
        }));
        const calcs: StudentSubjectCalculation[] = rawRows.map((r, idx) => ({
          subject: mockSubjects[idx],
          mark: {
            id: r.raw.id,
            student_id: student.id,
            subject_id: r.subjectId,
            exam_id: exam.id,
            academic_year: String(exam.academic_year || ""),
            theory: r.theory,
            mcq: r.mcq,
            practical: r.practical,
            total: r.obtainedMarks,
            created_at: "",
          } as Mark,
          grade: r.grade,
          gradePoint: r.gradePoint,
          effectiveFullMarks: r.fullMarks ?? 0,
          effectivePassMarks: r.passMarks ?? 0,
          weightedObtained: r.obtainedMarks,
          weightedFull: r.fullMarks ?? 0,
          componentConfig: r.raw.effective_components ?? undefined,
        }));
        const pairs =
          (schoolInfo?.board_subject_pairs as SubjectPairConfig[] | undefined) ||
          DEFAULT_BOARD_SUBJECT_PAIRS;
        return calculateBoardStandardSemesterSummary(
          { id: student.id, name: student.name, roll: String(student.roll || "") } as Student,
          calcs,
          mockSubjects,
          pairs,
          data.grading_rules,
          { enforceComponentPass: enforceBoardComponentPass }
        );
      })()
      : null;

  const subjectRows: Array<{
    subjectName: string;
    fullMarks: number | null;
    passMarks: number | null;
    obtainedMarks: number;
    theory: number | null;
    mcq: number | null;
    practical: number | null;
    failedComponents?: string[];
    percentage: number | null;
    grade: string;
    gradePoint: number;
    isPassed: boolean;
    isOptional: boolean;
    isPaired?: boolean;
    pairedGroupName?: string;
    pairedRowSpan?: number;
    pairedCombinedObtained?: number;
    pairedCombinedFullMarks?: number;
    pairedCombinedGrade?: string;
    pairedCombinedGradePoint?: number;
    pairedCombinedPassed?: boolean;
  }> = [];

  const pairedList = boardSummary?.pairedSubjects ?? [];
  const handledIds = new Set<string>();
  rawRows.forEach((r) => {
    if (handledIds.has(r.subjectId)) return;
    const pair = pairedList.find(
      (p) => p.paper1Subject.id === r.subjectId || p.paper2Subject.id === r.subjectId
    );
    if (pair) {
      const p1 = rawRows.find((x) => x.subjectId === pair.paper1Subject.id);
      const p2 = rawRows.find((x) => x.subjectId === pair.paper2Subject.id);
      const papers = [p1, p2].filter((p): p is (typeof rawRows)[number] => Boolean(p));
      papers.forEach((paper, pIdx) => {
        handledIds.add(paper.subjectId);
        subjectRows.push({
          subjectName: paper.subjectName,
          fullMarks: paper.fullMarks,
          passMarks: paper.passMarks,
          obtainedMarks: paper.obtainedMarks,
          theory: paper.theory,
          mcq: paper.mcq,
          practical: paper.practical,
          failedComponents: pair.failedComponents,
          percentage: paper.percentage,
          grade: paper.grade,
          gradePoint: paper.gradePoint,
          isPassed: paper.isPassed,
          isOptional: paper.isOptional,
          isPaired: true,
          pairedGroupName: pair.name,
          pairedRowSpan: pIdx === 0 ? papers.length : 0,
          pairedCombinedObtained: pair.totalObtained,
          pairedCombinedFullMarks: pair.totalFullMarks,
          pairedCombinedGrade: pair.grade,
          pairedCombinedGradePoint: pair.gradePoint,
          pairedCombinedPassed: pair.isPass && pair.grade !== "F",
        });
      });
    } else {
      handledIds.add(r.subjectId);
      subjectRows.push({
        subjectName: r.subjectName,
        fullMarks: r.fullMarks,
        passMarks: r.passMarks,
        obtainedMarks: r.obtainedMarks,
        theory: r.theory,
        mcq: r.mcq,
        practical: r.practical,
        failedComponents: r.failedComponents,
        percentage: r.percentage,
        grade: r.grade,
        gradePoint: r.gradePoint,
        isPassed: r.isPassed,
        isOptional: r.isOptional,
        isPaired: false,
      });
    }
  });

  const isOverallPassed = examResult
    ? overallGrade !== "F" && gpa > 0
    : subjectRows.length === 0 || subjectRows.every((s) => s.isPassed);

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
  const serialNo = generateDocumentCode("MR", { year: sessionYear });

  const examMap = new Map<string, ExamMetaLike>();
  for (const e of data.publishedExams || []) {
    examMap.set(e.id, { id: e.id, exam_type: e.exam_type, term: e.term });
  }
  for (const s of data.examSchedules || []) {
    if (s.exams?.id && !examMap.has(s.exams.id)) {
      examMap.set(s.exams.id, {
        id: s.exams.id,
        exam_type: s.exams.exam_type,
        term: s.exams.term,
      });
    }
  }
  const targetExamMeta: ExamMetaLike = examMap.get(exam.id) || {
    id: exam.id,
    exam_type: exam.exam_type,
    term: exam.term,
  };
  const attWindow = resolveSemesterAttendanceWindow({
    targetExam: targetExamMeta,
    isFinal: false,
    exams: Array.from(examMap.values()),
    schedules: (data.examSchedules || []).map((s) => ({
      exam_id: s.exam_id,
      class_id: student.classes?.id ?? null,
      exam_date: s.exam_date,
    })),
    classId: student.classes?.id ?? null,
    academicYear: sessionYear,
    todayDhaka: getDhakaDateString(),
  });
  const attSummary = summarizeSingleStudentAttendance(
    data.attendance?.records || [],
    data.attendance?.records || [],
    attWindow
  );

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
      showDetailedMarks,
      totalObtained:
        examResult?.total_marks !== null && examResult?.total_marks !== undefined
          ? Number(examResult.total_marks)
          : totalMarks,
      totalFullMarks:
        examResult?.total_full_marks !== null &&
          examResult?.total_full_marks !== undefined &&
          Number(examResult.total_full_marks) > 0
          ? Number(examResult.total_full_marks)
          : hasConfiguredFullMarks && totalFullMarksSum > 0
            ? totalFullMarksSum
            : null,
      percentage,
      gpa,
      overallGrade,
      isPassed: isOverallPassed,
      meritPosition: examResult?.position ?? null,
      totalWorkingDays: attSummary.workingDays > 0 ? attSummary.workingDays : null,
      daysPresent: attSummary.workingDays > 0 ? attSummary.present : null,
      daysAbsent: attSummary.workingDays > 0 ? attSummary.absent : null,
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
        name: schoolInfo?.name || INSTITUTION_DEFAULTS.name,
        address: schoolInfo?.address || INSTITUTION_DEFAULTS.address,
        phone: sanitizeInstitutionalPhone(schoolInfo?.phone),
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
  const serialNo = generateDocumentCode("RTN", { year: yearStr });
  const dateStr = formatDhakaDate(new Date(), {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const headerHtml = renderFullHeader(schoolInfo);
  const titleHtml = renderDocTitle("CLASS ROUTINE");
  const metaHtml = `
    <div class="pd-meta-row">
      <div><strong>STUDENT:</strong> ${escapeHtml(student.name)} &nbsp;|&nbsp; <strong>ROLL:</strong> ${escapeHtml(student.roll)}</div>
      <div><strong>CLASS:</strong> ${escapeHtml(student.classes?.name || "—")} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(student.sections?.name || "All")}</div>
      <div><strong>SESSION:</strong> ${escapeHtml(yearStr)}</div>
      <div><strong>DATE:</strong> ${escapeHtml(dateStr)}</div>
    </div>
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
            <td data-emphasis="true" style="background: var(--p-fill); color: var(--p-ink-2); text-align: center; vertical-align: middle;">${d.dayName}</td>
            <td class="pd-text-center" style="color: var(--p-ink-3); font-style: italic;">No periods scheduled</td>
          </tr>
        `;
      }

      const periodCards = d.periods
        .map(
          (p, pIdx) => `
          <div style="padding: 1.3mm 0; ${pIdx < d.periods.length - 1 ? "border-bottom: 0.35pt solid var(--p-hair);" : ""} background: transparent;">
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 0.4mm;">
              <span data-emphasis="true" style="font-size: 9pt; color: var(--p-ink);">${pIdx + 1}. ${escapeHtml(p.subjects?.name || "Subject")}</span>
              <span class="pd-num" data-emphasis="true" style="font-size: 8pt; color: var(--p-accent);">${escapeHtml(p.start_time)} - ${escapeHtml(p.end_time)}</span>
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
          <td data-emphasis="true" style="width: 22%; background: var(--p-fill); text-align: center; vertical-align: top; padding-top: 3mm; font-size: 10pt;">
            ${d.dayName}
            <div data-regular="true" style="font-size: 8pt; color: var(--p-ink-3); margin-top: 1mm;">${d.periods.length} Periods</div>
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

  const sigsHtml = renderSignatureBlocks([
    { title: "Class Teacher" },
    { title: "Academic Coordinator" },
    { title: "Principal" },
  ]);

  const footerHtml = renderDocFooter({
    docNo: serialNo,
  });

  const bodyContent = `
    ${headerHtml}
    ${titleHtml}
    ${metaHtml}
    ${routineTableHtml}
    ${sigsHtml}
    ${footerHtml}
  `;

  const html = wrapInPrintHtml({
    title: `Class_Routine_${student.classes?.name}_${student.roll}_${student.name}`,
    body: bodyContent,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school: (schoolInfo || null) as unknown as PrintSchoolInfo | null,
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
  const serialNo = generateDocumentCode("EXM", { year: yearStr });

  const headerHtml = renderFullHeader(schoolInfo);
  const titleHtml = renderDocTitle("EXAMINATION ROUTINE");
  const metaHtml = `
    <div class="pd-meta-row">
      <div><strong>CANDIDATE:</strong> ${escapeHtml(student.name)} &nbsp;|&nbsp; <strong>ROLL:</strong> ${escapeHtml(student.roll)}</div>
      <div><strong>CLASS:</strong> ${escapeHtml(student.classes?.name || "—")} &nbsp;|&nbsp; <strong>SECTION:</strong> ${escapeHtml(student.sections?.name || "All")}</div>
      <div><strong>EXAMINATION:</strong> ${escapeHtml(examTitle)}</div>
      <div><strong>SESSION:</strong> ${escapeHtml(yearStr)}</div>
    </div>
  `;

  const showExamCol = (!targetExamName || targetExamName === "all") && uniqueExamsCount > 1;

  const rowsFormattedHtml = relevantSchedules
    .map((s, idx) => {
      const examDateStr = s.exam_date
        ? formatDhakaDate(s.exam_date, {
          weekday: "short",
          day: "2-digit",
          month: "short",
          year: "numeric",
        })
        : "TBA";
      const resolvedFullMarks = s.effective_full_marks ?? s.subjects?.full_marks ?? "—";
      return `
        <tr>
          <td class="pd-text-center pd-num">${idx + 1}</td>
          ${showExamCol ? `<td>${escapeHtml(s.exams?.name || "Exam")}</td>` : ""}
          <td>${escapeHtml(examDateStr)}</td>
          <td class="pd-text-center pd-num">${escapeHtml(s.start_time)} - ${escapeHtml(s.end_time)}</td>
          <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(s.subjects?.name || "Subject")}</td>
          <td class="pd-num">${escapeHtml(String(resolvedFullMarks))}</td>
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
          <th class="pd-text-center" style="width: 25mm;">Room</th>
        </tr>
      </thead>
      <tbody>
        ${rowsFormattedHtml || `<tr><td colspan="${showExamCol ? 7 : 6}" class="pd-text-center">No exam schedules announced yet.</td></tr>`}
      </tbody>
    </table>
  `;

  const instructionsHtml = `
    <div style="border-top: 0.5pt solid var(--p-hair); padding-top: 2.5mm; margin-bottom: 5mm; font-size: 8.5pt; color: var(--p-ink-2);">
      <strong class="pd-section-title" style="color: var(--p-ink); display: block; margin-bottom: 1mm; font-size: 8.8pt;">Instructions:</strong>
      <ol style="margin: 0; padding-left: 16px; line-height: 1.45;">
        <li>Arrive at the examination hall at least 15 minutes before the scheduled start time.</li>
        <li>Bring Admit Card and required stationery; electronic devices are strictly prohibited.</li>
      </ol>
    </div>
  `;

  const sigsHtml = renderSignatureBlocks([
    { title: "Exam Controller" },
    { title: "Class Teacher" },
    { title: "Principal" },
  ]);

  const footerHtml = renderDocFooter({
    docNo: serialNo,
  });

  const bodyContent = `
    ${headerHtml}
    ${titleHtml}
    ${metaHtml}
    ${tableHtml}
    ${instructionsHtml}
    ${sigsHtml}
    ${footerHtml}
  `;

  const html = wrapInPrintHtml({
    title: `Exam_Routine_${student.classes?.name}_${student.roll}_${student.name}`,
    body: bodyContent,
    orientation: "portrait",
    theme: "minimal",
    minimalVariant: "flow",
    school: (schoolInfo || null) as unknown as PrintSchoolInfo | null,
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
    const d = s.exam_date ? formatDhakaDate(s.exam_date) : "TBA";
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
      serialNo: generateDocumentCode("ADM", { year: yearStr }),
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

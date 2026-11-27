/**
 * Shared helpers for formatting teacher notifications and building
 * Mobile SIM SMS (`sms:`) and WhatsApp (`https://wa.me/`) launch links.
 */

export type TeacherNotifyChannel = "sim_sms" | "whatsapp";

export interface ExamDutySubjectDetail {
  className: string;
  subjectName: string;
  teacherNames?: string[];
}

export interface ExamDutyMessageParams {
  schoolName?: string | null;
  teacherName: string;
  examName: string;
  examDate: string;
  formattedDate?: string;
  dayName?: string;
  shiftName?: string;
  startTime?: string;
  endTime?: string;
  roomName: string;
  studentCount?: number | null;
  seatedSummary?: string;
  subjects?: ExamDutySubjectDetail[];
}

export interface TeacherScheduleDutyItem {
  examDate: string;
  formattedDate?: string;
  dayName?: string;
  shiftName?: string;
  startTime?: string;
  endTime?: string;
  roomName: string;
  studentCount?: number | null;
  seatedSummary?: string;
  subjects?: ExamDutySubjectDetail[];
}

export interface TeacherFullScheduleMessageParams {
  schoolName?: string | null;
  teacherName: string;
  examName: string;
  duties: TeacherScheduleDutyItem[];
}

/**
 * Strips formatting characters while preserving an optional leading `+`.
 * Returns `""` when fewer than 7 digits are present.
 */
export function normalizePhoneForSms(phone: string): string {
  const trimmed = (phone || "").trim();
  if (!trimmed) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7) return "";
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Normalizes a phone number to international digits (without `+`) for `wa.me` links.
 * Bangladeshi numbers (`01XXXXXXXXX` or 10-digit `1XXXXXXXXX`) are normalized to `8801XXXXXXXXX`.
 */
export function normalizePhoneForWhatsApp(phone: string): string {
  let digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("880")) {
    // Already includes Bangladesh country code
  } else if (digits.startsWith("01") && digits.length === 11) {
    digits = `88${digits}`;
  } else if (digits.startsWith("1") && digits.length === 10) {
    digits = `880${digits}`;
  } else if (digits.startsWith("88") && !digits.startsWith("880") && digits.length === 12) {
    digits = `880${digits.slice(2)}`;
  }

  return digits.length >= 8 ? digits : "";
}

/** Builds a mobile SIM SMS URI (`sms:<phone>?body=<encoded>`). */
export function buildSimSmsUri(phone: string, message: string): string {
  const cleanPhone = normalizePhoneForSms(phone);
  if (!cleanPhone) return "";
  return `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
}

/** Builds a WhatsApp click-to-chat URL (`https://wa.me/<digits>?text=<encoded>`). */
export function buildWhatsAppUrl(phone: string, message: string): string {
  const waPhone = normalizePhoneForWhatsApp(phone);
  if (!waPhone) return "";
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
}

function resolveDateAndDay(examDate: string, formattedDate?: string, dayName?: string): {
  dateLabel: string;
  dayLabel: string;
} {
  const trimmedDate = (examDate || "").trim();
  let dateLabel = (formattedDate || "").trim();
  let dayLabel = (dayName || "").trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    const parsed = new Date(`${trimmedDate}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      if (!dateLabel) {
        dateLabel = parsed.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        });
      }
      if (!dayLabel) {
        dayLabel = parsed.toLocaleDateString("en-GB", { weekday: "long" });
      }
    }
  }

  return {
    dateLabel: dateLabel || trimmedDate || "N/A",
    dayLabel: dayLabel || "N/A",
  };
}

function formatTimeRange(startTime?: string, endTime?: string): string {
  const start = (startTime || "").trim();
  const end = (endTime || "").trim();
  if (start && end) return `${start} - ${end}`;
  if (start) return `From ${start}`;
  return "N/A";
}

function deduplicateSubjects(subjects?: ExamDutySubjectDetail[]): Array<{
  className: string;
  subjectName: string;
  teacherNames: string[];
}> {
  if (!Array.isArray(subjects) || subjects.length === 0) return [];
  const map = new Map<string, { className: string; subjectName: string; teacherNames: string[] }>();

  for (const item of subjects) {
    const className = (item.className || "").trim() || "Class";
    const subjectName = (item.subjectName || "").trim();
    if (!subjectName) continue;
    const key = `${className.toLowerCase()}::${subjectName.toLowerCase()}`;
    const existing = map.get(key) || { className, subjectName, teacherNames: [] };
    for (const tName of item.teacherNames || []) {
      const clean = (tName || "").trim();
      if (clean && !existing.teacherNames.includes(clean)) {
        existing.teacherNames.push(clean);
      }
    }
    map.set(key, existing);
  }

  return Array.from(map.values());
}

/**
 * Formats a detailed Exam Invigilation Duty notification message containing
 * shift, start/end time, date, day, hall number, exam name, subjects,
 * subject teacher names, and student count.
 */
export function buildExamDutyMessage(params: ExamDutyMessageParams): string {
  const school = (params.schoolName || "").trim() || "School";
  const teacher = (params.teacherName || "").trim() || "Faculty";
  const examName = (params.examName || "").trim() || "Examination";
  const shiftLabel = (params.shiftName || "").trim() || "Assigned Shift";
  const roomLabel = (params.roomName || "").trim() || "Assigned Hall";
  const timeLabel = formatTimeRange(params.startTime, params.endTime);
  const { dateLabel, dayLabel } = resolveDateAndDay(
    params.examDate,
    params.formattedDate,
    params.dayName
  );

  const studentLine =
    typeof params.studentCount === "number" && params.studentCount > 0
      ? params.seatedSummary
        ? `${params.studentCount} (${params.seatedSummary})`
        : String(params.studentCount)
      : "N/A";

  const uniqueSubjects = deduplicateSubjects(params.subjects);
  const subjectLines =
    uniqueSubjects.length > 0
      ? uniqueSubjects.map((sub) => {
          const teacherText =
            sub.teacherNames.length > 0 ? sub.teacherNames.join(", ") : "Not Assigned";
          return `- ${sub.className}: ${sub.subjectName} (Subject Teacher: ${teacherText})`;
        })
      : ["- N/A"];

  return [
    `${school} - Exam Invigilation Duty Notice`,
    `Dear ${teacher},`,
    `Exam: ${examName}`,
    `Date: ${dateLabel}`,
    `Day: ${dayLabel}`,
    `Shift: ${shiftLabel}`,
    `Time: ${timeLabel}`,
    `Hall No.: ${roomLabel}`,
    `Students: ${studentLine}`,
    `Exam Subject(s):`,
    ...subjectLines,
    `Please report 20 minutes before the exam starts.`,
  ].join("\n");
}

/**
 * Formats a multi-shift duty schedule message for an individual teacher.
 */
export function buildTeacherFullScheduleMessage(
  params: TeacherFullScheduleMessageParams
): string {
  const school = (params.schoolName || "").trim() || "School";
  const teacher = (params.teacherName || "").trim() || "Faculty";
  const examName = (params.examName || "").trim() || "Examination";

  const lines: string[] = [
    `${school} - Exam Duty Schedule`,
    `Dear ${teacher},`,
    `Exam: ${examName}`,
    `Total Duties: ${params.duties.length}`,
  ];

  params.duties.forEach((duty, index) => {
    const { dateLabel, dayLabel } = resolveDateAndDay(
      duty.examDate,
      duty.formattedDate,
      duty.dayName
    );
    const shiftLabel = (duty.shiftName || "").trim() || "Shift";
    const timeLabel = formatTimeRange(duty.startTime, duty.endTime);
    const roomLabel = (duty.roomName || "").trim() || "Assigned Hall";
    const studentLine =
      typeof duty.studentCount === "number" && duty.studentCount > 0
        ? duty.seatedSummary
          ? `${duty.studentCount} (${duty.seatedSummary})`
          : String(duty.studentCount)
        : "N/A";

    lines.push("");
    lines.push(
      `${index + 1}. Date: ${dateLabel} (${dayLabel}) | Shift: ${shiftLabel} (${timeLabel}) | Hall No.: ${roomLabel} | Students: ${studentLine}`
    );

    const uniqueSubjects = deduplicateSubjects(duty.subjects);
    if (uniqueSubjects.length > 0) {
      for (const sub of uniqueSubjects) {
        const teacherText =
          sub.teacherNames.length > 0 ? sub.teacherNames.join(", ") : "Not Assigned";
        lines.push(
          `   - ${sub.className}: ${sub.subjectName} (Subject Teacher: ${teacherText})`
        );
      }
    }
  });

  lines.push("");
  lines.push("Please report 20 minutes before each shift starts.");

  return lines.join("\n");
}

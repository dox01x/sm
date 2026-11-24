export const queryKeys = {
  examDashboard: (examId: string) => ["exam-dashboard", examId] as const,
  marksGrid: (
    examId: string,
    classId: string,
    sectionId: string,
    subjectId: string,
    academicYear: string
  ) => ["marks-grid", examId, classId, sectionId, subjectId, academicYear] as const,
  attendanceRoster: (
    classId: string,
    sectionId: string,
    year: number,
    month: number
  ) => ["attendance-roster", classId, sectionId, year, month] as const,
  portalClasses: () => ["portal-classes"] as const,
};

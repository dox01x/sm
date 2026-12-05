export const queryKeys = {
  examDashboard: (examId: string) => ["exam-dashboard", examId] as const,
  examScheduleRanges: () => ["exam-schedule-ranges"] as const,
  attendanceRoster: (
    classId: string,
    sectionId: string,
    year: number,
    month: number
  ) => ["attendance-roster", classId, sectionId, year, month] as const,
};

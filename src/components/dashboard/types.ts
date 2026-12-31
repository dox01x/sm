import type { DateRangePreset } from "@/lib/dashboard/dashboard-service";

export interface ActivityItem {
  id: string;
  type: "payment" | "notice" | "admission" | "attendance" | "exam" | "approval";
  title: string;
  description: string;
  timestamp: string;
  formattedTime: string;
  href?: string;
  badgeVariant?: "success" | "warning" | "default" | "destructive";
}

export interface TransactionItem {
  id: string;
  receiptNumber: string;
  studentName: string;
  roll?: string | null;
  className: string;
  feeType: string;
  amount: number;
  method: "CASH" | "ONLINE";
  rawMethod?: string;
  status: string;
  date: string;
  formattedDate: string;
}

export interface ClassDistributionItem {
  classId?: string;
  className: string;
  numericValue?: number | null;
  count: number;
}

export interface AssignedClassContext {
  class_id: string;
  section_id: string;
  class_name?: string;
  section_name?: string;
}

export interface DashboardAlert {
  id: string;
  priority: "critical" | "warning" | "info";
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}

export interface DashboardClassOption {
  id: string;
  name: string;
  numeric_value: number | null;
}

export interface UpcomingExamItem {
  subject: string;
  className: string;
  date: string;
  formattedDate: string;
  time: string | null;
}

export interface GpaDistributionItem {
  grade: string;
  count: number;
  color: string;
}

export interface PublishedNoticeItem {
  id: string;
  title: string;
  priority: string;
  createdAt: string;
  formattedDate: string;
}

export interface PendingLeaveItem {
  id: string;
  teacherName: string;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface TodayClassPreviewItem {
  id: string;
  subjectName: string;
  className: string;
  startTime: string;
  endTime: string;
}

export interface DashboardData {
  timestamp: string;
  roleContext: {
    role: string;
    assignedClasses: AssignedClassContext[];
  };
  school?: {
    name: string;
    address: string;
    phone: string;
    email: string;
    logo_url: string;
    current_academic_year: string;
  } | null;
  classes: DashboardClassOption[];
  dateBounds: {
    preset: DateRangePreset;
    startDate: string;
    endDate: string;
  };
  students: {
    totalStudents: number;
    activeStudents: number;
    newInPeriod?: number;
    genderDistribution: {
      male: number;
      female: number;
      other: number;
      unspecified?: number;
    };
    classDistribution: ClassDistributionItem[];
  };
  staff: {
    totalTeachers: number;
    totalGeneralStaff: number;
    totalEmployees: number;
  };
  attendance: {
    today: {
      dateLabel: string;
      present: number;
      absent: number;
      total: number;
      rate: number;
    };
    isWeeklyHoliday?: boolean;
    classAttendanceScope?: "today" | "period";
    periodAverageRate?: number;
    classesMarkedToday?: number;
    totalActiveClasses?: number;
    unmarkedClasses?: string[];
    classAttendance: {
      className: string;
      rate: number;
      present: number;
      total: number;
    }[];
    lowAttendanceClasses: {
      className: string;
      rate: number;
      present: number;
      total: number;
    }[];
    attendanceTrend: {
      date: string;
      formattedDate: string;
      present: number;
      absent: number;
      rate: number;
    }[];
  };
  finance?: {
    totalCollection: number;
    collectionTrendPct?: {
      pct: number;
      direction: "up" | "down" | "neutral";
      text: string;
    } | null;
    cashCollection: number;
    onlineCollection: number;
    todayCollection: number | { total: number; cash: number; online: number };
    todayCollectionBreakdown?: { total: number; cash: number; online: number };
    totalOutstandingDue: number;
    totalExpected?: number;
    totalCollectedForSession?: number;
    collectionRatePct?: number | null;
    otherIncome?: number;
    totalExpenses?: number;
    totalPayroll?: number;
    netCashflow?: number;
    dueByClass: {
      className: string;
      due: number;
      expected: number;
      collected: number;
    }[];
    totalRefunded: number;
    onlineGateways: {
      successCount: number;
      pendingCount: number;
      failedCount: number;
    };
    collectionTrend: {
      date: string;
      formattedDate: string;
      cash: number;
      online: number;
      total: number;
    }[];
    methodDistribution: {
      name: string;
      value: number;
      percentage: number;
      count: number;
      color: string;
    }[];
    recentTransactions: TransactionItem[];
  } | null;
  academic: {
    totalExams: number;
    upcomingExams: UpcomingExamItem[];
    totalResultsPublished: number;
    aPlusCount?: number;
    passRate?: number | null;
    gpaDistribution: GpaDistributionItem[];
    configuredSubjectsCount: number;
  };
  operations?: {
    pendingLeaveCount: number;
    pendingLeaves: PendingLeaveItem[];
    pendingAdmitOverrideCount?: number;
    pendingOnlinePaymentCount?: number;
    todayClassesCount?: number;
    todayClassPreview?: TodayClassPreviewItem[];
    publishedNotices: PublishedNoticeItem[];
  };
  activity: ActivityItem[];
  alerts: DashboardAlert[];
}

"use client";

import Link from "next/link";
import {
  GraduationCap,
  Users,
  CalendarCheck,
  Wallet,
  AlertCircle,
  Banknote,
  BookOpen,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface KpiCardData {
  id: string;
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  icon: LucideIcon;
  href: string;
  subLabel: string;
}

interface Props {
  role: string;
  studentsCount: number;
  staffCount: number;
  attendanceToday: {
    rate: number;
    present: number;
    absent: number;
    total: number;
  };
  financeMetrics?: {
    totalCollection: number;
    collectionTrendPct?: { pct: number; direction: "up" | "down" | "neutral"; text: string } | null;
    todayCollection: { total: number; cash: number; online: number };
    totalOutstandingDue: number;
    cashCollection: number;
    onlineCollection: number;
  } | null;
  academicMetrics?: {
    totalExams: number;
    totalResultsPublished: number;
  } | null;
}

export function KpiGrid({
  role,
  studentsCount,
  attendanceToday,
  financeMetrics,
  academicMetrics,
}: Props) {
  const studentsVal = studentsCount || 0;
  const collectionVal = financeMetrics?.totalCollection || 0;
  const dueVal = financeMetrics?.totalOutstandingDue || 0;
  const examsVal = academicMetrics?.totalExams || 0;

  const cards: KpiCardData[] = [];

  // Super Admin / Admin Dashboard KPIs: 4 primary metrics
  if (role === "super_admin" || role === "admin") {
    cards.push(
      {
        id: "kpi-students",
        label: "Total Students",
        value: studentsVal,
        icon: GraduationCap,
        href: "/students",
        subLabel: "Active enrolled learners",
      },
      {
        id: "kpi-attendance",
        label: "Today's Attendance",
        value: attendanceToday.total === 0 ? 0 : attendanceToday.rate,
        suffix: "%",
        icon: CalendarCheck,
        href: "/attendance",
        subLabel: attendanceToday.total === 0 ? "Not recorded today" : `${attendanceToday.present} Present · ${attendanceToday.absent} Absent`,
      },
      {
        id: "kpi-period-collection",
        label: "Total Collection",
        value: collectionVal,
        prefix: "BDT ",
        icon: Wallet,
        href: "/finance/payments",
        subLabel: "Collected this period",
      },
      {
        id: "kpi-outstanding-due",
        label: "Outstanding Due",
        value: dueVal,
        prefix: "BDT ",
        icon: AlertCircle,
        href: "/finance/tuition/overdue?month=all",
        subLabel: "All-time tuition balance",
      }
    );
  } else if (role === "accountant") {
    // Accountant KPIs
    cards.push(
      {
        id: "kpi-period-collection-acc",
        label: "Total Collections",
        value: collectionVal,
        prefix: "BDT ",
        icon: Wallet,
        href: "/finance/payments",
        subLabel: "Total recorded revenue",
      },
      {
        id: "kpi-today-coll",
        label: "Today's Receipts",
        value: financeMetrics?.todayCollection?.total || 0,
        prefix: "BDT ",
        icon: Banknote,
        href: "/finance/daily-closing",
        subLabel: "Collected today",
      },
      {
        id: "kpi-outstanding-acc",
        label: "Outstanding Dues",
        value: dueVal,
        prefix: "BDT ",
        icon: AlertCircle,
        href: "/finance/tuition/overdue?month=all",
        subLabel: "All-time unpaid balance",
      },
      {
        id: "kpi-students-acc",
        label: "Enrolled Students",
        value: studentsVal,
        icon: GraduationCap,
        href: "/finance/tuition/collect",
        subLabel: "Collect student fees",
      }
    );
  } else if (role === "class_teacher") {
    // Class Teacher KPIs (scoped, NO financial data)
    cards.push(
      {
        id: "kpi-my-students",
        label: "Assigned Students",
        value: studentsVal,
        icon: Users,
        href: "/students",
        subLabel: "Assigned section roster",
      },
      {
        id: "kpi-my-attendance",
        label: "Today's Attendance",
        value: attendanceToday.total === 0 ? 0 : attendanceToday.rate,
        suffix: "%",
        icon: CalendarCheck,
        href: "/attendance",
        subLabel: attendanceToday.total === 0 ? "Not recorded today" : `${attendanceToday.present} Present · ${attendanceToday.absent} Absent`,
      },
      {
        id: "kpi-teacher-exams",
        label: "Active Examinations",
        value: examsVal,
        icon: BookOpen,
        href: "/marks",
        subLabel: "Enter marks and evaluations",
      },
      {
        id: "kpi-teacher-results",
        label: "Published Results",
        value: academicMetrics?.totalResultsPublished || 0,
        icon: GraduationCap,
        href: "/results",
        subLabel: "Final grade sheets",
      }
    );
  } else {
    // Exam Controller KPIs
    cards.push(
      {
        id: "kpi-total-exams",
        label: "Active Examinations",
        value: examsVal,
        icon: BookOpen,
        href: "/exams",
        subLabel: "Configured academic terms",
      },
      {
        id: "kpi-results-pub",
        label: "Results Published",
        value: academicMetrics?.totalResultsPublished || 0,
        icon: GraduationCap,
        href: "/results",
        subLabel: "Final grade sheets",
      },
      {
        id: "kpi-exam-students",
        label: "Candidate Students",
        value: studentsVal,
        icon: Users,
        href: "/exam-configuration",
        subLabel: "Enrolled in classes",
      },
      {
        id: "kpi-attendance-exam",
        label: "Today's Attendance",
        value: attendanceToday.total === 0 ? 0 : attendanceToday.rate,
        suffix: "%",
        icon: CalendarCheck,
        href: "/attendance",
        subLabel: `${attendanceToday.present} Present · ${attendanceToday.absent} Absent`,
      }
    );
  }

  // Section 4.3 Item 2: Number Strip (Single container card with cells separated by 1px dividers)
  return (
    <div className="bg-white rounded-[8px] border border-[#E3DFD6] overflow-hidden shadow-none mb-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E3DFD6]">
        {cards.slice(0, 4).map((c) => (
          <Link
            key={c.id}
            href={c.href}
            className="group block p-5 sm:py-5 sm:px-6 hover:bg-[#FAF8F3] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#155E47]"
          >
            <div className="text-[14px] font-medium text-[#66706B] truncate">
              {c.label}
            </div>
            <div className="kpi-value font-serif text-[28px] sm:text-[30px] font-bold text-[#1C2321] leading-tight my-1 tabular-nums">
              {c.prefix && <span className="text-[18px] sm:text-[20px] font-sans font-medium text-[#4F5A56] mr-1">{c.prefix}</span>}
              <span className="font-bold">{c.value.toLocaleString()}</span>
              {c.suffix && <span className="text-[18px] sm:text-[20px] font-sans font-medium text-[#4F5A56] ml-1">{c.suffix}</span>}
            </div>
            <p className="text-[13px] text-[#66706B] truncate">
              {c.subLabel}
            </p>
          </Link>
        ))}
      </div>
    </div>
  );
}

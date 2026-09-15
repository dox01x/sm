"use client";

import Link from "next/link";
import {
  GraduationCap,
  Users,
  CalendarCheck,
  Wallet,
  ArrowUpRight,
  TrendingUp,
  TrendingDown,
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
  trend?: {
    pct: number;
    direction: "up" | "down" | "neutral";
    text: string;
  } | null;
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
  staffCount,
  attendanceToday,
  financeMetrics,
  academicMetrics,
}: Props) {
  const studentsVal = studentsCount || 0;
  const staffVal = staffCount || 0;
  const collectionVal = financeMetrics?.totalCollection || 0;
  const todayCollectionVal = financeMetrics?.todayCollection?.total || 0;
  const dueVal = financeMetrics?.totalOutstandingDue || 0;
  const examsVal = academicMetrics?.totalExams || 0;

  const cards: KpiCardData[] = [];

  // Super Admin / Admin Dashboard KPIs
  if (role === "super_admin" || role === "admin") {
    cards.push(
      {
        id: "kpi-students",
        label: "Total Students",
        value: studentsVal,
        icon: GraduationCap,
        href: "/students",
        subLabel: "Active student body",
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
        label: "Period Collection",
        value: collectionVal,
        prefix: "Tk ",
        icon: Wallet,
        href: "/finance",
        subLabel: "Total receipts in range",
        trend: financeMetrics?.collectionTrendPct,
      },
      {
        id: "kpi-due",
        label: "Outstanding Due",
        value: dueVal,
        prefix: "Tk ",
        icon: AlertCircle,
        href: "/finance/tuition/overdue",
        subLabel: "Uncollected tuition fees",
      },
      {
        id: "kpi-staff",
        label: "Faculty & Staff",
        value: staffVal,
        icon: Users,
        href: "/administration/staff",
        subLabel: "Active employees",
      }
    );
  } else if (role === "accountant") {
    // Accountant Dedicated Finance KPIs
    cards.push(
      {
        id: "kpi-today-col",
        label: "Today's Collection",
        value: todayCollectionVal,
        prefix: "Tk ",
        icon: Banknote,
        href: "/finance/daily-closing",
        subLabel: `Cash Tk ${(financeMetrics?.todayCollection?.cash || 0).toLocaleString()}`,
      },
      {
        id: "kpi-total-col",
        label: "Total Collection",
        value: collectionVal,
        prefix: "Tk ",
        icon: Wallet,
        href: "/finance",
        subLabel: "Selected period total",
        trend: financeMetrics?.collectionTrendPct,
      },
      {
        id: "kpi-due-acc",
        label: "Total Due",
        value: dueVal,
        prefix: "Tk ",
        icon: AlertCircle,
        href: "/finance/tuition/overdue",
        subLabel: "Defaulter fee balance",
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
        label: "My Class Students",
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
        label: "Scheduled Exams",
        value: examsVal,
        icon: BookOpen,
        href: "/marks",
        subLabel: "Enter term marks",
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
        subLabel: "Configured terms",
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
      }
    );
  }

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-3 ${cards.length >= 5 ? "lg:grid-cols-5" : cards.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"} gap-3 sm:gap-3.5`}>
      {cards.map((c, idx) => {
        const isLastOdd = cards.length % 2 === 1 && idx === cards.length - 1;
        return (
          <Link
            key={c.id}
            href={c.href}
            className={`group block focus-visible:outline-none ${isLastOdd ? "col-span-2 sm:col-span-1" : ""}`}
          >
            <div className="bg-card rounded-lg p-3.5 sm:p-4 border border-border shadow-xs hover:border-foreground/30 transition-all duration-150 relative overflow-hidden h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-1.5 mb-2.5">
                <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 min-w-0">
                  <c.icon size={14} className="text-muted-foreground/70 shrink-0" strokeWidth={1.8} />
                  <span className="truncate" title={c.label}>{c.label}</span>
                </span>
                <div className="flex items-center gap-1 shrink-0 ml-1">
                  {c.trend ? (
                    <span
                      className={`inline-flex items-center gap-0.5 text-[9.5px] font-mono font-medium px-1 py-0.2 rounded border ${
                        c.trend.direction === "up"
                          ? "text-success bg-success-soft border-success/30"
                          : c.trend.direction === "down"
                          ? "text-destructive bg-error-soft border-destructive/30"
                          : "text-text-muted bg-muted border-border"
                      }`}
                    >
                      {c.trend.direction === "up" ? (
                        <TrendingUp size={9} strokeWidth={2} />
                      ) : c.trend.direction === "down" ? (
                        <TrendingDown size={9} strokeWidth={2} />
                      ) : null}
                      {c.trend.text}
                    </span>
                  ) : null}
                  <ArrowUpRight size={13} className="text-muted-foreground/40 group-hover:text-foreground transition-colors" />
                </div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-semibold font-mono tracking-tight text-foreground tabular-nums flex items-baseline gap-0.5">
                  {c.prefix && <span className="text-xs sm:text-sm font-sans font-normal text-muted-foreground mr-0.5">{c.prefix}</span>}
                  <span>{c.value.toLocaleString()}</span>
                  {c.suffix && <span className="text-xs sm:text-sm font-sans font-normal text-muted-foreground ml-0.5">{c.suffix}</span>}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1 truncate" title={c.subLabel}>
                  {c.subLabel}
                </p>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

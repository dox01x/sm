"use client";

import { useEffect, useState, useRef } from "react";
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

/* ── Smooth Count-up hook ── */
function useCountUp(target: number, duration = 400) {
  const [val, setVal] = useState(target);
  const ref = useRef<number>(target);

  useEffect(() => {
    if (isNaN(target)) return;
    const start = ref.current;
    const diff = target - start;
    if (diff === 0) return;

    const startTime = performance.now();
    let animId: number;
    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + diff * eased);
      setVal(current);
      if (progress < 1) {
        animId = requestAnimationFrame(animate);
      } else {
        ref.current = target;
      }
    };
    animId = requestAnimationFrame(animate);
    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [target, duration]);

  return isNaN(target) ? 0 : val;
}

export interface KpiCardData {
  id: string;
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  icon: LucideIcon;
  href: string;
  color: string;
  bg: string;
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
  const studentsVal = useCountUp(studentsCount);
  const staffVal = useCountUp(staffCount);
  const collectionVal = useCountUp(financeMetrics?.totalCollection || 0);
  const todayCollectionVal = useCountUp(financeMetrics?.todayCollection?.total || 0);
  const dueVal = useCountUp(financeMetrics?.totalOutstandingDue || 0);
  const examsVal = useCountUp(academicMetrics?.totalExams || 0);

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
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
        subLabel: "Active student body",
      },
      {
        id: "kpi-attendance",
        label: "Today's Attendance",
        value: attendanceToday.total === 0 ? 0 : attendanceToday.rate,
        suffix: "%",
        icon: CalendarCheck,
        href: "/attendance",
        color: attendanceToday.total === 0 ? "text-text-muted" : "text-secondary",
        bg: attendanceToday.total === 0 ? "bg-muted border-border" : "bg-secondary-soft border-secondary/30",
        subLabel: attendanceToday.total === 0 ? "Not recorded today" : `${attendanceToday.present} Present · ${attendanceToday.absent} Absent`,
      },
      {
        id: "kpi-period-collection",
        label: "Period Collection",
        value: collectionVal,
        prefix: "Tk ",
        icon: Wallet,
        href: "/finance",
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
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
        color: "text-warning",
        bg: "bg-warning-soft border-warning/30",
        subLabel: "Uncollected tuition fees",
      },
      {
        id: "kpi-staff",
        label: "Faculty & Staff",
        value: staffVal,
        icon: Users,
        href: "/administration/staff",
        color: "text-secondary",
        bg: "bg-secondary-soft border-secondary/30",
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
        color: "text-secondary",
        bg: "bg-secondary-soft border-secondary/30",
        subLabel: `Cash Tk ${(financeMetrics?.todayCollection?.cash || 0).toLocaleString()}`,
      },
      {
        id: "kpi-total-col",
        label: "Total Collection",
        value: collectionVal,
        prefix: "Tk ",
        icon: Wallet,
        href: "/finance",
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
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
        color: "text-warning",
        bg: "bg-warning-soft border-warning/30",
        subLabel: "Defaulter fee balance",
      },
      {
        id: "kpi-students-acc",
        label: "Enrolled Students",
        value: studentsVal,
        icon: GraduationCap,
        href: "/finance/tuition/collect",
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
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
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
        subLabel: "Assigned section roster",
      },
      {
        id: "kpi-my-attendance",
        label: "Today's Attendance",
        value: attendanceToday.total === 0 ? 0 : attendanceToday.rate,
        suffix: "%",
        icon: CalendarCheck,
        href: "/attendance",
        color: attendanceToday.total === 0 ? "text-text-muted" : "text-secondary",
        bg: attendanceToday.total === 0 ? "bg-muted border-border" : "bg-secondary-soft border-secondary/30",
        subLabel: attendanceToday.total === 0 ? "Not recorded today" : `${attendanceToday.present} Present · ${attendanceToday.absent} Absent`,
      },
      {
        id: "kpi-teacher-exams",
        label: "Scheduled Exams",
        value: examsVal,
        icon: BookOpen,
        href: "/marks",
        color: "text-info",
        bg: "bg-info-soft border-info/30",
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
        color: "text-info",
        bg: "bg-info-soft border-info/30",
        subLabel: "Configured terms",
      },
      {
        id: "kpi-results-pub",
        label: "Results Published",
        value: academicMetrics?.totalResultsPublished || 0,
        icon: GraduationCap,
        href: "/results",
        color: "text-success",
        bg: "bg-success-soft border-success/30",
        subLabel: "Final grade sheets",
      },
      {
        id: "kpi-exam-students",
        label: "Candidate Students",
        value: studentsVal,
        icon: Users,
        href: "/exam-configuration",
        color: "text-primary",
        bg: "bg-primary-soft border-primary/20",
        subLabel: "Enrolled in classes",
      }
    );
  }

  return (
    <div className={`grid grid-cols-2 sm:grid-cols-3 ${cards.length >= 5 ? "lg:grid-cols-5" : cards.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"} gap-3 sm:gap-3.5`}>
      {cards.map((c) => (
        <Link key={c.id} href={c.href} className="group block focus-visible:outline-none">
          <div className="bg-card rounded-lg p-3.5 sm:p-4 border border-border shadow-xs hover:border-foreground/30 transition-all duration-150 relative overflow-hidden h-full flex flex-col justify-between">
            <div className="flex items-center justify-between gap-1.5 mb-2.5">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 truncate">
                <c.icon size={14} className="text-muted-foreground/70 shrink-0" strokeWidth={1.8} />
                <span className="truncate">{c.label}</span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {c.trend ? (
                  <span
                    className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-medium px-1.5 py-0.5 rounded border ${
                      c.trend.direction === "up"
                        ? "text-success bg-success-soft border-success/30"
                        : c.trend.direction === "down"
                        ? "text-destructive bg-error-soft border-destructive/30"
                        : "text-text-muted bg-muted border-border"
                    }`}
                  >
                    {c.trend.direction === "up" ? (
                      <TrendingUp size={10} strokeWidth={2} />
                    ) : c.trend.direction === "down" ? (
                      <TrendingDown size={10} strokeWidth={2} />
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
              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                {c.subLabel}
              </p>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

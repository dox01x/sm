"use client";

import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import type { DashboardData } from "./types";

interface KpiGridProps {
  role: string;
  data: DashboardData;
}

type KpiCellConfig = KpiStripItem;

export function KpiGrid({ role, data }: KpiGridProps) {
  const validRole = isValidRole(role) ? role : null;
  const resolveHref = (href: string): string | undefined => {
    const base = href.split("?")[0];
    return validRole && isNavItemVisible(validRole, base) ? href : undefined;
  };

  const { students, staff, attendance, finance, academic } = data;
  const isAcademicRole = role === "exam_controller" || role === "class_teacher";
  const showFinance = !isAcademicRole && Boolean(finance);

  const attendanceValue = attendance.isWeeklyHoliday
    ? "Holiday"
    : attendance.today.total === 0
      ? "Not marked"
      : Number.isInteger(attendance.today.rate)
        ? attendance.today.rate.toString()
        : attendance.today.rate.toFixed(1);

  const attendanceUnit =
    !attendance.isWeeklyHoliday && attendance.today.total > 0 ? "%" : undefined;

  const attendanceBadge: KpiCellConfig["badge"] = attendance.isWeeklyHoliday
    ? { text: "Friday", tone: "neutral" }
    : attendance.today.total === 0
      ? { text: "Pending", tone: "neutral" }
      : attendance.today.rate >= 80
        ? {
            text: `${attendance.today.present}/${attendance.today.total}`,
            tone: "success",
          }
        : {
            text: `${attendance.today.present}/${attendance.today.total}`,
            tone: "warning",
          };

  const activeClassCount =
    attendance.totalActiveClasses ??
    students.classDistribution.filter((c) => c.count > 0).length;

  const attendancePrimaryFact = attendance.isWeeklyHoliday
    ? "Weekly campus holiday"
    : attendance.today.total === 0
      ? activeClassCount > 0
        ? `0 of ${activeClassCount} classes marked`
        : "No active classes"
      : `${attendance.today.present} present · ${attendance.today.absent} absent`;

  const attendanceSecondaryFact =
    attendance.today.total > 0 && activeClassCount > 0
      ? `${attendance.classesMarkedToday ?? 0} of ${activeClassCount} classes marked${
          attendance.periodAverageRate && attendance.periodAverageRate > 0
            ? ` · Period avg ${attendance.periodAverageRate}%`
            : ""
        }`
      : attendance.periodAverageRate && attendance.periodAverageRate > 0
        ? `Period average ${attendance.periodAverageRate}%`
        : undefined;

  const studentGenderFact = `${students.genderDistribution.male} boys · ${students.genderDistribution.female} girls`;
  const staffFact = `${staff.totalTeachers} teachers · ${staff.totalGeneralStaff} staff`;
  const studentNewBadge =
    students.newInPeriod && students.newInPeriod > 0
      ? { text: `+${students.newInPeriod} enrolled`, tone: "accent" as const }
      : undefined;

  let cells: KpiCellConfig[] = [];

  if (showFinance && finance) {
    const todayTotal =
      typeof finance.todayCollection === "number"
        ? finance.todayCollection
        : finance.todayCollection?.total ??
          finance.todayCollectionBreakdown?.total ??
          0;

    const trend = finance.collectionTrendPct;
    const collectionBadge: KpiCellConfig["badge"] | undefined = trend
      ? {
          text: trend.text,
          tone:
            trend.direction === "up"
              ? "success"
              : trend.direction === "down"
                ? "danger"
                : "neutral",
        }
      : undefined;

    const classesWithDueCount = finance.dueByClass.filter((d) => d.due > 0).length;
    const hasConfiguredFees = (finance.totalExpected ?? 0) > 0;
    const dueBadge: KpiCellConfig["badge"] =
      !hasConfiguredFees && finance.totalOutstandingDue === 0
        ? { text: "No fees set", tone: "neutral" }
        : finance.totalOutstandingDue === 0
          ? { text: "Settled", tone: "success" }
          : finance.collectionRatePct !== null &&
              finance.collectionRatePct !== undefined
            ? { text: `${finance.collectionRatePct}% collected`, tone: "warning" }
            : { text: "Due", tone: "warning" };

    cells = [
      {
        id: "kpi-students",
        label: "Enrolled students",
        value: students.totalStudents.toLocaleString(),
        badge: studentNewBadge,
        primaryFact: studentGenderFact,
        secondaryFact: staffFact,
        href: resolveHref("/students"),
      },
      {
        id: "kpi-attendance",
        label:
          attendance.today.dateLabel === "Today"
            ? "Today's attendance"
            : `Attendance (${attendance.today.dateLabel})`,
        value: attendanceValue,
        unit: attendanceUnit,
        badge: attendanceBadge,
        primaryFact: attendancePrimaryFact,
        secondaryFact: attendanceSecondaryFact,
        href: resolveHref("/attendance"),
      },
      {
        id: "kpi-collection",
        label: "Fee collection",
        prefix: "BDT",
        value: (finance.totalCollection || 0).toLocaleString(),
        badge: collectionBadge,
        primaryFact: `Today BDT ${todayTotal.toLocaleString()}`,
        secondaryFact: `Cash BDT ${finance.cashCollection.toLocaleString()} · Digital BDT ${finance.onlineCollection.toLocaleString()}`,
        href: resolveHref("/finance/payments"),
      },
      {
        id: "kpi-dues",
        label: "Outstanding dues",
        prefix: "BDT",
        value: (finance.totalOutstandingDue || 0).toLocaleString(),
        badge: dueBadge,
        primaryFact:
          finance.totalExpected && finance.totalExpected > 0
            ? `Of BDT ${finance.totalExpected.toLocaleString()} expected`
            : "Current academic session",
        secondaryFact:
          classesWithDueCount > 0
            ? `${classesWithDueCount} class${classesWithDueCount === 1 ? "" : "es"} with pending dues`
            : hasConfiguredFees
              ? "No overdue balances"
              : "No tuition fee configured",
        href: resolveHref("/finance/tuition/overdue?month=all"),
      },
    ];
  } else if (role === "class_teacher") {
    cells = [
      {
        id: "kpi-assigned-students",
        label: "Assigned students",
        value: students.totalStudents.toLocaleString(),
        badge: studentNewBadge,
        primaryFact: studentGenderFact,
        secondaryFact: `${students.classDistribution.length} assigned class${students.classDistribution.length === 1 ? "" : "es"}`,
        href: resolveHref("/students"),
      },
      {
        id: "kpi-attendance",
        label:
          attendance.today.dateLabel === "Today"
            ? "Today's attendance"
            : `Attendance (${attendance.today.dateLabel})`,
        value: attendanceValue,
        unit: attendanceUnit,
        badge: attendanceBadge,
        primaryFact: attendancePrimaryFact,
        secondaryFact: attendanceSecondaryFact,
        href: resolveHref("/attendance"),
      },
      {
        id: "kpi-subjects",
        label: "Configured subjects",
        value: academic.configuredSubjectsCount.toLocaleString(),
        primaryFact: `${academic.totalExams} active examination${academic.totalExams === 1 ? "" : "s"}`,
        secondaryFact: "Marks entry & tabulation",
        href: resolveHref("/marks"),
      },
      {
        id: "kpi-results",
        label: "Published results",
        value: academic.totalResultsPublished.toLocaleString(),
        badge:
          academic.passRate !== null && academic.passRate !== undefined
            ? { text: `${academic.passRate}% pass`, tone: "success" }
            : undefined,
        primaryFact: `${academic.aPlusCount ?? 0} students achieved A+`,
        secondaryFact: `${academic.upcomingExams.length} upcoming paper${academic.upcomingExams.length === 1 ? "" : "s"}`,
        href: resolveHref("/results"),
      },
    ];
  } else {
    cells = [
      {
        id: "kpi-students",
        label: "Enrolled students",
        value: students.totalStudents.toLocaleString(),
        primaryFact: studentGenderFact,
        secondaryFact: staffFact,
        href: resolveHref("/students"),
      },
      {
        id: "kpi-exams",
        label: "Active examinations",
        value: academic.totalExams.toLocaleString(),
        primaryFact: `${academic.configuredSubjectsCount} configured subjects`,
        secondaryFact: "Exam definitions & rules",
        href: resolveHref("/exams"),
      },
      {
        id: "kpi-results",
        label: "Published results",
        value: academic.totalResultsPublished.toLocaleString(),
        badge:
          academic.passRate !== null && academic.passRate !== undefined
            ? { text: `${academic.passRate}% pass`, tone: "success" }
            : undefined,
        primaryFact: `${academic.aPlusCount ?? 0} students achieved A+`,
        secondaryFact: "Marksheets & GPA summary",
        href: resolveHref("/results"),
      },
      {
        id: "kpi-upcoming-papers",
        label: "Upcoming papers",
        value: academic.upcomingExams.length.toLocaleString(),
        primaryFact:
          academic.upcomingExams.length > 0
            ? `Next: ${academic.upcomingExams[0].subject} (${academic.upcomingExams[0].formattedDate})`
            : "No papers scheduled ahead",
        secondaryFact: "Exam routine",
        href: resolveHref("/administration/exam-schedule"),
      },
    ];
  }

  return <KpiStrip items={cells} ariaLabel="Key institutional metrics" />;
}

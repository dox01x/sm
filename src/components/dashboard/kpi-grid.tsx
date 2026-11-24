"use client";

import { useRouter } from "next/navigation";
import { AnimatedCounter } from "@/components/motion";
import {
  StatCardGroup,
  StatCardItem,
} from "@/components/ui/stat-card-group";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";

interface Props {
  role: string;
  studentsCount: number;
  activeStudentsCount?: number;
  staffCount: number;
  staffMetrics?: {
    totalTeachers: number;
    totalGeneralStaff: number;
    totalEmployees: number;
  };
  attendanceToday: {
    rate: number;
    present: number;
    absent: number;
    total: number;
  };
  attendanceSparkline?: number[];
  financeMetrics?: {
    totalCollection: number;
    collectionTrendPct?: {
      pct: number;
      direction: "up" | "down" | "neutral";
      text: string;
    } | null;
    todayCollection: number | { total: number; cash: number; online: number };
    todayCollectionBreakdown?: { total: number; cash: number; online: number };
    totalOutstandingDue: number;
    cashCollection: number;
    onlineCollection: number;
    collectionTrend?: { total: number }[];
  } | null;
  academicMetrics?: {
    totalExams: number;
    totalResultsPublished: number;
    configuredSubjectsCount?: number;
  } | null;
}

export function KpiGrid({
  role,
  studentsCount,
  activeStudentsCount,
  staffCount,
  staffMetrics,
  attendanceToday,
  attendanceSparkline,
  financeMetrics,
  academicMetrics,
}: Props) {
  const router = useRouter();
  const validRole = isValidRole(role) ? role : null;

  const safeNav = (href: string) => {
    const basePath = href.split("?")[0];
    const target =
      validRole && isNavItemVisible(validRole, basePath) ? href : "/dashboard";
    router.push(target);
  };

  const totalStudentsVal = studentsCount || 0;
  const activeStudentsVal = activeStudentsCount ?? totalStudentsVal;
  const totalTeachersVal = staffMetrics?.totalTeachers ?? staffCount ?? 0;
  const generalStaffVal = staffMetrics?.totalGeneralStaff ?? 0;
  const attendanceRateVal =
    attendanceToday.total === 0 ? 0 : attendanceToday.rate;

  const isAcademicRole = role === "exam_controller" || role === "class_teacher";
  const showFinance = !isAcademicRole && Boolean(financeMetrics);

  const collectionSpark = financeMetrics?.collectionTrend
    ?.slice(-10)
    .map((d) => d.total);

  return (
    <section aria-label="Key Institutional Metrics">
      <StatCardGroup columns={4}>
        <StatCardItem
          label={role === "class_teacher" ? "Assigned Students" : "Active Students"}
          value={
            <AnimatedCounter
              to={activeStudentsVal}
              separator=","
              decimals={0}
              duration={0.6}
            />
          }
          delta={
            totalStudentsVal > 0
              ? `${activeStudentsVal}/${totalStudentsVal}`
              : "None"
          }
          deltaDirection={totalStudentsVal > 0 ? "up" : "flat"}
          goodDirection={totalStudentsVal > 0 ? "up" : "neutral"}
          hint="Click to open student directory"
          onClick={() => safeNav("/students")}
        />

        <StatCardItem
          label="Today's Attendance"
          value={
            <AnimatedCounter
              to={attendanceRateVal}
              decimals={Number.isInteger(attendanceRateVal) ? 0 : 1}
              duration={0.6}
            />
          }
          unit="%"
          delta={
            attendanceToday.total === 0
              ? "Pending"
              : `${attendanceToday.present}/${attendanceToday.total} present`
          }
          deltaDirection={
            attendanceToday.total === 0
              ? "flat"
              : attendanceRateVal >= 80
                ? "up"
                : "down"
          }
          goodDirection="up"
          sparkline={attendanceSparkline}
          hint={
            attendanceToday.absent > 0
              ? `${attendanceToday.absent} marked absent today`
              : "Daily register status"
          }
          onClick={() => safeNav("/attendance")}
        />

        {showFinance && financeMetrics ? (
          <>
            <StatCardItem
              label="Fee Collection"
              value={
                <AnimatedCounter
                  to={financeMetrics.totalCollection || 0}
                  separator=","
                  decimals={0}
                  duration={0.6}
                />
              }
              unit="BDT"
              delta={
                financeMetrics.collectionTrendPct?.text ??
                `Today BDT ${(
                  typeof financeMetrics.todayCollection === "number"
                    ? financeMetrics.todayCollection
                    : financeMetrics.todayCollection?.total ??
                      financeMetrics.todayCollectionBreakdown?.total ??
                      0
                ).toLocaleString()}`
              }
              deltaDirection={
                financeMetrics.collectionTrendPct?.direction === "up"
                  ? "up"
                  : financeMetrics.collectionTrendPct?.direction === "down"
                    ? "down"
                    : "flat"
              }
              goodDirection="up"
              sparkline={collectionSpark}
              hint={`Cash BDT ${financeMetrics.cashCollection.toLocaleString()} · Online BDT ${financeMetrics.onlineCollection.toLocaleString()}`}
              onClick={() => safeNav("/finance/payments")}
            />

            <StatCardItem
              label="Outstanding Dues"
              value={
                <AnimatedCounter
                  to={financeMetrics.totalOutstandingDue || 0}
                  separator=","
                  decimals={0}
                  duration={0.6}
                />
              }
              unit="BDT"
              delta={
                financeMetrics.totalOutstandingDue > 0 ? "Action needed" : "Settled"
              }
              deltaDirection={
                financeMetrics.totalOutstandingDue > 0 ? "up" : "down"
              }
              goodDirection="down"
              hint="Click to open overdue register"
              onClick={() => safeNav("/finance/tuition/overdue?month=all")}
            />
          </>
        ) : (
          <>
            <StatCardItem
              label="Faculty & Staff"
              value={
                <AnimatedCounter
                  to={totalTeachersVal}
                  separator=","
                  decimals={0}
                  duration={0.6}
                />
              }
              delta={
                generalStaffVal > 0 ? `+${generalStaffVal} staff` : "Faculty"
              }
              goodDirection="neutral"
              hint="Teachers and support personnel"
              onClick={() => safeNav("/administration/teachers-rooms")}
            />

            <StatCardItem
              label={
                role === "class_teacher" ? "Configured Subjects" : "Active Exams"
              }
              value={
                <AnimatedCounter
                  to={
                    role === "class_teacher"
                      ? (academicMetrics?.configuredSubjectsCount ?? 0)
                      : (academicMetrics?.totalExams ?? 0)
                  }
                  decimals={0}
                  duration={0.6}
                />
              }
              delta={
                role === "class_teacher"
                  ? `${academicMetrics?.totalExams ?? 0} exams`
                  : `${academicMetrics?.totalResultsPublished ?? 0} results`
              }
              goodDirection="up"
              hint={
                role === "class_teacher"
                  ? "Open marks tabulation"
                  : "Manage examinations"
              }
              onClick={() =>
                safeNav(role === "class_teacher" ? "/marks" : "/exams")
              }
            />
          </>
        )}
      </StatCardGroup>
    </section>
  );
}

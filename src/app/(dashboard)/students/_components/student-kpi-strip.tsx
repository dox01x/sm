"use client";

import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import { STUDENT_STATUS_META } from "@/lib/students/status";
import type {
  StudentResidenceFilter,
  StudentSchoolStats,
  StudentScopeStats,
  StudentStatusFilter,
} from "./types";

interface StudentKpiStripProps {
  schoolStats: StudentSchoolStats;
  scopeStats: StudentScopeStats;
  selectedClassName: string;
  selectedSectionLabel: string;
  sectionsCount: number;
  statusFilter: StudentStatusFilter;
  residenceFilter: StudentResidenceFilter;
  onToggleInactiveFilter: () => void;
  onToggleResidenceFilter: (target: "residential" | "transport") => void;
}

export function StudentKpiStrip({
  schoolStats,
  scopeStats,
  selectedClassName,
  selectedSectionLabel,
  sectionsCount,
  statusFilter,
  residenceFilter,
  onToggleInactiveFilter,
  onToggleResidenceFilter,
}: StudentKpiStripProps) {
  const residentialPct =
    scopeStats.total > 0
      ? Math.round((scopeStats.residential / scopeStats.total) * 100)
      : 0;
  const transportPct =
    scopeStats.total > 0
      ? Math.round((scopeStats.transportCount / scopeStats.total) * 100)
      : 0;
  const missingPhone = Math.max(0, scopeStats.total - scopeStats.withPhone);

  const inactiveActive = statusFilter === "inactive";
  const residentialActive = residenceFilter === "residential";
  const transportActive = residenceFilter === "transport";
  const nonActiveTotal =
    schoolStats.inactiveStudents +
    schoolStats.transferredStudents +
    schoolStats.graduatedStudents;

  const statusViewLabel =
    statusFilter === "all"
      ? "All statuses"
      : STUDENT_STATUS_META[statusFilter].label;

  const inactiveSummaryParts: string[] = [];
  if (schoolStats.inactiveStudents > 0) {
    inactiveSummaryParts.push(
      `${schoolStats.inactiveStudents.toLocaleString()} inactive`
    );
  }
  if (schoolStats.transferredStudents > 0) {
    inactiveSummaryParts.push(
      `${schoolStats.transferredStudents.toLocaleString()} transferred`
    );
  }
  if (schoolStats.graduatedStudents > 0) {
    inactiveSummaryParts.push(
      `${schoolStats.graduatedStudents.toLocaleString()} graduated`
    );
  }

  const items: KpiStripItem[] = [
    {
      id: "kpi-active-enrolled",
      label: inactiveActive ? "Inactive students" : "Active enrolled",
      value: (inactiveActive
        ? schoolStats.inactiveStudents
        : schoolStats.activeStudents
      ).toLocaleString(),
      badge: inactiveActive
        ? {
            text: "Inactive view",
            tone: "warning",
          }
        : schoolStats.inactiveStudents > 0
          ? {
              text: `${schoolStats.inactiveStudents.toLocaleString()} inactive`,
              tone: "warning",
            }
          : {
              text: `${schoolStats.activeClassCount} ${schoolStats.activeClassCount === 1 ? "class" : "classes"}`,
              tone: "neutral",
            },
      primaryFact: `${schoolStats.boys.toLocaleString()} boys · ${schoolStats.girls.toLocaleString()} girls active`,
      secondaryFact: inactiveActive
        ? "Click to return to active students"
        : nonActiveTotal > 0
          ? `${inactiveSummaryParts.join(" · ")} · click to filter inactive`
          : `Across ${schoolStats.activeSectionCount} active ${schoolStats.activeSectionCount === 1 ? "section" : "sections"}`,
      active: inactiveActive,
      onClick: onToggleInactiveFilter,
    },
    {
      id: "kpi-selected-scope",
      label: selectedClassName || "Selected class",
      value: scopeStats.total.toLocaleString(),
      unit: scopeStats.total === 1 ? "student" : "students",
      badge: {
        text: selectedSectionLabel,
        tone: "accent",
        maxWidthClass: "max-w-[140px]",
      },
      primaryFact: `${scopeStats.boys.toLocaleString()} boys · ${scopeStats.girls.toLocaleString()} girls`,
      secondaryFact: `${sectionsCount} ${sectionsCount === 1 ? "section" : "sections"} · ${statusViewLabel}`,
    },
    {
      id: "kpi-residence",
      label: "Residence & boarding",
      value: scopeStats.residential.toLocaleString(),
      unit: "residential",
      badge: {
        text:
          scopeStats.residential > 0
            ? `${residentialPct}% residential`
            : "Day campus",
        tone: residentialActive
          ? "accent"
          : scopeStats.residential > 0
            ? "success"
            : "neutral",
      },
      primaryFact: `${scopeStats.nonResidential.toLocaleString()} non-residential · ${scopeStats.dayCare.toLocaleString()} day care`,
      secondaryFact: residentialActive
        ? "Filtering residential · click to clear"
        : "Click to filter residential",
      active: residentialActive,
      onClick: () => onToggleResidenceFilter("residential"),
    },
    {
      id: "kpi-transport",
      label: "Transport & contacts",
      value: scopeStats.transportCount.toLocaleString(),
      unit: "transport",
      badge: {
        text: `${transportPct}% bus`,
        tone: transportActive ? "accent" : "neutral",
      },
      primaryFact: `${scopeStats.withPhone.toLocaleString()} of ${scopeStats.total.toLocaleString()} with phone`,
      secondaryFact: transportActive
        ? "Filtering transport · click to clear"
        : missingPhone > 0
          ? `${missingPhone} missing guardian phone`
          : "All guardian contacts recorded",
      secondaryFactClassName:
        missingPhone > 0 && !transportActive
          ? "text-[var(--warning-text)]"
          : undefined,
      active: transportActive,
      onClick: () => onToggleResidenceFilter("transport"),
    },
  ];

  return <KpiStrip items={items} ariaLabel="Student directory metrics" />;
}

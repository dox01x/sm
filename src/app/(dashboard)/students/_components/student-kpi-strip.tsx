"use client";

import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import type {
  StudentResidenceFilter,
  StudentSchoolStats,
  StudentScopeStats,
} from "./types";

interface StudentKpiStripProps {
  schoolStats: StudentSchoolStats;
  scopeStats: StudentScopeStats;
  selectedClassName: string;
  selectedSectionLabel: string;
  sectionsCount: number;
  residenceFilter: StudentResidenceFilter;
  onToggleResidenceFilter: (target: "residential" | "transport") => void;
}

export function StudentKpiStrip({
  schoolStats,
  scopeStats,
  selectedClassName,
  selectedSectionLabel,
  sectionsCount,
  residenceFilter,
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

  const residentialActive = residenceFilter === "residential";
  const transportActive = residenceFilter === "transport";

  const items: KpiStripItem[] = [
    {
      id: "kpi-total-enrolled",
      label: "Total enrolled",
      value: schoolStats.totalStudents.toLocaleString(),
      badge: {
        text: `${schoolStats.activeClassCount} ${schoolStats.activeClassCount === 1 ? "class" : "classes"}`,
        tone: "neutral",
      },
      primaryFact: `${schoolStats.boys.toLocaleString()} boys · ${schoolStats.girls.toLocaleString()} girls`,
      secondaryFact: `Across ${schoolStats.activeSectionCount} active ${schoolStats.activeSectionCount === 1 ? "section" : "sections"}`,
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
      secondaryFact: `${sectionsCount} ${sectionsCount === 1 ? "section" : "sections"} in class`,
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

  return (
    <KpiStrip items={items} ariaLabel="Student directory metrics" />
  );
}

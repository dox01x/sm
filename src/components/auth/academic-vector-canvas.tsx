"use client";

import * as React from "react";
import { BookOpen, CalendarCheck, FileCheck2 } from "lucide-react";
import { getDhakaYear } from "@/components/landing/gateway-chrome";
import { INSTITUTION_DEFAULTS } from "@/config/terminology";
import type { PublicSchoolBranding } from "@/lib/supabase/public-branding";
import { cn } from "@/lib/utils";

export interface AcademicVectorCanvasProps {
  audience: "staff" | "portal";
  eyebrow?: string;
  heading?: string;
  description?: string;
  branding?: Partial<PublicSchoolBranding> | null;
  institutionName?: string | null;
  institutionLogoUrl?: string | null;
  establishedYear?: string | null;
  motto?: string;
  className?: string;
}

const STAFF_ITEMS = [
  {
    icon: CalendarCheck,
    title: "Attendance",
    text: "Take daily roll call and view monthly totals.",
  },
  {
    icon: BookOpen,
    title: "Exams and results",
    text: "Enter marks and publish term results.",
  },
  {
    icon: FileCheck2,
    title: "Fees and records",
    text: "Collect fees, pay salaries, and print certificates.",
  },
] as const;

const PORTAL_ITEMS = [
  {
    icon: CalendarCheck,
    title: "Attendance",
    text: "See daily present, late, and absent days.",
  },
  {
    icon: BookOpen,
    title: "Results",
    text: "View marksheets, grades, and admit cards.",
  },
  {
    icon: FileCheck2,
    title: "Fees and notices",
    text: "Check dues, receipts, and school notices.",
  },
] as const;

function deriveShortLocation(address: string): string {
  const parts = address
    .split(",")
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return parts.slice(-2).join(", ");
  }
  return address;
}

/**
 * Editorial institutional context column for authentication screens.
 * Strictly audience-scoped so staff and guardian surfaces remain independent.
 */
export function AcademicVectorCanvas({
  audience,
  eyebrow: _eyebrow,
  heading,
  description,
  branding,
  establishedYear,
  motto,
  className,
}: AcademicVectorCanvasProps) {
  void _eyebrow;

  const resolvedHeading =
    heading?.trim() ||
    motto?.trim() ||
    (audience === "portal" ? "Guardian Portal" : "Staff Sign In");

  const resolvedDescription =
    description?.trim() ||
    (audience === "portal"
      ? "Check attendance, results, routines, and fee receipts."
      : "Manage attendance, marks, fees, and office records.");

  const items = audience === "portal" ? PORTAL_ITEMS : STAFF_ITEMS;

  const rawEst = branding?.established_year ?? establishedYear;
  const estYear =
    rawEst?.trim().replace(/^est\.?\s*/i, "").trim() ||
    INSTITUTION_DEFAULTS.establishedYear;
  const academicSession =
    branding?.current_academic_year?.trim() || getDhakaYear();
  const eiin = branding?.eiin?.trim() || "";
  const address = branding?.address?.trim() || INSTITUTION_DEFAULTS.address;
  const shortLocation = deriveShortLocation(address);

  const facts = [
    { label: "Established", value: estYear },
    { label: "Academic session", value: academicSession },
    eiin
      ? { label: "EIIN", value: eiin }
      : { label: "Location", value: shortLocation },
  ];

  return (
    <div className={cn("bg-transparent text-foreground", className)}>
      <h1 className="gw-display text-[clamp(2.125rem,3.8vw,3.15rem)] leading-[1.06] text-foreground text-balance">
        {resolvedHeading}
      </h1>

      <p className="mt-4 max-w-[46ch] text-[16px] leading-[1.65] text-text-secondary sm:text-[17.5px]">
        {resolvedDescription}
      </p>

      <ul className="mt-8 hidden max-w-[46ch] divide-y divide-border border-t border-border lg:block">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.title} className="flex items-start gap-3.5 py-4">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--gw-tint)] text-accent-foreground">
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold leading-snug text-foreground">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[14.5px] leading-[1.55] text-text-secondary">
                  {item.text}
                </p>
              </div>
            </li>
          );
        })}
      </ul>

      <dl className="mt-8 hidden max-w-[46ch] flex-wrap gap-x-8 gap-y-3 border-t border-border pt-6 lg:flex">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-[13px] font-semibold text-text-muted">
              {fact.label}
            </dt>
            <dd className="mt-1 text-[15.5px] font-semibold text-foreground tabular-nums">
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

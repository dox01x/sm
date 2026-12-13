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
    title: "Daily registers",
    text: "Record class attendance and monitor monthly summaries.",
  },
  {
    icon: BookOpen,
    title: "Examinations and marksheets",
    text: "Enter subject marks, manage grading, and publish term results.",
  },
  {
    icon: FileCheck2,
    title: "Finance and official records",
    text: "Collect tuition fees, run payroll, and issue verified documents.",
  },
] as const;

const PORTAL_ITEMS = [
  {
    icon: CalendarCheck,
    title: "Attendance overview",
    text: "View daily presence, absences, and monthly class attendance.",
  },
  {
    icon: BookOpen,
    title: "Published report cards",
    text: "Access term examination marksheets, grades, and admit cards.",
  },
  {
    icon: FileCheck2,
    title: "Fee receipts and notices",
    text: "Review paid tuition receipts, upcoming dues, and official circulars.",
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
  eyebrow,
  heading,
  description,
  branding,
  establishedYear,
  motto,
  className,
}: AcademicVectorCanvasProps) {
  const resolvedEyebrow =
    eyebrow?.trim() ||
    (audience === "portal"
      ? "Student and guardian access"
      : "Faculty and administration");

  const resolvedHeading =
    heading?.trim() ||
    motto?.trim() ||
    (audience === "portal" ? "Guardian Portal" : "Staff Sign In");

  const resolvedDescription =
    description?.trim() ||
    (audience === "portal"
      ? "Check daily attendance, published report cards, examination admit cards, class routines, and tuition fee receipts with email verification."
      : "Sign in with your faculty or office account to manage daily attendance, examination marks, tuition records, and school administration.");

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
      <p className="text-[13.5px] font-semibold text-[var(--gw-link)]">
        {resolvedEyebrow}
      </p>

      <h1 className="gw-display mt-3 text-[clamp(2.125rem,3.8vw,3.15rem)] leading-[1.06] text-foreground text-balance">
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

      <dl className="mt-8 hidden flex-wrap gap-x-8 gap-y-3 border-t border-border pt-6 lg:flex">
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

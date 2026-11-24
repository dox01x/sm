"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { isNavItemVisible, isValidRole } from "@/lib/rbac";
import type { ClassDistributionItem } from "./types";

interface GenderDistribution {
  male: number;
  female: number;
  other: number;
  unspecified?: number;
}

interface Props {
  role?: string;
  totalStudents: number;
  classDistribution: ClassDistributionItem[];
  genderDistribution: GenderDistribution;
}

export function StudentWidgets({
  role = "admin",
  totalStudents,
  classDistribution,
  genderDistribution,
}: Props) {
  const validRole = isValidRole(role) ? role : null;
  const canViewStudents = !validRole || isNavItemVisible(validRole, "/students");
  const canViewClasses = !validRole || isNavItemVisible(validRole, "/classes");
  const maxCount = Math.max(...classDistribution.map((r) => r.count), 1);
  const malePct =
    totalStudents > 0
      ? Math.round((genderDistribution.male / totalStudents) * 100)
      : 0;
  const femalePct =
    totalStudents > 0
      ? Math.round((genderDistribution.female / totalStudents) * 100)
      : 0;
  const unassigned =
    (genderDistribution.other || 0) + (genderDistribution.unspecified || 0);
  const showUnassigned = unassigned > 0;
  const unassignedPct =
    totalStudents > 0 ? Math.round((unassigned / totalStudents) * 100) : 0;

  return (
    <section
      aria-label="Class-wise Student Distribution"
      className="bg-card rounded-xl border border-border p-5 sm:p-6 shadow-[var(--shadow-card)] flex flex-col justify-between h-full"
    >
      <div>
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-border">
          <h3 className="text-[15px] font-semibold text-foreground">
            Class-wise Students
          </h3>
          {canViewStudents && (
            <Button variant="ghost" size="xs" asChild className="h-8 gap-1 text-xs">
              <Link href="/students">
                Directory <ArrowRight className="size-3.5" strokeWidth={1.75} />
              </Link>
            </Button>
          )}
        </div>

        <div
          className={`grid ${
            showUnassigned ? "grid-cols-3" : "grid-cols-2"
          } divide-x divide-border rounded-lg bg-surface-sunken/70 border border-border/70 py-2.5 mb-4`}
        >
          <div className="px-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[10.5px] uppercase tracking-wider font-medium text-text-muted">
                Boys
              </p>
              <p className="text-base font-semibold text-foreground font-mono tabular-nums">
                {genderDistribution.male}
              </p>
            </div>
            <Badge variant="outline" className="text-[11px] tabular-nums">
              {malePct}%
            </Badge>
          </div>

          <div className="px-3.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[10.5px] uppercase tracking-wider font-medium text-text-muted">
                Girls
              </p>
              <p className="text-base font-semibold text-foreground font-mono tabular-nums">
                {genderDistribution.female}
              </p>
            </div>
            <Badge variant="outline" className="text-[11px] tabular-nums">
              {femalePct}%
            </Badge>
          </div>

          {showUnassigned && (
            <div className="px-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10.5px] uppercase tracking-wider font-medium text-text-muted">
                  Other
                </p>
                <p className="text-base font-semibold text-foreground font-mono tabular-nums">
                  {unassigned}
                </p>
              </div>
              <Badge variant="outline" className="text-[11px] tabular-nums">
                {unassignedPct}%
              </Badge>
            </div>
          )}
        </div>

        <div className="divide-y divide-border">
          {classDistribution.length === 0 ? (
            <div className="py-10 text-center text-sm text-text-muted">
              No students enrolled yet
            </div>
          ) : (
            classDistribution.map((row) => {
              const pct = maxCount > 0 ? (row.count / maxCount) * 100 : 0;
              const href =
                row.classId && row.classId !== "unassigned"
                  ? `/students?classId=${encodeURIComponent(row.classId)}`
                  : "/students";

              const content = (
                <>
                  <div className="w-24 sm:w-28 shrink-0">
                    <p
                      className={`text-[13.5px] font-medium text-foreground truncate ${
                        canViewStudents
                          ? "group-hover:text-primary transition-colors"
                          : ""
                      }`}
                    >
                      {row.className}
                    </p>
                  </div>
                  <div className="flex-1 h-1.5 rounded-full bg-surface-sunken overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{
                        width: `${Math.max(pct, row.count > 0 ? 5 : 0)}%`,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[13px] font-semibold font-mono text-foreground w-10 text-right tabular-nums ${
                      canViewStudents
                        ? "group-hover:text-primary transition-colors"
                        : ""
                    }`}
                  >
                    {row.count}
                  </span>
                </>
              );

              return canViewStudents ? (
                <Link
                  key={row.classId || row.className}
                  href={href}
                  className="group w-full flex items-center gap-3 px-2 py-2.5 min-h-[42px] rounded-lg hover:bg-surface-hover transition-colors"
                >
                  {content}
                </Link>
              ) : (
                <div
                  key={row.classId || row.className}
                  className="w-full flex items-center gap-3 px-2 py-2.5 min-h-[42px]"
                >
                  {content}
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="pt-3.5 mt-4 border-t border-border flex items-center justify-between text-[12.5px] text-text-muted">
        <span className="tabular-nums font-medium">
          {totalStudents} Total Students
        </span>
        {canViewClasses && (
          <Link
            href="/classes"
            className="font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            Classes <ArrowRight className="size-3.5" strokeWidth={1.75} />
          </Link>
        )}
      </div>
    </section>
  );
}

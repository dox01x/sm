"use client";

import Link from "next/link";
import { GraduationCap, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ClassDistributionItem {
  className: string;
  count: number;
}

interface GenderDistribution {
  male: number;
  female: number;
  other: number;
  unspecified?: number;
}

interface Props {
  totalStudents: number;
  classDistribution: ClassDistributionItem[];
  genderDistribution: GenderDistribution;
  onClassClick?: (className: string) => void;
}

export function StudentWidgets({
  totalStudents,
  classDistribution,
  genderDistribution,
  onClassClick,
}: Props) {
  const maxCount = Math.max(...classDistribution.map((r) => r.count), 1);
  const malePct = totalStudents > 0 ? Math.round((genderDistribution.male / totalStudents) * 100) : 0;
  const femalePct = totalStudents > 0 ? Math.round((genderDistribution.female / totalStudents) * 100) : 0;
  const unassigned = (genderDistribution.other || 0) + (genderDistribution.unspecified || 0);
  const showUnassigned = unassigned > 0;
  const unassignedPct = totalStudents > 0 ? Math.round((unassigned / totalStudents) * 100) : 0;

  return (
    <div className="bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">
              <GraduationCap size={16} strokeWidth={1.8} />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground tracking-tight">Enrollment by Class</h3>
              <p className="text-[11px] text-muted-foreground">Class distribution & gender split</p>
            </div>
          </div>
          <Button variant="ghost" size="xs" asChild className="gap-1 text-xs text-muted-foreground hover:text-foreground">
            <Link href="/students">
              All Students <ArrowRight size={11} />
            </Link>
          </Button>
        </div>

        {/* Gender Breakdown Strip */}
        <div className={`grid ${showUnassigned ? "grid-cols-3" : "grid-cols-2"} gap-2 my-3`}>
          <div className="p-2.5 rounded-md bg-muted/20 border border-border/50 flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-medium text-muted-foreground">Boys</p>
              <p className="text-sm font-semibold font-mono text-foreground tabular-nums">{genderDistribution.male}</p>
            </div>
            <span className="text-[10.5px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
              {malePct}%
            </span>
          </div>

          <div className="p-2.5 rounded-md bg-muted/20 border border-border/50 flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-medium text-muted-foreground">Girls</p>
              <p className="text-sm font-semibold font-mono text-foreground tabular-nums">{genderDistribution.female}</p>
            </div>
            <span className="text-[10.5px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
              {femalePct}%
            </span>
          </div>

          {showUnassigned && (
            <div className="p-2.5 rounded-md bg-muted/20 border border-border/50 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-medium text-muted-foreground">Unassigned</p>
                <p className="text-sm font-semibold font-mono text-foreground tabular-nums">{unassigned}</p>
              </div>
              <span className="text-[10.5px] font-mono font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
                {unassignedPct}%
              </span>
            </div>
          )}
        </div>

        {/* Class Bars */}
        <div className="space-y-2 mt-2">
          {classDistribution.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No students enrolled yet
            </div>
          ) : (
            classDistribution.slice(0, 5).map((row) => {
              const pct = maxCount > 0 ? (row.count / maxCount) * 100 : 0;
              return (
                <div
                  key={row.className}
                  onClick={() => onClassClick && onClassClick(row.className)}
                  className="flex items-center gap-3 p-1.5 rounded-md hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <div className="w-24 sm:w-28 shrink-0">
                    <p className="text-xs font-medium text-foreground truncate">{row.className}</p>
                  </div>
                  <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-foreground/80 transition-all duration-300"
                      style={{ width: `${Math.max(pct, row.count > 0 ? 5 : 0)}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono font-medium text-foreground w-10 text-right tabular-nums">
                    {row.count}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
        <span>{totalStudents} Enrolled Students</span>
        <Link href="/classes" className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-1">
          Manage Classes <ArrowRight size={11} />
        </Link>
      </div>
    </div>
  );
}

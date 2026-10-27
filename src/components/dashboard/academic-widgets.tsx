"use client";

import Link from "next/link";
import { BookOpen, Clock, ArrowRight, Award } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface UpcomingExamItem {
  subject: string;
  className: string;
  date: string;
  formattedDate: string;
  time: string | null;
}

interface GpaDistributionItem {
  grade: string;
  count: number;
  color: string;
}

interface Props {
  totalExams: number;
  upcomingExams: UpcomingExamItem[];
  totalResultsPublished: number;
  gpaDistribution: GpaDistributionItem[];
  configuredSubjectsCount: number;
}

export function AcademicWidgets({
  totalExams,
  upcomingExams,
  totalResultsPublished,
  gpaDistribution,
  configuredSubjectsCount,
}: Props) {
  const maxGpaCount = Math.max(...gpaDistribution.map((g) => g.count), 1);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
      {/* Upcoming Exams Card */}
      <div className="lg:col-span-6 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                <BookOpen size={16} strokeWidth={1.8} />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground tracking-tight">Upcoming Exams</h3>
                <p className="text-[11px] text-muted-foreground">Next 30 days routines</p>
              </div>
            </div>
            <Button variant="ghost" size="xs" asChild className="gap-1 text-xs text-muted-foreground hover:text-foreground">
              <Link href="/administration/exam-schedule">
                All Routines <ArrowRight size={11} />
              </Link>
            </Button>
          </div>

          <div className="space-y-2 mt-2">
            {upcomingExams.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No upcoming exams scheduled in this period
              </div>
            ) : (
              upcomingExams.slice(0, 4).map((e, i) => (
                <div key={i} className="flex items-center justify-between gap-3 p-2.5 rounded-md bg-muted/20 border border-border/50">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-foreground truncate">{e.subject}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[11px] text-muted-foreground font-mono flex items-center gap-1">
                        <Clock size={11} /> {e.formattedDate}
                      </span>
                      {e.time && (
                        <span className="text-[11px] text-muted-foreground font-mono">· {e.time}</span>
                      )}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-xs font-medium bg-background shrink-0">
                    {e.className}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
          <span>{totalExams} Exams · {configuredSubjectsCount} Subjects</span>
          <Link href="/marks" className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-1">
            Marks Entry <ArrowRight size={11} />
          </Link>
        </div>
      </div>

      {/* Grade Distribution */}
      <div className="lg:col-span-6 bg-card rounded-lg border border-border p-4 sm:p-5 shadow-xs flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground">
                <Award size={16} strokeWidth={1.8} />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground tracking-tight">Academic Performance</h3>
                <p className="text-[11px] text-muted-foreground">Grade distribution</p>
              </div>
            </div>
            <Button variant="ghost" size="xs" asChild className="gap-1 text-xs text-muted-foreground hover:text-foreground">
              <Link href="/results">
                View Results <ArrowRight size={11} />
              </Link>
            </Button>
          </div>

          <div className="space-y-1.5 mt-2">
            {totalResultsPublished === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No published result data available yet
              </div>
            ) : (
              gpaDistribution.map((g) => {
                const pct = (g.count / maxGpaCount) * 100;
                return (
                  <div key={g.grade} className="flex items-center gap-3 py-0.5 sm:py-1">
                    <span className="text-xs font-semibold text-foreground w-8 shrink-0">{g.grade}</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(pct, g.count > 0 ? 5 : 0)}%`,
                          backgroundColor: g.color || "var(--primary)",
                        }}
                      />
                    </div>
                    <span className="text-xs font-mono font-semibold text-foreground w-10 text-right tabular-nums">
                      {g.count}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
          <span>{totalResultsPublished} Student Result Records</span>
          <Link href="/results" className="font-medium text-foreground hover:text-primary transition-colors flex items-center gap-1">
            Tabulation Sheet <ArrowRight size={11} />
          </Link>
        </div>
      </div>
    </div>
  );
}

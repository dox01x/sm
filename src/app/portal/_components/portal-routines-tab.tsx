"use client";

import { useMemo, useState } from "react";
import { BookOpen, Clock, GraduationCap, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getDhakaDayIndex } from "@/lib/date-utils";
import {
  getPortalSchoolDayIndex,
  PORTAL_DAY_NAMES,
  type PortalClassRoutinePeriod,
  type PortalExamScheduleItem,
} from "@/lib/portal/types";

interface PortalClassRoutineTabProps {
  classNameLabel?: string;
  routines: PortalClassRoutinePeriod[];
  onPrintRoutine: () => void;
}

/**
 * Interactive weekly class timetable viewer with Today marker and print support.
 */
export function PortalClassRoutineTab({
  classNameLabel,
  routines,
  onPrintRoutine,
}: PortalClassRoutineTabProps) {
  const todayDayIdx = getPortalSchoolDayIndex(getDhakaDayIndex());
  const [selectedDay, setSelectedDay] = useState<number>(todayDayIdx);

  const dailyPeriods = useMemo(
    () => routines.filter((r) => r.day_of_week === selectedDay),
    [routines, selectedDay]
  );

  return (
    <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Class {classNameLabel || "General"} Weekly Routine
          </h3>
          <p className="text-xs text-text-secondary mt-0.5">
            Official periods, subject schedule, assigned teachers, and room numbers.
          </p>
        </div>
        <Button
          onClick={onPrintRoutine}
          size="default"
          className="h-11 px-4 text-xs font-medium gap-2"
        >
          <Printer className="size-4" /> Print Routine
        </Button>
      </div>

      {/* Day Selector Tabs */}
      <div className="p-3 bg-surface-sunken/50 border-b border-border flex items-center gap-2 overflow-x-auto no-scrollbar">
        {PORTAL_DAY_NAMES.map((dName, dIdx) => {
          const isSelected = selectedDay === dIdx;
          const isToday = todayDayIdx === dIdx;
          return (
            <button
              key={dName}
              type="button"
              onClick={() => setSelectedDay(dIdx)}
              className={`h-11 px-3.5 rounded-lg text-xs font-medium shrink-0 transition-colors flex items-center gap-2 cursor-pointer ${
                isSelected
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-text-secondary hover:bg-surface-hover border border-border-strong/70"
              }`}
            >
              <span>{dName}</span>
              {isToday && (
                <span
                  className={`size-2 rounded-full ${
                    isSelected ? "bg-primary-foreground" : "bg-primary"
                  }`}
                  title="Today"
                />
              )}
            </button>
          );
        })}
      </div>

      {dailyPeriods.length === 0 ? (
        <div className="p-6">
          <EmptyState
            compact
            icons={[Clock]}
            title={`No classes scheduled on ${PORTAL_DAY_NAMES[selectedDay]}`}
            description="Select another day of the school week or print the complete timetable."
          />
        </div>
      ) : (
        <div className="divide-y divide-border">
          {dailyPeriods.map((p, idx) => (
            <div
              key={p.id}
              className="p-4 sm:px-5 flex items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-9 rounded-lg bg-[var(--primary-tint)] border border-primary/20 text-primary font-mono font-semibold text-xs flex items-center justify-center shrink-0">
                  #{idx + 1}
                </div>
                <div className="min-w-0">
                  <span className="font-semibold text-foreground text-sm block leading-tight truncate">
                    {p.subjects?.name || "Subject"}
                  </span>
                  <span className="text-xs text-text-secondary block mt-0.5 truncate">
                    Teacher:{" "}
                    <strong className="font-medium text-foreground">
                      {p.teachers?.name || "Assigned"}
                    </strong>{" "}
                    {p.teachers?.designation ? `(${p.teachers.designation})` : ""}
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span className="font-mono font-semibold text-xs text-foreground px-2.5 py-1 rounded-md bg-surface-sunken border border-border block tabular-nums">
                  {p.start_time} - {p.end_time}
                </span>
                {p.rooms?.name && (
                  <span className="text-[11px] font-mono text-text-muted block mt-1">
                    Room: {p.rooms.name}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface PortalExamRoutineTabProps {
  examSchedules: PortalExamScheduleItem[];
  onPrintAdmitCard: (examName?: string) => void;
  onPrintExamRoutine: (examName?: string) => void;
}

/**
 * Exam schedule viewer with exam filter selector, hall/room display,
 * and Admit Card / Routine print actions.
 */
export function PortalExamRoutineTab({
  examSchedules,
  onPrintAdmitCard,
  onPrintExamRoutine,
}: PortalExamRoutineTabProps) {
  const [selectedExam, setSelectedExam] = useState<string>("all");

  const scheduleExamsList = useMemo(() => {
    const map = new Map<string, string>();
    for (const es of examSchedules) {
      if (es.exams?.name) {
        map.set(es.exams.name, es.exams.name);
      }
    }
    return Array.from(map.values());
  }, [examSchedules]);

  const filteredSchedules = useMemo(() => {
    if (selectedExam === "all") return examSchedules;
    return examSchedules.filter((es) => es.exams?.name === selectedExam);
  }, [examSchedules, selectedExam]);

  return (
    <section className="bg-card border border-border rounded-xl shadow-[var(--shadow-card)] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">
            Examination Schedule &amp; Routine
          </h3>
          <p className="text-xs text-text-secondary mt-0.5">
            Official dates, timings, examination halls, and subject papers.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {scheduleExamsList.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedExam("all")}
                className={`h-10 px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  selectedExam === "all"
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-text-secondary border border-border-strong/70 hover:bg-surface-hover"
                }`}
              >
                All
              </button>
              {scheduleExamsList.map((eName) => (
                <button
                  key={eName}
                  type="button"
                  onClick={() => setSelectedExam(eName)}
                  className={`h-10 px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    selectedExam === eName
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-text-secondary border border-border-strong/70 hover:bg-surface-hover"
                  }`}
                >
                  {eName}
                </button>
              ))}
            </div>
          )}
          <Button
            onClick={() => onPrintAdmitCard(selectedExam)}
            variant="outline"
            size="default"
            className="h-11 px-4 text-xs font-medium gap-2"
          >
            <GraduationCap className="size-4" /> Print Admit Card
          </Button>
          <Button
            onClick={() => onPrintExamRoutine(selectedExam)}
            size="default"
            className="h-11 px-4 text-xs font-medium gap-2"
          >
            <Printer className="size-4" /> Print Routine
          </Button>
        </div>
      </div>

      {filteredSchedules.length === 0 ? (
        <div className="p-6">
          <EmptyState
            compact
            icons={[BookOpen]}
            title="No exam schedules published"
            description="Upcoming examination timetables for this class will appear here once announced."
          />
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filteredSchedules.map((schedule, idx) => {
            const d = schedule.exam_date ? new Date(schedule.exam_date) : null;
            const dateFormatted = d
              ? d.toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "TBA";
            return (
              <div
                key={schedule.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="size-9 rounded-lg bg-[var(--primary-tint)] border border-primary/20 text-primary font-mono font-semibold text-xs flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </div>
                  <div>
                    <span className="font-semibold text-foreground text-sm block">
                      {schedule.subjects?.name || "Subject"}
                    </span>
                    <span className="text-xs text-text-secondary block mt-0.5">
                      Exam:{" "}
                      <strong className="font-medium text-foreground">
                        {schedule.exams?.name || "Examination"}
                      </strong>{" "}
                      · Full Marks: {schedule.subjects?.full_marks || 100}
                      {schedule.rooms?.name ? ` · Room: ${schedule.rooms.name}` : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                  <span className="font-medium text-[13px] text-foreground">
                    {dateFormatted}
                  </span>
                  <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-surface-sunken border border-border text-text-secondary tabular-nums">
                    {schedule.start_time} - {schedule.end_time}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

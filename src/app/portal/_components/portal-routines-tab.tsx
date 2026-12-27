"use client";

import { useMemo, useState } from "react";
import { BookOpen, Clock, GraduationCap, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDhakaDate, getDhakaDayIndex } from "@/lib/date-utils";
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
    <section className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            Class {classNameLabel || "General"} routine
          </h2>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <Select
            value={String(selectedDay)}
            onValueChange={(v) => setSelectedDay(Number(v))}
          >
            <SelectTrigger
              aria-label="Filter class routine by day"
              className="w-full sm:w-[176px] h-11 sm:h-10"
            >
              <SelectValue placeholder="Select day" />
            </SelectTrigger>
            <SelectContent align="end">
              {PORTAL_DAY_NAMES.map((dName, dIdx) => (
                <SelectItem key={dName} value={String(dIdx)}>
                  {dIdx === todayDayIdx ? `${dName} (Today)` : dName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            onClick={onPrintRoutine}
            size="default"
            className="h-11 sm:h-10 px-4 font-medium gap-2"
          >
            <Printer className="size-4" /> Print routine
          </Button>
        </div>
      </div>

      {dailyPeriods.length === 0 ? (
        <div className="p-6">
          <EmptyState
            compact
            icons={[Clock]}
            title={`No classes on ${PORTAL_DAY_NAMES[selectedDay]}`}
            description="Pick another day or print the routine."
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
                <span className="font-mono font-semibold text-xs text-foreground px-2.5 py-1 rounded-md bg-surface-sunken block tabular-nums">
                  {p.start_time} - {p.end_time}
                </span>
                {p.rooms?.name && (
                  <span className="text-[13px] font-mono text-text-muted block mt-1">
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
    <section className="bg-card border border-border rounded-2xl shadow-[var(--shadow-card)] overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-border bg-surface-sunken/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
            Exam routine
          </h2>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {scheduleExamsList.length > 1 && (
            <Select value={selectedExam} onValueChange={setSelectedExam}>
              <SelectTrigger
                aria-label="Filter exam routine by examination"
                className="w-full sm:w-[196px] h-11 sm:h-10"
              >
                <SelectValue placeholder="All exams" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All exams</SelectItem>
                {scheduleExamsList.map((eName) => (
                  <SelectItem key={eName} value={eName}>
                    {eName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button
            onClick={() => onPrintAdmitCard(selectedExam)}
            variant="outline"
            size="default"
            className="h-11 sm:h-10 px-4 font-medium gap-2"
          >
            <GraduationCap className="size-4" /> Print admit card
          </Button>
          <Button
            onClick={() => onPrintExamRoutine(selectedExam)}
            size="default"
            className="h-11 sm:h-10 px-4 font-medium gap-2"
          >
            <Printer className="size-4" /> Print routine
          </Button>
        </div>
      </div>

      {filteredSchedules.length === 0 ? (
        <div className="p-6">
          <EmptyState
            compact
            icons={[BookOpen]}
            title="No exam routine yet"
            description="Upcoming exam dates will show here."
          />
        </div>
      ) : (
        <div className="divide-y divide-border">
          {filteredSchedules.map((schedule, idx) => {
            const dateFormatted = schedule.exam_date
              ? formatDhakaDate(schedule.exam_date, {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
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
                      · Full Marks: {schedule.effective_full_marks ?? schedule.subjects?.full_marks ?? "—"}
                      {schedule.rooms?.name ? ` · Room: ${schedule.rooms.name}` : ""}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-border">
                  <span className="font-medium text-[13px] text-foreground">
                    {dateFormatted}
                  </span>
                  <span className="font-mono text-xs px-2.5 py-1 rounded-md bg-surface-sunken text-text-secondary tabular-nums">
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

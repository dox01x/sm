"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ClipboardList, Printer } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { printHtml } from "@/lib/print-utils";
import {
  generateHallAttendanceSheetHtml,
  type HallAttendanceCandidate,
  type HallAttendanceClassGroup,
  type HallAttendanceLayoutMode,
  type HallAttendanceRoomData,
} from "@/lib/print/templates/hall-attendance-sheet";
import type { SchoolInfo } from "@/lib/print-document-builder";
import type { RoomCapacity } from "@/lib/exam-seat-utils";
import { toast } from "sonner";

export interface HallAttendanceAllocationItem {
  room_id: string;
  class_id: string;
  section_id: string;
  allocated_students: number;
}

export interface HallAttendanceScheduleItem {
  class_id: string;
  subject_id: string;
  exam_date?: string | null;
  start_time: string;
  end_time: string;
}

export interface HallAttendancePrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialRoomId?: string;
  examName: string;
  shiftLabel: string;
  schoolInfo: SchoolInfo | null;
  rooms: RoomCapacity[];
  classes: { id: string; name: string; numeric_value?: number | null }[];
  sections: { id: string; class_id: string; name: string }[];
  subjects: { id: string; class_id: string; name: string }[];
  students: {
    id: string;
    class_id: string;
    section_id: string;
    roll?: string;
    name?: string;
  }[];
  allocations: HallAttendanceAllocationItem[];
  activeSchedules: HallAttendanceScheduleItem[];
}

const BLANK_DATE_VALUE = "__blank__";

function formatExamDateLabel(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return isoDate;
  const dateObj = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  if (Number.isNaN(dateObj.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(dateObj);
}

function getTodayIsoDhaka(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone: "Asia/Dhaka",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

function sortByRoll(
  a: { roll?: string },
  b: { roll?: string }
): number {
  const rA = parseInt(a.roll || "0", 10);
  const rB = parseInt(b.roll || "0", 10);
  if (!Number.isNaN(rA) && !Number.isNaN(rB) && rA !== 0 && rB !== 0) {
    return rA - rB;
  }
  return (a.roll || "").localeCompare(b.roll || "", undefined, {
    numeric: true,
  });
}

function cleanSectionName(sectionName: string): string {
  return (sectionName || "").replace(/^Section\s+/i, "").trim();
}

export function HallAttendancePrintDialog({
  open,
  onOpenChange,
  initialRoomId,
  examName,
  shiftLabel,
  schoolInfo,
  rooms,
  classes,
  sections,
  subjects,
  students,
  allocations,
  activeSchedules,
}: HallAttendancePrintDialogProps) {
  const [selectedDate, setSelectedDate] = useState<string>(BLANK_DATE_VALUE);
  const [selectedRoomId, setSelectedRoomId] = useState<string>("all");
  const [selectedGroupKey, setSelectedGroupKey] = useState<string>("all");
  const [layoutMode, setLayoutMode] =
    useState<HallAttendanceLayoutMode>("per-class-section");
  const [onlyScheduledClasses, setOnlyScheduledClasses] =
    useState<boolean>(true);
  const [manualSubject, setManualSubject] = useState<string>("");

  const subjectById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of subjects) {
      map.set(s.id, s.name);
    }
    return map;
  }, [subjects]);

  const classById = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; numeric_value?: number | null }
    >();
    for (const c of classes) {
      map.set(c.id, c);
    }
    return map;
  }, [classes]);

  const sectionById = useMemo(() => {
    const map = new Map<string, { id: string; class_id: string; name: string }>();
    for (const s of sections) {
      map.set(s.id, s);
    }
    return map;
  }, [sections]);

  // Distinct scheduled exam dates in the active shift, sorted chronologically
  const examDateOptions = useMemo(() => {
    const byDate = new Map<string, Set<string>>();
    for (const entry of activeSchedules) {
      const dateStr = (entry.exam_date || "").slice(0, 10);
      if (!dateStr) continue;
      const clsSet = byDate.get(dateStr) || new Set<string>();
      clsSet.add(entry.class_id);
      byDate.set(dateStr, clsSet);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, clsSet]) => ({
        iso,
        label: formatExamDateLabel(iso),
        classCount: clsSet.size,
      }));
  }, [activeSchedules]);

  const wasOpenRef = useRef(false);

  // Pick a sensible default date and room only when the dialog transitions from closed -> open
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const targetRoomId = initialRoomId || "all";
    setSelectedRoomId(targetRoomId);
    setSelectedGroupKey("all");
    setManualSubject("");

    if (examDateOptions.length > 0) {
      // Collect class IDs seated in the target room(s) so opening a single hall lands on a relevant exam date
      const targetClassIds = new Set<string>();
      for (const a of allocations) {
        if (a.allocated_students <= 0) continue;
        if (targetRoomId !== "all" && a.room_id !== targetRoomId) continue;
        targetClassIds.add(a.class_id);
      }

      const relevantDateSet = new Set<string>();
      for (const entry of activeSchedules) {
        const d = (entry.exam_date || "").slice(0, 10);
        if (d && targetClassIds.has(entry.class_id)) {
          relevantDateSet.add(d);
        }
      }

      const relevantDates = examDateOptions.filter((d) =>
        relevantDateSet.has(d.iso)
      );
      const pool = relevantDates.length > 0 ? relevantDates : examDateOptions;

      const today = getTodayIsoDhaka();
      const todayMatch = pool.find((d) => d.iso === today);
      const upcoming = pool.find((d) => d.iso >= today);
      const chosen = todayMatch || upcoming || pool[0];
      setSelectedDate(chosen.iso);
      setOnlyScheduledClasses(relevantDates.length > 0);
    } else {
      setSelectedDate(BLANK_DATE_VALUE);
      setOnlyScheduledClasses(false);
    }
  }, [open, initialRoomId, examDateOptions, allocations, activeSchedules]);

  // Map class_id -> subject name(s) for the selected exam date
  const subjectByClassForDate = useMemo(() => {
    const map = new Map<string, string>();
    if (!selectedDate || selectedDate === BLANK_DATE_VALUE) return map;

    const listMap = new Map<string, string[]>();
    for (const entry of activeSchedules) {
      const dateStr = (entry.exam_date || "").slice(0, 10);
      if (dateStr !== selectedDate) continue;
      const subName = subjectById.get(entry.subject_id);
      if (!subName) continue;
      const list = listMap.get(entry.class_id) || [];
      if (!list.includes(subName)) {
        list.push(subName);
      }
      listMap.set(entry.class_id, list);
    }

    for (const [cid, names] of listMap.entries()) {
      map.set(cid, names.join(" / "));
    }
    return map;
  }, [selectedDate, activeSchedules, subjectById]);

  // Deterministic full room-by-room student slicing (mirrors SeatPlanTab's exact order_index offsets)
  const allRoomsData = useMemo<HallAttendanceRoomData[]>(() => {
    if (allocations.length === 0) return [];

    const roomAllocMap = new Map<
      string,
      { classId: string; sectionId: string; count: number }[]
    >();
    for (const alloc of allocations) {
      if (alloc.allocated_students <= 0) continue;
      const list = roomAllocMap.get(alloc.room_id) || [];
      list.push({
        classId: alloc.class_id,
        sectionId: alloc.section_id,
        count: alloc.allocated_students,
      });
      roomAllocMap.set(alloc.room_id, list);
    }

    const studentsBySecKey = new Map<
      string,
      Array<{ roll?: string; name?: string }>
    >();
    for (const st of students) {
      const key = `${st.class_id}||${st.section_id}`;
      const list = studentsBySecKey.get(key) || [];
      list.push(st);
      studentsBySecKey.set(key, list);
    }
    for (const list of studentsBySecKey.values()) {
      list.sort(sortByRoll);
    }

    const orderedRooms = [...rooms]
      .filter((r) => roomAllocMap.has(r.id))
      .sort(
        (a, b) =>
          (a.order_index ?? 999) - (b.order_index ?? 999) ||
          a.name.localeCompare(b.name, undefined, { numeric: true })
      );

    const sectionOffsets = new Map<string, number>();
    const isBlankDate = selectedDate === BLANK_DATE_VALUE;
    const trimmedManualSubject = manualSubject.trim();

    return orderedRooms.map((room) => {
      const allocsInRoom = roomAllocMap.get(room.id) || [];
      const groupMap = new Map<
        string,
        {
          group: HallAttendanceClassGroup;
          numericValue: number;
        }
      >();

      for (const alloc of allocsInRoom) {
        const cls = classById.get(alloc.classId);
        const sec = sectionById.get(alloc.sectionId);
        if (!cls || !sec) continue;

        const secKey = `${alloc.classId}||${alloc.sectionId}`;
        const secStudents = studentsBySecKey.get(secKey) || [];
        const startOffset = sectionOffsets.get(secKey) || 0;

        const candidates: HallAttendanceCandidate[] = [];
        const rolls: string[] = [];

        for (let i = 0; i < alloc.count; i++) {
          const studIdx = startOffset + i;
          const stud = secStudents[studIdx];
          const rollStr = stud?.roll || String(studIdx + 1);
          rolls.push(rollStr);
          candidates.push({
            roll: rollStr,
            name: stud?.name || "",
            className: cls.name,
            sectionName: sec.name,
          });
        }
        sectionOffsets.set(secKey, startOffset + alloc.count);

        const resolvedSubject = isBlankDate
          ? trimmedManualSubject || null
          : subjectByClassForDate.get(alloc.classId) || null;

        const existing = groupMap.get(secKey);
        if (existing) {
          existing.group.candidates.push(...candidates);
          const allRolls = existing.group.candidates.map((c) => c.roll);
          existing.group.rollRange =
            allRolls.length === 1
              ? allRolls[0]
              : `${allRolls[0]}–${allRolls[allRolls.length - 1]}`;
        } else {
          const rollRange =
            rolls.length === 0
              ? "—"
              : rolls.length === 1
                ? rolls[0]
                : `${rolls[0]}–${rolls[rolls.length - 1]}`;
          groupMap.set(secKey, {
            numericValue: cls.numeric_value ?? 999,
            group: {
              classId: alloc.classId,
              sectionId: alloc.sectionId,
              className: cls.name,
              sectionName: sec.name,
              subjectName: resolvedSubject,
              rollRange,
              candidates,
            },
          });
        }
      }

      const sortedGroups = Array.from(groupMap.values())
        .sort((a, b) => {
          const clsCmp = a.numericValue - b.numericValue;
          if (clsCmp !== 0) return clsCmp;
          return a.group.sectionName.localeCompare(
            b.group.sectionName,
            undefined,
            { numeric: true }
          );
        })
        .map((entry) => entry.group);

      const totalSeated = sortedGroups.reduce(
        (sum, g) => sum + g.candidates.length,
        0
      );

      return {
        roomId: room.id,
        roomName: room.name,
        capacity: room.capacity,
        groups: sortedGroups,
        totalSeated,
      };
    });
  }, [
    allocations,
    rooms,
    students,
    classById,
    sectionById,
    selectedDate,
    manualSubject,
    subjectByClassForDate,
  ]);

  // Distinct class/section options present in the selected room(s)
  const classSectionOptions = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; numericValue: number; sectionName: string }
    >();
    for (const room of allRoomsData) {
      if (selectedRoomId !== "all" && room.roomId !== selectedRoomId) continue;
      for (const g of room.groups) {
        const key = `${g.classId}||${g.sectionId}`;
        if (!map.has(key)) {
          const cls = classById.get(g.classId);
          const sec = cleanSectionName(g.sectionName);
          map.set(key, {
            key,
            label: sec ? `${g.className} (${sec})` : g.className,
            numericValue: cls?.numeric_value ?? 999,
            sectionName: g.sectionName,
          });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const cmp = a.numericValue - b.numericValue;
      if (cmp !== 0) return cmp;
      return a.sectionName.localeCompare(b.sectionName, undefined, {
        numeric: true,
      });
    });
  }, [allRoomsData, selectedRoomId, classById]);

  useEffect(() => {
    if (
      selectedGroupKey !== "all" &&
      !classSectionOptions.some((o) => o.key === selectedGroupKey)
    ) {
      setSelectedGroupKey("all");
    }
  }, [selectedGroupKey, classSectionOptions]);

  // Check whether any allocated group in the current room/class selection is unscheduled on the chosen date
  const scheduleCoverage = useMemo(() => {
    if (selectedDate === BLANK_DATE_VALUE) {
      return { scheduledCount: 0, unscheduledCount: 0 };
    }
    let scheduledCount = 0;
    let unscheduledCount = 0;
    for (const room of allRoomsData) {
      if (selectedRoomId !== "all" && room.roomId !== selectedRoomId) continue;
      for (const g of room.groups) {
        const key = `${g.classId}||${g.sectionId}`;
        if (selectedGroupKey !== "all" && key !== selectedGroupKey) continue;
        if (g.subjectName) scheduledCount++;
        else unscheduledCount++;
      }
    }
    return { scheduledCount, unscheduledCount };
  }, [allRoomsData, selectedRoomId, selectedGroupKey, selectedDate]);

  // Apply room, class/section, and scheduled-on-date filters
  const filteredRoomsData = useMemo<HallAttendanceRoomData[]>(() => {
    const skipUnscheduled =
      selectedDate !== BLANK_DATE_VALUE && onlyScheduledClasses;

    return allRoomsData
      .filter((r) => selectedRoomId === "all" || r.roomId === selectedRoomId)
      .map((room) => {
        const groups = room.groups.filter((g) => {
          const key = `${g.classId}||${g.sectionId}`;
          if (selectedGroupKey !== "all" && key !== selectedGroupKey) {
            return false;
          }
          if (skipUnscheduled && !g.subjectName) {
            return false;
          }
          return g.candidates.length > 0;
        });

        return {
          ...room,
          groups,
          totalSeated: groups.reduce((sum, g) => sum + g.candidates.length, 0),
        };
      })
      .filter((r) => r.groups.length > 0);
  }, [
    allRoomsData,
    selectedRoomId,
    selectedGroupKey,
    selectedDate,
    onlyScheduledClasses,
  ]);

  const previewRows = useMemo(() => {
    const rows: Array<{
      id: string;
      roomName: string;
      classLabel: string;
      subjectName: string | null;
      rollRange: string;
      count: number;
    }> = [];

    for (const room of filteredRoomsData) {
      for (const g of room.groups) {
        const sec = cleanSectionName(g.sectionName);
        rows.push({
          id: `${room.roomId}||${g.classId}||${g.sectionId}`,
          roomName: room.roomName,
          classLabel: sec ? `${g.className} (${sec})` : g.className,
          subjectName: g.subjectName,
          rollRange: g.rollRange,
          count: g.candidates.length,
        });
      }
    }
    return rows;
  }, [filteredRoomsData]);

  const sheetCount =
    layoutMode === "per-class-section"
      ? previewRows.length
      : filteredRoomsData.length;

  const totalStudents = useMemo(
    () => previewRows.reduce((sum, r) => sum + r.count, 0),
    [previewRows]
  );

  const handlePrint = () => {
    if (filteredRoomsData.length === 0 || sheetCount === 0) {
      toast.warning("No matching hall attendance sheets to print.");
      return;
    }

    const examDateLabel =
      selectedDate === BLANK_DATE_VALUE
        ? null
        : formatExamDateLabel(selectedDate);

    const html = generateHallAttendanceSheetHtml(filteredRoomsData, schoolInfo, {
      examName,
      shiftLabel,
      examDateLabel,
      academicYear:
        schoolInfo?.current_academic_year || String(new Date().getFullYear()),
      layoutMode,
    });

    const dateTag = examDateLabel ? ` — ${examDateLabel}` : "";
    printHtml(html, {
      title: `Hall Attendance & Signature Sheet — ${examName}${dateTag}`,
      landscape: false,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto thin-scrollbar">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[17px] font-semibold">
            <ClipboardList
              className="size-4.5 text-primary shrink-0"
              strokeWidth={1.75}
            />
            <span>Hall attendance &amp; signature sheet</span>
          </DialogTitle>
          <DialogDescription className="text-[13.5px] text-text-secondary">
            Print roll-ordered student lists per hall and class with the
            day&apos;s exam subject and candidate signature lines.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1 text-foreground">
          {/* Row 1: Exam Date */}
          <div className="grid gap-1.5">
            <Label
              htmlFor="has-exam-date"
              className="font-semibold text-text-secondary flex items-center gap-1.5"
            >
              <Calendar className="size-3.5 text-primary" strokeWidth={1.75} />
              <span>Exam date &amp; subject</span>
            </Label>
            <Select value={selectedDate} onValueChange={setSelectedDate}>
              <SelectTrigger
                id="has-exam-date"
                className="h-11 sm:h-10 rounded-lg border-border-strong bg-card font-medium tabular-nums"
              >
                <SelectValue placeholder="Select exam date" />
              </SelectTrigger>
              <SelectContent>
                {examDateOptions.map((d) => (
                  <SelectItem key={d.iso} value={d.iso}>
                    {d.label} — {d.classCount}{" "}
                    {d.classCount === 1 ? "class" : "classes"} scheduled
                  </SelectItem>
                ))}
                <SelectItem value={BLANK_DATE_VALUE}>
                  Blank date &amp; subject (fill by hand)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {selectedDate === BLANK_DATE_VALUE && (
            <div className="grid gap-1.5">
              <Label
                htmlFor="has-manual-subject"
                className="font-semibold text-text-secondary"
              >
                Subject name (optional)
              </Label>
              <Input
                id="has-manual-subject"
                value={manualSubject}
                onChange={(e) => setManualSubject(e.target.value)}
                placeholder="Leave blank for a write-in line on the sheet"
                className="h-11 sm:h-10 rounded-lg border-border-strong bg-background text-base md:text-sm"
              />
            </div>
          )}

          {/* Row 2: Hall & Class Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label
                htmlFor="has-room-select"
                className="font-semibold text-text-secondary"
              >
                Hall / room
              </Label>
              <Select value={selectedRoomId} onValueChange={setSelectedRoomId}>
                <SelectTrigger
                  id="has-room-select"
                  className="h-11 sm:h-10 rounded-lg border-border-strong bg-card font-medium"
                >
                  <SelectValue placeholder="All halls" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All halls ({allRoomsData.length})
                  </SelectItem>
                  {allRoomsData.map((r) => (
                    <SelectItem key={r.roomId} value={r.roomId}>
                      {r.roomName} ({r.totalSeated} seated)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label
                htmlFor="has-class-select"
                className="font-semibold text-text-secondary"
              >
                Class &amp; section
              </Label>
              <Select
                value={selectedGroupKey}
                onValueChange={setSelectedGroupKey}
              >
                <SelectTrigger
                  id="has-class-select"
                  className="h-11 sm:h-10 rounded-lg border-border-strong bg-card font-medium"
                >
                  <SelectValue placeholder="All classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">
                    All classes ({classSectionOptions.length})
                  </SelectItem>
                  {classSectionOptions.map((opt) => (
                    <SelectItem key={opt.key} value={opt.key}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 3: Sheet Layout Mode */}
          <div className="grid gap-1.5">
            <Label className="font-semibold text-text-secondary">
              Sheet layout
            </Label>
            <SegmentedControl<HallAttendanceLayoutMode>
              ariaLabel="Attendance sheet page layout"
              size="sm"
              className="w-full grid grid-cols-2"
              value={layoutMode}
              onValueChange={setLayoutMode}
              options={[
                {
                  value: "per-class-section",
                  label: "Separate sheet per class",
                },
                {
                  value: "per-hall",
                  label: "Combined per hall",
                },
              ]}
            />
          </div>

          {/* Scheduled-only filter when date has unscheduled classes */}
          {selectedDate !== BLANK_DATE_VALUE &&
            scheduleCoverage.unscheduledCount > 0 && (
              <label className="flex items-start gap-2.5 text-[13.5px] text-text-secondary cursor-pointer select-none pt-0.5">
                <Checkbox
                  checked={onlyScheduledClasses}
                  onCheckedChange={(v) => setOnlyScheduledClasses(Boolean(v))}
                  className="mt-0.5"
                />
                <span>
                  Only include classes with an exam on this date (
                  <span className="tabular-nums font-medium text-foreground">
                    {scheduleCoverage.unscheduledCount}
                  </span>{" "}
                  unscheduled{" "}
                  {scheduleCoverage.unscheduledCount === 1 ? "group" : "groups"}{" "}
                  hidden)
                </span>
              </label>
            )}

          {/* Live Sheet Breakdown Preview */}
          <div className="rounded-xl border border-border bg-background overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2 text-[13px]">
              <span className="font-semibold text-foreground">
                Included sheets
              </span>
              <span className="text-text-secondary tabular-nums font-medium">
                {sheetCount} {sheetCount === 1 ? "sheet" : "sheets"} ·{" "}
                {totalStudents} {totalStudents === 1 ? "student" : "students"}
              </span>
            </div>

            {previewRows.length === 0 ? (
              <div className="px-4 py-6 text-center text-[13.5px] text-text-muted">
                {selectedDate !== BLANK_DATE_VALUE && onlyScheduledClasses
                  ? "No allocated classes have an exam scheduled on this date. Uncheck the filter above or choose another date."
                  : "No seat allocations match the current filters."}
              </div>
            ) : (
              <div className="divide-y divide-border max-h-52 overflow-y-auto thin-scrollbar">
                {previewRows.map((row) => (
                  <div
                    key={row.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-foreground truncate">
                        {row.roomName} · {row.classLabel}
                      </div>
                      <div className="text-[12.5px] text-text-muted truncate">
                        {row.subjectName ? (
                          <span>
                            Subject:{" "}
                            <span className="text-foreground font-medium">
                              {row.subjectName}
                            </span>
                          </span>
                        ) : (
                          <span>Subject: Write-in blank</span>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-medium text-foreground">
                        {row.count} {row.count === 1 ? "student" : "students"}
                      </div>
                      <div className="text-xs text-text-muted">
                        Rolls {row.rollRange}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-11 sm:h-10 rounded-lg border-border-strong"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handlePrint}
              disabled={sheetCount === 0}
              className="h-11 sm:h-10 rounded-lg gap-1.5 font-semibold"
            >
              <Printer className="size-4" strokeWidth={1.75} />
              <span>
                Preview &amp; print ({sheetCount})
              </span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

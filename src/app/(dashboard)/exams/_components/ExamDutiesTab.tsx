"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { printHtml } from "@/lib/print-utils";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  wrapInPrintHtml,
  amountInWords,
} from "@/lib/print-document-builder";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import { useUserRole } from "@/lib/hooks/use-user-role";
import type { SchoolInfo } from "@/lib/database.types";
import { cn, compareEnglishNames, escapeHtml, sortByEnglishName } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableFooter,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "sonner";
import {
  Save,
  UserCheck,
  AlertTriangle,
  Printer,
  ExternalLink,
  Users,
  MessageSquare,
  Loader2,
  Search,
  X,
  Wand2,
  ChevronDown,
  RotateCw,
} from "lucide-react";
import {
  autoAssignShiftDuties,
  rotateDutiesByOneRoom,
} from "@/lib/exams/exam-automation";
import Link from "next/link";

interface DutyLocal {
  room_id: string;
  teacher_id: string;
}

interface RoomInfo {
  id: string;
  name: string;
  order_index: number | null;
}

interface TeacherInfo {
  id: string;
  name: string;
  designation: string;
  phone: string;
}

interface GuestInvigilatorEntry {
  id: string;
  name: string;
  designation: string;
  phone: string;
  duties: number;
}

interface SeatPlanEntry {
  room_id: string;
  class_id: string;
  section_id: string;
  allocated_students: number;
}

interface ExamScheduleEntry {
  class_id: string;
  subject_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
}

interface ClassInfo {
  id: string;
  name: string;
  numeric_value: number | null;
}

interface SectionInfo {
  id: string;
  class_id: string;
  name: string;
}

interface SubjectInfo {
  id: string;
  class_id: string;
  name: string;
}

interface GuestInvigilatorJson {
  id?: string;
  name?: string;
  designation?: string;
  phone?: string;
  default_duties?: number | string;
}

interface RoomDutyDetail {
  room: RoomInfo;
  seatedClasses: {
    class_id: string;
    class_name: string;
    section_id: string;
    section_name: string;
    allocated_students: number;
  }[];
  examSubjects: {
    class_id: string;
    class_name: string;
    subject_id: string;
    subject_name: string;
    teacher_names: string[];
  }[];
  assignedTeachers: string[];
}

export function ExamDutiesTab({
  exams,
  selectedExamId: controlledExamId,
  onSelectExam,
  onDirtyChange,
}: {
  exams: { id: string; name: string }[];
  selectedExamId?: string;
  onSelectExam?: (examId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { role } = useUserRole();
  const canAccessSettings = role === "super_admin" || role === "admin";
  const isControlled = controlledExamId !== undefined;
  const [internalExam, setInternalExam] = useState<string>("");
  const selectedExam = isControlled ? controlledExamId : internalExam;
  const setSelectedExam = (next: string) => {
    if (onSelectExam) onSelectExam(next);
    else setInternalExam(next);
  };

  const [selectedDate, setSelectedDate] = useState<string>("");
  const [selectedShift, setSelectedShift] = useState<string>("");
  const [confirmScopeDialog, setConfirmScopeDialog] = useState<{
    open: boolean;
    title: string;
    description: string;
    pendingAction: (() => void) | null;
  }>({ open: false, title: "", description: "", pendingAction: null });
  const [teacherSearch, setTeacherSearch] = useState<string>("");

  const [schedules, setSchedules] = useState<
    { exam_date: string; start_time: string; end_time: string }[]
  >([]);
  const [rooms, setRooms] = useState<RoomInfo[]>([]);
  const [teachers, setTeachers] = useState<TeacherInfo[]>([]);
  const [guestTeachers, setGuestTeachers] = useState<GuestInvigilatorEntry[]>(
    []
  );
  const [duties, setDuties] = useState<DutyLocal[]>([]);
  const [savedDuties, setSavedDuties] = useState<DutyLocal[]>([]);
  const [loadedScopeKey, setLoadedScopeKey] = useState<string>("");
  const [savedOtherShiftsCounts, setSavedOtherShiftsCounts] = useState<
    Record<string, number>
  >({});

  const [selectedTeacherForModal, setSelectedTeacherForModal] =
    useState<TeacherInfo | null>(null);
  const [allExamDuties, setAllExamDuties] = useState<
    {
      id: string;
      room_id: string;
      teacher_id: string;
      exam_date: string;
      start_time: string;
      end_time: string;
    }[]
  >([]);

  const liveDutyCounts = useMemo(() => {
    const counts: Record<string, number> = { ...savedOtherShiftsCounts };
    duties.forEach((d) => {
      counts[d.teacher_id] = (counts[d.teacher_id] || 0) + 1;
    });
    return counts;
  }, [savedOtherShiftsCounts, duties]);

  const [seatPlans, setSeatPlans] = useState<SeatPlanEntry[]>([]);
  const [examSchedules, setExamSchedules] = useState<ExamScheduleEntry[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [sections, setSections] = useState<SectionInfo[]>([]);
  const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
  const [routines, setRoutines] = useState<
    {
      class_id: string;
      section_id: string;
      subject_id: string;
      teacher_id: string;
    }[]
  >([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);

  const [saving, setSaving] = useState(false);
  const [autoAssigning, setAutoAssigning] = useState(false);

  const [examConfig, setExamConfig] = useState<{
    shifts?: Array<{
      id: string;
      name: string;
      start_time: string;
      end_time: string;
      class_ids?: string[];
    }>;
    dates?: string[];
    instructions?: unknown[];
    selectedShiftId?: string;
  } | null>(null);

  const [selectKey, setSelectKey] = useState(0);
  const fetchRequestIdRef = useRef(0);

  const currentScopeKey = useMemo(
    () =>
      selectedExam && selectedDate && selectedShift
        ? `${selectedExam}::${selectedDate}::${selectedShift}`
        : "",
    [selectedExam, selectedDate, selectedShift]
  );

  const { hasChanges, changedCount } = useMemo(() => {
    if (!currentScopeKey || loadedScopeKey !== currentScopeKey) {
      return { hasChanges: false, changedCount: 0 };
    }
    const savedSet = new Set(
      savedDuties.map((d) => `${d.room_id}::${d.teacher_id}`)
    );
    const currentSet = new Set(
      duties.map((d) => `${d.room_id}::${d.teacher_id}`)
    );
    let diff = 0;
    for (const key of currentSet) {
      if (!savedSet.has(key)) diff++;
    }
    for (const key of savedSet) {
      if (!currentSet.has(key)) diff++;
    }
    return { hasChanges: diff > 0, changedCount: diff };
  }, [currentScopeKey, loadedScopeKey, duties, savedDuties]);

  useEffect(() => {
    onDirtyChange?.(hasChanges);
    return () => onDirtyChange?.(false);
  }, [hasChanges, onDirtyChange]);

  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [defaultGuestTeachers, setDefaultGuestTeachers] = useState<GuestInvigilatorEntry[]>([]);

  useEffect(() => {
    const fetchBase = async () => {
      try {
        const [
          roomsRes,
          teachersRes,
          classesRes,
          sectionsRes,
          subjectsRes,
          cachedSchool,
          routinesRes,
        ] = await Promise.all([
          supabase
            .from("rooms")
            .select("id, name, order_index")
            .order("order_index"),
          supabase
            .from("teachers")
            .select("id, name, designation, phone")
            .order("name"),
          supabase
            .from("classes")
            .select("id, name, numeric_value")
            .order("numeric_value"),
          supabase.from("sections").select("id, class_id, name"),
          fetchAllPages((from, to) =>
            supabase
              .from("subjects")
              .select("id, class_id, name")
              .order("id", { ascending: true })
              .range(from, to)
          ),
          getCachedSchoolInfo(),
          fetchAllPages((from, to) =>
            supabase
              .from("class_routines")
              .select("class_id, section_id, subject_id, teacher_id")
              .order("id", { ascending: true })
              .range(from, to)
          ),
        ]);

        if (roomsRes.error) throw roomsRes.error;
        if (teachersRes.error) throw teachersRes.error;
        if (classesRes.error) throw classesRes.error;
        if (sectionsRes.error) throw sectionsRes.error;
        if (subjectsRes.error) throw subjectsRes.error;
        if (routinesRes.error) throw routinesRes.error;

        setRooms(roomsRes.data || []);
        setTeachers(
          sortByEnglishName(
            (teachersRes.data || []).map((t) => ({
              id: t.id,
              name: t.name,
              designation: t.designation || "",
              phone: t.phone || "",
            }))
          )
        );
        setClasses(classesRes.data || []);
        setSections(sectionsRes.data || []);
        setSubjects(subjectsRes.data || []);
        setRoutines(routinesRes.data || []);

        if (cachedSchool) {
          setSchoolInfo(cachedSchool);
          if (Array.isArray(cachedSchool.guest_invigilators)) {
            const guests =
              cachedSchool.guest_invigilators as GuestInvigilatorJson[];
            const parsedGuests = sortByEnglishName(
              guests
                .filter((g) => Boolean(g?.id && g?.name))
                .map((g) => ({
                  id: String(g.id),
                  name: String(g.name),
                  designation: g.designation || "Guest Teacher",
                  phone: g.phone || "",
                  duties:
                    typeof g.default_duties === "number"
                      ? g.default_duties
                      : Number.parseInt(String(g.default_duties ?? "1"), 10) ||
                        1,
                }))
            );
            setDefaultGuestTeachers(parsedGuests);
            setGuestTeachers(parsedGuests);
          }
        }
      } catch {
        toast.error("Failed to load exam duty base data");
      }
    };
    void fetchBase();
  }, [supabase]);

  useEffect(() => {
    setSchedules([]);
    setSelectedDate("");
    setSelectedShift("");
    setSeatPlans([]);
    setExamSchedules([]);
    setExamConfig(null);
    setSelectedTeacherForModal(null);

    if (!selectedExam) {
      return;
    }

    let isCancelled = false;

    const fetchSchedules = async () => {
      const { data, error } = await fetchAllPages((from, to) =>
        supabase
          .from("exam_schedules")
          .select("exam_date, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        if (!isCancelled) {
          setSchedules([]);
          toast.error("Failed to load exam schedules");
        }
        return;
      }
      if (!isCancelled) {
        setSchedules(data || []);
        setSelectedDate("");
        setSelectedShift("");
      }
    };

    const fetchConfig = async () => {
      try {
        const res = await fetch(
          `/api/administration/exam-schedule/config?exam_id=${selectedExam}`
        );
        const result = await res.json();
        if (!isCancelled && result.success && result.data) {
          setExamConfig(result.data);
          return;
        }
      } catch (err) {
        console.warn(
          "[ExamDutiesTab] Failed to fetch exam config from API:",
          err
        );
      }

      if (!isCancelled) {
        try {
          const saved = localStorage.getItem(`exam_config_${selectedExam}`);
          if (saved) {
            setExamConfig(JSON.parse(saved));
          } else {
            setExamConfig(null);
          }
        } catch (storageErr) {
          console.warn(
            "[ExamDutiesTab] Failed to read exam config from localStorage:",
            storageErr
          );
          setExamConfig(null);
        }
      }
    };

    void fetchSchedules();
    void fetchConfig();

    return () => {
      isCancelled = true;
    };
  }, [selectedExam, supabase]);

  const normalizeTime = (t: string | undefined | null) => {
    if (!t) return "";
    const parts = t.trim().split(":");
    if (parts.length >= 2) {
      return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
    }
    return t.trim();
  };

  useEffect(() => {
    if (!selectedExam || !selectedDate || !selectedShift) {
      setSeatPlans([]);
      return;
    }
    const [start, end] = selectedShift.split("||");
    const normStart = normalizeTime(start);
    const normEnd = normalizeTime(end);

    let isCancelled = false;
    const fetchSeatPlans = async () => {
      const { data, error } = await fetchAllPages((from, to) =>
        supabase
          .from("exam_seat_plans")
          .select(
            "room_id, class_id, section_id, allocated_students, start_time, end_time"
          )
          .eq("exam_id", selectedExam)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        if (!isCancelled) toast.error("Failed to load seat plans");
        return;
      }
      const filtered = (data || []).filter(
        (sp) =>
          normalizeTime(sp.start_time) === normStart &&
          normalizeTime(sp.end_time) === normEnd
      );
      if (!isCancelled) {
        setSeatPlans(filtered);
      }
    };
    void fetchSeatPlans();
    return () => {
      isCancelled = true;
    };
  }, [selectedExam, selectedDate, selectedShift, supabase]);

  useEffect(() => {
    if (!selectedExam || !selectedDate || !selectedShift) {
      setExamSchedules([]);
      return;
    }
    const [start_time, end_time] = selectedShift.split("||");
    const normStart = normalizeTime(start_time);
    const normEnd = normalizeTime(end_time);

    let isCancelled = false;
    const fetchExamScheduleDetails = async () => {
      const { data, error } = await fetchAllPages((from, to) =>
        supabase
          .from("exam_schedules")
          .select("class_id, subject_id, exam_date, start_time, end_time")
          .eq("exam_id", selectedExam)
          .eq("exam_date", selectedDate)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (error) {
        if (!isCancelled) toast.error("Failed to load exam subject schedule");
        return;
      }
      const filtered = (data || []).filter(
        (es) =>
          normalizeTime(es.start_time) === normStart &&
          normalizeTime(es.end_time) === normEnd
      );
      if (!isCancelled) {
        setExamSchedules(filtered);
      }
    };
    void fetchExamScheduleDetails();
    return () => {
      isCancelled = true;
    };
  }, [selectedExam, selectedDate, selectedShift, supabase]);

  const availableDates = useMemo(
    () => Array.from(new Set(schedules.map((s) => s.exam_date))).sort(),
    [schedules]
  );

  const availableShifts = useMemo(() => {
    if (!selectedDate) return [];
    const shifts = schedules
      .filter((s) => s.exam_date === selectedDate)
      .map((s) => `${s.start_time}||${s.end_time}`);
    return Array.from(new Set(shifts)).sort();
  }, [schedules, selectedDate]);

  useEffect(() => {
    setSelectedDate("");
    setSelectedShift("");
  }, [selectedExam]);

  useEffect(() => {
    if (!selectedDate && availableDates.length > 0) {
      setSelectedDate(availableDates[0]);
    }
  }, [availableDates, selectedDate]);

  useEffect(() => {
    if (!selectedDate) {
      setSelectedShift("");
      return;
    }
    const shifts = schedules
      .filter((s) => s.exam_date === selectedDate)
      .map((s) => `${s.start_time}||${s.end_time}`);
    const uniqueShifts = Array.from(new Set(shifts)).sort();

    if (uniqueShifts.length > 0) {
      setSelectedShift((prev) => {
        if (!prev) return uniqueShifts[0];
        if (uniqueShifts.includes(prev)) return prev;
        const [pStart, pEnd] = prev.split("||");
        const normPStart = normalizeTime(pStart);
        const normPEnd = normalizeTime(pEnd);
        const normalizedMatch = uniqueShifts.find((candidate) => {
          const [cStart, cEnd] = candidate.split("||");
          return (
            normalizeTime(cStart) === normPStart &&
            normalizeTime(cEnd) === normPEnd
          );
        });
        return normalizedMatch ?? uniqueShifts[0];
      });
    } else {
      setSelectedShift("");
    }
  }, [selectedDate, schedules]);

  const roomDutyDetails: RoomDutyDetail[] = useMemo(() => {
    return rooms
      .map((room) => {
        const roomSeatPlans = seatPlans.filter((sp) => sp.room_id === room.id);
        const seatedClasses = roomSeatPlans.map((sp) => {
          const cls = classes.find((c) => c.id === sp.class_id);
          const sec = sections.find((s) => s.id === sp.section_id);
          return {
            class_id: sp.class_id,
            class_name: cls?.name || "Unknown",
            section_id: sp.section_id,
            section_name: sec?.name || "",
            allocated_students: sp.allocated_students,
          };
        });

        const classIdsInRoom = new Set(roomSeatPlans.map((sp) => sp.class_id));
        const sectionIdsInRoom = new Set(
          roomSeatPlans.map((sp) => sp.section_id).filter(Boolean)
        );
        const examSubjects = examSchedules
          .filter((es) => classIdsInRoom.has(es.class_id))
          .map((es) => {
            const cls = classes.find((c) => c.id === es.class_id);
            const sub = subjects.find((s) => s.id === es.subject_id);
            const allClassRoutines = routines.filter(
              (r) =>
                r.class_id === es.class_id && r.subject_id === es.subject_id
            );
            const sectionMatchedRoutines =
              sectionIdsInRoom.size > 0
                ? allClassRoutines.filter((r) =>
                  sectionIdsInRoom.has(r.section_id)
                )
                : [];
            const matchingRoutines =
              sectionMatchedRoutines.length > 0
                ? sectionMatchedRoutines
                : allClassRoutines;
            const teacherIds = Array.from(
              new Set(matchingRoutines.map((r) => r.teacher_id))
            );
            const names = teacherIds
              .map((tid) => teachers.find((t) => t.id === tid)?.name)
              .filter((name): name is string => !!name)
              .sort(compareEnglishNames);

            return {
              class_id: es.class_id,
              class_name: cls?.name || "Unknown",
              subject_id: es.subject_id,
              subject_name: sub?.name || "Unknown",
              teacher_names: names,
            };
          });

        const roomDutiesList = duties
          .filter((d) => d.room_id === room.id)
          .sort((a, b) =>
            compareEnglishNames(
              teachers.find((t) => t.id === a.teacher_id)?.name,
              teachers.find((t) => t.id === b.teacher_id)?.name
            )
          );
        const assignedTeachers = roomDutiesList.map((d) => d.teacher_id);

        return { room, seatedClasses, examSubjects, assignedTeachers };
      })
      .filter(
        (rd) => rd.seatedClasses.length > 0 || rd.assignedTeachers.length > 0
      );
  }, [
    rooms,
    seatPlans,
    examSchedules,
    classes,
    sections,
    subjects,
    duties,
    routines,
    teachers,
  ]);

  const fetchDuties = useCallback(async () => {
    const requestId = ++fetchRequestIdRef.current;

    if (!selectedExam) {
      setDuties([]);
      setSavedDuties([]);
      setLoadedScopeKey("");
      setSavedOtherShiftsCounts({});
      setAllExamDuties([]);
      return;
    }

    const [start_time, end_time] = selectedShift
      ? selectedShift.split("||")
      : ["", ""];
    const normSelectedStart = normalizeTime(start_time);
    const normSelectedEnd = normalizeTime(end_time);

    try {
      const { data: allDuties, error } = await fetchAllPages((from, to) =>
        supabase
          .from("exam_duties")
          .select("id, room_id, teacher_id, exam_date, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("exam_date", { ascending: true })
          .order("start_time", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );

      if (requestId !== fetchRequestIdRef.current) return;
      if (error) throw error;

      setAllExamDuties(allDuties || []);

      if (!selectedDate || !selectedShift) {
        setDuties([]);
        setSavedDuties([]);
        setLoadedScopeKey("");
        const counts: Record<string, number> = {};
        (allDuties || []).forEach((d) => {
          counts[d.teacher_id] = (counts[d.teacher_id] || 0) + 1;
        });
        setSavedOtherShiftsCounts(counts);
        return;
      }

      const currentShiftDuties: DutyLocal[] = [];
      const otherCounts: Record<string, number> = {};

      (allDuties || []).forEach((d) => {
        const isCurrentShift =
          d.exam_date === selectedDate &&
          normalizeTime(d.start_time) === normSelectedStart &&
          normalizeTime(d.end_time) === normSelectedEnd;

        if (isCurrentShift) {
          if (d.room_id && d.teacher_id) {
            currentShiftDuties.push({
              room_id: d.room_id,
              teacher_id: d.teacher_id,
            });
          }
        } else {
          otherCounts[d.teacher_id] = (otherCounts[d.teacher_id] || 0) + 1;
        }
      });

      setDuties(currentShiftDuties);
      setSavedDuties(currentShiftDuties);
      setLoadedScopeKey(`${selectedExam}::${selectedDate}::${selectedShift}`);
      setSavedOtherShiftsCounts(otherCounts);
    } catch {
      if (requestId === fetchRequestIdRef.current) {
        toast.error("Failed to load duties");
      }
    }
  }, [selectedExam, selectedDate, selectedShift, supabase]);

  useEffect(() => {
    void fetchDuties();
  }, [fetchDuties]);

  const getTeacherDuties = useCallback(
    (teacherId: string) => {
      const [currStart, currEnd] = selectedShift
        ? selectedShift.split("||")
        : ["", ""];
      const normCurrStart = normalizeTime(currStart);
      const normCurrEnd = normalizeTime(currEnd);

      const otherDuties = allExamDuties
        .filter((d) => {
          if (d.teacher_id !== teacherId) return false;
          if (!selectedDate || !selectedShift) return true;
          const isCurrentShift =
            d.exam_date === selectedDate &&
            normalizeTime(d.start_time) === normCurrStart &&
            normalizeTime(d.end_time) === normCurrEnd;
          return !isCurrentShift;
        })
        .map((d) => ({
          id: d.id,
          date: d.exam_date,
          startTime: d.start_time,
          endTime: d.end_time,
          roomId: d.room_id,
          roomName:
            rooms.find((r) => r.id === d.room_id)?.name || "Unknown Room",
        }));

      const localCurrentDuties: typeof otherDuties = [];
      if (selectedDate && selectedShift) {
        duties
          .filter((d) => d.teacher_id === teacherId)
          .forEach((d, idx) => {
            localCurrentDuties.push({
              id: `local-${d.room_id}-${idx}`,
              date: selectedDate,
              startTime: currStart,
              endTime: currEnd,
              roomId: d.room_id,
              roomName:
                rooms.find((r) => r.id === d.room_id)?.name || "Unknown Room",
            });
          });
      }

      const combined = [...otherDuties, ...localCurrentDuties];
      combined.sort((a, b) => {
        const dateCmp = (a.date || "").localeCompare(b.date || "");
        if (dateCmp !== 0) return dateCmp;
        return (a.startTime || "").localeCompare(b.startTime || "");
      });

      return combined.map((d, index) => ({
        sl: index + 1,
        ...d,
      }));
    },
    [allExamDuties, rooms, selectedDate, selectedShift, duties]
  );

  const handleAssignTeacher = (roomId: string, teacherId: string) => {
    if (!teacherId || teacherId === "_none") return;
    const existingRoom = duties.find((d) => d.teacher_id === teacherId);
    if (existingRoom) {
      const roomName =
        rooms.find((r) => r.id === existingRoom.room_id)?.name ||
        "another room";
      toast.error(
        `This teacher is already assigned to ${roomName} in this shift.`
      );
      return;
    }
    const alreadyInRoom = duties.some(
      (d) => d.room_id === roomId && d.teacher_id === teacherId
    );
    if (alreadyInRoom) {
      toast.warning("Teacher is already assigned to this room");
      return;
    }
    setDuties((prev) => [...prev, { room_id: roomId, teacher_id: teacherId }]);
    // Warn if the assigned teacher teaches one of the subjects being examined in this room
    const roomClassIds = new Set(
      seatPlans
        .filter((sp) => sp.room_id === roomId && sp.allocated_students > 0)
        .map((sp) => sp.class_id)
    );
    if (roomClassIds.size > 0 && selectedDate && selectedShift) {
      const [sStart, sEnd] = selectedShift.split("||");
      const normS = normalizeTime(sStart);
      const normE = normalizeTime(sEnd);
      const roomSchedules = examSchedules.filter(
        (sc) =>
          sc.exam_date === selectedDate &&
          normalizeTime(sc.start_time) === normS &&
          normalizeTime(sc.end_time) === normE &&
          roomClassIds.has(sc.class_id)
      );
      const conflictSched = roomSchedules.find((sc) =>
        routines.some(
          (r) =>
            r.teacher_id === teacherId &&
            r.class_id === sc.class_id &&
            r.subject_id === sc.subject_id
        )
      );
      if (conflictSched) {
        const teacherName = teachers.find((t) => t.id === teacherId)?.name || "This teacher";
        const subjName =
          subjects.find((s) => s.id === conflictSched.subject_id)?.name || "a scheduled subject";
        const clsName =
          classes.find((c) => c.id === conflictSched.class_id)?.name || "this class";
        toast.warning(
          `Subject conflict: ${teacherName} teaches ${subjName} (${clsName}) scheduled in this room.`
        );
      }
    }
  };

  const handleRemoveTeacher = (roomId: string, teacherId: string) => {
    setDuties((prev) =>
      prev.filter((d) => !(d.room_id === roomId && d.teacher_id === teacherId))
    );
  };

  const handleReset = useCallback(() => {
    setDuties(savedDuties);
    setSelectKey((k) => k + 1);
  }, [savedDuties]);

  const handleAutoAssignCurrentShift = useCallback(
    (teachersPerRoom: 1 | 2) => {
      if (!selectedExam || !selectedDate || !selectedShift) {
        toast.warning("Select an exam date and shift first");
        return;
      }
      if (teachers.length === 0) {
        toast.error("No teachers found in faculty directory");
        return;
      }
      const activeRooms = seatPlans.length > 0
        ? rooms.filter((r) => seatPlans.some((sp) => sp.room_id === r.id && sp.allocated_students > 0))
        : rooms;
      if (activeRooms.length === 0) {
        toast.warning("No active rooms available for this shift");
        return;
      }

      const [sStart, sEnd] = selectedShift.split("||");
      const normS = normalizeTime(sStart);
      const normE = normalizeTime(sEnd);

      // Build previous room per teacher (from most recent prior duty in this exam) for rotation variety
      const previousRoomByTeacher: Record<string, string> = {};
      const sortedPrior = [...allExamDuties]
        .filter((d) => d.exam_date < selectedDate)
        .sort((a, b) => b.exam_date.localeCompare(a.exam_date));
      for (const d of sortedPrior) {
        if (!previousRoomByTeacher[d.teacher_id]) {
          previousRoomByTeacher[d.teacher_id] = d.room_id;
        }
      }

      const roomInputs = activeRooms.map((room) => {
        const roomClassIds = new Set(
          seatPlans
            .filter((sp) => sp.room_id === room.id && sp.allocated_students > 0)
            .map((sp) => sp.class_id)
        );
        const roomScheds = examSchedules.filter(
          (sc) =>
            sc.exam_date === selectedDate &&
            normalizeTime(sc.start_time) === normS &&
            normalizeTime(sc.end_time) === normE &&
            roomClassIds.has(sc.class_id)
        );
        return {
          roomId: room.id,
          examSubjects: roomScheds.map((sc) => ({
            classId: sc.class_id,
            subjectId: sc.subject_id,
          })),
        };
      });

      const result = autoAssignShiftDuties({
        rooms: roomInputs,
        teachers: teachers.map((t) => ({ id: t.id, name: t.name })),
        routines: routines.map((r) => ({
          teacherId: r.teacher_id,
          classId: r.class_id,
          subjectId: r.subject_id,
        })),
        existingShiftDuties: duties,
        cumulativeCounts: liveDutyCounts,
        previousRoomByTeacher,
        teachersPerRoom,
      });

      const added = result.assignments.length - duties.length;
      if (added <= 0) {
        toast.info(
          `All ${activeRooms.length} room(s) already have at least ${teachersPerRoom} invigilator${teachersPerRoom === 1 ? "" : "s"} assigned.`
        );
        return;
      }

      setDuties(result.assignments);
      const notes: string[] = [];
      if (result.subjectConflictFallbacks > 0) {
        notes.push(`${result.subjectConflictFallbacks} subject-conflict fallback`);
      }
      if (result.unfilledSlots > 0) {
        notes.push(`${result.unfilledSlots} unfilled due to faculty size`);
      }
      toast.success(
        `Auto-assigned ${added} invigilator${added === 1 ? "" : "s"} fairly across ${activeRooms.length} room(s).` +
          (notes.length > 0 ? ` (${notes.join(", ")})` : "") +
          " Click Save duties to store."
      );
    },
    [
      selectedExam,
      selectedDate,
      selectedShift,
      teachers,
      seatPlans,
      rooms,
      allExamDuties,
      examSchedules,
      routines,
      duties,
      liveDutyCounts,
    ]
  );

  const handleCopyPreviousDayRotated = useCallback(() => {
    if (!selectedDate || !selectedShift) return;
    const [sStart, sEnd] = selectedShift.split("||");
    const normS = normalizeTime(sStart);
    const normE = normalizeTime(sEnd);

    const priorDates = Array.from(
      new Set(
        allExamDuties
          .filter(
            (d) =>
              d.exam_date < selectedDate &&
              normalizeTime(d.start_time) === normS &&
              normalizeTime(d.end_time) === normE
          )
          .map((d) => d.exam_date)
      )
    ).sort((a, b) => b.localeCompare(a));

    const prevDate = priorDates[0];
    if (!prevDate) {
      toast.info("No previous exam day duties found for this shift to rotate from.");
      return;
    }

    const prevShiftDuties = allExamDuties
      .filter(
        (d) =>
          d.exam_date === prevDate &&
          normalizeTime(d.start_time) === normS &&
          normalizeTime(d.end_time) === normE
      )
      .map((d) => ({ room_id: d.room_id, teacher_id: d.teacher_id }));

    const activeRoomIds = (
      seatPlans.length > 0
        ? rooms.filter((r) => seatPlans.some((sp) => sp.room_id === r.id && sp.allocated_students > 0))
        : rooms
    ).map((r) => r.id);

    const rotated = rotateDutiesByOneRoom(prevShiftDuties, activeRoomIds);
    setDuties(rotated);

    // Check rotated assignments for subject-teacher conflicts in today's rooms
    let conflictCount = 0;
    for (const a of rotated) {
      const roomClassIds = new Set(
        seatPlans
          .filter((sp) => sp.room_id === a.room_id && sp.allocated_students > 0)
          .map((sp) => sp.class_id)
      );
      const hasConflict = examSchedules.some(
        (sc) =>
          roomClassIds.has(sc.class_id) &&
          routines.some(
            (r) =>
              r.teacher_id === a.teacher_id &&
              r.class_id === sc.class_id &&
              r.subject_id === sc.subject_id
          )
      );
      if (hasConflict) conflictCount++;
    }

    if (conflictCount > 0) {
      toast.warning(
        `Copied ${rotated.length} assignment(s) rotated by +1 room (${conflictCount} subject-teacher conflict${conflictCount === 1 ? "" : "s"} detected — review before saving).`
      );
    } else {
      toast.success(
        `Copied ${rotated.length} assignment(s) from ${prevDate} rotated by +1 room. Click Save duties to store.`
      );
    }
  }, [selectedDate, selectedShift, allExamDuties, seatPlans, rooms, examSchedules, routines]);

  const handleAutoAssignEntireExam = useCallback(
    async (teachersPerRoom: 1 | 2) => {
      if (!selectedExam || teachers.length === 0) return;
      if (rooms.length === 0) {
        toast.warning("Add examination rooms in Exam setup before auto-assigning duties.");
        return;
      }
      if (hasChanges) {
        toast.warning("Save or discard your current shift's unsaved edits before running entire-exam auto-assign.");
        return;
      }
      setAutoAssigning(true);
      try {
        // Fetch all seat plans & schedules for this exam once
        const [allSeatsRes, allSchedsRes] = await Promise.all([
          fetchAllPages<{
            room_id: string;
            class_id: string;
            start_time: string;
            end_time: string;
            allocated_students: number;
          }>((from, to) =>
            supabase
              .from("exam_seat_plans")
              .select("room_id, class_id, start_time, end_time, allocated_students")
              .eq("exam_id", selectedExam)
              .order("id", { ascending: true })
              .range(from, to)
          ),
          fetchAllPages<{
            exam_date: string;
            start_time: string;
            end_time: string;
            class_id: string;
            subject_id: string;
          }>((from, to) =>
            supabase
              .from("exam_schedules")
              .select("exam_date, start_time, end_time, class_id, subject_id")
              .eq("exam_id", selectedExam)
              .order("exam_date", { ascending: true })
              .order("id", { ascending: true })
              .range(from, to)
          ),
        ]);
        if (allSeatsRes.error) throw allSeatsRes.error;
        if (allSchedsRes.error) throw allSchedsRes.error;

        const allSeatRows = allSeatsRes.data || [];
        const allSchedRows = allSchedsRes.data || [];

        // Distinct (exam_date, start_time, end_time) slots sorted chronologically
        const slotMap = new Map<string, { exam_date: string; start_time: string; end_time: string }>();
        for (const sc of allSchedRows) {
          const key = `${sc.exam_date}||${normalizeTime(sc.start_time)}||${normalizeTime(sc.end_time)}`;
          if (!slotMap.has(key)) {
            slotMap.set(key, {
              exam_date: sc.exam_date,
              start_time: sc.start_time,
              end_time: sc.end_time,
            });
          }
        }
        const slots = Array.from(slotMap.values()).sort(
          (a, b) =>
            a.exam_date.localeCompare(b.exam_date) ||
            normalizeTime(a.start_time).localeCompare(normalizeTime(b.start_time))
        );

        if (slots.length === 0) {
          toast.warning("No exam schedule dates/shifts found for this exam");
          return;
        }

        // Fetch duties across ALL exams for the target dates so cross-exam unique index (teacher_id, exam_date, start_time, end_time) never crashes with 23505
        const targetDates = Array.from(new Set(slots.map((s) => s.exam_date)));
        const crossExamBusyBySlot = new Map<string, Set<string>>();
        if (targetDates.length > 0) {
          const crossDutiesRes = await fetchAllPages<{
            exam_id: string | null;
            teacher_id: string;
            exam_date: string;
            start_time: string;
            end_time: string;
          }>((from, to) =>
            supabase
              .from("exam_duties")
              .select("exam_id, teacher_id, exam_date, start_time, end_time")
              .in("exam_date", targetDates)
              .order("id", { ascending: true })
              .range(from, to)
          );
          if (!crossDutiesRes.error && crossDutiesRes.data) {
            for (const cd of crossDutiesRes.data) {
              if (cd.exam_id === selectedExam) continue;
              const k = `${cd.exam_date}||${normalizeTime(cd.start_time)}||${normalizeTime(cd.end_time)}`;
              const set = crossExamBusyBySlot.get(k) ?? new Set<string>();
              set.add(cd.teacher_id);
              crossExamBusyBySlot.set(k, set);
            }
          }
        }

        const cumulativeCounts: Record<string, number> = {};
        const previousRoomByTeacher: Record<string, string> = {};
        const existingBySlot = new Map<string, DutyLocal[]>();
        for (const d of allExamDuties) {
          const k = `${d.exam_date}||${normalizeTime(d.start_time)}||${normalizeTime(d.end_time)}`;
          const arr = existingBySlot.get(k) || [];
          arr.push({ room_id: d.room_id, teacher_id: d.teacher_id });
          existingBySlot.set(k, arr);
          cumulativeCounts[d.teacher_id] = (cumulativeCounts[d.teacher_id] || 0) + 1;
        }

        const insertsToCreate: Array<{
          exam_id: string;
          room_id: string;
          teacher_id: string;
          exam_date: string;
          start_time: string;
          end_time: string;
        }> = [];
        let totalConflicts = 0;

        for (const slot of slots) {
          const normS = normalizeTime(slot.start_time);
          const normE = normalizeTime(slot.end_time);
          const slotKey = `${slot.exam_date}||${normS}||${normE}`;
          const existingInSlot = existingBySlot.get(slotKey) || [];
          const existingPairSet = new Set(
            existingInSlot.map((d) => `${d.room_id}::${d.teacher_id}`)
          );
          const busyElsewhere = crossExamBusyBySlot.get(slotKey) ?? new Set<string>();

          const shiftSeats = allSeatRows.filter(
            (sp) =>
              normalizeTime(sp.start_time) === normS &&
              normalizeTime(sp.end_time) === normE &&
              sp.allocated_students > 0
          );
          const activeRooms =
            shiftSeats.length > 0
              ? rooms.filter((r) => shiftSeats.some((sp) => sp.room_id === r.id))
              : rooms;

          const roomInputs = activeRooms.map((room) => {
            const roomClassIds = new Set(
              shiftSeats
                .filter((sp) => sp.room_id === room.id)
                .map((sp) => sp.class_id)
            );
            const roomScheds = allSchedRows.filter(
              (sc) =>
                sc.exam_date === slot.exam_date &&
                normalizeTime(sc.start_time) === normS &&
                normalizeTime(sc.end_time) === normE &&
                roomClassIds.has(sc.class_id)
            );
            return {
              roomId: room.id,
              examSubjects: roomScheds.map((sc) => ({
                classId: sc.class_id,
                subjectId: sc.subject_id,
              })),
            };
          });

          const res = autoAssignShiftDuties({
            rooms: roomInputs,
            teachers: teachers
              .filter((t) => !busyElsewhere.has(t.id))
              .map((t) => ({ id: t.id, name: t.name })),
            routines: routines.map((r) => ({
              teacherId: r.teacher_id,
              classId: r.class_id,
              subjectId: r.subject_id,
            })),
            existingShiftDuties: existingInSlot,
            cumulativeCounts,
            previousRoomByTeacher,
            teachersPerRoom,
          });

          totalConflicts += res.subjectConflictFallbacks;
          Object.assign(cumulativeCounts, res.updatedCounts);

          for (const a of res.assignments) {
            previousRoomByTeacher[a.teacher_id] = a.room_id;
            if (!existingPairSet.has(`${a.room_id}::${a.teacher_id}`)) {
              insertsToCreate.push({
                exam_id: selectedExam,
                room_id: a.room_id,
                teacher_id: a.teacher_id,
                exam_date: slot.exam_date,
                start_time: slot.start_time,
                end_time: slot.end_time,
              });
            }
          }
        }

        if (insertsToCreate.length === 0) {
          toast.info("All shifts across this examination already meet the selected coverage.");
          return;
        }

        for (let i = 0; i < insertsToCreate.length; i += 200) {
          const { error } = await supabase
            .from("exam_duties")
            .insert(insertsToCreate.slice(i, i + 200));
          if (error) throw error;
        }

        void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });

        toast.success(
          `Auto-assigned & saved ${insertsToCreate.length} duty slot(s) fairly across ${slots.length} exam shift(s)` +
            (totalConflicts > 0 ? ` (${totalConflicts} subject-conflict fallbacks)` : "") +
            "."
        );
        await fetchDuties();
      } catch (err: unknown) {
        toast.error(
          err instanceof Error ? err.message : "Failed to auto-assign entire exam duties"
        );
      } finally {
        setAutoAssigning(false);
      }
    },
    [selectedExam, teachers, supabase, allExamDuties, rooms, routines, hasChanges, fetchDuties, queryClient]
  );

  const formatTime = (t: string) => {
    try {
      if (!t) return "";
      const [hStr, mStr] = t.split(":");
      const h = Number(hStr);
      const m = Number(mStr);
      if (isNaN(h) || isNaN(m)) return t;
      const ampm = h >= 12 ? "PM" : "AM";
      const h12 = h % 12 || 12;
      return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
    } catch {
      return t;
    }
  };

  const formatDate = (d: string) => {
    try {
      if (!d) return "";
      const date = new Date(d + "T00:00:00");
      if (isNaN(date.getTime())) return d;
      return date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return d;
    }
  };

  const formatShortDateWithWeekday = (d: string) => {
    try {
      if (!d) return { label: d, weekday: "" };
      const date = new Date(d + "T00:00:00");
      if (isNaN(date.getTime())) return { label: d, weekday: "" };
      return {
        label: date.toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "short",
        }),
        weekday: date.toLocaleDateString("en-GB", { weekday: "short" }),
      };
    } catch {
      return { label: d, weekday: "" };
    }
  };

  const getShiftName = useCallback(
    (shiftStr: string, index?: number) => {
      if (!shiftStr) return "";
      const [startTime, endTime] = shiftStr.split("||");
      const normTime = (t: string) => (t || "").substring(0, 5);

      let shiftName = "";

      if (examConfig?.shifts) {
        const found = examConfig.shifts.find(
          (s) =>
            normTime(s.start_time) === normTime(startTime) &&
            normTime(s.end_time) === normTime(endTime)
        );
        if (found?.name) {
          shiftName = found.name;
        }
      }

      if (!shiftName && selectedExam) {
        try {
          const saved = localStorage.getItem(`exam_config_${selectedExam}`);
          if (saved) {
            const config = JSON.parse(saved) as {
              shifts?: Array<{
                name?: string;
                start_time?: string;
                end_time?: string;
              }>;
            };
            const found = (config.shifts || []).find(
              (s) =>
                normTime(s.start_time || "") === normTime(startTime) &&
                normTime(s.end_time || "") === normTime(endTime)
            );
            if (found?.name) {
              shiftName = found.name;
            }
          }
        } catch (storageErr) {
          console.warn(
            "[ExamDutiesTab] Failed to parse localStorage shift label:",
            storageErr
          );
        }
      }

      if (shiftName) {
        const cleanName = shiftName
          .replace(/\s*\([\d:APMapm\s\-–—to]+\)\s*$/i, "")
          .trim();
        return cleanName || shiftName;
      }

      if (index !== undefined) {
        return `Shift ${index + 1}`;
      }
      const idx = availableShifts.indexOf(shiftStr);
      if (idx !== -1) {
        return `Shift ${idx + 1}`;
      }
      return "Shift";
    },
    [selectedExam, examConfig, availableShifts]
  );

  // Sort available teachers strictly alphabetically (English A-Z)
  const getAvailableTeachers = (roomId: string) => {
    const assignedTeacherIds = new Set(duties.map((d) => d.teacher_id));
    const inThisRoom = new Set(
      duties.filter((d) => d.room_id === roomId).map((d) => d.teacher_id)
    );
    return teachers
      .filter((t) => !assignedTeacherIds.has(t.id) || inThisRoom.has(t.id))
      .sort((a, b) => compareEnglishNames(a.name, b.name));
  };

  const shiftSubjectsSummary = useMemo(() => {
    const seen = new Set<string>();
    const result: {
      class_name: string;
      subject_name: string;
      teacher_names: string[];
    }[] = [];
    examSchedules.forEach((es) => {
      const cls = classes.find((c) => c.id === es.class_id);
      const sub = subjects.find((s) => s.id === es.subject_id);
      const key = `${es.class_id}-${es.subject_id}`;
      if (!seen.has(key) && cls && sub) {
        seen.add(key);
        const matchingRoutines = routines.filter(
          (r) => r.class_id === es.class_id && r.subject_id === es.subject_id
        );
        const teacherIds = Array.from(
          new Set(matchingRoutines.map((r) => r.teacher_id))
        );
        const names = teacherIds
          .map((tid) => teachers.find((t) => t.id === tid)?.name)
          .filter((name): name is string => !!name)
          .sort(compareEnglishNames);

        result.push({
          class_name: cls.name,
          subject_name: sub.name,
          teacher_names: names,
        });
      }
    });
    return result;
  }, [examSchedules, classes, subjects, routines, teachers]);

  const handleSave = async () => {
    if (
      !selectedExam ||
      !selectedDate ||
      !selectedShift ||
      loadedScopeKey !== currentScopeKey
    )
      return;
    setSaving(true);
    const [start_time, end_time] = selectedShift.split("||");
    const normSelectedStart = normalizeTime(start_time);
    const normSelectedEnd = normalizeTime(end_time);

    try {
      // Pre-check cross-exam duty conflicts BEFORE deleting existing duties so a 23505 never wipes the shift
      if (duties.length > 0) {
        const teacherIds = Array.from(new Set(duties.map((d) => d.teacher_id)));
        const { data: sameDateRows, error: conflictCheckErr } = await supabase
          .from("exam_duties")
          .select("exam_id, teacher_id, start_time, end_time")
          .eq("exam_date", selectedDate)
          .neq("exam_id", selectedExam)
          .in("teacher_id", teacherIds);
        if (conflictCheckErr) throw conflictCheckErr;
        const overlappingTeacherIds = (sameDateRows || [])
          .filter(
            (r) =>
              normalizeTime(r.start_time) === normSelectedStart &&
              normalizeTime(r.end_time) === normSelectedEnd
          )
          .map((r) => r.teacher_id);
        if (overlappingTeacherIds.length > 0) {
          const names = overlappingTeacherIds
            .map((tid) => teachers.find((t) => t.id === tid)?.name || "a teacher")
            .join(", ");
          toast.error(
            `Cannot save: ${names} already has an invigilation duty in another exam during this exact shift.`
          );
          return;
        }
      }

      const { data: existingDuties, error: fetchError } = await fetchAllPages(
        (from, to) =>
          supabase
            .from("exam_duties")
            .select("id, start_time, end_time")
            .eq("exam_id", selectedExam)
            .eq("exam_date", selectedDate)
            .order("id", { ascending: true })
            .range(from, to)
      );

      if (fetchError) throw fetchError;

      const idsToDelete = (existingDuties || [])
        .filter(
          (d) =>
            normalizeTime(d.start_time) === normSelectedStart &&
            normalizeTime(d.end_time) === normSelectedEnd
        )
        .map((d) => d.id);

      if (idsToDelete.length > 0) {
        const { error: deleteError } = await supabase
          .from("exam_duties")
          .delete()
          .in("id", idsToDelete);
        if (deleteError) throw deleteError;
      }

      const inserts = duties.map((d) => ({
        exam_id: selectedExam,
        room_id: d.room_id,
        teacher_id: d.teacher_id,
        exam_date: selectedDate,
        start_time,
        end_time,
      }));

      if (inserts.length > 0) {
        const { error } = await supabase.from("exam_duties").insert(inserts);
        if (error) throw error;
      }

      setSavedDuties([...duties]);
      // Persist per-exam guest invigilator duty overrides cleanly across reloads
      try {
        const guestMap: Record<string, number> = {};
        guestTeachers.forEach((g) => {
          guestMap[g.id] = g.duties;
        });
        localStorage.setItem(
          `exam_guest_duties_${selectedExam}`,
          JSON.stringify(guestMap)
        );
      } catch {
        // Ignore storage errors
      }
      toast.success("Duties saved");
      void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
      await fetchDuties();
    } catch {
      toast.error("Failed to save duties");
      void fetchDuties();
    } finally {
      setSaving(false);
    }
  };

  // Restore persisted per-exam guest invigilator duty counts when exam OR base guest list changes
  // (explicitly resets to defaultGuestTeachers when an exam has no saved overrides so counts never leak across exams)
  useEffect(() => {
    if (!selectedExam || defaultGuestTeachers.length === 0) return;
    try {
      const raw = localStorage.getItem(`exam_guest_duties_${selectedExam}`);
      if (!raw) {
        setGuestTeachers(defaultGuestTeachers.map((g) => ({ ...g })));
        return;
      }
      const savedMap = JSON.parse(raw) as Record<string, number>;
      setGuestTeachers(
        defaultGuestTeachers.map((g) =>
          typeof savedMap[g.id] === "number"
            ? { ...g, duties: Math.max(0, savedMap[g.id]) }
            : { ...g }
        )
      );
    } catch {
      setGuestTeachers(defaultGuestTeachers.map((g) => ({ ...g })));
    }
  }, [selectedExam, defaultGuestTeachers]);

  const handleUpdateGuestDuties = (guestId: string, count: number) => {
    const safeCount = Math.max(0, count);
    setGuestTeachers((prev) => {
      const next = prev.map((g) =>
        g.id === guestId ? { ...g, duties: safeCount } : g
      );
      if (selectedExam) {
        try {
          const guestMap: Record<string, number> = {};
          next.forEach((g) => {
            guestMap[g.id] = g.duties;
          });
          localStorage.setItem(
            `exam_guest_duties_${selectedExam}`,
            JSON.stringify(guestMap)
          );
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  };

  const selectedExamName =
    exams.find((e) => e.id === selectedExam)?.name || "";
  const shiftTimes = selectedShift ? selectedShift.split("||") : ["", ""];
  const examDutyRate = Number(schoolInfo?.exam_duty_rate) || 0;
  const hasDutyRate = examDutyRate > 0;
  const regularTotalDuties = Object.values(liveDutyCounts).reduce(
    (sum, c) => sum + (c || 0),
    0
  );
  const guestTotalDuties = guestTeachers.reduce(
    (sum, g) => sum + (g.duties || 0),
    0
  );
  const grandTotalDutyCount = regularTotalDuties + guestTotalDuties;
  const grandTotalRemuneration = grandTotalDutyCount * examDutyRate;

  const printRows = useMemo(() => {
    const rows: {
      roomName: string;
      classText: string;
      subjectText: string;
      teachers: { name: string; designation: string; phone: string }[];
    }[] = [];

    const detailsToShow =
      roomDutyDetails.length > 0
        ? roomDutyDetails
        : rooms
          .filter((r) => duties.some((d) => d.room_id === r.id))
          .map((r) => ({
            room: r,
            seatedClasses: [] as RoomDutyDetail["seatedClasses"],
            examSubjects: [] as RoomDutyDetail["examSubjects"],
            assignedTeachers: duties
              .filter((d) => d.room_id === r.id)
              .map((d) => d.teacher_id),
          }));

    detailsToShow.forEach((detail) => {
      if (detail.assignedTeachers.length === 0) return;

      const classText =
        detail.seatedClasses.length > 0
          ? detail.seatedClasses
            .map(
              (sc) =>
                `${escapeHtml(sc.class_name)}${sc.section_name ? ` (${escapeHtml(sc.section_name)})` : ""
                }`
            )
            .join("<br />")
          : "—";

      const classOrder: string[] = [];
      const subjectsByClass = new Map<
        string,
        { className: string; subjects: string[] }
      >();

      detail.seatedClasses.forEach((sc) => {
        const key = sc.class_name.trim();
        if (key && !classOrder.includes(key)) {
          classOrder.push(key);
        }
      });

      detail.examSubjects.forEach((es) => {
        const key = es.class_name.trim();
        if (!subjectsByClass.has(key)) {
          subjectsByClass.set(key, {
            className: es.class_name.trim(),
            subjects: [],
          });
          if (!classOrder.includes(key)) {
            classOrder.push(key);
          }
        }
        const group = subjectsByClass.get(key)!;
        const subName = es.subject_name.trim();
        if (subName && !group.subjects.includes(subName)) {
          group.subjects.push(subName);
        }
      });

      const subjectLines: string[] = [];
      classOrder.forEach((key) => {
        const group = subjectsByClass.get(key);
        if (group && group.subjects.length > 0) {
          group.subjects.forEach((sub) => {
            subjectLines.push(
              `${escapeHtml(group.className)}: ${escapeHtml(sub)}`
            );
          });
        }
      });

      const subjectText =
        subjectLines.length > 0 ? subjectLines.join("<br />") : "—";

      const teacherList = detail.assignedTeachers
        .map((tid) => {
          const t = teachers.find((x) => x.id === tid);
          return {
            name: t?.name || "Unknown",
            designation: t?.designation || "—",
            phone: t?.phone || "—",
          };
        })
        .sort((a, b) => compareEnglishNames(a.name, b.name));

      rows.push({
        roomName: detail.room.name,
        classText,
        subjectText,
        teachers: teacherList,
      });
    });

    return rows;
  }, [roomDutyDetails, rooms, duties, teachers]);

  const handlePrint = () => {
    const dateObj = new Date(selectedDate + "T00:00:00");
    const dayName = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString("en-GB", { weekday: "long" })
      : "";
    const formattedDateStr = !isNaN(dateObj.getTime())
      ? dateObj
        .toLocaleDateString("en-GB", {
          day: "2-digit",
          month: "long",
          year: "numeric",
        })
        .toUpperCase()
      : selectedDate;
    const subtitleDateStr = !isNaN(dateObj.getTime())
      ? dateObj.toLocaleDateString("en-GB", { day: "numeric", month: "long" })
      : selectedDate;

    const currentShiftName = getShiftName(selectedShift);
    const shiftTimeFormatted =
      shiftTimes[0] && shiftTimes[1]
        ? `${formatTime(shiftTimes[0])} — ${formatTime(shiftTimes[1])}`
        : "";

    let tableRowsHtml = "";
    if (printRows.length > 0) {
      printRows.forEach((row, roomIdx) => {
        row.teachers.forEach((teacher, tIdx) => {
          tableRowsHtml += "<tr>";
          if (tIdx === 0) {
            tableRowsHtml += `<td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 500; font-size: 10pt;" rowspan="${row.teachers.length
              }">${(roomIdx + 1).toString().padStart(2, "0")}</td>`;
            tableRowsHtml += `<td style="text-align: center; font-weight: 600; font-size: 11pt; color: var(--p-ink);" rowspan="${row.teachers.length
              }">${escapeHtml(row.roomName)}</td>`;
            tableRowsHtml += `<td rowspan="${row.teachers.length}">${row.classText}</td>`;
            tableRowsHtml += `<td rowspan="${row.teachers.length}">${row.subjectText}</td>`;
          }
          tableRowsHtml += `<td style="font-weight: 500; font-size: 10pt; color: var(--p-ink);">${escapeHtml(
            teacher.name
          )}</td>`;
          tableRowsHtml += `<td style="border-bottom: 0.85pt dashed var(--p-table-border, var(--p-hair));"></td>`;
          tableRowsHtml += "</tr>";
        });
      });
    } else {
      tableRowsHtml = `<tr><td colspan="6" style="padding: 16px; text-align: center; color: var(--p-ink-3);">No duties assigned for this session</td></tr>`;
    }

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const shiftSegment = currentShiftName
      ? `${currentShiftName}${shiftTimeFormatted ? ` (${shiftTimeFormatted})` : ""
      }`
      : "";
    const rosterYear =
      (!isNaN(dateObj.getTime()) ? String(dateObj.getFullYear()) : "") ||
      String(schoolInfo?.current_academic_year || new Date().getFullYear());
    const cleanedExamName = (selectedExamName || "").trim();
    const hasYearInName = Boolean(
      rosterYear && cleanedExamName.includes(rosterYear)
    );
    const rosterTitle = [
      cleanedExamName,
      "HALL GUARD DUTY ROSTER",
      hasYearInName ? "" : rosterYear,
    ]
      .filter(Boolean)
      .join(" ");
    const titleHtml = renderDocTitle(rosterTitle);
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("DTR"),
      timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>DATE:</strong> ${escapeHtml(
      subtitleDateStr || formattedDateStr || "—"
    )}${dayName ? ` &nbsp;|&nbsp; <strong>DAY:</strong> ${escapeHtml(dayName)}` : ""
      }</div>
        ${shiftSegment ? `<div><strong>SHIFT:</strong> ${escapeHtml(shiftSegment)}</div>` : ""}
      </div>
      <table class="pd-table" style="margin-bottom: 16px;">
        <thead>
          <tr>
            <th style="width: 36px; text-align: center;">Sl.</th>
            <th style="width: 58px; text-align: center;">Hall</th>
            <th style="width: 19%;">Class</th>
            <th style="width: 21%;">Subject</th>
            <th>Teacher Name</th>
            <th style="width: 135px; text-align: center;">Signature</th>
          </tr>
        </thead>
        <tbody>${tableRowsHtml}</tbody>
      </table>
      ${footerHtml}
    `;

    const fullHtml = wrapInPrintHtml({
      title: `Hall Guard Duty - ${formattedDateStr}`,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "flow",
      school: schoolInfo,
      body: bodyHtml,
      extraCss: `
        .pd-doc-title { text-transform: none !important; }
        .pd-table { font-size: 10pt !important; }
        .pd-table th { font-size: 9.5pt !important; font-weight: 600 !important; padding: 2.2mm 2.4mm !important; letter-spacing: 0.03em !important; }
        .pd-table td { font-size: 10pt !important; padding: 2.2mm 2.4mm !important; line-height: 1.4 !important; }
      `,
    });
    printHtml(fullHtml);
  };

  const handlePrintTotalDutyCounts = () => {
    if (!selectedExam) {
      toast.error("Please select an exam first");
      return;
    }
    if (hasChanges) {
      toast.warning(
        "Printing preview includes unsaved duty changes. Click Save duties to store them permanently."
      );
    }

    const rate = Number(schoolInfo?.exam_duty_rate) || 0;
    const hasRate = rate > 0;

    const regularEntries = teachers
      .filter((t) => (liveDutyCounts[t.id] || 0) > 0)
      .map((t) => ({
        id: t.id,
        name: t.name,
        designation: t.designation || "—",
        phone: t.phone || "—",
        count: liveDutyCounts[t.id] || 0,
        isGuest: false,
      }));

    const guestEntries = guestTeachers
      .filter((g) => g.duties > 0)
      .map((g) => ({
        id: g.id,
        name: g.name,
        designation: g.designation || "Guest Teacher",
        phone: g.phone || "—",
        count: g.duties,
        isGuest: true,
      }));

    const combinedEntries = [...regularEntries, ...guestEntries].sort((a, b) =>
      compareEnglishNames(a.name, b.name)
    );
    const totalDuties = combinedEntries.reduce(
      (sum, item) => sum + item.count,
      0
    );
    const grandTotalAmount = totalDuties * rate;

    const tableRowsHtml = combinedEntries
      .map((t, index) => {
        const amount = t.count * rate;
        return `
          <tr>
            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${(
            index + 1
          )
            .toString()
            .padStart(2, "0")}</td>
            <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(
              t.name
            )}${t.isGuest
              ? ' <span data-emphasis="true" style="font-size: 7.5pt; color: var(--p-accent); border: 0.5pt solid var(--p-accent); padding: 1px 4px; border-radius: 3px; margin-left: 4px;">Guest</span>'
              : ""
          }</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${t.count
          }</td>
            ${hasRate
            ? `<td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${rate}</td>
                   <td data-emphasis="true" style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${amount.toLocaleString()}</td>`
            : ""
          }
            <td style="width: 180px; min-width: 175px;"></td>
          </tr>
        `;
      })
      .join("");

    const reportTitle = hasRate
      ? "EXAM DUTY & PAY BILL"
      : "EXAMINATION DUTY SUMMARY";

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle(reportTitle);
    const sigHtml = renderSignatureBlocks([
      { title: "Prepared By" },
      { title: "Exam Controller" },
      { title: "Principal", name: schoolInfo?.principal_name || undefined },
    ]);
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("DTB"),
      timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(
      selectedExamName || "Examination"
    )}</div>
        <div><strong>TOTAL DUTIES:</strong> ${totalDuties}</div>
        ${hasRate
        ? `<div><strong>PAYABLE:</strong> BDT ${grandTotalAmount.toLocaleString()}</div>`
        : ""
      }
      </div>
      <table class="pd-table" style="margin-bottom: 16px;">
        <thead>
          <tr>
            <th style="width: 48px; text-align: center;">Sl.</th>
            <th>Teacher Name</th>
            <th style="width: 90px; text-align: center;">Duties</th>
            ${hasRate
        ? `<th style="width: 100px; text-align: right;">Rate</th>
                   <th style="width: 120px; text-align: right;">Amount</th>`
        : ""
      }
            <th style="width: 180px; min-width: 175px; text-align: center;">Signature</th>
          </tr>
        </thead>
        <tbody>${tableRowsHtml}</tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td colspan="2" style="text-align: right; padding-right: 12px;">GRAND TOTAL</td>
            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalDuties}</td>
            ${hasRate
        ? `<td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">—</td>
                   <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${grandTotalAmount.toLocaleString()}</td>`
        : ""
      }
            <td></td>
          </tr>
        </tfoot>
      </table>
      ${hasRate && grandTotalAmount > 0
        ? `<div class="pd-words-box" style="margin-bottom: 8px;"><strong>Total Amount in Words:</strong> ${escapeHtml(
          amountInWords(grandTotalAmount)
        )}</div>`
        : ""
      }
      ${sigHtml}
      ${footerHtml}
    `;

    const fullHtml = wrapInPrintHtml({
      title: `${reportTitle} - ${selectedExamName}`,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "flow",
      school: schoolInfo,
      body: bodyHtml,
      extraCss: `
        .pd-table { font-size: 10pt !important; }
        .pd-table th { font-size: 9.5pt !important; font-weight: 600 !important; padding: 2.4mm 3mm !important; letter-spacing: 0.03em !important; }
        .pd-table td { font-size: 10pt !important; padding: 2.5mm 3.2mm !important; }
      `,
    });
    printHtml(fullHtml);
  };

  const handlePrintTeacherDutySlip = (t: TeacherInfo) => {
    if (!selectedExam) return;
    const teacherDuties = getTeacherDuties(t.id);
    if (teacherDuties.length === 0) {
      toast.warning(`No duties found for ${t.name}`);
      return;
    }

    const rate = Number(schoolInfo?.exam_duty_rate) || 0;
    const hasRate = rate > 0;
    const totalRemuneration = teacherDuties.length * rate;

    const examDateRangeText =
      availableDates.length > 0
        ? availableDates.length === 1
          ? formatDate(availableDates[0])
          : `${formatDate(availableDates[0])} — ${formatDate(
            availableDates[availableDates.length - 1]
          )}`
        : "";

    const dutyRowsHtml = teacherDuties
      .map((d) => {
        const dateObj = new Date(d.date + "T00:00:00");
        const dayName = !isNaN(dateObj.getTime())
          ? dateObj.toLocaleDateString("en-GB", { weekday: "long" })
          : "—";
        return `
          <tr>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${d.sl
            .toString()
            .padStart(2, "0")}</td>
            <td data-emphasis="true">${formatDate(d.date)}</td>
            <td style="text-align: center;">${dayName}</td>
            <td style="text-align: center;">
              <div data-emphasis="true">${escapeHtml(
              getShiftName(d.startTime + "||" + d.endTime)
            )}</div>
              <div style="font-size: 8pt; color: var(--p-ink-2); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">(${formatTime(
              d.startTime
            )} — ${formatTime(d.endTime)})</div>
            </td>
            <td data-emphasis="true" style="text-align: center; font-size: 10.5pt; color: var(--p-ink);">${escapeHtml(
              d.roomName
            )}</td>
            <td style="width: 150px; min-width: 140px;"></td>
          </tr>
        `;
      })
      .join("");

    const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
    const titleHtml = renderDocTitle("TEACHER DUTY SCHEDULE & VOUCHER");
    const sigHtml = renderSignatureBlocks([
      { title: "Teacher's Signature" },
      { title: "Exam Controller" },
      {
        title: "Head of Institute",
        name: schoolInfo?.principal_name || undefined,
      },
    ]);
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("DTS"),
      timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row">
        <div><strong>TEACHER:</strong> ${escapeHtml(
      t.name
    )} &nbsp;|&nbsp; <strong>DESIGNATION:</strong> ${escapeHtml(
      t.designation || "—"
    )}</div>
        <div><strong>EXAMINATION:</strong> ${escapeHtml(
      selectedExamName || "Examination"
    )}</div>
        <div><strong>TOTAL DUTIES:</strong> ${teacherDuties.length}</div>
        ${hasRate
        ? `<div><strong>NET PAYABLE:</strong> BDT ${totalRemuneration.toLocaleString()}</div>`
        : examDateRangeText
          ? `<div><strong>PERIOD:</strong> ${escapeHtml(
            examDateRangeText
          )}</div>`
          : ""
      }
      </div>
      <table class="pd-table" style="margin-bottom: 16px;">
        <thead>
          <tr>
            <th style="width: 44px; text-align: center;">Sl.</th>
            <th style="width: 125px;">Exam Date</th>
            <th style="width: 95px; text-align: center;">Day</th>
            <th style="width: 155px; text-align: center;">Shift</th>
            <th style="text-align: center;">Assigned Room</th>
            <th style="width: 150px; min-width: 140px; text-align: center;">Signature</th>
          </tr>
        </thead>
        <tbody>${dutyRowsHtml}</tbody>
      </table>
      ${hasRate && totalRemuneration > 0
        ? `<div class="pd-words-box" style="margin-bottom: 8px;"><strong>Payable in Words:</strong> ${escapeHtml(
          amountInWords(totalRemuneration)
        )}</div>`
        : ""
      }
      ${sigHtml}
      ${footerHtml}
    `;

    const fullHtml = wrapInPrintHtml({
      title: `Teacher Duty Schedule - ${t.name}`,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "flow",
      school: schoolInfo,
      body: bodyHtml,
      extraCss: `
        .pd-table { font-size: 10pt !important; }
        .pd-table th { font-size: 9.5pt !important; font-weight: 600 !important; padding: 2.2mm 2.8mm !important; }
        .pd-table td { font-size: 10pt !important; padding: 2.2mm 2.8mm !important; }
      `,
    });
    printHtml(fullHtml);
  };

  const displayRoomDetails = useMemo(
    () =>
      roomDutyDetails.length > 0
        ? roomDutyDetails
        : rooms.map((r) => ({
          room: r,
          seatedClasses: [] as RoomDutyDetail["seatedClasses"],
          examSubjects: [] as RoomDutyDetail["examSubjects"],
          assignedTeachers: duties
            .filter((d) => d.room_id === r.id)
            .map((d) => d.teacher_id),
        })),
    [roomDutyDetails, rooms, duties]
  );

  const unstaffedRoomsCount = useMemo(
    () =>
      displayRoomDetails.filter((rd) => rd.assignedTeachers.length === 0)
        .length,
    [displayRoomDetails]
  );

  const dutyKpiItems: ExamKpiItem[] = useMemo(() => {
    const items: ExamKpiItem[] = [
      {
        id: "duty-rooms",
        label: "Active halls",
        value: displayRoomDetails.length.toLocaleString(),
        primaryFact: "Rooms in this shift",
      },
      {
        id: "duty-assigned",
        label: "Shift teachers",
        value: duties.length.toLocaleString(),
        primaryFact: `${teachers.length} faculty members available`,
      },
      {
        id: "duty-coverage",
        label: "Unstaffed rooms",
        value: unstaffedRoomsCount.toLocaleString(),
        badge:
          unstaffedRoomsCount === 0 && displayRoomDetails.length > 0
            ? { text: "All covered", tone: "success" }
            : unstaffedRoomsCount > 0
              ? { text: "Needs staff", tone: "warning" }
              : { text: "No rooms", tone: "neutral" },
        primaryFact:
          unstaffedRoomsCount > 0
            ? `${unstaffedRoomsCount} room${unstaffedRoomsCount === 1 ? "" : "s"
            } without invigilator`
            : "Every active room has coverage",
      },
    ];

    if (hasDutyRate) {
      items.push({
        id: "duty-bill",
        label: "Total duty bill",
        prefix: "BDT",
        value: grandTotalRemuneration.toLocaleString(),
        badge: { text: `${grandTotalDutyCount} duties`, tone: "accent" },
        primaryFact: `Rate BDT ${examDutyRate.toLocaleString()} per duty`,
      });
    }

    return items;
  }, [
    displayRoomDetails.length,
    duties.length,
    teachers.length,
    unstaffedRoomsCount,
    hasDutyRate,
    grandTotalRemuneration,
    grandTotalDutyCount,
    examDutyRate,
  ]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.designation.toLowerCase().includes(q)
    );
  }, [teachers, teacherSearch]);

  const filteredGuestTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return guestTeachers;
    return guestTeachers.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.designation.toLowerCase().includes(q)
    );
  }, [guestTeachers, teacherSearch]);

  const runWithDutyDirtyCheck = useCallback(
    (title: string, description: string, action: () => void) => {
      if (hasChanges) {
        setConfirmScopeDialog({
          open: true,
          title,
          description,
          pendingAction: action,
        });
      } else {
        action();
      }
    },
    [hasChanges]
  );

  return (
    <div
      className={cn(
        "space-y-5 w-full max-w-full min-w-0",
        hasChanges && "pb-20 sm:pb-16"
      )}
    >
      {/* Toolbar: Date Pills, Shift Selector & Actions */}
      <div className={cn(DASH_CARD, "p-4 space-y-3.5")}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-wrap">
            {!isControlled && (
              <Select value={selectedExam} onValueChange={setSelectedExam}>
                <SelectTrigger className="w-full sm:w-[200px] h-10 rounded-lg border-border-strong bg-card font-medium">
                  <SelectValue placeholder="Select examination" />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Select
              value={selectedDate}
              onValueChange={(nextDate) => {
                if (nextDate === selectedDate) return;
                runWithDutyDirtyCheck(
                  "Discard unsaved duty changes?",
                  "You have unsaved duty changes for this day. Switching days will lose them.",
                  () => setSelectedDate(nextDate)
                );
              }}
              disabled={!selectedExam || availableDates.length === 0}
            >
              <SelectTrigger
                aria-label="Select exam date"
                className="w-full sm:w-[220px] h-10 rounded-lg border-border-strong bg-card font-medium tabular-nums"
              >
                <SelectValue placeholder="Select exam date" />
              </SelectTrigger>
              <SelectContent>
                {availableDates.map((d) => {
                  const { label, weekday } = formatShortDateWithWeekday(d);
                  return (
                    <SelectItem key={d} value={d}>
                      {label}
                      {weekday ? ` (${weekday})` : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            <Select
              value={selectedShift}
              onValueChange={(nextShift) => {
                if (nextShift === selectedShift) return;
                runWithDutyDirtyCheck(
                  "Discard unsaved duty changes?",
                  "You have unsaved duty changes for this shift. Switching shifts will lose them.",
                  () => setSelectedShift(nextShift)
                );
              }}
              disabled={!selectedDate || availableShifts.length === 0}
            >
              <SelectTrigger
                aria-label="Select exam shift"
                className="w-full sm:w-[250px] h-10 rounded-lg border-border-strong bg-card font-medium tabular-nums"
              >
                <SelectValue placeholder="Select shift" />
              </SelectTrigger>
              <SelectContent>
                {availableShifts.map((s, idx) => {
                  const sTimes = s.split("||");
                  const timeStr =
                    sTimes[0] && sTimes[1]
                      ? ` (${formatTime(sTimes[0])} – ${formatTime(sTimes[1])})`
                      : "";
                  return (
                    <SelectItem key={s} value={s}>
                      {getShiftName(s, idx)}
                      {timeStr}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto lg:justify-end shrink-0">
            {selectedExam && teachers.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving || autoAssigning}
                    className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-primary/40 bg-[var(--primary-tint)] text-[var(--accent-foreground)] hover:bg-[var(--primary-tint)]/80 gap-1.5 font-semibold"
                  >
                    {autoAssigning ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Wand2 className="size-4" strokeWidth={1.75} />
                    )}
                    <span>{autoAssigning ? "Assigning..." : "Auto-assign"}</span>
                    <ChevronDown className="size-3.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuLabel>Current shift (fair &amp; conflict-free)</DropdownMenuLabel>
                  <DropdownMenuItem
                    disabled={!selectedShift}
                    onClick={() => handleAutoAssignCurrentShift(1)}
                  >
                    <Wand2 className="text-primary" />
                    <span>Fill shift — 1 invigilator / room</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!selectedShift}
                    onClick={() => handleAutoAssignCurrentShift(2)}
                  >
                    <Wand2 className="text-primary" />
                    <span>Fill shift — 2 invigilators / room</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!selectedShift}
                    onClick={handleCopyPreviousDayRotated}
                  >
                    <RotateCw className="text-text-secondary" />
                    <span>Copy previous day (+1 room rotation)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Entire examination (all dates &amp; shifts)</DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() => void handleAutoAssignEntireExam(1)}
                  >
                    <Users className="text-primary" />
                    <span>Auto-assign &amp; save all shifts (1 / room)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => void handleAutoAssignEntireExam(2)}
                  >
                    <Users className="text-primary" />
                    <span>Auto-assign &amp; save all shifts (2 / room)</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {selectedShift && duties.length > 0 && (
              <Button
                asChild
                variant="outline"
                className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
              >
                <Link
                  href={`/administration/messages?tab=alerts&section=exam_duties${
                    selectedExam ? `&exam_id=${encodeURIComponent(selectedExam)}` : ""
                  }`}
                >
                  <MessageSquare className="size-4" strokeWidth={1.75} />
                  <span>Notify in Messages</span>
                </Link>
              </Button>
            )}

            {selectedShift && duties.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={handlePrint}
                className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
              >
                <Printer className="size-4" strokeWidth={1.75} />
                <span>Print duty list</span>
              </Button>
            )}

            {selectedExam && (
              <Button
                type="button"
                variant="outline"
                onClick={handlePrintTotalDutyCounts}
                className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
                title={
                  hasDutyRate
                    ? "Print duty pay bill"
                    : "Print total duty counts report"
                }
              >
                <Printer className="size-4" strokeWidth={1.75} />
                <span>
                  {hasDutyRate ? "Print duty bill" : "Print total duties"}
                </span>
              </Button>
            )}

            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={
                !selectedShift || saving || loadedScopeKey !== currentScopeKey
              }
              className={cn(
                "w-full sm:w-auto min-w-0 h-11 sm:h-10 px-3 sm:px-4 text-[13px] sm:text-[13.5px] rounded-lg gap-1.5 font-semibold",
                !selectedExam && "col-span-2 sm:col-span-1"
              )}
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="size-4" strokeWidth={1.75} />
                  <span>Save duties</span>
                </>
              )}
            </Button>
          </div>
        </div>

      </div>

      {!selectedExam && (
        <EmptyState
          icon={UserCheck}
          title="Pick an exam for room duty"
          description="Choose an exam, date, and shift to assign teachers to rooms."
        />
      )}

      {selectedExam && availableDates.length === 0 && schedules.length === 0 && (
        <div className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[13.5px]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="size-4 text-[var(--warning-text)] mt-0.5 shrink-0" />
            <span className="text-[var(--warning-text)]">
              No exam schedule found for this examination. Create an exam
              schedule with dates and shifts first.
            </span>
          </div>
          <Button
            asChild
            variant="outline"
            size="xs"
            className="border-[var(--warning-border)] bg-card shrink-0"
          >
            <Link
              href={
                selectedExam
                  ? `/exams?tab=schedule&examId=${encodeURIComponent(selectedExam)}`
                  : "/exams?tab=schedule"
              }
            >
              Open exam schedule
            </Link>
          </Button>
        </div>
      )}

      {selectedShift && (
        <>
          <ExamKpiStrip items={dutyKpiItems} ariaLabel="Exam duty summary" />

          {/* Shift Subjects Reference */}
          {shiftSubjectsSummary.length > 0 && (
            <div className={cn(DASH_CARD, "px-5 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2")}>
              <span className="text-[13px] font-semibold text-text-muted shrink-0 sm:mr-1">
                Papers in this shift:
              </span>
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-1.5 min-w-0 flex-1">
                {shiftSubjectsSummary.map((s, idx) => {
                  const teacherSuffix =
                    s.teacher_names.length > 0
                      ? ` (${s.teacher_names.join(", ")})`
                      : "";
                  return (
                    <Badge
                      key={idx}
                      variant="info"
                      className="flex sm:inline-flex w-full sm:w-auto justify-start h-auto min-h-7 py-1 px-2.5 whitespace-normal text-left leading-snug"
                    >
                      {s.class_name}: {s.subject_name}
                      {teacherSuffix}
                    </Badge>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left (8 cols): Room Assignment Cards */}
            <div className="lg:col-span-8 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {displayRoomDetails.map((detail) => {
                  const roomDutiesList = duties
                    .filter((d) => d.room_id === detail.room.id)
                    .sort((a, b) =>
                      compareEnglishNames(
                        teachers.find((t) => t.id === a.teacher_id)?.name,
                        teachers.find((t) => t.id === b.teacher_id)?.name
                      )
                    );
                  const availableForRoom = getAvailableTeachers(
                    detail.room.id
                  ).filter(
                    (t) => !roomDutiesList.some((d) => d.teacher_id === t.id)
                  );

                  return (
                    <section
                      key={detail.room.id}
                      className={cn(DASH_CARD, "overflow-hidden")}
                    >
                      <div className="px-5 py-3.5 border-b border-border space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-foreground">
                            {detail.room.name}
                          </h2>
                          <Badge
                            variant={
                              roomDutiesList.length > 0 ? "success" : "warning"
                            }
                            className="tabular-nums"
                          >
                            {roomDutiesList.length}{" "}
                            {roomDutiesList.length === 1
                              ? "invigilator"
                              : "invigilators"}
                          </Badge>
                        </div>

                        {detail.seatedClasses.length > 0 && (
                          <div
                            className={cn(
                              "grid gap-1.5",
                              detail.seatedClasses.length > 1
                                ? "grid-cols-2"
                                : "grid-cols-1"
                            )}
                          >
                            {detail.seatedClasses.map((sc, idx) => {
                              const label = `${sc.class_name}${
                                sc.section_name ? ` (${sc.section_name})` : ""
                              }`;
                              const isLastOdd =
                                detail.seatedClasses.length > 1 &&
                                detail.seatedClasses.length % 2 === 1 &&
                                idx === detail.seatedClasses.length - 1;
                              return (
                                <Badge
                                  key={idx}
                                  variant="outline"
                                  title={`${label} · ${sc.allocated_students}`}
                                  className={cn(
                                    "flex w-full min-w-0 justify-between h-7 px-2.5 text-[12.5px] font-normal tabular-nums",
                                    isLastOdd && "col-span-2"
                                  )}
                                >
                                  <span className="truncate">{label}</span>
                                  <span className="shrink-0 font-semibold text-foreground">
                                    {sc.allocated_students}
                                  </span>
                                </Badge>
                              );
                            })}
                          </div>
                        )}

                        {detail.examSubjects.length > 0 && (() => {
                          const grouped = new Map<
                            string,
                            { className: string; subjects: string[] }
                          >();
                          detail.examSubjects.forEach((es) => {
                            const key = es.class_name.trim();
                            if (!grouped.has(key)) {
                              grouped.set(key, {
                                className: es.class_name.trim(),
                                subjects: [],
                              });
                            }
                            const sub = es.subject_name.trim();
                            if (
                              sub &&
                              !grouped.get(key)!.subjects.includes(sub)
                            ) {
                              grouped.get(key)!.subjects.push(sub);
                            }
                          });
                          const subjectItems = Array.from(grouped.values()).flatMap(
                            (g, idx) =>
                              g.subjects.map((sub, sIdx) => ({
                                key: `${idx}-${sIdx}`,
                                text: `${g.className}: ${sub}`,
                              }))
                          );
                          return (
                            <div
                              className={cn(
                                "grid gap-1.5",
                                subjectItems.length > 1
                                  ? "grid-cols-2"
                                  : "grid-cols-1"
                              )}
                            >
                              {subjectItems.map((item, itemIdx) => {
                                const isLastOdd =
                                  subjectItems.length > 1 &&
                                  subjectItems.length % 2 === 1 &&
                                  itemIdx === subjectItems.length - 1;
                                return (
                                  <Badge
                                    key={item.key}
                                    variant="success"
                                    title={item.text}
                                    className={cn(
                                      "flex w-full min-w-0 justify-start h-7 px-2.5 text-[12.5px] font-normal",
                                      isLastOdd && "col-span-2"
                                    )}
                                  >
                                    <span className="truncate">{item.text}</span>
                                  </Badge>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="p-5 space-y-3">
                        <div className="space-y-1.5 min-h-[36px]">
                          {roomDutiesList.map((d) => {
                            const teacher = teachers.find(
                              (t) => t.id === d.teacher_id
                            );
                            const count = liveDutyCounts[d.teacher_id] || 0;
                            return (
                              <div
                                key={d.teacher_id}
                                className="flex w-full items-center justify-between gap-2 rounded-lg border border-border-strong bg-background px-3 py-1.5 text-[13.5px] font-medium text-foreground"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    teacher &&
                                    setSelectedTeacherForModal(teacher)
                                  }
                                  className="min-w-0 flex-1 truncate text-left hover:text-[var(--link)] transition-colors cursor-pointer"
                                  title="View full duty schedule"
                                >
                                  {teacher?.name || "Unknown"}
                                </button>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      teacher &&
                                      setSelectedTeacherForModal(teacher)
                                    }
                                    className="inline-flex items-center justify-center min-w-[36px] sm:min-w-[24px] h-9 sm:h-6 px-2 sm:px-1.5 text-xs font-semibold rounded bg-[var(--primary-tint)] text-[var(--accent-foreground)] tabular-nums cursor-pointer"
                                    title={`${count} total ${count === 1 ? "duty" : "duties"
                                      }`}
                                  >
                                    {count}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveTeacher(
                                        detail.room.id,
                                        d.teacher_id
                                      )
                                    }
                                    className="inline-flex items-center justify-center size-9 sm:size-6 rounded text-text-muted hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                                    aria-label={`Remove ${teacher?.name || "teacher"
                                      } from ${detail.room.name}`}
                                    title="Remove from room"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                          {roomDutiesList.length === 0 && (
                            <div className="flex items-center min-h-[36px] text-[13px] text-text-muted">
                              No teacher assigned yet
                            </div>
                          )}
                        </div>

                        <Select
                          key={`${detail.room.id}-${selectKey}`}
                          onValueChange={(val) =>
                            handleAssignTeacher(detail.room.id, val)
                          }
                        >
                          <SelectTrigger
                            aria-label={`Assign invigilator to ${detail.room.name}`}
                            className="h-10 rounded-lg border-border-strong bg-card"
                          >
                            <SelectValue placeholder="Assign teacher..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableForRoom.length === 0 ? (
                              <SelectItem value="_none" disabled>
                                No available teachers
                              </SelectItem>
                            ) : (
                              availableForRoom.map((t) => {
                                const count = liveDutyCounts[t.id] || 0;
                                return (
                                  <SelectItem key={t.id} value={t.id}>
                                    <div className="flex items-center justify-between w-full gap-3 tabular-nums">
                                      <span>{t.name}</span>
                                      <span className="text-[12.5px] font-medium text-text-muted">
                                        {count}{" "}
                                        {count === 1 ? "duty" : "duties"}
                                      </span>
                                    </div>
                                  </SelectItem>
                                );
                              })
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>

            {/* Right (4 cols): Sticky Teacher Duty Ledger */}
            <aside className="lg:col-span-4 lg:sticky lg:top-[84px]">
              <section
                aria-label="Total duty counts"
                className={cn(DASH_CARD, "overflow-hidden")}
              >
                <div className="px-5 py-4 border-b border-border space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className={DASH_SECTION_TITLE}>Total duty counts</h2>
                      {hasDutyRate && (
                        <p className="text-[13px] text-text-muted tabular-nums mt-0.5">
                          Rate: BDT {examDutyRate.toLocaleString()} / duty
                        </p>
                      )}
                    </div>
                    {hasDutyRate && (
                      <Badge variant="success" className="tabular-nums">
                        BDT {grandTotalRemuneration.toLocaleString()}
                      </Badge>
                    )}
                  </div>

                  <div className="relative">
                    <Search
                      className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none"
                      strokeWidth={1.75}
                    />
                    <Input
                      type="search"
                      aria-label="Search faculty duty counts"
                      placeholder="Find teacher..."
                      value={teacherSearch}
                      onChange={(e) => setTeacherSearch(e.target.value)}
                      className="pl-9 h-9.5 rounded-lg border-border-strong bg-background text-base md:text-sm"
                    />
                  </div>
                </div>

                <div className="max-h-[540px] overflow-y-auto thin-scrollbar">
                  <Table variant="plain">
                    <TableHeader>
                      <TableRow className="border-b border-border-strong hover:bg-transparent">
                        <TableHead>Teacher</TableHead>
                        <TableHead className="text-center w-16">
                          Duties
                        </TableHead>
                        {hasDutyRate && (
                          <TableHead className="text-right w-24">
                            Amount
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredTeachers.map((t) => {
                        const count = liveDutyCounts[t.id] || 0;
                        const amount = count * examDutyRate;
                        return (
                          <TableRow
                            key={t.id}
                            className="hover:bg-surface-hover transition-colors group"
                          >
                            <TableCell className="text-[13.5px] font-medium">
                              <button
                                type="button"
                                onClick={() => setSelectedTeacherForModal(t)}
                                className="w-full text-left font-medium text-foreground group-hover:text-[var(--link)] hover:underline cursor-pointer focus-visible:outline-none focus-visible:underline"
                                title="View detailed duty schedule"
                              >
                                {t.name}
                              </button>
                            </TableCell>
                            <TableCell className="text-center tabular-nums text-[13.5px] font-semibold">
                              {count}
                            </TableCell>
                            {hasDutyRate && (
                              <TableCell className="text-right tabular-nums text-[13px] font-semibold text-foreground">
                                {amount > 0
                                  ? `BDT ${amount.toLocaleString()}`
                                  : "—"}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}

                      {filteredGuestTeachers.length > 0 && (
                        <>
                          <TableRow className="bg-[var(--warning-bg)] border-y border-[var(--warning-border)] hover:bg-[var(--warning-bg)]">
                            <TableCell
                              colSpan={hasDutyRate ? 3 : 2}
                              className="py-2 px-4"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[13px] font-semibold text-[var(--warning-text)] inline-flex items-center gap-1.5">
                                  <Users className="size-3.5" />
                                  <span>Guest teachers</span>
                                </span>
                                {canAccessSettings && (
                                  <Link
                                    href="/settings?tab=duty"
                                    className="text-[12.5px] font-medium text-[var(--warning-text)] hover:underline"
                                  >
                                    Edit in settings
                                  </Link>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                          {filteredGuestTeachers.map((g) => {
                            const amount = g.duties * examDutyRate;
                            return (
                              <TableRow key={g.id}>
                                <TableCell className="text-[13.5px] font-medium">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span>{g.name}</span>
                                    <Badge variant="warning" className="h-5 px-1.5">
                                      Guest
                                    </Badge>
                                  </div>
                                </TableCell>
                                <TableCell className="text-center">
                                  <Input
                                    type="number"
                                    min="0"
                                    aria-label={`Duties for guest invigilator ${g.name}`}
                                    value={g.duties}
                                    onChange={(e) =>
                                      handleUpdateGuestDuties(
                                        g.id,
                                        parseInt(e.target.value, 10) || 0
                                      )
                                    }
                                    className="h-8 w-14 mx-auto tabular-nums font-semibold text-center rounded-lg border-border-strong bg-background px-1"
                                  />
                                </TableCell>
                                {hasDutyRate && (
                                  <TableCell className="text-right tabular-nums text-[13px] font-semibold text-foreground">
                                    {amount > 0
                                      ? `BDT ${amount.toLocaleString()}`
                                      : "—"}
                                  </TableCell>
                                )}
                              </TableRow>
                            );
                          })}
                        </>
                      )}

                      {filteredTeachers.length === 0 &&
                        filteredGuestTeachers.length === 0 && (
                          <TableRow>
                            <TableCell
                              colSpan={hasDutyRate ? 3 : 2}
                              className="text-center text-[13px] py-6 text-text-muted"
                            >
                              No matching teachers found
                            </TableCell>
                          </TableRow>
                        )}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="border-t border-border-strong font-semibold">
                        <TableCell className="text-[13.5px]">
                          Grand total
                        </TableCell>
                        <TableCell className="text-center tabular-nums text-[13.5px]">
                          {grandTotalDutyCount}
                        </TableCell>
                        {hasDutyRate && (
                          <TableCell className="text-right tabular-nums text-[13.5px] text-[var(--success-text)]">
                            BDT {grandTotalRemuneration.toLocaleString()}
                          </TableCell>
                        )}
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}

      {/* Individual Teacher Duty Schedule Modal */}
      <Dialog
        open={!!selectedTeacherForModal}
        onOpenChange={(open) => !open && setSelectedTeacherForModal(null)}
      >
        <DialogContent className="sm:max-w-3xl w-full p-0 gap-0 overflow-hidden border-border">
          {selectedTeacherForModal &&
            (() => {
              const t = selectedTeacherForModal;
              const tDuties = getTeacherDuties(t.id);
              const tRemuneration = tDuties.length * examDutyRate;
              return (
                <div className="flex flex-col max-h-[85vh]">
                  <DialogHeader className="p-5 pr-14 border-b border-border space-y-0">
                    <div className="flex items-center justify-between gap-4">
                      <div className="space-y-1">
                        <DialogTitle className="text-[17px] font-semibold flex items-center gap-2 flex-wrap">
                          <span>{t.name}</span>
                          <Badge variant="outline">
                            {t.designation || "Teacher"}
                          </Badge>
                        </DialogTitle>
                        <DialogDescription className="text-[13px] text-text-muted flex items-center gap-2 flex-wrap tabular-nums">
                          <span>
                            Exam:{" "}
                            <strong className="text-foreground">
                              {selectedExamName || "Selected exam"}
                            </strong>
                          </span>
                          {t.phone && (
                            <span>
                              · Phone:{" "}
                              <strong className="text-foreground">
                                {t.phone}
                              </strong>
                            </span>
                          )}
                          {hasDutyRate && (
                            <span>
                              · Remuneration:{" "}
                              <strong className="text-[var(--success-text)]">
                                BDT {tRemuneration.toLocaleString()}
                              </strong>
                            </span>
                          )}
                        </DialogDescription>
                      </div>
                      <Badge variant="default" className="tabular-nums shrink-0">
                        {tDuties.length} total{" "}
                        {tDuties.length === 1 ? "duty" : "duties"}
                      </Badge>
                    </div>
                  </DialogHeader>

                  <div className="p-0 overflow-y-auto flex-1">
                    {tDuties.length === 0 ? (
                      <div className="text-center py-12 text-text-muted text-[14px]">
                        No duties assigned for this teacher in{" "}
                        <strong>{selectedExamName}</strong>.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table variant="plain">
                          <TableHeader>
                            <TableRow className="border-b border-border-strong hover:bg-transparent">
                              <TableHead className="w-12 text-center">
                                #
                              </TableHead>
                              <TableHead>Date &amp; day</TableHead>
                              <TableHead>Shift &amp; time</TableHead>
                              <TableHead className="text-center">Room</TableHead>
                              <TableHead className="text-right pr-5">
                                Action
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {tDuties.map((d) => {
                              const dateObj = new Date(d.date + "T00:00:00");
                              const dayName = !isNaN(dateObj.getTime())
                                ? dateObj.toLocaleDateString("en-GB", {
                                  weekday: "short",
                                })
                                : "";
                              return (
                                <TableRow
                                  key={d.id}
                                  className="hover:bg-surface-hover transition-colors"
                                >
                                  <TableCell className="text-center tabular-nums text-[13px] font-semibold text-text-muted py-3">
                                    {d.sl}
                                  </TableCell>
                                  <TableCell className="text-[13.5px] py-3 tabular-nums">
                                    <div className="font-semibold text-foreground">
                                      {formatDate(d.date)}
                                    </div>
                                    <span className="text-[12.5px] text-text-muted">
                                      {dayName}
                                    </span>
                                  </TableCell>
                                  <TableCell className="text-[13.5px] py-3 tabular-nums">
                                    <div className="font-semibold text-foreground">
                                      {getShiftName(
                                        d.startTime + "||" + d.endTime
                                      )}
                                    </div>
                                    <span className="text-[12.5px] text-text-muted">
                                      {formatTime(d.startTime)} –{" "}
                                      {formatTime(d.endTime)}
                                    </span>
                                  </TableCell>
                                  <TableCell className="text-center py-3">
                                    <Badge variant="secondary">
                                      {d.roomName}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="text-right py-3 pr-5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        const jump = () => {
                                          setSelectedDate(d.date);
                                          setSelectedShift(
                                            `${d.startTime}||${d.endTime}`
                                          );
                                          setSelectedTeacherForModal(null);
                                          toast.info(
                                            `Switched to ${formatDate(
                                              d.date
                                            )} (${getShiftName(
                                              d.startTime + "||" + d.endTime
                                            )})`
                                          );
                                        };
                                        runWithDutyDirtyCheck(
                                          "Discard unsaved duty changes?",
                                          "You have unsaved invigilation duty changes in the current view. Jumping to another shift now will discard those edits.",
                                          jump
                                        );
                                      }}
                                      className="px-3 gap-1.5 border-border-strong text-[var(--link)]"
                                    >
                                      <ExternalLink className="size-3.5" />
                                      <span>Jump to shift</span>
                                    </Button>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </div>

                  <div className="p-4 px-5 border-t border-border grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2">
                    <div className="contents sm:flex sm:items-center sm:gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={tDuties.length === 0}
                        onClick={() => handlePrintTeacherDutySlip(t)}
                        className="w-full sm:w-auto min-w-0 h-11 sm:h-9.5 px-3 sm:px-4 gap-1.5 border-border-strong"
                      >
                        <Printer className="size-4" />
                        <span>Print duty slip</span>
                      </Button>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="w-full sm:w-auto min-w-0 h-11 sm:h-9.5 px-3 sm:px-4 gap-1.5 border-border-strong"
                      >
                        <Link
                          href={`/administration/messages?tab=alerts&section=exam_duties${
                            selectedExam ? `&exam_id=${encodeURIComponent(selectedExam)}` : ""
                          }`}
                        >
                          <MessageSquare className="size-4" />
                          <span>Notify in Messages</span>
                        </Link>
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedTeacherForModal(null)}
                      className="col-span-2 sm:col-span-1 w-full sm:w-auto h-11 sm:h-9.5 px-5"
                    >
                      Close
                    </Button>
                  </div>
                </div>
              );
            })()}
        </DialogContent>
      </Dialog>

      <SaveChangesBar
        show={hasChanges && !selectedTeacherForModal}
        saving={saving}
        label="Unsaved duties"
        count={changedCount}
        onSave={() => void handleSave()}
        onReset={handleReset}
        saveLabel="Save duties"
      />

      <ConfirmDialog
        open={confirmScopeDialog.open}
        onOpenChange={(open) =>
          setConfirmScopeDialog((prev) => ({ ...prev, open }))
        }
        title={confirmScopeDialog.title}
        description={confirmScopeDialog.description}
        confirmLabel="Discard and switch"
        variant="destructive"
        onConfirm={() => {
          const action = confirmScopeDialog.pendingAction;
          setConfirmScopeDialog({
            open: false,
            title: "",
            description: "",
            pendingAction: null,
          });
          action?.();
        }}
      />
    </div>
  );
}

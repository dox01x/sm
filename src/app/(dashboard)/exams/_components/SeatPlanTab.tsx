"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { cn, escapeHtml } from "@/lib/utils";
import { generateDocumentCode } from "@/lib/document-codes";
import {
  DASH_CARD,
  DASH_SECTION_TITLE,
} from "@/components/dashboard/dashboard-chrome";
import { ExamKpiStrip, type ExamKpiItem } from "./ExamKpiStrip";
import { SaveChangesBar } from "@/components/ui/save-changes-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Save,
  AlertTriangle,
  Plus,
  Trash2,
  Printer,
  Tag,
  FileText,
  ChevronDown,
  Clock,
  Eye,
  Box,
  LayoutGrid,
  RotateCcw,
  Wand2,
  ClipboardList,
} from "lucide-react";
import { HallAttendancePrintDialog } from "./HallAttendancePrintDialog";
import { isStudentActive } from "@/lib/students/status";
import {
  autoAllocateAntiCheating,
  assignStudentsToBenches,
  resolveColumnsForRows,
  resolveRoomColumns,
  resolveRoomRows,
  type DoorPosition,
  type RoomCapacity,
  type RoomStudentCandidate,
  type SeatingStrategy,
} from "@/lib/exam-seat-utils";
import {
  fetchRoomsWithLayout,
  saveRoomLayout,
  writeCachedRoomLayout,
} from "@/lib/room-layout-storage";
import { Checkbox } from "@/components/ui/checkbox";
import {
  generateVisualSeatAuditHtml,
  renderRoomIsometricSvg,
  renderRoomTopDownSvg,
  type SeatAuditViewMode,
  type VisualClassLegendItem,
  type VisualRoomAuditData,
} from "@/lib/print/templates/seat-plan-visual";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { printHtml } from "@/lib/print-utils";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  renderMinimalGeometricPatternSvg,
  wrapInPrintHtml,
  type SchoolInfo as PrintSchoolInfo,
} from "@/lib/print-document-builder";
import { getCachedSchoolInfo } from "@/lib/cache/master-data-cache";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface SeatAllocationLocal {
  room_id: string;
  class_id: string;
  section_id: string;
  allocated_students: number;
}

interface ExamScheduleEntry {
  class_id: string;
  subject_id: string;
  exam_date?: string | null;
  start_time: string;
  end_time: string;
}

type SchoolInfo = PrintSchoolInfo;

export function SeatPlanTab({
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
  const isControlled = controlledExamId !== undefined;
  const [internalExam, setInternalExam] = useState<string>(
    () => exams[0]?.id || ""
  );
  const selectedExam = isControlled ? controlledExamId : internalExam;
  const setSelectedExam = (next: string) => {
    if (onSelectExam) onSelectExam(next);
    else setInternalExam(next);
  };

  const [selectedShift, setSelectedShift] = useState<string>("");
  const fetchSchedulesReqIdRef = useRef(0);
  const fetchAllocationsReqIdRef = useRef(0);
  const [confirmShiftDialog, setConfirmShiftDialog] = useState<{
    open: boolean;
    pendingShift: string;
  }>({ open: false, pendingShift: "" });

  const [rooms, setRooms] = useState<RoomCapacity[]>([]);
  const [classes, setClasses] = useState<
    { id: string; name: string; numeric_value?: number | null }[]
  >([]);
  const [sections, setSections] = useState<
    { id: string; class_id: string; name: string }[]
  >([]);
  const [subjects, setSubjects] = useState<
    { id: string; class_id: string; name: string }[]
  >([]);
  const [students, setStudents] = useState<
    {
      id: string;
      class_id: string;
      section_id: string;
      roll?: string;
      name?: string;
    }[]
  >([]);
  const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
  const [schedules, setSchedules] = useState<ExamScheduleEntry[]>([]);

  const [allocations, setAllocations] = useState<SeatAllocationLocal[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [allocatingAllShifts, setAllocatingAllShifts] = useState(false);

  const [seatingStrategy, setSeatingStrategy] =
    useState<SeatingStrategy>("interleave");
  const [visualViewMode, setVisualViewMode] =
    useState<SeatAuditViewMode>("isometric3d");
  const [includeSignatureRoster, setIncludeSignatureRoster] =
    useState<boolean>(false);
  const [isVisualPreviewOpen, setIsVisualPreviewOpen] =
    useState<boolean>(false);
  const [previewRoomId, setPreviewRoomId] = useState<string>("");
  const [savingRoomLayoutId, setSavingRoomLayoutId] = useState<string | null>(
    null
  );
  const [layoutDraft, setLayoutDraft] = useState<{
    roomId: string;
    rows: string;
    cols: string;
    tables: string;
  }>({ roomId: "", rows: "", cols: "", tables: "" });

  const [isPrintDeskStickersDialogOpen, setIsPrintDeskStickersDialogOpen] =
    useState(false);
  const [isHallAttendanceDialogOpen, setIsHallAttendanceDialogOpen] =
    useState(false);
  const [hallAttendanceInitialRoomId, setHallAttendanceInitialRoomId] =
    useState<string | undefined>(undefined);
  const [printClassFilter, setPrintClassFilter] = useState<string>("all");
  const [printSectionFilter, setPrintSectionFilter] = useState<string>("all");

  const [isManualDialogOpen, setIsManualDialogOpen] = useState(false);
  const [manualClassId, setManualClassId] = useState<string>("");
  const [manualSectionId, setManualSectionId] = useState<string>("");
  const [manualRoomId, setManualRoomId] = useState<string>("");
  const [manualStudentCount, setManualStudentCount] = useState<number>(0);

  const [customDemands, setCustomDemands] = useState<Record<string, number>>(
    {}
  );
  const [confirmAllShiftsOpen, setConfirmAllShiftsOpen] = useState(false);

  useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
    return () => onDirtyChange?.(false);
  }, [hasUnsavedChanges, onDirtyChange]);

  const deskSlipClasses = useMemo(() => {
    return [...classes].sort(
      (a, b) => (a.numeric_value ?? 999) - (b.numeric_value ?? 999)
    );
  }, [classes]);

  const deskSlipSections = useMemo(() => {
    if (printClassFilter === "all") return sections;
    return sections.filter((s) => s.class_id === printClassFilter);
  }, [sections, printClassFilter]);

  const matchingDeskSlipsCount = useMemo(() => {
    return students.filter((s) => {
      if (printClassFilter !== "all" && s.class_id !== printClassFilter)
        return false;
      if (printSectionFilter !== "all" && s.section_id !== printSectionFilter)
        return false;
      return true;
    }).length;
  }, [students, printClassFilter, printSectionFilter]);

  useEffect(() => {
    if (manualClassId && manualSectionId) {
      const total = students.filter(
        (s) => s.class_id === manualClassId && s.section_id === manualSectionId
      ).length;
      const allocated = allocations
        .filter(
          (a) =>
            a.class_id === manualClassId && a.section_id === manualSectionId
        )
        .reduce((sum, a) => sum + a.allocated_students, 0);
      setManualStudentCount(Math.max(0, total - allocated));
    } else {
      setManualStudentCount(0);
    }
  }, [manualClassId, manualSectionId, students, allocations]);

  const handleAddManualAllocation = () => {
    if (!selectedExam || !selectedShift) {
      toast.warning("Please select an exam and shift first");
      return;
    }
    if (!manualClassId || !manualSectionId || !manualRoomId) {
      toast.error("Please select class, section, and room");
      return;
    }
    if (manualStudentCount <= 0) {
      toast.error("Number of students must be greater than 0");
      return;
    }

    const room = rooms.find((r) => r.id === manualRoomId);
    if (!room) return;

    const otherAllocatedInRoom = allocations
      .filter(
        (a) =>
          a.room_id === manualRoomId &&
          !(a.class_id === manualClassId && a.section_id === manualSectionId)
      )
      .reduce((sum, a) => sum + a.allocated_students, 0);

    if (otherAllocatedInRoom + manualStudentCount > room.capacity) {
      toast.warning(
        `Total allocations (${otherAllocatedInRoom + manualStudentCount}) exceed room capacity (${room.capacity})`
      );
    }

    setAllocations((prev) => {
      const existingIdx = prev.findIndex(
        (a) =>
          a.room_id === manualRoomId &&
          a.class_id === manualClassId &&
          a.section_id === manualSectionId
      );
      if (existingIdx > -1) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          allocated_students: manualStudentCount,
        };
        return next;
      }
      return [
        ...prev,
        {
          room_id: manualRoomId,
          class_id: manualClassId,
          section_id: manualSectionId,
          allocated_students: manualStudentCount,
        },
      ];
    });
    setHasUnsavedChanges(true);

    toast.success("Seat allocation updated");
    setIsManualDialogOpen(false);
    setManualClassId("");
    setManualSectionId("");
    setManualRoomId("");
    setManualStudentCount(0);
  };

  const handleUpdateAllocationCount = (
    roomId: string,
    classId: string,
    sectionId: string,
    count: number
  ) => {
    if (count < 0) return;

    setAllocations((prev) => {
      const idx = prev.findIndex(
        (a) =>
          a.room_id === roomId &&
          a.class_id === classId &&
          a.section_id === sectionId
      );
      if (idx === -1) return prev;

      const next = [...prev];
      next[idx] = { ...next[idx], allocated_students: count };
      return next;
    });
    setHasUnsavedChanges(true);
  };

  const handleRemoveAllocation = (
    roomId: string,
    classId: string,
    sectionId: string
  ) => {
    setAllocations((prev) =>
      prev.filter(
        (a) =>
          !(
            a.room_id === roomId &&
            a.class_id === classId &&
            a.section_id === sectionId
          )
      )
    );
    setHasUnsavedChanges(true);
    toast.success("Allocation removed");
  };

  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const fetchBaseData = useCallback(async () => {
    setLoading(true);
    try {
      const [
        parsedRooms,
        classesRes,
        sectionsRes,
        subjectsRes,
        studentsRes,
        cachedSchool,
      ] = await Promise.all([
        fetchRoomsWithLayout(supabase),
        supabase
          .from("classes")
          .select("id, name, numeric_value")
          .order("numeric_value", { ascending: true }),
        supabase.from("sections").select("id, class_id, name"),
        fetchAllPages<{ id: string; class_id: string; name: string }>(
          (from, to) =>
            supabase
              .from("subjects")
              .select("id, class_id, name")
              .order("id", { ascending: true })
              .range(from, to)
        ),
        fetchAllPages<{
          id: string;
          class_id: string;
          section_id: string;
          roll?: string;
          name?: string;
          status?: string | null;
        }>((from, to) =>
          supabase
            .from("students")
            .select("id, class_id, section_id, roll, name, status")
            .order("id", { ascending: true })
            .range(from, to)
        ),
        getCachedSchoolInfo(),
      ]);

      if (classesRes.error) throw classesRes.error;
      if (sectionsRes.error) throw sectionsRes.error;
      if (subjectsRes.error) throw subjectsRes.error;
      if (studentsRes.error) throw studentsRes.error;

      if (cachedSchool) {
        setSchoolInfo(cachedSchool as unknown as SchoolInfo);
      }

      const fetchedSections = sectionsRes.data || [];

      setRooms(parsedRooms);
      setClasses(classesRes.data || []);
      setSections(fetchedSections);
      setSubjects(subjectsRes.data || []);
      setStudents(
        (studentsRes.data || []).filter((s) => isStudentActive(s.status))
      );
    } catch {
      toast.error("Failed to load base data for seat plan");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void fetchBaseData();
  }, [fetchBaseData]);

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
  } | null>(null);

  useEffect(() => {
    const reqId = ++fetchSchedulesReqIdRef.current;
    setSelectedShift("");
    setSchedules([]);
    setAllocations([]);
    setHasUnsavedChanges(false);
    setExamConfig(null);

    if (!selectedExam) {
      return;
    }

    let isCancelled = false;

    const fetchSchedules = async () => {
      const { data, error } = await fetchAllPages((from, to) =>
        supabase
          .from("exam_schedules")
          .select("class_id, subject_id, exam_date, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("exam_date", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (isCancelled || reqId !== fetchSchedulesReqIdRef.current) return;
      if (error) {
        toast.error("Failed to load exam schedules");
        return;
      }
      setSchedules(data || []);
    };

    const fetchConfig = async () => {
      try {
        const res = await fetch(
          `/api/administration/exam-schedule/config?exam_id=${selectedExam}`
        );
        const result = await res.json();
        if (
          !isCancelled &&
          reqId === fetchSchedulesReqIdRef.current &&
          result.success &&
          result.data
        ) {
          setExamConfig(result.data);
          return;
        }
      } catch (err) {
        console.warn(
          "[SeatPlanTab] Failed to fetch exam config from API:",
          err
        );
      }

      if (!isCancelled && reqId === fetchSchedulesReqIdRef.current) {
        try {
          const saved = localStorage.getItem(`exam_config_${selectedExam}`);
          if (saved) {
            setExamConfig(JSON.parse(saved));
          } else {
            setExamConfig(null);
          }
        } catch (storageErr) {
          console.warn(
            "[SeatPlanTab] Failed to read exam config from localStorage:",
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

  const normalizeTime = useCallback((t: string) => (t || "").substring(0, 5), []);

  const availableShifts = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of schedules) {
      const normKey = `${normalizeTime(s.start_time)}||${normalizeTime(s.end_time)}`;
      if (!map.has(normKey)) {
        map.set(normKey, normKey);
      }
    }
    return Array.from(map.values()).sort();
  }, [schedules, normalizeTime]);

  useEffect(() => {
    if (!isControlled && !internalExam && exams.length > 0) {
      setInternalExam(exams[0].id);
    }
  }, [isControlled, internalExam, exams]);

  useEffect(() => {
    if (
      availableShifts.length > 0 &&
      (!selectedShift || !availableShifts.includes(selectedShift))
    ) {
      setSelectedShift(availableShifts[0]);
    }
  }, [availableShifts, selectedShift]);

  const activeSchedules = useMemo(() => {
    if (!selectedShift) return [];
    const [start, end] = selectedShift.split("||");
    return schedules.filter(
      (s) =>
        normalizeTime(s.start_time) === normalizeTime(start) &&
        normalizeTime(s.end_time) === normalizeTime(end)
    );
  }, [schedules, selectedShift, normalizeTime]);

  const fetchAllocations = useCallback(async () => {
    const reqId = ++fetchAllocationsReqIdRef.current;
    if (!selectedExam || !selectedShift) {
      setAllocations([]);
      setHasUnsavedChanges(false);
      return;
    }
    const [start, end] = selectedShift.split("||");
    const normStart = normalizeTime(start);
    const normEnd = normalizeTime(end);
    try {
      const { data, error } = await fetchAllPages<{
        id: string;
        class_id: string;
        section_id: string;
        room_id: string;
        allocated_students: number;
        start_time: string;
        end_time: string;
      }>((from, to) =>
        supabase
          .from("exam_seat_plans")
          .select("id, class_id, section_id, room_id, allocated_students, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (reqId !== fetchAllocationsReqIdRef.current) return;
      if (error) throw error;
      const shiftRows = (data || []).filter(
        (d) =>
          normalizeTime(d.start_time) === normStart &&
          normalizeTime(d.end_time) === normEnd
      );
      setAllocations(
        shiftRows.map((d) => ({
          room_id: d.room_id,
          class_id: d.class_id,
          section_id: d.section_id,
          allocated_students: d.allocated_students,
        }))
      );
      setHasUnsavedChanges(false);
    } catch {
      if (reqId === fetchAllocationsReqIdRef.current) {
        toast.error("Failed to load existing seat allocations");
      }
    }
  }, [selectedExam, selectedShift, supabase, normalizeTime]);

  useEffect(() => {
    void fetchAllocations();
  }, [fetchAllocations]);

  const unconfiguredRooms = useMemo(
    () => rooms.filter((r) => r.tables_count === 0 && r.capacity === 0),
    [rooms]
  );

  const activeClassIds = useMemo(
    () => new Set(activeSchedules.map((s) => s.class_id)),
    [activeSchedules]
  );

  const shiftClassIds = useMemo(() => {
    if (!selectedExam || !selectedShift) return new Set<string>();
    const [start, end] = selectedShift.split("||");
    const normTime = (t: string) => (t || "").substring(0, 5);

    if (examConfig?.shifts) {
      const currentConfigShift = examConfig.shifts.find(
        (s) =>
          normTime(s.start_time) === normTime(start) &&
          normTime(s.end_time) === normTime(end)
      );
      if (
        currentConfigShift?.class_ids &&
        currentConfigShift.class_ids.length > 0
      ) {
        return new Set<string>(currentConfigShift.class_ids);
      }
    }

    try {
      const saved = localStorage.getItem(`exam_config_${selectedExam}`);
      if (saved) {
        const config = JSON.parse(saved);
        const currentConfigShift = (config.shifts || []).find(
          (s: { start_time: string; end_time: string; class_ids?: string[] }) =>
            normTime(s.start_time) === normTime(start) &&
            normTime(s.end_time) === normTime(end)
        );
        if (
          currentConfigShift?.class_ids &&
          currentConfigShift.class_ids.length > 0
        ) {
          return new Set<string>(currentConfigShift.class_ids);
        }
      }
    } catch (err) {
      console.error("Error reading shift config from localStorage", err);
    }
    return new Set<string>();
  }, [selectedExam, selectedShift, examConfig]);

  const allowedClassIds = useMemo(() => {
    if (shiftClassIds.size > 0) return shiftClassIds;
    return activeClassIds;
  }, [shiftClassIds, activeClassIds]);

  const classDemands = useMemo(() => {
    const list: {
      class_id: string;
      section_id: string;
      class_name: string;
      section_name: string;
      db_count: number;
      numeric_value: number;
    }[] = [];

    sections.forEach((sec) => {
      if (allowedClassIds.has(sec.class_id)) {
        const cls = classes.find((c) => c.id === sec.class_id);
        if (cls) {
          const dbCount = students.filter(
            (s) => s.class_id === sec.class_id && s.section_id === sec.id
          ).length;
          list.push({
            class_id: sec.class_id,
            section_id: sec.id,
            class_name: cls.name,
            section_name: sec.name,
            db_count: dbCount,
            numeric_value: cls.numeric_value ?? 999,
          });
        }
      }
    });

    return list.sort((a, b) => {
      const classCompare = (a.numeric_value ?? 0) - (b.numeric_value ?? 0);
      if (classCompare !== 0) return classCompare;
      return a.section_name.localeCompare(b.section_name, undefined, {
        numeric: true,
      });
    });
  }, [classes, sections, students, allowedClassIds]);

  useEffect(() => {
    const initialDemands: Record<string, number> = {};
    classDemands.forEach((d) => {
      const key = `${d.class_id}||${d.section_id}`;
      initialDemands[key] = d.db_count;
    });
    setCustomDemands(initialDemands);
  }, [classDemands]);

  const handleUpdateCustomDemand = (
    classId: string,
    sectionId: string,
    count: number
  ) => {
    const key = `${classId}||${sectionId}`;
    setCustomDemands((prev) => ({
      ...prev,
      [key]: Math.max(0, count),
    }));
  };

  const handleSave = useCallback(async () => {
    if (!selectedExam || !selectedShift) return;
    setSaving(true);
    const [start_time, end_time] = selectedShift.split("||");
    const normStart = normalizeTime(start_time);
    const normEnd = normalizeTime(end_time);
    try {
      // Match existing rows by normalized HH:mm so "09:00" and "09:00:00" never duplicate
      const { data: existingRows, error: fetchErr } = await fetchAllPages<{
        id: string;
        start_time: string;
        end_time: string;
      }>((from, to) =>
        supabase
          .from("exam_seat_plans")
          .select("id, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (fetchErr) throw fetchErr;
      const idsToDelete = (existingRows || [])
        .filter(
          (r) =>
            normalizeTime(r.start_time) === normStart &&
            normalizeTime(r.end_time) === normEnd
        )
        .map((r) => r.id);

      if (idsToDelete.length > 0) {
        const { error: deleteErr } = await supabase
          .from("exam_seat_plans")
          .delete()
          .in("id", idsToDelete);
        if (deleteErr) throw deleteErr;
      }

      const inserts = allocations
        .filter((a) => a.allocated_students > 0)
        .map((a) => ({
          exam_id: selectedExam,
          start_time: normStart,
          end_time: normEnd,
          room_id: a.room_id,
          class_id: a.class_id,
          section_id: a.section_id,
          allocated_students: a.allocated_students,
        }));

      if (inserts.length > 0) {
        const { error } = await supabase
          .from("exam_seat_plans")
          .insert(inserts);
        if (error) throw error;
      }

      setHasUnsavedChanges(false);
      // Persist seating strategy per exam & shift so revisiting/printing always matches the saved allocation
      try {
        localStorage.setItem(
          `seat_plan_strategy_${selectedExam}_${selectedShift}`,
          seatingStrategy
        );
      } catch {
        // Ignore storage errors
      }
      toast.success("Seat plan saved");
      void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
      void fetchAllocations();
    } catch {
      toast.error("Failed to save seat plan");
      void fetchAllocations();
    } finally {
      setSaving(false);
    }
  }, [selectedExam, selectedShift, allocations, seatingStrategy, supabase, normalizeTime, fetchAllocations, queryClient]);

  const handleAutoAllocateAllShifts = useCallback(async () => {
    if (!selectedExam || availableShifts.length === 0 || rooms.length === 0) return;
    const activeRooms = rooms.filter((r) => r.capacity > 0);
    if (activeRooms.length === 0) {
      toast.error("No rooms have seats set yet.");
      return;
    }
    setAllocatingAllShifts(true);
    try {
      let savedShiftsCount = 0;
      let totalSeatsAllocated = 0;

      const { data: existingAllRows, error: fetchErr } = await fetchAllPages<{
        id: string;
        start_time: string;
        end_time: string;
      }>((from, to) =>
        supabase
          .from("exam_seat_plans")
          .select("id, start_time, end_time")
          .eq("exam_id", selectedExam)
          .order("id", { ascending: true })
          .range(from, to)
      );
      if (fetchErr) throw fetchErr;

      for (const shiftKey of availableShifts) {
        const [start_time, end_time] = shiftKey.split("||");
        const normStart = normalizeTime(start_time);
        const normEnd = normalizeTime(end_time);

        // Prioritize explicit shift config class_ids; fallback to scheduled classes for this shift
        const allowedIds = new Set<string>();
        const matchedShift = examConfig?.shifts?.find(
          (s) =>
            normalizeTime(s.start_time) === normStart &&
            normalizeTime(s.end_time) === normEnd
        );
        if (matchedShift?.class_ids?.length) {
          matchedShift.class_ids.forEach((cid) => allowedIds.add(cid));
        } else {
          schedules
            .filter(
              (sc) =>
                normalizeTime(sc.start_time) === normStart &&
                normalizeTime(sc.end_time) === normEnd
            )
            .forEach((sc) => allowedIds.add(sc.class_id));
        }

        const demands = classes
          .filter((c) => allowedIds.size === 0 || allowedIds.has(c.id))
          .sort((a, b) => (a.numeric_value ?? 999) - (b.numeric_value ?? 999))
          .flatMap((c) => {
            const clsSecs = sections
              .filter((s) => s.class_id === c.id)
              .sort((a, b) =>
                a.name.localeCompare(b.name, undefined, { numeric: true })
              );
            return clsSecs.map((sec) => {
              const count = students.filter(
                (st) => st.class_id === c.id && st.section_id === sec.id
              ).length;
              return {
                class_id: c.id,
                section_id: sec.id,
                student_count: count,
              };
            });
          })
          .filter((d) => d.student_count > 0);

        if (demands.length === 0) continue;

        const generated = autoAllocateAntiCheating(
          demands,
          activeRooms,
          seatingStrategy
        );

        const idsToDelete = (existingAllRows || [])
          .filter(
            (r) =>
              normalizeTime(r.start_time) === normStart &&
              normalizeTime(r.end_time) === normEnd
          )
          .map((r) => r.id);

        if (idsToDelete.length > 0) {
          const { error: delErr } = await supabase
            .from("exam_seat_plans")
            .delete()
            .in("id", idsToDelete);
          if (delErr) throw delErr;
        }

        const inserts = generated
          .filter((a) => a.allocated_students > 0)
          .map((a) => ({
            exam_id: selectedExam,
            start_time: normStart,
            end_time: normEnd,
            room_id: a.room_id,
            class_id: a.class_id,
            section_id: a.section_id,
            allocated_students: a.allocated_students,
          }));
        if (inserts.length > 0) {
          const { error: insErr } = await supabase
            .from("exam_seat_plans")
            .insert(inserts);
          if (insErr) throw insErr;
          totalSeatsAllocated += inserts.reduce((s, r) => s + r.allocated_students, 0);
        }

        try {
          localStorage.setItem(
            `seat_plan_strategy_${selectedExam}_${shiftKey}`,
            seatingStrategy
          );
        } catch {
          // Ignore storage errors
        }
        savedShiftsCount++;
      }

      if (savedShiftsCount === 0) {
        toast.warning("No enrolled students found in any shift to allocate.");
      } else {
        toast.success(
          `Auto-allocated & saved ${totalSeatsAllocated} seat(s) across ${savedShiftsCount} shift${savedShiftsCount === 1 ? "" : "s"}.`
        );
        void queryClient.invalidateQueries({ queryKey: ["exam-dashboard"] });
      }
      setHasUnsavedChanges(false);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to auto-allocate all shifts"
      );
    } finally {
      setAllocatingAllShifts(false);
      void fetchAllocations();
    }
  }, [
    selectedExam,
    availableShifts,
    rooms,
    examConfig?.shifts,
    schedules,
    classes,
    sections,
    students,
    seatingStrategy,
    supabase,
    normalizeTime,
    fetchAllocations,
    queryClient,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (
          selectedShift &&
          !saving &&
          (allocations.length > 0 || hasUnsavedChanges)
        ) {
          void handleSave();
        }
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [handleSave, selectedShift, saving, allocations.length, hasUnsavedChanges]);

  const handleAutoAllocate = () => {
    if (!selectedExam || !selectedShift) {
      toast.warning("Please select an exam and shift first.");
      return;
    }
    const activeRooms = rooms.filter((r) => r.capacity > 0);
    if (activeRooms.length === 0) {
      toast.error("No rooms have seats set yet.");
      return;
    }
    const demands = classDemands
      .map((d) => ({
        class_id: d.class_id,
        section_id: d.section_id,
        student_count:
          customDemands[`${d.class_id}||${d.section_id}`] ?? d.db_count,
      }))
      .filter((d) => d.student_count > 0);

    if (demands.length === 0) {
      toast.warning("No student demands found for this shift.");
      return;
    }

    const generated = autoAllocateAntiCheating(
      demands,
      activeRooms,
      seatingStrategy
    );
    setAllocations(generated);
    setHasUnsavedChanges(true);
    const totalPlaced = generated.reduce(
      (sum, a) => sum + a.allocated_students,
      0
    );
    const totalRequested = demands.reduce((sum, d) => sum + d.student_count, 0);
    if (totalPlaced < totalRequested) {
      toast.warning(
        `Allocated ${totalPlaced} of ${totalRequested} students (${totalRequested - totalPlaced} exceed total room capacity).`
      );
    } else {
      toast.success(
        `Auto-allocated ${totalPlaced} students across rooms (${seatingStrategy === "interleave"
          ? "Anti-cheating interleaved"
          : "Sequential"
        }). Save to apply.`
      );
    }
  };

  const handleClearAllocations = () => {
    if (allocations.length === 0) return;
    setAllocations([]);
    setHasUnsavedChanges(true);
    toast.info("Cleared shift allocations (save to apply)");
  };

  const roomUtilization = useMemo(() => {
    const util = new Map<
      string,
      {
        used: number;
        sections: {
          name: string;
          count: number;
          class_id: string;
          section_id: string;
        }[];
      }
    >();
    allocations.forEach((a) => {
      const current = util.get(a.room_id) || { used: 0, sections: [] };
      current.used += a.allocated_students;

      const cls = classes.find((c) => c.id === a.class_id);
      const sec = sections.find((s) => s.id === a.section_id);

      if (cls && sec) {
        current.sections.push({
          name: `${cls.name} - ${sec.name}`,
          count: a.allocated_students,
          class_id: a.class_id,
          section_id: a.section_id,
        });
      }
      util.set(a.room_id, current);
    });
    return util;
  }, [allocations, classes, sections]);

  const allocatedBySection = useMemo(() => {
    const map = new Map<string, number>();
    allocations.forEach((a) => {
      const key = `${a.class_id}||${a.section_id}`;
      map.set(key, (map.get(key) || 0) + a.allocated_students);
    });
    return map;
  }, [allocations]);

  const unallocatedDemands = useMemo(() => {
    const demands = new Map<string, number>();

    Object.entries(customDemands).forEach(([key, count]) => {
      demands.set(key, count);
    });

    allocations.forEach((a) => {
      const key = `${a.class_id}||${a.section_id}`;
      demands.set(key, (demands.get(key) || 0) - a.allocated_students);
    });

    const unallocated: { name: string; count: number }[] = [];
    demands.forEach((count, key) => {
      if (count > 0) {
        const [class_id, section_id] = key.split("||");
        const cls = classes.find((c) => c.id === class_id);
        const sec = sections.find((s) => s.id === section_id);
        if (cls && sec) {
          unallocated.push({
            name: `${cls.name} - ${sec.name}`,
            count,
          });
        }
      }
    });
    return unallocated;
  }, [customDemands, allocations, classes, sections]);

  const seatKpiItems: ExamKpiItem[] = useMemo(() => {
    const totalDemand = Object.values(customDemands).reduce(
      (sum, v) => sum + (v || 0),
      0
    );
    const totalSeated = allocations.reduce(
      (sum, a) => sum + a.allocated_students,
      0
    );
    const totalUnallocated = unallocatedDemands.reduce(
      (sum, u) => sum + u.count,
      0
    );
    const totalRoomCapacity = rooms.reduce(
      (sum, r) => sum + (r.capacity || 0),
      0
    );
    const utilizationPct =
      totalRoomCapacity > 0
        ? Math.round((totalSeated / totalRoomCapacity) * 100)
        : 0;
    const isCapacityExceeded =
      totalRoomCapacity > 0 && totalSeated > totalRoomCapacity;
    const seatedFromDemand = Math.max(0, totalDemand - totalUnallocated);
    const allocatedPct =
      totalDemand > 0
        ? Math.min(100, Math.round((seatedFromDemand / totalDemand) * 100))
        : 0;

    return [
      {
        id: "seat-demand",
        label: "Students in shift",
        value: totalDemand.toLocaleString(),
        badge: {
          text: `${classDemands.length} ${classDemands.length === 1 ? "section" : "sections"
            }`,
          tone: "neutral",
        },
        primaryFact: "Total candidate seat demand",
      },
      {
        id: "seat-allocated",
        label: "Seats allocated",
        value: totalSeated.toLocaleString(),
        progressPct: allocatedPct,
        badge: { text: `${allocatedPct}%`, tone: "accent" },
        primaryFact: "Assigned to examination rooms",
      },
      {
        id: "seat-unallocated",
        label: "No seat yet",
        value: totalUnallocated.toLocaleString(),
        badge:
          totalUnallocated === 0 && totalDemand > 0
            ? { text: "All seated", tone: "success" }
            : totalUnallocated > 0
              ? { text: "Needs seats", tone: "warning" }
              : { text: "No demand", tone: "neutral" },
        primaryFact:
          totalUnallocated > 0
            ? `${unallocatedDemands.length} section${unallocatedDemands.length === 1 ? "" : "s"
            } awaiting seats`
            : totalDemand > 0
              ? "Every shift candidate seated"
              : "No classes scheduled for this shift",
      },
      {
        id: "seat-capacity",
        label: "Hall capacity",
        value: `${totalSeated} / ${totalRoomCapacity}`,
        badge: {
          text: isCapacityExceeded
            ? `${utilizationPct}% over`
            : `${utilizationPct}% used`,
          tone: isCapacityExceeded ? "danger" : "neutral",
        },
        primaryFact: `${rooms.length} configured room${rooms.length === 1 ? "" : "s"
          }`,
      },
    ];
  }, [
    customDemands,
    allocations,
    unallocatedDemands,
    rooms,
    classDemands.length,
  ]);

  const sectionTotalStudents = useMemo(() => {
    if (!manualClassId || !manualSectionId) return 0;
    return students.filter(
      (s) => s.class_id === manualClassId && s.section_id === manualSectionId
    ).length;
  }, [students, manualClassId, manualSectionId]);

  const sectionAllocatedStudents = useMemo(() => {
    if (!manualClassId || !manualSectionId) return 0;
    return allocations
      .filter(
        (a) => a.class_id === manualClassId && a.section_id === manualSectionId
      )
      .reduce((sum, a) => sum + a.allocated_students, 0);
  }, [allocations, manualClassId, manualSectionId]);

  const sectionRemainingStudents = Math.max(
    0,
    sectionTotalStudents - sectionAllocatedStudents
  );

  const selectedRoom = rooms.find((r) => r.id === manualRoomId);
  const roomCapacity = selectedRoom ? selectedRoom.capacity : 0;
  const roomAllocated = allocations
    .filter((a) => a.room_id === manualRoomId)
    .reduce((sum, a) => sum + a.allocated_students, 0);
  const roomRemainingCapacity = Math.max(0, roomCapacity - roomAllocated);

  // Restore saved seatingStrategy when switching exam or shift
  useEffect(() => {
    if (!selectedExam || !selectedShift) return;
    try {
      const saved = localStorage.getItem(
        `seat_plan_strategy_${selectedExam}_${selectedShift}`
      );
      if (saved === "interleave" || saved === "sequential") {
        setSeatingStrategy(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, [selectedExam, selectedShift]);

  const calculateAllocatedRanges = useCallback(() => {
    const offsetMap = new Map<string, number>();
    const resultMap = new Map<
      string,
      { rollRange: string; count: number; startRoll: string; endRoll: string }
    >();

    // Sort allocations by room order_index so Door Notice Cards, Master Sheet,
    // and Visual Seat Audit Sheet always assign the EXACT same roll ranges to each room.
    const roomOrderIndex = new Map<string, number>();
    rooms.forEach((r, idx) => {
      roomOrderIndex.set(r.id, r.order_index ?? idx);
    });
    const orderedAllocations = [...allocations].sort((a, b) => {
      const ordA = roomOrderIndex.get(a.room_id) ?? 9999;
      const ordB = roomOrderIndex.get(b.room_id) ?? 9999;
      return ordA - ordB;
    });

    orderedAllocations.forEach((alloc) => {
      if (alloc.allocated_students <= 0) return;
      const key = `${alloc.class_id}||${alloc.section_id}`;
      const secStudents = students
        .filter(
          (s) =>
            s.class_id === alloc.class_id && s.section_id === alloc.section_id
        )
        .sort((a, b) => {
          const rA = parseInt(a.roll || "0", 10);
          const rB = parseInt(b.roll || "0", 10);
          if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0) return rA - rB;
          return (a.roll || "").localeCompare(b.roll || "", undefined, {
            numeric: true,
          });
        });

      const offset = offsetMap.get(key) || 0;
      const count = alloc.allocated_students;
      const startIndex = offset;
      const endIndex = offset + count - 1;
      offsetMap.set(key, offset + count);

      let startRoll = "";
      let endRoll = "";

      if (secStudents.length > 0) {
        startRoll =
          startIndex < secStudents.length
            ? secStudents[startIndex].roll || `Roll ${startIndex + 1}`
            : `Roll ${startIndex + 1}`;
        endRoll =
          endIndex < secStudents.length
            ? secStudents[endIndex].roll || `Roll ${endIndex + 1}`
            : `Roll ${startIndex + count}`;
      } else {
        startRoll = `Roll ${startIndex + 1}`;
        endRoll = `Roll ${startIndex + count}`;
      }

      const rollRange =
        startRoll === endRoll ? startRoll : `${startRoll} – ${endRoll}`;
      resultMap.set(`${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`, {
        rollRange,
        count,
        startRoll,
        endRoll,
      });
    });

    return resultMap;
  }, [allocations, rooms, students]);

  const getShiftLabel = useCallback(
    (shiftStr: string) => {
      if (!shiftStr) return "";
      const [startTime, endTime] = shiftStr.split("||");
      const formatTime = (t: string) => {
        try {
          const [h, m] = t.split(":").map(Number);
          const ampm = h >= 12 ? "PM" : "AM";
          const h12 = h % 12 || 12;
          return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
        } catch {
          return t;
        }
      };
      const timeText =
        startTime && endTime
          ? `${formatTime(startTime)} – ${formatTime(endTime)}`
          : "";

      let shiftName = "";
      const normTime = (t: string) => (t || "").substring(0, 5);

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
            "[SeatPlanTab] Failed to parse localStorage shift label:",
            storageErr
          );
        }
      }

      const cleanName = shiftName
        ? shiftName.replace(/\s*\([\d:APMapm\s\-–—to]+\)\s*$/i, "").trim()
        : "";

      if (cleanName && timeText) {
        return `${cleanName} (${timeText})`;
      }
      return cleanName || shiftName || timeText;
    },
    [selectedExam, examConfig]
  );

  // Print Handler 1: Door Notice Cards
  const handlePrintDoorNoticeCards = () => {
    if (allocations.length === 0) {
      toast.warning("No seat allocations found to print Door Notice Cards.");
      return;
    }

    const currentExam = exams.find((e) => e.id === selectedExam);
    const examName = currentExam ? currentExam.name : "EXAMINATION";
    const shiftText = getShiftLabel(selectedShift);
    const rangesMap = calculateAllocatedRanges();

    const roomsMap = new Map<
      string,
      {
        room: RoomCapacity;
        items: {
          className: string;
          sectionName: string;
          count: number;
          rollRange: string;
        }[];
      }
    >();

    allocations.forEach((alloc) => {
      if (alloc.allocated_students <= 0) return;
      const room = rooms.find((r) => r.id === alloc.room_id);
      const cls = classes.find((c) => c.id === alloc.class_id);
      const sec = sections.find((s) => s.id === alloc.section_id);
      if (!room || !cls || !sec) return;

      const info = rangesMap.get(
        `${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`
      );
      const current = roomsMap.get(room.id) || { room, items: [] };
      current.items.push({
        className: cls.name,
        sectionName: sec.name,
        count: alloc.allocated_students,
        rollRange: info?.rollRange || `Total: ${alloc.allocated_students}`,
      });
      roomsMap.set(room.id, current);
    });

    if (roomsMap.size === 0) {
      toast.warning("No seat allocations found to print Door Notice Cards.");
      return;
    }

    const cardsHtml = Array.from(roomsMap.values())
      .sort((a, b) => (a.room.order_index ?? 999) - (b.room.order_index ?? 999))
      .map(({ room, items }, idx, arr) => {
        const totalInRoom = items.reduce((sum, i) => sum + i.count, 0);
        const headerHtml = renderCompactHeader(schoolInfo, {
          centered: true,
          showGovLine: false,
        });
        const sigHtml = renderSignatureBlocks([
          { title: "Invigilator" },
          { title: "Exam Controller" },
        ]);

        return `
          <div class="pd-page pd-door-card-page" style="page-break-after: ${idx < arr.length - 1 ? "always" : "auto"
          }; break-after: ${idx < arr.length - 1 ? "page" : "auto"
          }; min-height: 175mm; display: flex; flex-direction: column; justify-content: space-between;">
            <div>
              ${headerHtml}
              ${renderDocTitle("EXAM HALL DOOR NOTICE")}
              <div class="pd-meta-row">
                <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
                <div><strong>SHIFT:</strong> ${escapeHtml(shiftText)}</div>
                <div><strong>CAPACITY:</strong> ${room.capacity} Candidates</div>
                <div><strong>SEATED:</strong> ${totalInRoom} Candidates</div>
              </div>

              <div style="text-align: center; margin: 10px 0 16px 0; border-top: 1.5pt solid var(--p-rule); border-bottom: 0.75pt solid var(--p-hair); padding: 12px 20px; background: transparent;">
                <div class="pd-door-room-number" data-heading="true" style="font-size: 44pt; font-weight: 700; line-height: 1.1; font-family: var(--p-font-sans); letter-spacing: 0.5px; color: var(--p-ink);">${escapeHtml(
            room.name
          )}</div>
              </div>

              <table class="pd-table" style="margin-bottom: 16px; width: 100%;">
                <thead>
                  <tr>
                    <th style="width: 25%; font-size: 11.5pt; padding: 2.8mm 3.5mm;">Class</th>
                    <th style="width: 20%; font-size: 11.5pt; padding: 2.8mm 3.5mm;">Section</th>
                    <th style="text-align: center; width: 20%; font-size: 11.5pt; padding: 2.8mm 3.5mm;">Allocated Candidates</th>
                    <th style="text-align: right; width: 35%; font-size: 11.5pt; padding: 2.8mm 3.5mm;">Roll Number Range</th>
                  </tr>
                </thead>
                <tbody>
                  ${items
            .map(
              (item) => `
                    <tr>
                      <td data-emphasis="true" style="font-size: 12.5pt; padding: 2.8mm 3.5mm;">${escapeHtml(
                item.className
              )}</td>
                      <td style="font-size: 12.5pt; padding: 2.8mm 3.5mm;">${escapeHtml(
                item.sectionName.replace(/^Section\s+/i, "")
              )}</td>
                      <td data-emphasis="true" style="text-align: center; font-size: 13.5pt; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; padding: 2.8mm 3.5mm;">${item.count
                }</td>
                      <td data-emphasis="true" style="text-align: right; font-size: 13.5pt; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; color: var(--p-accent); padding: 2.8mm 3.5mm;">${escapeHtml(
                  item.rollRange
                )}</td>
                    </tr>
                  `
            )
            .join("")}
                </tbody>
              </table>
            </div>

            <div style="margin-top: auto; padding-top: 12px;">
              ${sigHtml}
            </div>
          </div>
        `;
      })
      .join("");

    const fullHtml = wrapInPrintHtml({
      title: `Door Notice Cards - ${examName}`,
      orientation: "landscape",
      theme: "minimal",
      minimalVariant: "landscape",
      school: schoolInfo,
      body: cardsHtml,
      extraCss: `
        .pd-door-card-page .pd-door-room-number {
          font-weight: 700 !important;
          font-variation-settings: "GRAD" 200 !important;
        }
        .pd-door-card-page .pd-sig-block {
          width: 58mm;
        }
        .pd-door-card-page .pd-sig-title {
          font-size: 11pt;
        }
      `,
    });
    printHtml(fullHtml);
  };

  // Print Handler 2: Desk Slips
  const handlePrintDeskStickers = (
    filterClassId = "all",
    filterSectionId = "all"
  ) => {
    const targetStudents = students.filter((s) => {
      if (filterClassId !== "all" && s.class_id !== filterClassId) return false;
      if (filterSectionId !== "all" && s.section_id !== filterSectionId)
        return false;
      return true;
    });

    if (targetStudents.length === 0) {
      toast.warning("No students found for the selected Class & Section.");
      return;
    }

    targetStudents.sort((a, b) => {
      const clsA = classes.find((c) => c.id === a.class_id);
      const clsB = classes.find((c) => c.id === b.class_id);
      const clsComp = (clsA?.numeric_value ?? 999) - (clsB?.numeric_value ?? 999);
      if (clsComp !== 0) return clsComp;

      const secA = sections.find((s) => s.id === a.section_id);
      const secB = sections.find((s) => s.id === b.section_id);
      const secComp = (secA?.name || "").localeCompare(secB?.name || "");
      if (secComp !== 0) return secComp;

      const rA = parseInt(a.roll || "0", 10);
      const rB = parseInt(b.roll || "0", 10);
      if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0) return rA - rB;
      return (a.roll || "").localeCompare(b.roll || "", undefined, {
        numeric: true,
      });
    });

    const currentExam = exams.find((e) => e.id === selectedExam);
    const cleanedExamName = (currentExam?.name || "Examination").trim();
    const slipYear = String(
      schoolInfo?.current_academic_year || new Date().getFullYear()
    ).trim();
    const hasYearInExamName = Boolean(
      slipYear && cleanedExamName.includes(slipYear)
    );
    const examHeading = hasYearInExamName
      ? cleanedExamName
      : [cleanedExamName, slipYear].filter(Boolean).join(" ");
    const sName = schoolInfo?.name || "INSTITUTION NAME";

    const deskSlips = targetStudents.map((stud) => {
      const cls = classes.find((c) => c.id === stud.class_id);
      const sec = sections.find((s) => s.id === stud.section_id);
      return {
        className: cls?.name || "",
        sectionName: sec?.name || "",
        studentRoll: stud.roll || "—",
        studentName: stud.name || "",
      };
    });

    let pagesHtml = "";
    for (let i = 0; i < deskSlips.length; i += 8) {
      const pageSlips = deskSlips.slice(i, i + 8);
      const slipsInPageHtml = pageSlips
        .map(
          (slip) => `
          <div class="pd-desk-slip pd-minimal-card" style="border-radius: 3px; padding: 4.5mm 6mm; display: flex; flex-direction: column; justify-content: space-between; height: 64mm; box-sizing: border-box; overflow: hidden;">
            ${renderMinimalGeometricPatternSvg({ variant: "card", local: true })}
            <div class="pd-doc-content" style="display: flex; flex-direction: column; justify-content: space-between; height: 100%;">
              <div style="border-bottom: 0.75pt solid var(--p-hair); padding-bottom: 2mm; text-align: center;">
                <div class="pd-desk-slip-school" data-heading="true" style="font-family: var(--p-font-sans); font-size: 14pt; font-weight: 700; color: var(--p-ink); line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(
            sName
          )}</div>
                <div class="pd-desk-slip-exam" style="font-size: 10pt; font-weight: 700; text-transform: none; letter-spacing: 0.3px; color: var(--p-accent); margin-top: 1.5mm;">${escapeHtml(
            examHeading
          )}</div>
              </div>
              <div style="margin-top: 3.5mm; line-height: 1.4; display: flex; flex-direction: column; justify-content: space-around; flex: 1;">
                <div style="font-size: 12.5pt; font-weight: 700; color: var(--p-ink); line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                  <span class="pd-desk-slip-label" style="font-size: 10.5pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 6px;">NAME:</span>
                  <span class="pd-desk-slip-value" style="font-weight: 700; font-size: 12.5pt; color: var(--p-ink);">${escapeHtml(
            slip.studentName || "—"
          )}</span>
                </div>
                <div style="display: grid; grid-template-columns: 1fr auto 1fr; align-items: baseline; width: 100%; margin-top: 2.5mm;">
                  <div style="justify-self: start; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    <span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">CLASS:</span>
                    <strong class="pd-desk-slip-value" style="font-size: 13pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(
            slip.className
          )}</strong>
                  </div>
                  <div style="justify-self: center; text-align: center; white-space: nowrap; padding: 0 4px;">
                    ${slip.sectionName
              ? `<span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">SEC:</span>
                           <strong class="pd-desk-slip-value" style="font-size: 13pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(
                slip.sectionName.replace(/^Section\s+/i, "")
              )}</strong>`
              : ""
            }
                  </div>
                  <div style="justify-self: end; text-align: right; white-space: nowrap;">
                    <span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">ROLL:</span>
                    <strong class="pd-desk-slip-value" style="font-size: 14pt; font-weight: 700; color: var(--p-accent); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${escapeHtml(
              slip.studentRoll
            )}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        `
        )
        .join("");

      const scissorSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#1E293B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`;

      const isLastPage = i + 8 >= deskSlips.length;
      pagesHtml += `
        <div class="pd-desk-page" style="position: relative; page-break-after: ${isLastPage ? "auto" : "always"
        }; break-after: ${isLastPage ? "auto" : "page"
        }; height: 272mm; max-height: 272mm; overflow: hidden; box-sizing: border-box;">
          <div class="center-cut-line" style="position: absolute; top: 0; bottom: 0; left: 50%; border-left: 0.75pt dashed #475569; pointer-events: none; z-index: 10;">
            <span style="position: absolute; top: 2px; left: -6px; background: #ffffff; padding: 2px 0; transform: rotate(90deg);">${scissorSvg}</span>
          </div>
          <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 66.5mm; border-top: 0.75pt dashed #475569; pointer-events: none; z-index: 10;">
            <span style="position: absolute; left: 2px; top: -6px; background: #ffffff; padding: 0 2px;">${scissorSvg}</span>
          </div>
          <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 135.5mm; border-top: 0.75pt dashed #475569; pointer-events: none; z-index: 10;">
            <span style="position: absolute; left: 2px; top: -6px; background: #ffffff; padding: 0 2px;">${scissorSvg}</span>
          </div>
          <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 204.5mm; border-top: 0.75pt dashed #475569; pointer-events: none; z-index: 10;">
            <span style="position: absolute; left: 2px; top: -6px; background: #ffffff; padding: 0 2px;">${scissorSvg}</span>
          </div>
          <div style="display: grid; grid-template-columns: repeat(2, 1fr); grid-template-rows: repeat(4, 64mm); gap: 5mm 8mm; width: 100%; box-sizing: border-box;">
            ${slipsInPageHtml}
          </div>
        </div>
      `;
    }

    const fullHtml = wrapInPrintHtml({
      title: `Desk Slips - ${examHeading}`,
      orientation: "portrait",
      theme: "minimal",
      minimalVariant: "card",
      school: schoolInfo,
      body: pagesHtml,
      extraCss: `
        @page { size: A4 portrait; margin: 8mm 10mm; }
        body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        .pd-page { padding: 0 !important; margin: 0 !important; max-width: 100% !important; width: 100% !important; }
        .pd-desk-page { page-break-inside: avoid !important; break-inside: avoid !important; }
        .pd-desk-slip .pd-desk-slip-school { font-weight: 700 !important; font-variation-settings: "GRAD" 200 !important; }
        .pd-desk-slip .pd-desk-slip-exam { font-weight: 700 !important; font-variation-settings: "GRAD" 120 !important; text-transform: none !important; }
        .pd-desk-slip .pd-desk-slip-label { font-weight: 660 !important; font-variation-settings: "GRAD" 80 !important; }
        .pd-desk-slip .pd-desk-slip-value { font-weight: 700 !important; font-variation-settings: "GRAD" 180 !important; }
      `,
    });
    printHtml(fullHtml);
  };

  // Print Handler 3: Master Seat Plan Sheet
  const handlePrintMasterSeatPlan = () => {
    if (allocations.length === 0) {
      toast.warning("No seat allocations found to print Master Sheet.");
      return;
    }

    const currentExam = exams.find((e) => e.id === selectedExam);
    const examName = currentExam ? currentExam.name : "EXAMINATION";
    const shiftText = getShiftLabel(selectedShift);
    const rangesMap = calculateAllocatedRanges();

    let totalAllocated = 0;
    let totalCapacity = 0;

    const roomsMap = new Map<
      string,
      {
        room: RoomCapacity;
        items: {
          className: string;
          sectionName: string;
          count: number;
          rollRange: string;
        }[];
      }
    >();

    allocations.forEach((alloc) => {
      if (alloc.allocated_students <= 0) return;
      const room = rooms.find((r) => r.id === alloc.room_id);
      const cls = classes.find((c) => c.id === alloc.class_id);
      const sec = sections.find((s) => s.id === alloc.section_id);
      if (!room || !cls || !sec) return;

      totalAllocated += alloc.allocated_students;
      const info = rangesMap.get(
        `${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`
      );
      const current = roomsMap.get(room.id) || { room, items: [] };
      current.items.push({
        className: cls.name,
        sectionName: sec.name,
        count: alloc.allocated_students,
        rollRange: info?.rollRange || `Total: ${alloc.allocated_students}`,
      });
      roomsMap.set(room.id, current);
    });

    if (roomsMap.size === 0) {
      toast.warning("No seat allocations found to print Master Sheet.");
      return;
    }

    Array.from(roomsMap.values()).forEach(({ room }) => {
      totalCapacity += room.capacity || 0;
    });

    const rowsHtml = Array.from(roomsMap.values())
      .sort((a, b) => (a.room.order_index ?? 999) - (b.room.order_index ?? 999))
      .map(({ room, items }) => {
        const roomTotal = items.reduce((sum, i) => sum + i.count, 0);
        const classesSummary = items
          .map(
            (i) =>
              `${escapeHtml(i.className)} (${escapeHtml(
                i.sectionName.replace(/^Section\s+/i, "")
              )})`
          )
          .join(", ");
        const rollRangesSummary = items
          .map(
            (i) =>
              `<span>${escapeHtml(i.className)} (${escapeHtml(
                i.sectionName.replace(/^Section\s+/i, "")
              )}):</span> <span data-emphasis="true" style="font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; color: var(--p-accent);">${escapeHtml(
                i.rollRange
              )}</span>`
          )
          .join("<br/>");

        return `
          <tr>
            <td data-emphasis="true" style="color: var(--p-ink);">${escapeHtml(room.name)}</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${room.capacity
          }</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${roomTotal}</td>
            <td>${classesSummary}</td>
            <td style="font-size: 8.5pt; line-height: 1.4;">${rollRangesSummary}</td>
          </tr>
        `;
      })
      .join("");

    const headerHtml = renderCompactHeader(schoolInfo);
    const titleHtml = renderDocTitle("MASTER EXAM SEAT PLAN SHEET");
    const sigHtml = renderSignatureBlocks([
      { title: "Exam Committee Member" },
      { title: "Exam Controller" },
      { title: "Principal" },
    ]);
    const footerHtml = renderDocFooter({
      docNo: generateDocumentCode("SPL"),
      timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
      website: schoolInfo?.website || undefined,
    });

    const bodyHtml = `
      ${headerHtml}
      ${titleHtml}
      <div class="pd-meta-row" style="margin-bottom: 12px;">
        <div><strong>EXAMINATION:</strong> ${escapeHtml(examName)}</div>
        <div><strong>SHIFT:</strong> ${escapeHtml(shiftText)}</div>
        <div><strong>TOTAL ROOMS:</strong> ${roomsMap.size}</div>
        <div><strong>TOTAL CANDIDATES:</strong> ${totalAllocated}</div>
      </div>
      <table class="pd-table" style="margin-bottom: 8px;">
        <thead>
          <tr>
            <th style="width: 18%;">Room Name</th>
            <th style="text-align: center; width: 10%;">Capacity</th>
            <th style="text-align: center; width: 12%;">Allocated</th>
            <th style="width: 25%;">Classes & Sections</th>
            <th style="width: 35%;">Roll Number Ranges</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr class="pd-total-row">
            <td data-emphasis="true">TOTAL SUMMARY</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalCapacity}</td>
            <td data-emphasis="true" style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalAllocated}</td>
            <td colspan="2" style="font-size: 8.5pt; color: var(--p-ink-2);">
              Total ${roomsMap.size} examination hall(s) configured for ${escapeHtml(
      examName
    )}.
            </td>
          </tr>
        </tfoot>
      </table>
      ${sigHtml}
      ${footerHtml}
    `;

    const fullHtml = wrapInPrintHtml({
      title: `Master Seat Plan - ${examName}`,
      orientation: "landscape",
      theme: "minimal",
      minimalVariant: "landscape",
      school: schoolInfo,
      body: bodyHtml,
    });
    printHtml(fullHtml, { title: `Master Seat Plan — ${examName}`, landscape: true });
  };

  const visualRoomsAuditData = useMemo<VisualRoomAuditData[]>(() => {
    if (allocations.length === 0) return [];

    const roomAllocMap = new Map<
      string,
      { classId: string; sectionId: string; count: number }[]
    >();
    allocations.forEach((alloc) => {
      if (alloc.allocated_students <= 0) return;
      const list = roomAllocMap.get(alloc.room_id) || [];
      list.push({
        classId: alloc.class_id,
        sectionId: alloc.section_id,
        count: alloc.allocated_students,
      });
      roomAllocMap.set(alloc.room_id, list);
    });

    const sectionOffsets = new Map<string, number>();
    const orderedRooms = [...rooms].filter((r) => roomAllocMap.has(r.id));

    return orderedRooms.map((room) => {
      const allocsInRoom = roomAllocMap.get(room.id) || [];
      const candidates: RoomStudentCandidate[] = [];
      const legendMap = new Map<string, VisualClassLegendItem>();
      let colorIdx = 0;

      allocsInRoom.forEach((alloc) => {
        const cls = classes.find((c) => c.id === alloc.classId);
        const sec = sections.find((s) => s.id === alloc.sectionId);
        if (!cls || !sec) return;

        const secStudents = students
          .filter(
            (s) =>
              s.class_id === alloc.classId && s.section_id === alloc.sectionId
          )
          .sort((a, b) => {
            const rA = parseInt(a.roll || "0", 10);
            const rB = parseInt(b.roll || "0", 10);
            if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0)
              return rA - rB;
            return (a.roll || "").localeCompare(b.roll || "", undefined, {
              numeric: true,
            });
          });

        const secKey = `${alloc.classId}::${alloc.sectionId}`;
        const startOffset = sectionOffsets.get(secKey) || 0;
        const rollsPlaced: string[] = [];

        for (let i = 0; i < alloc.count; i++) {
          const studIdx = startOffset + i;
          const stud = secStudents[studIdx];
          const rollStr = stud?.roll || (studIdx + 1).toString();
          rollsPlaced.push(rollStr);
          candidates.push({
            classId: alloc.classId,
            sectionId: alloc.sectionId,
            className: cls.name,
            sectionName: sec.name,
            roll: rollStr,
            name: stud?.name || "—",
          });
        }
        sectionOffsets.set(secKey, startOffset + alloc.count);

        const rollRange =
          rollsPlaced.length === 0
            ? "—"
            : rollsPlaced.length === 1
              ? rollsPlaced[0]
              : `${rollsPlaced[0]}–${rollsPlaced[rollsPlaced.length - 1]}`;

        if (!legendMap.has(secKey)) {
          legendMap.set(secKey, {
            classKey: secKey,
            className: cls.name,
            sectionName: sec.name,
            count: alloc.count,
            rollRange,
            colorIndex: colorIdx++,
          });
        } else {
          const existing = legendMap.get(secKey)!;
          existing.count += alloc.count;
        }
      });

      const benches = assignStudentsToBenches(
        room,
        candidates,
        seatingStrategy
      );
      const totalBenches =
        room.tables_count > 0
          ? room.tables_count
          : Math.max(
            1,
            Math.ceil(
              candidates.length / Math.max(1, room.seats_per_table || 2)
            )
          );

      return {
        roomId: room.id,
        roomName: room.name,
        capacity: room.capacity,
        tablesCount: totalBenches,
        seatsPerTable: Math.max(1, room.seats_per_table || 2),
        columnsCount: room.columns_count,
        rowsCount: room.rows_count,
        doorPosition: room.door_position,
        benches,
        legend: Array.from(legendMap.values()),
        totalSeated: candidates.length,
      };
    });
  }, [allocations, rooms, classes, sections, students, seatingStrategy]);

  useEffect(() => {
    if (
      visualRoomsAuditData.length > 0 &&
      (!previewRoomId ||
        !visualRoomsAuditData.some((r) => r.roomId === previewRoomId))
    ) {
      setPreviewRoomId(visualRoomsAuditData[0].roomId);
    }
  }, [visualRoomsAuditData, previewRoomId]);

  const activePreviewRoom = useMemo(
    () =>
      visualRoomsAuditData.find((r) => r.roomId === previewRoomId) ||
      visualRoomsAuditData[0] ||
      null,
    [visualRoomsAuditData, previewRoomId]
  );

  useEffect(() => {
    if (!isVisualPreviewOpen || !activePreviewRoom) {
      if (!isVisualPreviewOpen) {
        setLayoutDraft({ roomId: "", rows: "", cols: "", tables: "" });
      }
      return;
    }
    const totalTables = Math.max(1, activePreviewRoom.benches.length);
    const cols = resolveRoomColumns({
      tables_count: totalTables,
      columns_count: activePreviewRoom.columnsCount,
    });
    const minRows = resolveRoomRows(totalTables, cols);
    const rows =
      activePreviewRoom.rowsCount && activePreviewRoom.rowsCount >= minRows
        ? activePreviewRoom.rowsCount
        : minRows;
    setLayoutDraft((prev) =>
      prev.roomId === activePreviewRoom.roomId
        ? prev
        : {
          roomId: activePreviewRoom.roomId,
          rows: String(rows),
          cols: String(cols),
          tables: String(totalTables),
        }
    );
  }, [isVisualPreviewOpen, activePreviewRoom]);

  const handlePreviewRoomLayoutChange = (
    roomId: string,
    patch: {
      columns_count?: number;
      rows_count?: number;
      tables_count?: number;
      capacity?: number;
      door_position?: DoorPosition;
    }
  ) => {
    setRooms((prev) =>
      prev.map((r) => (r.id === roomId ? { ...r, ...patch } : r))
    );
    writeCachedRoomLayout(roomId, {
      columns_count: patch.columns_count,
      rows_count: patch.rows_count,
      door_position: patch.door_position,
    });
  };

  const handleSavePreviewRoomLayout = async (room: VisualRoomAuditData) => {
    const totalTables = Math.max(1, room.benches.length);
    const cols = resolveRoomColumns({
      tables_count: totalTables,
      columns_count: room.columnsCount,
    });
    const minRows = resolveRoomRows(totalTables, cols);
    const rows =
      room.rowsCount && room.rowsCount >= minRows
        ? Math.floor(room.rowsCount)
        : minRows;
    setSavingRoomLayoutId(room.roomId);
    try {
      await saveRoomLayout(supabase, room.roomId, {
        columns_count: cols,
        rows_count: rows,
        tables_count: totalTables,
        seats_per_table: room.seatsPerTable,
        door_position: room.doorPosition || "front_left",
      });
      toast.success(
        `Saved ${room.roomName} layout (${rows} rows × ${cols} cols, ${totalTables} tables)`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save room layout"
      );
    } finally {
      setSavingRoomLayoutId(null);
    }
  };

  const handleOpenHallAttendanceDialog = (roomId?: string) => {
    if (allocations.length === 0) {
      toast.warning(
        "No seat allocations found to print Hall Attendance & Signature Sheets."
      );
      return;
    }
    setHallAttendanceInitialRoomId(roomId);
    setIsHallAttendanceDialogOpen(true);
  };

  const handlePrintStudentSeatAuditSheet = (
    overrideMode?: SeatAuditViewMode,
    overrideRoster?: boolean
  ) => {
    if (visualRoomsAuditData.length === 0) {
      toast.warning("No seat allocations found to print Audit Sheet.");
      return;
    }

    const currentExam = exams.find((e) => e.id === selectedExam);
    const examName = currentExam ? currentExam.name : "EXAMINATION";
    const shiftText = getShiftLabel(selectedShift);

    const fullHtml = generateVisualSeatAuditHtml(
      visualRoomsAuditData,
      schoolInfo,
      {
        examName,
        examId: selectedExam,
        shiftLabel: shiftText,
        academicYear:
          schoolInfo?.current_academic_year || String(new Date().getFullYear()),
        viewMode: overrideMode ?? visualViewMode,
        seatingStrategy,
        includeSignatureRoster: overrideRoster ?? includeSignatureRoster,
      }
    );
    printHtml(fullHtml);
  };

  return (
    <div
      className={cn(
        "space-y-5 w-full max-w-full min-w-0",
        hasUnsavedChanges && "pb-20 sm:pb-16"
      )}
    >
      {/* Top Toolbar */}
      <div className={cn(DASH_CARD, "p-4 space-y-3.5")}>
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3.5">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-wrap">
            {!isControlled && (
              <div className="grid gap-1.5">
                <Label className="font-semibold text-text-secondary">
                  Examination
                </Label>
                <Select value={selectedExam} onValueChange={setSelectedExam}>
                  <SelectTrigger className="w-full sm:w-[220px] h-10 rounded-lg border-border-strong bg-card font-medium">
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
              </div>
            )}

            <div className="grid gap-1.5">
              <Label
                htmlFor="seat-plan-shift-select"
                className="font-semibold text-text-secondary flex items-center gap-1.5"
              >
                <Clock className="size-3.5 text-primary" strokeWidth={1.75} />
                <span>Exam shift</span>
              </Label>
              <Select
                value={selectedShift}
                onValueChange={(nextShift) => {
                  if (nextShift === selectedShift) return;
                  if (hasUnsavedChanges) {
                    setConfirmShiftDialog({
                      open: true,
                      pendingShift: nextShift,
                    });
                  } else {
                    setSelectedShift(nextShift);
                  }
                }}
                disabled={!selectedExam || availableShifts.length === 0}
              >
                <SelectTrigger
                  id="seat-plan-shift-select"
                  className="w-full sm:w-[290px] h-10 rounded-lg border-border-strong bg-card font-medium tabular-nums"
                >
                  <SelectValue
                    placeholder={
                      !selectedExam
                        ? "Select exam first"
                        : availableShifts.length === 0
                          ? "No shifts scheduled"
                          : "Select shift"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {availableShifts.map((s, idx) => {
                    const label = getShiftLabel(s) || `Shift ${idx + 1}`;
                    return (
                      <SelectItem key={s} value={s}>
                        {label}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 w-full xl:w-auto xl:justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  disabled={students.length === 0}
                  className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
                >
                  <Printer className="size-4" strokeWidth={1.75} />
                  <span>Print reports</span>
                  <ChevronDown className="size-3.5 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuItem
                  onClick={() => handleOpenHallAttendanceDialog()}
                  className="py-2.5"
                >
                  <ClipboardList className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">
                      Hall attendance &amp; signature sheet
                    </div>
                    <div className="text-[12.5px] text-text-muted">
                      Roll list by hall, class, subject &amp; sign
                    </div>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handlePrintDoorNoticeCards}
                  className="py-2.5"
                >
                  <Printer className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">
                      Door notice cards
                    </div>
                    <div className="text-[12.5px] text-text-muted">
                      Print room door notices
                    </div>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsPrintDeskStickersDialogOpen(true)}
                  className="py-2.5"
                >
                  <Tag className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">Desk slips</div>
                    <div className="text-[12.5px] text-text-muted">
                      Print bench slips by class/section
                    </div>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handlePrintMasterSeatPlan}
                  className="py-2.5"
                >
                  <FileText className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">
                      Master seat plan sheet
                    </div>
                    <div className="text-[12.5px] text-text-muted">
                      Print notice board summary
                    </div>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setIsVisualPreviewOpen(true)}
                  className="py-2.5"
                >
                  <Eye className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">
                      Visual 2D/3D floor plan
                    </div>
                    <div className="text-[12.5px] text-text-muted">
                      Inspect 3D isometric or 2D map
                    </div>
                  </div>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handlePrintStudentSeatAuditSheet()}
                  className="py-2.5"
                >
                  <Printer className="text-primary" />
                  <div>
                    <div className="font-medium text-[13.5px]">
                      Student seat audit sheet
                    </div>
                    <div className="text-[12.5px] text-text-muted">
                      Print bench diagram &amp; roster
                    </div>
                  </div>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              type="button"
              variant="outline"
              onClick={() => setIsVisualPreviewOpen(true)}
              disabled={!selectedShift || allocations.length === 0}
              className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
            >
              <Eye className="size-4 text-primary" strokeWidth={1.75} />
              <span>Visual map</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={handleAutoAllocate}
              disabled={!selectedShift || loading || rooms.length === 0 || allocatingAllShifts}
              className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-primary/40 bg-[var(--primary-tint)] text-[var(--accent-foreground)] hover:bg-[var(--primary-tint)]/80 gap-1.5 font-semibold"
            >
              <LayoutGrid className="size-4" strokeWidth={1.75} />
              <span>Auto-allocate</span>
            </Button>

            {availableShifts.length > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmAllShiftsOpen(true)}
                disabled={loading || rooms.length === 0 || allocatingAllShifts || saving}
                className="w-full sm:w-auto min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
                title="Auto-allocate and save seats across all shifts in this exam"
              >
                <Wand2 className="size-4 text-primary" strokeWidth={1.75} />
                <span>
                  {allocatingAllShifts ? "Allocating..." : `All shifts (${availableShifts.length})`}
                </span>
              </Button>
            )}

            <div className="flex items-center gap-2 w-full sm:contents">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsManualDialogOpen(true)}
                disabled={!selectedShift || loading}
                className="flex-1 sm:flex-none min-w-0 h-11 sm:h-10 px-2.5 sm:px-3.5 text-[13px] sm:text-[13.5px] rounded-lg border-border-strong bg-card gap-1.5"
              >
                <Plus className="size-4" strokeWidth={1.75} />
                <span>Add</span>
              </Button>

              {allocations.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={handleClearAllocations}
                  title="Clear shift allocations"
                  aria-label="Clear shift allocations"
                  className="size-11 sm:size-10 min-w-11 sm:min-w-10 shrink-0 rounded-lg border-border-strong bg-card text-text-muted hover:text-destructive hover:border-destructive/40 hover:bg-destructive/5"
                >
                  <RotateCcw className="size-4" strokeWidth={1.75} />
                </Button>
              )}
            </div>

            <Button
              type="button"
              onClick={() => void handleSave()}
              disabled={
                !selectedShift ||
                saving ||
                (allocations.length === 0 && !hasUnsavedChanges)
              }
              className="col-span-2 sm:col-span-1 w-full sm:w-auto h-11 sm:h-10 px-4 text-[13.5px] rounded-lg gap-1.5 font-semibold"
            >
              <Save className="size-4" strokeWidth={1.75} />
              <span>{saving ? "Saving..." : "Save seat plan"}</span>
            </Button>
          </div>
        </div>

        {selectedShift && (
          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[13px] font-semibold text-text-muted">
                Seating strategy
              </span>
              <div className="overflow-x-auto no-scrollbar max-w-full">
                <SegmentedControl<SeatingStrategy>
                  ariaLabel="Seating allocation strategy"
                  size="sm"
                  value={seatingStrategy}
                  onValueChange={setSeatingStrategy}
                  options={[
                    { value: "interleave", label: "Anti-cheating interleaved" },
                    { value: "sequential", label: "Sequential by class" },
                  ]}
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[13px] font-semibold text-text-muted">
                Audit view
              </span>
              <div className="overflow-x-auto no-scrollbar max-w-full">
                <SegmentedControl<SeatAuditViewMode>
                  ariaLabel="Seat audit diagram view"
                  size="sm"
                  value={visualViewMode}
                  onValueChange={setVisualViewMode}
                  options={[
                    {
                      value: "isometric3d",
                      label: "3D isometric",
                      icon: <Box className="size-3.5" />,
                    },
                    {
                      value: "topdown2d",
                      label: "2D architectural",
                      icon: <LayoutGrid className="size-3.5" />,
                    },
                  ]}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Warning Banners */}
      {selectedExam && availableShifts.length === 0 && schedules.length === 0 && (
        <div className="flex items-start justify-between gap-3 p-4 rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[13.5px]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="size-4 text-[var(--warning-text)] mt-0.5 shrink-0" />
            <span className="text-[var(--warning-text)]">
              No exam schedule found for this examination. Create an exam
              schedule with shifts first so classes and rooms can be mapped.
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

      {unconfiguredRooms.length > 0 && selectedShift && (
        <div className="flex items-start gap-2.5 p-4 rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[13.5px]">
          <AlertTriangle className="size-4 text-[var(--warning-text)] mt-0.5 shrink-0" />
          <div className="text-[var(--warning-text)]">
            <span className="font-semibold">
              {unconfiguredRooms.length} room(s) have no bench configuration:
            </span>{" "}
            {unconfiguredRooms.map((r) => r.name).join(", ")}. Set benches and
            seats per bench in Exam setup &gt; Rooms &amp; halls.
          </div>
        </div>
      )}

      {!selectedExam && (
        <EmptyState
          icon={LayoutGrid}
          title="Select an exam to manage the seat plan"
          description="Choose an examination from the top bar to load shift schedules and assign examinee seating."
        />
      )}

      {selectedExam && !selectedShift && availableShifts.length > 0 && (
        <EmptyState
          icon={Clock}
          title="Select a shift to build the seat plan"
          description="Choose an exam shift above to view candidate counts and assign seats across halls."
        />
      )}

      {selectedShift && (
        <>
          <ExamKpiStrip
            items={seatKpiItems}
            ariaLabel="Seat allocation metrics"
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column (4 cols): Student Demands */}
            <section
              aria-label="Student demands"
              className={cn(
                DASH_CARD,
                "lg:col-span-4 lg:sticky lg:top-[84px] overflow-hidden"
              )}
            >
              <div className="px-5 py-4 border-b border-border">
                <h2 className={DASH_SECTION_TITLE}>Student demands</h2>
                <p className="text-[13px] text-text-muted mt-0.5">
                  Adjust candidate counts per class and section for this shift.
                </p>
              </div>

              <div className="divide-y divide-border max-h-[560px] overflow-y-auto thin-scrollbar">
                {classDemands.length === 0 ? (
                  <div className="py-10 px-5 text-center text-[13.5px] text-text-muted">
                    No classes scheduled for this shift.
                  </div>
                ) : (
                  classDemands.map((d) => {
                    const key = `${d.class_id}||${d.section_id}`;
                    const value = customDemands[key] ?? 0;
                    const allocated = allocatedBySection.get(key) ?? 0;
                    const isScheduled = activeClassIds.has(d.class_id);

                    return (
                      <div
                        key={key}
                        className={cn(
                          "flex items-center justify-between gap-3 px-5 py-3 transition-colors",
                          isScheduled && "bg-[var(--accent)]/15"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[14px] font-semibold text-foreground">
                              {d.class_name} – {d.section_name}
                            </span>
                            {isScheduled && (
                              <Badge variant="default" className="h-5 px-1.5">
                                Scheduled
                              </Badge>
                            )}
                          </div>
                          <div className="text-[12.5px] text-text-muted tabular-nums mt-0.5">
                            Enrolled: {d.db_count} · Seated: {allocated}
                          </div>
                        </div>

                        <Input
                          type="number"
                          min="0"
                          aria-label={`Candidate count for ${d.class_name} ${d.section_name}`}
                          value={value || ""}
                          onChange={(e) =>
                            handleUpdateCustomDemand(
                              d.class_id,
                              d.section_id,
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-20 h-10 text-center font-semibold bg-background text-foreground border-border-strong rounded-lg tabular-nums text-base md:text-sm shrink-0"
                          placeholder="0"
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Right Column (8 cols): Unallocated Warning & Rooms Grid */}
            <div className="lg:col-span-8 min-w-0 space-y-5">
              {unallocatedDemands.length > 0 && (
                <section
                  aria-label="No seat yet"
                  className="rounded-2xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[var(--warning-text)]">
                      <AlertTriangle className="size-4 shrink-0" />
                      <h2 className="text-[17px] font-semibold tracking-[-0.015em]">
                        No seat yet
                      </h2>
                    </div>
                    <Badge variant="warning" className="tabular-nums">
                      {unallocatedDemands.reduce((s, u) => s + u.count, 0)}{" "}
                      remaining
                    </Badge>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {unallocatedDemands.map((u, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-[13.5px] bg-card px-3 py-2 rounded-2xl border border-[var(--warning-border)]"
                      >
                        <span className="text-foreground font-medium truncate">
                          {u.name}
                        </span>
                        <span className="text-[13px] font-semibold text-[var(--warning-text)] tabular-nums shrink-0 ml-2">
                          {u.count} left
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {rooms.map((room) => {
                  const util = roomUtilization.get(room.id);
                  const used = util?.used || 0;
                  const isFull = room.capacity > 0 && used >= room.capacity;
                  const isOver = room.capacity > 0 && used > room.capacity;
                  const isUnconfigured =
                    room.tables_count === 0 && room.capacity === 0;
                  const pct =
                    room.capacity > 0
                      ? Math.min(100, Math.round((used / room.capacity) * 100))
                      : 0;

                  return (
                    <section
                      key={room.id}
                      className={cn(
                        DASH_CARD,
                        "overflow-hidden flex flex-col justify-between",
                        isOver && "border-destructive",
                        isUnconfigured && "opacity-60"
                      )}
                    >
                      <div>
                        <div className="px-5 py-4 border-b border-border space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-[15px] font-semibold text-foreground truncate">
                                {room.name}
                              </h3>
                              <p className="text-[12.5px] text-text-muted tabular-nums">
                                {isUnconfigured
                                  ? "No benches set"
                                  : room.tables_count > 0
                                    ? `${room.tables_count} benches × ${room.seats_per_table} seats`
                                    : `Manual capacity (${room.capacity} seats)`}
                              </p>
                            </div>
                            <Badge
                              variant={
                                isOver
                                  ? "destructive"
                                  : isFull
                                    ? "success"
                                    : used > 0
                                      ? "default"
                                      : "neutral"
                              }
                              className="tabular-nums shrink-0"
                            >
                              {used} / {room.capacity}
                            </Badge>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none",
                                isOver
                                  ? "bg-destructive"
                                  : isFull
                                    ? "bg-[var(--success)]"
                                    : "bg-primary"
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="divide-y divide-border">
                          {util?.sections && util.sections.length > 0 ? (
                            util.sections.map((s, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 px-5 py-2.5 text-[13.5px] min-w-0"
                              >
                                <span className="font-medium text-foreground truncate">
                                  {s.name}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <Input
                                    type="number"
                                    min="0"
                                    aria-label={`Seat count for ${s.name} in ${room.name}`}
                                    value={s.count}
                                    onChange={(e) => {
                                      const count =
                                        parseInt(e.target.value, 10) || 0;
                                      handleUpdateAllocationCount(
                                        room.id,
                                        s.class_id,
                                        s.section_id,
                                        count
                                      );
                                    }}
                                    className="w-16 h-9 text-center tabular-nums font-semibold text-foreground border-border-strong bg-background rounded-lg text-base md:text-sm"
                                  />
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`Remove ${s.name} from ${room.name}`}
                                    title="Remove allocation"
                                    className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() =>
                                      handleRemoveAllocation(
                                        room.id,
                                        s.class_id,
                                        s.section_id
                                      )
                                    }
                                  >
                                    <Trash2 className="size-4" />
                                  </Button>
                                </div>
                              </div>
                            ))
                          ) : (
                            <div className="px-5 py-6 text-[13.5px] text-text-muted text-center">
                              No candidates allocated yet
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="px-5 py-2.5 border-t border-border bg-background/50 flex flex-wrap items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => {
                            setManualRoomId(room.id);
                            setIsManualDialogOpen(true);
                          }}
                          className="h-10 sm:h-8 text-[13px] text-[var(--link)] hover:bg-[var(--accent)]/40 gap-1"
                        >
                          <Plus className="size-3.5" />
                          <span>Add class</span>
                        </Button>

                        {used > 0 && (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                handleOpenHallAttendanceDialog(room.id)
                              }
                              className="h-10 sm:h-8 text-[13px] text-text-secondary hover:text-foreground gap-1"
                            >
                              <ClipboardList className="size-3.5" />
                              <span>Attendance sheet</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => {
                                setPreviewRoomId(room.id);
                                setIsVisualPreviewOpen(true);
                              }}
                              className="h-10 sm:h-8 text-[13px] text-text-secondary hover:text-foreground gap-1"
                            >
                              <Eye className="size-3.5" />
                              <span>Preview map</span>
                            </Button>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Manual Allocation Dialog */}
      <Dialog
        open={isManualDialogOpen}
        onOpenChange={(open) => {
          setIsManualDialogOpen(open);
          if (!open) {
            setManualRoomId("");
            setManualClassId("");
            setManualSectionId("");
            setManualStudentCount(0);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[17px] font-semibold">
              Add seat allocation
            </DialogTitle>
            <DialogDescription className="sr-only">
              Manually assign students from a class to an exam room seat allocation.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 text-foreground">
            <div className="grid gap-1.5">
              <Label htmlFor="manual-alloc-class" className="font-semibold">
                Class
              </Label>
              <Select
                value={manualClassId}
                onValueChange={(v) => {
                  setManualClassId(v);
                  setManualSectionId("");
                }}
              >
                <SelectTrigger
                  id="manual-alloc-class"
                  className="h-11 rounded-lg border-border-strong bg-card"
                >
                  <SelectValue placeholder="Select class" />
                </SelectTrigger>
                <SelectContent>
                  {classes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="manual-alloc-section" className="font-semibold">
                Section
              </Label>
              <Select
                value={manualSectionId}
                onValueChange={setManualSectionId}
                disabled={!manualClassId}
              >
                <SelectTrigger
                  id="manual-alloc-section"
                  className="h-11 rounded-lg border-border-strong bg-card"
                >
                  <SelectValue placeholder="Select section" />
                </SelectTrigger>
                <SelectContent>
                  {sections
                    .filter((s) => s.class_id === manualClassId)
                    .map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            {manualClassId && manualSectionId && (
              <div className="text-[13px] text-text-secondary bg-background border border-border px-3 py-2 rounded-lg tabular-nums">
                Registered students:{" "}
                <strong className="text-foreground">
                  {sectionTotalStudents}
                </strong>{" "}
                · Unallocated:{" "}
                <strong className="text-foreground">
                  {sectionRemainingStudents}
                </strong>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="manual-alloc-room" className="font-semibold">
                Room
              </Label>
              <Select value={manualRoomId} onValueChange={setManualRoomId}>
                <SelectTrigger
                  id="manual-alloc-room"
                  className="h-11 rounded-lg border-border-strong bg-card"
                >
                  <SelectValue placeholder="Select room" />
                </SelectTrigger>
                <SelectContent>
                  {rooms.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} (Cap: {r.capacity})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {manualRoomId && (
              <div className="text-[13px] text-text-secondary bg-background border border-border px-3 py-2 rounded-lg tabular-nums">
                Room capacity:{" "}
                <strong className="text-foreground">{roomCapacity}</strong> ·
                Remaining:{" "}
                <strong className="text-foreground">
                  {roomRemainingCapacity}
                </strong>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="manual-alloc-count" className="font-semibold">
                Number of students
              </Label>
              <Input
                id="manual-alloc-count"
                type="number"
                min="1"
                value={manualStudentCount || ""}
                onChange={(e) =>
                  setManualStudentCount(parseInt(e.target.value, 10) || 0)
                }
                placeholder="e.g. 25"
                className="h-11 rounded-lg border-border-strong bg-background tabular-nums text-base md:text-sm"
              />
            </div>

            <Button
              type="button"
              onClick={handleAddManualAllocation}
              className="mt-1 h-11 rounded-lg font-semibold"
            >
              Add allocation
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Print Desk Slips Dialog */}
      <Dialog
        open={isPrintDeskStickersDialogOpen}
        onOpenChange={setIsPrintDeskStickersDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[17px] font-semibold">
              <Tag className="size-4 text-primary" strokeWidth={1.75} />
              <span>Print desk slips</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Select a class to generate printable exam desk slips.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2 text-foreground">
            <div className="grid gap-1.5">
              <Label htmlFor="desk-slip-class" className="font-semibold">
                Select class
              </Label>
              <Select
                value={printClassFilter}
                onValueChange={(v) => {
                  setPrintClassFilter(v);
                  setPrintSectionFilter("all");
                }}
              >
                <SelectTrigger
                  id="desk-slip-class"
                  className="h-11 rounded-lg border-border-strong bg-card"
                >
                  <SelectValue placeholder="All classes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All classes</SelectItem>
                  {deskSlipClasses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="desk-slip-section" className="font-semibold">
                Select section
              </Label>
              <Select
                value={printSectionFilter}
                onValueChange={setPrintSectionFilter}
              >
                <SelectTrigger
                  id="desk-slip-section"
                  className="h-11 rounded-lg border-border-strong bg-card"
                >
                  <SelectValue placeholder="All sections" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All sections</SelectItem>
                  {deskSlipSections.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="text-[13.5px] text-text-secondary bg-background border border-border p-3.5 rounded-xl flex items-center justify-between">
              <span>Matching student desk slips</span>
              <Badge variant="default" className="tabular-nums">
                {matchingDeskSlipsCount} slips
              </Badge>
            </div>

            <div className="flex gap-2 justify-end mt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPrintDeskStickersDialogOpen(false)}
                className="border-border-strong"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  handlePrintDeskStickers(printClassFilter, printSectionFilter);
                  setIsPrintDeskStickersDialogOpen(false);
                }}
                disabled={matchingDeskSlipsCount === 0}
                className="gap-1.5"
              >
                <Printer className="size-4" strokeWidth={1.75} />
                <span>Print slips ({matchingDeskSlipsCount})</span>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Visual 2D/3D Floor Plan & Seat Audit Preview Dialog */}
      <Dialog open={isVisualPreviewOpen} onOpenChange={setIsVisualPreviewOpen}>
        <DialogContent className="sm:max-w-5xl max-h-[92dvh] overflow-y-auto thin-scrollbar">
          <DialogHeader>
            <div className="flex items-center justify-between gap-3 flex-wrap pr-6">
              <div>
                <DialogTitle className="flex items-center gap-2 text-[17px] font-semibold">
                  <Box className="size-4.5 text-primary" strokeWidth={1.75} />
                  <span>Visual seat audit &amp; floor plan</span>
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Inspect room-level 3D isometric or 2D top-down seating maps
                  and print student audit sheets.
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <SegmentedControl<SeatAuditViewMode>
                  ariaLabel="Preview floor plan mode"
                  size="sm"
                  value={visualViewMode}
                  onValueChange={setVisualViewMode}
                  options={[
                    {
                      value: "isometric3d",
                      label: "3D isometric",
                      icon: <Box className="size-3.5" />,
                    },
                    {
                      value: "topdown2d",
                      label: "2D top-down",
                      icon: <LayoutGrid className="size-3.5" />,
                    },
                  ]}
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => handlePrintStudentSeatAuditSheet()}
                  disabled={visualRoomsAuditData.length === 0}
                  className="h-9 gap-1.5"
                >
                  <Printer className="size-3.5" strokeWidth={1.75} />
                  <span>
                    Print all rooms ({visualRoomsAuditData.length})
                  </span>
                </Button>
              </div>
            </div>
          </DialogHeader>

          {visualRoomsAuditData.length === 0 ? (
            <div className="py-12 text-center text-[14px] text-text-muted">
              No seat allocations yet. Click &quot;Auto-allocate&quot; or
              &quot;Add&quot; to assign students to rooms.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-background border border-border p-3 rounded-xl">
                <Select
                  value={previewRoomId || visualRoomsAuditData[0]?.roomId || ""}
                  onValueChange={setPreviewRoomId}
                >
                  <SelectTrigger
                    aria-label="Filter preview by room"
                    size="sm"
                    className="w-full sm:w-[240px] h-10 sm:h-9"
                  >
                    <SelectValue placeholder="Select room" />
                  </SelectTrigger>
                  <SelectContent>
                    {visualRoomsAuditData.map((r) => (
                      <SelectItem key={r.roomId} value={r.roomId}>
                        {r.roomName} ({r.totalSeated}/{r.capacity})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <label className="flex items-center gap-2 text-[13px] font-medium cursor-pointer select-none">
                  <Checkbox
                    checked={includeSignatureRoster}
                    onCheckedChange={(v) =>
                      setIncludeSignatureRoster(Boolean(v))
                    }
                  />
                  <span>Include page-2 signature roster</span>
                </label>
              </div>

              {(() => {
                const activeRoom = activePreviewRoom;
                if (!activeRoom) return null;
                const totalTables = Math.max(1, activeRoom.benches.length);
                const activeCols = resolveRoomColumns({
                  tables_count: totalTables,
                  columns_count: activeRoom.columnsCount,
                });
                const minRows = resolveRoomRows(totalTables, activeCols);
                const activeRows =
                  activeRoom.rowsCount && activeRoom.rowsCount >= minRows
                    ? Math.floor(activeRoom.rowsCount)
                    : minRows;
                const isSavingThisRoom =
                  savingRoomLayoutId === activeRoom.roomId;
                const isDraftCurrent = layoutDraft.roomId === activeRoom.roomId;
                const rowsValue = isDraftCurrent
                  ? layoutDraft.rows
                  : String(activeRows);
                const colsValue = isDraftCurrent
                  ? layoutDraft.cols
                  : String(activeCols);
                const tablesValue = isDraftCurrent
                  ? layoutDraft.tables
                  : String(totalTables);
                const capacityWarning =
                  totalTables * activeRoom.seatsPerTable <
                  activeRoom.totalSeated;

                const svgHtml =
                  visualViewMode === "isometric3d"
                    ? renderRoomIsometricSvg(activeRoom)
                    : renderRoomTopDownSvg(activeRoom);

                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <Label
                            htmlFor="layout-rows-input"
                            className="font-semibold text-text-secondary whitespace-nowrap"
                          >
                            Rows:
                          </Label>
                          <Input
                            id="layout-rows-input"
                            type="number"
                            min={1}
                            max={50}
                            value={rowsValue}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = parseInt(raw, 10);
                              if (!Number.isFinite(parsed) || parsed < 1) {
                                setLayoutDraft({
                                  roomId: activeRoom.roomId,
                                  rows: raw,
                                  cols: colsValue,
                                  tables: tablesValue,
                                });
                                return;
                              }
                              const clampedRows = Math.min(50, parsed);
                              let nextCols = activeCols;
                              if (clampedRows * nextCols < totalTables) {
                                nextCols = resolveColumnsForRows(
                                  totalTables,
                                  clampedRows,
                                  12
                                );
                              }
                              setLayoutDraft({
                                roomId: activeRoom.roomId,
                                rows: String(clampedRows),
                                cols: String(nextCols),
                                tables: String(totalTables),
                              });
                              handlePreviewRoomLayoutChange(activeRoom.roomId, {
                                rows_count: clampedRows,
                                columns_count: nextCols,
                              });
                            }}
                            className="h-9 w-20 text-center font-semibold border-border-strong tabular-nums"
                          />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Label
                            htmlFor="layout-cols-input"
                            className="font-semibold text-text-secondary whitespace-nowrap"
                          >
                            Columns:
                          </Label>
                          <Input
                            id="layout-cols-input"
                            type="number"
                            min={1}
                            max={12}
                            value={colsValue}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = parseInt(raw, 10);
                              if (!Number.isFinite(parsed) || parsed < 1) {
                                setLayoutDraft({
                                  roomId: activeRoom.roomId,
                                  rows: rowsValue,
                                  cols: raw,
                                  tables: tablesValue,
                                });
                                return;
                              }
                              const clampedCols = Math.min(12, parsed);
                              const nextRows = resolveRoomRows(
                                totalTables,
                                clampedCols
                              );
                              setLayoutDraft({
                                roomId: activeRoom.roomId,
                                rows: String(nextRows),
                                cols: String(clampedCols),
                                tables: String(totalTables),
                              });
                              handlePreviewRoomLayoutChange(activeRoom.roomId, {
                                columns_count: clampedCols,
                                rows_count: nextRows,
                              });
                            }}
                            className="h-9 w-20 text-center font-semibold border-border-strong tabular-nums"
                          />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Label
                            htmlFor="layout-tables-input"
                            className="font-semibold text-text-secondary whitespace-nowrap"
                          >
                            Tables:
                          </Label>
                          <Input
                            id="layout-tables-input"
                            type="number"
                            min={1}
                            max={200}
                            value={tablesValue}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = parseInt(raw, 10);
                              if (!Number.isFinite(parsed) || parsed < 1) {
                                setLayoutDraft({
                                  roomId: activeRoom.roomId,
                                  rows: rowsValue,
                                  cols: colsValue,
                                  tables: raw,
                                });
                                return;
                              }
                              const clampedTables = Math.min(200, parsed);
                              const nextRows = resolveRoomRows(
                                clampedTables,
                                activeCols
                              );
                              setLayoutDraft({
                                roomId: activeRoom.roomId,
                                rows: String(nextRows),
                                cols: String(activeCols),
                                tables: String(clampedTables),
                              });
                              handlePreviewRoomLayoutChange(activeRoom.roomId, {
                                tables_count: clampedTables,
                                capacity:
                                  clampedTables * activeRoom.seatsPerTable,
                                rows_count: nextRows,
                              });
                            }}
                            className="h-9 w-20 text-center font-semibold border-border-strong tabular-nums"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {capacityWarning && (
                          <Badge variant="warning">Capacity &lt; seated</Badge>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSavingThisRoom}
                          onClick={() =>
                            void handleSavePreviewRoomLayout(activeRoom)
                          }
                          className="h-9 px-3 border-border-strong gap-1.5"
                        >
                          <Save className="size-3.5" strokeWidth={1.75} />
                          <span>
                            {isSavingThisRoom ? "Saving..." : "Save layout"}
                          </span>
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {activeRoom.legend.map((item) => (
                        <Badge
                          key={item.classKey}
                          variant="outline"
                          className="gap-1.5 px-2.5 py-1 tabular-nums"
                        >
                          <span className="font-semibold">
                            {item.className} ({item.sectionName})
                          </span>
                          <span className="text-text-muted">
                            · {item.count} · Rolls {item.rollRange}
                          </span>
                        </Badge>
                      ))}
                    </div>

                    <div
                      className="rounded-2xl border border-border bg-card p-3 overflow-x-auto"
                      dangerouslySetInnerHTML={{ __html: svgHtml }}
                    />
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <HallAttendancePrintDialog
        open={isHallAttendanceDialogOpen}
        onOpenChange={(open) => {
          setIsHallAttendanceDialogOpen(open);
          if (!open) setHallAttendanceInitialRoomId(undefined);
        }}
        initialRoomId={hallAttendanceInitialRoomId}
        examName={
          exams.find((e) => e.id === selectedExam)?.name || "Examination"
        }
        shiftLabel={getShiftLabel(selectedShift)}
        schoolInfo={schoolInfo}
        rooms={rooms}
        classes={classes}
        sections={sections}
        subjects={subjects}
        students={students}
        allocations={allocations}
        activeSchedules={activeSchedules}
      />

      <SaveChangesBar
        show={
          hasUnsavedChanges &&
          !isManualDialogOpen &&
          !isVisualPreviewOpen &&
          !isHallAttendanceDialogOpen
        }
        saving={saving}
        label="Unsaved seat plan"
        onSave={() => void handleSave()}
        onReset={() => void fetchAllocations()}
        saveLabel="Save seat plan"
        resetLabel="Discard"
      />

      <ConfirmDialog
        open={confirmShiftDialog.open}
        onOpenChange={(open) =>
          setConfirmShiftDialog((prev) => ({ ...prev, open }))
        }
        title="Discard unsaved seat plan changes?"
        description="You have unsaved seat allocations in the current shift. Switching shifts now will discard those edits."
        confirmLabel="Discard and switch"
        variant="destructive"
        onConfirm={() => {
          const next = confirmShiftDialog.pendingShift;
          setConfirmShiftDialog({ open: false, pendingShift: "" });
          setHasUnsavedChanges(false);
          if (next) setSelectedShift(next);
        }}
      />
      <ConfirmDialog
        open={confirmAllShiftsOpen}
        onOpenChange={setConfirmAllShiftsOpen}
        title={`Auto-allocate & save all ${availableShifts.length} shifts?`}
        description="This will recalculate and overwrite existing seat allocations in every shift of this examination using the selected seating strategy."
        confirmLabel="Allocate all shifts"
        loading={allocatingAllShifts}
        onConfirm={() => {
          setConfirmAllShiftsOpen(false);
          void handleAutoAllocateAllShifts();
        }}
      />
    </div>
  );
}

"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Save, AlertTriangle, Plus, Trash2, Printer, Tag, FileText, ChevronDown, GraduationCap, Clock, Sparkles, Eye, Box, LayoutGrid, RotateCcw } from "lucide-react";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { escapeHtml } from "@/lib/utils";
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
    start_time: string;
    end_time: string;
}

type SchoolInfo = PrintSchoolInfo;

export function SeatPlanTab({ exams }: { exams: { id: string; name: string }[] }) {
    const [selectedExam, setSelectedExam] = useState<string>(() => exams[0]?.id || "");
    const [selectedShift, setSelectedShift] = useState<string>("");

    const [rooms, setRooms] = useState<RoomCapacity[]>([]);
    const [classes, setClasses] = useState<{ id: string; name: string; numeric_value?: number | null }[]>([]);
    const [sections, setSections] = useState<{ id: string; class_id: string; name: string }[]>([]);
    const [students, setStudents] = useState<{ id: string; class_id: string; section_id: string; roll?: string; name?: string }[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    const [schedules, setSchedules] = useState<ExamScheduleEntry[]>([]);
    
    const [allocations, setAllocations] = useState<SeatAllocationLocal[]>([]);
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Visual 2D/3D Seat Audit & Anti-Cheating Options
    const [seatingStrategy, setSeatingStrategy] = useState<SeatingStrategy>("interleave");
    const [visualViewMode, setVisualViewMode] = useState<SeatAuditViewMode>("isometric3d");
    const [includeSignatureRoster, setIncludeSignatureRoster] = useState<boolean>(false);
    const [isVisualPreviewOpen, setIsVisualPreviewOpen] = useState<boolean>(false);
    const [previewRoomId, setPreviewRoomId] = useState<string>("");
    const [savingRoomLayoutId, setSavingRoomLayoutId] = useState<string | null>(null);
    const [layoutDraft, setLayoutDraft] = useState<{
        roomId: string;
        rows: string;
        cols: string;
        tables: string;
    }>({ roomId: "", rows: "", cols: "", tables: "" });

    // States for Desk Slip Filter Dialog
    const [isPrintDeskStickersDialogOpen, setIsPrintDeskStickersDialogOpen] = useState(false);
    const [printClassFilter, setPrintClassFilter] = useState<string>("all");
    const [printSectionFilter, setPrintSectionFilter] = useState<string>("all");
    const [_printRoomFilter, _setPrintRoomFilter] = useState<string>("all");

    // States for manual seat allocation
    const [isManualDialogOpen, setIsManualDialogOpen] = useState(false);
    const [manualClassId, setManualClassId] = useState<string>("");
    const [manualSectionId, setManualSectionId] = useState<string>("");
    const [manualRoomId, setManualRoomId] = useState<string>("");
    const [manualStudentCount, setManualStudentCount] = useState<number>(0);

    // Custom demands state to allow specifying/editing student counts for auto seat planning
    const [customDemands, setCustomDemands] = useState<Record<string, number>>({});

    // All available classes for desk slips (sorted by numeric value)
    const deskSlipClasses = useMemo(() => {
        return [...classes].sort((a, b) => (a.numeric_value ?? 999) - (b.numeric_value ?? 999));
    }, [classes]);

    // All available sections for selected class or all sections
    const deskSlipSections = useMemo(() => {
        if (printClassFilter === "all") return sections;
        return sections.filter(s => s.class_id === printClassFilter);
    }, [sections, printClassFilter]);

    // Calculate matching slips count for dialog preview directly from students database
    const matchingDeskSlipsCount = useMemo(() => {
        return students.filter(s => {
            if (printClassFilter !== "all" && s.class_id !== printClassFilter) return false;
            if (printSectionFilter !== "all" && s.section_id !== printSectionFilter) return false;
            return true;
        }).length;
    }, [students, printClassFilter, printSectionFilter]);

    // Automatically calculate and prefill manual student count based on selection
    useEffect(() => {
        if (manualClassId && manualSectionId) {
            const total = students.filter(s => s.class_id === manualClassId && s.section_id === manualSectionId).length;
            const allocated = allocations
                .filter(a => a.class_id === manualClassId && a.section_id === manualSectionId)
                .reduce((sum, a) => sum + a.allocated_students, 0);
            setManualStudentCount(Math.max(0, total - allocated));
        } else {
            setManualStudentCount(0);
        }
    }, [manualClassId, manualSectionId, students, allocations]);

    const handleAddManualAllocation = () => {
        if (!selectedExam || !selectedShift) {
            toast.warning("Please select exam and shift first");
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

        const room = rooms.find(r => r.id === manualRoomId);
        if (!room) return;

        const otherAllocatedInRoom = allocations
            .filter(a => a.room_id === manualRoomId && !(a.class_id === manualClassId && a.section_id === manualSectionId))
            .reduce((sum, a) => sum + a.allocated_students, 0);
        
        if (otherAllocatedInRoom + manualStudentCount > room.capacity) {
            toast.warning(`Warning: Total allocations (${otherAllocatedInRoom + manualStudentCount}) exceed room capacity (${room.capacity})`);
        }

        setAllocations(prev => {
            const existingIdx = prev.findIndex(
                a => a.room_id === manualRoomId && a.class_id === manualClassId && a.section_id === manualSectionId
            );
            if (existingIdx > -1) {
                const next = [...prev];
                next[existingIdx] = {
                    ...next[existingIdx],
                    allocated_students: manualStudentCount
                };
                return next;
            } else {
                return [...prev, {
                    room_id: manualRoomId,
                    class_id: manualClassId,
                    section_id: manualSectionId,
                    allocated_students: manualStudentCount
                }];
            }
        });
        setHasUnsavedChanges(true);

        toast.success("Seat allocation added/updated");
        setIsManualDialogOpen(false);
        setManualClassId("");
        setManualSectionId("");
        setManualRoomId("");
        setManualStudentCount(0);
    };

    const handleUpdateAllocationCount = (roomId: string, classId: string, sectionId: string, count: number) => {
        if (count < 0) return;
        
        setAllocations(prev => {
            const idx = prev.findIndex(a => a.room_id === roomId && a.class_id === classId && a.section_id === sectionId);
            if (idx === -1) return prev;

            const next = [...prev];
            next[idx] = {
                ...next[idx],
                allocated_students: count
            };
            return next;
        });
        setHasUnsavedChanges(true);
    };

    const handleRemoveAllocation = (roomId: string, classId: string, sectionId: string) => {
        setAllocations(prev => prev.filter(
            a => !(a.room_id === roomId && a.class_id === classId && a.section_id === sectionId)
        ));
        setHasUnsavedChanges(true);
        toast.success("Allocation removed");
    };

    const supabase = useMemo(() => createClient(), []);

    const fetchBaseData = useCallback(async () => {
        setLoading(true);
        try {
            const [parsedRooms, classesRes, sectionsRes, studentsRes, cachedSchool] = await Promise.all([
                fetchRoomsWithLayout(supabase),
                supabase.from("classes").select("id, name, numeric_value").order("numeric_value", { ascending: true }),
                supabase.from("sections").select("id, class_id, name"),
                fetchAllPages((from, to) =>
                    supabase
                        .from("students")
                        .select("id, class_id, section_id, roll, name")
                        .order("id", { ascending: true })
                        .range(from, to)
                ),
                getCachedSchoolInfo(),
            ]);

            if (classesRes.error) throw classesRes.error;
            if (sectionsRes.error) throw sectionsRes.error;
            if (studentsRes.error) throw studentsRes.error;

            if (cachedSchool) {
                setSchoolInfo(cachedSchool as unknown as SchoolInfo);
            }

            let fetchedSections = sectionsRes.data || [];
            const classesWithNoSections = (classesRes.data || []).filter(
                (cls) => !fetchedSections.some((sec) => sec.class_id === cls.id)
            );

            if (classesWithNoSections.length > 0) {
                const inserts = classesWithNoSections.map((cls) => ({
                    class_id: cls.id,
                    name: "A"
                }));
                const { data: newSecs, error: insertErr } = await supabase
                    .from("sections")
                    .insert(inserts)
                    .select("id, class_id, name");
                
                if (!insertErr && newSecs) {
                    fetchedSections = [...fetchedSections, ...newSecs];
                }
            }

            setRooms(parsedRooms);
            setClasses(classesRes.data || []);
            setSections(fetchedSections);
            setStudents(studentsRes.data || []);
        } catch {
            toast.error("Failed to load base data for seat plan");
        } finally {
            setLoading(false);
        }
    }, [supabase]);

    useEffect(() => {
        fetchBaseData();
    }, [fetchBaseData]);

    const [examConfig, setExamConfig] = useState<{
        shifts?: Array<{ id: string; name: string; start_time: string; end_time: string; class_ids?: string[] }>;
        dates?: string[];
        instructions?: unknown[];
    } | null>(null);

    // Fetch schedules and config when exam selected
    useEffect(() => {
        if (!selectedExam) {
            setSchedules([]);
            setSelectedShift("");
            setExamConfig(null);
            return;
        }

        let isCancelled = false;

        const fetchSchedules = async () => {
            const { data, error } = await fetchAllPages((from, to) =>
                supabase
                    .from("exam_schedules")
                    .select("class_id, subject_id, start_time, end_time")
                    .eq("exam_id", selectedExam)
                    .order("id", { ascending: true })
                    .range(from, to)
            );
            if (error) {
                if (!isCancelled) {
                    toast.error("Failed to load exam schedules");
                }
                return;
            }
            if (!isCancelled) {
                setSchedules(data || []);
                setSelectedShift("");
            }
        };

        const fetchConfig = async () => {
            try {
                const res = await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`);
                const result = await res.json();
                if (!isCancelled && result.success && result.data) {
                    setExamConfig(result.data);
                    return;
                }
            } catch (err) {
                console.warn("[SeatPlanTab] Failed to fetch exam config from API:", err);
            }

            if (!isCancelled) {
                try {
                    const saved = localStorage.getItem(`exam_config_${selectedExam}`);
                    if (saved) setExamConfig(JSON.parse(saved));
                } catch (storageErr) {
                    console.warn("[SeatPlanTab] Failed to read exam config from localStorage:", storageErr);
                }
            }
        };

        fetchSchedules();
        fetchConfig();

        return () => {
            isCancelled = true;
        };
    }, [selectedExam, supabase]);

    // Derived Shifts
    const availableShifts = useMemo(() => {
        const shifts = schedules.map(s => `${s.start_time}||${s.end_time}`);
        // Sort the shifts chronologically
        return Array.from(new Set(shifts)).sort();
    }, [schedules]);

    // Auto-select first exam if available and none selected
    useEffect(() => {
        if (!selectedExam && exams.length > 0) {
            setSelectedExam(exams[0].id);
        }
    }, [exams, selectedExam]);

    // Auto-select first shift when shifts load
    useEffect(() => {
        if (availableShifts.length > 0 && (!selectedShift || !availableShifts.includes(selectedShift))) {
            setSelectedShift(availableShifts[0]);
        }
    }, [availableShifts, selectedShift]);

    const activeSchedules = useMemo(() => {
        if (!selectedShift) return [];
        const [start, end] = selectedShift.split("||");
        return schedules.filter(s => s.start_time === start && s.end_time === end);
    }, [schedules, selectedShift]);

    const fetchAllocations = useCallback(async () => {
        if (!selectedExam || !selectedShift) {
            setAllocations([]);
            return;
        }
        const [start, end] = selectedShift.split("||");
        try {
            const { data, error } = await fetchAllPages((from, to) =>
                supabase
                    .from("exam_seat_plans")
                    .select("id, class_id, section_id, room_id, allocated_students")
                    .eq("exam_id", selectedExam)
                    .eq("start_time", start)
                    .eq("end_time", end)
                    .order("id", { ascending: true })
                    .range(from, to)
            );
            if (error) throw error;
            setAllocations((data || []).map((d) => ({
                room_id: d.room_id,
                class_id: d.class_id,
                section_id: d.section_id,
                allocated_students: d.allocated_students
            })));
            setHasUnsavedChanges(false);
        } catch {
            toast.error("Failed to load existing seat allocations");
        }
    }, [selectedExam, selectedShift, supabase]);

    useEffect(() => {
        fetchAllocations();
    }, [fetchAllocations]);

    const unconfiguredRooms = useMemo(() => rooms.filter(r => r.tables_count === 0 && r.capacity === 0), [rooms]);

    const activeClassIds = useMemo(() => {
        return new Set(activeSchedules.map(s => s.class_id));
    }, [activeSchedules]);

    // Read shift configuration from examConfig (database API) with localStorage fallback
    const shiftClassIds = useMemo(() => {
        if (!selectedExam || !selectedShift) return new Set<string>();
        const [start, end] = selectedShift.split("||");
        const normTime = (t: string) => (t || "").substring(0, 5); // Normalise to HH:MM format

        // 1. Check in loaded examConfig from DB
        if (examConfig?.shifts) {
            const currentConfigShift = examConfig.shifts.find((s) => {
                return normTime(s.start_time) === normTime(start) && normTime(s.end_time) === normTime(end);
            });
            if (currentConfigShift?.class_ids && currentConfigShift.class_ids.length > 0) {
                return new Set<string>(currentConfigShift.class_ids);
            }
        }

        // 2. Fallback to localStorage
        try {
            const saved = localStorage.getItem(`exam_config_${selectedExam}`);
            if (saved) {
                const config = JSON.parse(saved);
                const currentConfigShift = (config.shifts || []).find((s: { start_time: string; end_time: string; class_ids?: string[] }) => {
                    return normTime(s.start_time) === normTime(start) && normTime(s.end_time) === normTime(end);
                });
                if (currentConfigShift?.class_ids && currentConfigShift.class_ids.length > 0) {
                    return new Set<string>(currentConfigShift.class_ids);
                }
            }
        } catch (err) {
            console.error("Error reading shift config from localStorage", err);
        }
        return new Set<string>();
    }, [selectedExam, selectedShift, examConfig]);

    // Use shifts config class list if present, otherwise fallback to database schedules
    const allowedClassIds = useMemo(() => {
        if (shiftClassIds.size > 0) return shiftClassIds;
        return activeClassIds;
    }, [shiftClassIds, activeClassIds]);

    // Generate demands list containing only classes & sections in this shift, sorted by class numeric_value
    const classDemands = useMemo(() => {
        const list: { class_id: string; section_id: string; class_name: string; section_name: string; db_count: number; numeric_value: number }[] = [];
        
        sections.forEach(sec => {
            if (allowedClassIds.has(sec.class_id)) {
                const cls = classes.find(c => c.id === sec.class_id);
                if (cls) {
                    const dbCount = students.filter(s => s.class_id === sec.class_id && s.section_id === sec.id).length;
                    list.push({
                        class_id: sec.class_id,
                        section_id: sec.id,
                        class_name: cls.name,
                        section_name: sec.name,
                        db_count: dbCount,
                        numeric_value: cls.numeric_value ?? 999
                    });
                }
            }
        });
        
        return list.sort((a, b) => {
            const classCompare = (a.numeric_value ?? 0) - (b.numeric_value ?? 0);
            if (classCompare !== 0) return classCompare;
            return a.section_name.localeCompare(b.section_name, undefined, { numeric: true });
        });
    }, [classes, sections, students, allowedClassIds]);

    // Populate custom demands: prefill database counts for the visible classes
    useEffect(() => {
        const initialDemands: Record<string, number> = {};
        classDemands.forEach(d => {
            const key = `${d.class_id}||${d.section_id}`;
            initialDemands[key] = d.db_count;
        });
        setCustomDemands(initialDemands);
    }, [classDemands]);

    const handleUpdateCustomDemand = (classId: string, sectionId: string, count: number) => {
        const key = `${classId}||${sectionId}`;
        setCustomDemands(prev => ({
            ...prev,
            [key]: Math.max(0, count)
        }));
    };

    const handleSave = useCallback(async () => {
        if (!selectedExam || !selectedShift) return;
        setSaving(true);
        const [start_time, end_time] = selectedShift.split("||");
        try {
            const { error: deleteErr } = await supabase.from("exam_seat_plans").delete()
                .eq("exam_id", selectedExam)
                .eq("start_time", start_time)
                .eq("end_time", end_time);
            if (deleteErr) throw deleteErr;
            
            const inserts = allocations
                .filter(a => a.allocated_students > 0)
                .map(a => ({
                    exam_id: selectedExam,
                    start_time,
                    end_time,
                    room_id: a.room_id,
                    class_id: a.class_id,
                    section_id: a.section_id,
                    allocated_students: a.allocated_students
                }));

            if (inserts.length > 0) {
                const { error } = await supabase.from("exam_seat_plans").insert(inserts);
                if (error) throw error;
            }
            
            setHasUnsavedChanges(false);
            toast.success("Seat plan saved successfully");
            fetchAllocations();
        } catch {
            toast.error("Failed to save seat plan");
        } finally {
            setSaving(false);
        }
    }, [selectedExam, selectedShift, allocations, supabase, fetchAllocations]);

    // Ctrl+S shortcut & unsaved changes browser unload guard
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                if (selectedShift && !saving && allocations.length > 0) {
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
            toast.error("No rooms with positive seating capacity are configured.");
            return;
        }
        const demands = classDemands
            .map((d) => ({
                class_id: d.class_id,
                section_id: d.section_id,
                student_count: customDemands[`${d.class_id}||${d.section_id}`] ?? d.db_count,
            }))
            .filter((d) => d.student_count > 0);

        if (demands.length === 0) {
            toast.warning("No student demands found for this shift.");
            return;
        }

        const generated = autoAllocateAntiCheating(demands, activeRooms, seatingStrategy);
        setAllocations(generated);
        setHasUnsavedChanges(true);
        const totalPlaced = generated.reduce((sum, a) => sum + a.allocated_students, 0);
        const totalRequested = demands.reduce((sum, d) => sum + d.student_count, 0);
        if (totalPlaced < totalRequested) {
            toast.warning(`Allocated ${totalPlaced} of ${totalRequested} students (${totalRequested - totalPlaced} exceed total room capacity).`);
        } else {
            toast.success(
                `Auto-allocated ${totalPlaced} students across rooms (${seatingStrategy === "interleave" ? "Anti-Cheating Interleaved" : "Sequential"}). Remember to save!`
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
        const util = new Map<string, { used: number; sections: { name: string; count: number; class_id: string; section_id: string }[] }>();
        allocations.forEach(a => {
            const current = util.get(a.room_id) || { used: 0, sections: [] };
            current.used += a.allocated_students;
            
            const cls = classes.find(c => c.id === a.class_id);
            const sec = sections.find(s => s.id === a.section_id);

            if (cls && sec) {
                current.sections.push({
                    name: `${cls.name} - ${sec.name}`,
                    count: a.allocated_students,
                    class_id: a.class_id,
                    section_id: a.section_id
                });
            }
            util.set(a.room_id, current);
        });
        return util;
    }, [allocations, classes, sections]);

    const unallocatedDemands = useMemo(() => {
        const demands = new Map<string, number>();
        
        Object.entries(customDemands).forEach(([key, count]) => {
            demands.set(key, count);
        });

        allocations.forEach(a => {
            const key = `${a.class_id}||${a.section_id}`;
            demands.set(key, (demands.get(key) || 0) - a.allocated_students);
        });

        const unallocated: { name: string; count: number }[] = [];
        demands.forEach((count, key) => {
            if (count > 0) {
                const [class_id, section_id] = key.split("||");
                const cls = classes.find(c => c.id === class_id);
                const sec = sections.find(s => s.id === section_id);
                if (cls && sec) {
                    unallocated.push({
                        name: `${cls.name} - ${sec.name}`,
                        count
                    });
                }
            }
        });
        return unallocated;
    }, [customDemands, allocations, classes, sections]);

    const sectionTotalStudents = useMemo(() => {
        if (!manualClassId || !manualSectionId) return 0;
        return students.filter(s => s.class_id === manualClassId && s.section_id === manualSectionId).length;
    }, [students, manualClassId, manualSectionId]);

    const sectionAllocatedStudents = useMemo(() => {
        if (!manualClassId || !manualSectionId) return 0;
        return allocations
            .filter(a => a.class_id === manualClassId && a.section_id === manualSectionId)
            .reduce((sum, a) => sum + a.allocated_students, 0);
    }, [allocations, manualClassId, manualSectionId]);

    const sectionRemainingStudents = Math.max(0, sectionTotalStudents - sectionAllocatedStudents);

    const selectedRoom = rooms.find(r => r.id === manualRoomId);
    const roomCapacity = selectedRoom ? selectedRoom.capacity : 0;
    const roomAllocated = allocations
        .filter(a => a.room_id === manualRoomId)
        .reduce((sum, a) => sum + a.allocated_students, 0);
    const roomRemainingCapacity = Math.max(0, roomCapacity - roomAllocated);

    // Calculate roll ranges per room allocation
    const calculateAllocatedRanges = useCallback(() => {
        const offsetMap = new Map<string, number>();
        const resultMap = new Map<string, { rollRange: string; count: number; startRoll: string; endRoll: string }>();

        allocations.forEach(alloc => {
            if (alloc.allocated_students <= 0) return;
            const key = `${alloc.class_id}||${alloc.section_id}`;
            const secStudents = students
                .filter(s => s.class_id === alloc.class_id && s.section_id === alloc.section_id)
                .sort((a, b) => {
                    const rA = parseInt(a.roll || "0", 10);
                    const rB = parseInt(b.roll || "0", 10);
                    if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0) return rA - rB;
                    return (a.roll || "").localeCompare(b.roll || "", undefined, { numeric: true });
                });

            const offset = offsetMap.get(key) || 0;
            const count = alloc.allocated_students;
            const startIndex = offset;
            const endIndex = offset + count - 1;
            offsetMap.set(key, offset + count);

            let startRoll = "";
            let endRoll = "";

            if (secStudents.length > 0) {
                startRoll = startIndex < secStudents.length ? (secStudents[startIndex].roll || `Roll ${startIndex + 1}`) : `Roll ${startIndex + 1}`;
                endRoll = endIndex < secStudents.length ? (secStudents[endIndex].roll || `Roll ${endIndex + 1}`) : `Roll ${startIndex + count}`;
            } else {
                startRoll = `Roll ${startIndex + 1}`;
                endRoll = `Roll ${startIndex + count}`;
            }

            const rollRange = startRoll === endRoll ? startRoll : `${startRoll} – ${endRoll}`;
            resultMap.set(`${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`, {
                rollRange,
                count,
                startRoll,
                endRoll
            });
        });

        return resultMap;
    }, [allocations, students]);

    // Helper to get shift name + time label
    const getShiftLabel = useCallback((shiftStr: string) => {
        if (!shiftStr) return "";
        const [startTime, endTime] = shiftStr.split("||");
        const formatTime = (t: string) => {
            try {
                const [h, m] = t.split(":").map(Number);
                const ampm = h >= 12 ? "PM" : "AM";
                const h12 = h % 12 || 12;
                return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
            } catch { return t; }
        };
        const timeText = startTime && endTime ? `${formatTime(startTime)} – ${formatTime(endTime)}` : "";
        
        let shiftName = "";
        const normTime = (t: string) => (t || "").substring(0, 5);

        if (examConfig?.shifts) {
            const found = examConfig.shifts.find((s) => 
                normTime(s.start_time) === normTime(startTime) && normTime(s.end_time) === normTime(endTime)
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
                        shifts?: Array<{ name?: string; start_time?: string; end_time?: string }>;
                    };
                    const found = (config.shifts || []).find((s) =>
                        normTime(s.start_time || "") === normTime(startTime) &&
                        normTime(s.end_time || "") === normTime(endTime)
                    );
                    if (found?.name) {
                        shiftName = found.name;
                    }
                }
            } catch (storageErr) {
                console.warn("[SeatPlanTab] Failed to parse localStorage shift label:", storageErr);
            }
        }

        // Clean any existing time portion in parentheses from shiftName, e.g. "Shift 1 (8:00 AM - 10:00 AM)" -> "Shift 1"
        const cleanName = shiftName ? shiftName.replace(/\s*\([\d:APMapm\s\-–—to]+\)\s*$/i, "").trim() : "";

        if (cleanName && timeText) {
            return `${cleanName} (${timeText})`;
        }
        return cleanName || shiftName || timeText;
    }, [selectedExam, examConfig]);

    // Print Handler 1: Door Notice Cards
    const handlePrintDoorNoticeCards = () => {
        if (allocations.length === 0) {
            toast.warning("No seat allocations found to print Door Notice Cards.");
            return;
        }

        const currentExam = exams.find(e => e.id === selectedExam);
        const examName = currentExam ? currentExam.name : "EXAMINATION";
        const shiftText = getShiftLabel(selectedShift);
        const rangesMap = calculateAllocatedRanges();

        const roomsMap = new Map<string, { room: RoomCapacity; items: { className: string; sectionName: string; count: number; rollRange: string }[] }>();

        allocations.forEach(alloc => {
            if (alloc.allocated_students <= 0) return;
            const room = rooms.find(r => r.id === alloc.room_id);
            const cls = classes.find(c => c.id === alloc.class_id);
            const sec = sections.find(s => s.id === alloc.section_id);
            if (!room || !cls || !sec) return;

            const info = rangesMap.get(`${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`);
            const current = roomsMap.get(room.id) || { room, items: [] };
            current.items.push({
                className: cls.name,
                sectionName: sec.name,
                count: alloc.allocated_students,
                rollRange: info?.rollRange || `Total: ${alloc.allocated_students}`
            });
            roomsMap.set(room.id, current);
        });

        const cardsHtml = Array.from(roomsMap.values()).map(({ room, items }, idx, arr) => {
            const totalInRoom = items.reduce((sum, i) => sum + i.count, 0);
            const headerHtml = renderCompactHeader(schoolInfo, { centered: true, showGovLine: false });
            const sigHtml = renderSignatureBlocks([
                { title: "Invigilator / Hall Supervisor" },
                { title: "Exam Controller / Head Teacher" }
            ]);

            return `
                <div class="pd-page pd-door-card-page" style="page-break-after: ${idx < arr.length - 1 ? 'always' : 'auto'}; break-after: ${idx < arr.length - 1 ? 'page' : 'auto'}; min-height: 175mm; display: flex; flex-direction: column; justify-content: space-between;">
                    <div>
                        ${headerHtml}
                        <div class="pd-meta-row" style="margin-top: 6px; margin-bottom: 12px; font-size: 15pt;">
                            <div><strong style="color: var(--p-ink-2);">EXAMINATION:</strong> <span style="color: var(--p-ink);">${escapeHtml(examName)}</span></div>
                            <div><strong style="color: var(--p-ink-2);">SHIFT / TIMING:</strong> <span style="color: var(--p-ink);">${escapeHtml(shiftText)}</span></div>
                        </div>

                        <div style="text-align: center; margin: 12px 0 18px 0; border-top: 1.5pt solid var(--p-accent); border-bottom: 0.75pt solid var(--p-hair); padding: 14px 20px; background: transparent;">
                            <div class="pd-section-title" style="font-size: 12pt; letter-spacing: 2.5px; text-transform: uppercase; color: var(--p-accent); margin-bottom: 4px;">EXAM HALL DOOR NOTICE</div>
                            <div class="pd-door-room-number" data-heading="true" style="font-size: 46pt; font-weight: 700; line-height: 1.1; font-family: var(--p-font-sans); letter-spacing: 0.5px; color: var(--p-ink);">${escapeHtml(room.name)}</div>
                            <div style="font-size: 11.5pt; color: var(--p-ink-2); margin-top: 6px;">Total Capacity: ${room.capacity} Candidates &nbsp;|&nbsp; Seated Candidates: <strong>${totalInRoom}</strong></div>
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
                                ${items.map(item => `
                                    <tr>
                                        <td style="font-size: 12.5pt; padding: 2.8mm 3.5mm;">${escapeHtml(item.className)}</td>
                                        <td style="font-size: 12.5pt; padding: 2.8mm 3.5mm;">${escapeHtml(item.sectionName.replace(/^Section\s+/i, ''))}</td>
                                        <td style="text-align: center; font-size: 13.5pt; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; padding: 2.8mm 3.5mm;">${item.count}</td>
                                        <td style="text-align: right; font-size: 13.5pt; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; color: var(--p-accent); padding: 2.8mm 3.5mm;">${escapeHtml(item.rollRange)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div style="margin-top: auto; padding-top: 12px;">
                        ${sigHtml}
                    </div>
                </div>
            `;
        }).join('');

        const fullHtml = wrapInPrintHtml({
            title: `Door Notice Cards - ${examName}`,
            orientation: "landscape",
            theme: "minimal",
            minimalVariant: "landscape",
            school: schoolInfo,
            body: cardsHtml,
            extraCss: `
                .pd-door-card-page .pd-header-compact {
                    text-align: center !important;
                    padding-bottom: 2.5mm;
                    margin-bottom: 3.5mm;
                }
                .pd-door-card-page .pd-meta-row,
                .pd-door-card-page .pd-meta-row * {
                    font-size: 15pt !important;
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 150 !important;
                    color: var(--p-ink) !important;
                }
                .pd-door-card-page .pd-meta-row strong {
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 120 !important;
                    color: var(--p-ink-2) !important;
                }
                .pd-door-card-page .pd-meta-row span {
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 200 !important;
                    color: var(--p-ink) !important;
                }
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
            `
        });
        printHtml(fullHtml);
    };

    // Print Handler 2: Desk Stickers / Slips
    const handlePrintDeskStickers = (
        filterClassId: string = "all",
        filterSectionId: string = "all"
    ) => {
        const targetStudents = students.filter(s => {
            if (filterClassId !== "all" && s.class_id !== filterClassId) return false;
            if (filterSectionId !== "all" && s.section_id !== filterSectionId) return false;
            return true;
        });

        if (targetStudents.length === 0) {
            toast.warning("No students found for the selected Class & Section.");
            return;
        }

        // Sort students by Class, Section, and Roll
        targetStudents.sort((a, b) => {
            const clsA = classes.find(c => c.id === a.class_id);
            const clsB = classes.find(c => c.id === b.class_id);
            const clsComp = (clsA?.numeric_value ?? 999) - (clsB?.numeric_value ?? 999);
            if (clsComp !== 0) return clsComp;

            const secA = sections.find(s => s.id === a.section_id);
            const secB = sections.find(s => s.id === b.section_id);
            const secComp = (secA?.name || "").localeCompare(secB?.name || "");
            if (secComp !== 0) return secComp;

            const rA = parseInt(a.roll || "0", 10);
            const rB = parseInt(b.roll || "0", 10);
            if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0) return rA - rB;
            return (a.roll || "").localeCompare(b.roll || "", undefined, { numeric: true });
        });

        const currentExam = exams.find(e => e.id === selectedExam);
        const cleanedExamName = (currentExam?.name || "Examination").trim();
        const slipYear = String(schoolInfo?.current_academic_year || new Date().getFullYear()).trim();
        const hasYearInExamName = Boolean(slipYear && cleanedExamName.includes(slipYear));
        const examHeading = hasYearInExamName
            ? cleanedExamName
            : [cleanedExamName, slipYear].filter(Boolean).join(" ");
        const sName = schoolInfo?.name || "SCHOOL / COLLEGE NAME";

        interface DeskSlip {
            className: string;
            sectionName: string;
            studentRoll: string;
            studentName: string;
        }

        const deskSlips: DeskSlip[] = targetStudents.map(stud => {
            const cls = classes.find(c => c.id === stud.class_id);
            const sec = sections.find(s => s.id === stud.section_id);
            return {
                className: cls?.name || "",
                sectionName: sec?.name || "",
                studentRoll: stud.roll || "—",
                studentName: stud.name || ""
            };
        });

        let pagesHtml = '';
        for (let i = 0; i < deskSlips.length; i += 8) {
            const pageSlips = deskSlips.slice(i, i + 8);
            const slipsInPageHtml = pageSlips.map(slip => `
                <div class="pd-desk-slip pd-minimal-card" style="border-radius: 3px; padding: 4.5mm 6mm; display: flex; flex-direction: column; justify-content: space-between; height: 64mm; box-sizing: border-box; overflow: hidden;">
                    ${renderMinimalGeometricPatternSvg({ variant: "card", local: true })}
                    <div class="pd-doc-content" style="display: flex; flex-direction: column; justify-content: space-between; height: 100%;">
                    <div style="border-bottom: 0.75pt solid var(--p-hair); padding-bottom: 2mm; text-align: center;">
                        <div class="pd-desk-slip-school" data-heading="true" style="font-family: var(--p-font-sans); font-size: 14pt; font-weight: 700; color: var(--p-ink); line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(sName)}</div>
                        <div class="pd-desk-slip-exam" style="font-size: 10pt; font-weight: 700; text-transform: none; letter-spacing: 0.3px; color: var(--p-accent); margin-top: 1.5mm;">${escapeHtml(examHeading)}</div>
                    </div>
                    <div style="margin-top: 3.5mm; line-height: 1.4; display: flex; flex-direction: column; justify-content: space-around; flex: 1;">
                        <div style="font-size: 12.5pt; font-weight: 700; color: var(--p-ink); line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                            <span class="pd-desk-slip-label" style="font-size: 10.5pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 6px;">NAME:</span>
                            <span class="pd-desk-slip-value" style="font-weight: 700; font-size: 12.5pt; color: var(--p-ink);">${escapeHtml(slip.studentName || "—")}</span>
                        </div>
                        <div style="display: grid; grid-template-columns: 1fr auto 1fr; align-items: baseline; width: 100%; margin-top: 2.5mm;">
                            <div style="justify-self: start; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                <span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">CLASS:</span>
                                <strong class="pd-desk-slip-value" style="font-size: 13pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(slip.className)}</strong>
                            </div>
                            <div style="justify-self: center; text-align: center; white-space: nowrap; padding: 0 4px;">
                                ${slip.sectionName ? `
                                    <span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">SEC:</span>
                                    <strong class="pd-desk-slip-value" style="font-size: 13pt; font-weight: 700; color: var(--p-ink);">${escapeHtml(slip.sectionName.replace(/^Section\s+/i, ''))}</strong>
                                ` : ''}
                            </div>
                            <div style="justify-self: end; text-align: right; white-space: nowrap;">
                                <span class="pd-desk-slip-label" style="font-size: 11pt; font-weight: 660; text-transform: uppercase; letter-spacing: 0.04em; color: var(--p-ink-2); margin-right: 4px;">ROLL:</span>
                                <strong class="pd-desk-slip-value" style="font-size: 14pt; font-weight: 700; color: var(--p-accent); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${escapeHtml(slip.studentRoll)}</strong>
                            </div>
                        </div>
                    </div>
                    </div>
                </div>
            `).join('');

            const scissorSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`;

            const isLastPage = i + 8 >= deskSlips.length;
            pagesHtml += `
                <div class="pd-desk-page" style="position: relative; page-break-after: ${isLastPage ? 'auto' : 'always'}; break-after: ${isLastPage ? 'auto' : 'page'}; height: 272mm; max-height: 272mm; overflow: hidden; box-sizing: border-box;">
                    <!-- Vertical cut line down center between columns -->
                    <div class="center-cut-line" style="position: absolute; top: 0; bottom: 0; left: 50%; border-left: 0.75pt dashed #CBD5E1; pointer-events: none; z-index: 10;">
                        <span style="position: absolute; top: 2px; left: -6px; background: #ffffff; padding: 2px 0; transform: rotate(90deg);">${scissorSvg}</span>
                    </div>

                    <!-- Horizontal cut lines between rows -->
                    <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 66.5mm; border-top: 0.75pt dashed #CBD5E1; pointer-events: none; z-index: 10;">
                        <span style="position: absolute; left: 2px; top: -6px; background: #ffffff; padding: 0 2px;">${scissorSvg}</span>
                    </div>
                    <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 135.5mm; border-top: 0.75pt dashed #CBD5E1; pointer-events: none; z-index: 10;">
                        <span style="position: absolute; left: 2px; top: -6px; background: #ffffff; padding: 0 2px;">${scissorSvg}</span>
                    </div>
                    <div class="row-cut-line" style="position: absolute; left: 0; right: 0; top: 204.5mm; border-top: 0.75pt dashed #CBD5E1; pointer-events: none; z-index: 10;">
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
                @page {
                    size: A4 portrait;
                    margin: 8mm 10mm;
                }
                body {
                    margin: 0 !important;
                    padding: 0 !important;
                    background: #ffffff !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }
                .pd-page {
                    padding: 0 !important;
                    margin: 0 !important;
                    max-width: 100% !important;
                    width: 100% !important;
                }
                .pd-desk-page {
                    page-break-inside: avoid !important;
                    break-inside: avoid !important;
                }
                .pd-desk-slip .pd-desk-slip-school {
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 200 !important;
                }
                .pd-desk-slip .pd-desk-slip-exam {
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 120 !important;
                    text-transform: none !important;
                }
                .pd-desk-slip .pd-desk-slip-label {
                    font-weight: 660 !important;
                    font-variation-settings: "GRAD" 80 !important;
                }
                .pd-desk-slip .pd-desk-slip-value {
                    font-weight: 700 !important;
                    font-variation-settings: "GRAD" 180 !important;
                }
            `
        });
        printHtml(fullHtml);
    };

    // Print Handler 3: Master Seat Plan Sheet
    const handlePrintMasterSeatPlan = () => {
        if (allocations.length === 0) {
            toast.warning("No seat allocations found to print Master Sheet.");
            return;
        }

        const currentExam = exams.find(e => e.id === selectedExam);
        const examName = currentExam ? currentExam.name : "EXAMINATION";
        const shiftText = getShiftLabel(selectedShift);
        const rangesMap = calculateAllocatedRanges();

        let totalAllocated = 0;
        let totalCapacity = 0;

        const roomsMap = new Map<string, { room: RoomCapacity; items: { className: string; sectionName: string; count: number; rollRange: string }[] }>();

        allocations.forEach(alloc => {
            if (alloc.allocated_students <= 0) return;
            const room = rooms.find(r => r.id === alloc.room_id);
            const cls = classes.find(c => c.id === alloc.class_id);
            const sec = sections.find(s => s.id === alloc.section_id);
            if (!room || !cls || !sec) return;

            totalAllocated += alloc.allocated_students;
            const info = rangesMap.get(`${alloc.room_id}||${alloc.class_id}||${alloc.section_id}`);
            const current = roomsMap.get(room.id) || { room, items: [] };
            current.items.push({
                className: cls.name,
                sectionName: sec.name,
                count: alloc.allocated_students,
                rollRange: info?.rollRange || `Total: ${alloc.allocated_students}`
            });
            roomsMap.set(room.id, current);
        });

        Array.from(roomsMap.values()).forEach(({ room }) => {
            totalCapacity += (room.capacity || 0);
        });

        const rowsHtml = Array.from(roomsMap.values()).map(({ room, items }) => {
            const roomTotal = items.reduce((sum, i) => sum + i.count, 0);
            const classesSummary = items.map(i => `${escapeHtml(i.className)} (${escapeHtml(i.sectionName.replace(/^Section\s+/i, ''))})`).join(", ");
            const rollRangesSummary = items.map(i => `<span>${escapeHtml(i.className)} (${escapeHtml(i.sectionName.replace(/^Section\s+/i, ''))}):</span> <span style="font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; color: var(--p-accent);">${escapeHtml(i.rollRange)}</span>`).join("<br/>");

            return `
                <tr>
                    <td style="color: var(--p-ink);">${escapeHtml(room.name)}</td>
                    <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${room.capacity}</td>
                    <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${roomTotal}</td>
                    <td>${classesSummary}</td>
                    <td style="font-size: 8.5pt; line-height: 1.4;">${rollRangesSummary}</td>
                </tr>
            `;
        }).join('');

        const headerHtml = renderCompactHeader(schoolInfo);
        const titleHtml = renderDocTitle("MASTER EXAM SEAT PLAN SHEET", `${examName} • ${shiftText}`);
        const sigHtml = renderSignatureBlocks([
            { title: "Exam Committee Member" },
            { title: "Exam Controller" },
            { title: "Head Teacher / Principal" }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `SEATPLAN-${selectedExam.substring(0, 8).toUpperCase()}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row" style="margin-bottom: 12px;">
                    <div><strong>TOTAL ROOMS:</strong> ${roomsMap.size}</div>
                    <div><strong>TOTAL CAPACITY:</strong> ${totalCapacity}</div>
                    <div><strong>TOTAL CANDIDATES:</strong> ${totalAllocated}</div>
                </div>

                <div style="text-align: center; margin-bottom: 14px;">
                    <span style="display: inline-block; padding: 3px 14px; border-bottom: 0.5pt solid var(--p-hair); font-size: 8.5pt; text-transform: uppercase; letter-spacing: 1px; color: var(--p-ink-2); background: transparent;">
                        ▲ Teacher's Desk / Front Direction Indicator ▲
                    </span>
                </div>

                <table class="pd-table" style="margin-bottom: 16px;">
                    <thead>
                        <tr>
                            <th style="width: 18%;">Room / Hall Name</th>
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
                            <td>TOTAL SUMMARY</td>
                            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalCapacity}</td>
                            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalAllocated}</td>
                            <td colspan="2" style="font-size: 8.5pt; color: var(--p-ink-2);">
                                Total ${roomsMap.size} examination hall(s) configured for ${escapeHtml(examName)}.
                            </td>
                        </tr>
                    </tfoot>
                </table>

                <div style="margin-top: 30px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 16px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Master Seat Plan - ${examName}`,
            orientation: "landscape",
            theme: "minimal",
            minimalVariant: "landscape",
            school: schoolInfo,
            body: bodyHtml
        });
        printHtml(fullHtml);
    };

    // Build Visual 2D/3D Room Audit Data (used by both live Preview Dialog & Print Sheet)
    const visualRoomsAuditData = useMemo<VisualRoomAuditData[]>(() => {
        if (allocations.length === 0) return [];

        const roomAllocMap = new Map<string, { classId: string; sectionId: string; count: number }[]>();
        allocations.forEach((alloc) => {
            if (alloc.allocated_students <= 0) return;
            const list = roomAllocMap.get(alloc.room_id) || [];
            list.push({ classId: alloc.class_id, sectionId: alloc.section_id, count: alloc.allocated_students });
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
                    .filter((s) => s.class_id === alloc.classId && s.section_id === alloc.sectionId)
                    .sort((a, b) => {
                        const rA = parseInt(a.roll || "0", 10);
                        const rB = parseInt(b.roll || "0", 10);
                        if (!isNaN(rA) && !isNaN(rB) && rA !== 0 && rB !== 0) return rA - rB;
                        return (a.roll || "").localeCompare(b.roll || "", undefined, { numeric: true });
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

            const benches = assignStudentsToBenches(room, candidates, seatingStrategy);
            const totalBenches =
                room.tables_count > 0
                    ? room.tables_count
                    : Math.max(1, Math.ceil(candidates.length / Math.max(1, room.seats_per_table || 2)));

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

    // Ensure previewRoomId tracks an existing allocated room
    useEffect(() => {
        if (visualRoomsAuditData.length > 0 && (!previewRoomId || !visualRoomsAuditData.some((r) => r.roomId === previewRoomId))) {
            setPreviewRoomId(visualRoomsAuditData[0].roomId);
        }
    }, [visualRoomsAuditData, previewRoomId]);

    // Keep numeric draft inputs synced when switching active preview room
    const activePreviewRoom = useMemo(
        () => visualRoomsAuditData.find((r) => r.roomId === previewRoomId) || visualRoomsAuditData[0] || null,
        [visualRoomsAuditData, previewRoomId]
    );

    useEffect(() => {
        if (!activePreviewRoom) return;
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
    }, [activePreviewRoom]);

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
                `Saved ${room.roomName} layout (${rows} Rows × ${cols} Cols, ${totalTables} Tables)`
            );
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to save room layout");
        } finally {
            setSavingRoomLayoutId(null);
        }
    };

    // Print Handler 4: Visual 2D / 3D Student Seat Audit & Verification Sheet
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

        const fullHtml = generateVisualSeatAuditHtml(visualRoomsAuditData, schoolInfo, {
            examName,
            examId: selectedExam,
            shiftLabel: shiftText,
            academicYear: schoolInfo?.current_academic_year || String(new Date().getFullYear()),
            viewMode: overrideMode ?? visualViewMode,
            seatingStrategy,
            includeSignatureRoster: overrideRoster ?? includeSignatureRoster,
        });
        printHtml(fullHtml);
    };

    return (
        <div className="space-y-4 w-full max-w-full min-w-0">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 bg-card p-4 rounded-xl border border-border shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-wrap">
                    <div className="grid gap-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                            <GraduationCap className="h-3.5 w-3.5 text-primary" /> Exam Term
                        </Label>
                        <Select value={selectedExam} onValueChange={setSelectedExam}>
                            <SelectTrigger className="w-full sm:w-[220px] h-10 border border-input bg-background hover:bg-accent/40 text-foreground text-sm font-medium rounded-xl shadow-xs transition-colors focus:ring-2 focus:ring-primary/20">
                                <SelectValue placeholder="Select Exam" />
                            </SelectTrigger>
                            <SelectContent>
                                {exams.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="grid gap-1.5">
                        <Label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-primary" /> Exam Shift
                        </Label>
                        <Select value={selectedShift} onValueChange={setSelectedShift} disabled={!selectedExam || availableShifts.length === 0}>
                            <SelectTrigger className="w-full sm:w-[280px] h-10 border border-input bg-background hover:bg-accent/40 text-foreground text-sm font-medium rounded-xl shadow-xs transition-colors focus:ring-2 focus:ring-primary/20">
                                <SelectValue placeholder={!selectedExam ? "Select exam first" : availableShifts.length === 0 ? "No shifts found" : "Select Shift"} />
                            </SelectTrigger>
                            <SelectContent>
                                {availableShifts.map((s, idx) => {
                                    const label = getShiftLabel(s) || `Shift ${idx + 1}`;
                                    return <SelectItem key={s} value={s}>{label}</SelectItem>;
                                })}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:ml-auto">
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button variant="outline" disabled={students.length === 0} className="w-full sm:w-auto h-10 rounded-xl border-border text-foreground bg-background hover:bg-muted shadow-xs transition-all duration-200" >
                                <Printer className="mr-2 h-4 w-4" /> Print Reports <ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-60" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-64">
                            <DropdownMenuItem onClick={handlePrintDoorNoticeCards} className="rounded-lg cursor-pointer py-2.5">
                                <Printer className="mr-2.5 h-4 w-4 text-primary" />
                                <div>
                                    <div className="font-semibold text-xs">Door Notice Cards</div>
                                    <div className="text-[10px] text-muted-foreground">Print room door cards</div>
                                </div>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setIsPrintDeskStickersDialogOpen(true)} className="rounded-lg cursor-pointer py-2.5">
                                <Tag className="mr-2.5 h-4 w-4 text-primary" />
                                <div>
                                    <div className="font-semibold text-xs">Desk Stickers / Slips</div>
                                    <div className="text-[10px] text-muted-foreground">Print bench seat slips by class/section</div>
                                </div>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={handlePrintMasterSeatPlan} className="rounded-lg cursor-pointer py-2.5">
                                <FileText className="mr-2.5 h-4 w-4 text-primary" />
                                <div>
                                    <div className="font-semibold text-xs">Master Seat Plan Sheet</div>
                                    <div className="text-[10px] text-muted-foreground">Print notice board summary</div>
                                </div>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => setIsVisualPreviewOpen(true)} className="rounded-lg cursor-pointer py-2.5">
                                <Eye className="mr-2.5 h-4 w-4 text-primary" />
                                <div>
                                    <div className="font-semibold text-xs">Visual 2D/3D Floor Plan Preview</div>
                                    <div className="text-[10px] text-muted-foreground">Inspect 3D Isometric or 2D bench map before print</div>
                                </div>
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handlePrintStudentSeatAuditSheet()} className="rounded-lg cursor-pointer py-2.5">
                                <Printer className="mr-2.5 h-4 w-4 text-[var(--success)]" />
                                <div>
                                    <div className="font-semibold text-xs text-[var(--success-text)]">Student Seat Audit Sheet (3D/2D)</div>
                                    <div className="text-[10px] text-muted-foreground">Print visual bench diagram &amp; verification sheet</div>
                                </div>
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Button variant="outline" onClick={() => setIsVisualPreviewOpen(true)}
                        disabled={!selectedShift || allocations.length === 0}
                        className="w-full sm:w-auto h-10 rounded-xl border-border text-foreground bg-background hover:bg-muted shadow-xs transition-all duration-200"
                    >
                        <Eye className="mr-2 h-4 w-4 text-primary" /> Visual Map
                    </Button>

                    <Button variant="outline" onClick={handleAutoAllocate}
                        disabled={!selectedShift || loading || rooms.length === 0}
                        className="w-full sm:w-auto h-10 rounded-xl border-primary/30 text-primary bg-primary/5 hover:bg-primary/10 shadow-xs transition-all duration-200"
                    >
                        <Sparkles className="mr-2 h-4 w-4" /> Auto-Allocate
                    </Button>

                    <Button variant="outline" onClick={() => setIsManualDialogOpen(true)} 
                        disabled={!selectedShift || loading}
                        className="w-full sm:w-auto h-10 rounded-xl border-border text-foreground bg-background hover:bg-muted shadow-xs transition-all duration-200"
                    >
                        <Plus className="mr-2 h-4 w-4" /> Add
                    </Button>

                    {allocations.length > 0 && (
                        <Button variant="ghost" size="icon" onClick={handleClearAllocations} title="Clear shift allocations" aria-label="Clear shift allocations" className="h-10 w-10 rounded-xl text-muted-foreground hover:text-destructive">
                            <RotateCcw className="h-4 w-4" />
                        </Button>
                    )}
                    
                    <Button onClick={handleSave} disabled={!selectedShift || saving || allocations.length === 0} className="w-full sm:w-auto h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs transition-all duration-200" >
                        <Save className="mr-2 h-4 w-4" /> {hasUnsavedChanges ? "Save Changes*" : "Save Seat Plan"}
                    </Button>
                </div>
            </div>

            {selectedShift && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-border bg-muted/25 text-xs">
                    <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">Seating Strategy:</span>
                        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                            <button
                                type="button"
                                onClick={() => setSeatingStrategy("interleave")}
                                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${seatingStrategy === "interleave" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                Anti-Cheating Interleaved
                            </button>
                            <button
                                type="button"
                                onClick={() => setSeatingStrategy("sequential")}
                                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${seatingStrategy === "sequential" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                Sequential by Class
                            </button>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <span className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">Audit Sheet View:</span>
                        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                            <button
                                type="button"
                                onClick={() => setVisualViewMode("isometric3d")}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${visualViewMode === "isometric3d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                <Box className="h-3.5 w-3.5" /> 3D Isometric
                            </button>
                            <button
                                type="button"
                                onClick={() => setVisualViewMode("topdown2d")}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${visualViewMode === "topdown2d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                            >
                                <LayoutGrid className="h-3.5 w-3.5" /> 2D Architectural
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {selectedExam && availableShifts.length === 0 && schedules.length === 0 && (
                <div className="flex items-start gap-2 p-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] text-sm mb-4">
                    <AlertTriangle className="h-4 w-4 text-[var(--warning)] mt-0.5 shrink-0" />
                    <span className="text-[var(--warning-text)]">
                        No exam schedule found for this exam. Please create an exam schedule with shifts first from 
                        <strong> Examination → Exam Schedule</strong>.
                    </span>
                </div>
            )}

            {unconfiguredRooms.length > 0 && selectedShift && (
                <div className="flex items-start gap-2 p-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] text-sm mb-4">
                    <AlertTriangle className="h-4 w-4 text-[var(--warning)] mt-0.5 shrink-0" />
                    <div>
                        <span className="font-semibold text-[var(--warning-text)]">
                            {unconfiguredRooms.length} room(s) have no table configuration:
                        </span>{" "}
                        <span className="text-[var(--warning-text)]">
                            {unconfiguredRooms.map(r => r.name).join(", ")}. 
                            Set <code className="text-xs bg-card/70 border border-[var(--warning-border)] px-1 rounded">tables_count</code> and <code className="text-xs bg-card/70 border border-[var(--warning-border)] px-1 rounded">seats_per_table</code> in the rooms settings.
                        </span>
                    </div>
                </div>
            )}

            {selectedShift && (
                <div className="flex flex-col lg:flex-row gap-6 min-w-0">
                    {/* Left Column: Student Demands box */}
                    <div className="w-full lg:w-80 shrink-0">
                        <Card className="border-border shadow-none rounded-lg">
                            <CardHeader className="pb-3 border-b border-border/30">
                                <CardTitle className="text-base font-bold text-foreground">Student Demands</CardTitle>
                                <p className="text-xs text-muted-foreground">Specify total student counts for each class/section in this shift.</p>
                            </CardHeader>
                            <CardContent className="pt-4">
                                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                                    {classDemands.map(d => {
                                        const key = `${d.class_id}||${d.section_id}`;
                                        const value = customDemands[key] ?? 0;
                                        const isScheduled = activeClassIds.has(d.class_id);
                                        return (
                                            <div key={key} className={`flex items-center justify-between gap-3 text-sm py-1.5 px-2 rounded-lg border border-transparent transition-colors ${isScheduled ? 'bg-primary/5 border-primary/10' : ''}`}>
                                                <div className="flex flex-col">
                                                    <span className={`font-semibold text-foreground ${isScheduled ? 'text-primary' : ''}`}>
                                                        {d.class_name} - {d.section_name}
                                                    </span>
                                                    <span className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                                                        DB Count: {d.db_count}
                                                        {isScheduled && (
                                                            <Badge variant="outline" className="text-[8px] h-4 px-1 rounded bg-primary/10 text-primary border-0 font-medium uppercase tracking-wider scale-90 origin-left">
                                                                Scheduled
                                                            </Badge>
                                                        )}
                                                    </span>
                                                </div>
                                                <Input type="number" min="0" value={value || ""} onChange={(e) => handleUpdateCustomDemand(d.class_id, d.section_id, parseInt(e.target.value) || 0)}
 className={`w-20 h-10 sm:h-9 text-center font-semibold bg-background text-foreground border-border focus:ring-1 ${isScheduled ? 'border-primary/20 focus:ring-primary' : ''}`}
 placeholder="0"
 />
                                            </div>
                                        );
                                    })}
                                    {classDemands.length === 0 && (
                                        <div className="text-sm italic text-muted-foreground text-center py-4">No classes found in the system.</div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    {/* Right Column: Rooms Grid and Unallocated Students list */}
                    <div className="flex-1 min-w-0 space-y-4">
                        {unallocatedDemands.length > 0 && (
                            <Card className="border-[var(--warning-border)] bg-[var(--warning-bg)] shadow-none rounded-lg">
                                <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                                    <CardTitle className="text-base font-semibold text-[var(--warning-text)]">Unallocated Students</CardTitle>
                                    <AlertTriangle className="h-4 w-4 text-[var(--warning)]" />
                                </CardHeader>
                                <CardContent>
                                    <p className="text-xs text-[var(--warning-text)] mb-3">These students have not yet been allocated to any room.</p>
                                    <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                                        {unallocatedDemands.map((u, idx) => (
                                            <div key={idx} className="flex justify-between text-sm bg-card/85 px-3 py-1.5 rounded-lg border border-[var(--warning-border)]">
                                                <span className="text-foreground font-medium">{u.name}</span>
                                                <span className="font-mono text-xs font-bold text-[var(--warning-text)]">{u.count} Left</span>
                                            </div>
                                        ))}
                                    </div>
                                </CardContent>
                            </Card>
                        )}

                        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                            {rooms.map(room => {
                                const util = roomUtilization.get(room.id);
                                const used = util?.used || 0;
                                const isFull = room.capacity > 0 && used >= room.capacity;
                                const isOver = room.capacity > 0 && used > room.capacity;
                                const isUnconfigured = room.tables_count === 0;

                                return (
                                    <Card key={room.id} className={`border-border shadow-none rounded-lg transition-colors ${isOver ? 'border-destructive' : ''} ${isUnconfigured ? 'opacity-50' : ''}`}>
                                        <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
                                            <CardTitle className="text-base font-semibold">{room.name}</CardTitle>
                                            <Badge variant={isOver ? 'destructive' : isFull ? 'default' : 'secondary'}>
                                                {used} / {room.capacity}
                                            </Badge>
                                        </CardHeader>
                                        <CardContent>
                                            <div className="text-sm text-muted-foreground mb-3">
                                                {isUnconfigured 
                                                    ? "Not configured" 
                                                    : `${room.tables_count} Tables × ${room.seats_per_table} Seats`
                                                }
                                            </div>
                                            {util?.sections && util.sections.length > 0 ? (
                                                <div className="space-y-2">
                                                    {util.sections.map((s, idx) => (
                                                        <div key={idx} className="flex items-center justify-between gap-2 text-sm bg-muted/50 pl-3 pr-2 py-1.5 rounded-lg border border-border/30 min-w-0">
                                                            <span className="font-semibold text-foreground truncate">{s.name}</span>
                                                            <div className="flex items-center gap-1.5 shrink-0">
                                                                <Input type="number" min="0" value={s.count} onChange={(e) => {
 const count = parseInt(e.target.value) || 0;
 handleUpdateAllocationCount(room.id, s.class_id, s.section_id, count);
 }}
 className="w-16 h-10 sm:h-8 text-center font-sans tabular-nums font-bold border-border bg-background text-foreground"
 />
                                                                <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-8 sm:w-8 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => handleRemoveAllocation(room.id, s.class_id, s.section_id)}
 >
                                                                    <Trash2 className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="text-sm italic text-muted-foreground">Empty</div>
                                            )}
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
            <Dialog open={isManualDialogOpen} onOpenChange={setIsManualDialogOpen}>
                <DialogContent className="sm:max-w-md ">
                    <DialogHeader>
                        <DialogTitle>Add Seat Allocation</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2 text-foreground">
                        <div className="grid gap-1.5">
                            <Label>Class</Label>
                            <Select value={manualClassId} onValueChange={(v) => { setManualClassId(v); setManualSectionId(""); }}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select Class" />
                                </SelectTrigger>
                                <SelectContent className="rounded-lg">
                                    {classes.map(c => (
                                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="grid gap-1.5">
                            <Label>Section</Label>
                            <Select value={manualSectionId} onValueChange={setManualSectionId} disabled={!manualClassId}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select Section" />
                                </SelectTrigger>
                                <SelectContent className="rounded-lg">
                                    {sections.filter(s => s.class_id === manualClassId).map(s => (
                                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {manualClassId && manualSectionId && (
                            <div className="text-xs text-muted-foreground bg-muted/30 px-3 py-2 rounded-lg border border-border/30 -mt-1">
                                Registered students in database: <span className="font-semibold text-foreground">{sectionTotalStudents}</span> 
                                {` `}(Remaining unallocated: <span className="font-semibold text-foreground">{sectionRemainingStudents}</span>)
                            </div>
                        )}

                        <div className="grid gap-1.5">
                            <Label>Room / Hall</Label>
                            <Select value={manualRoomId} onValueChange={setManualRoomId}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select Room" />
                                </SelectTrigger>
                                <SelectContent className="rounded-lg">
                                    {rooms.map(r => (
                                        <SelectItem key={r.id} value={r.id}>{r.name} (Cap: {r.capacity})</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        {manualRoomId && (
                            <div className="text-xs text-muted-foreground bg-muted/30 px-3 py-2 rounded-lg border border-border/30 -mt-1">
                                Room capacity: <span className="font-semibold text-foreground">{roomCapacity}</span> 
                                {` `}(Remaining: <span className="font-semibold text-foreground">{roomRemainingCapacity}</span>)
                            </div>
                        )}

                        <div className="grid gap-1.5">
                            <Label>Number of Students</Label>
                            <Input type="number" min="1" value={manualStudentCount || ""} onChange={(e) => setManualStudentCount(parseInt(e.target.value) || 0)}
 placeholder="e.g. 25"

 />
                        </div>

                        <Button onClick={handleAddManualAllocation} className="mt-2 bg-primary text-primary-foreground hover:bg-primary/90 shadow-none" >
                            Add Allocation
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Dialog for Printing Desk Slips strictly by Class / Section */}
            <Dialog open={isPrintDeskStickersDialogOpen} onOpenChange={setIsPrintDeskStickersDialogOpen}>
                <DialogContent className="sm:max-w-md ">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-foreground">
                            <Tag className="h-5 w-5 text-primary" /> Print Desk Stickers / Slips
                        </DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-4 py-2 text-foreground">
                        <div className="grid gap-1.5">
                            <Label>Select Class</Label>
                            <Select 
                                value={printClassFilter} 
                                onValueChange={(v) => { 
                                    setPrintClassFilter(v); 
                                    setPrintSectionFilter("all"); 
                                }}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="All Classes" />
                                </SelectTrigger>
                                <SelectContent className="rounded-lg">
                                    <SelectItem value="all">All Classes</SelectItem>
                                    {deskSlipClasses.map(c => (
                                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        
                        <div className="grid gap-1.5">
                            <Label>Select Section</Label>
                            <Select 
                                value={printSectionFilter} 
                                onValueChange={setPrintSectionFilter}
                            >
                                <SelectTrigger>
                                    <SelectValue placeholder="All Sections" />
                                </SelectTrigger>
                                <SelectContent className="rounded-lg">
                                    <SelectItem value="all">All Sections</SelectItem>
                                    {deskSlipSections.map(s => (
                                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="text-xs text-muted-foreground bg-muted/40 p-3 rounded-lg border border-border/40 flex items-center justify-between">
                            <span>Matching Student Desk Slips:</span>
                            <Badge variant="secondary" className="font-mono font-bold text-sm px-2.5 py-0.5 bg-primary/10 text-primary border-0">
                                {matchingDeskSlipsCount} Slips
                            </Badge>
                        </div>

                        <div className="flex gap-2 justify-end mt-2">
                            <Button variant="outline" onClick={() => setIsPrintDeskStickersDialogOpen(false)}

 >
                                Cancel
                            </Button>
                            <Button onClick={() => {
 handlePrintDeskStickers(printClassFilter, printSectionFilter);
 setIsPrintDeskStickersDialogOpen(false);
 }} 
 disabled={matchingDeskSlipsCount === 0}
 className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg shadow-none"
 >
                                <Printer className="mr-2 h-4 w-4" /> Print Slips ({matchingDeskSlipsCount})
                            </Button>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Visual 2D/3D Floor Plan & Seat Audit Preview Dialog */}
            <Dialog open={isVisualPreviewOpen} onOpenChange={setIsVisualPreviewOpen}>
                <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center justify-between gap-3 flex-wrap pr-6">
                            <span className="flex items-center gap-2 text-base font-bold">
                                <Box className="h-5 w-5 text-primary" /> Visual Seat Audit &amp; Floor Plan Preview
                            </span>
                            <div className="flex items-center gap-2 flex-wrap">
                                <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                                    <button
                                        type="button"
                                        onClick={() => setVisualViewMode("isometric3d")}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium cursor-pointer ${visualViewMode === "isometric3d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                                    >
                                        <Box className="h-3.5 w-3.5" /> 3D Isometric
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setVisualViewMode("topdown2d")}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium cursor-pointer ${visualViewMode === "topdown2d" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                                    >
                                        <LayoutGrid className="h-3.5 w-3.5" /> 2D Top-Down
                                    </button>
                                </div>
                                <Button
                                    size="sm"
                                    onClick={() => handlePrintStudentSeatAuditSheet()}
                                    disabled={visualRoomsAuditData.length === 0}
                                    className="h-8 gap-1.5"
                                >
                                    <Printer className="h-3.5 w-3.5" /> Print All Rooms ({visualRoomsAuditData.length})
                                </Button>
                            </div>
                        </DialogTitle>
                    </DialogHeader>

                    {visualRoomsAuditData.length === 0 ? (
                        <div className="py-12 text-center text-sm text-muted-foreground">
                            No seat allocations yet. Click &quot;Auto-Allocate&quot; or &quot;Add&quot; to assign students to rooms.
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/30 p-3 rounded-lg border border-border">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {visualRoomsAuditData.map((r) => (
                                        <button
                                            key={r.roomId}
                                            type="button"
                                            onClick={() => setPreviewRoomId(r.roomId)}
                                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${previewRoomId === r.roomId ? "bg-primary text-primary-foreground" : "bg-background border border-border text-foreground hover:bg-muted"}`}
                                        >
                                            {r.roomName} ({r.totalSeated}/{r.capacity})
                                        </button>
                                    ))}
                                </div>

                                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                                    <Checkbox
                                        checked={includeSignatureRoster}
                                        onCheckedChange={(v) => setIncludeSignatureRoster(Boolean(v))}
                                    />
                                    <span>Include Page-2 Signature Roster</span>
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
                                const isSavingThisRoom = savingRoomLayoutId === activeRoom.roomId;
                                const isDraftCurrent = layoutDraft.roomId === activeRoom.roomId;
                                const rowsValue = isDraftCurrent ? layoutDraft.rows : String(activeRows);
                                const colsValue = isDraftCurrent ? layoutDraft.cols : String(activeCols);
                                const tablesValue = isDraftCurrent ? layoutDraft.tables : String(totalTables);
                                const capacityWarning = totalTables * activeRoom.seatsPerTable < activeRoom.totalSeated;

                                const svgHtml =
                                    visualViewMode === "isometric3d"
                                        ? renderRoomIsometricSvg(activeRoom)
                                        : renderRoomTopDownSvg(activeRoom);

                                return (
                                    <div className="space-y-3">
                                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                                            <div className="flex flex-wrap items-center gap-3">
                                                <div className="flex items-center gap-1.5">
                                                    <Label htmlFor="layout-rows-input" className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
                                                                nextCols = resolveColumnsForRows(totalTables, clampedRows, 12);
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
                                                        className="h-8 w-20 text-xs font-semibold text-center tabular-nums"
                                                    />
                                                </div>

                                                <div className="flex items-center gap-1.5">
                                                    <Label htmlFor="layout-cols-input" className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
                                                            const nextRows = resolveRoomRows(totalTables, clampedCols);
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
                                                        className="h-8 w-20 text-xs font-semibold text-center tabular-nums"
                                                    />
                                                </div>

                                                <div className="flex items-center gap-1.5">
                                                    <Label htmlFor="layout-tables-input" className="text-xs font-semibold text-muted-foreground whitespace-nowrap">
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
                                                            const nextRows = resolveRoomRows(clampedTables, activeCols);
                                                            setLayoutDraft({
                                                                roomId: activeRoom.roomId,
                                                                rows: String(nextRows),
                                                                cols: String(activeCols),
                                                                tables: String(clampedTables),
                                                            });
                                                            handlePreviewRoomLayoutChange(activeRoom.roomId, {
                                                                tables_count: clampedTables,
                                                                capacity: clampedTables * activeRoom.seatsPerTable,
                                                                rows_count: nextRows,
                                                            });
                                                        }}
                                                        className="h-8 w-20 text-xs font-semibold text-center tabular-nums"
                                                    />
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-2">
                                                {capacityWarning && (
                                                    <Badge variant="outline" className="text-[11px] font-medium border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]">
                                                        Capacity &lt; seated
                                                    </Badge>
                                                )}
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isSavingThisRoom}
                                                    onClick={() => void handleSavePreviewRoomLayout(activeRoom)}
                                                    className="h-8 px-2.5 text-xs gap-1.5"
                                                >
                                                    <Save className="h-3.5 w-3.5" />
                                                    {isSavingThisRoom ? "Saving..." : "Save Layout"}
                                                </Button>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            {activeRoom.legend.map((item) => (
                                                <Badge key={item.classKey} variant="outline" className="gap-1.5 px-2.5 py-1">
                                                    <span className="font-semibold">{item.className} ({item.sectionName})</span>
                                                    <span className="text-muted-foreground">• {item.count} • Rolls {item.rollRange}</span>
                                                </Badge>
                                            ))}
                                        </div>
                                        <div
                                            className="rounded-xl border border-border bg-white p-3 overflow-x-auto"
                                            dangerouslySetInnerHTML={{ __html: svgHtml }}
                                        />
                                    </div>
                                );
                            })()}
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </div>
    );
}

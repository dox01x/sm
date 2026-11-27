"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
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
import type { SchoolInfo } from "@/lib/database.types";
import { escapeHtml } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Save, UserCheck, AlertTriangle, Printer, ExternalLink, Users, Coins, Sparkles, MessageSquare, Loader2 } from "lucide-react";
import Link from "next/link";
import {
    TeacherNotifyDialog,
    type TeacherNotifyRecipient,
} from "@/components/common/teacher-notify-dialog";
import {
    buildExamDutyMessage,
    buildTeacherFullScheduleMessage,
    type ExamDutySubjectDetail,
} from "@/lib/teacher-notify";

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

// What a room looks like after we combine all data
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

export function ExamDutiesTab({ exams }: { exams: { id: string; name: string }[] }) {
    const [selectedExam, setSelectedExam] = useState<string>("");
    const [selectedDate, setSelectedDate] = useState<string>("");
    const [selectedShift, setSelectedShift] = useState<string>("");
    
    const [schedules, setSchedules] = useState<{ exam_date: string; start_time: string; end_time: string }[]>([]);
    const [rooms, setRooms] = useState<RoomInfo[]>([]);
    const [teachers, setTeachers] = useState<TeacherInfo[]>([]);
    const [guestTeachers, setGuestTeachers] = useState<GuestInvigilatorEntry[]>([]);
    const [duties, setDuties] = useState<DutyLocal[]>([]);
    const [savedOtherShiftsCounts, setSavedOtherShiftsCounts] = useState<Record<string, number>>({});
    
    // Teacher duty inspector modal
    const [selectedTeacherForModal, setSelectedTeacherForModal] = useState<TeacherInfo | null>(null);
    const [allExamDuties, setAllExamDuties] = useState<{ id: string; room_id: string; teacher_id: string; exam_date: string; start_time: string; end_time: string }[]>([]);

    const liveDutyCounts = useMemo(() => {
        const counts: Record<string, number> = { ...savedOtherShiftsCounts };
        duties.forEach(d => {
            counts[d.teacher_id] = (counts[d.teacher_id] || 0) + 1;
        });
        return counts;
    }, [savedOtherShiftsCounts, duties]);
    
    // Seat plan + schedule + class/section/subject data
    const [seatPlans, setSeatPlans] = useState<SeatPlanEntry[]>([]);
    const [examSchedules, setExamSchedules] = useState<ExamScheduleEntry[]>([]);
    const [classes, setClasses] = useState<ClassInfo[]>([]);
    const [sections, setSections] = useState<SectionInfo[]>([]);
    const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
    const [routines, setRoutines] = useState<{ class_id: string; section_id: string; subject_id: string; teacher_id: string }[]>([]);
    const [schoolInfo, setSchoolInfo] = useState<SchoolInfo | null>(null);
    
    const [saving, setSaving] = useState(false);
    const [notifying, setNotifying] = useState(false);
    const [notifyDialogOpen, setNotifyDialogOpen] = useState(false);
    const [notifyRecipients, setNotifyRecipients] = useState<TeacherNotifyRecipient[]>([]);
    const [notifyDialogMeta, setNotifyDialogMeta] = useState<{
        title: string;
        description: string;
        allowBulkGateway: boolean;
    }>({
        title: "Notify Invigilators",
        description: "Choose Mobile SIM SMS or WhatsApp to send exam duty details to each teacher.",
        allowBulkGateway: true,
    });

    const [examConfig, setExamConfig] = useState<{
        shifts?: Array<{ id: string; name: string; start_time: string; end_time: string; class_ids?: string[] }>;
        dates?: string[];
        instructions?: unknown[];
        selectedShiftId?: string;
    } | null>(null);

    const selectKeyRef = useRef(0);

    const supabase = useMemo(() => createClient(), []);

    // Fetch base data
    useEffect(() => {
        const fetchBase = async () => {
            try {
                const [roomsRes, teachersRes, classesRes, sectionsRes, subjectsRes, cachedSchool, routinesRes] = await Promise.all([
                    supabase.from("rooms").select("id, name, order_index").order("order_index"),
                    supabase.from("teachers").select("id, name, designation, phone").order("name"),
                    supabase.from("classes").select("id, name, numeric_value").order("numeric_value"),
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
                setTeachers((teachersRes.data || []).map(t => ({
                    id: t.id,
                    name: t.name,
                    designation: t.designation || "",
                    phone: t.phone || ""
                })));
                setClasses(classesRes.data || []);
                setSections(sectionsRes.data || []);
                setSubjects(subjectsRes.data || []);
                setRoutines(routinesRes.data || []);

                if (cachedSchool) {
                    setSchoolInfo(cachedSchool);
                    if (Array.isArray(cachedSchool.guest_invigilators)) {
                        const guests = cachedSchool.guest_invigilators as GuestInvigilatorJson[];
                        setGuestTeachers(
                            guests
                                .filter((g) => Boolean(g?.id && g?.name))
                                .map((g) => ({
                                    id: String(g.id),
                                    name: String(g.name),
                                    designation: g.designation || "Guest Invigilator",
                                    phone: g.phone || "",
                                    duties:
                                        typeof g.default_duties === "number"
                                            ? g.default_duties
                                            : (Number.parseInt(String(g.default_duties ?? "1"), 10) || 1),
                                }))
                        );
                    }
                }
            } catch {
                toast.error("Failed to load exam duty base data");
            }
        };
        fetchBase();
    }, [supabase]);

    // Fetch schedules and routine config when exam selected
    useEffect(() => {
        if (!selectedExam) {
            setSchedules([]);
            setSelectedDate("");
            setSelectedShift("");
            setExamConfig(null);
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
                if (!isCancelled) toast.error("Failed to load exam schedules");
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
                const res = await fetch(`/api/administration/exam-schedule/config?exam_id=${selectedExam}`);
                const result = await res.json();
                if (!isCancelled && result.success && result.data) {
                    setExamConfig(result.data);
                    return;
                }
            } catch (err) {
                console.warn("[ExamDutiesTab] Failed to fetch exam config from API:", err);
            }

            if (!isCancelled) {
                try {
                    const saved = localStorage.getItem(`exam_config_${selectedExam}`);
                    if (saved) {
                        setExamConfig(JSON.parse(saved));
                    }
                } catch (storageErr) {
                    console.warn("[ExamDutiesTab] Failed to read exam config from localStorage:", storageErr);
                }
            }
        };

        fetchSchedules();
        fetchConfig();

        return () => {
            isCancelled = true;
        };
    }, [selectedExam, supabase]);

    // Fetch seat plans when shift is selected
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
                    .select("room_id, class_id, section_id, allocated_students, start_time, end_time")
                    .eq("exam_id", selectedExam)
                    .order("id", { ascending: true })
                    .range(from, to)
            );
            if (error) {
                if (!isCancelled) toast.error("Failed to load seat plans");
                return;
            }
            const filtered = (data || []).filter(sp =>
                normalizeTime(sp.start_time) === normStart &&
                normalizeTime(sp.end_time) === normEnd
            );
            if (!isCancelled) {
                setSeatPlans(filtered);
            }
        };
        fetchSeatPlans();
        return () => { isCancelled = true; };
    }, [selectedExam, selectedDate, selectedShift, supabase]);

    // Fetch exam schedules for specific date+shift to know subjects per class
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
            const filtered = (data || []).filter(es =>
                normalizeTime(es.start_time) === normStart &&
                normalizeTime(es.end_time) === normEnd
            );
            if (!isCancelled) {
                setExamSchedules(filtered);
            }
        };
        fetchExamScheduleDetails();
        return () => { isCancelled = true; };
    }, [selectedExam, selectedDate, selectedShift, supabase]);

    // Derived Dates and Shifts
    const availableDates = useMemo(
        () => Array.from(new Set(schedules.map(s => s.exam_date))).sort(),
        [schedules]
    );

    const availableShifts = useMemo(() => {
        if (!selectedDate) return [];
        const shifts = schedules
            .filter(s => s.exam_date === selectedDate)
            .map(s => `${s.start_time}||${s.end_time}`);
        return Array.from(new Set(shifts)).sort();
    }, [schedules, selectedDate]);

    // Reset date & shift when exam changes
    useEffect(() => {
        setSelectedDate("");
        setSelectedShift("");
    }, [selectedExam]);

    // Auto-select first date when exam schedules load if none selected
    useEffect(() => {
        if (!selectedDate && availableDates.length > 0) {
            setSelectedDate(availableDates[0]);
        }
    }, [availableDates, selectedDate]);

    // Maintain current shift if available on new date, or auto-select first available shift
    useEffect(() => {
        if (!selectedDate) {
            setSelectedShift("");
            return;
        }
        const shifts = schedules
            .filter(s => s.exam_date === selectedDate)
            .map(s => `${s.start_time}||${s.end_time}`);
        const uniqueShifts = Array.from(new Set(shifts)).sort();

        if (uniqueShifts.length > 0) {
            setSelectedShift(prev => (prev && uniqueShifts.includes(prev) ? prev : uniqueShifts[0]));
        } else {
            setSelectedShift("");
        }
    }, [selectedDate, schedules]);

    // Build the enriched room duty details
    const roomDutyDetails: RoomDutyDetail[] = useMemo(() => {
        return rooms.map(room => {
            const roomSeatPlans = seatPlans.filter(sp => sp.room_id === room.id);
            const seatedClasses = roomSeatPlans.map(sp => {
                const cls = classes.find(c => c.id === sp.class_id);
                const sec = sections.find(s => s.id === sp.section_id);
                return {
                    class_id: sp.class_id,
                    class_name: cls?.name || "Unknown",
                    section_id: sp.section_id,
                    section_name: sec?.name || "",
                    allocated_students: sp.allocated_students,
                };
            });

            const classIdsInRoom = new Set(roomSeatPlans.map(sp => sp.class_id));
            const sectionIdsInRoom = new Set(roomSeatPlans.map(sp => sp.section_id).filter(Boolean));
            const examSubjects = examSchedules
                .filter(es => classIdsInRoom.has(es.class_id))
                .map(es => {
                    const cls = classes.find(c => c.id === es.class_id);
                    const sub = subjects.find(s => s.id === es.subject_id);
                    const allClassRoutines = routines.filter(r => r.class_id === es.class_id && r.subject_id === es.subject_id);
                    const sectionMatchedRoutines = sectionIdsInRoom.size > 0
                        ? allClassRoutines.filter(r => sectionIdsInRoom.has(r.section_id))
                        : [];
                    const matchingRoutines = sectionMatchedRoutines.length > 0 ? sectionMatchedRoutines : allClassRoutines;
                    const teacherIds = Array.from(new Set(matchingRoutines.map(r => r.teacher_id)));
                    const names = teacherIds
                        .map(tid => teachers.find(t => t.id === tid)?.name)
                        .filter((name): name is string => !!name);

                    return {
                        class_id: es.class_id,
                        class_name: cls?.name || "Unknown",
                        subject_id: es.subject_id,
                        subject_name: sub?.name || "Unknown",
                        teacher_names: names
                    };
                });

            const roomDutiesList = duties.filter(d => d.room_id === room.id);
            const assignedTeachers = roomDutiesList.map(d => d.teacher_id);

            return { room, seatedClasses, examSubjects, assignedTeachers };
        }).filter(rd => rd.seatedClasses.length > 0 || rd.assignedTeachers.length > 0);
    }, [rooms, seatPlans, examSchedules, classes, sections, subjects, duties, routines, teachers]);

    const normalizeTime = (t: string | undefined | null) => {
        if (!t) return "";
        const parts = t.trim().split(":");
        if (parts.length >= 2) {
            return `${parts[0].padStart(2, "0")}:${parts[1].padStart(2, "0")}`;
        }
        return t.trim();
    };

    // Fetch current duties and global counts
    const fetchDuties = useCallback(async () => {
        if (!selectedExam) {
            setDuties([]);
            setSavedOtherShiftsCounts({});
            setAllExamDuties([]);
            return;
        }

        const [start_time, end_time] = selectedShift ? selectedShift.split("||") : ["", ""];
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

            if (error) throw error;

            setAllExamDuties(allDuties || []);

            if (!selectedDate || !selectedShift) {
                setDuties([]);
                const counts: Record<string, number> = {};
                (allDuties || []).forEach(d => {
                    counts[d.teacher_id] = (counts[d.teacher_id] || 0) + 1;
                });
                setSavedOtherShiftsCounts(counts);
                return;
            }

            const currentShiftDuties: DutyLocal[] = [];
            const otherCounts: Record<string, number> = {};

            (allDuties || []).forEach(d => {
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
            setSavedOtherShiftsCounts(otherCounts);
        } catch {
            toast.error("Failed to load duties");
        }
    }, [selectedExam, selectedDate, selectedShift, supabase]);

    useEffect(() => {
        fetchDuties();
    }, [fetchDuties]);

    const getTeacherDuties = useCallback((teacherId: string) => {
        const [currStart, currEnd] = selectedShift ? selectedShift.split("||") : ["", ""];
        const normCurrStart = normalizeTime(currStart);
        const normCurrEnd = normalizeTime(currEnd);

        // 1. Duties from other shifts in DB
        const otherDuties = allExamDuties
            .filter(d => {
                if (d.teacher_id !== teacherId) return false;
                if (!selectedDate || !selectedShift) return true;
                const isCurrentShift =
                    d.exam_date === selectedDate &&
                    normalizeTime(d.start_time) === normCurrStart &&
                    normalizeTime(d.end_time) === normCurrEnd;
                return !isCurrentShift;
            })
            .map(d => ({
                id: d.id,
                date: d.exam_date,
                startTime: d.start_time,
                endTime: d.end_time,
                roomId: d.room_id,
                roomName: rooms.find(r => r.id === d.room_id)?.name || "Unknown Room",
            }));

        // 2. Local duties from current shift
        const localCurrentDuties: typeof otherDuties = [];
        if (selectedDate && selectedShift) {
            duties
                .filter(d => d.teacher_id === teacherId)
                .forEach((d, idx) => {
                    localCurrentDuties.push({
                        id: `local-${d.room_id}-${idx}`,
                        date: selectedDate,
                        startTime: currStart,
                        endTime: currEnd,
                        roomId: d.room_id,
                        roomName: rooms.find(r => r.id === d.room_id)?.name || "Unknown Room",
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
            ...d
        }));
    }, [allExamDuties, rooms, selectedDate, selectedShift, duties]);

    const handleAssignTeacher = (roomId: string, teacherId: string) => {
        if (!teacherId || teacherId === "_none") return;
        const existingRoom = duties.find(d => d.teacher_id === teacherId);
        if (existingRoom) {
            const roomName = rooms.find(r => r.id === existingRoom.room_id)?.name || "another room";
            toast.error(`This teacher is already assigned to ${roomName} in this shift!`);
            return;
        }
        const alreadyInRoom = duties.some(d => d.room_id === roomId && d.teacher_id === teacherId);
        if (alreadyInRoom) {
            toast.warning("Teacher is already assigned to this room");
            return;
        }
        setDuties(prev => [...prev, { room_id: roomId, teacher_id: teacherId }]);
        selectKeyRef.current += 1;
    };

    const handleRemoveTeacher = (roomId: string, teacherId: string) => {
        setDuties(prev => prev.filter(d => !(d.room_id === roomId && d.teacher_id === teacherId)));
    };

    const handleAutoAssignFairDuties = () => {
        if (!selectedExam || !selectedDate || !selectedShift) {
            toast.error("Please select an exam, date, and shift first");
            return;
        }
        const targetRooms = roomDutyDetails.filter(
            (rd) => rd.seatedClasses.length > 0 && rd.assignedTeachers.length === 0
        );
        if (targetRooms.length === 0) {
            toast.info("All seated rooms in this shift already have assigned invigilators.");
            return;
        }

        const assignedInShift = new Set(duties.map((d) => d.teacher_id));
        const runningCounts = new Map<string, number>();
        teachers.forEach((t) => {
            runningCounts.set(t.id, (savedOtherShiftsCounts[t.id] || 0) + (assignedInShift.has(t.id) ? 1 : 0));
        });

        const availableTeachers = teachers
            .filter((t) => !assignedInShift.has(t.id))
            .sort((a, b) => (runningCounts.get(a.id) ?? 0) - (runningCounts.get(b.id) ?? 0));

        if (availableTeachers.length === 0) {
            toast.error("No free teachers remaining in this shift");
            return;
        }

        const additions: DutyLocal[] = [];
        for (const rd of targetRooms) {
            if (availableTeachers.length === 0) break;
            // Re-sort each iteration to keep duty counts balanced
            availableTeachers.sort((a, b) => (runningCounts.get(a.id) ?? 0) - (runningCounts.get(b.id) ?? 0));
            const picked = availableTeachers.shift();
            if (!picked) break;
            additions.push({ room_id: rd.room.id, teacher_id: picked.id });
            runningCounts.set(picked.id, (runningCounts.get(picked.id) ?? 0) + 1);
        }

        if (additions.length === 0) {
            toast.error("Could not find unassigned teachers for remaining rooms");
            return;
        }

        setDuties((prev) => [...prev, ...additions]);
        selectKeyRef.current += 1;
        toast.success(`Fairly assigned ${additions.length} invigilator(s) with zero shift conflicts. Click Save Duties to persist.`);
    };

    const buildShiftNotificationPayload = () => {
        const [rawStart, rawEnd] = selectedShift.split("||");
        const examName = exams.find((e) => e.id === selectedExam)?.name || "Examination";
        const shiftName = getShiftName(selectedShift);
        const startTimeFormatted = formatTime(rawStart);
        const endTimeFormatted = formatTime(rawEnd);
        const formattedDate = formatDate(selectedDate);
        const dateObj = new Date(selectedDate + "T00:00:00");
        const dayName = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleDateString("en-GB", { weekday: "long" })
            : "";

        const fallbackSubjects: ExamDutySubjectDetail[] = shiftSubjectsSummary.map((s) => ({
            className: s.class_name,
            subjectName: s.subject_name,
            teacherNames: s.teacher_names,
        }));

        const seenTeachers = new Set<string>();
        const items: Array<{
            teacherId: string;
            teacherName: string;
            phone: string;
            roomName: string;
            studentCount?: number;
            seatedSummary?: string;
            subjects: ExamDutySubjectDetail[];
            message: string;
        }> = [];

        for (const d of duties) {
            if (seenTeachers.has(d.teacher_id)) continue;
            seenTeachers.add(d.teacher_id);

            const teacher = teachers.find((t) => t.id === d.teacher_id);
            const roomDetail = roomDutyDetails.find((rd) => rd.room.id === d.room_id);
            const roomName = roomDetail?.room.name || rooms.find((r) => r.id === d.room_id)?.name || "Assigned Hall";

            const seatedClasses = roomDetail?.seatedClasses || [];
            const studentCount = seatedClasses.reduce((sum, sc) => sum + (sc.allocated_students || 0), 0);
            const seatedSummary = seatedClasses.length > 0
                ? seatedClasses
                    .map((sc) => `${sc.class_name}${sc.section_name ? ` (${sc.section_name})` : ""}: ${sc.allocated_students}`)
                    .join(", ")
                : "";

            const roomSubjects: ExamDutySubjectDetail[] =
                roomDetail && roomDetail.examSubjects.length > 0
                    ? roomDetail.examSubjects.map((es) => ({
                        className: es.class_name,
                        subjectName: es.subject_name,
                        teacherNames: es.teacher_names,
                    }))
                    : fallbackSubjects;

            const message = buildExamDutyMessage({
                schoolName: schoolInfo?.name,
                teacherName: teacher?.name || "Faculty",
                examName,
                examDate: selectedDate,
                formattedDate,
                dayName,
                shiftName,
                startTime: startTimeFormatted,
                endTime: endTimeFormatted,
                roomName,
                studentCount: studentCount > 0 ? studentCount : undefined,
                seatedSummary: seatedSummary || undefined,
                subjects: roomSubjects,
            });

            items.push({
                teacherId: d.teacher_id,
                teacherName: teacher?.name || "Unknown Teacher",
                phone: teacher?.phone || "",
                roomName,
                studentCount: studentCount > 0 ? studentCount : undefined,
                seatedSummary: seatedSummary || undefined,
                subjects: roomSubjects,
                message,
            });
        }

        return {
            examName,
            dayName,
            shiftName,
            formattedDate,
            startTime: startTimeFormatted,
            endTime: endTimeFormatted,
            items,
        };
    };

    const openShiftNotifyDialog = () => {
        if (!selectedExam || !selectedDate || !selectedShift || duties.length === 0) {
            toast.error("Assign invigilators first before sending notifications");
            return;
        }
        const payload = buildShiftNotificationPayload();
        setNotifyRecipients(
            payload.items.map((item) => ({
                id: `${item.teacherId}:${item.roomName}`,
                teacherId: item.teacherId,
                teacherName: item.teacherName,
                phone: item.phone,
                subtitle: item.studentCount
                    ? `Hall ${item.roomName} • ${item.studentCount} students`
                    : `Hall ${item.roomName}`,
                message: item.message,
            }))
        );
        setNotifyDialogMeta({
            title: `Notify Shift Invigilators — ${payload.shiftName}`,
            description: `${payload.examName} • ${payload.formattedDate}${payload.dayName ? ` (${payload.dayName})` : ""} • ${payload.startTime}${payload.endTime ? ` - ${payload.endTime}` : ""}. Choose Mobile SIM SMS or WhatsApp.`,
            allowBulkGateway: true,
        });
        setNotifyDialogOpen(true);
    };

    const openTeacherScheduleNotifyDialog = (t: TeacherInfo) => {
        if (!selectedExam) return;
        const tDuties = getTeacherDuties(t.id);
        if (tDuties.length === 0) {
            toast.warning(`No duties found for ${t.name}`);
            return;
        }

        const examName = exams.find((e) => e.id === selectedExam)?.name || "Examination";
        const [currStart, currEnd] = selectedShift ? selectedShift.split("||") : ["", ""];
        const normCurrStart = normalizeTime(currStart);
        const normCurrEnd = normalizeTime(currEnd);

        const message =
            tDuties.length === 1 &&
            selectedDate &&
            selectedShift &&
            tDuties[0].date === selectedDate &&
            normalizeTime(tDuties[0].startTime) === normCurrStart &&
            normalizeTime(tDuties[0].endTime) === normCurrEnd
                ? (() => {
                    const singlePayload = buildShiftNotificationPayload();
                    const match = singlePayload.items.find((item) => item.teacherId === t.id);
                    if (match) return match.message;
                    return buildTeacherFullScheduleMessage({
                        schoolName: schoolInfo?.name,
                        teacherName: t.name,
                        examName,
                        duties: tDuties.map((d) => ({
                            examDate: d.date,
                            formattedDate: formatDate(d.date),
                            shiftName: getShiftName(`${d.startTime}||${d.endTime}`),
                            startTime: formatTime(d.startTime),
                            endTime: formatTime(d.endTime),
                            roomName: d.roomName,
                        })),
                    });
                })()
                : buildTeacherFullScheduleMessage({
                    schoolName: schoolInfo?.name,
                    teacherName: t.name,
                    examName,
                    duties: tDuties.map((d) => {
                        const isCurrShift =
                            Boolean(selectedDate && selectedShift) &&
                            d.date === selectedDate &&
                            normalizeTime(d.startTime) === normCurrStart &&
                            normalizeTime(d.endTime) === normCurrEnd;
                        const roomDetail = isCurrShift
                            ? roomDutyDetails.find((rd) => rd.room.id === d.roomId)
                            : undefined;
                        const seatedClasses = roomDetail?.seatedClasses || [];
                        const studentCount = seatedClasses.reduce((sum, sc) => sum + (sc.allocated_students || 0), 0);
                        const seatedSummary = seatedClasses.length > 0
                            ? seatedClasses
                                .map((sc) => `${sc.class_name}${sc.section_name ? ` (${sc.section_name})` : ""}: ${sc.allocated_students}`)
                                .join(", ")
                            : "";
                        return {
                            examDate: d.date,
                            formattedDate: formatDate(d.date),
                            shiftName: getShiftName(`${d.startTime}||${d.endTime}`),
                            startTime: formatTime(d.startTime),
                            endTime: formatTime(d.endTime),
                            roomName: d.roomName,
                            studentCount: studentCount > 0 ? studentCount : undefined,
                            seatedSummary: seatedSummary || undefined,
                            subjects: roomDetail?.examSubjects.map((es) => ({
                                className: es.class_name,
                                subjectName: es.subject_name,
                                teacherNames: es.teacher_names,
                            })),
                        };
                    }),
                });

        setNotifyRecipients([
            {
                id: t.id,
                teacherId: t.id,
                teacherName: t.name,
                phone: t.phone || "",
                subtitle: `${tDuties.length} ${tDuties.length === 1 ? "Duty" : "Duties"}`,
                message,
            },
        ]);
        setNotifyDialogMeta({
            title: `Notify ${t.name}`,
            description: `${examName} duty details. Choose Mobile SIM SMS or WhatsApp.`,
            allowBulkGateway: false,
        });
        setNotifyDialogOpen(true);
    };

    const handleSendBulkGatewaySms = async () => {
        if (!selectedExam || !selectedDate || !selectedShift || duties.length === 0) {
            toast.error("Assign invigilators first before sending SMS");
            return;
        }
        setNotifying(true);
        try {
            const payload = buildShiftNotificationPayload();
            const res = await fetch("/api/exams/duties/notify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    examId: selectedExam,
                    examName: payload.examName,
                    examDate: selectedDate,
                    dayName: payload.dayName,
                    shiftName: payload.shiftName,
                    startTime: payload.startTime,
                    endTime: payload.endTime,
                    assignments: payload.items.map((item) => ({
                        teacherId: item.teacherId,
                        roomName: item.roomName,
                        studentCount: item.studentCount,
                        seatedSummary: item.seatedSummary,
                        subjects: item.subjects,
                    })),
                }),
            });
            const json = (await res.json()) as { success?: boolean; sentCount?: number; skippedCount?: number; error?: string };
            if (!res.ok || !json.success) {
                throw new Error(json.error || "Failed to send SMS notifications");
            }
            toast.success(
                `Sent exam duty SMS to ${json.sentCount ?? 0} teacher(s)` +
                (json.skippedCount ? ` (${json.skippedCount} skipped: missing phone or recently notified)` : "")
            );
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to send SMS notifications");
        } finally {
            setNotifying(false);
        }
    };

    const handleSave = async () => {
        if (!selectedExam || !selectedDate || !selectedShift) return;
        setSaving(true);
        const [start_time, end_time] = selectedShift.split("||");
        const normSelectedStart = normalizeTime(start_time);
        const normSelectedEnd = normalizeTime(end_time);
        
        try {
            const { data: existingDuties, error: fetchError } = await fetchAllPages((from, to) =>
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
                .filter(d => normalizeTime(d.start_time) === normSelectedStart && normalizeTime(d.end_time) === normSelectedEnd)
                .map(d => d.id);

            if (idsToDelete.length > 0) {
                const { error: deleteError } = await supabase
                    .from("exam_duties")
                    .delete()
                    .in("id", idsToDelete);
                if (deleteError) throw deleteError;
            }

            const inserts = duties.map(d => ({
                exam_id: selectedExam,
                room_id: d.room_id,
                teacher_id: d.teacher_id,
                exam_date: selectedDate,
                start_time,
                end_time
            }));

            if (inserts.length > 0) {
                const { error } = await supabase.from("exam_duties").insert(inserts);
                if (error) throw error;
            }
            
            toast.success("Duties saved successfully");
            fetchDuties();
        } catch {
            toast.error("Failed to save duties");
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateGuestDuties = (guestId: string, count: number) => {
        setGuestTeachers(prev => prev.map(g => g.id === guestId ? { ...g, duties: Math.max(0, count) } : g));
    };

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
        } catch { return t; }
    };

    const formatDate = (d: string) => {
        try {
            if (!d) return "";
            const date = new Date(d + "T00:00:00");
            if (isNaN(date.getTime())) return d;
            return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
        } catch { return d; }
    };

    const getShiftName = useCallback((shiftStr: string, index?: number) => {
        if (!shiftStr) return "";
        const [startTime, endTime] = shiftStr.split("||");
        const normTime = (t: string) => (t || "").substring(0, 5);

        let shiftName = "";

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
                console.warn("[ExamDutiesTab] Failed to parse localStorage shift label:", storageErr);
            }
        }

        if (shiftName) {
            const cleanName = shiftName.replace(/\s*\([\d:APMapm\s\-–—to]+\)\s*$/i, "").trim();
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
    }, [selectedExam, examConfig, availableShifts]);

    const getAvailableTeachers = (roomId: string) => {
        const assignedTeacherIds = new Set(duties.map(d => d.teacher_id));
        const inThisRoom = new Set(duties.filter(d => d.room_id === roomId).map(d => d.teacher_id));
        return teachers.filter(t => !assignedTeacherIds.has(t.id) || inThisRoom.has(t.id));
    };

    const shiftSubjectsSummary = useMemo(() => {
        const seen = new Set<string>();
        const result: { class_name: string; subject_name: string; teacher_names: string[] }[] = [];
        examSchedules.forEach(es => {
            const cls = classes.find(c => c.id === es.class_id);
            const sub = subjects.find(s => s.id === es.subject_id);
            const key = `${es.class_id}-${es.subject_id}`;
            if (!seen.has(key) && cls && sub) {
                seen.add(key);

                const matchingRoutines = routines.filter(r => r.class_id === es.class_id && r.subject_id === es.subject_id);
                const teacherIds = Array.from(new Set(matchingRoutines.map(r => r.teacher_id)));
                const names = teacherIds
                    .map(tid => teachers.find(t => t.id === tid)?.name)
                    .filter((name): name is string => !!name);

                result.push({ 
                    class_name: cls.name, 
                    subject_name: sub.name,
                    teacher_names: names
                });
            }
        });
        return result;
    }, [examSchedules, classes, subjects, routines, teachers]);

    const handlePrint = () => {
        const dateObj = new Date(selectedDate + 'T00:00:00');
        const dayName = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleDateString('en-GB', { weekday: 'long' })
            : '';
        const formattedDateStr = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()
            : selectedDate;
        const subtitleDateStr = !isNaN(dateObj.getTime())
            ? dateObj.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
            : selectedDate;

        const currentShiftName = getShiftName(selectedShift);
        const shiftTimeFormatted = shiftTimes[0] && shiftTimes[1] ? `${formatTime(shiftTimes[0])} — ${formatTime(shiftTimes[1])}` : "";

        // Build table rows HTML
        let tableRowsHtml = "";
        if (printRows.length > 0) {
            printRows.forEach((row, roomIdx) => {
                row.teachers.forEach((teacher, tIdx) => {
                    tableRowsHtml += "<tr>";
                    if (tIdx === 0) {
                        tableRowsHtml += `<td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 500; font-size: 10pt;" rowspan="${row.teachers.length}">${(roomIdx + 1).toString().padStart(2, '0')}</td>`;
                        tableRowsHtml += `<td style="text-align: center; font-weight: 600; font-size: 11pt; color: var(--p-ink);" rowspan="${row.teachers.length}">${escapeHtml(row.roomName)}</td>`;
                        tableRowsHtml += `<td rowspan="${row.teachers.length}">${row.classText}</td>`;
                        tableRowsHtml += `<td rowspan="${row.teachers.length}">${row.subjectText}</td>`;
                    }
                    tableRowsHtml += `<td style="font-weight: 500; font-size: 10pt; color: var(--p-ink);">${escapeHtml(teacher.name)}</td>`;
                    tableRowsHtml += `<td style="border-bottom: 0.5pt dashed var(--p-hair);"></td>`;
                    tableRowsHtml += "</tr>";
                });
            });
        } else {
            tableRowsHtml = `<tr><td colspan="6" style="padding: 16px; text-align: center; color: var(--p-ink-3);">No duties assigned for this session</td></tr>`;
        }

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const shiftSegment = currentShiftName
            ? `${currentShiftName}${shiftTimeFormatted ? ` (${shiftTimeFormatted})` : ''}`
            : '';
        const rosterYear =
            (!isNaN(dateObj.getTime()) ? String(dateObj.getFullYear()) : "") ||
            String(schoolInfo?.current_academic_year || new Date().getFullYear());
        const cleanedExamName = (selectedExamName || "").trim();
        const hasYearInName = Boolean(rosterYear && cleanedExamName.includes(rosterYear));
        const rosterTitle = [
            cleanedExamName,
            "HALL GUARD DUTY ROSTER",
            hasYearInName ? "" : rosterYear,
        ]
            .filter(Boolean)
            .join(" ");
        const dateLine = [dayName, subtitleDateStr].filter(Boolean).join(", ");
        const subtitleText = [dateLine, shiftSegment].filter(Boolean).join(" • ");
        const titleHtml = renderDocTitle(rosterTitle, subtitleText);
        const footerHtml = renderDocFooter({
            docNo: `DUTY-ROSTER-${selectedDate || "SESSION"}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <table class="pd-table" style="margin-top: 10px; margin-bottom: 16px;">
                    <thead>
                        <tr>
                            <th style="width: 36px; text-align: center;">Sl.</th>
                            <th style="width: 58px; text-align: center;">Hall</th>
                            <th style="width: 19%;">Class</th>
                            <th style="width: 21%;">Subject</th>
                            <th>Invigilator Name</th>
                            <th style="width: 135px; text-align: center;">Signature</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                </table>

                <div style="margin-top: 14px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Hall Guard Duty - ${formattedDateStr}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
            extraCss: `
                .pd-doc-title {
                    font-size: 14pt !important;
                    font-weight: 700 !important;
                    text-transform: none !important;
                    letter-spacing: 0.04em !important;
                    line-height: 1.3 !important;
                }
                .pd-doc-subtitle {
                    font-size: 9.5pt !important;
                    font-weight: 660 !important;
                    color: var(--p-ink-2) !important;
                    margin-top: 1.2mm !important;
                }
                .pd-table {
                    font-size: 10pt !important;
                }
                .pd-table th {
                    font-size: 9.5pt !important;
                    font-weight: 600 !important;
                    padding: 2.2mm 2.4mm !important;
                    letter-spacing: 0.03em !important;
                }
                .pd-table td {
                    font-size: 10pt !important;
                    padding: 2.2mm 2.4mm !important;
                    line-height: 1.4 !important;
                }
            `
        });
        printHtml(fullHtml);
    };

    const handlePrintTotalDutyCounts = () => {
        if (!selectedExam) {
            toast.error("Please select an exam first");
            return;
        }

        const examDutyRate = Number(schoolInfo?.exam_duty_rate) || 0;
        const hasRate = examDutyRate > 0;

        // 1. Regular assigned teachers
        const regularEntries = teachers
            .filter(t => (liveDutyCounts[t.id] || 0) > 0)
            .map(t => ({
                id: t.id,
                name: t.name,
                designation: t.designation || "—",
                phone: t.phone || "—",
                count: liveDutyCounts[t.id] || 0,
                isGuest: false,
            }));

        // 2. Configured Guest invigilators from Settings
        const guestEntries = guestTeachers
            .filter(g => g.duties > 0)
            .map(g => ({
                id: g.id,
                name: g.name,
                designation: g.designation || "Guest Invigilator",
                phone: g.phone || "—",
                count: g.duties,
                isGuest: true,
            }));

        const combinedEntries = [...regularEntries, ...guestEntries];
        const totalDuties = combinedEntries.reduce((sum, item) => sum + item.count, 0);
        const grandTotalAmount = totalDuties * examDutyRate;

        const examDateRangeText = availableDates.length > 0
            ? (availableDates.length === 1 
                ? formatDate(availableDates[0]) 
                : `${formatDate(availableDates[0])} — ${formatDate(availableDates[availableDates.length - 1])}`)
            : "";

        const tableRowsHtml = combinedEntries.map((t, index) => {
            const amount = t.count * examDutyRate;
            return `
                <tr>
                    <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${(index + 1).toString().padStart(2, "0")}</td>
                    <td style="font-weight: 600; color: var(--p-ink);">${escapeHtml(t.name)}${t.isGuest ? ' <span style="font-size: 8pt; color: var(--p-accent); font-weight: 700; border: 0.5pt solid var(--p-accent); padding: 1px 4px; border-radius: 3px;">Guest</span>' : ''}</td>
                    <td style="text-align: center; font-weight: 700; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${t.count}</td>
                    ${hasRate ? `
                    <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${examDutyRate}</td>
                    <td style="text-align: right; font-weight: 700; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${amount.toLocaleString()}</td>
                    ` : ""}
                    <td style="width: 180px; min-width: 175px; border-bottom: 0.5pt dashed var(--p-hair);"></td>
                </tr>
            `;
        }).join("");

        const reportTitle = hasRate ? "EXAMINATION DUTY & REMUNERATION BILL" : "EXAMINATION DUTY SUMMARY";

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const titleHtml = renderDocTitle(reportTitle, `${selectedExamName}${examDateRangeText ? ` • ${examDateRangeText}` : ""}`);
        const sigHtml = renderSignatureBlocks([
            { title: "Prepared By" },
            { title: "Exam Controller" },
            { title: "Principal / Headmaster", name: schoolInfo?.principal_name || undefined }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `DUTY-BILL-${selectedExam.substring(0, 8).toUpperCase()}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <table class="pd-table" style="margin-top: 10px; margin-bottom: 16px;">
                    <thead>
                        <tr>
                            <th style="width: 48px; text-align: center;">Sl.</th>
                            <th>Teacher Name</th>
                            <th style="width: 90px; text-align: center;">Duties</th>
                            ${hasRate ? `
                            <th style="width: 100px; text-align: right;">Rate (BDT)</th>
                            <th style="width: 120px; text-align: right;">Amount (BDT)</th>
                            ` : ""}
                            <th style="width: 180px; min-width: 175px; text-align: center;">Signature</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRowsHtml}
                    </tbody>
                    <tfoot>
                        <tr class="pd-total-row">
                            <td colspan="2" style="text-align: right; padding-right: 12px;">GRAND TOTAL</td>
                            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${totalDuties}</td>
                            ${hasRate ? `
                            <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">—</td>
                            <td style="text-align: right; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">${grandTotalAmount.toLocaleString()}</td>
                            ` : ""}
                            <td></td>
                        </tr>
                    </tfoot>
                </table>

                ${hasRate && grandTotalAmount > 0 ? `<div style="font-size: 9pt; color: var(--p-ink-2); margin-bottom: 14px;"><strong>Total Amount in Words:</strong> ${escapeHtml(amountInWords(grandTotalAmount))}</div>` : ""}

                <div style="margin-top: 32px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 16px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `${reportTitle} - ${selectedExamName}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
            extraCss: `
                .pd-doc-title {
                    font-size: 14pt !important;
                    font-weight: 700 !important;
                    letter-spacing: 0.04em !important;
                    line-height: 1.3 !important;
                }
                .pd-doc-subtitle {
                    font-size: 9.5pt !important;
                    font-weight: 400 !important;
                    color: var(--p-ink-2) !important;
                    margin-top: 1.2mm !important;
                }
                .pd-table {
                    font-size: 10pt !important;
                }
                .pd-table th {
                    font-size: 9.5pt !important;
                    font-weight: 600 !important;
                    padding: 2.4mm 3mm !important;
                    letter-spacing: 0.03em !important;
                }
                .pd-table td {
                    font-size: 10pt !important;
                    padding: 2.5mm 3.2mm !important;
                }
            `
        });
        printHtml(fullHtml);
    };

    // Print Individual Teacher Duty Slip
    const handlePrintTeacherDutySlip = (t: TeacherInfo) => {
        if (!selectedExam) return;
        const teacherDuties = getTeacherDuties(t.id);
        if (teacherDuties.length === 0) {
            toast.warning(`No duties found for ${t.name}`);
            return;
        }

        const examDutyRate = Number(schoolInfo?.exam_duty_rate) || 0;
        const hasRate = examDutyRate > 0;
        const totalRemuneration = teacherDuties.length * examDutyRate;

        const examDateRangeText = availableDates.length > 0
            ? (availableDates.length === 1 
                ? formatDate(availableDates[0]) 
                : `${formatDate(availableDates[0])} — ${formatDate(availableDates[availableDates.length - 1])}`)
            : "";

        const dutyRowsHtml = teacherDuties.map((d) => {
            const dateObj = new Date(d.date + 'T00:00:00');
            const dayName = !isNaN(dateObj.getTime()) ? dateObj.toLocaleDateString('en-GB', { weekday: 'long' }) : '—';
            return `
                <tr>
                    <td style="text-align: center; font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-weight: 700;">${d.sl.toString().padStart(2, '0')}</td>
                    <td style="font-weight: 700;">${formatDate(d.date)}</td>
                    <td style="text-align: center;">${dayName}</td>
                    <td style="text-align: center;">
                        <div style="font-weight: 700;">${escapeHtml(getShiftName(d.startTime + '||' + d.endTime))}</div>
                        <div style="font-size: 8pt; color: var(--p-ink-2); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">(${formatTime(d.startTime)} — ${formatTime(d.endTime)})</div>
                    </td>
                    <td style="text-align: center; font-weight: 700; font-size: 11pt; color: var(--p-ink);">${escapeHtml(d.roomName)}</td>
                    <td style="width: 150px; min-width: 140px; border-bottom: 0.5pt dashed var(--p-hair);"></td>
                </tr>
            `;
        }).join('');

        const headerHtml = renderCompactHeader(schoolInfo, { centered: true });
        const titleHtml = renderDocTitle("TEACHER DUTY SCHEDULE & VOUCHER", `${selectedExamName}${examDateRangeText ? ` • ${examDateRangeText}` : ""}`);
        const sigHtml = renderSignatureBlocks([
            { title: "Teacher's Signature" },
            { title: "Exam Controller" },
            { title: "Head of Institute", name: schoolInfo?.principal_name || undefined }
        ]);
        const footerHtml = renderDocFooter({
            docNo: `SLIP-${t.name.toUpperCase().replace(/\s+/g, '-')}`,
            timestamp: new Date().toLocaleString(),
            website: schoolInfo?.website || undefined,
        });

        const bodyHtml = `
                ${headerHtml}
                ${titleHtml}

                <div class="pd-meta-row" style="margin-bottom: 10px;">
                    <div>
                        <div>Teacher: <strong style="color: var(--p-ink); font-size: 11pt;">${escapeHtml(t.name)}</strong></div>
                        <div style="font-size: 9.5pt; color: var(--p-ink-2); margin-top: 2px;">Designation: <strong>${escapeHtml(t.designation || "—")}</strong> &nbsp;|&nbsp; Contact: <strong>${escapeHtml(t.phone || "—")}</strong></div>
                    </div>
                    <div style="text-align: right;">
                        <div>Total Duties: <strong style="color: var(--p-ink); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums; font-size: 12pt;">${teacherDuties.length}</strong></div>
                        ${hasRate ? `<div style="font-size: 9.5pt; color: var(--p-ink-2); margin-top: 2px;">Rate: BDT ${examDutyRate} &nbsp;|&nbsp; Total: <strong style="color: var(--p-accent); font-family: var(--p-font-sans, 'Google Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif); font-variant-numeric: tabular-nums;">BDT ${totalRemuneration.toLocaleString()}</strong></div>` : ''}
                    </div>
                </div>

                <table class="pd-table" style="margin-bottom: 16px;">
                    <thead>
                        <tr>
                            <th style="width: 44px; text-align: center;">Sl.</th>
                            <th style="width: 125px;">Exam Date</th>
                            <th style="width: 95px; text-align: center;">Day</th>
                            <th style="width: 155px; text-align: center;">Shift / Time</th>
                            <th style="text-align: center;">Assigned Hall / Room</th>
                            <th style="width: 150px; min-width: 140px; text-align: center;">Signature</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${dutyRowsHtml}
                    </tbody>
                </table>

                ${hasRate && totalRemuneration > 0 ? `<div style="font-size: 9pt; color: var(--p-ink-2); margin-bottom: 14px;"><strong>Payable in Words:</strong> ${escapeHtml(amountInWords(totalRemuneration))}</div>` : ""}

                <div style="margin-top: 32px;">
                    ${sigHtml}
                </div>
                <div style="margin-top: 16px;">
                    ${footerHtml}
                </div>
        `;

        const fullHtml = wrapInPrintHtml({
            title: `Teacher Duty Schedule - ${t.name}`,
            orientation: "portrait",
            theme: "minimal",
            minimalVariant: "flow",
            school: schoolInfo,
            body: bodyHtml,
            extraCss: `
                .pd-doc-title {
                    font-size: 14pt !important;
                    font-weight: 700 !important;
                    letter-spacing: 0.04em !important;
                }
                .pd-doc-subtitle {
                    font-size: 9.5pt !important;
                    font-weight: 400 !important;
                    color: var(--p-ink-2) !important;
                    margin-top: 1.2mm !important;
                }
                .pd-table {
                    font-size: 10pt !important;
                }
                .pd-table th {
                    font-size: 9.5pt !important;
                    font-weight: 600 !important;
                    padding: 2.2mm 2.8mm !important;
                }
                .pd-table td {
                    font-size: 10pt !important;
                    padding: 2.2mm 2.8mm !important;
                }
            `
        });
        printHtml(fullHtml);
    };

    const selectedExamName = exams.find(e => e.id === selectedExam)?.name || "";
    const shiftTimes = selectedShift ? selectedShift.split("||") : ["", ""];
    const examDutyRate = Number(schoolInfo?.exam_duty_rate) || 0;
    const hasDutyRate = examDutyRate > 0;
    const regularTotalDuties = Object.values(liveDutyCounts).reduce((sum, c) => sum + (c || 0), 0);
    const guestTotalDuties = guestTeachers.reduce((sum, g) => sum + (g.duties || 0), 0);
    const grandTotalDutyCount = regularTotalDuties + guestTotalDuties;
    const grandTotalRemuneration = grandTotalDutyCount * examDutyRate;

    // Build print rows data
    const printRows = useMemo(() => {
        const rows: {
            roomName: string;
            classText: string;
            subjectText: string;
            teachers: { name: string; designation: string; phone: string }[];
        }[] = [];

        const detailsToShow = roomDutyDetails.length > 0 ? roomDutyDetails : rooms
            .filter(r => duties.some(d => d.room_id === r.id))
            .map(r => ({
                room: r,
                seatedClasses: [] as RoomDutyDetail["seatedClasses"],
                examSubjects: [] as RoomDutyDetail["examSubjects"],
                assignedTeachers: duties.filter(d => d.room_id === r.id).map(d => d.teacher_id),
            }));

        detailsToShow.forEach(detail => {
            if (detail.assignedTeachers.length === 0) return;

            const classText = detail.seatedClasses.length > 0
                ? detail.seatedClasses.map(sc =>
                    `${escapeHtml(sc.class_name)}${sc.section_name ? ` (${escapeHtml(sc.section_name)})` : ""}`
                ).join("<br />")
                : "—";

            // Group subjects by class name
            const classOrder: string[] = [];
            const subjectsByClass = new Map<string, { className: string; subjects: string[] }>();

            // Preserve class order matching seatedClasses
            detail.seatedClasses.forEach(sc => {
                const key = sc.class_name.trim();
                if (key && !classOrder.includes(key)) {
                    classOrder.push(key);
                }
            });

            // Group subjects and deduplicate
            detail.examSubjects.forEach(es => {
                const key = es.class_name.trim();
                if (!subjectsByClass.has(key)) {
                    subjectsByClass.set(key, {
                        className: es.class_name.trim(),
                        subjects: []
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
            classOrder.forEach(key => {
                const group = subjectsByClass.get(key);
                if (group && group.subjects.length > 0) {
                    group.subjects.forEach(sub => {
                        subjectLines.push(`${escapeHtml(group.className)}: ${escapeHtml(sub)}`);
                    });
                }
            });

            const subjectText = subjectLines.length > 0 ? subjectLines.join("<br />") : "—";

            const teacherList = detail.assignedTeachers.map(tid => {
                const t = teachers.find(x => x.id === tid);
                return {
                    name: t?.name || "Unknown",
                    designation: t?.designation || "—",
                    phone: t?.phone || "—",
                };
            });

            rows.push({
                roomName: detail.room.name,
                classText,
                subjectText,
                teachers: teacherList,
            });
        });

        return rows;
    }, [roomDutyDetails, rooms, duties, teachers]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center gap-2 bg-card p-3 sm:p-4 rounded-lg border border-border">
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                    <Select value={selectedExam} onValueChange={setSelectedExam}>
                        <SelectTrigger className="w-full sm:w-[165px] h-9 text-xs">
                            <SelectValue placeholder="Select Exam" />
                        </SelectTrigger>
                        <SelectContent>
                            {exams.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
                        </SelectContent>
                    </Select>

                    <Select value={selectedDate} onValueChange={setSelectedDate} disabled={!selectedExam || availableDates.length === 0}>
                        <SelectTrigger className="w-full sm:w-[140px] h-9 text-xs">
                            <SelectValue placeholder="Select Date" />
                        </SelectTrigger>
                        <SelectContent>
                            {availableDates.map(d => (
                                <SelectItem key={d} value={d}>{formatDate(d)}</SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Select value={selectedShift} onValueChange={setSelectedShift} disabled={!selectedDate || availableShifts.length === 0}>
                        <SelectTrigger className="w-full sm:w-[205px] h-9 text-xs">
                            <SelectValue placeholder="Select Shift" />
                        </SelectTrigger>
                        <SelectContent>
                            {availableShifts.map((s, idx) => {
                                const sTimes = s.split("||");
                                const timeStr = sTimes[0] && sTimes[1] ? ` (${formatTime(sTimes[0])} – ${formatTime(sTimes[1])})` : "";
                                return (
                                    <SelectItem key={s} value={s}>
                                        {getShiftName(s, idx)}{timeStr}
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>
                </div>

                <div className="w-full lg:w-auto lg:ml-auto flex flex-wrap lg:flex-nowrap gap-1.5 items-center">
                    {selectedShift && (
                        <Button
                            variant="outline"
                            onClick={handleAutoAssignFairDuties}
                            className="w-full sm:w-auto h-9 px-2.5 rounded-md text-xs shadow-none border-border transition-all duration-200 gap-1.5 whitespace-nowrap"
                        >
                            <Sparkles className="h-3.5 w-3.5 text-primary" /> Auto Assign
                        </Button>
                    )}
                    {selectedShift && duties.length > 0 && (
                        <Button
                            variant="outline"
                            onClick={openShiftNotifyDialog}
                            disabled={notifying}
                            className="w-full sm:w-auto h-9 px-2.5 rounded-md text-xs shadow-none border-border transition-all duration-200 gap-1.5 whitespace-nowrap"
                        >
                            {notifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquare className="h-3.5 w-3.5" />}
                            Notify
                        </Button>
                    )}
                    {selectedShift && duties.length > 0 && (
                        <Button variant="outline" onClick={handlePrint} className="w-full sm:w-auto h-9 px-2.5 rounded-md text-xs shadow-none border-border transition-all duration-200 gap-1.5 whitespace-nowrap" >
                            <Printer className="h-3.5 w-3.5" /> Print Duty List
                        </Button>
                    )}
                    {selectedExam && (
                        <Button variant="outline" onClick={handlePrintTotalDutyCounts} className="w-full sm:w-auto h-9 px-2.5 rounded-md text-xs shadow-none border-border transition-all duration-200 gap-1.5 whitespace-nowrap" title={hasDutyRate ? "Print Total Duty & Remuneration Bill" : "Print Total Duty Counts Report"} >
                            <Printer className="h-3.5 w-3.5" /> {hasDutyRate ? "Print Duty Bill" : "Print Total Duties"}
                        </Button>
                    )}
                    <Button onClick={handleSave} disabled={!selectedShift || saving} className="w-full sm:w-auto h-9 px-3 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 text-xs shadow-none transition-all duration-200 whitespace-nowrap" >
                        <Save className="mr-1.5 h-3.5 w-3.5" /> Save Duties
                    </Button>
                </div>
            </div>

            {selectedExam && availableDates.length === 0 && schedules.length === 0 && (
                <div className="flex items-start gap-2 p-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] text-sm">
                    <AlertTriangle className="h-4 w-4 text-[var(--warning)] mt-0.5 shrink-0" />
                    <span className="text-[var(--warning-text)]">
                        No exam schedule found for this exam. Please create an exam schedule with shifts first from 
                        <strong> Examination → Exam Schedule</strong>.
                    </span>
                </div>
            )}

            {selectedShift && (
                <>
                    {/* Subject summary for this shift */}
                    {shiftSubjectsSummary.length > 0 && (
                        <Card className="shadow-none rounded-lg bg-[var(--info-bg)] border-[var(--info-border)]">
                            <CardContent className="py-3 px-4">
                                <p className="text-xs font-semibold text-[var(--info-text)] mb-2">Subjects in this shift:</p>
                                <div className="flex flex-wrap gap-2">
                                    {shiftSubjectsSummary.map((s, idx) => {
                                        const teacherSuffix = s.teacher_names.length > 0 
                                            ? ` (${s.teacher_names.join(", ")})` 
                                             : "";
                                        return (
                                            <Badge key={idx} variant="info" className="text-xs">
                                                {s.class_name}: {s.subject_name}{teacherSuffix}
                                            </Badge>
                                        );
                                    })}
                                </div>
                            </CardContent>
                        </Card>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="md:col-span-2 space-y-4">
                            <h3 className="font-semibold text-lg flex items-center gap-2">
                                <UserCheck className="h-5 w-5 text-primary" /> Assign Invigilators
                            </h3>
                            <div className="grid gap-4 sm:grid-cols-2">
                                {(roomDutyDetails.length > 0 ? roomDutyDetails : rooms.map(r => ({
                                    room: r,
                                    seatedClasses: [] as RoomDutyDetail["seatedClasses"],
                                    examSubjects: [] as RoomDutyDetail["examSubjects"],
                                    assignedTeachers: duties.filter(d => d.room_id === r.id).map(d => d.teacher_id),
                                }))).map(detail => {
                                    const roomDutiesList = duties.filter(d => d.room_id === detail.room.id);
                                    const availableForRoom = getAvailableTeachers(detail.room.id)
                                        .filter(t => !roomDutiesList.some(d => d.teacher_id === t.id));
                                        
                                    return (
                                        <Card key={detail.room.id} className="shadow-none border-border rounded-lg">
                                            <CardHeader className="py-3 bg-muted/30 border-b border-border rounded-t-2xl">
                                                <CardTitle className="text-sm">{detail.room.name}</CardTitle>
                                                {detail.seatedClasses.length > 0 && (
                                                    <div className="flex flex-wrap gap-1 mt-1.5">
                                                        {detail.seatedClasses.map((sc, idx) => (
                                                            <Badge key={idx} variant="outline" className="text-[10px] border-border font-normal px-1.5 py-0">
                                                                {sc.class_name}{sc.section_name ? ` (${sc.section_name})` : ""} — {sc.allocated_students} students
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                )}
                                                {detail.examSubjects.length > 0 && (
                                                     <div className="flex flex-wrap gap-1 mt-1">
                                                         {(() => {
                                                             const grouped = new Map<string, { className: string; subjects: string[] }>();
                                                             detail.examSubjects.forEach(es => {
                                                                 const key = es.class_name.trim();
                                                                 if (!grouped.has(key)) {
                                                                     grouped.set(key, { className: es.class_name.trim(), subjects: [] });
                                                                 }
                                                                 const sub = es.subject_name.trim();
                                                                 if (sub && !grouped.get(key)!.subjects.includes(sub)) {
                                                                     grouped.get(key)!.subjects.push(sub);
                                                                 }
                                                             });
                                                             return Array.from(grouped.values()).flatMap((g, idx) => 
                                                                 g.subjects.map((sub, sIdx) => (
                                                                     <Badge key={`${idx}-${sIdx}`} className="text-[10px] bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-0 font-normal px-1.5 py-0">
                                                                         {g.className}: {sub}
                                                                     </Badge>
                                                                 ))
                                                             );
                                                         })()}
                                                     </div>
                                                 )}
                                            </CardHeader>
                                            <CardContent className="pt-4 space-y-3">
                                                <div className="flex flex-wrap gap-2 min-h-[28px]">
                                                    {roomDutiesList.map(d => {
                                                        const teacher = teachers.find(t => t.id === d.teacher_id);
                                                        const count = liveDutyCounts[d.teacher_id] || 0;
                                                        return (
                                                            <Badge key={d.teacher_id} variant="secondary" className="inline-flex items-center gap-1.5 py-1 pl-2.5 pr-1 text-xs font-medium">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => teacher && setSelectedTeacherForModal(teacher)}
                                                                    className="text-left cursor-pointer"
                                                                    title="Click to view all duties for this teacher"
                                                                >
                                                                    {teacher?.name || "Unknown"}
                                                                </button>
                                                                <span 
                                                                    className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-background text-foreground border border-border shadow-xs cursor-pointer"
                                                                    onClick={() => teacher && setSelectedTeacherForModal(teacher)}
                                                                    title={`${count} total ${count === 1 ? "duty" : "duties"}. Click to view.`}
                                                                >
                                                                    {count}
                                                                </span>
                                                                <button 
                                                                    type="button"
                                                                    onClick={() => handleRemoveTeacher(detail.room.id, d.teacher_id)}
                                                                    className="ml-0.5 hover:bg-destructive hover:text-destructive-foreground rounded-full min-h-[28px] min-w-[28px] sm:min-h-0 sm:min-w-0 sm:h-4 sm:w-4 inline-flex items-center justify-center text-xs transition-colors"
                                                                    title="Remove teacher from this room"
                                                                >
                                                                    ×
                                                                </button>
                                                            </Badge>
                                                        );
                                                    })}
                                                    {roomDutiesList.length === 0 && <span className="text-xs text-muted-foreground italic">No teachers assigned</span>}
                                                </div>
                                                
                                                <Select 
                                                    key={`${detail.room.id}-${selectKeyRef.current}`}
                                                    onValueChange={(val) => handleAssignTeacher(detail.room.id, val)}
                                                >
                                                    <SelectTrigger className="h-10 sm:h-8 text-xs">
                                                        <SelectValue placeholder="Add Teacher..." />
                                                    </SelectTrigger>
                                                    <SelectContent className="rounded-lg">
                                                        {availableForRoom.length === 0 ? (
                                                            <SelectItem value="_none" disabled className="text-xs text-muted-foreground">
                                                                No available teachers
                                                            </SelectItem>
                                                        ) : (
                                                            availableForRoom.map(t => {
                                                                const count = liveDutyCounts[t.id] || 0;
                                                                return (
                                                                    <SelectItem key={t.id} value={t.id} className="text-xs cursor-pointer">
                                                                        <div className="flex items-center justify-between w-full gap-3">
                                                                            <span>{t.name}</span>
                                                                            <span className="text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border/50">
                                                                                {count} {count === 1 ? "duty" : "duties"}
                                                                            </span>
                                                                        </div>
                                                                    </SelectItem>
                                                                );
                                                            })
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <Card className="shadow-none border-border sticky top-4 rounded-lg">
                                <CardHeader className="py-3 px-4 bg-muted/30 border-b border-border rounded-t-2xl flex flex-row items-center justify-between space-y-0">
                                    <div className="space-y-0.5">
                                        <CardTitle className="text-sm font-semibold">Total Duty Counts</CardTitle>
                                        {hasDutyRate && (
                                            <p className="text-[11px] text-muted-foreground">
                                                Rate: <span className="font-sans tabular-nums font-bold text-foreground">BDT {examDutyRate}</span> / Duty
                                            </p>
                                        )}
                                    </div>
                                    <Button variant="outline" size="sm" onClick={handlePrintTotalDutyCounts} className="h-10 sm:h-8 px-3 sm:px-2.5 text-xs gap-1.5 shadow-none border-border hover:bg-background transition-colors" title={hasDutyRate ? "Print Total Duty & Remuneration Bill" : "Print Total Duty Counts"} >
                                        <Printer className="h-3.5 w-3.5" />
                                        Print
                                    </Button>
                                </CardHeader>
                                
                                {hasDutyRate && (
                                    <div className="px-4 py-2.5 bg-[var(--success-bg)] border-b border-[var(--success-border)] flex items-center justify-between">
                                        <div className="flex items-center gap-1.5 text-xs text-[var(--success-text)] font-medium">
                                            <Coins className="h-3.5 w-3.5" />
                                            <span>Total Payable Bill</span>
                                        </div>
                                        <span className="text-xs font-sans tabular-nums font-bold text-[var(--success-text)]">
                                            BDT {grandTotalRemuneration.toLocaleString()}
                                        </span>
                                    </div>
                                )}

                                <CardContent className="p-0">
                                    <div className="max-h-[520px] overflow-y-auto">
                                        <Table variant="plain">
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>Teacher</TableHead>
                                                    <TableHead className="text-center w-16">Duties</TableHead>
                                                    {hasDutyRate && <TableHead className="text-right w-24">Amount</TableHead>}
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {/* Regular Staff Teachers */}
                                                {teachers.map(t => {
                                                    const count = liveDutyCounts[t.id] || 0;
                                                    const amount = count * examDutyRate;
                                                    return (
                                                        <TableRow 
                                                            key={t.id}
                                                            onClick={() => setSelectedTeacherForModal(t)}
                                                            className="cursor-pointer hover:bg-muted/50 transition-colors group"
                                                            title="Click to view detailed duty schedule"
                                                        >
                                                            <TableCell className="text-xs font-medium group-hover:text-primary transition-colors">
                                                                {t.name}
                                                            </TableCell>
                                                            <TableCell className="text-center font-mono text-xs font-semibold">
                                                                {count}
                                                            </TableCell>
                                                            {hasDutyRate && (
                                                                <TableCell className="text-right font-mono text-xs font-semibold text-foreground">
                                                                    {amount > 0 ? `BDT ${amount.toLocaleString()}` : "—"}
                                                                </TableCell>
                                                            )}
                                                        </TableRow>
                                                    );
                                                })}

                                                {/* Guest / External Invigilators (Configured in Settings) */}
                                                {guestTeachers.length > 0 && (
                                                    <>
                                                        <TableRow className="bg-[var(--warning-bg)] border-y border-[var(--warning-border)]">
                                                            <TableCell colSpan={hasDutyRate ? 3 : 2} className="py-1.5 px-3">
                                                                <div className="flex items-center justify-between">
                                                                    <span className="text-[11px] font-bold text-[var(--warning-text)] uppercase tracking-wider flex items-center gap-1.5">
                                                                        <Users className="h-3 w-3" /> Guest Invigilators (Settings)
                                                                    </span>
                                                                    <Link href="/settings?tab=duty" className="text-[10px] text-[var(--warning-text)] hover:opacity-80 transition-opacity">
                                                                        Edit in Settings
                                                                    </Link>
                                                                </div>
                                                            </TableCell>
                                                        </TableRow>
                                                        {guestTeachers.map((g) => {
                                                            const amount = g.duties * examDutyRate;
                                                            return (
                                                                <TableRow key={g.id} className="hover:bg-[var(--warning-bg)]/50">
                                                                    <TableCell className="text-xs font-medium">
                                                                        <div className="flex items-center gap-1.5 flex-wrap">
                                                                            <span>{g.name}</span>
                                                                            <span className="text-[10px] font-bold text-[var(--warning-text)] bg-[var(--warning-bg)] border border-[var(--warning-border)] px-1.5 py-0.2 rounded">
                                                                                Guest
                                                                            </span>
                                                                        </div>
                                                                    </TableCell>
                                                                    <TableCell className="text-center">
                                                                        <Input type="number" min="0" value={g.duties} onChange={(e) => handleUpdateGuestDuties(g.id, parseInt(e.target.value) || 0)}
 className="h-10 sm:h-7 w-14 sm:w-12 mx-auto text-xs font-sans tabular-nums font-bold text-center bg-card rounded px-1"
 title="Adjust duties for this exam"
 />
                                                                    </TableCell>
                                                                    {hasDutyRate && (
                                                                        <TableCell className="text-right font-sans tabular-nums text-xs font-semibold text-foreground">
                                                                            {amount > 0 ? `BDT ${amount.toLocaleString()}` : "—"}
                                                                        </TableCell>
                                                                    )}
                                                                </TableRow>
                                                            );
                                                        })}
                                                    </>
                                                )}

                                                {teachers.length === 0 && guestTeachers.length === 0 && (
                                                    <TableRow>
                                                        <TableCell colSpan={hasDutyRate ? 3 : 2} className="text-center text-xs py-4 text-muted-foreground italic">
                                                            No teachers found
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </TableBody>
                                            <TableFooter>
                                                <TableRow className="bg-muted/50 border-t-2 border-border font-bold">
                                                    <TableCell className="text-xs font-bold">Grand Total</TableCell>
                                                    <TableCell className="text-center font-mono text-xs font-bold">
                                                        {grandTotalDutyCount}
                                                    </TableCell>
                                                    {hasDutyRate && (
                                                        <TableCell className="text-right font-mono text-xs font-bold text-[var(--success-text)]">
                                                            BDT {grandTotalRemuneration.toLocaleString()}
                                                        </TableCell>
                                                    )}
                                                </TableRow>
                                            </TableFooter>
                                        </Table>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </>
            )}

            {/* Individual Teacher Duty Schedule Modal */}
            <Dialog open={!!selectedTeacherForModal} onOpenChange={(open) => !open && setSelectedTeacherForModal(null)}>
                <DialogContent className="sm:max-w-3xl w-full p-0 gap-0 overflow-hidden border-border ">
                    {selectedTeacherForModal && (() => {
                        const t = selectedTeacherForModal;
                        const tDuties = getTeacherDuties(t.id);
                        const tRemuneration = tDuties.length * examDutyRate;
                        return (
                            <div className="flex flex-col max-h-[85vh]">
                                <DialogHeader className="p-5 pr-14 bg-muted/40 border-b border-border space-y-0">
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="space-y-1">
                                            <DialogTitle className="text-lg font-bold flex items-center gap-2">
                                                <span>{t.name}</span>
                                                <Badge variant="outline" className="text-xs font-medium border-border/80 bg-background/50">
                                                    {t.designation || "Teacher"}
                                                </Badge>
                                            </DialogTitle>
                                            <DialogDescription className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                                                <span>Exam: <strong className="text-foreground">{selectedExamName || "Selected Exam"}</strong></span>
                                                {t.phone && <span>• Phone: <strong className="text-foreground">{t.phone}</strong></span>}
                                                {hasDutyRate && (
                                                    <span>• Remuneration: <strong className="text-[var(--success-text)] font-mono">BDT {tRemuneration.toLocaleString()}</strong></span>
                                                )}
                                            </DialogDescription>
                                        </div>
                                        <Badge className="text-xs font-bold px-3 py-1.5 bg-primary text-primary-foreground shrink-0 shadow-none">
                                            {tDuties.length} Total {tDuties.length === 1 ? "Duty" : "Duties"}
                                        </Badge>
                                    </div>
                                </DialogHeader>

                                <div className="p-0 overflow-y-auto flex-1">
                                    {tDuties.length === 0 ? (
                                        <div className="text-center py-12 text-muted-foreground text-sm">
                                            No duties assigned for this teacher in <strong>{selectedExamName}</strong>.
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto">
                                            <Table variant="plain">
                                                <TableHeader>
                                                    <TableRow className="bg-muted/30 hover:bg-muted/30 border-b border-border">
                                                        <TableHead className="w-12 text-center ">#</TableHead>
                                                        <TableHead>Date &amp; Day</TableHead>
                                                        <TableHead>Shift &amp; Time</TableHead>
                                                        <TableHead className="text-center ">Hall / Room</TableHead>
                                                        <TableHead className="text-right pr-5">Action</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    {tDuties.map((d) => {
                                                        const dateObj = new Date(d.date + "T00:00:00");
                                                        const dayName = !isNaN(dateObj.getTime())
                                                            ? dateObj.toLocaleDateString("en-GB", { weekday: "short" })
                                                            : "";
                                                        return (
                                                            <TableRow key={d.id} className="hover:bg-muted/30 transition-colors border-b border-border/60">
                                                                <TableCell className="text-center font-mono text-xs font-bold text-muted-foreground py-3">
                                                                    {d.sl}
                                                                </TableCell>
                                                                <TableCell className="text-xs py-3">
                                                                    <div className="font-semibold text-foreground">{formatDate(d.date)}</div>
                                                                    <span className="text-[11px] text-muted-foreground font-medium">
                                                                        {dayName}
                                                                    </span>
                                                                </TableCell>
                                                                <TableCell className="text-xs py-3">
                                                                    <div className="font-bold text-foreground">{getShiftName(d.startTime + "||" + d.endTime)}</div>
                                                                    <span className="text-[11px] text-muted-foreground font-mono">
                                                                        {formatTime(d.startTime)} — {formatTime(d.endTime)}
                                                                    </span>
                                                                </TableCell>
                                                                <TableCell className="text-center text-xs py-3">
                                                                    <Badge variant="secondary" className="font-bold text-xs px-2.5 py-0.5 border border-border/50">
                                                                        {d.roomName}
                                                                    </Badge>
                                                                </TableCell>
                                                                <TableCell className="text-right py-3 pr-5">
                                                                    <Button variant="outline" size="sm" onClick={() => {
 setSelectedDate(d.date);
 setSelectedShift(`${d.startTime}||${d.endTime}`);
 setSelectedTeacherForModal(null);
 toast.info(`Switched to ${formatDate(d.date)} (${getShiftName(d.startTime + "||" + d.endTime)})`);
 }}
 className="h-10 sm:h-8 px-3 text-xs gap-1.5 text-primary hover:text-primary hover:bg-primary/10 border-primary/20 rounded-lg shadow-none"
 >
                                                                        <ExternalLink className="h-3.5 w-3.5" /> Jump to Shift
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

                                <div className="p-4 px-5 bg-muted/40 border-t border-border flex items-center justify-between gap-2 flex-wrap">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <Button variant="outline" size="sm" disabled={tDuties.length === 0} onClick={() => handlePrintTeacherDutySlip(t)}
 className="gap-2 shadow-none h-10 sm:h-9 px-4"
 >
                                            <Printer className="h-4 w-4" /> Print Duty Slip
                                        </Button>
                                        <Button variant="outline" size="sm" disabled={tDuties.length === 0} onClick={() => openTeacherScheduleNotifyDialog(t)}
 className="gap-2 shadow-none h-10 sm:h-9 px-4"
 >
                                            <MessageSquare className="h-4 w-4" /> Notify
                                        </Button>
                                    </div>
                                    <Button variant="secondary" size="sm" onClick={() => setSelectedTeacherForModal(null)}
 className="px-5 shadow-none h-9"
 >
                                        Close
                                    </Button>
                                </div>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            <TeacherNotifyDialog
                open={notifyDialogOpen}
                onOpenChange={setNotifyDialogOpen}
                title={notifyDialogMeta.title}
                description={notifyDialogMeta.description}
                recipients={notifyRecipients}
                onSendBulkGateway={notifyDialogMeta.allowBulkGateway ? handleSendBulkGatewaySms : undefined}
                bulkGatewaySending={notifying}
            />
        </div>
    );
}

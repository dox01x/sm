"use client";

import { useCallback, useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePromotionReminder } from "@/lib/hooks/usePromotionReminder";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { ROLE_LABELS_EN } from "@/lib/rbac";
import { CANONICAL_PERMISSION_MATRIX } from "@/lib/rbac/permissions-map";
import { createClient } from "@/lib/supabase/client";
import {
    SCHOOL_INFO_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Exam, SchoolInfo } from "@/lib/database.types";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { safeAssetUrlSchema, safeHttpUrlSchema } from "@/lib/schemas/api";
import { DEFAULT_BOARD_SUBJECT_PAIRS, type SubjectPairConfig } from "@/lib/academic-calculator";
import { sanitizeInstitutionalPhone } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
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
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/layout/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { AppearanceSettingsTab } from "./_components/AppearanceSettingsTab";
import { toast } from "sonner";
import {
    Settings,
    Building2,
    Save,
    AlertCircle,
    SlidersHorizontal,
    Bell,
    Users,
    Plus,
    Trash2,
    Check,
    Search,
    BookOpen,
    Coins,
    Shield,
    ArrowRight,
    ExternalLink,
    Zap,
    Image as ImageIcon,
    GraduationCap,
    Award,
    CheckSquare,
    Square,
    RotateCcw,
    Palette,
} from "lucide-react";

interface GuestInvigilatorConfig {
    id: string;
    name: string;
    designation?: string;
    phone?: string;
    default_duties?: number;
}

export default function SettingsPage() {
    const currentYear = new Date().getFullYear();
    const currentYearStr = String(currentYear);
    const { role, loading: roleLoading } = useUserRole();

    // Core state
    const [classes, setClasses] = useState<Class[]>([]);
    const [dbConnected, setDbConnected] = useState<boolean | null>(null);

    // School Profile State
    const [schoolInfo, setSchoolInfo] = useState({
        id: "",
        name: "",
        address: "",
        phone: "",
        email: "",
        logo_url: "",
        eiin: "",
        school_code: "",
        website: "",
        admission_url: "",
        government_text: "",
        principal_name: "",
        established_year: "",
        current_academic_year: currentYearStr,
        last_promotion_year: "",
    });
    const [savingSchoolInfo, setSavingSchoolInfo] = useState(false);
    const [savedSchoolSnapshot, setSavedSchoolSnapshot] = useState<string>("");
    const [logoImgError, setLogoImgError] = useState(false);

    // Academic & System Preferences State
    const [detailedMarks, setDetailedMarks] = useState(false);
    const [promotionCheckEnabled, setPromotionCheckEnabled] = useState(true);
    const [genderSplitClassId, setGenderSplitClassId] = useState<string>("_none");
    const [detectedSegregatedClasses, setDetectedSegregatedClasses] = useState<Class[]>([]);
    const [genderSplitInferred, setGenderSplitInferred] = useState(false);
    const [savingPrefs, setSavingPrefs] = useState(false);
    const [savedBoardSnapshot, setSavedBoardSnapshot] = useState<string>("");
    const [savedDutySnapshot, setSavedDutySnapshot] = useState<string>("");
    const [savedClassRatesSnapshot, setSavedClassRatesSnapshot] = useState<string>("");

    // Board Standard (Dakhil) Result Evaluation State
    const [examsList, setExamsList] = useState<Exam[]>([]);
    const [boardEvalMode, setBoardEvalMode] = useState<"normal" | "board_standard">("normal");
    const [boardClasses, setBoardClasses] = useState<string[]>([
        "Class 6",
        "Class 7",
        "Class 8",
        "Class 9",
        "Class 10",
    ]);
    const [boardExamScope, setBoardExamScope] = useState<"all" | "specific">("all");
    const [boardExamIds, setBoardExamIds] = useState<string[]>([]);
    const [boardSubjectPairs, setBoardSubjectPairs] = useState<SubjectPairConfig[]>(DEFAULT_BOARD_SUBJECT_PAIRS);
    const [savingBoardSettings, setSavingBoardSettings] = useState(false);

    // Exam Remuneration & Invigilators State
    const [examDutyRate, setExamDutyRate] = useState<string>("0");
    const [guestInvigilators, setGuestInvigilators] = useState<GuestInvigilatorConfig[]>([]);
    const [newGuestName, setNewGuestName] = useState("");
    const [newGuestDesignation, setNewGuestDesignation] = useState("Guest Invigilator");
    const [newGuestPhone, setNewGuestPhone] = useState("");
    const [newGuestDuties, setNewGuestDuties] = useState("1");
    const [savingDutyRate, setSavingDutyRate] = useState(false);

    // Script Evaluation & Class Rates State
    const [classRates, setClassRates] = useState<Record<string, string>>({});
    const [classRecheckRates, setClassRecheckRates] = useState<Record<string, string>>({});
    const [batchMainRate, setBatchMainRate] = useState("");
    const [batchRecheckRate, setBatchRecheckRate] = useState("");
    const [savingClassRates, setSavingClassRates] = useState(false);

    // Oral Subjects Remuneration State
    const [includeOralInBill, setIncludeOralInBill] = useState<boolean>(true);
    const [oralSubjectNames, setOralSubjectNames] = useState<string[]>(["Noorani Oral", "Quran Oral"]);
    const [allUniqueSubjectNames, setAllUniqueSubjectNames] = useState<string[]>([]);
    const [activeTab, setActiveTab] = useUrlTab(
        ["school", "academic", "exam_rates", "appearance", "security"] as const,
        "school"
    );
    const [oralSearchQuery, setOralSearchQuery] = useState<string>("");

    useEffect(() => {
        if (!roleLoading && role !== "super_admin" && activeTab === "appearance") {
            setActiveTab("school");
        }
    }, [roleLoading, role, activeTab, setActiveTab]);

    // Map legacy ?tab=duty and ?tab=evaluation links into consolidated Exam Rates & Duties tab
    useEffect(() => {
        if (typeof window === "undefined") return;
        const raw = new URLSearchParams(window.location.search).get("tab");
        if (raw === "duty" || raw === "evaluation") {
            setActiveTab("exam_rates");
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const supabase = useMemo(() => createClient(), []);
    const [retryingSettings, setRetryingSettings] = useState(false);

    // Initial Data Fetching
    const loadSettingsData = useCallback(async () => {
        setRetryingSettings(true);
        try {
                // Fetch school info
                let schoolData: Partial<SchoolInfo> | null = null;
                const { data: primaryData, error: primaryErr } = await supabase
                    .from("school_info")
                    .select(SCHOOL_INFO_COLUMNS)
                    .limit(1)
                    .maybeSingle();

                if (!primaryErr && primaryData) {
                    schoolData = primaryData;
                } else {
                    const { data: fallbackData, error: fallbackErr } = await supabase
                        .from("school_info")
                        .select("id,name,address,phone,email,logo_url,principal_name,established_year,current_academic_year,last_promotion_year,detailed_marks,gender_split_class_id,paper_checking_rate,exam_duty_rate,guest_invigilators,include_oral_in_bill,oral_subject_names")
                        .limit(1)
                        .maybeSingle();
                    if (fallbackErr) {
                        setDbConnected(false);
                        return;
                    }
                    schoolData = fallbackData;
                }

                setDbConnected(true);

                if (schoolData) {
                    const resolvedAcademicYear =
                        schoolData.current_academic_year || schoolData.last_promotion_year || currentYearStr;
                    const loadedSchoolState = {
                        id: schoolData.id || "",
                        name: schoolData.name || "",
                        address: schoolData.address || "",
                        phone: sanitizeInstitutionalPhone(schoolData.phone),
                        email: schoolData.email || "",
                        logo_url: schoolData.logo_url || "",
                        eiin: schoolData.eiin || "",
                        school_code: schoolData.school_code || "",
                        website: schoolData.website || "",
                        admission_url: (schoolData as { admission_url?: string | null }).admission_url || "",
                        government_text: schoolData.government_text || "",
                        principal_name: schoolData.principal_name || "",
                        established_year: schoolData.established_year || "",
                        current_academic_year: resolvedAcademicYear,
                        last_promotion_year: schoolData.last_promotion_year || "",
                    };
                    setSchoolInfo(loadedSchoolState);
                    setSavedSchoolSnapshot(JSON.stringify(loadedSchoolState));

                    if (!schoolData.current_academic_year && schoolData.id) {
                        await supabase
                            .from("school_info")
                            .update({ current_academic_year: resolvedAcademicYear })
                            .eq("id", schoolData.id);
                    }

                    if (schoolData.detailed_marks !== undefined) setDetailedMarks(schoolData.detailed_marks);
                    if (schoolData.gender_split_class_id) setGenderSplitClassId(schoolData.gender_split_class_id);
                    const loadedDutyRate =
                        schoolData.exam_duty_rate !== undefined && schoolData.exam_duty_rate !== null
                            ? String(schoolData.exam_duty_rate)
                            : "0";
                    const loadedGuests =
                        schoolData.guest_invigilators && Array.isArray(schoolData.guest_invigilators)
                            ? (schoolData.guest_invigilators as GuestInvigilatorConfig[])
                            : [];
                    setExamDutyRate(loadedDutyRate);
                    setGuestInvigilators(loadedGuests);
                    setSavedDutySnapshot(JSON.stringify({ rate: loadedDutyRate, guests: loadedGuests }));

                    const loadedBoardMode = schoolData.board_evaluation_mode || "normal";
                    const loadedBoardClasses =
                        Array.isArray(schoolData.board_evaluation_classes) && schoolData.board_evaluation_classes.length > 0
                            ? schoolData.board_evaluation_classes
                            : ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"];
                    const loadedBoardScope = schoolData.board_evaluation_exam_scope || "all";
                    const loadedBoardExamIds = Array.isArray(schoolData.board_evaluation_exam_ids)
                        ? schoolData.board_evaluation_exam_ids
                        : [];
                    const loadedBoardPairs =
                        Array.isArray(schoolData.board_subject_pairs) && schoolData.board_subject_pairs.length > 0
                            ? (schoolData.board_subject_pairs as SubjectPairConfig[])
                            : DEFAULT_BOARD_SUBJECT_PAIRS;
                    setBoardEvalMode(loadedBoardMode);
                    setBoardClasses(loadedBoardClasses);
                    setBoardExamScope(loadedBoardScope);
                    setBoardExamIds(loadedBoardExamIds);
                    setBoardSubjectPairs(loadedBoardPairs);
                    setSavedBoardSnapshot(
                        JSON.stringify({
                            mode: loadedBoardMode,
                            classes: loadedBoardClasses,
                            scope: loadedBoardScope,
                            examIds: loadedBoardExamIds,
                            pairs: loadedBoardPairs,
                        })
                    );
                }

                // Load promotion check preference from localStorage
                if (typeof window !== "undefined") {
                    const pCheck = localStorage.getItem("promotion_check_enabled");
                    if (pCheck !== null) {
                        setPromotionCheckEnabled(JSON.parse(pCheck));
                    }
                }

                // Fetch classes
                let loadedClasses: Class[] = [];
                try {
                    const { data: primaryClasses, error: classErr } = await supabase
                        .from("classes")
                        .select("id, name, numeric_value, paper_checking_rate, paper_recheck_rate, created_at")
                        .order("numeric_value");
                    if (!classErr && primaryClasses) {
                        loadedClasses = primaryClasses;
                    } else {
                        const { data: fallbackClasses } = await supabase
                            .from("classes")
                            .select("id, name, numeric_value, created_at")
                            .order("numeric_value");
                        loadedClasses = (fallbackClasses || []).map((c) => ({ ...c, paper_checking_rate: 0, paper_recheck_rate: 0 }));
                    }
                } catch {
                    const { data: fallbackClasses } = await supabase
                        .from("classes")
                        .select("id, name, numeric_value, created_at")
                        .order("numeric_value");
                    loadedClasses = (fallbackClasses || []).map((c) => ({ ...c, paper_checking_rate: 0, paper_recheck_rate: 0 }));
                }

                setClasses(loadedClasses);

                // Inspect live sections so Gender-Based Section Segregation stays synced with /classes
                try {
                    const { data: sectionRows } = await supabase
                        .from("sections")
                        .select("class_id, name");
                    if (sectionRows && sectionRows.length > 0) {
                        const genderByClass = new Map<string, { hasBoys: boolean; hasGirls: boolean }>();
                        for (const sec of sectionRows) {
                            const name = (sec.name || "").trim().toLowerCase();
                            const entry = genderByClass.get(sec.class_id) || { hasBoys: false, hasGirls: false };
                            if (/\b(boys?|male)\b/.test(name)) entry.hasBoys = true;
                            if (/\b(girls?|female)\b/.test(name)) entry.hasGirls = true;
                            genderByClass.set(sec.class_id, entry);
                        }
                        const segregated = loadedClasses.filter((c) => {
                            const g = genderByClass.get(c.id);
                            return Boolean(g?.hasBoys && g?.hasGirls);
                        });
                        setDetectedSegregatedClasses(segregated);
                        if (!schoolData?.gender_split_class_id && segregated.length > 0) {
                            setGenderSplitClassId(segregated[0].id);
                            setGenderSplitInferred(true);
                        } else {
                            setGenderSplitInferred(false);
                        }
                    }
                } catch (err) {
                    console.warn("[SettingsPage] Failed to inspect sections for gender split sync:", err);
                }

                // Fetch exams for scope configuration
                try {
                    const { data: examsData } = await supabase
                        .from("exams")
                        .select("id, name, exam_type, term")
                        .order("created_at", { ascending: false });
                    if (examsData) {
                        setExamsList(examsData as unknown as Exam[]);
                    }
                } catch (err) {
                    console.warn("[SettingsPage] Failed to load exams list:", err);
                }

                // Initialize class-wise paper checking & rechecking rates
                const initialRates: Record<string, string> = {};
                const initialRecheckRates: Record<string, string> = {};
                loadedClasses.forEach((c) => {
                    initialRates[c.id] = c.paper_checking_rate !== undefined && c.paper_checking_rate !== null ? String(c.paper_checking_rate) : "0";
                    initialRecheckRates[c.id] = c.paper_recheck_rate !== undefined && c.paper_recheck_rate !== null ? String(c.paper_recheck_rate) : "0";
                });
                setClassRates(initialRates);
                setClassRecheckRates(initialRecheckRates);
                setSavedClassRatesSnapshot(
                    JSON.stringify({ main: initialRates, recheck: initialRecheckRates })
                );

                // Load oral bill preferences (DB takes priority over localStorage)
                if (schoolData?.include_oral_in_bill !== undefined && schoolData?.include_oral_in_bill !== null) {
                    const dbOralBill = Boolean(schoolData.include_oral_in_bill);
                    setIncludeOralInBill(dbOralBill);
                    if (typeof window !== "undefined") {
                        localStorage.setItem("include_oral_in_paper_bill", JSON.stringify(dbOralBill));
                    }
                } else if (typeof window !== "undefined") {
                    const savedOralBill = localStorage.getItem("include_oral_in_paper_bill");
                    if (savedOralBill !== null) {
                        try {
                            setIncludeOralInBill(JSON.parse(savedOralBill));
                        } catch (err) {
                            console.warn("[SettingsPage] Failed to parse include_oral_in_paper_bill:", err);
                        }
                    }
                }

                if (schoolData?.oral_subject_names && Array.isArray(schoolData.oral_subject_names) && schoolData.oral_subject_names.length > 0) {
                    setOralSubjectNames(schoolData.oral_subject_names);
                    if (typeof window !== "undefined") {
                        localStorage.setItem("oral_subject_names", JSON.stringify(schoolData.oral_subject_names));
                    }
                } else if (typeof window !== "undefined") {
                    const savedOralSubs = localStorage.getItem("oral_subject_names");
                    if (savedOralSubs) {
                        try {
                            const parsed = JSON.parse(savedOralSubs);
                            if (Array.isArray(parsed) && parsed.length > 0) {
                                setOralSubjectNames(parsed);
                            }
                        } catch (err) {
                            console.warn("[SettingsPage] Failed to parse oral_subject_names:", err);
                        }
                    }
                }

                // Fetch distinct subjects
                try {
                    const { data: allSubjectsData } = await supabase.from("subjects").select("name").order("name");
                    if (allSubjectsData) {
                        const rows = allSubjectsData as Array<{ name: string | null }>;
                        const unique = Array.from(
                            new Set(rows.map((s) => s.name).filter((n): n is string => Boolean(n)))
                        );
                        unique.sort((a, b) => a.localeCompare(b));
                        setAllUniqueSubjectNames(unique);
                    }
                } catch (subErr) {
                    console.error("Failed to load subjects for oral settings:", subErr);
                }
            } catch (err) {
                console.error("Settings data fetch failed:", err);
                setDbConnected(false);
            } finally {
                setRetryingSettings(false);
            }
    }, [supabase, currentYearStr]);

    useEffect(() => {
        void loadSettingsData();
    }, [loadSettingsData]);

    const { shouldShow: shouldShowPromotionReminder, currentYear: promotionCurrentYear, dismiss: dismissReminder } =
        usePromotionReminder(schoolInfo.current_academic_year);

    const hasDummyPhone = Boolean(
        schoolInfo.phone.trim() && !sanitizeInstitutionalPhone(schoolInfo.phone)
    );
    const isSchoolInfoDirty =
        savedSchoolSnapshot !== "" && JSON.stringify(schoolInfo) !== savedSchoolSnapshot;
    const isBoardDirty =
        savedBoardSnapshot !== "" &&
        JSON.stringify({
            mode: boardEvalMode,
            classes: boardClasses,
            scope: boardExamScope,
            examIds: boardExamIds,
            pairs: boardSubjectPairs,
        }) !== savedBoardSnapshot;
    const isDutyDirty =
        savedDutySnapshot !== "" &&
        JSON.stringify({ rate: examDutyRate, guests: guestInvigilators }) !== savedDutySnapshot;
    const isClassRatesDirty =
        savedClassRatesSnapshot !== "" &&
        JSON.stringify({ main: classRates, recheck: classRecheckRates }) !== savedClassRatesSnapshot;

    // Save School Information Handler
    const handleSaveSchoolInfo = async () => {
        if (!schoolInfo.name.trim()) {
            toast.error("Institution name is required");
            return;
        }
        const sanitizedPhone = schoolInfo.phone.trim() ? sanitizeInstitutionalPhone(schoolInfo.phone) : "";
        if (schoolInfo.phone.trim() && !sanitizedPhone) {
            toast.error("Please replace the placeholder phone number with the official madrasah contact number (or leave it empty).");
            return;
        }
        if (schoolInfo.logo_url.trim()) {
            const logoCheck = safeAssetUrlSchema.safeParse(schoolInfo.logo_url);
            if (!logoCheck.success) {
                toast.error(logoCheck.error.issues[0]?.message || "Invalid logo URL");
                return;
            }
        }
        if (schoolInfo.website.trim()) {
            const webCheck = safeHttpUrlSchema.safeParse(schoolInfo.website);
            if (!webCheck.success) {
                toast.error(webCheck.error.issues[0]?.message || "Website URL must use http:// or https://");
                return;
            }
        }
        if (schoolInfo.admission_url.trim()) {
            const admCheck = safeHttpUrlSchema.safeParse(schoolInfo.admission_url);
            if (!admCheck.success) {
                toast.error(admCheck.error.issues[0]?.message || "Admission URL must use http:// or https://");
                return;
            }
        }

        setSavingSchoolInfo(true);
        try {
            const basePayload = {
                name: schoolInfo.name.trim(),
                address: schoolInfo.address.trim(),
                phone: sanitizedPhone,
                email: schoolInfo.email.trim(),
                logo_url: schoolInfo.logo_url.trim(),
                principal_name: schoolInfo.principal_name.trim(),
                established_year: schoolInfo.established_year.trim(),
                current_academic_year: schoolInfo.current_academic_year.trim() || currentYearStr,
            };
            const extendedPayload = {
                ...basePayload,
                eiin: schoolInfo.eiin.trim(),
                school_code: schoolInfo.school_code.trim(),
                website: schoolInfo.website.trim(),
                admission_url: schoolInfo.admission_url.trim(),
                government_text: schoolInfo.government_text.trim(),
            };

            if (schoolInfo.id) {
                const updatePayload: Record<string, string> = { ...extendedPayload };
                const { data: current } = await supabase
                    .from("school_info")
                    .select("last_promotion_year")
                    .eq("id", schoolInfo.id)
                    .maybeSingle();
                if (!current?.last_promotion_year) {
                    updatePayload.last_promotion_year = currentYearStr;
                }
                if (!schoolInfo.current_academic_year) {
                    updatePayload.current_academic_year = schoolInfo.last_promotion_year || currentYearStr;
                }
                const { error } = await supabase
                    .from("school_info")
                    .update(updatePayload)
                    .eq("id", schoolInfo.id);
                if (error) {
                    // Fallback if institutional columns migration is pending in live DB
                    const { error: fbErr } = await supabase
                        .from("school_info")
                        .update(basePayload)
                        .eq("id", schoolInfo.id);
                    if (fbErr) throw fbErr;
                }
            } else {
                const { data, error } = await supabase
                    .from("school_info")
                    .insert({
                        ...extendedPayload,
                        last_promotion_year: currentYearStr,
                    })
                    .select("id")
                    .single();
                if (error) {
                    const { data: fbData, error: fbErr } = await supabase
                        .from("school_info")
                        .insert({
                            ...basePayload,
                            last_promotion_year: currentYearStr,
                        })
                        .select("id")
                        .single();
                    if (fbErr) throw fbErr;
                    if (fbData) setSchoolInfo((prev) => ({ ...prev, id: fbData.id }));
                } else if (data) {
                    setSchoolInfo((prev) => ({ ...prev, id: data.id }));
                }
            }
            invalidateMasterCache("schoolInfo");
            setSavedSchoolSnapshot(JSON.stringify(schoolInfo));
            toast.success("School profile updated successfully");
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to update school information");
        } finally {
            setSavingSchoolInfo(false);
        }
    };

    // Save Board Standard Evaluation Settings
    const handleSaveBoardSettings = async (
        overrides?: Partial<{
            mode: "normal" | "board_standard";
            classes: string[];
            scope: "all" | "specific";
            examIds: string[];
            pairs: SubjectPairConfig[];
        }>
    ) => {
        setSavingBoardSettings(true);
        try {
            const payload = {
                board_evaluation_mode: overrides?.mode ?? boardEvalMode,
                board_evaluation_classes: overrides?.classes ?? boardClasses,
                board_evaluation_exam_scope: overrides?.scope ?? boardExamScope,
                board_evaluation_exam_ids: overrides?.examIds ?? boardExamIds,
                board_subject_pairs: overrides?.pairs ?? boardSubjectPairs,
            };
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update(payload).eq("id", schoolInfo.id);
                if (error) throw error;
            } else {
                const { data, error } = await supabase.from("school_info").insert(payload).select().single();
                if (error) throw error;
                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
            }
            invalidateMasterCache("schoolInfo");
            setSavedBoardSnapshot(
                JSON.stringify({
                    mode: overrides?.mode ?? boardEvalMode,
                    classes: overrides?.classes ?? boardClasses,
                    scope: overrides?.scope ?? boardExamScope,
                    examIds: overrides?.examIds ?? boardExamIds,
                    pairs: overrides?.pairs ?? boardSubjectPairs,
                })
            );
            toast.success("Result evaluation policy updated successfully");
        } catch (err: unknown) {
            console.error("Failed to save board evaluation settings:", err);
            toast.error(err instanceof Error ? err.message : "Failed to update evaluation policy");
        } finally {
            setSavingBoardSettings(false);
        }
    };

    // Toggle Oral in Bill
    const handleToggleOralInBill = async (checked: boolean) => {
        const prevChecked = includeOralInBill;
        setIncludeOralInBill(checked);
        try {
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update({ include_oral_in_bill: checked }).eq("id", schoolInfo.id);
                if (error) throw error;
            }
            if (typeof window !== "undefined") {
                localStorage.setItem("include_oral_in_paper_bill", JSON.stringify(checked));
                window.dispatchEvent(new Event("storage"));
            }
            invalidateMasterCache("schoolInfo");
            toast.success(checked ? "Oral subjects included in Checking & Recheck bills" : "Oral subjects excluded from Checking & Recheck bills");
        } catch (err) {
            setIncludeOralInBill(prevChecked);
            console.warn("[SettingsPage] Failed to persist include_oral_in_bill:", err);
            toast.error("Failed to save oral billing preference");
        }
    };

    // Toggle Single Oral Subject
    const handleToggleOralSubject = async (subjectName: string) => {
        const prevList = oralSubjectNames;
        const isCurrentlySelected = oralSubjectNames.includes(subjectName);
        const updated = isCurrentlySelected
            ? oralSubjectNames.filter((name) => name !== subjectName)
            : [...oralSubjectNames, subjectName];

        setOralSubjectNames(updated);
        try {
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update({ oral_subject_names: updated }).eq("id", schoolInfo.id);
                if (error) throw error;
            }
            if (typeof window !== "undefined") {
                localStorage.setItem("oral_subject_names", JSON.stringify(updated));
                window.dispatchEvent(new Event("storage"));
            }
            invalidateMasterCache("schoolInfo");
            toast.success(isCurrentlySelected ? `Removed "${subjectName}" from oral list` : `Added "${subjectName}" to oral list`);
        } catch (err) {
            setOralSubjectNames(prevList);
            console.warn("[SettingsPage] Failed to persist oral_subject_names:", err);
            toast.error("Failed to update oral subjects list");
        }
    };

    // Auto-detect Oral Subjects
    const handleAutoDetectOralSubjects = async () => {
        const prevList = oralSubjectNames;
        const detected = allUniqueSubjectNames.filter((name) =>
            /\b(oral|viva|viva-voce)\b/i.test(name)
        );
        const finalSelection = detected.length > 0 ? detected : ["Noorani Oral", "Quran Oral"];
        setOralSubjectNames(finalSelection);
        try {
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update({ oral_subject_names: finalSelection }).eq("id", schoolInfo.id);
                if (error) throw error;
            }
            if (typeof window !== "undefined") {
                localStorage.setItem("oral_subject_names", JSON.stringify(finalSelection));
                window.dispatchEvent(new Event("storage"));
            }
            invalidateMasterCache("schoolInfo");
            toast.success(`Auto-detected ${finalSelection.length} oral subjects`);
        } catch (err) {
            setOralSubjectNames(prevList);
            console.warn("[SettingsPage] Failed to persist auto-detected oral_subject_names:", err);
            toast.error("Failed to save oral subjects list");
        }
    };

    // Clear All Oral Subjects
    const handleClearOralSubjects = async () => {
        const prevList = oralSubjectNames;
        setOralSubjectNames([]);
        try {
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update({ oral_subject_names: [] }).eq("id", schoolInfo.id);
                if (error) throw error;
            }
            if (typeof window !== "undefined") {
                localStorage.setItem("oral_subject_names", JSON.stringify([]));
                window.dispatchEvent(new Event("storage"));
            }
            invalidateMasterCache("schoolInfo");
            toast.info("Oral subjects list cleared");
        } catch (err) {
            setOralSubjectNames(prevList);
            console.warn("[SettingsPage] Failed to clear oral_subject_names:", err);
            toast.error("Failed to clear oral subjects list");
        }
    };

    // Guest Invigilator Handlers (auto-persisted to database)
    const persistGuestInvigilators = async (updatedList: GuestInvigilatorConfig[]): Promise<boolean> => {
        if (!schoolInfo.id) {
            toast.error("Please save institution info before updating guest invigilators");
            return false;
        }
        try {
            const { error } = await supabase
                .from("school_info")
                .update({ guest_invigilators: updatedList })
                .eq("id", schoolInfo.id);
            if (error) {
                console.error("Failed to auto-save guest invigilators:", error);
                toast.error("Failed to save guest invigilator change");
                return false;
            }
            invalidateMasterCache("schoolInfo");
            return true;
        } catch (err) {
            console.error("Failed to auto-save guest invigilators:", err);
            toast.error("Failed to save guest invigilator change");
            return false;
        }
    };

    const handleAddGuestInvigilator = async () => {
        if (!newGuestName.trim()) {
            toast.error("Please enter guest teacher name");
            return;
        }
        const prevList = guestInvigilators;
        const newGuest: GuestInvigilatorConfig = {
            id: `guest_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            name: newGuestName.trim(),
            designation: newGuestDesignation.trim() || "Guest Invigilator",
            phone: newGuestPhone.trim(),
            default_duties: Math.max(1, parseInt(newGuestDuties) || 1),
        };
        const updatedList = [...guestInvigilators, newGuest];
        setGuestInvigilators(updatedList);
        const saved = await persistGuestInvigilators(updatedList);
        if (saved) {
            setNewGuestName("");
            setNewGuestDesignation("Guest Invigilator");
            setNewGuestPhone("");
            setNewGuestDuties("1");
            toast.success("Guest invigilator added & saved");
        } else {
            setGuestInvigilators(prevList);
        }
    };

    const handleRemoveGuestInvigilator = async (id: string) => {
        const prevList = guestInvigilators;
        const updatedList = guestInvigilators.filter((g) => g.id !== id);
        setGuestInvigilators(updatedList);
        const saved = await persistGuestInvigilators(updatedList);
        if (saved) {
            toast.info("Guest invigilator removed");
        } else {
            setGuestInvigilators(prevList);
        }
    };

    const handleUpdateGuestDuties = (id: string, duties: number) => {
        setGuestInvigilators((prev) =>
            prev.map((g) => (g.id === id ? { ...g, default_duties: Math.max(0, duties) } : g))
        );
    };

    const handleSaveExamDutyRate = async () => {
        setSavingDutyRate(true);
        try {
            const rateVal = Math.max(0, parseFloat(examDutyRate) || 0);
            const payload = {
                exam_duty_rate: rateVal,
                guest_invigilators: guestInvigilators,
            };
            if (schoolInfo.id) {
                const { error } = await supabase.from("school_info").update(payload).eq("id", schoolInfo.id);
                if (error) throw error;
            } else {
                const { data, error } = await supabase.from("school_info").insert(payload).select().single();
                if (error) throw error;
                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
            }
            invalidateMasterCache("schoolInfo");
            setSavedDutySnapshot(
                JSON.stringify({ rate: examDutyRate, guests: guestInvigilators })
            );
            toast.success("Exam duty rates & guest invigilators saved successfully");
        } catch (err) {
            console.error("Failed to save duty rate:", err);
            toast.error("Failed to save exam duty settings");
        } finally {
            setSavingDutyRate(false);
        }
    };

    // Class Rates Handlers
    const handleApplyBatchMainRate = () => {
        if (!batchMainRate.trim() || isNaN(parseFloat(batchMainRate))) {
            toast.error("Please enter a valid rate amount");
            return;
        }
        const updated: Record<string, string> = { ...classRates };
        classes.forEach((c) => {
            updated[c.id] = batchMainRate;
        });
        setClassRates(updated);
        toast.success(`Applied BDT ${batchMainRate} main check rate to all classes`);
    };

    const handleApplyBatchRecheckRate = () => {
        if (!batchRecheckRate.trim() || isNaN(parseFloat(batchRecheckRate))) {
            toast.error("Please enter a valid rate amount");
            return;
        }
        const updated: Record<string, string> = { ...classRecheckRates };
        classes.forEach((c) => {
            updated[c.id] = batchRecheckRate;
        });
        setClassRecheckRates(updated);
        toast.success(`Applied BDT ${batchRecheckRate} recheck rate to all classes`);
    };

    const handleSaveClassRates = async () => {
        setSavingClassRates(true);
        try {
            const updatePromises = classes.map((c) => {
                const rateVal = parseFloat(classRates[c.id]) || 0;
                const recheckVal = parseFloat(classRecheckRates[c.id]) || 0;
                return supabase
                    .from("classes")
                    .update({
                        paper_checking_rate: rateVal,
                        paper_recheck_rate: recheckVal,
                    })
                    .eq("id", c.id);
            });
            const rateResults = await Promise.all(updatePromises);
            const rateError = rateResults.find((r) => r.error)?.error;
            if (rateError) throw rateError;
            setClasses((prev) =>
                prev.map((c) => ({
                    ...c,
                    paper_checking_rate: parseFloat(classRates[c.id]) || 0,
                    paper_recheck_rate: parseFloat(classRecheckRates[c.id]) || 0,
                }))
            );
            setSavedClassRatesSnapshot(
                JSON.stringify({ main: classRates, recheck: classRecheckRates })
            );
            toast.success("Class evaluation and recheck rates saved successfully");
        } catch (err) {
            console.error("Failed to save class rates:", err);
            toast.error("Failed to save class rates");
        } finally {
            setSavingClassRates(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Top Page Header */}
            <PageHeader
                icon={Settings}
                title="System Settings"
                actions={
                    <div className="flex items-center gap-2">
                        {dbConnected === false && (
                            <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--badge-error-bg)] border border-[var(--badge-error-border)] text-[var(--badge-error-text)] gap-1">
                                <AlertCircle className="h-3.5 w-3.5" />
                                Settings Unavailable
                            </span>
                        )}
                        <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--surface-sunken)] border border-border text-foreground font-mono">
                            Session: {schoolInfo.current_academic_year || currentYearStr}
                        </span>
                    </div>
                }
            />

            {/* Connection Warning Banner */}
            {dbConnected === false && (
                <div
                    role="alert"
                    className="border border-[var(--badge-error-border)] bg-[var(--badge-error-bg)] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div className="flex items-start gap-3">
                        <AlertCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                        <div>
                            <p className="text-sm font-semibold text-destructive">Unable to Load Settings</p>
                            <p className="text-xs text-muted-foreground mt-1">
                                Unable to load institution settings right now. Please check your connection and try reloading.
                            </p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={retryingSettings}
                        onClick={() => void loadSettingsData()}
                        className="shrink-0 bg-card"
                    >
                        <RotateCcw className={`h-3.5 w-3.5 mr-1.5 ${retryingSettings ? "animate-spin" : ""}`} />
                        {retryingSettings ? "Retrying..." : "Retry"}
                    </Button>
                </div>
            )}

            {/* Promotion Year Reminder Banner */}
            {shouldShowPromotionReminder && (
                <div className="border border-[var(--badge-warning-border)] bg-[var(--badge-warning-bg)] rounded-lg p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <Bell className="h-5 w-5 text-[var(--badge-warning-text)] shrink-0" />
                        <div>
                            <p className="text-sm font-semibold text-[var(--badge-warning-text)]">
                                New Calendar Year ({promotionCurrentYear}) Active
                            </p>
                            <p className="text-xs text-muted-foreground">
                                The active academic session is currently set to <span className="font-semibold font-mono">{schoolInfo.current_academic_year}</span>. Execute yearly promotion when ready.
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full md:w-auto shrink-0">
                        <Button asChild size="sm" className="w-full sm:w-auto min-w-0">
                            <Link href="/promotion">
                                Promote Students <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                            </Link>
                        </Button>
                        <Button variant="secondary" size="sm" className="w-full sm:w-auto min-w-0" onClick={dismissReminder}>
                            Dismiss
                        </Button>
                    </div>
                </div>
            )}

            {/* Main Tabs Navigation */}
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="space-y-6">
                <div className="w-full overflow-x-auto no-scrollbar">
                    <TabsList className="w-max md:w-full justify-start">
                        <TabsTrigger value="school" className="gap-2">
                            <Building2 className="h-4 w-4" strokeWidth={1.5} />
                            School Profile
                        </TabsTrigger>
                        <TabsTrigger value="academic" className="gap-2">
                            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
                            Academic &amp; Rules
                        </TabsTrigger>
                        <TabsTrigger value="exam_rates" className="gap-2">
                            <Coins className="h-4 w-4" strokeWidth={1.5} />
                            Exam Rates &amp; Duties
                        </TabsTrigger>
                        {role === "super_admin" && (
                            <TabsTrigger value="appearance" className="gap-2">
                                <Palette className="h-4 w-4" strokeWidth={1.5} />
                                Appearance
                            </TabsTrigger>
                        )}
                        <TabsTrigger value="security" className="gap-2">
                            <Shield className="h-4 w-4" strokeWidth={1.5} />
                            Access &amp; Security
                        </TabsTrigger>
                    </TabsList>
                </div>

                {/* ═══════════════════════════════════════════════════════
                    TAB 1: SCHOOL PROFILE
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="school" className="space-y-6 animate-in fade-in-50 duration-200">
                    <div className="max-w-4xl">
                        {/* School Information Edit Form */}
                        <div className="space-y-4">
                            <Card className="border border-border bg-card">
                                <CardHeader className="pb-4 border-b border-border">
                                    <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                                        <Building2 className="h-5 w-5 text-primary" />
                                        School Information &amp; Credentials
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-6 space-y-5">
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="schoolName">
                                                Institution Name *
                                            </Label>
                                            <Input id="schoolName" name="school_name" autoComplete="organization" placeholder="Enter institution name" value={schoolInfo.name} onChange={(e) => setSchoolInfo({ ...schoolInfo, name: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="principalName">
                                                Principal
                                            </Label>
                                            <Input id="principalName" name="principal_name" placeholder="Enter principal or headmaster name" value={schoolInfo.principal_name} onChange={(e) => setSchoolInfo({ ...schoolInfo, principal_name: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="address">
                                            Full Campus Address
                                        </Label>
                                        <Textarea id="address" placeholder="Enter street, road, city, and postal details..." value={schoolInfo.address} onChange={(e) => setSchoolInfo({ ...schoolInfo, address: e.target.value })}
                                            rows={2}
                                            className="resize-none"
                                        />
                                    </div>

                                    <div className="grid gap-4 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="phone">
                                                Contact Phone
                                            </Label>
                                            <Input
                                                id="phone"
                                                name="phone"
                                                type="tel"
                                                autoComplete="tel"
                                                placeholder="Enter official contact number"
                                                value={schoolInfo.phone}
                                                aria-invalid={hasDummyPhone}
                                                className={hasDummyPhone ? "border-[var(--danger-border)] focus-visible:ring-[var(--danger)]" : undefined}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, phone: e.target.value })}
                                            />
                                            {hasDummyPhone && (
                                                <p role="alert" className="text-[13px] text-[var(--danger-text)] leading-snug">
                                                    Placeholder phone number detected. Replace with the official madrasah contact number before saving.
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="email">
                                                Contact Email
                                            </Label>
                                            <Input id="email" name="email" type="email" autoComplete="email" placeholder="Enter institutional email address" value={schoolInfo.email} onChange={(e) => setSchoolInfo({ ...schoolInfo, email: e.target.value })}
                                            />
                                            {/@(gmail|yahoo|hotmail|outlook|live)\./i.test(schoolInfo.email.trim()) && (
                                                <p className="text-[13px] text-[var(--warning-text)] leading-snug">
                                                    Security tip: Avoid publishing a personal webmail address on the public footer. Use an official domain email (e.g. office@your-domain.com) and keep your admin login email separate.
                                                </p>
                                            )}
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="year">
                                                Established Year
                                            </Label>
                                            <Input id="year" name="established_year" placeholder="2012" value={schoolInfo.established_year} onChange={(e) => setSchoolInfo({ ...schoolInfo, established_year: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="grid gap-4 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="eiin">
                                                EIIN Number
                                            </Label>
                                            <Input
                                                id="eiin"
                                                name="eiin"
                                                inputMode="numeric"
                                                placeholder="Enter EIIN number"
                                                value={schoolInfo.eiin}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, eiin: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="schoolCode">
                                                Institution Code
                                            </Label>
                                            <Input
                                                id="schoolCode"
                                                name="school_code"
                                                placeholder="Enter board code"
                                                value={schoolInfo.school_code}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, school_code: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="website">
                                                Official Website
                                            </Label>
                                            <Input
                                                id="website"
                                                name="website"
                                                type="url"
                                                autoComplete="url"
                                                placeholder="Enter official website URL"
                                                value={schoolInfo.website}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, website: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="admissionUrl">
                                            Online Admission Portal URL (Optional)
                                        </Label>
                                        <Input
                                            id="admissionUrl"
                                            name="admission_url"
                                            type="url"
                                            autoComplete="url"
                                            placeholder="Enter admission portal URL"
                                            value={schoolInfo.admission_url}
                                            onChange={(e) => setSchoolInfo({ ...schoolInfo, admission_url: e.target.value })}
                                        />
                                        <p className="text-[13px] text-muted-foreground">
                                            Shown on the public gateway page for prospective students and guardians.
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="govHeaderText">
                                            Regulatory Header Line (Optional)
                                        </Label>
                                        <Input
                                            id="govHeaderText"
                                            name="government_text"
                                            placeholder="Optional regulatory or board header line"
                                            value={schoolInfo.government_text}
                                            onChange={(e) => setSchoolInfo({ ...schoolInfo, government_text: e.target.value })}
                                        />
                                        <p className="text-[13px] text-muted-foreground">
                                            Printed above the institution name on official transcripts, certificates, and letterheads.
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="logo">
                                            School Logo Public URL
                                        </Label>
                                        <div className="flex items-center gap-3">
                                            <div className="h-11 w-11 rounded-md bg-surface-sunken flex items-center justify-center overflow-hidden shrink-0">
                                                {schoolInfo.logo_url && !logoImgError ? (
                                                    /* eslint-disable-next-line @next/next/no-img-element */
                                                    <img
                                                        src={schoolInfo.logo_url}
                                                        alt="School Logo"
                                                        className="h-full w-full object-contain p-1"
                                                        onError={() => setLogoImgError(true)}
                                                    />
                                                ) : (
                                                    <ImageIcon className="h-5 w-5 text-muted-foreground/50" />
                                                )}
                                            </div>
                                            <Input id="logo" name="logo_url" type="url" placeholder="Enter direct public URL to logo image (PNG or SVG)" value={schoolInfo.logo_url} onChange={(e) => {
                                                setLogoImgError(false);
                                                setSchoolInfo({ ...schoolInfo, logo_url: e.target.value });
                                            }}
                                            />
                                        </div>
                                        <p className="text-[13px] text-muted-foreground">
                                            Direct image link (PNG or SVG recommended with transparent background).
                                        </p>
                                    </div>

                                    <div className="pt-2 flex items-center gap-3">
                                        <Button
                                            onClick={handleSaveSchoolInfo}
                                            disabled={!isSchoolInfoDirty || savingSchoolInfo || dbConnected === false || hasDummyPhone}
                                            className="gap-1.5"
                                        >
                                            <Save className="h-4 w-4" />
                                            {savingSchoolInfo ? "Saving Changes..." : "Save School Information"}
                                        </Button>
                                        {!isSchoolInfoDirty && !savingSchoolInfo && savedSchoolSnapshot && (
                                            <span className="text-xs text-muted-foreground">No unsaved changes</span>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 2: ACADEMIC & RULES
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="academic" className="space-y-6 animate-in fade-in-50 duration-200">
                    {/* System Preferences Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Detailed Marks Entry Switch */}
                        <Card className="border border-border bg-card">
                            <CardContent className="p-5 flex items-start justify-between gap-4">
                                <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Label className="text-sm text-foreground">Detailed Marks Entry</Label>
                                        <Badge variant={detailedMarks ? "default" : "secondary"} className="text-[13px] font-semibold">
                                            {detailedMarks ? "Enabled" : "Simple Total"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        When enabled, marks tabulation supports separate fields for MCQ, CQ, Practical, and Viva. When disabled, only the total aggregate mark is entered.
                                    </p>
                                </div>
                                <Switch
                                    className="shrink-0"
                                    aria-label="Detailed Marks Entry"
                                    checked={detailedMarks}
                                    disabled={savingPrefs}
                                    onCheckedChange={async (checked) => {
                                        const prevValue = detailedMarks;
                                        setDetailedMarks(checked);
                                        setSavingPrefs(true);
                                        try {
                                            if (schoolInfo.id) {
                                                const { error } = await supabase.from("school_info").update({ detailed_marks: checked }).eq("id", schoolInfo.id);
                                                if (error) throw error;
                                            } else {
                                                const { data, error } = await supabase.from("school_info").insert({ detailed_marks: checked }).select().single();
                                                if (error) throw error;
                                                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
                                            }
                                            invalidateMasterCache("schoolInfo");
                                            toast.success(checked ? "Detailed marks entry mode enabled" : "Simple total marks mode enabled");
                                        } catch (err) {
                                            setDetailedMarks(prevValue);
                                            console.error("Failed to save detailed marks preference:", err);
                                            toast.error("Failed to save preference");
                                        } finally {
                                            setSavingPrefs(false);
                                        }
                                    }}
                                />
                            </CardContent>
                        </Card>

                        {/* Promotion Pre-check Switch */}
                        <Card className="border border-border bg-card">
                            <CardContent className="p-5 flex items-start justify-between gap-4">
                                <div className="space-y-1.5 min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Label className="text-sm text-foreground">Promotion Eligibility Validation</Label>
                                        <Badge variant={promotionCheckEnabled ? "default" : "secondary"} className="text-[13px] font-semibold">
                                            {promotionCheckEnabled ? "Enabled" : "Bypassed"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        Requires validating passing grades, minimum required attendance, and examination results before executing batch student promotions.
                                    </p>
                                </div>
                                <Switch
                                    className="shrink-0"
                                    aria-label="Promotion Eligibility Validation"
                                    checked={promotionCheckEnabled}
                                    onCheckedChange={(checked) => {
                                        setPromotionCheckEnabled(checked);
                                        localStorage.setItem("promotion_check_enabled", JSON.stringify(checked));
                                        toast.success(checked ? "Promotion eligibility pre-check enabled" : "Pre-check validation disabled");
                                    }}
                                />
                            </CardContent>
                        </Card>
                    </div>

                    {/* Gender-Based Section Splitting Rule */}
                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-3 border-b border-border">
                            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                                <SlidersHorizontal className="h-4 w-4 text-primary" />
                                Gender-Based Section Segregation
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-5 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg bg-surface-sunken">
                                <div className="space-y-1 max-w-lg">
                                    <Label className="text-sm text-foreground">Starting Class for Gender Split</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Classes below this threshold remain co-educational. Classes starting from this grade will automatically segregate into Male / Female sections during promotion.
                                    </p>
                                </div>
                                <Select
                                    value={genderSplitClassId}
                                    disabled={savingPrefs}
                                    onValueChange={async (v) => {
                                        const prevClassId = genderSplitClassId;
                                        const prevInferred = genderSplitInferred;
                                        const newVal = v === "_none" ? null : v;
                                        setGenderSplitClassId(v);
                                        setGenderSplitInferred(false);
                                        setSavingPrefs(true);
                                        try {
                                            if (schoolInfo.id) {
                                                const { error } = await supabase.from("school_info").update({ gender_split_class_id: newVal }).eq("id", schoolInfo.id);
                                                if (error) throw error;
                                            } else {
                                                const { data, error } = await supabase.from("school_info").insert({ gender_split_class_id: newVal }).select().single();
                                                if (error) throw error;
                                                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
                                            }
                                            invalidateMasterCache("schoolInfo");
                                            toast.success(
                                                newVal
                                                    ? `Gender-based splitting will start from ${classes.find((c) => c.id === newVal)?.name || "selected class"}`
                                                    : "Gender-based splitting disabled"
                                            );
                                        } catch (err) {
                                            setGenderSplitClassId(prevClassId);
                                            setGenderSplitInferred(prevInferred);
                                            console.error("Failed to save gender split preference:", err);
                                            toast.error("Failed to save preference");
                                        } finally {
                                            setSavingPrefs(false);
                                        }
                                    }}
                                >
                                    <SelectTrigger className="w-full sm:w-[220px] font-semibold text-foreground">
                                        <SelectValue placeholder="Disabled" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="_none">Disabled (All Co-ed)</SelectItem>
                                        {classes.map((c) => (
                                            <SelectItem key={c.id} value={c.id}>
                                                {c.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            {detectedSegregatedClasses.length > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-surface-sunken text-xs text-muted-foreground">
                                    <span>
                                        Active Boys/Girls sections detected in:{" "}
                                        <strong className="text-foreground">
                                            {detectedSegregatedClasses.map((c) => c.name).join(", ")}
                                        </strong>
                                        {genderSplitInferred && " (synced from Classes — save to persist threshold for future promotions)."}
                                    </span>
                                    {genderSplitInferred && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={savingPrefs || !schoolInfo.id}
                                            className="h-7"
                                            onClick={async () => {
                                                const firstId = detectedSegregatedClasses[0]?.id;
                                                if (!firstId || !schoolInfo.id) return;
                                                setSavingPrefs(true);
                                                try {
                                                    const { error } = await supabase
                                                        .from("school_info")
                                                        .update({ gender_split_class_id: firstId })
                                                        .eq("id", schoolInfo.id);
                                                    if (error) throw error;
                                                    invalidateMasterCache("schoolInfo");
                                                    setGenderSplitInferred(false);
                                                    toast.success(`Saved starting class: ${detectedSegregatedClasses[0].name}`);
                                                } catch {
                                                    toast.error("Failed to save starting class");
                                                } finally {
                                                    setSavingPrefs(false);
                                                }
                                            }}
                                        >
                                            {savingPrefs ? "Saving..." : "Confirm & Save"}
                                        </Button>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* Result Evaluation Standard (Normal vs. Board Standard Dakhil) */}
                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                                <Award className="h-4 w-4 text-primary" />
                                Examination Result Evaluation Standard
                            </CardTitle>
                            <div className="flex items-center gap-2">
                                <Badge
                                    variant={boardEvalMode === "board_standard" ? "default" : "outline"}
                                    className={
                                        boardEvalMode === "board_standard"
                                            ? "bg-primary text-primary-foreground font-semibold text-xs px-3 py-1"
                                            : "text-muted-foreground font-semibold text-xs px-3 py-1"
                                    }
                                >
                                    {boardEvalMode === "board_standard" ? "BOARD STANDARD (DAKHIL)" : "NORMAL SYSTEM (DEFAULT)"}
                                </Badge>
                                <Button
                                    size="sm"
                                    onClick={() => handleSaveBoardSettings()}
                                    disabled={!isBoardDirty || savingBoardSettings}
                                    className="h-8 px-3 bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary-hover"
                                >
                                    <Save className="h-3.5 w-3.5" />
                                    {savingBoardSettings ? "Saving..." : "Save Policy"}
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="pt-5 space-y-6">
                            {/* Mode Selection Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5" role="radiogroup" aria-label="Evaluation system mode">
                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={boardEvalMode === "normal"}
                                    onClick={() => setBoardEvalMode("normal")}
                                    className={`text-left p-4 rounded-lg border cursor-pointer transition-all ${boardEvalMode === "normal"
                                        ?"border-primary bg-primary/5 ring-1 ring-primary/20"
                                        : "border-border bg-surface-sunken hover:border-border hover:bg-surface-hover"
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className={`p-2 rounded-md ${boardEvalMode === "normal" ? "bg-primary text-primary-foreground" : "bg-surface-sunken text-muted-foreground"}`}>
                                                <SlidersHorizontal className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <h2 className="text-sm font-medium text-foreground">Normal System</h2>
                                                <p className="text-[13px] text-muted-foreground">Traditional Independent Evaluation</p>
                                            </div>
                                        </div>
                                        <Badge variant={boardEvalMode === "normal" ? "default" : "outline"} className="text-[13px]">
                                            {boardEvalMode === "normal" ? "Selected" : "Inactive"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                                        Every individual paper is graded separately. Students must pass each paper independently with minimum 33% marks. Each paper counts as a separate course unit in GPA.
                                    </p>
                                </button>

                                <button
                                    type="button"
                                    role="radio"
                                    aria-checked={boardEvalMode === "board_standard"}
                                    onClick={() => setBoardEvalMode("board_standard")}
                                    className={`text-left p-4 rounded-lg border cursor-pointer transition-all ${boardEvalMode === "board_standard"
                                        ?"border-primary bg-primary/5 ring-1 ring-primary/20"
                                        : "border-border bg-surface-sunken hover:border-border hover:bg-surface-hover"
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className={`p-2 rounded-md ${boardEvalMode === "board_standard" ? "bg-primary text-primary-foreground" : "bg-surface-sunken text-muted-foreground"}`}>
                                                <GraduationCap className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <h2 className="text-sm font-medium text-foreground">Board Standard System</h2>
                                                <p className="text-[13px] text-muted-foreground">Official SSC &amp; Dakhil Regulations</p>
                                            </div>
                                        </div>
                                        <Badge variant={boardEvalMode === "board_standard" ? "default" : "outline"} className="text-[13px]">
                                            {boardEvalMode === "board_standard" ? "Selected" : "Inactive"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                                        Paired 1st &amp; 2nd papers (Bangla, English, Arabic, Quran &amp; Hadith) are combined out of 200 with aggregate 66-mark pass rule, combined letter grade &amp; GP, and 1 credit unit in GPA divisor.
                                    </p>
                                </button>
                            </div>

                            {/* Detailed Board Configuration Options (When Board Standard is Active) */}
                            {boardEvalMode === "board_standard" && (
                                <div className="space-y-5 pt-3 border-t border-border animate-in fade-in-50 duration-200">
                                    {/* Applicable Classes Selection */}
                                    <div className="space-y-2.5">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                                            <Label className="text-muted-foreground">
                                                Applicable Classes
                                            </Label>
                                            <span className="text-[13px] text-muted-foreground">
                                                Selected classes will evaluate under board standards
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {classes.map((cls) => {
                                                const isSelected = boardClasses.includes(cls.name);
                                                return (
                                                    <Button
                                                        key={cls.id}
                                                        type="button"
                                                        size="sm"
                                                        variant={isSelected ? "default" : "outline"}
                                                        onClick={() => {
                                                            if (isSelected) {
                                                                setBoardClasses(boardClasses.filter((c) => c !== cls.name));
                                                            } else {
                                                                setBoardClasses([...boardClasses, cls.name]);
                                                            }
                                                        }}
                                                        className={`h-8 font-medium gap-1.5 ${isSelected ? "bg-primary text-primary-foreground font-semibold shadow-none" : "text-muted-foreground hover:text-foreground" }`}
                                                    >
                                                        {isSelected ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
                                                        {cls.name}
                                                    </Button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Exam Scope Selection */}
                                    <div className="space-y-3 pt-2">
                                        <Label className="text-muted-foreground">
                                            Examination Scope
                                        </Label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Examination scope">
                                            <label
                                                htmlFor="board-scope-all"
                                                className={`p-3.5 rounded-lg border cursor-pointer transition-all flex items-start gap-3 ${boardExamScope === "all"
                                                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                                                    : "border-border bg-surface-sunken hover:border-border hover:bg-surface-hover"
                                                    }`}
                                            >
                                                <input
                                                    id="board-scope-all"
                                                    name="board-exam-scope"
                                                    type="radio"
                                                    checked={boardExamScope === "all"}
                                                    onChange={() => setBoardExamScope("all")}
                                                    className="mt-0.5"
                                                />
                                                <div>
                                                    <h3 className="text-[13.5px] font-medium text-foreground">All Examinations</h3>
                                                    <p className="text-[13px] text-muted-foreground mt-0.5">
                                                        Apply board standard logic across all examinations for the selected classes.
                                                    </p>
                                                </div>
                                            </label>

                                            <label
                                                htmlFor="board-scope-specific"
                                                className={`p-3.5 rounded-lg border cursor-pointer transition-all flex items-start gap-3 ${boardExamScope === "specific"
                                                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                                                    : "border-border bg-surface-sunken hover:border-border hover:bg-surface-hover"
                                                    }`}
                                            >
                                                <input
                                                    id="board-scope-specific"
                                                    name="board-exam-scope"
                                                    type="radio"
                                                    checked={boardExamScope === "specific"}
                                                    onChange={() => setBoardExamScope("specific")}
                                                    className="mt-0.5"
                                                />
                                                <div>
                                                    <h3 className="text-[13.5px] font-medium text-foreground">Specific Examinations Only</h3>
                                                    <p className="text-[13px] text-muted-foreground mt-0.5">
                                                        Select designated examinations (e.g., Pre-Test, Test, Annual) where board standards apply.
                                                    </p>
                                                </div>
                                            </label>
                                        </div>

                                        {/* Specific Exam Checkboxes */}
                                        {boardExamScope === "specific" && (
                                            <div className="p-3.5 rounded-lg bg-surface-sunken space-y-2.5">
                                                <Label className="text-[13px] text-foreground">
                                                    Select Board-Standard Target Examinations:
                                                </Label>
                                                {examsList.length === 0 ? (
                                                    <p className="text-xs text-muted-foreground">No examination terms found.</p>
                                                ) : (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                                        {examsList.map((ex) => {
                                                            const isChecked = boardExamIds.includes(ex.id);
                                                            return (
                                                                <label
                                                                    key={ex.id}
                                                                    className={`flex items-center gap-2 p-2 rounded-md border text-xs cursor-pointer transition-colors ${isChecked
                                                                        ? "bg-card border-primary/40 font-semibold text-foreground"
                                                                        : "bg-card/50 border-border text-muted-foreground hover:text-foreground"
                                                                        }`}
                                                                >
                                                                    <Checkbox
                                                                        checked={isChecked}
                                                                        onCheckedChange={(checked) => {
                                                                            if (checked === true) {
                                                                                setBoardExamIds((prev) =>
                                                                                    prev.includes(ex.id) ? prev : [...prev, ex.id]
                                                                                );
                                                                            } else {
                                                                                setBoardExamIds((prev) =>
                                                                                    prev.filter((id) => id !== ex.id)
                                                                                );
                                                                            }
                                                                        }}
                                                                    />
                                                                    <span className="truncate">{ex.name.replace(/\bSEMESTER\b/g, "Semester")}</span>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Paired Subjects Rules */}
                                    <div className="space-y-3 pt-2">
                                        <div className="flex items-center justify-between">
                                            <Label className="text-muted-foreground">
                                                Configurable Subject Pairing Rules (Combined 200 Marks / 66 Pass)
                                            </Label>
                                            <span className="text-[13px] text-muted-foreground">
                                                Toggle enabled pairs
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {boardSubjectPairs.map((pair, index) => (
                                                <div
                                                    key={pair.name}
                                                    className="flex items-center justify-between p-3.5 rounded-lg bg-surface-sunken gap-3"
                                                >
                                                    <div className="space-y-0.5 min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <h3 className="text-[13.5px] font-medium text-foreground">{pair.name}</h3>
                                                            <Badge variant="outline" className="text-[13px] font-mono">
                                                                {pair.fullMarks} Marks &bull; Pass: {pair.passMarks}
                                                            </Badge>
                                                        </div>
                                                        <p className="text-[13px] text-muted-foreground">
                                                            {pair.paper1} + {pair.paper2}
                                                        </p>
                                                    </div>
                                                    <Switch
                                                        className="shrink-0"
                                                        aria-label={`Enable ${pair.name} pairing`}
                                                        checked={pair.enabled !== false}
                                                        onCheckedChange={(checked) => {
                                                            const updated = [...boardSubjectPairs];
                                                            updated[index] = { ...updated[index], enabled: checked };
                                                            setBoardSubjectPairs(updated);
                                                        }}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 3: EXAM RATES & DUTIES
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="exam_rates" className="space-y-6 animate-in fade-in-50 duration-200">
                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-4 border-b border-border">
                            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                                <Coins className="h-5 w-5 text-primary" />
                                Exam Invigilation Duty Remuneration Rate
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Standard Duty Rate Input */}
                            <div className="max-w-md p-4 rounded-lg bg-surface-sunken space-y-2">
                                <Label className="text-foreground">Standard Rate Per Duty</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold text-xs">
                                        BDT
                                    </span>
                                    <Input type="number" min="0" step="1" value={examDutyRate} onChange={(e) => setExamDutyRate(e.target.value)}
                                        placeholder="500"
                                        className="pl-12 text-sm font-mono font-semibold text-right"
                                    />
                                </div>
                                <p className="text-[13px] text-muted-foreground">
                                    This standard rate automatically multiplies by teacher duty counts on the Total Duty List and remuneration slips.
                                </p>
                            </div>

                            {/* Guest Invigilators Section */}
                            <div className="space-y-4 pt-2">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h2 className="text-sm font-medium flex items-center gap-2 text-foreground">
                                            <Users className="h-4 w-4 text-primary" />
                                            Guest &amp; External Invigilators
                                        </h2>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            External teachers and temporary invigilators who should be listed on duty rosters and remuneration sheets.
                                        </p>
                                    </div>
                                    <Badge variant="outline" className="font-semibold px-3 py-1">
                                        {guestInvigilators.length} {guestInvigilators.length === 1 ? "Teacher" : "Teachers"}
                                    </Badge>
                                </div>

                                {/* Add Guest Form */}
                                <div className="p-4 rounded-lg bg-surface-sunken space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-[13px] text-muted-foreground">Teacher Name *</Label>
                                            <Input value={newGuestName} onChange={(e) => setNewGuestName(e.target.value)}
                                                placeholder="e.g. Md. Rafiqul Islam"
                                                
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[13px] text-muted-foreground">Designation</Label>
                                            <Input value={newGuestDesignation} onChange={(e) => setNewGuestDesignation(e.target.value)}
                                                placeholder="Guest Invigilator"
                                                
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[13px] text-muted-foreground">Contact Phone</Label>
                                            <Input value={newGuestPhone} onChange={(e) => setNewGuestPhone(e.target.value)}
                                                placeholder="Enter 11-digit mobile number"
                                                
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[13px] text-muted-foreground">Default Duties</Label>
                                            <Input type="number" min="1" value={newGuestDuties} onChange={(e) => setNewGuestDuties(e.target.value)}
                                                placeholder="1"
                                                className="font-mono text-center font-semibold"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex justify-end">
                                        <Button type="button" size="sm" onClick={handleAddGuestInvigilator} disabled={!newGuestName.trim()} className="px-4 bg-primary text-primary-foreground gap-1.5 shadow-none" >
                                            <Plus className="h-3.5 w-3.5" /> Add Guest Invigilator
                                        </Button>
                                    </div>
                                </div>

                                {/* Guest Invigilators Table */}
                                <div className="border border-border rounded-lg overflow-hidden">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-surface-sunken hover:bg-surface-hover">
                                                <TableHead>Teacher Name</TableHead>
                                                <TableHead>Designation</TableHead>
                                                <TableHead>Phone Number</TableHead>
                                                <TableHead className="text-center w-32">Default Duties</TableHead>
                                                <TableHead className="text-right w-16">Action</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {guestInvigilators.map((g) => (
                                                <TableRow key={g.id} className="hover:bg-surface-hover">
                                                    <TableCell className="text-xs font-semibold">{g.name}</TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">{g.designation || "Guest Invigilator"}</TableCell>
                                                    <TableCell className="text-xs font-mono">{g.phone || "—"}</TableCell>
                                                    <TableCell className="text-center">
                                                        <Input type="number" min="0" value={g.default_duties ?? 1} onChange={(e) => handleUpdateGuestDuties(g.id, parseInt(e.target.value) || 0)}
                                                            className="h-7 w-16 mx-auto font-mono font-semibold text-center px-1"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button type="button" variant="ghost" size="sm" onClick={() => handleRemoveGuestInvigilator(g.id)}
                                                            className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                            {guestInvigilators.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                                                        No guest invigilators configured. Add external teachers using the form above.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>

                            <div className="pt-2">
                                <Button onClick={handleSaveExamDutyRate} disabled={!isDutyDirty || savingDutyRate} className="px-5 bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary-hover">
                                    <Save className="h-4 w-4" />
                                    {savingDutyRate ? "Saving..." : "Save Duty Rate & Guests"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Oral Remuneration Settings Card */}
                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-4 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                                <BookOpen className="h-5 w-5 text-primary" />
                                Oral Subjects Remuneration Policy
                            </CardTitle>
                            <Badge variant={includeOralInBill ?"default" :"outline"} className="px-3 py-1">
                                {includeOralInBill ? "Oral In Bills: Included (ON)" : "Oral In Bills: Excluded (OFF)"}
                            </Badge>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Toggle Row */}
                            <div className="flex items-center justify-between rounded-lg bg-surface-sunken p-5 gap-4">
                                <div className="space-y-1 flex-1">
                                    <Label className="text-sm text-foreground">
                                        Include Oral Subjects in Checking &amp; Recheck Bill
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        When enabled, oral subjects will be calculated in script checking remuneration vouchers. When disabled, oral subjects are excluded from script counts and payable totals.
                                    </p>
                                </div>
                                <Switch
                                    aria-label="Include Oral Subjects in Checking & Recheck Bill"
                                    checked={includeOralInBill}
                                    onCheckedChange={handleToggleOralInBill}
                                />
                            </div>

                            {/* Subject Selection Section */}
                            <div className="space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-sm font-medium flex items-center gap-2 text-foreground">
                                            <BookOpen className="h-4 w-4 text-primary" />
                                            Designated Oral Subjects
                                            <Badge variant="secondary" className="font-mono">
                                                {oralSubjectNames.length} Selected
                                            </Badge>
                                        </h2>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            Select all subjects that represent oral/viva exams. The policy switch above applies specifically to these subjects.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 w-full sm:w-auto">
                                        <Button type="button" variant="outline" size="sm" onClick={handleAutoDetectOralSubjects} className="flex-auto sm:flex-none min-w-fit min-h-0 h-9 sm:h-8 px-3 gap-1.5 shadow-none border-border" >
                                            <Search className="h-3.5 w-3.5 text-primary" />
                                            Auto-Detect
                                        </Button>
                                        <Button type="button" variant="ghost" size="sm" onClick={handleClearOralSubjects} disabled={oralSubjectNames.length === 0} className="flex-auto sm:flex-none min-w-fit min-h-0 h-9 sm:h-8 px-2.5 text-muted-foreground hover:text-destructive shadow-none" >
                                            Clear All
                                        </Button>
                                    </div>
                                </div>

                                {/* Search Bar */}
                                <div className="relative max-w-sm">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input placeholder="Search subjects..." value={oralSearchQuery} onChange={(e) => setOralSearchQuery(e.target.value)}
                                        className="h-8 pl-8"
                                    />
                                </div>

                                {/* Subjects Chips */}
                                <div className="p-4 rounded-lg bg-surface-sunken min-h-[90px]">
                                    {allUniqueSubjectNames.length === 0 ? (
                                        <p className="text-xs text-muted-foreground py-3 text-center">
                                            No subjects loaded. Add subjects in Academic &gt; Subjects first.
                                        </p>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {allUniqueSubjectNames
                                                .filter(
                                                    (name) =>
                                                        !oralSearchQuery.trim() ||
                                                        name.toLowerCase().includes(oralSearchQuery.trim().toLowerCase())
                                                )
                                                .map((subjectName) => {
                                                    const isSelected = oralSubjectNames.includes(subjectName);
                                                    return (
                                                        <button
                                                            key={subjectName}
                                                            type="button"
                                                            onClick={() => handleToggleOralSubject(subjectName)}
                                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${isSelected
                                                                ?"bg-primary text-primary-foreground border-primary"
                                                                : "bg-card text-muted-foreground border-border hover:bg-surface-hover hover:text-foreground"
                                                                }`}
                                                        >
                                                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                            <span>{subjectName}</span>
                                                            {isSelected && (
                                                                <span className="text-[13px] font-mono px-1 py-0.2 rounded bg-primary-foreground/20 text-primary-foreground font-semibold">
                                                                    ORAL
                                                                </span>
                                                            )}
                                                        </button>
                                                    );
                                                })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Class-Wise Paper Checking & Rechecking Rates */}
                    <Card className="border border-border bg-card">
                        <CardHeader className="pb-4 border-b border-border">
                            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
                                <Coins className="h-5 w-5 text-primary" />
                                Class-Wise Script Evaluation &amp; Rechecking Rates
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-5">
                            {/* Batch Rate Applicator Toolbar */}
                            <div className="p-4 rounded-lg bg-surface-sunken flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
                                <div className="space-y-0.5">
                                    <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                        <Zap className="h-3.5 w-3.5 text-primary" />
                                        Batch Rate Applicator
                                    </p>
                                    <p className="text-[13px] text-muted-foreground">Quickly set uniform rates across all classes at once.</p>
                                </div>

                                <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                                    <div className="flex items-center gap-1.5 w-full sm:w-auto">
                                        <div className="relative flex-1 sm:flex-none sm:w-28">
                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground font-semibold">
                                                BDT
                                            </span>
                                            <Input type="number" min="0" step="0.01" placeholder="Main" value={batchMainRate} onChange={(e) => setBatchMainRate(e.target.value)}
                                                className="pl-11 h-9 sm:h-8 font-mono font-semibold"
                                            />
                                        </div>
                                        <Button type="button" size="sm" variant="outline" onClick={handleApplyBatchMainRate} className="min-h-0 h-9 sm:h-8 px-3 shrink-0 border-border shadow-none" >
                                            Set All Main
                                        </Button>
                                    </div>

                                    <div className="flex items-center gap-1.5 w-full sm:w-auto">
                                        <div className="relative flex-1 sm:flex-none sm:w-28">
                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-primary font-semibold">
                                                BDT
                                            </span>
                                            <Input type="number" min="0" step="0.01" placeholder="Recheck" value={batchRecheckRate} onChange={(e) => setBatchRecheckRate(e.target.value)}
                                                className="pl-11 h-9 sm:h-8 font-mono font-semibold text-primary"
                                            />
                                        </div>
                                        <Button type="button" size="sm" variant="outline" onClick={handleApplyBatchRecheckRate} className="min-h-0 h-9 sm:h-8 px-3 shrink-0 border-border shadow-none" >
                                            Set All Recheck
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* Class Cards Grid */}
                            {classes.length === 0 ? (
                                <div className="py-8 text-center text-xs text-muted-foreground">
                                    No classes found. Classes will appear here once configured in Classes &amp; Sections.
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                                    {classes.map((cls) => (
                                        <div
                                            key={cls.id}
                                            className="p-4 rounded-xl bg-card border border-border hover:border-primary/30 transition-all space-y-3"
                                        >
                                            <div className="flex items-center justify-between border-b border-border pb-2">
                                                <Label className="text-foreground truncate">{cls.name}</Label>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div className="space-y-1">
                                                    <span className="text-[13px] font-semibold text-muted-foreground block truncate">
                                                        Main Checking
                                                    </span>
                                                    <div className="relative">
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground font-semibold text-[13px]">
                                                            BDT
                                                        </span>
                                                        <Input type="number" min="0" step="0.01" value={classRates[cls.id] ?? "0"} onChange={(e) =>
                                                            setClassRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                        }
                                                            className="pl-11 h-8 font-mono font-semibold text-right"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-[13px] font-semibold text-primary block truncate">
                                                        Rechecking
                                                    </span>
                                                    <div className="relative">
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-primary/70 font-semibold text-[13px]">
                                                            BDT
                                                        </span>
                                                        <Input type="number" min="0" step="0.01" value={classRecheckRates[cls.id] ?? "0"} onChange={(e) =>
                                                            setClassRecheckRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                        }
                                                            className="pl-11 h-8 font-mono font-semibold text-right text-primary"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="pt-2">
                                <Button size="sm" onClick={handleSaveClassRates} disabled={!isClassRatesDirty || savingClassRates} className="px-6 bg-primary text-primary-foreground shadow-none hover:bg-primary-hover" >
                                    <Save className="h-4 w-4 mr-1.5" />
                                    {savingClassRates ? "Saving Changes..." : "Save Class Evaluation Rates"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 4: APPEARANCE (SUPER ADMIN ONLY)
                   ═══════════════════════════════════════════════════════ */}
                {role === "super_admin" && (
                    <TabsContent value="appearance" className="space-y-6 animate-in fade-in-50 duration-200">
                        <AppearanceSettingsTab
                            schoolName={schoolInfo.name}
                            academicYear={schoolInfo.current_academic_year}
                        />
                    </TabsContent>
                )}

                {/* ═══════════════════════════════════════════════════════
                    TAB 5: ACCESS & SECURITY
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="security" className="space-y-6 animate-in fade-in-50 duration-200">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* User Accounts Card — super_admin only (matches API/route guard) */}
                        {role === "super_admin" && (
                            <Card className="border border-border bg-card flex flex-col">
                                <CardHeader className="pb-3 border-b border-border">
                                    <div className="p-2.5 rounded-lg bg-primary/10 text-primary w-fit mb-2">
                                        <Users className="h-5 w-5" />
                                    </div>
                                    <CardTitle className="text-base font-semibold text-foreground">
                                        User Management &amp; Role Accounts
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-5 flex-1 flex flex-col justify-between gap-4">
                                    <dl className="p-3.5 rounded-lg bg-surface-sunken divide-y divide-border/70 text-xs">
                                        <div className="flex flex-col sm:grid sm:grid-cols-[155px_1fr] sm:items-baseline gap-0.5 sm:gap-4 py-2 first:pt-0 last:pb-0">
                                            <dt className="text-muted-foreground font-medium">Supported Roles</dt>
                                            <dd className="font-semibold text-foreground leading-snug">{Object.values(ROLE_LABELS_EN).join(", ")}</dd>
                                        </div>
                                        <div className="flex flex-col sm:grid sm:grid-cols-[155px_1fr] sm:items-baseline gap-0.5 sm:gap-4 py-2 first:pt-0 last:pb-0">
                                            <dt className="text-muted-foreground font-medium">Class Teacher Linking</dt>
                                            <dd className="font-semibold text-foreground leading-snug">Class &amp; Section Assignment</dd>
                                        </div>
                                    </dl>
                                    <Button asChild className="w-full bg-primary text-primary-foreground gap-1.5 shadow-none">
                                        <Link href="/settings/users">
                                            Manage User Accounts <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                        </Link>
                                    </Button>
                                </CardContent>
                            </Card>
                        )}

                        {/* Permissions Matrix Card */}
                        <Card className="border border-border bg-card flex flex-col">
                            <CardHeader className="pb-3 border-b border-border">
                                <div className="p-2.5 rounded-lg bg-primary/10 text-primary w-fit mb-2">
                                    <Shield className="h-5 w-5" />
                                </div>
                                <CardTitle className="text-base font-semibold text-foreground">
                                    Role-Based Permissions Matrix
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-5 flex-1 flex flex-col justify-between gap-4">
                                <dl className="p-3.5 rounded-lg bg-surface-sunken divide-y divide-border/70 text-xs">
                                    <div className="flex flex-col sm:grid sm:grid-cols-[155px_1fr] sm:items-baseline gap-0.5 sm:gap-4 py-2 first:pt-0 last:pb-0">
                                        <dt className="text-muted-foreground font-medium">RBAC Status</dt>
                                        <dd className="font-semibold text-foreground leading-snug">Strict Server &amp; Client Enforced</dd>
                                    </div>
                                    <div className="flex flex-col sm:grid sm:grid-cols-[155px_1fr] sm:items-baseline gap-0.5 sm:gap-4 py-2 first:pt-0 last:pb-0">
                                        <dt className="text-muted-foreground font-medium">Access Control</dt>
                                        <dd className="font-semibold text-foreground leading-snug tabular-nums">{CANONICAL_PERMISSION_MATRIX.length} Module Access Policies</dd>
                                    </div>
                                </dl>
                                <Button asChild variant="outline" className="w-full border-border gap-1.5 shadow-none">
                                    <Link href="/settings/permissions">
                                        View Permissions Matrix <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                    </Link>
                                </Button>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
            </Tabs>
        </div>
    );
}

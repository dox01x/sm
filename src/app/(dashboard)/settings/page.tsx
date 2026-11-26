"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePromotionReminder } from "@/lib/hooks/usePromotionReminder";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { createClient } from "@/lib/supabase/client";
import {
    GRADING_RULE_COLUMNS,
    SCHOOL_INFO_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, GradingRule, Exam, SchoolInfo } from "@/lib/database.types";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import { safeAssetUrlSchema, safeHttpUrlSchema } from "@/lib/schemas/api";
import { DEFAULT_BOARD_SUBJECT_PAIRS, type SubjectPairConfig } from "@/lib/academic-calculator";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import { toast } from "sonner";
import {
    Settings,
    Building2,
    Save,
    AlertCircle,
    CheckCircle2,
    SlidersHorizontal,
    Bell,
    Users,
    Plus,
    Trash2,
    Check,
    Search,
    BookOpen,
    Coins,
    FileCheck,
    Shield,
    ArrowRight,
    ExternalLink,
    CalendarCheck,
    ArrowUpCircle,
    CalendarDays,
    Wallet,
    UserCog,
    Sparkles,
    Zap,
    Image as ImageIcon,
    GraduationCap,
    Award,
    CheckSquare,
    Square,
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
    const { role } = useUserRole();

    // Core state
    const [classes, setClasses] = useState<Class[]>([]);
    const [_gradingRules, setGradingRules] = useState<GradingRule[]>([]);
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
        government_text: "",
        principal_name: "",
        established_year: "",
        current_academic_year: currentYearStr,
        last_promotion_year: "",
    });
    const [savingSchoolInfo, setSavingSchoolInfo] = useState(false);
    const [logoImgError, setLogoImgError] = useState(false);

    // Academic & System Preferences State
    const [detailedMarks, setDetailedMarks] = useState(false);
    const [promotionCheckEnabled, setPromotionCheckEnabled] = useState(true);
    const [genderSplitClassId, setGenderSplitClassId] = useState<string>("_none");
    const [_savingPrefs, setSavingPrefs] = useState(false);

    // Board Standard (SSC / Dakhil) Result Evaluation State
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
        ["school", "academic", "duty", "evaluation", "security"] as const,
        "school"
    );
    const [oralSearchQuery, setOralSearchQuery] = useState<string>("");

    const supabase = useMemo(() => createClient(), []);

    // Initial Data Fetching
    useEffect(() => {
        (async () => {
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
                    setSchoolInfo({
                        id: schoolData.id || "",
                        name: schoolData.name || "",
                        address: schoolData.address || "",
                        phone: schoolData.phone || "",
                        email: schoolData.email || "",
                        logo_url: schoolData.logo_url || "",
                        eiin: schoolData.eiin || "",
                        school_code: schoolData.school_code || "",
                        website: schoolData.website || "",
                        government_text: schoolData.government_text || "",
                        principal_name: schoolData.principal_name || "",
                        established_year: schoolData.established_year || "",
                        current_academic_year: resolvedAcademicYear,
                        last_promotion_year: schoolData.last_promotion_year || "",
                    });

                    if (!schoolData.current_academic_year && schoolData.id) {
                        await supabase
                            .from("school_info")
                            .update({ current_academic_year: resolvedAcademicYear })
                            .eq("id", schoolData.id);
                    }

                    if (schoolData.detailed_marks !== undefined) setDetailedMarks(schoolData.detailed_marks);
                    if (schoolData.gender_split_class_id) setGenderSplitClassId(schoolData.gender_split_class_id);
                    if (schoolData.exam_duty_rate !== undefined && schoolData.exam_duty_rate !== null) {
                        setExamDutyRate(String(schoolData.exam_duty_rate));
                    }
                    if (schoolData.guest_invigilators && Array.isArray(schoolData.guest_invigilators)) {
                        setGuestInvigilators(schoolData.guest_invigilators as GuestInvigilatorConfig[]);
                    }
                    if (schoolData.board_evaluation_mode) {
                        setBoardEvalMode(schoolData.board_evaluation_mode);
                    }
                    if (Array.isArray(schoolData.board_evaluation_classes) && schoolData.board_evaluation_classes.length > 0) {
                        setBoardClasses(schoolData.board_evaluation_classes);
                    }
                    if (schoolData.board_evaluation_exam_scope) {
                        setBoardExamScope(schoolData.board_evaluation_exam_scope);
                    }
                    if (Array.isArray(schoolData.board_evaluation_exam_ids)) {
                        setBoardExamIds(schoolData.board_evaluation_exam_ids);
                    }
                    if (Array.isArray(schoolData.board_subject_pairs) && schoolData.board_subject_pairs.length > 0) {
                        setBoardSubjectPairs(schoolData.board_subject_pairs as SubjectPairConfig[]);
                    }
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

                const gRes = await supabase
                    .from("grading_rules")
                    .select(GRADING_RULE_COLUMNS)
                    .order("min_marks", { ascending: false });

                setClasses(loadedClasses);
                setGradingRules(gRes.data || []);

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

                // Load oral bill preferences
                if (typeof window !== "undefined") {
                    const savedOralBill = localStorage.getItem("include_oral_in_paper_bill");
                    if (savedOralBill !== null) {
                        try {
                            setIncludeOralInBill(JSON.parse(savedOralBill));
                        } catch (err) {
                            console.warn("[SettingsPage] Failed to parse include_oral_in_paper_bill:", err);
                        }
                    } else if (schoolData?.include_oral_in_bill !== undefined && schoolData?.include_oral_in_bill !== null) {
                        setIncludeOralInBill(Boolean(schoolData.include_oral_in_bill));
                    }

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
                    } else if (schoolData?.oral_subject_names && Array.isArray(schoolData.oral_subject_names) && schoolData.oral_subject_names.length > 0) {
                        setOralSubjectNames(schoolData.oral_subject_names);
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
            }
        })();
    }, [supabase, currentYearStr]);

    const { shouldShow: shouldShowPromotionReminder, currentYear: promotionCurrentYear, dismiss: dismissReminder } =
        usePromotionReminder(schoolInfo.current_academic_year);

    // Save School Information Handler
    const handleSaveSchoolInfo = async () => {
        if (!schoolInfo.name.trim()) {
            toast.error("Institution name is required");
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

        setSavingSchoolInfo(true);
        try {
            const basePayload = {
                name: schoolInfo.name.trim(),
                address: schoolInfo.address.trim(),
                phone: schoolInfo.phone.trim(),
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
        setIncludeOralInBill(checked);
        if (typeof window !== "undefined") {
            localStorage.setItem("include_oral_in_paper_bill", JSON.stringify(checked));
            window.dispatchEvent(new Event("storage"));
        }
        try {
            if (schoolInfo.id) {
                await supabase.from("school_info").update({ include_oral_in_bill: checked }).eq("id", schoolInfo.id);
            }
        } catch (err) {
            console.warn("[SettingsPage] Failed to persist include_oral_in_bill:", err);
        }
        toast.success(checked ? "Oral subjects included in Checking & Recheck bills" : "Oral subjects excluded from Checking & Recheck bills");
    };

    // Toggle Single Oral Subject
    const handleToggleOralSubject = async (subjectName: string) => {
        const isCurrentlySelected = oralSubjectNames.includes(subjectName);
        const updated = isCurrentlySelected
            ? oralSubjectNames.filter((name) => name !== subjectName)
            : [...oralSubjectNames, subjectName];

        setOralSubjectNames(updated);
        if (typeof window !== "undefined") {
            localStorage.setItem("oral_subject_names", JSON.stringify(updated));
            window.dispatchEvent(new Event("storage"));
        }
        try {
            if (schoolInfo.id) {
                await supabase.from("school_info").update({ oral_subject_names: updated }).eq("id", schoolInfo.id);
            }
        } catch (err) {
            console.warn("[SettingsPage] Failed to persist oral_subject_names:", err);
        }
        toast.success(isCurrentlySelected ? `Removed "${subjectName}" from oral list` : `Added "${subjectName}" to oral list`);
    };

    // Auto-detect Oral Subjects
    const handleAutoDetectOralSubjects = async () => {
        const detected = allUniqueSubjectNames.filter((name) =>
            /\b(oral|viva|viva-voce)\b/i.test(name)
        );
        const finalSelection = detected.length > 0 ? detected : ["Noorani Oral", "Quran Oral"];
        setOralSubjectNames(finalSelection);
        if (typeof window !== "undefined") {
            localStorage.setItem("oral_subject_names", JSON.stringify(finalSelection));
            window.dispatchEvent(new Event("storage"));
        }
        try {
            if (schoolInfo.id) {
                await supabase.from("school_info").update({ oral_subject_names: finalSelection }).eq("id", schoolInfo.id);
            }
        } catch (err) {
            console.warn("[SettingsPage] Failed to persist auto-detected oral_subject_names:", err);
        }
        toast.success(`Auto-detected ${finalSelection.length} oral subjects`);
    };

    // Clear All Oral Subjects
    const handleClearOralSubjects = async () => {
        setOralSubjectNames([]);
        if (typeof window !== "undefined") {
            localStorage.setItem("oral_subject_names", JSON.stringify([]));
            window.dispatchEvent(new Event("storage"));
        }
        try {
            if (schoolInfo.id) {
                await supabase.from("school_info").update({ oral_subject_names: [] }).eq("id", schoolInfo.id);
            }
        } catch (err) {
            console.warn("[SettingsPage] Failed to clear oral_subject_names:", err);
        }
        toast.info("Oral subjects list cleared");
    };

    // Guest Invigilator Handlers
    const handleAddGuestInvigilator = () => {
        if (!newGuestName.trim()) {
            toast.error("Please enter guest teacher name");
            return;
        }
        const newGuest: GuestInvigilatorConfig = {
            id: `guest_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            name: newGuestName.trim(),
            designation: newGuestDesignation.trim() || "Guest Invigilator",
            phone: newGuestPhone.trim(),
            default_duties: Math.max(1, parseInt(newGuestDuties) || 1),
        };
        setGuestInvigilators((prev) => [...prev, newGuest]);
        setNewGuestName("");
        setNewGuestDesignation("Guest Invigilator");
        setNewGuestPhone("");
        setNewGuestDuties("1");
        toast.success("Guest invigilator added to list");
    };

    const handleRemoveGuestInvigilator = (id: string) => {
        setGuestInvigilators((prev) => prev.filter((g) => g.id !== id));
        toast.info("Guest invigilator removed");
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
                await supabase.from("school_info").update(payload).eq("id", schoolInfo.id);
            } else {
                const { data } = await supabase.from("school_info").insert(payload).select().single();
                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
            }
            invalidateMasterCache("schoolInfo");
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
        toast.success(`Applied ${batchMainRate} BDT main check rate to all classes`);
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
        toast.success(`Applied ${batchRecheckRate} BDT recheck rate to all classes`);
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
            await Promise.all(updatePromises);
            setClasses((prev) =>
                prev.map((c) => ({
                    ...c,
                    paper_checking_rate: parseFloat(classRates[c.id]) || 0,
                    paper_recheck_rate: parseFloat(classRecheckRates[c.id]) || 0,
                }))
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
                        {dbConnected === true && (
                            <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--badge-success-bg)] border border-[var(--badge-success-border)] text-[var(--badge-success-text)]">
                                Database Connected
                            </span>
                        )}
                        {dbConnected === false && (
                            <span className="inline-flex items-center h-6 px-2 text-xs font-medium rounded bg-[var(--badge-error-bg)] border border-[var(--badge-error-border)] text-[var(--badge-error-text)] gap-1">
                                <AlertCircle className="h-3.5 w-3.5" />
                                Database Offline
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
                <div className="border border-[var(--badge-error-border)] bg-[var(--badge-error-bg)] rounded-lg p-4 flex items-start gap-3">
                    <AlertCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
                    <div>
                        <p className="text-sm font-semibold text-destructive">Database Connection Failed</p>
                        <p className="text-xs text-muted-foreground mt-1">
                            Please check your Supabase credentials in <code className="bg-surface px-1 py-0.5 rounded border border-border font-mono">.env.local</code> and make sure the database is running properly.
                        </p>
                    </div>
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
                    <div className="flex gap-2 shrink-0">
                        <Button asChild size="sm">
                            <Link href="/promotion">
                                Promote Students <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                            </Link>
                        </Button>
                        <Button variant="secondary" size="sm" onClick={dismissReminder}>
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
                            Academic & Rules
                        </TabsTrigger>
                        <TabsTrigger value="duty" className="gap-2">
                            <Coins className="h-4 w-4" strokeWidth={1.5} />
                            Exam Duties & Rates
                        </TabsTrigger>
                        <TabsTrigger value="evaluation" className="gap-2">
                            <FileCheck className="h-4 w-4" strokeWidth={1.5} />
                            Script Evaluation & Oral
                        </TabsTrigger>
                        <TabsTrigger value="security" className="gap-2">
                            <Shield className="h-4 w-4" strokeWidth={1.5} />
                            Access & Security
                        </TabsTrigger>
                    </TabsList>
                </div>

                {/* ═══════════════════════════════════════════════════════
                    TAB 1: SCHOOL PROFILE
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="school" className="space-y-6 animate-in fade-in-50 duration-200">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* Live School Identity Preview Card */}
                        <div className="lg:col-span-1 space-y-4">
                            <Card className="border border-border/70 bg-card rounded-lg overflow-hidden">
                                <CardHeader className="pb-3 border-b border-border/40">
                                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                                        <Building2 className="h-4 w-4 text-primary" />
                                        Identity Preview
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-5 space-y-4">
                                    {/* Logo & School Header */}
                                    <div className="flex flex-col items-center text-center p-4 rounded-lg bg-card border border-border/50">
                                        <div className="h-20 w-20 rounded-lg bg-muted border-2 border-border/80 flex items-center justify-center overflow-hidden mb-3 shadow-xs">
                                            {schoolInfo.logo_url && !logoImgError ? (
                                                /* eslint-disable-next-line @next/next/no-img-element */
                                                <img
                                                    src={schoolInfo.logo_url}
                                                    alt="School Logo"
                                                    className="h-full w-full object-contain p-1"
                                                    onError={() => setLogoImgError(true)}
                                                />
                                            ) : (
                                                <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
                                            )}
                                        </div>
                                        <h3 className="font-bold text-base text-foreground leading-tight">
                                            {schoolInfo.name || "School Name Not Configured"}
                                        </h3>
                                        <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                                            {schoolInfo.address || "No address specified"}
                                        </p>
                                        <div className="flex flex-wrap gap-1.5 justify-center mt-3">
                                            {schoolInfo.established_year && (
                                                <Badge variant="secondary" className="text-[10px] font-semibold">
                                                    Est. {schoolInfo.established_year}
                                                </Badge>
                                            )}
                                            <Badge variant="outline" className="text-[10px] font-mono font-bold bg-primary/5 text-primary border-primary/20">
                                                Session: {schoolInfo.current_academic_year || currentYearStr}
                                            </Badge>
                                        </div>
                                    </div>

                                    {/* Meta Details */}
                                    <div className="space-y-2.5 text-xs text-muted-foreground p-3.5 rounded-lg bg-muted/40 border border-border/40">
                                        {schoolInfo.government_text && (
                                            <div className="flex justify-between items-center gap-2">
                                                <span className="font-medium shrink-0">Gov Header:</span>
                                                <span className="font-semibold text-foreground truncate text-right">{schoolInfo.government_text}</span>
                                            </div>
                                        )}
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Principal / Head:</span>
                                            <span className="font-bold text-foreground">{schoolInfo.principal_name || "—"}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">EIIN / Code:</span>
                                            <span className="font-mono text-foreground font-semibold">
                                                {[schoolInfo.eiin && `EIIN ${schoolInfo.eiin}`, schoolInfo.school_code && `Code ${schoolInfo.school_code}`].filter(Boolean).join(" • ") || "—"}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Contact Phone:</span>
                                            <span className="font-mono text-foreground font-semibold">{schoolInfo.phone || "—"}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Official Email:</span>
                                            <span className="font-mono text-foreground font-semibold truncate max-w-[160px]">{schoolInfo.email || "—"}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Website:</span>
                                            <span className="font-mono text-foreground font-semibold truncate max-w-[160px]">{schoolInfo.website || "—"}</span>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        {/* School Information Edit Form */}
                        <div className="lg:col-span-2 space-y-4">
                            <Card className="border border-border/70 bg-card rounded-lg">
                                <CardHeader className="pb-4 border-b border-border/40 flex flex-row items-center justify-between">
                                    <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                        <Building2 className="h-5 w-5 text-primary" />
                                        School Information &amp; Credentials
                                    </CardTitle>
                                    <Button size="sm" onClick={handleSaveSchoolInfo} disabled={savingSchoolInfo || dbConnected === false} className="gap-1.5" >
                                        <Save className="h-4 w-4" />
                                        {savingSchoolInfo ? "Saving..." : "Save Profile"}
                                    </Button>
                                </CardHeader>
                                <CardContent className="pt-6 space-y-5">
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="schoolName">
                                                School Name *
                                            </Label>
                                            <Input id="schoolName" placeholder="e.g. ABC International School" value={schoolInfo.name} onChange={(e) => setSchoolInfo({ ...schoolInfo, name: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="principalName">
                                                Principal / Headmaster
                                            </Label>
                                            <Input id="principalName" placeholder="e.g. Dr. Mohammad Rahman" value={schoolInfo.principal_name} onChange={(e) => setSchoolInfo({ ...schoolInfo, principal_name: e.target.value })}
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
                                            <Input id="phone" placeholder="+880 1XXX XXXXXX" value={schoolInfo.phone} onChange={(e) => setSchoolInfo({ ...schoolInfo, phone: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="email">
                                                Contact Email
                                            </Label>
                                            <Input id="email" type="email" placeholder="office@school.edu.bd" value={schoolInfo.email} onChange={(e) => setSchoolInfo({ ...schoolInfo, email: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="year">
                                                Established Year
                                            </Label>
                                            <Input id="year" placeholder="e.g. 1995" value={schoolInfo.established_year} onChange={(e) => setSchoolInfo({ ...schoolInfo, established_year: e.target.value })}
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
                                                inputMode="numeric"
                                                placeholder="e.g. 107245"
                                                value={schoolInfo.eiin}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, eiin: e.target.value })}
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="schoolCode">
                                                Institution / Board Code
                                            </Label>
                                            <Input
                                                id="schoolCode"
                                                placeholder="e.g. 4218"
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
                                                type="url"
                                                placeholder="https://school.edu.bd"
                                                value={schoolInfo.website}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, website: e.target.value })}
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="govHeaderText">
                                            Government / Regulatory Header Line (Optional)
                                        </Label>
                                        <Input
                                            id="govHeaderText"
                                            placeholder="e.g. Approved by Ministry of Education"
                                            value={schoolInfo.government_text}
                                            onChange={(e) => setSchoolInfo({ ...schoolInfo, government_text: e.target.value })}
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            Printed above the institution name on official transcripts, certificates, and letterheads.
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="logo">
                                            School Logo Public URL
                                        </Label>
                                        <Input id="logo" placeholder="https://example.com/images/school-logo.png" value={schoolInfo.logo_url} onChange={(e) => {
                                            setLogoImgError(false);
                                            setSchoolInfo({ ...schoolInfo, logo_url: e.target.value });
                                        }}
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            Direct image link (PNG or SVG recommended with transparent background).
                                        </p>
                                    </div>

                                    {/* Academic Session Summary Card */}
                                    <div className="grid gap-3 sm:grid-cols-2 p-4 rounded-lg bg-muted/40 border border-border/50">
                                        <div className="space-y-1">
                                            <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                                System Clock Year
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold font-mono text-foreground">{currentYearStr}</span>
                                                <Badge variant="outline" className="text-[10px] text-muted-foreground font-semibold">
                                                    Auto-detected
                                                </Badge>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground">Current calendar year on the server.</p>
                                        </div>

                                        <div className="space-y-1">
                                            <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                                Active Academic Session
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <span className="text-sm font-bold font-mono text-primary">
                                                    {schoolInfo.current_academic_year || "Not set"}
                                                </span>
                                                <Badge variant="secondary" className="text-[10px] font-semibold">
                                                    Managed by Promotion
                                                </Badge>
                                            </div>
                                            <p className="text-[11px] text-muted-foreground">Updates automatically when executing yearly promotion.</p>
                                        </div>
                                    </div>

                                    <div className="pt-2">
                                        <Button onClick={handleSaveSchoolInfo} disabled={savingSchoolInfo || dbConnected === false} className="gap-1.5" >
                                            <Save className="h-4 w-4" />
                                            {savingSchoolInfo ? "Saving Changes..." : "Save School Information"}
                                        </Button>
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
                        <Card className="border border-border/70 bg-card rounded-lg">
                            <CardContent className="p-5 flex items-start justify-between gap-4">
                                <div className="space-y-1.5">
                                    <div className="flex items-center gap-2">
                                        <Label className="text-sm font-bold text-foreground">Detailed Marks Entry</Label>
                                        <Badge variant={detailedMarks ? "default" : "secondary"} className="text-[10px] font-semibold">
                                            {detailedMarks ? "Enabled" : "Simple Total"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        When enabled, marks tabulation supports separate fields for MCQ, CQ, Practical, and Viva. When disabled, only the total aggregate mark is entered.
                                    </p>
                                </div>
                                <Switch
                                    checked={detailedMarks}
                                    onCheckedChange={async (checked) => {
                                        setDetailedMarks(checked);
                                        setSavingPrefs(true);
                                        try {
                                            if (schoolInfo.id) {
                                                await supabase.from("school_info").update({ detailed_marks: checked }).eq("id", schoolInfo.id);
                                            } else {
                                                const { data } = await supabase.from("school_info").insert({ detailed_marks: checked }).select().single();
                                                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
                                            }
                                            invalidateMasterCache("schoolInfo");
                                            toast.success(checked ? "Detailed marks entry mode enabled" : "Simple total marks mode enabled");
                                        } catch (err) {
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
                        <Card className="border border-border/70 bg-card rounded-lg">
                            <CardContent className="p-5 flex items-start justify-between gap-4">
                                <div className="space-y-1.5">
                                    <div className="flex items-center gap-2">
                                        <Label className="text-sm font-bold text-foreground">Promotion Eligibility Validation</Label>
                                        <Badge variant={promotionCheckEnabled ? "default" : "secondary"} className="text-[10px] font-semibold">
                                            {promotionCheckEnabled ? "Active" : "Bypassed"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        Requires validating passing grades, minimum required attendance, and examination results before executing batch student promotions.
                                    </p>
                                </div>
                                <Switch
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
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <SlidersHorizontal className="h-4 w-4 text-primary" />
                                Gender-Based Section Segregation
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-5 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-lg bg-muted/40 border border-border/50">
                                <div className="space-y-1 max-w-lg">
                                    <Label className="text-sm font-bold text-foreground">Starting Class for Gender Split</Label>
                                    <p className="text-xs text-muted-foreground">
                                        Classes below this threshold remain co-educational. Classes starting from this grade will automatically segregate into Male / Female sections during promotion.
                                    </p>
                                </div>
                                <Select
                                    value={genderSplitClassId}
                                    onValueChange={async (v) => {
                                        const newVal = v === "_none" ? null : v;
                                        setGenderSplitClassId(v);
                                        setSavingPrefs(true);
                                        try {
                                            if (schoolInfo.id) {
                                                await supabase.from("school_info").update({ gender_split_class_id: newVal }).eq("id", schoolInfo.id);
                                            } else {
                                                const { data } = await supabase.from("school_info").insert({ gender_split_class_id: newVal }).select().single();
                                                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
                                            }
                                            invalidateMasterCache("schoolInfo");
                                            toast.success(
                                                newVal
                                                    ? `Gender-based splitting will start from ${classes.find((c) => c.id === newVal)?.name || "selected class"}`
                                                    : "Gender-based splitting disabled"
                                            );
                                        } catch (err) {
                                            console.error("Failed to save gender split preference:", err);
                                            toast.error("Failed to save preference");
                                        } finally {
                                            setSavingPrefs(false);
                                        }
                                    }}
                                >
                                    <SelectTrigger className="w-full sm:w-[220px] bg-card border-border h-10 font-bold text-foreground">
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
                        </CardContent>
                    </Card>

                    {/* Result Evaluation Standard (Normal vs. Board Standard SSC / Dakhil) */}
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <Award className="h-4 w-4 text-primary" />
                                Examination Result Evaluation Standard
                            </CardTitle>
                            <div className="flex items-center gap-2">
                                <Badge
                                    variant={boardEvalMode === "board_standard" ? "default" : "outline"}
                                    className={
                                        boardEvalMode === "board_standard"
                                            ? "bg-emerald-600 hover:bg-emerald-600 text-white font-bold text-xs px-3 py-1"
                                            : "text-muted-foreground font-bold text-xs px-3 py-1"
                                    }
                                >
                                    {boardEvalMode === "board_standard" ? "BOARD STANDARD (SSC/DAKHIL)" : "NORMAL SYSTEM (DEFAULT)"}
                                </Badge>
                                <Button
                                    size="sm"
                                    onClick={() => handleSaveBoardSettings()}
                                    disabled={savingBoardSettings}
                                    className="h-8 px-3 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary/90"
                                >
                                    <Save className="h-3.5 w-3.5" />
                                    {savingBoardSettings ? "Saving..." : "Save Policy"}
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent className="pt-5 space-y-6">
                            {/* Mode Selection Cards */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                <div
                                    onClick={() => setBoardEvalMode("normal")}
                                    className={`p-4 rounded-lg border cursor-pointer transition-all ${boardEvalMode === "normal"
                                        ? "border-primary bg-primary/5 ring-1 ring-primary/20 shadow-sm"
                                        : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className={`p-2 rounded-md ${boardEvalMode === "normal" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                                                <SlidersHorizontal className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <h4 className="text-sm font-bold text-foreground">Normal System</h4>
                                                <p className="text-[11px] text-muted-foreground">Traditional Independent Evaluation</p>
                                            </div>
                                        </div>
                                        <Badge variant={boardEvalMode === "normal" ? "default" : "outline"} className="text-[10px]">
                                            {boardEvalMode === "normal" ? "Selected" : "Inactive"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                                        Every individual paper is graded separately. Students must pass each paper independently with minimum 33% marks. Each paper counts as a separate course unit in GPA.
                                    </p>
                                </div>

                                <div
                                    onClick={() => setBoardEvalMode("board_standard")}
                                    className={`p-4 rounded-lg border cursor-pointer transition-all ${boardEvalMode === "board_standard"
                                        ? "border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/20 ring-1 ring-emerald-600/30 shadow-sm"
                                        : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className={`p-2 rounded-md ${boardEvalMode === "board_standard" ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground"}`}>
                                                <GraduationCap className="h-4 w-4" />
                                            </div>
                                            <div>
                                                <h4 className="text-sm font-bold text-foreground">Board Standard System</h4>
                                                <p className="text-[11px] text-muted-foreground">Official SSC &amp; Dakhil Regulations</p>
                                            </div>
                                        </div>
                                        <Badge variant={boardEvalMode === "board_standard" ? "default" : "outline"} className={boardEvalMode === "board_standard" ? "bg-emerald-600 text-white text-[10px]" : "text-[10px]"}>
                                            {boardEvalMode === "board_standard" ? "Selected" : "Inactive"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-3 leading-relaxed">
                                        Paired 1st &amp; 2nd papers (Bangla, English, Arabic, Quran &amp; Hadith) are combined out of 200 with aggregate 66-mark pass rule, combined letter grade &amp; GP, and 1 credit unit in GPA divisor.
                                    </p>
                                </div>
                            </div>

                            {/* Detailed Board Configuration Options (When Board Standard is Active) */}
                            {boardEvalMode === "board_standard" && (
                                <div className="space-y-5 pt-3 border-t border-border/40 animate-in fade-in-50 duration-200">
                                    {/* Applicable Classes Selection */}
                                    <div className="space-y-2.5">
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                                            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                                Applicable Dakhil / Secondary Classes
                                            </Label>
                                            <span className="text-[11px] text-muted-foreground">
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
                                                        className={`h-8 text-xs font-medium rounded-md gap-1.5 ${isSelected
                                                            ? "bg-primary text-primary-foreground font-bold shadow-none"
                                                            : "text-muted-foreground hover:text-foreground"
                                                            }`}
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
                                        <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                            Examination Scope
                                        </Label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div
                                                onClick={() => setBoardExamScope("all")}
                                                className={`p-3.5 rounded-lg border cursor-pointer transition-all flex items-start gap-3 ${boardExamScope === "all"
                                                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                                                    : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                                                    }`}
                                            >
                                                <input
                                                    type="radio"
                                                    checked={boardExamScope === "all"}
                                                    onChange={() => setBoardExamScope("all")}
                                                    className="mt-0.5"
                                                />
                                                <div>
                                                    <h5 className="text-xs font-bold text-foreground">All Examinations</h5>
                                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                                        Apply board standard logic across all examinations for the selected classes.
                                                    </p>
                                                </div>
                                            </div>

                                            <div
                                                onClick={() => setBoardExamScope("specific")}
                                                className={`p-3.5 rounded-lg border cursor-pointer transition-all flex items-start gap-3 ${boardExamScope === "specific"
                                                    ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                                                    : "border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40"
                                                    }`}
                                            >
                                                <input
                                                    type="radio"
                                                    checked={boardExamScope === "specific"}
                                                    onChange={() => setBoardExamScope("specific")}
                                                    className="mt-0.5"
                                                />
                                                <div>
                                                    <h5 className="text-xs font-bold text-foreground">Specific Examinations Only</h5>
                                                    <p className="text-[11px] text-muted-foreground mt-0.5">
                                                        Select designated examinations (e.g., Pre-Test, Test, Annual) where board standards apply.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Specific Exam Checkboxes */}
                                        {boardExamScope === "specific" && (
                                            <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-2.5">
                                                <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">
                                                    Select Board-Standard Target Examinations:
                                                </Label>
                                                {examsList.length === 0 ? (
                                                    <p className="text-xs text-muted-foreground italic">No examination terms found.</p>
                                                ) : (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                                                        {examsList.map((ex) => {
                                                            const isChecked = boardExamIds.includes(ex.id);
                                                            return (
                                                                <label
                                                                    key={ex.id}
                                                                    className={`flex items-center gap-2 p-2 rounded-md border text-xs cursor-pointer transition-colors ${isChecked
                                                                        ? "bg-card border-primary/40 font-bold text-foreground"
                                                                        : "bg-card/50 border-border/40 text-muted-foreground hover:text-foreground"
                                                                        }`}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={isChecked}
                                                                        onChange={(e) => {
                                                                            if (e.target.checked) {
                                                                                setBoardExamIds([...boardExamIds, ex.id]);
                                                                            } else {
                                                                                setBoardExamIds(boardExamIds.filter((id) => id !== ex.id));
                                                                            }
                                                                        }}
                                                                        className="rounded border-border text-primary"
                                                                    />
                                                                    <span className="truncate">{ex.name}</span>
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
                                            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                                Configurable Subject Pairing Rules (Combined 200 Marks / 66 Pass)
                                            </Label>
                                            <span className="text-[11px] text-muted-foreground">
                                                Toggle enabled pairs
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            {boardSubjectPairs.map((pair, index) => (
                                                <div
                                                    key={pair.name}
                                                    className="flex items-center justify-between p-3.5 rounded-lg bg-muted/40 border border-border/50 gap-3"
                                                >
                                                    <div className="space-y-0.5">
                                                        <div className="flex items-center gap-2">
                                                            <h5 className="text-xs font-bold text-foreground">{pair.name}</h5>
                                                            <Badge variant="outline" className="text-[10px] font-mono">
                                                                {pair.fullMarks} Marks &bull; Pass: {pair.passMarks}
                                                            </Badge>
                                                        </div>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            {pair.paper1} + {pair.paper2}
                                                        </p>
                                                    </div>
                                                    <Switch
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

                    {/* Setup Center / Quick Navigation Hub */}
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <Zap className="h-4 w-4 text-amber-500" />
                                Operational Setup Hub
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                <Link
                                    href="/administration/routine/settings"
                                    className="p-4 rounded-lg bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                                            <CalendarDays className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="font-bold text-sm text-foreground">Class Routine Timetable</p>
                                </Link>

                                <Link
                                    href="/attendance"
                                    className="p-4 rounded-lg bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                            <CalendarCheck className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="font-bold text-sm text-foreground">Attendance System</p>
                                </Link>

                                <Link
                                    href="/finance/fee-structure"
                                    className="p-4 rounded-lg bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-primary/10 text-primary">
                                            <Wallet className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="font-bold text-sm text-foreground">Fee Structure Setup</p>
                                </Link>

                                <Link
                                    href="/promotion"
                                    className="p-4 rounded-lg bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                            <ArrowUpCircle className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="font-bold text-sm text-foreground">Yearly Promotion Hub</p>
                                </Link>

                                <Link
                                    href="/administration/teacher-shift"
                                    className="p-4 rounded-lg bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                            <UserCog className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <p className="font-bold text-sm text-foreground">Teacher Shifts &amp; Duties</p>
                                </Link>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 3: EXAM DUTIES & RATES
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="duty" className="space-y-6 animate-in fade-in-50 duration-200">
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                <Coins className="h-5 w-5 text-amber-500" />
                                Exam Invigilation Duty Remuneration Rate
                            </CardTitle>
                            <Button onClick={handleSaveExamDutyRate} disabled={savingDutyRate} className=" h-10 px-5 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary/90" >
                                <Save className="h-4 w-4" />
                                {savingDutyRate ? "Saving..." : "Save Duty Rate & Guests"}
                            </Button>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Standard Duty Rate Input */}
                            <div className="max-w-md p-4 rounded-lg bg-muted/40 border border-border/60 space-y-2">
                                <Label className="text-xs font-bold text-foreground">Standard Rate Per Duty</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-xs">
                                        BDT
                                    </span>
                                    <Input type="number" min="0" step="10" value={examDutyRate} onChange={(e) => setExamDutyRate(e.target.value)}
                                        placeholder="500"
                                        className="pl-12 h-10 bg-card border-border text-sm font-mono font-bold text-right"
                                    />
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    This standard rate automatically multiplies by teacher duty counts on the Total Duty List and remuneration slips.
                                </p>
                            </div>

                            {/* Guest Invigilators Section */}
                            <div className="space-y-4 pt-2">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <h4 className="text-sm font-bold flex items-center gap-2 text-foreground">
                                            <Users className="h-4 w-4 text-primary" />
                                            Guest &amp; External Invigilators
                                        </h4>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            External teachers and temporary invigilators who should be listed on duty rosters and remuneration sheets.
                                        </p>
                                    </div>
                                    <Badge variant="outline" className="text-xs font-semibold px-3 py-1">
                                        {guestInvigilators.length} {guestInvigilators.length === 1 ? "Teacher" : "Teachers"}
                                    </Badge>
                                </div>

                                {/* Add Guest Form */}
                                <div className="p-4 rounded-lg border border-border/70 bg-muted/30 space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Teacher Name *</Label>
                                            <Input value={newGuestName} onChange={(e) => setNewGuestName(e.target.value)}
                                                placeholder="e.g. Md. Rafiqul Islam"
                                                className="h-9 text-xs bg-card border-border "
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Designation</Label>
                                            <Input value={newGuestDesignation} onChange={(e) => setNewGuestDesignation(e.target.value)}
                                                placeholder="Guest Invigilator"
                                                className="h-9 text-xs bg-card border-border "
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Contact Phone</Label>
                                            <Input value={newGuestPhone} onChange={(e) => setNewGuestPhone(e.target.value)}
                                                placeholder="017XXXXXXXX"
                                                className="h-9 text-xs bg-card border-border "
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Default Duties</Label>
                                            <Input type="number" min="1" value={newGuestDuties} onChange={(e) => setNewGuestDuties(e.target.value)}
                                                placeholder="1"
                                                className="h-9 text-xs bg-card border-border font-mono text-center font-bold"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex justify-end">
                                        <Button type="button" size="sm" onClick={handleAddGuestInvigilator} disabled={!newGuestName.trim()} className="h-9 px-4 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none" >
                                            <Plus className="h-3.5 w-3.5" /> Add Guest Invigilator
                                        </Button>
                                    </div>
                                </div>

                                {/* Guest Invigilators Table */}
                                <div className="border border-border rounded-lg overflow-hidden">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-muted/50 hover:bg-muted/50">
                                                <TableHead>Teacher Name</TableHead>
                                                <TableHead>Designation</TableHead>
                                                <TableHead>Phone Number</TableHead>
                                                <TableHead className="text-center w-32">Default Duties</TableHead>
                                                <TableHead className="text-right w-16">Action</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {guestInvigilators.map((g) => (
                                                <TableRow key={g.id} className="hover:bg-muted/20">
                                                    <TableCell className="text-xs font-semibold">{g.name}</TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">{g.designation || "Guest Invigilator"}</TableCell>
                                                    <TableCell className="text-xs font-mono">{g.phone || "—"}</TableCell>
                                                    <TableCell className="text-center">
                                                        <Input type="number" min="0" value={g.default_duties ?? 1} onChange={(e) => handleUpdateGuestDuties(g.id, parseInt(e.target.value) || 0)}
                                                            className="h-7 w-16 mx-auto text-xs font-mono font-bold text-center bg-card border-border px-1"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button type="button" variant="ghost" size="sm" onClick={() => handleRemoveGuestInvigilator(g.id)}
                                                            className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10 rounded-md"
                                                        >
                                                            <Trash2 className="h-3.5 w-3.5" />
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                            {guestInvigilators.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={5} className="text-center py-6 text-xs text-muted-foreground italic">
                                                        No guest invigilators configured. Add external teachers using the form above.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 4: SCRIPT EVALUATION & ORAL
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="evaluation" className="space-y-6 animate-in fade-in-50 duration-200">
                    {/* Oral Remuneration Settings Card */}
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                <BookOpen className="h-5 w-5 text-primary" />
                                Oral Subjects Remuneration Policy
                            </CardTitle>
                            <Badge variant={includeOralInBill ? "default" : "outline"} className={includeOralInBill ? "bg-emerald-600 hover:bg-emerald-600 text-white font-bold text-xs px-3 py-1" : "text-muted-foreground font-bold text-xs px-3 py-1"} >
                                {includeOralInBill ? "Oral In Bills: Included (ON)" : "Oral In Bills: Excluded (OFF)"}
                            </Badge>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Toggle Row */}
                            <div className="flex items-center justify-between rounded-lg bg-muted/40 border border-border/50 p-5 gap-4">
                                <div className="space-y-1 flex-1">
                                    <div className="flex items-center gap-2">
                                        <Label className="text-sm font-bold text-foreground">
                                            Include Oral Subjects in Checking &amp; Recheck Bill
                                        </Label>
                                        <Badge variant="outline" className="text-[10px] font-mono font-semibold">
                                            {includeOralInBill ? "ENABLED" : "DISABLED"}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        When enabled, oral subjects will be calculated in script checking remuneration vouchers. When disabled, oral subjects are excluded from script counts and payable totals.
                                    </p>
                                </div>
                                <Switch checked={includeOralInBill} onCheckedChange={handleToggleOralInBill} />
                            </div>

                            {/* Subject Selection Section */}
                            <div className="space-y-3">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-sm font-bold flex items-center gap-2 text-foreground">
                                            <BookOpen className="h-4 w-4 text-primary" />
                                            Designated Oral Subjects
                                            <Badge variant="secondary" className="text-xs font-mono font-bold">
                                                {oralSubjectNames.length} Selected
                                            </Badge>
                                        </h4>
                                        <p className="text-xs text-muted-foreground mt-0.5">
                                            Select all subjects that represent oral/viva exams. The policy switch above applies specifically to these subjects.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button type="button" variant="outline" size="sm" onClick={handleAutoDetectOralSubjects} className="h-8 px-3 text-xs gap-1.5 shadow-none border-border" >
                                            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                            Auto-Detect
                                        </Button>
                                        <Button type="button" variant="ghost" size="sm" onClick={handleClearOralSubjects} disabled={oralSubjectNames.length === 0} className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive shadow-none" >
                                            Clear All
                                        </Button>
                                    </div>
                                </div>

                                {/* Search Bar */}
                                <div className="relative max-w-sm">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input placeholder="Search subjects..." value={oralSearchQuery} onChange={(e) => setOralSearchQuery(e.target.value)}
                                        className="h-8 pl-8 text-xs bg-muted/40 border-border "
                                    />
                                </div>

                                {/* Subjects Chips */}
                                <div className="p-4 rounded-lg border border-border/70 bg-muted/20 min-h-[90px]">
                                    {allUniqueSubjectNames.length === 0 ? (
                                        <p className="text-xs text-muted-foreground italic py-3 text-center">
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
                                                                ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                                                : "bg-card text-muted-foreground border-border hover:bg-muted hover:text-foreground"
                                                                }`}
                                                        >
                                                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                            <span>{subjectName}</span>
                                                            {isSelected && (
                                                                <span className="text-[10px] uppercase font-mono px-1 py-0.2 rounded bg-primary-foreground/20 text-primary-foreground font-bold">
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
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                <Coins className="h-5 w-5 text-primary" />
                                Class-Wise Script Evaluation &amp; Rechecking Rates
                            </CardTitle>
                            <Button size="sm" onClick={handleSaveClassRates} disabled={savingClassRates} className=" h-10 px-5 text-xs bg-primary text-primary-foreground shadow-none hover:bg-primary/90" >
                                <Save className="h-4 w-4 mr-1.5" />
                                {savingClassRates ? "Saving..." : "Save Class Rates"}
                            </Button>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-5">
                            {/* Batch Rate Applicator Toolbar */}
                            <div className="p-4 rounded-lg bg-muted/40 border border-border/60 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
                                <div className="space-y-0.5">
                                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                        <Zap className="h-3.5 w-3.5 text-amber-500" />
                                        Batch Rate Applicator
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">Quickly set uniform rates across all classes at once.</p>
                                </div>

                                <div className="flex flex-wrap items-center gap-3">
                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-28">
                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold">
                                                BDT
                                            </span>
                                            <Input type="number" min="0" step="0.5" placeholder="Main" value={batchMainRate} onChange={(e) => setBatchMainRate(e.target.value)}
                                                className="pl-10 h-8 text-xs bg-card border-border font-mono font-bold"
                                            />
                                        </div>
                                        <Button type="button" size="sm" variant="outline" onClick={handleApplyBatchMainRate} className="h-8 px-2.5 text-xs border-border shadow-none" >
                                            Set All Main
                                        </Button>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-28">
                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-primary font-bold">
                                                BDT
                                            </span>
                                            <Input type="number" min="0" step="0.5" placeholder="Recheck" value={batchRecheckRate} onChange={(e) => setBatchRecheckRate(e.target.value)}
                                                className="pl-10 h-8 text-xs bg-card border-border font-mono font-bold text-primary"
                                            />
                                        </div>
                                        <Button type="button" size="sm" variant="outline" onClick={handleApplyBatchRecheckRate} className="h-8 px-2.5 text-xs border-border shadow-none" >
                                            Set All Recheck
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            {/* Class Cards Grid */}
                            {classes.length === 0 ? (
                                <div className="py-8 text-center text-xs text-muted-foreground italic">
                                    No classes found. Classes will appear here once configured in Classes &amp; Sections.
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                                    {classes.map((cls) => (
                                        <div
                                            key={cls.id}
                                            className="p-4 rounded-lg bg-card border border-border/70 hover:border-primary/30 transition-all space-y-3"
                                        >
                                            <div className="flex items-center justify-between border-b border-border/50 pb-2">
                                                <Label className="text-xs font-bold text-foreground truncate">{cls.name}</Label>
                                                <Badge variant="secondary" className="text-[10px] font-mono">
                                                    Grade #{cls.numeric_value ?? "—"}
                                                </Badge>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2.5">
                                                <div className="space-y-1">
                                                    <span className="text-[10px] font-semibold text-muted-foreground block truncate">
                                                        Main Checking
                                                    </span>
                                                    <div className="relative">
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-[10px]">
                                                            BDT
                                                        </span>
                                                        <Input type="number" min="0" step="0.5" value={classRates[cls.id] ?? "0"} onChange={(e) =>
                                                            setClassRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                        }
                                                            className="pl-8 h-8 bg-muted/30 border-border text-xs font-mono font-bold text-right"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-[10px] font-semibold text-primary block truncate">
                                                        Rechecking
                                                    </span>
                                                    <div className="relative">
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-primary/70 font-bold text-[10px]">
                                                            BDT
                                                        </span>
                                                        <Input type="number" min="0" step="0.5" value={classRecheckRates[cls.id] ?? "0"} onChange={(e) =>
                                                            setClassRecheckRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                        }
                                                            className="pl-10 h-8 bg-muted/30 border-border text-xs font-mono font-bold text-right text-primary"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="pt-2">
                                <Button size="sm" onClick={handleSaveClassRates} disabled={savingClassRates} className=" h-10 px-6 text-xs bg-primary text-primary-foreground shadow-none hover:bg-primary/90" >
                                    <Save className="h-4 w-4 mr-1.5" />
                                    {savingClassRates ? "Saving Changes..." : "Save Class Evaluation Rates"}
                                </Button>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 5: ACCESS & SECURITY
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="security" className="space-y-6 animate-in fade-in-50 duration-200">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* User Accounts Card — super_admin only (matches API/route guard) */}
                        {role === "super_admin" && (
                            <Card className="border border-border/70 bg-card rounded-lg">
                                <CardHeader className="pb-3 border-b border-border/40">
                                    <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 w-fit mb-2">
                                        <Users className="h-5 w-5" />
                                    </div>
                                    <CardTitle className="text-base font-bold text-foreground">
                                        User Management &amp; Role Accounts
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="pt-5 space-y-4">
                                    <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-2 text-xs">
                                        <div className="flex justify-between items-center">
                                            <span className="text-muted-foreground font-medium">Supported Roles:</span>
                                            <span className="font-semibold text-foreground">Super Admin, Admin, Controller, Teacher, Accountant</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="text-muted-foreground font-medium">Class Teacher Linking:</span>
                                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">Class &amp; Section Assignment</span>
                                        </div>
                                    </div>
                                    <Button asChild className="w-full h-10 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none">
                                        <Link href="/settings/users">
                                            Manage User Accounts <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                        </Link>
                                    </Button>
                                </CardContent>
                            </Card>
                        )}

                        {/* Permissions Matrix Card */}
                        <Card className="border border-border/70 bg-card rounded-lg">
                            <CardHeader className="pb-3 border-b border-border/40">
                                <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 w-fit mb-2">
                                    <Shield className="h-5 w-5" />
                                </div>
                                <CardTitle className="text-base font-bold text-foreground">
                                    Role-Based Permissions Matrix
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-5 space-y-4">
                                <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-2 text-xs">
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">RBAC Status:</span>
                                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Strict Server &amp; Client Enforced</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">Access Control:</span>
                                        <span className="font-semibold text-foreground">10 Module Access Policies</span>
                                    </div>
                                </div>
                                <Button asChild variant="outline" className="w-full h-10 text-xs border-border gap-1.5 shadow-none">
                                    <Link href="/settings/permissions">
                                        View Permissions Matrix <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                    </Link>
                                </Button>
                            </CardContent>
                        </Card>
                    </div>

                    {/* System & Database Health */}
                    <Card className="border border-border/70 bg-card rounded-lg">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                System Diagnostics &amp; Environment
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                        Database Engine
                                    </span>
                                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                        Supabase PostgreSQL
                                    </p>
                                </div>

                                <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                        Active Framework
                                    </span>
                                    <p className="text-xs font-bold font-mono text-foreground">
                                        Next.js App Router (Turbopack)
                                    </p>
                                </div>

                                <div className="p-3.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                        Security Enforcement
                                    </span>
                                    <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                        Row Level Security (RLS) Active
                                    </p>
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}

"use client";

import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { usePromotionReminder } from "@/lib/hooks/usePromotionReminder";
import { createClient } from "@/lib/supabase/client";
import {
    GRADING_RULE_COLUMNS,
    SCHOOL_INFO_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, GradingRule } from "@/lib/database.types";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
    Sparkles,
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
    Zap,
    Image as ImageIcon,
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
    const [oralSearchQuery, setOralSearchQuery] = useState<string>("");

    const supabase = useMemo(() => createClient(), []);

    // Initial Data Fetching
    useEffect(() => {
        (async () => {
            try {
                // Fetch school info
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                let schoolData: any = null;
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
                        id: schoolData.id,
                        name: schoolData.name || "",
                        address: schoolData.address || "",
                        phone: schoolData.phone || "",
                        email: schoolData.email || "",
                        logo_url: schoolData.logo_url || "",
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
                        setGuestInvigilators(schoolData.guest_invigilators);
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
                        } catch { }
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
                        } catch { }
                    } else if (schoolData?.oral_subject_names && Array.isArray(schoolData.oral_subject_names) && schoolData.oral_subject_names.length > 0) {
                        setOralSubjectNames(schoolData.oral_subject_names);
                    }
                }

                // Fetch distinct subjects
                try {
                    const { data: allSubjectsData } = await supabase.from("subjects").select("name").order("name");
                    if (allSubjectsData) {
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        const unique = Array.from(new Set(allSubjectsData.map((s: any) => s.name).filter(Boolean))) as string[];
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
        setSavingSchoolInfo(true);
        try {
            if (schoolInfo.id) {
                const updatePayload: Record<string, string> = {
                    name: schoolInfo.name,
                    address: schoolInfo.address,
                    phone: schoolInfo.phone,
                    email: schoolInfo.email,
                    logo_url: schoolInfo.logo_url,
                    principal_name: schoolInfo.principal_name,
                    established_year: schoolInfo.established_year,
                    current_academic_year: schoolInfo.current_academic_year,
                };
                const { data: current } = await supabase.from("school_info").select("last_promotion_year").eq("id", schoolInfo.id).single();
                if (!current?.last_promotion_year) {
                    updatePayload.last_promotion_year = new Date().getFullYear().toString();
                }
                if (!schoolInfo.current_academic_year) {
                    updatePayload.current_academic_year = schoolInfo.last_promotion_year || currentYearStr;
                }
                const { error } = await supabase
                    .from("school_info")
                    .update(updatePayload)
                    .eq("id", schoolInfo.id);
                if (error) throw error;
            } else {
                const { data, error } = await supabase
                    .from("school_info")
                    .insert({
                        name: schoolInfo.name,
                        address: schoolInfo.address,
                        phone: schoolInfo.phone,
                        email: schoolInfo.email,
                        logo_url: schoolInfo.logo_url,
                        principal_name: schoolInfo.principal_name,
                        established_year: schoolInfo.established_year,
                        current_academic_year: schoolInfo.current_academic_year || currentYearStr,
                        last_promotion_year: new Date().getFullYear().toString(),
                    })
                    .select()
                    .single();
                if (error) throw error;
                if (data) setSchoolInfo((prev) => ({ ...prev, id: data.id }));
            }
            toast.success("School profile updated successfully");
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Failed to update school information");
        } finally {
            setSavingSchoolInfo(false);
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
        } catch { }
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
        } catch { }
        toast.success(isCurrentlySelected ? `Removed "${subjectName}" from oral list` : `Added "${subjectName}" to oral list`);
    };

    // Auto-detect Oral Subjects
    const handleAutoDetectOralSubjects = async () => {
        const detected = allUniqueSubjectNames.filter((name) =>
            /\b(oral|viva|viva-voce)\b/i.test(name) || name.includes("মৌখিক")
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
        } catch { }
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
        } catch { }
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
                iconBg="bg-primary/10 border-primary/20 text-primary"
                title="System Settings"
                subtitle="School profile, grading preferences, evaluation rates, and administrative controls."
                actions={
                    <div className="flex items-center gap-2">
                        {dbConnected === true && (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-xs font-semibold px-3 py-1 gap-1.5">
                                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                Database Connected
                            </Badge>
                        )}
                        {dbConnected === false && (
                            <Badge variant="outline" className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20 text-xs font-semibold px-3 py-1 gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                                Database Offline
                            </Badge>
                        )}
                        <Badge variant="secondary" className="font-mono text-xs font-bold px-3 py-1">
                            Session: {schoolInfo.current_academic_year || currentYearStr}
                        </Badge>
                    </div>
                }
            />

            {/* Connection Warning Banner */}
            {dbConnected === false && (
                <Card className="border border-rose-200 dark:border-rose-900 bg-rose-500/10 shadow-none rounded-2xl">
                    <CardContent className="flex items-start gap-3 py-4">
                        <AlertCircle className="h-5 w-5 text-rose-500 mt-0.5 shrink-0" />
                        <div>
                            <p className="text-sm font-bold text-rose-900 dark:text-rose-300">Database Connection Failed</p>
                            <p className="text-xs text-rose-800/80 dark:text-rose-300/80 mt-1 font-medium">
                                Please check your Supabase credentials in <code className="bg-rose-100 dark:bg-rose-950 px-1 py-0.5 rounded text-rose-900 dark:text-rose-200">.env.local</code> and make sure the database is running properly.
                            </p>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Promotion Year Reminder Banner */}
            {shouldShowPromotionReminder && (
                <Card className="border border-amber-300 dark:border-amber-900 bg-amber-500/10 shadow-none rounded-2xl animate-in fade-in slide-in-from-top-2">
                    <CardContent className="py-3.5 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
                                <Bell className="h-5 w-5" />
                            </div>
                            <div>
                                <p className="text-sm font-bold text-amber-950 dark:text-amber-200">
                                    New Calendar Year ({promotionCurrentYear}) Active
                                </p>
                                <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
                                    The active academic session is currently set to <span className="font-bold font-mono">{schoolInfo.current_academic_year}</span>. Execute yearly promotion when ready.
                                </p>
                            </div>
                        </div>
                        <div className="flex gap-2 shrink-0">
                            <Button asChild size="sm" className="bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shadow-none">
                                <Link href="/promotion">
                                    Promote Students <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                                </Link>
                            </Button>
                            <Button variant="ghost" size="sm" onClick={dismissReminder} className="text-amber-900 dark:text-amber-300 hover:bg-amber-500/20 font-semibold rounded-xl">
                                Dismiss
                            </Button>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Main Tabs Navigation */}
            <Tabs defaultValue="school" className="space-y-6">
                <TabsList className="bg-muted/70 p-1.5 rounded-2xl h-auto flex flex-wrap gap-1 border border-border/50">
                    <TabsTrigger
                        value="school"
                        className="rounded-xl text-xs font-bold px-4 py-2.5 data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=active]:text-foreground text-muted-foreground transition-all gap-2"
                    >
                        <Building2 className="h-4 w-4" />
                        School Profile
                    </TabsTrigger>

                    <TabsTrigger
                        value="academic"
                        className="rounded-xl text-xs font-bold px-4 py-2.5 data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=active]:text-foreground text-muted-foreground transition-all gap-2"
                    >
                        <SlidersHorizontal className="h-4 w-4" />
                        Academic & Rules
                    </TabsTrigger>

                    <TabsTrigger
                        value="duty"
                        className="rounded-xl text-xs font-bold px-4 py-2.5 data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=active]:text-foreground text-muted-foreground transition-all gap-2"
                    >
                        <Coins className="h-4 w-4" />
                        Exam Duties & Rates
                    </TabsTrigger>

                    <TabsTrigger
                        value="evaluation"
                        className="rounded-xl text-xs font-bold px-4 py-2.5 data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=active]:text-foreground text-muted-foreground transition-all gap-2"
                    >
                        <FileCheck className="h-4 w-4" />
                        Script Evaluation & Oral
                    </TabsTrigger>

                    <TabsTrigger
                        value="security"
                        className="rounded-xl text-xs font-bold px-4 py-2.5 data-[state=active]:bg-card data-[state=active]:shadow-sm data-[state=active]:text-foreground text-muted-foreground transition-all gap-2"
                    >
                        <Shield className="h-4 w-4" />
                        Access & Security
                    </TabsTrigger>
                </TabsList>

                {/* ═══════════════════════════════════════════════════════
                    TAB 1: SCHOOL PROFILE
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="school" className="space-y-6 animate-in fade-in-50 duration-200">
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        {/* Live School Identity Preview Card */}
                        <div className="lg:col-span-1 space-y-4">
                            <Card className="border border-border/70 shadow-xs bg-gradient-to-b from-card to-muted/20 rounded-2xl overflow-hidden">
                                <CardHeader className="pb-3 border-b border-border/40">
                                    <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                                        <Building2 className="h-4 w-4 text-primary" />
                                        Identity Preview
                                    </CardTitle>
                                    <CardDescription className="text-xs">
                                        How your school appears on official marksheets, vouchers, and headers.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="pt-5 space-y-4">
                                    {/* Logo & School Header */}
                                    <div className="flex flex-col items-center text-center p-4 rounded-xl bg-card border border-border/50 shadow-xs">
                                        <div className="h-20 w-20 rounded-2xl bg-muted border-2 border-border/80 flex items-center justify-center overflow-hidden mb-3 shadow-xs">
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
                                    <div className="space-y-2.5 text-xs text-muted-foreground p-3.5 rounded-xl bg-muted/40 border border-border/40">
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Principal / Head:</span>
                                            <span className="font-bold text-foreground">{schoolInfo.principal_name || "—"}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Contact Phone:</span>
                                            <span className="font-mono text-foreground font-semibold">{schoolInfo.phone || "—"}</span>
                                        </div>
                                        <div className="flex justify-between items-center">
                                            <span className="font-medium">Official Email:</span>
                                            <span className="font-mono text-foreground font-semibold truncate max-w-[160px]">{schoolInfo.email || "—"}</span>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>

                        {/* School Information Edit Form */}
                        <div className="lg:col-span-2 space-y-4">
                            <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                                <CardHeader className="pb-4 border-b border-border/40 flex flex-row items-center justify-between">
                                    <div>
                                        <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                            <Building2 className="h-5 w-5 text-primary" />
                                            School Information &amp; Credentials
                                        </CardTitle>
                                        <CardDescription className="text-xs mt-0.5">
                                            Update basic institutional information and official communication details.
                                        </CardDescription>
                                    </div>
                                    <Button
                                        onClick={handleSaveSchoolInfo}
                                        disabled={savingSchoolInfo || dbConnected === false}
                                        className="rounded-xl font-bold h-10 px-5 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary/90"
                                    >
                                        <Save className="h-4 w-4" />
                                        {savingSchoolInfo ? "Saving..." : "Save Profile"}
                                    </Button>
                                </CardHeader>
                                <CardContent className="pt-6 space-y-5">
                                    <div className="grid gap-4 md:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="schoolName" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                                School Name *
                                            </Label>
                                            <Input
                                                id="schoolName"
                                                placeholder="e.g. ABC International School"
                                                value={schoolInfo.name}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, name: e.target.value })}
                                                className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="principalName" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                                Principal / Headmaster
                                            </Label>
                                            <Input
                                                id="principalName"
                                                placeholder="e.g. Dr. Mohammad Rahman"
                                                value={schoolInfo.principal_name}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, principal_name: e.target.value })}
                                                className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="address" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                            Full Campus Address
                                        </Label>
                                        <Textarea
                                            id="address"
                                            placeholder="Enter street, road, city, and postal details..."
                                            value={schoolInfo.address}
                                            onChange={(e) => setSchoolInfo({ ...schoolInfo, address: e.target.value })}
                                            rows={2}
                                            className="bg-muted/40 border-border rounded-xl font-medium text-foreground text-sm resize-none"
                                        />
                                    </div>

                                    <div className="grid gap-4 md:grid-cols-3">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="phone" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                                Contact Phone
                                            </Label>
                                            <Input
                                                id="phone"
                                                placeholder="+880 1XXX XXXXXX"
                                                value={schoolInfo.phone}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, phone: e.target.value })}
                                                className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="email" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                                Contact Email
                                            </Label>
                                            <Input
                                                id="email"
                                                type="email"
                                                placeholder="office@school.edu.bd"
                                                value={schoolInfo.email}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, email: e.target.value })}
                                                className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="year" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                                Established Year
                                            </Label>
                                            <Input
                                                id="year"
                                                placeholder="e.g. 1995"
                                                value={schoolInfo.established_year}
                                                onChange={(e) => setSchoolInfo({ ...schoolInfo, established_year: e.target.value })}
                                                className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                            />
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="logo" className="text-[11px] uppercase font-bold text-muted-foreground tracking-wider">
                                            School Logo Public URL
                                        </Label>
                                        <Input
                                            id="logo"
                                            placeholder="https://example.com/images/school-logo.png"
                                            value={schoolInfo.logo_url}
                                            onChange={(e) => {
                                                setLogoImgError(false);
                                                setSchoolInfo({ ...schoolInfo, logo_url: e.target.value });
                                            }}
                                            className="bg-muted/40 border-border h-10 rounded-xl font-semibold text-foreground text-sm"
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            Direct image link (PNG or SVG recommended with transparent background).
                                        </p>
                                    </div>

                                    {/* Academic Session Summary Card */}
                                    <div className="grid gap-3 sm:grid-cols-2 p-4 rounded-xl bg-muted/40 border border-border/50">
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
                                        <Button
                                            onClick={handleSaveSchoolInfo}
                                            disabled={savingSchoolInfo || dbConnected === false}
                                            className="rounded-xl font-bold h-10 px-6 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary/90"
                                        >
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
                        <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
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
                        <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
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
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <SlidersHorizontal className="h-4 w-4 text-primary" />
                                Gender-Based Section Segregation
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Configure the academic grade level where boys and girls are segregated into dedicated sections.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-5 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-muted/40 border border-border/50">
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
                                    <SelectTrigger className="w-full sm:w-[220px] bg-card border-border h-10 rounded-xl font-bold text-foreground shadow-xs">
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

                    {/* Setup Center / Quick Navigation Hub */}
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <Zap className="h-4 w-4 text-amber-500" />
                                Operational Setup Hub
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Direct shortcuts to configure specific academic schedules, fee structures, and attendance rules.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                                <Link
                                    href="/administration/routine/settings"
                                    className="p-4 rounded-xl bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                                            <CalendarDays className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <div>
                                        <p className="font-bold text-sm text-foreground">Class Routine Timetable</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Periods, working days, break intervals &amp; class duration</p>
                                    </div>
                                </Link>

                                <Link
                                    href="/attendance"
                                    className="p-4 rounded-xl bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                            <CalendarCheck className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <div>
                                        <p className="font-bold text-sm text-foreground">Attendance System</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Daily attendance logging, shifts, and leave tracking</p>
                                    </div>
                                </Link>

                                <Link
                                    href="/finance/fee-structure"
                                    className="p-4 rounded-xl bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
                                            <Wallet className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <div>
                                        <p className="font-bold text-sm text-foreground">Fee Structure Setup</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Tuition fees, admission rates, and grade-wise fees</p>
                                    </div>
                                </Link>

                                <Link
                                    href="/promotion"
                                    className="p-4 rounded-xl bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                            <ArrowUpCircle className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <div>
                                        <p className="font-bold text-sm text-foreground">Yearly Promotion Hub</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Batch promote students to next session with audit log</p>
                                    </div>
                                </Link>

                                <Link
                                    href="/administration/teacher-shift"
                                    className="p-4 rounded-xl bg-muted/40 border border-border/50 hover:bg-muted hover:border-primary/30 transition-all group space-y-2 block"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                                            <UserCog className="h-4 w-4" />
                                        </div>
                                        <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground group-hover:translate-x-0.5 transition-all" />
                                    </div>
                                    <div>
                                        <p className="font-bold text-sm text-foreground">Teacher Shifts &amp; Duties</p>
                                        <p className="text-xs text-muted-foreground mt-0.5">Daily teacher roster, shifts, and campus duty allocations</p>
                                    </div>
                                </Link>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* ═══════════════════════════════════════════════════════
                    TAB 3: EXAM DUTIES & RATES
                   ═══════════════════════════════════════════════════════ */}
                <TabsContent value="duty" className="space-y-6 animate-in fade-in-50 duration-200">
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                    <Coins className="h-5 w-5 text-amber-500" />
                                    Exam Invigilation Duty Remuneration Rate
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                    Set the standard remuneration rate per duty and configure temporary/external guest invigilators.
                                </CardDescription>
                            </div>
                            <Button
                                onClick={handleSaveExamDutyRate}
                                disabled={savingDutyRate}
                                className="rounded-xl font-bold h-10 px-5 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none hover:bg-primary/90"
                            >
                                <Save className="h-4 w-4" />
                                {savingDutyRate ? "Saving..." : "Save Duty Rate & Guests"}
                            </Button>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Standard Duty Rate Input */}
                            <div className="max-w-md p-4 rounded-xl bg-muted/40 border border-border/60 space-y-2">
                                <Label className="text-xs font-bold text-foreground">Standard Rate Per Duty</Label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-xs">
                                        BDT (Tk)
                                    </span>
                                    <Input
                                        type="number"
                                        min="0"
                                        step="10"
                                        value={examDutyRate}
                                        onChange={(e) => setExamDutyRate(e.target.value)}
                                        placeholder="500"
                                        className="pl-20 h-10 bg-card border-border shadow-xs text-sm font-mono font-bold rounded-xl text-right"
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
                                <div className="p-4 rounded-xl border border-border/70 bg-muted/30 space-y-3">
                                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Teacher Name *</Label>
                                            <Input
                                                value={newGuestName}
                                                onChange={(e) => setNewGuestName(e.target.value)}
                                                placeholder="e.g. Md. Rafiqul Islam"
                                                className="h-9 text-xs bg-card border-border rounded-lg"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Designation</Label>
                                            <Input
                                                value={newGuestDesignation}
                                                onChange={(e) => setNewGuestDesignation(e.target.value)}
                                                placeholder="Guest Invigilator"
                                                className="h-9 text-xs bg-card border-border rounded-lg"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Contact Phone</Label>
                                            <Input
                                                value={newGuestPhone}
                                                onChange={(e) => setNewGuestPhone(e.target.value)}
                                                placeholder="017XXXXXXXX"
                                                className="h-9 text-xs bg-card border-border rounded-lg"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-[11px] font-bold text-muted-foreground">Default Duties</Label>
                                            <Input
                                                type="number"
                                                min="1"
                                                value={newGuestDuties}
                                                onChange={(e) => setNewGuestDuties(e.target.value)}
                                                placeholder="1"
                                                className="h-9 text-xs bg-card border-border rounded-lg font-mono text-center font-bold"
                                            />
                                        </div>
                                    </div>
                                    <div className="flex justify-end">
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={handleAddGuestInvigilator}
                                            disabled={!newGuestName.trim()}
                                            className="h-9 px-4 text-xs font-bold rounded-lg bg-primary text-primary-foreground gap-1.5 shadow-none"
                                        >
                                            <Plus className="h-3.5 w-3.5" /> Add Guest Invigilator
                                        </Button>
                                    </div>
                                </div>

                                {/* Guest Invigilators Table */}
                                <div className="border border-border rounded-xl overflow-hidden shadow-xs">
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="bg-muted/50 hover:bg-muted/50">
                                                <TableHead className="text-xs font-bold">Teacher Name</TableHead>
                                                <TableHead className="text-xs font-bold">Designation</TableHead>
                                                <TableHead className="text-xs font-bold">Phone Number</TableHead>
                                                <TableHead className="text-center text-xs font-bold w-32">Default Duties</TableHead>
                                                <TableHead className="text-right text-xs font-bold w-16">Action</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {guestInvigilators.map((g) => (
                                                <TableRow key={g.id} className="hover:bg-muted/20">
                                                    <TableCell className="text-xs font-semibold">{g.name}</TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">{g.designation || "Guest Invigilator"}</TableCell>
                                                    <TableCell className="text-xs font-mono">{g.phone || "—"}</TableCell>
                                                    <TableCell className="text-center">
                                                        <Input
                                                            type="number"
                                                            min="0"
                                                            value={g.default_duties ?? 1}
                                                            onChange={(e) => handleUpdateGuestDuties(g.id, parseInt(e.target.value) || 0)}
                                                            className="h-7 w-16 mx-auto text-xs font-mono font-bold text-center bg-card border-border rounded-md px-1"
                                                        />
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => handleRemoveGuestInvigilator(g.id)}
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
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                    <BookOpen className="h-5 w-5 text-primary" />
                                    Oral Subjects Remuneration Policy
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                    Control whether oral exams are billed and designate which subjects are categorized as oral.
                                </CardDescription>
                            </div>
                            <Badge
                                variant={includeOralInBill ? "default" : "outline"}
                                className={
                                    includeOralInBill
                                        ? "bg-emerald-600 hover:bg-emerald-600 text-white font-bold text-xs px-3 py-1"
                                        : "text-muted-foreground font-bold text-xs px-3 py-1"
                                }
                            >
                                {includeOralInBill ? "Oral In Bills: Included (ON)" : "Oral In Bills: Excluded (OFF)"}
                            </Badge>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-6">
                            {/* Toggle Row */}
                            <div className="flex items-center justify-between rounded-xl bg-muted/40 border border-border/50 p-5 gap-4">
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
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleAutoDetectOralSubjects}
                                            className="h-8 px-3 text-xs font-bold rounded-lg gap-1.5 shadow-none border-border"
                                        >
                                            <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                                            Auto-Detect
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={handleClearOralSubjects}
                                            disabled={oralSubjectNames.length === 0}
                                            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive rounded-lg shadow-none"
                                        >
                                            Clear All
                                        </Button>
                                    </div>
                                </div>

                                {/* Search Bar */}
                                <div className="relative max-w-sm">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                                    <Input
                                        placeholder="Search subjects..."
                                        value={oralSearchQuery}
                                        onChange={(e) => setOralSearchQuery(e.target.value)}
                                        className="h-8 pl-8 text-xs bg-muted/40 border-border rounded-lg"
                                    />
                                </div>

                                {/* Subjects Chips */}
                                <div className="p-4 rounded-xl border border-border/70 bg-muted/20 min-h-[90px]">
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
                                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
                                                                isSelected
                                                                    ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                                                    : "bg-card text-muted-foreground border-border hover:bg-muted hover:text-foreground"
                                                            }`}
                                                        >
                                                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                                                            <span>{subjectName}</span>
                                                            {isSelected && (
                                                                <span className="text-[9px] uppercase font-mono px-1 py-0.2 rounded bg-primary-foreground/20 text-primary-foreground font-bold">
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
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-4 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                                    <Coins className="h-5 w-5 text-indigo-500" />
                                    Class-Wise Script Evaluation &amp; Rechecking Rates
                                </CardTitle>
                                <CardDescription className="text-xs mt-0.5">
                                    Configure script evaluation fee and rechecking fee per paper for each class.
                                </CardDescription>
                            </div>
                            <Button
                                size="sm"
                                onClick={handleSaveClassRates}
                                disabled={savingClassRates}
                                className="rounded-xl font-bold h-10 px-5 text-xs bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
                            >
                                <Save className="h-4 w-4 mr-1.5" />
                                {savingClassRates ? "Saving..." : "Save Class Rates"}
                            </Button>
                        </CardHeader>
                        <CardContent className="pt-6 space-y-5">
                            {/* Batch Rate Applicator Toolbar */}
                            <div className="p-4 rounded-xl bg-muted/40 border border-border/60 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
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
                                                Tk
                                            </span>
                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.5"
                                                placeholder="Main"
                                                value={batchMainRate}
                                                onChange={(e) => setBatchMainRate(e.target.value)}
                                                className="pl-8 h-8 text-xs bg-card border-border rounded-lg font-mono font-bold"
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleApplyBatchMainRate}
                                            className="h-8 px-2.5 text-xs font-semibold rounded-lg border-border shadow-none"
                                        >
                                            Set All Main
                                        </Button>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        <div className="relative w-28">
                                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-indigo-500 font-bold">
                                                Tk
                                            </span>
                                            <Input
                                                type="number"
                                                min="0"
                                                step="0.5"
                                                placeholder="Recheck"
                                                value={batchRecheckRate}
                                                onChange={(e) => setBatchRecheckRate(e.target.value)}
                                                className="pl-8 h-8 text-xs bg-card border-border rounded-lg font-mono font-bold text-indigo-600 dark:text-indigo-400"
                                            />
                                        </div>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={handleApplyBatchRecheckRate}
                                            className="h-8 px-2.5 text-xs font-semibold rounded-lg border-border shadow-none"
                                        >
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
                                            className="p-4 rounded-xl bg-card border border-border/70 hover:border-primary/30 transition-all shadow-xs space-y-3"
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
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground font-bold text-[9px]">
                                                            BDT
                                                        </span>
                                                        <Input
                                                            type="number"
                                                            min="0"
                                                            step="0.5"
                                                            value={classRates[cls.id] ?? "0"}
                                                            onChange={(e) =>
                                                                setClassRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                            }
                                                            className="pl-8 h-8 bg-muted/30 border-border text-xs font-mono font-bold rounded-lg text-right"
                                                        />
                                                    </div>
                                                </div>
                                                <div className="space-y-1">
                                                    <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 block truncate">
                                                        Rechecking
                                                    </span>
                                                    <div className="relative">
                                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-indigo-500/70 font-bold text-[9px]">
                                                            BDT
                                                        </span>
                                                        <Input
                                                            type="number"
                                                            min="0"
                                                            step="0.5"
                                                            value={classRecheckRates[cls.id] ?? "0"}
                                                            onChange={(e) =>
                                                                setClassRecheckRates((prev) => ({ ...prev, [cls.id]: e.target.value }))
                                                            }
                                                            className="pl-8 h-8 bg-muted/30 border-border text-xs font-mono font-bold rounded-lg text-right text-indigo-600 dark:text-indigo-400"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="pt-2">
                                <Button
                                    size="sm"
                                    onClick={handleSaveClassRates}
                                    disabled={savingClassRates}
                                    className="rounded-xl font-bold h-10 px-6 text-xs bg-primary text-primary-foreground shadow-none hover:bg-primary/90"
                                >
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
                        {/* User Accounts Card */}
                        <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                            <CardHeader className="pb-3 border-b border-border/40">
                                <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 w-fit mb-2">
                                    <Users className="h-5 w-5" />
                                </div>
                                <CardTitle className="text-base font-bold text-foreground">
                                    User Management &amp; Role Accounts
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Create and manage administrative accounts, teachers, controllers, and accountants with secure credentials.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="pt-5 space-y-4">
                                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-2 text-xs">
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">Supported Roles:</span>
                                        <span className="font-semibold text-foreground">Super Admin, Admin, Controller, Teacher, Accountant, Viewer</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">Class Teacher Linking:</span>
                                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Class &amp; Section Assignment</span>
                                    </div>
                                </div>
                                <Button asChild className="w-full rounded-xl font-bold h-10 text-xs bg-primary text-primary-foreground gap-1.5 shadow-none">
                                    <Link href="/settings/users">
                                        Manage User Accounts <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                    </Link>
                                </Button>
                            </CardContent>
                        </Card>

                        {/* Permissions Matrix Card */}
                        <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                            <CardHeader className="pb-3 border-b border-border/40">
                                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 w-fit mb-2">
                                    <Shield className="h-5 w-5" />
                                </div>
                                <CardTitle className="text-base font-bold text-foreground">
                                    Role-Based Permissions Matrix
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Inspect security boundaries, feature access, financial access restrictions, and administrative privileges.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="pt-5 space-y-4">
                                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-2 text-xs">
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">RBAC Status:</span>
                                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">Strict Server &amp; Client Enforced</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-muted-foreground font-medium">Access Control:</span>
                                        <span className="font-semibold text-foreground">10 Module Access Policies</span>
                                    </div>
                                </div>
                                <Button asChild variant="outline" className="w-full rounded-xl font-bold h-10 text-xs border-border gap-1.5 shadow-none">
                                    <Link href="/settings/permissions">
                                        View Permissions Matrix <ExternalLink className="h-3.5 w-3.5 ml-1" />
                                    </Link>
                                </Button>
                            </CardContent>
                        </Card>
                    </div>

                    {/* System & Database Health */}
                    <Card className="border border-border/70 shadow-xs bg-card rounded-2xl">
                        <CardHeader className="pb-3 border-b border-border/40">
                            <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                                System Diagnostics &amp; Environment
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="pt-5">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-1">
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                        Database Engine
                                    </span>
                                    <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                                        Supabase PostgreSQL
                                    </p>
                                </div>

                                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-1">
                                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider block">
                                        Active Framework
                                    </span>
                                    <p className="text-xs font-bold font-mono text-foreground">
                                        Next.js App Router (Turbopack)
                                    </p>
                                </div>

                                <div className="p-3.5 rounded-xl bg-muted/40 border border-border/50 space-y-1">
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

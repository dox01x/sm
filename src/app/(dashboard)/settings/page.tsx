"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  Palette,
  RotateCcw,
  RotateCw,
  Save,
  Settings,
  Shield,
  SlidersHorizontal,
} from "lucide-react";
import { INSTITUTION_DEFAULTS, ROUTE_TERMINOLOGY } from "@/config/terminology";
import {
  DEFAULT_BOARD_SUBJECT_PAIRS,
  type SubjectPairConfig,
} from "@/lib/academic-calculator";
import { invalidateMasterCache } from "@/lib/cache/master-data-cache";
import type { Class, Exam, SchoolInfo } from "@/lib/database.types";
import { usePromotionReminder } from "@/lib/hooks/usePromotionReminder";
import { useUrlTab } from "@/lib/hooks/use-url-tab";
import { useUserRole } from "@/lib/hooks/use-user-role";
import { ROLE_LABELS_EN } from "@/lib/rbac";
import { CANONICAL_PERMISSION_MATRIX } from "@/lib/rbac/permissions-map";
import { createClient } from "@/lib/supabase/client";
import { SCHOOL_INFO_COLUMNS } from "@/lib/supabase/select-columns";
import { cn, sanitizeInstitutionalPhone, sortByEnglishName } from "@/lib/utils";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { KpiStrip, type KpiStripItem } from "@/components/ui/kpi-strip";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  SURFACE_ALERT_DANGER,
  SURFACE_ALERT_WARNING,
  SURFACE_CARD,
  SURFACE_MASTHEAD_ICON,
  SURFACE_MASTHEAD_OUTLINE,
  SURFACE_SECTION_TITLE,
} from "@/components/ui/surface";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  SETTINGS_TAB_IDS,
  type GuestInvigilatorConfig,
  type SchoolProfileState,
  type SettingsTabId,
} from "./_components/types";

const SettingsTabFallback = () => (
  <div className="space-y-4 py-2">
    <Skeleton className="h-32 w-full rounded-xl" />
    <Skeleton className="h-48 w-full rounded-xl" />
  </div>
);

const AccessSecurityTab = dynamic(
  () => import("./_components/AccessSecurityTab").then((m) => m.AccessSecurityTab),
  { ssr: false, loading: SettingsTabFallback }
);
const AppearanceSettingsTab = dynamic(
  () => import("./_components/AppearanceSettingsTab").then((m) => m.AppearanceSettingsTab),
  { ssr: false, loading: SettingsTabFallback }
);
const AttendanceImportSettingsTab = dynamic(
  () =>
    import("./_components/AttendanceImportSettingsTab").then(
      (m) => m.AttendanceImportSettingsTab
    ),
  { ssr: false, loading: SettingsTabFallback }
);
const ExamRemunerationTab = dynamic(
  () => import("./_components/ExamRemunerationTab").then((m) => m.ExamRemunerationTab),
  { ssr: false, loading: SettingsTabFallback }
);
const HomepageContentTab = dynamic(
  () => import("./_components/HomepageContentTab").then((m) => m.HomepageContentTab),
  { ssr: false, loading: SettingsTabFallback }
);
const SchoolProfileTab = dynamic(
  () => import("./_components/SchoolProfileTab").then((m) => m.SchoolProfileTab),
  { ssr: false, loading: SettingsTabFallback }
);

const URL_CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

function validateClientUrl(
  value: string,
  allowRelative: boolean
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2048) return "URL is too long";
  if (URL_CONTROL_CHAR_RE.test(trimmed)) {
    return allowRelative
      ? "URL must use http://, https://, or a relative path starting with /"
      : "URL must use http:// or https://";
  }
  if (allowRelative && trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) {
      return "URL must use http://, https://, or a relative path starting with /";
    }
    try {
      const parsed = new URL(trimmed, "https://safe.local");
      if (parsed.origin === "https://safe.local" && !parsed.pathname.startsWith("//")) {
        return null;
      }
      return "URL must use http://, https://, or a relative path starting with /";
    } catch {
      return "URL must use http://, https://, or a relative path starting with /";
    }
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return null;
    }
  } catch {
    // Fall through to protocol error below
  }
  return allowRelative
    ? "URL must use http://, https://, or a relative path starting with /"
    : "URL must use http:// or https://";
}

interface BoardSnapshot {
  mode: "normal" | "board_standard";
  classes: string[];
  scope: "all" | "specific";
  examIds: string[];
  pairs: SubjectPairConfig[];
}

interface DutySnapshot {
  rate: string;
  guests: GuestInvigilatorConfig[];
}

interface ClassRatesSnapshot {
  main: Record<string, string>;
  recheck: Record<string, string>;
}

const DEFAULT_BOARD_CLASSES = [
  "Class 6",
  "Class 7",
  "Class 8",
  "Class 9",
  "Class 10",
];

function handleRadioGroupKeyDown<T extends string>(
  event: KeyboardEvent<HTMLButtonElement>,
  values: readonly T[],
  currentIndex: number,
  onSelect: (value: T) => void,
  refs: React.MutableRefObject<Array<HTMLButtonElement | null>>
): void {
  let nextIndex = currentIndex;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    nextIndex = (currentIndex + 1) % values.length;
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    nextIndex = (currentIndex - 1 + values.length) % values.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = values.length - 1;
  } else {
    return;
  }
  event.preventDefault();
  const nextVal = values[nextIndex];
  if (!nextVal) return;
  onSelect(nextVal);
  refs.current[nextIndex]?.focus();
}

function SettingsWorkspaceSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading settings">
      <Skeleton className="h-32 w-full rounded-2xl" />
      <div className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-6 items-start">
        <Skeleton className="h-72 w-full rounded-2xl" />
        <div className="space-y-6">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const currentYear = new Date().getFullYear();
  const currentYearStr = String(currentYear);
  const { role, loading: roleLoading } = useUserRole();

  const [initialLoading, setInitialLoading] = useState(true);
  const [classes, setClasses] = useState<Class[]>([]);
  const [dbConnected, setDbConnected] = useState<boolean | null>(null);

  // School Profile State
  const [schoolInfo, setSchoolInfo] = useState<SchoolProfileState>({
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
  const [detectedSegregatedClasses, setDetectedSegregatedClasses] = useState<
    Class[]
  >([]);
  const [genderSplitInferred, setGenderSplitInferred] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savedBoardSnapshot, setSavedBoardSnapshot] = useState<string>("");
  const [savedDutySnapshot, setSavedDutySnapshot] = useState<string>("");
  const [savedClassRatesSnapshot, setSavedClassRatesSnapshot] =
    useState<string>("");

  // Board Standard (Dakhil) Result Evaluation State
  const [examsList, setExamsList] = useState<Exam[]>([]);
  const [boardEvalMode, setBoardEvalMode] = useState<
    "normal" | "board_standard"
  >("normal");
  const [boardClasses, setBoardClasses] = useState<string[]>(
    DEFAULT_BOARD_CLASSES
  );
  const [boardExamScope, setBoardExamScope] = useState<"all" | "specific">(
    "all"
  );
  const [boardExamIds, setBoardExamIds] = useState<string[]>([]);
  const [boardSubjectPairs, setBoardSubjectPairs] = useState<
    SubjectPairConfig[]
  >(DEFAULT_BOARD_SUBJECT_PAIRS);
  const [savingBoardSettings, setSavingBoardSettings] = useState(false);

  // Exam Remuneration & Invigilators State
  const [examDutyRate, setExamDutyRate] = useState<string>("0");
  const [guestInvigilators, setGuestInvigilators] = useState<
    GuestInvigilatorConfig[]
  >([]);
  const [savingDutyRate, setSavingDutyRate] = useState(false);

  // Script Evaluation & Class Rates State
  const [classRates, setClassRates] = useState<Record<string, string>>({});
  const [classRecheckRates, setClassRecheckRates] = useState<
    Record<string, string>
  >({});
  const [savingClassRates, setSavingClassRates] = useState(false);

  // Oral Subjects Remuneration State
  const [includeOralInBill, setIncludeOralInBill] = useState<boolean>(true);
  const [oralSubjectNames, setOralSubjectNames] = useState<string[]>([
    "Noorani Oral",
    "Quran Oral",
  ]);
  const [allUniqueSubjectNames, setAllUniqueSubjectNames] = useState<string[]>(
    []
  );

  const [activeTab, setActiveTab] = useUrlTab(SETTINGS_TAB_IDS, "school");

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
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [isHomepageDirty, setIsHomepageDirty] = useState(false);
  const [homepageReloadSignal, setHomepageReloadSignal] = useState(0);
  const evalModeRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const examScopeRadioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const syncCreatedSchoolId = useCallback((newId: string) => {
    setSchoolInfo((prev) => ({ ...prev, id: newId }));
    setSavedSchoolSnapshot((prev) => {
      if (!prev) return prev;
      try {
        const parsed = JSON.parse(prev) as SchoolProfileState;
        return JSON.stringify({ ...parsed, id: newId });
      } catch {
        return prev;
      }
    });
  }, []);

  // Initial & Refresh Data Fetching (parallelized across all independent tables)
  const loadSettingsData = useCallback(async () => {
    setRetryingSettings(true);
    setLogoImgError(false);
    try {
      const [schoolPrimaryRes, classesPrimaryRes, sectionsRes, examsRes, subjectsRes] =
        await Promise.all([
          supabase.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle(),
          supabase
            .from("classes")
            .select(
              "id, name, numeric_value, paper_checking_rate, paper_recheck_rate, created_at"
            )
            .order("numeric_value"),
          supabase.from("sections").select("class_id, name"),
          supabase
            .from("exams")
            .select("id, name, exam_type, term")
            .order("created_at", { ascending: false }),
          supabase.from("subjects").select("name").order("name"),
        ]);

      let schoolData: Partial<SchoolInfo> | null = null;
      if (!schoolPrimaryRes.error && schoolPrimaryRes.data) {
        schoolData = schoolPrimaryRes.data;
      } else {
        const { data: fallbackData, error: fallbackErr } = await supabase
          .from("school_info")
          .select(
            "id,name,address,phone,email,logo_url,principal_name,established_year,current_academic_year,last_promotion_year,detailed_marks,gender_split_class_id,paper_checking_rate,exam_duty_rate,guest_invigilators,include_oral_in_bill,oral_subject_names,board_evaluation_mode,board_evaluation_classes,board_evaluation_exam_scope,board_evaluation_exam_ids,board_subject_pairs"
          )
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
          schoolData.current_academic_year ||
          schoolData.last_promotion_year ||
          currentYearStr;
        const loadedSchoolState: SchoolProfileState = {
          id: schoolData.id || "",
          name: schoolData.name || "",
          address: schoolData.address || "",
          phone: sanitizeInstitutionalPhone(schoolData.phone),
          email: schoolData.email || "",
          logo_url: schoolData.logo_url || "",
          eiin: schoolData.eiin || "",
          school_code: schoolData.school_code || "",
          website: schoolData.website || "",
          admission_url:
            (schoolData as { admission_url?: string | null }).admission_url ||
            "",
          government_text: schoolData.government_text || "",
          principal_name: schoolData.principal_name || "",
          established_year: schoolData.established_year || "",
          current_academic_year: resolvedAcademicYear,
          last_promotion_year: schoolData.last_promotion_year || "",
        };
        setSchoolInfo(loadedSchoolState);
        setSavedSchoolSnapshot(JSON.stringify(loadedSchoolState));

        if (!schoolData.current_academic_year && schoolData.id) {
          void supabase
            .from("school_info")
            .update({ current_academic_year: resolvedAcademicYear })
            .eq("id", schoolData.id);
        }

        if (schoolData.detailed_marks !== undefined) {
          setDetailedMarks(schoolData.detailed_marks);
        }
        if (schoolData.gender_split_class_id) {
          setGenderSplitClassId(schoolData.gender_split_class_id);
        }

        const loadedDutyRate =
          schoolData.exam_duty_rate !== undefined &&
          schoolData.exam_duty_rate !== null
            ? String(schoolData.exam_duty_rate)
            : "0";
        const loadedGuests =
          schoolData.guest_invigilators &&
          Array.isArray(schoolData.guest_invigilators)
            ? sortByEnglishName(
                schoolData.guest_invigilators as GuestInvigilatorConfig[]
              )
            : [];
        setExamDutyRate(loadedDutyRate);
        setGuestInvigilators(loadedGuests);
        setSavedDutySnapshot(
          JSON.stringify({ rate: loadedDutyRate, guests: loadedGuests })
        );

        const loadedBoardMode = schoolData.board_evaluation_mode || "normal";
        const loadedBoardClasses =
          Array.isArray(schoolData.board_evaluation_classes) &&
          schoolData.board_evaluation_classes.length > 0
            ? schoolData.board_evaluation_classes
            : DEFAULT_BOARD_CLASSES;
        const loadedBoardScope = schoolData.board_evaluation_exam_scope || "all";
        const loadedBoardExamIds = Array.isArray(
          schoolData.board_evaluation_exam_ids
        )
          ? schoolData.board_evaluation_exam_ids
          : [];
        const loadedBoardPairs =
          Array.isArray(schoolData.board_subject_pairs) &&
          schoolData.board_subject_pairs.length > 0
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
      } else {
        const defaultSchoolState: SchoolProfileState = {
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
        };
        setSchoolInfo(defaultSchoolState);
        setSavedSchoolSnapshot(JSON.stringify(defaultSchoolState));
        setSavedDutySnapshot(JSON.stringify({ rate: "0", guests: [] }));
        setSavedBoardSnapshot(
          JSON.stringify({
            mode: "normal",
            classes: DEFAULT_BOARD_CLASSES,
            scope: "all",
            examIds: [],
            pairs: DEFAULT_BOARD_SUBJECT_PAIRS,
          })
        );
      }

      if (typeof window !== "undefined") {
        const pCheck = localStorage.getItem("promotion_check_enabled");
        if (pCheck !== null) {
          try {
            setPromotionCheckEnabled(Boolean(JSON.parse(pCheck)));
          } catch (err) {
            console.warn(
              "[SettingsPage] Failed to parse promotion_check_enabled:",
              err
            );
          }
        }
      }

      // Resolve classes (fallback if rate columns are missing in older schemas)
      let loadedClasses: Class[] | null = null;
      if (!classesPrimaryRes.error && classesPrimaryRes.data) {
        loadedClasses = classesPrimaryRes.data;
      } else {
        const { data: fallbackClasses, error: fallbackClassErr } = await supabase
          .from("classes")
          .select("id, name, numeric_value, created_at")
          .order("numeric_value");
        if (fallbackClassErr) {
          console.error("[SettingsPage] Failed to load classes:", fallbackClassErr);
          toast.error("Failed to load class list for settings.");
        } else {
          loadedClasses = (fallbackClasses || []).map((c) => ({
            ...c,
            paper_checking_rate: 0,
            paper_recheck_rate: 0,
          }));
        }
      }

      if (loadedClasses !== null) {
        setClasses(loadedClasses);
      }
      const effectiveClasses = loadedClasses ?? [];

      // Inspect live sections so gender-based section segregation stays synced with /classes
      if (sectionsRes.error) {
        console.warn("[SettingsPage] Failed to load sections:", sectionsRes.error);
      } else {
        const sectionRows = sectionsRes.data;
        if (sectionRows && sectionRows.length > 0) {
          const genderByClass = new Map<
            string,
            { hasBoys: boolean; hasGirls: boolean }
          >();
          for (const sec of sectionRows) {
            const name = (sec.name || "").trim().toLowerCase();
            const entry = genderByClass.get(sec.class_id) || {
              hasBoys: false,
              hasGirls: false,
            };
            if (/\b(boys?|male)\b/.test(name)) entry.hasBoys = true;
            if (/\b(girls?|female)\b/.test(name)) entry.hasGirls = true;
            genderByClass.set(sec.class_id, entry);
          }
          const segregated = effectiveClasses.filter((c) => {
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
        } else {
          setDetectedSegregatedClasses([]);
          setGenderSplitInferred(false);
        }
      }

      // Exams for scope configuration
      if (examsRes.error) {
        console.warn("[SettingsPage] Failed to load exams list:", examsRes.error);
      } else if (examsRes.data) {
        setExamsList(examsRes.data as unknown as Exam[]);
      }

      // Initialize class-wise paper checking & rechecking rates
      if (loadedClasses !== null) {
        const initialRates: Record<string, string> = {};
        const initialRecheckRates: Record<string, string> = {};
        loadedClasses.forEach((c) => {
          initialRates[c.id] =
            c.paper_checking_rate !== undefined && c.paper_checking_rate !== null
              ? String(c.paper_checking_rate)
              : "0";
          initialRecheckRates[c.id] =
            c.paper_recheck_rate !== undefined && c.paper_recheck_rate !== null
              ? String(c.paper_recheck_rate)
              : "0";
        });
        setClassRates(initialRates);
        setClassRecheckRates(initialRecheckRates);
        setSavedClassRatesSnapshot(
          JSON.stringify({ main: initialRates, recheck: initialRecheckRates })
        );
      }

      // Load oral bill preferences (DB takes priority over localStorage)
      if (
        schoolData?.include_oral_in_bill !== undefined &&
        schoolData?.include_oral_in_bill !== null
      ) {
        const dbOralBill = Boolean(schoolData.include_oral_in_bill);
        setIncludeOralInBill(dbOralBill);
        if (typeof window !== "undefined") {
          localStorage.setItem(
            "include_oral_in_paper_bill",
            JSON.stringify(dbOralBill)
          );
        }
      } else if (typeof window !== "undefined") {
        const savedOralBill = localStorage.getItem(
          "include_oral_in_paper_bill"
        );
        if (savedOralBill !== null) {
          try {
            setIncludeOralInBill(JSON.parse(savedOralBill));
          } catch (err) {
            console.warn(
              "[SettingsPage] Failed to parse include_oral_in_paper_bill:",
              err
            );
          }
        }
      }

      if (
        schoolData?.oral_subject_names &&
        Array.isArray(schoolData.oral_subject_names) &&
        schoolData.oral_subject_names.length > 0
      ) {
        setOralSubjectNames(schoolData.oral_subject_names);
        if (typeof window !== "undefined") {
          localStorage.setItem(
            "oral_subject_names",
            JSON.stringify(schoolData.oral_subject_names)
          );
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
            console.warn(
              "[SettingsPage] Failed to parse oral_subject_names:",
              err
            );
          }
        }
      }

      // Distinct subjects
      if (subjectsRes.data) {
        const rows = subjectsRes.data as Array<{ name: string | null }>;
        const unique = Array.from(
          new Set(
            rows.map((s) => s.name).filter((n): n is string => Boolean(n))
          )
        );
        unique.sort((a, b) => a.localeCompare(b));
        setAllUniqueSubjectNames(unique);
      }
    } catch (err) {
      console.error("Settings data fetch failed:", err);
      setDbConnected(false);
    } finally {
      setRetryingSettings(false);
      setInitialLoading(false);
    }
  }, [supabase, currentYearStr]);

  useEffect(() => {
    void loadSettingsData();
  }, [loadSettingsData]);

  const {
    shouldShow: shouldShowPromotionReminder,
    currentYear: promotionCurrentYear,
    dismiss: dismissReminder,
  } = usePromotionReminder(schoolInfo.current_academic_year);

  const hasDummyPhone = Boolean(
    schoolInfo.phone.trim() && !sanitizeInstitutionalPhone(schoolInfo.phone)
  );
  const isSchoolInfoDirty =
    savedSchoolSnapshot !== "" &&
    JSON.stringify(schoolInfo) !== savedSchoolSnapshot;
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
    JSON.stringify({ rate: examDutyRate, guests: guestInvigilators }) !==
      savedDutySnapshot;
  const isClassRatesDirty =
    savedClassRatesSnapshot !== "" &&
    JSON.stringify({ main: classRates, recheck: classRecheckRates }) !==
      savedClassRatesSnapshot;
  const hasAnyUnsavedChanges =
    isSchoolInfoDirty ||
    isHomepageDirty ||
    isBoardDirty ||
    isDutyDirty ||
    isClassRatesDirty;

  // Discard Handlers
  const handleDiscardSchoolInfo = () => {
    if (!savedSchoolSnapshot) return;
    try {
      const parsed = JSON.parse(savedSchoolSnapshot) as SchoolProfileState;
      setSchoolInfo(parsed);
      setLogoImgError(false);
      toast.info("Reverted unsaved institution profile changes");
    } catch {
      toast.error("Unable to restore saved profile snapshot");
    }
  };

  const handleDiscardBoardSettings = () => {
    if (!savedBoardSnapshot) return;
    try {
      const parsed = JSON.parse(savedBoardSnapshot) as BoardSnapshot;
      setBoardEvalMode(parsed.mode);
      setBoardClasses(parsed.classes);
      setBoardExamScope(parsed.scope);
      setBoardExamIds(parsed.examIds);
      setBoardSubjectPairs(parsed.pairs);
      toast.info("Unsaved marking rule changes undone");
    } catch {
      toast.error("Could not reload saved marking rules");
    }
  };

  const handleDiscardDuty = () => {
    if (!savedDutySnapshot) return;
    try {
      const parsed = JSON.parse(savedDutySnapshot) as DutySnapshot;
      setExamDutyRate(parsed.rate);
      setGuestInvigilators(parsed.guests);
      toast.info("Reverted unsaved duty rate changes");
    } catch {
      toast.error("Unable to restore saved duty settings");
    }
  };

  const handleDiscardClassRates = () => {
    if (!savedClassRatesSnapshot) return;
    try {
      const parsed = JSON.parse(savedClassRatesSnapshot) as ClassRatesSnapshot;
      setClassRates(parsed.main);
      setClassRecheckRates(parsed.recheck);
      toast.info("Unsaved paper checking rate changes undone");
    } catch {
      toast.error("Unable to restore saved class rates");
    }
  };

  // Save School Information Handler
  const handleSaveSchoolInfo = async () => {
    if (!schoolInfo.name.trim()) {
      toast.error("Institution name is required");
      return;
    }
    const sanitizedPhone = schoolInfo.phone.trim()
      ? sanitizeInstitutionalPhone(schoolInfo.phone)
      : "";
    if (schoolInfo.phone.trim() && !sanitizedPhone) {
      toast.error(
        "Please replace the placeholder phone number with the official madrasah contact number (or leave it empty)."
      );
      return;
    }
    if (schoolInfo.logo_url.trim()) {
      const logoErr = validateClientUrl(schoolInfo.logo_url, true);
      if (logoErr) {
        toast.error(logoErr);
        return;
      }
    }
    if (schoolInfo.website.trim()) {
      const webErr = validateClientUrl(schoolInfo.website, false);
      if (webErr) {
        toast.error(webErr);
        return;
      }
    }
    if (schoolInfo.admission_url.trim()) {
      const admErr = validateClientUrl(schoolInfo.admission_url, false);
      if (admErr) {
        toast.error(admErr);
        return;
      }
    }

    setSavingSchoolInfo(true);
    try {
      const resolvedAcademicYear =
        schoolInfo.current_academic_year.trim() ||
        schoolInfo.last_promotion_year ||
        currentYearStr;
      let resolvedId = schoolInfo.id;
      let resolvedLastPromotionYear = schoolInfo.last_promotion_year;

      const basePayload = {
        name: schoolInfo.name.trim(),
        address: schoolInfo.address.trim(),
        phone: sanitizedPhone,
        email: schoolInfo.email.trim(),
        logo_url: schoolInfo.logo_url.trim(),
        principal_name: schoolInfo.principal_name.trim(),
        established_year: schoolInfo.established_year.trim(),
        current_academic_year: resolvedAcademicYear,
      };
      const extendedPayload = {
        ...basePayload,
        eiin: schoolInfo.eiin.trim(),
        school_code: schoolInfo.school_code.trim(),
        website: schoolInfo.website.trim(),
        admission_url: schoolInfo.admission_url.trim(),
        government_text: schoolInfo.government_text.trim(),
      };

      let usedBaseFallback = false;

      if (schoolInfo.id) {
        const updatePayload: Record<string, string> = { ...extendedPayload };
        const { data: current } = await supabase
          .from("school_info")
          .select("last_promotion_year")
          .eq("id", schoolInfo.id)
          .maybeSingle();
        if (!current?.last_promotion_year) {
          updatePayload.last_promotion_year = currentYearStr;
          resolvedLastPromotionYear = currentYearStr;
        } else {
          resolvedLastPromotionYear = current.last_promotion_year;
        }
        const { error } = await supabase
          .from("school_info")
          .update(updatePayload)
          .eq("id", schoolInfo.id);
        if (error) {
          const { error: fbErr } = await supabase
            .from("school_info")
            .update(basePayload)
            .eq("id", schoolInfo.id);
          if (fbErr) throw fbErr;
          usedBaseFallback = true;
        }
      } else {
        resolvedLastPromotionYear = currentYearStr;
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
          usedBaseFallback = true;
          if (fbData) resolvedId = fbData.id;
        } else if (data) {
          resolvedId = data.id;
        }
      }

      const nextSchoolState: SchoolProfileState = {
        id: resolvedId,
        name: extendedPayload.name,
        address: extendedPayload.address,
        phone: extendedPayload.phone,
        email: extendedPayload.email,
        logo_url: extendedPayload.logo_url,
        eiin: usedBaseFallback ? schoolInfo.eiin : extendedPayload.eiin,
        school_code: usedBaseFallback ? schoolInfo.school_code : extendedPayload.school_code,
        website: usedBaseFallback ? schoolInfo.website : extendedPayload.website,
        admission_url: usedBaseFallback ? schoolInfo.admission_url : extendedPayload.admission_url,
        government_text: usedBaseFallback ? schoolInfo.government_text : extendedPayload.government_text,
        principal_name: extendedPayload.principal_name,
        established_year: extendedPayload.established_year,
        current_academic_year: resolvedAcademicYear,
        last_promotion_year: resolvedLastPromotionYear,
      };
      invalidateMasterCache("schoolInfo");
      void fetch("/api/settings/homepage", { cache: "no-store" }).catch(() => {});
      setSchoolInfo(nextSchoolState);
      setSavedSchoolSnapshot(JSON.stringify(nextSchoolState));
      if (usedBaseFallback) {
        toast.warning(
          "Core profile saved, but extended fields (EIIN, school code, website, admission URL, government header) could not be saved."
        );
      } else {
        toast.success("Institution profile updated");
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to update institution profile"
      );
    } finally {
      setSavingSchoolInfo(false);
    }
  };

  // Save Board Standard Evaluation Settings
  const handleSaveBoardSettings = async (overrides?: Partial<BoardSnapshot>) => {
    const nextMode = overrides?.mode ?? boardEvalMode;
    const nextClasses = overrides?.classes ?? boardClasses;
    const nextScope = overrides?.scope ?? boardExamScope;
    const nextExamIds = overrides?.examIds ?? boardExamIds;
    const nextPairs = overrides?.pairs ?? boardSubjectPairs;

    if (nextMode === "board_standard") {
      if (nextClasses.length === 0) {
        toast.error(
          "Pick at least one class for Board Standard marking"
        );
        return;
      }
      if (nextScope === "specific" && nextExamIds.length === 0) {
        toast.error(
          "Select at least one target examination or switch scope to All examinations"
        );
        return;
      }
    }

    setSavingBoardSettings(true);
    try {
      const payload = {
        board_evaluation_mode: nextMode,
        board_evaluation_classes: nextClasses,
        board_evaluation_exam_scope: nextScope,
        board_evaluation_exam_ids: nextExamIds,
        board_subject_pairs: nextPairs,
      };
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update(payload)
          .eq("id", schoolInfo.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("school_info")
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        if (data) syncCreatedSchoolId(data.id);
      }
      invalidateMasterCache("schoolInfo");
      setSavedBoardSnapshot(
        JSON.stringify({
          mode: nextMode,
          classes: nextClasses,
          scope: nextScope,
          examIds: nextExamIds,
          pairs: nextPairs,
        })
      );
      toast.success("Marking rules saved");
    } catch (err: unknown) {
      console.error("Failed to save board evaluation settings:", err);
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not save marking rules"
      );
    } finally {
      setSavingBoardSettings(false);
    }
  };

  // Oral in Bill Handlers
  const handleToggleOralInBill = async (checked: boolean) => {
    const prevChecked = includeOralInBill;
    setIncludeOralInBill(checked);
    try {
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update({ include_oral_in_bill: checked })
          .eq("id", schoolInfo.id);
        if (error) throw error;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(
          "include_oral_in_paper_bill",
          JSON.stringify(checked)
        );
        window.dispatchEvent(new Event("storage"));
      }
      invalidateMasterCache("schoolInfo");
      toast.success(
        checked
          ? "Oral subjects included in checking and recheck bills"
          : "Oral subjects excluded from checking and recheck bills"
      );
    } catch (err) {
      setIncludeOralInBill(prevChecked);
      console.warn("[SettingsPage] Failed to persist include_oral_in_bill:", err);
      toast.error("Failed to save oral billing preference");
    }
  };

  const handleToggleOralSubject = async (subjectName: string) => {
    const prevList = oralSubjectNames;
    const isCurrentlySelected = oralSubjectNames.includes(subjectName);
    const updated = isCurrentlySelected
      ? oralSubjectNames.filter((name) => name !== subjectName)
      : [...oralSubjectNames, subjectName];

    setOralSubjectNames(updated);
    try {
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update({ oral_subject_names: updated })
          .eq("id", schoolInfo.id);
        if (error) throw error;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem("oral_subject_names", JSON.stringify(updated));
        window.dispatchEvent(new Event("storage"));
      }
      invalidateMasterCache("schoolInfo");
      toast.success(
        isCurrentlySelected
          ? `Removed "${subjectName}" from oral list`
          : `Added "${subjectName}" to oral list`
      );
    } catch (err) {
      setOralSubjectNames(prevList);
      console.warn("[SettingsPage] Failed to persist oral_subject_names:", err);
      toast.error("Failed to update oral subjects list");
    }
  };

  const handleAutoDetectOralSubjects = async () => {
    const prevList = oralSubjectNames;
    const detected = allUniqueSubjectNames.filter((name) =>
      /\b(oral|viva|viva-voce)\b/i.test(name)
    );
    const finalSelection =
      detected.length > 0 ? detected : ["Noorani Oral", "Quran Oral"];
    setOralSubjectNames(finalSelection);
    try {
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update({ oral_subject_names: finalSelection })
          .eq("id", schoolInfo.id);
        if (error) throw error;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(
          "oral_subject_names",
          JSON.stringify(finalSelection)
        );
        window.dispatchEvent(new Event("storage"));
      }
      invalidateMasterCache("schoolInfo");
      toast.success(`Auto-detected ${finalSelection.length} oral subjects`);
    } catch (err) {
      setOralSubjectNames(prevList);
      console.warn(
        "[SettingsPage] Failed to persist auto-detected oral_subject_names:",
        err
      );
      toast.error("Failed to save oral subjects list");
    }
  };

  const handleClearOralSubjects = async () => {
    const prevList = oralSubjectNames;
    setOralSubjectNames([]);
    try {
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update({ oral_subject_names: [] })
          .eq("id", schoolInfo.id);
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

  // Guest Invigilator Handlers
  const persistGuestInvigilators = async (
    updatedList: GuestInvigilatorConfig[]
  ): Promise<boolean> => {
    if (!schoolInfo.id) {
      toast.error(
        "Please save institution profile before updating guest invigilators"
      );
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
      setSavedDutySnapshot((prev) => {
        try {
          const parsed = prev ? (JSON.parse(prev) as DutySnapshot) : null;
          return JSON.stringify({
            rate: parsed?.rate ?? examDutyRate,
            guests: updatedList,
          });
        } catch {
          return JSON.stringify({ rate: examDutyRate, guests: updatedList });
        }
      });
      return true;
    } catch (err) {
      console.error("Failed to auto-save guest invigilators:", err);
      toast.error("Failed to save guest invigilator change");
      return false;
    }
  };

  const handleAddGuestInvigilator = async (guest: {
    name: string;
    designation: string;
    phone: string;
    defaultDuties: string;
  }): Promise<boolean> => {
    if (!guest.name.trim()) {
      toast.error("Please enter guest teacher name");
      return false;
    }
    const sanitizedGuestPhone = guest.phone.trim()
      ? sanitizeInstitutionalPhone(guest.phone)
      : "";
    if (guest.phone.trim() && !sanitizedGuestPhone) {
      toast.error(
        "Please enter a valid contact phone number (or leave it blank)"
      );
      return false;
    }
    const prevList = guestInvigilators;
    const newGuest: GuestInvigilatorConfig = {
      id: `guest_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      name: guest.name.trim(),
      designation: guest.designation.trim() || "Guest Invigilator",
      phone: sanitizedGuestPhone,
      default_duties: Math.max(1, Number.parseInt(guest.defaultDuties, 10) || 1),
    };
    const updatedList = sortByEnglishName([...guestInvigilators, newGuest]);
    setGuestInvigilators(updatedList);
    const saved = await persistGuestInvigilators(updatedList);
    if (saved) {
      toast.success("Guest invigilator added and saved");
      return true;
    }
    setGuestInvigilators(prevList);
    return false;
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
      prev.map((g) =>
        g.id === id ? { ...g, default_duties: Math.max(0, duties) } : g
      )
    );
  };

  const handleSaveExamDutyRate = async () => {
    setSavingDutyRate(true);
    try {
      const rateVal = Math.max(0, Number.parseFloat(examDutyRate) || 0);
      const normalizedRate = String(rateVal);
      const payload = {
        exam_duty_rate: rateVal,
        guest_invigilators: guestInvigilators,
      };
      if (schoolInfo.id) {
        const { error } = await supabase
          .from("school_info")
          .update(payload)
          .eq("id", schoolInfo.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("school_info")
          .insert(payload)
          .select()
          .single();
        if (error) throw error;
        if (data) syncCreatedSchoolId(data.id);
      }
      invalidateMasterCache("schoolInfo");
      setExamDutyRate(normalizedRate);
      setSavedDutySnapshot(
        JSON.stringify({ rate: normalizedRate, guests: guestInvigilators })
      );
      toast.success("Exam duty rate and guest roster saved");
    } catch (err) {
      console.error("Failed to save duty rate:", err);
      toast.error("Failed to save exam duty settings");
    } finally {
      setSavingDutyRate(false);
    }
  };

  // Class Rates Handlers
  const handleApplyBatchMainRate = (rate: string) => {
    const parsed = Number.parseFloat(rate);
    if (!rate.trim() || Number.isNaN(parsed) || parsed < 0) {
      toast.error("Please enter a valid non-negative rate amount");
      return;
    }
    const normalized = String(parsed);
    const updated: Record<string, string> = { ...classRates };
    classes.forEach((c) => {
      updated[c.id] = normalized;
    });
    setClassRates(updated);
    toast.success(`Applied BDT ${normalized} main check rate to all classes`);
  };

  const handleApplyBatchRecheckRate = (rate: string) => {
    const parsed = Number.parseFloat(rate);
    if (!rate.trim() || Number.isNaN(parsed) || parsed < 0) {
      toast.error("Please enter a valid non-negative rate amount");
      return;
    }
    const normalized = String(parsed);
    const updated: Record<string, string> = { ...classRecheckRates };
    classes.forEach((c) => {
      updated[c.id] = normalized;
    });
    setClassRecheckRates(updated);
    toast.success(`Applied BDT ${normalized} recheck rate to all classes`);
  };

  const handleSaveClassRates = async () => {
    setSavingClassRates(true);
    try {
      const normalizedMain: Record<string, string> = {};
      const normalizedRecheck: Record<string, string> = {};
      const updatePromises = classes.map((c) => {
        const rateVal = Math.max(0, Number.parseFloat(classRates[c.id]) || 0);
        const recheckVal = Math.max(
          0,
          Number.parseFloat(classRecheckRates[c.id]) || 0
        );
        normalizedMain[c.id] = String(rateVal);
        normalizedRecheck[c.id] = String(recheckVal);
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
          paper_checking_rate: Number.parseFloat(normalizedMain[c.id]) || 0,
          paper_recheck_rate: Number.parseFloat(normalizedRecheck[c.id]) || 0,
        }))
      );
      setClassRates(normalizedMain);
      setClassRecheckRates(normalizedRecheck);
      setSavedClassRatesSnapshot(
        JSON.stringify({ main: normalizedMain, recheck: normalizedRecheck })
      );
      toast.success("Paper checking and rechecking rates saved");
    } catch (err) {
      console.error("Failed to save class rates:", err);
      toast.error("Failed to save class rates");
    } finally {
      setSavingClassRates(false);
    }
  };

  const activeSession = schoolInfo.current_academic_year || currentYearStr;
  const institutionDisplayName =
    schoolInfo.name.trim() || INSTITUTION_DEFAULTS.name;

  const kpiItems: KpiStripItem[] = [
    {
      id: "school",
      label: "Academic session",
      value: activeSession,
      badge: shouldShowPromotionReminder
        ? { text: "Promotion due", tone: "warning" }
        : { text: "Active", tone: "success" },
      primaryFact: schoolInfo.established_year.trim()
        ? `Established ${schoolInfo.established_year.trim()}`
        : "Institution profile",
      secondaryFact: schoolInfo.eiin.trim()
        ? `EIIN ${schoolInfo.eiin.trim()}`
        : "EIIN not set",
      onClick: () => setActiveTab("school"),
      active: activeTab === "school",
    },
    {
      id: "academic",
      label: "Marking rules",
      value: boardEvalMode === "board_standard" ? "Dakhil board" : "Normal",
      badge:
        boardEvalMode === "board_standard"
          ? { text: `${boardClasses.length} classes`, tone: "accent" }
          : { text: "Independent", tone: "neutral" },
      primaryFact: detailedMarks
        ? "Detailed marks (MCQ/CQ/Prac)"
        : "Simple total marks",
      secondaryFact: promotionCheckEnabled
        ? "Promotion pre-check on"
        : "Promotion pre-check off",
      onClick: () => setActiveTab("academic"),
      active: activeTab === "academic",
    },
    {
      id: "exam_rates",
      label: "Exam duty rate",
      prefix: "BDT",
      value: Math.max(
        0,
        Number.parseFloat(examDutyRate) || 0
      ).toLocaleString("en-US"),
      badge: {
        text: `${guestInvigilators.length} ${
          guestInvigilators.length === 1 ? "guest" : "guests"
        }`,
        tone: "neutral",
      },
      primaryFact: includeOralInBill
        ? `Oral subjects included (${oralSubjectNames.length})`
        : "Oral subjects excluded",
      secondaryFact: `${classes.length} class rate rows`,
      onClick: () => setActiveTab("exam_rates"),
      active: activeTab === "exam_rates",
    },
    {
      id: "security",
      label: "Access policies",
      value: CANONICAL_PERMISSION_MATRIX.length,
      unit: "modules",
      badge: { text: "RBAC active", tone: "success" },
      primaryFact: `${Object.keys(ROLE_LABELS_EN).length} staff roles enforced`,
      secondaryFact:
        role === "super_admin"
          ? "User & theme controls enabled"
          : "Read-only permissions view",
      onClick: () => setActiveTab("security"),
      active: activeTab === "security",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Canonical Editorial Masthead */}
      <PageHeader
        icon={Settings}
        title={ROUTE_TERMINOLOGY["/settings"].title}
        badge={
          dbConnected === false ? (
            <Badge variant="destructive" withIcon>
              Unavailable
            </Badge>
          ) : undefined
        }
        meta={
          <>
            <span>{institutionDisplayName}</span>
            <span aria-hidden="true" className="text-text-muted">
              &bull;
            </span>
            <span>Academic session {activeSession}</span>
            {role && (
              <>
                <span aria-hidden="true" className="text-text-muted">
                  &bull;
                </span>
                <span>{ROLE_LABELS_EN[role]}</span>
              </>
            )}
          </>
        }
        actionsClassName="w-full sm:w-auto"
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => {
                if (hasAnyUnsavedChanges) {
                  setReloadConfirmOpen(true);
                } else {
                  void loadSettingsData();
                  setHomepageReloadSignal((n) => n + 1);
                }
              }}
              disabled={retryingSettings}
              aria-label="Reload settings"
              title="Reload settings"
              className={SURFACE_MASTHEAD_ICON}
            >
              <RotateCw
                className={cn(
                  "size-4",
                  retryingSettings
                    ? "animate-spin text-primary"
                    : "text-text-secondary"
                )}
              />
            </Button>

            {role === "super_admin" ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className={cn(
                  SURFACE_MASTHEAD_OUTLINE,
                  "flex-1 sm:flex-none justify-center"
                )}
              >
                <Link href="/settings/users">
                  <span>Manage users</span>
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            ) : (
              <Button
                asChild
                variant="outline"
                size="sm"
                className={cn(
                  SURFACE_MASTHEAD_OUTLINE,
                  "flex-1 sm:flex-none justify-center"
                )}
              >
                <Link href="/settings/permissions">
                  <span>Permissions matrix</span>
                  <ArrowUpRight className="size-4" />
                </Link>
              </Button>
            )}
          </>
        }
      />

      {/* Connection Warning Banner */}
      {dbConnected === false && (
        <div
          role="alert"
          className={cn(
            SURFACE_ALERT_DANGER,
            "p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          )}
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="size-5 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-[14px] font-semibold">
                Unable to load settings
              </p>
              <p className="text-[13.5px] opacity-90">
                Institution settings could not be retrieved right now. Check your connection and try reloading.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={retryingSettings}
            onClick={() => void loadSettingsData()}
            className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card text-foreground gap-1.5 shrink-0"
          >
            <RotateCcw
              className={cn(
                "size-4",
                retryingSettings && "animate-spin"
              )}
            />
            {retryingSettings ? "Retrying..." : "Retry"}
          </Button>
        </div>
      )}

      {/* Promotion Year Reminder Banner */}
      {shouldShowPromotionReminder && (
        <div
          className={cn(
            SURFACE_ALERT_WARNING,
            "p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3"
          )}
        >
          <div className="flex items-start gap-3">
            <Bell className="size-5 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-[14px] font-semibold">
                New calendar year ({promotionCurrentYear}) active
              </p>
              <p className="text-[13.5px] opacity-90 tabular-nums">
                The active academic session is currently set to{" "}
                <strong className="font-semibold">{activeSession}</strong>.
                Run yearly student promotion when ready.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full md:w-auto shrink-0">
            <Button
              asChild
              size="sm"
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg font-semibold"
            >
              <Link href="/promotion">Promote students</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={dismissReminder}
              className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card text-foreground"
            >
              Dismiss
            </Button>
          </div>
        </div>
      )}

      {initialLoading ? (
        <SettingsWorkspaceSkeleton />
      ) : (
        <>
          {/* Live Configuration Summary Strip */}
          <KpiStrip
            columns={4}
            ariaLabel="Settings summary"
            items={kpiItems}
          />

          {/* Two-Column Settings Workspace */}
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as SettingsTabId)}
            className="grid grid-cols-1 lg:grid-cols-[232px_minmax(0,1fr)] gap-6 items-start"
          >
            {/* Left Settings Navigation Rail */}
            <aside className="lg:sticky lg:top-20 space-y-4 min-w-0">
              <TabsList
                indicatorVariant="none"
                aria-label="Settings sections"
                className="flex flex-row lg:flex-col h-auto w-full items-stretch justify-start gap-1 overflow-x-auto no-scrollbar snap-x snap-mandatory lg:snap-none rounded-2xl border border-border bg-card p-1.5 shadow-[var(--shadow-card)]"
              >
                <TabsTrigger
                  value="school"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <Building2 className="size-4 shrink-0" />
                  <span>School profile</span>
                  {isSchoolInfoDirty && (
                    <span
                      aria-label="Unsaved changes"
                      className="size-2 rounded-full bg-primary ml-auto shrink-0"
                    />
                  )}
                </TabsTrigger>

                <TabsTrigger
                  value="homepage"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <Globe className="size-4 shrink-0" />
                  <span>Homepage</span>
                  {isHomepageDirty && (
                    <span
                      aria-label="Unsaved changes"
                      className="size-2 rounded-full bg-primary ml-auto shrink-0"
                    />
                  )}
                </TabsTrigger>

                <TabsTrigger
                  value="academic"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <SlidersHorizontal className="size-4 shrink-0" />
                  <span>Academic &amp; rules</span>
                  {isBoardDirty && (
                    <span
                      aria-label="Unsaved changes"
                      className="size-2 rounded-full bg-primary ml-auto shrink-0"
                    />
                  )}
                </TabsTrigger>

                <TabsTrigger
                  value="exam_rates"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <Coins className="size-4 shrink-0" />
                  <span>Exam rates &amp; duties</span>
                  {(isDutyDirty || isClassRatesDirty) && (
                    <span
                      aria-label="Unsaved changes"
                      className="size-2 rounded-full bg-primary ml-auto shrink-0"
                    />
                  )}
                </TabsTrigger>

                <TabsTrigger
                  value="integrations"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <FileSpreadsheet className="size-4 shrink-0" />
                  <span>Google Sheets</span>
                </TabsTrigger>

                {role === "super_admin" && (
                  <TabsTrigger value="appearance"
                    className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                  >
                    <Palette className="size-4 shrink-0" />
                    <span>Appearance</span>
                  </TabsTrigger>
                )}

                <TabsTrigger
                  value="security"
                  className="snap-start justify-start h-11 lg:h-10 px-3 rounded-xl text-[13.5px] font-medium text-text-secondary hover:text-[var(--link)] hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] data-[state=active]:bg-[var(--primary-tint)] data-[state=active]:text-[var(--accent-foreground)] data-[state=active]:font-semibold lg:[&>span]:w-full"
                >
                  <Shield className="size-4 shrink-0" />
                  <span>Access &amp; security</span>
                </TabsTrigger>
              </TabsList>

              {/* Desktop Related Pages Card */}
              <div className={cn(SURFACE_CARD, "hidden lg:block p-3 space-y-1")}>
                <p className="px-2.5 py-1 text-[13px] font-semibold text-text-muted">
                  Related pages
                </p>
                {role === "super_admin" && (
                  <Link
                    href="/settings/users"
                    className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-foreground hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] hover:text-[var(--link)] transition-colors"
                  >
                    <span>User management</span>
                    <ArrowUpRight className="size-3.5 text-text-muted" />
                  </Link>
                )}
                <Link
                  href="/settings/permissions"
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-foreground hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] hover:text-[var(--link)] transition-colors"
                >
                  <span>Permissions matrix</span>
                  <ArrowUpRight className="size-3.5 text-text-muted" />
                </Link>
                <Link
                  href="/promotion"
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-foreground hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)] hover:text-[var(--link)] transition-colors"
                >
                  <span>Student promotion</span>
                  <ArrowUpRight className="size-3.5 text-text-muted" />
                </Link>
              </div>
            </aside>

            {/* Right Tab Panels */}
            <div className="min-w-0">
              {/* TAB 1: SCHOOL PROFILE */}
              <TabsContent value="school">
                <SchoolProfileTab
                  schoolInfo={schoolInfo}
                  onChange={setSchoolInfo}
                  logoImgError={logoImgError}
                  onLogoImgErrorChange={setLogoImgError}
                  hasDummyPhone={hasDummyPhone}
                  isDirty={isSchoolInfoDirty}
                  hasSavedSnapshot={Boolean(savedSchoolSnapshot)}
                  saving={savingSchoolInfo}
                  dbConnected={dbConnected}
                  onSave={() => void handleSaveSchoolInfo()}
                  onDiscard={handleDiscardSchoolInfo}
                />
              </TabsContent>

              {/* TAB 1B: PUBLIC HOMEPAGE CONTENT */}
              <TabsContent value="homepage">
                <HomepageContentTab
                  onOpenSchoolProfile={() => setActiveTab("school")}
                  onDirtyChange={setIsHomepageDirty}
                  reloadSignal={homepageReloadSignal}
                />
              </TabsContent>

              {/* TAB 2: ACADEMIC & RULES */}
              <TabsContent value="academic" className="space-y-6">
                {/* Card 1: Tabulation and promotion rules */}
                <section className={SURFACE_CARD}>
                  <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border">
                    <h2 className={SURFACE_SECTION_TITLE}>
                      Tabulation and promotion rules
                    </h2>
                    <p className="text-[13.5px] text-text-secondary mt-1">
                      Control marks entry structure, promotion pre-checks, and automatic gender section splitting.
                    </p>
                  </div>

                  <div className="divide-y divide-border">
                    {/* Detailed Marks Entry */}
                    <div className="px-5 sm:px-6 py-5 flex items-start justify-between gap-4">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <Label
                            htmlFor="detailed-marks-switch"
                            className="text-[14px] font-semibold text-foreground cursor-pointer"
                          >
                            Detailed marks entry
                          </Label>
                          <Badge
                            variant={detailedMarks ? "default" : "neutral"}
                          >
                            {detailedMarks ? "Enabled" : "Simple total"}
                          </Badge>
                        </div>
                        <p className="text-[13.5px] text-text-secondary leading-relaxed">
                          Turn on to enter MCQ, Written, Practical, and Viva separately. Turn off to enter one total mark.
                        </p>
                      </div>
                      <Switch
                        id="detailed-marks-switch"
                        className="shrink-0"
                        aria-label="Detailed marks entry"
                        checked={detailedMarks}
                        disabled={savingPrefs}
                        onCheckedChange={async (checked) => {
                          const prevValue = detailedMarks;
                          setDetailedMarks(checked);
                          setSavingPrefs(true);
                          try {
                            if (schoolInfo.id) {
                              const { error } = await supabase
                                .from("school_info")
                                .update({ detailed_marks: checked })
                                .eq("id", schoolInfo.id);
                              if (error) throw error;
                            } else {
                              const { data, error } = await supabase
                                .from("school_info")
                                .insert({ detailed_marks: checked })
                                .select()
                                .single();
                              if (error) throw error;
                              if (data) syncCreatedSchoolId(data.id);
                            }
                            invalidateMasterCache("schoolInfo");
                            toast.success(
                              checked
                                ? "Detailed marks entry mode enabled"
                                : "Simple total marks mode enabled"
                            );
                          } catch (err) {
                            setDetailedMarks(prevValue);
                            console.error(
                              "Failed to save detailed marks preference:",
                              err
                            );
                            toast.error("Failed to save preference");
                          } finally {
                            setSavingPrefs(false);
                          }
                        }}
                      />
                    </div>

                    {/* Promotion Eligibility Validation */}
                    <div className="px-5 sm:px-6 py-5 flex items-start justify-between gap-4">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <Label
                            htmlFor="promotion-check-switch"
                            className="text-[14px] font-semibold text-foreground cursor-pointer"
                          >
                            Check before promotion
                          </Label>
                          <Badge
                            variant={
                              promotionCheckEnabled ? "default" : "neutral"
                            }
                          >
                            {promotionCheckEnabled ? "Enabled" : "Bypassed"}
                          </Badge>
                        </div>
                        <p className="text-[13.5px] text-text-secondary leading-relaxed">
                          Requires validating passing grades, minimum required attendance, and examination results before executing batch student promotions.
                        </p>
                      </div>
                      <Switch
                        id="promotion-check-switch"
                        className="shrink-0"
                        aria-label="Check before promotion"
                        checked={promotionCheckEnabled}
                        onCheckedChange={(checked) => {
                          setPromotionCheckEnabled(checked);
                          localStorage.setItem(
                            "promotion_check_enabled",
                            JSON.stringify(checked)
                          );
                          toast.success(
                            checked
                              ? "Promotion check turned on"
                              : "Pre-check validation disabled"
                          );
                        }}
                      />
                    </div>

                    {/* Gender-Based Section Segregation */}
                    <div className="px-5 sm:px-6 py-5 space-y-3">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="space-y-1 max-w-xl">
                          <Label
                            htmlFor="gender-split-select"
                            className="text-[14px] font-semibold text-foreground"
                          >
                            Starting class for gender split
                          </Label>
                          <p className="text-[13.5px] text-text-secondary leading-relaxed">
                            Classes below this threshold remain co-educational. Classes from this grade upward automatically segregate into Male and Female sections during promotion.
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
                                const { error } = await supabase
                                  .from("school_info")
                                  .update({ gender_split_class_id: newVal })
                                  .eq("id", schoolInfo.id);
                                if (error) throw error;
                              } else {
                                const { data, error } = await supabase
                                  .from("school_info")
                                  .insert({ gender_split_class_id: newVal })
                                  .select()
                                  .single();
                                if (error) throw error;
                                if (data) syncCreatedSchoolId(data.id);
                              }
                              invalidateMasterCache("schoolInfo");
                              toast.success(
                                newVal
                                  ? `Gender-based splitting starts from ${
                                      classes.find((c) => c.id === newVal)
                                        ?.name || "selected class"
                                    }`
                                  : "Gender-based splitting disabled"
                              );
                            } catch (err) {
                              setGenderSplitClassId(prevClassId);
                              setGenderSplitInferred(prevInferred);
                              console.error(
                                "Failed to save gender split preference:",
                                err
                              );
                              toast.error("Failed to save preference");
                            } finally {
                              setSavingPrefs(false);
                            }
                          }}
                        >
                          <SelectTrigger
                            id="gender-split-select"
                            className="w-full md:w-60 h-11 sm:h-10 rounded-lg border-border-strong bg-card font-medium text-foreground"
                          >
                            <SelectValue placeholder="Disabled (All Co-ed)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="_none">
                              Disabled (All Co-ed)
                            </SelectItem>
                            {classes.map((c) => (
                              <SelectItem key={c.id} value={c.id}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {detectedSegregatedClasses.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-[13px] text-text-secondary">
                          <span>
                            Active Boys/Girls sections detected in:{" "}
                            <strong className="text-foreground">
                              {detectedSegregatedClasses
                                .map((c) => c.name)
                                .join(", ")}
                            </strong>
                            {genderSplitInferred &&
                              " (synced from Classes — confirm to persist threshold)."}
                          </span>
                          {genderSplitInferred && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={savingPrefs || !schoolInfo.id}
                              className="h-11 sm:h-9 w-full sm:w-auto justify-center px-3 rounded-lg border-border-strong bg-card"
                              onClick={async () => {
                                const firstId =
                                  detectedSegregatedClasses[0]?.id;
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
                                  toast.success(
                                    `Saved starting class: ${detectedSegregatedClasses[0].name}`
                                  );
                                } catch {
                                  toast.error("Failed to save starting class");
                                } finally {
                                  setSavingPrefs(false);
                                }
                              }}
                            >
                              {savingPrefs ? "Saving..." : "Confirm and save"}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Card 2: Exam marking rules */}
                <section className={SURFACE_CARD}>
                  <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-border flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className={SURFACE_SECTION_TITLE}>
                        Exam marking rules
                      </h2>
                      <p className="text-[13.5px] text-text-secondary mt-1">
                        Choose separate paper grading or Dakhil board paired-paper grading.
                      </p>
                    </div>
                    <Badge
                      variant={
                        boardEvalMode === "board_standard"
                          ? "default"
                          : "neutral"
                      }
                    >
                      {boardEvalMode === "board_standard"
                        ? "Board standard (Dakhil)"
                        : "Normal system"}
                    </Badge>
                  </div>

                  <div className="p-5 sm:p-6 space-y-6">
                    {/* Evaluation Mode Cards */}
                    <div
                      className="grid grid-cols-1 md:grid-cols-2 gap-4"
                      role="radiogroup"
                      aria-label="Marking mode"
                    >
                      <button
                        ref={(el) => {
                          evalModeRadioRefs.current[0] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={boardEvalMode === "normal"}
                        tabIndex={boardEvalMode === "normal" ? 0 : -1}
                        onClick={() => setBoardEvalMode("normal")}
                        onKeyDown={(e) =>
                          handleRadioGroupKeyDown(
                            e,
                            ["normal", "board_standard"],
                            0,
                            setBoardEvalMode,
                            evalModeRadioRefs
                          )
                        }
                        className={cn(
                          "text-left p-4 rounded-xl border cursor-pointer transition-colors flex flex-col justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          boardEvalMode === "normal"
                            ? "border-primary ring-2 ring-primary/20"
                            : "border-border-strong hover:border-primary/60 hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "size-9 rounded-lg flex items-center justify-center shrink-0",
                                boardEvalMode === "normal"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-[var(--accent)] text-[var(--accent-foreground)]"
                              )}
                            >
                              <SlidersHorizontal className="size-4" />
                            </span>
                            <div>
                              <h3 className="text-[14.5px] font-semibold text-foreground">
                                Normal system
                              </h3>
                              <p className="text-[13px] text-text-muted">
                                Independent paper grading
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "size-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                              boardEvalMode === "normal"
                                ? "bg-primary border-primary text-primary-foreground"
                                : "border-border-strong bg-background"
                            )}
                          >
                            {boardEvalMode === "normal" && (
                              <Check className="size-3" aria-hidden="true" />
                            )}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-text-secondary leading-relaxed">
                          Every individual paper is graded separately. Students pass each paper independently and each paper counts as its own unit in GPA.
                        </p>
                      </button>

                      <button
                        ref={(el) => {
                          evalModeRadioRefs.current[1] = el;
                        }}
                        type="button"
                        role="radio"
                        aria-checked={boardEvalMode === "board_standard"}
                        tabIndex={boardEvalMode === "board_standard" ? 0 : -1}
                        onClick={() => setBoardEvalMode("board_standard")}
                        onKeyDown={(e) =>
                          handleRadioGroupKeyDown(
                            e,
                            ["normal", "board_standard"],
                            1,
                            setBoardEvalMode,
                            evalModeRadioRefs
                          )
                        }
                        className={cn(
                          "text-left p-4 rounded-xl border cursor-pointer transition-colors flex flex-col justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          boardEvalMode === "board_standard"
                            ? "border-primary ring-2 ring-primary/20"
                            : "border-border-strong hover:border-primary/60 hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "size-9 rounded-lg flex items-center justify-center shrink-0",
                                boardEvalMode === "board_standard"
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-[var(--accent)] text-[var(--accent-foreground)]"
                              )}
                            >
                              <GraduationCap className="size-4" />
                            </span>
                            <div>
                              <h3 className="text-[14.5px] font-semibold text-foreground">
                                Board standard system
                              </h3>
                              <p className="text-[13px] text-text-muted">
                                Official SSC and Dakhil regulations
                              </p>
                            </div>
                          </div>
                          <span
                            className={cn(
                              "size-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                              boardEvalMode === "board_standard"
                                ? "bg-primary border-primary text-primary-foreground"
                                : "border-border-strong bg-background"
                            )}
                          >
                            {boardEvalMode === "board_standard" && (
                              <Check className="size-3" aria-hidden="true" />
                            )}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-text-secondary leading-relaxed">
                          1st and 2nd papers combine out of 200 (pass mark 66) as 1 GPA subject, and CQ, MCQ, and Practical must each pass separately at 33%.
                        </p>
                      </button>
                    </div>

                    {/* Board Standard Detailed Options */}
                    {boardEvalMode === "board_standard" && (
                      <div className="space-y-6 pt-5 border-t border-border">
                        {!detailedMarks && (
                          <div
                            role="status"
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-[13.5px] text-[var(--warning-text)]"
                          >
                            <span>
                              <strong>Detailed marks entry is off.</strong> Turn it on above to enter CQ, MCQ, and Practical separately and enforce separate component passing under Board Standard rules.
                            </span>
                          </div>
                        )}
                        {/* Applicable Classes */}
                        <div className="space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <span className="text-[13.5px] font-semibold text-foreground">
                              Applicable classes
                            </span>
                            <span className="text-[13px] text-text-muted">
                              Selected classes follow Dakhil board standards
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {classes.map((cls) => {
                              const isSelected = boardClasses.includes(cls.name);
                              return (
                                <button
                                  key={cls.id}
                                  type="button"
                                  aria-pressed={isSelected}
                                  onClick={() => {
                                    if (isSelected) {
                                      setBoardClasses(
                                        boardClasses.filter(
                                          (c) => c !== cls.name
                                        )
                                      );
                                    } else {
                                      setBoardClasses([
                                        ...boardClasses,
                                        cls.name,
                                      ]);
                                    }
                                  }}
                                  className={cn(
                                    "inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13.5px] font-medium transition-colors cursor-pointer",
                                    isSelected
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-card text-foreground border-border-strong hover:border-primary hover:bg-[var(--primary-pale)] dark:hover:bg-[var(--accent)]"
                                  )}
                                >
                                  {isSelected && (
                                    <Check
                                      className="size-3.5 shrink-0"
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>{cls.name}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Examination Scope */}
                        <div className="space-y-3">
                          <span className="block text-[13.5px] font-semibold text-foreground">
                            Examination scope
                          </span>
                          <div
                            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                            role="radiogroup"
                            aria-label="Examination scope"
                          >
                            <button
                              ref={(el) => {
                                examScopeRadioRefs.current[0] = el;
                              }}
                              type="button"
                              role="radio"
                              aria-checked={boardExamScope === "all"}
                              tabIndex={boardExamScope === "all" ? 0 : -1}
                              onClick={() => setBoardExamScope("all")}
                              onKeyDown={(e) =>
                                handleRadioGroupKeyDown(
                                  e,
                                  ["all", "specific"],
                                  0,
                                  setBoardExamScope,
                                  examScopeRadioRefs
                                )
                              }
                              className={cn(
                                "text-left p-3.5 rounded-xl border cursor-pointer transition-colors flex items-start justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                boardExamScope === "all"
                                  ? "border-primary ring-2 ring-primary/20"
                                  : "border-border-strong hover:border-primary/60 hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                              )}
                            >
                              <div className="space-y-0.5">
                                <h3 className="text-[14px] font-semibold text-foreground">
                                  All examinations
                                </h3>
                                <p className="text-[13px] text-text-secondary">
                                  Apply board standard rules across all exam terms for the selected classes.
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "size-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                  boardExamScope === "all"
                                    ? "bg-primary border-primary text-primary-foreground"
                                    : "border-border-strong bg-background"
                                )}
                              >
                                {boardExamScope === "all" && (
                                  <Check className="size-3" aria-hidden="true" />
                                )}
                              </span>
                            </button>

                            <button
                              ref={(el) => {
                                examScopeRadioRefs.current[1] = el;
                              }}
                              type="button"
                              role="radio"
                              aria-checked={boardExamScope === "specific"}
                              tabIndex={boardExamScope === "specific" ? 0 : -1}
                              onClick={() => setBoardExamScope("specific")}
                              onKeyDown={(e) =>
                                handleRadioGroupKeyDown(
                                  e,
                                  ["all", "specific"],
                                  1,
                                  setBoardExamScope,
                                  examScopeRadioRefs
                                )
                              }
                              className={cn(
                                "text-left p-3.5 rounded-xl border cursor-pointer transition-colors flex items-start justify-between gap-3 bg-card outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                boardExamScope === "specific"
                                  ? "border-primary ring-2 ring-primary/20"
                                  : "border-border-strong hover:border-primary/60 hover:bg-[var(--primary-pale)]/40 dark:hover:bg-[var(--accent)]/40"
                              )}
                            >
                              <div className="space-y-0.5">
                                <h3 className="text-[14px] font-semibold text-foreground">
                                  Specific examinations only
                                </h3>
                                <p className="text-[13px] text-text-secondary">
                                  Pick exams like Pre-Test, Test, or Annual.
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "size-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                  boardExamScope === "specific"
                                    ? "bg-primary border-primary text-primary-foreground"
                                    : "border-border-strong bg-background"
                                )}
                              >
                                {boardExamScope === "specific" && (
                                  <Check className="size-3" aria-hidden="true" />
                                )}
                              </span>
                            </button>
                          </div>

                          {/* Target Examination Checkboxes */}
                          {boardExamScope === "specific" && (
                            <div className="rounded-xl border border-border bg-background p-4 space-y-3">
                              <span className="block text-[13px] font-semibold text-foreground">
                                Target examinations
                              </span>
                              {examsList.length === 0 ? (
                                <p className="text-[13px] text-text-muted">
                                  No examination terms found.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                                  {examsList.map((ex) => {
                                    const isChecked = boardExamIds.includes(
                                      ex.id
                                    );
                                    const checkboxId = `board-exam-${ex.id}`;
                                    return (
                                      <label
                                        key={ex.id}
                                        htmlFor={checkboxId}
                                        className={cn(
                                          "flex items-center gap-2.5 min-h-11 sm:min-h-10 px-3 py-2 rounded-lg border text-[13.5px] cursor-pointer transition-colors",
                                          isChecked
                                            ? "bg-card border-primary font-semibold text-foreground"
                                            : "bg-card border-border-strong text-text-secondary hover:text-foreground"
                                        )}
                                      >
                                        <Checkbox
                                          id={checkboxId}
                                          checked={isChecked}
                                          onCheckedChange={(checked) => {
                                            if (checked === true) {
                                              setBoardExamIds((prev) =>
                                                prev.includes(ex.id)
                                                  ? prev
                                                  : [...prev, ex.id]
                                              );
                                            } else {
                                              setBoardExamIds((prev) =>
                                                prev.filter(
                                                  (id) => id !== ex.id
                                                )
                                              );
                                            }
                                          }}
                                        />
                                        <span className="truncate">
                                          {ex.name.replace(
                                            /\bSEMESTER\b/g,
                                            "Semester"
                                          )}
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Paired Subjects Rules */}
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <span className="text-[13.5px] font-semibold text-foreground">
                              Paired subject rules
                            </span>
                            <span className="text-[13px] text-text-muted">
                              Toggle combined 1st and 2nd paper pairing
                            </span>
                          </div>

                          <div className="rounded-xl border border-border divide-y divide-border overflow-hidden">
                            {boardSubjectPairs.map((pair, index) => (
                              <div
                                key={pair.name}
                                className="px-4 py-3.5 bg-card flex items-start sm:items-center justify-between gap-4"
                              >
                                <div className="space-y-0.5 min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-[14px] font-semibold text-foreground">
                                      {pair.name}
                                    </h3>
                                    <Badge
                                      variant="neutral"
                                      className="tabular-nums"
                                    >
                                      {pair.fullMarks} marks · Pass{" "}
                                      {pair.passMarks}
                                    </Badge>
                                  </div>
                                  <p className="text-[13px] text-text-secondary">
                                    {pair.paper1} + {pair.paper2}
                                  </p>
                                </div>
                                <Switch
                                  className="shrink-0"
                                  aria-label={`Enable ${pair.name} pairing`}
                                  checked={pair.enabled !== false}
                                  onCheckedChange={(checked) => {
                                    const updated = [...boardSubjectPairs];
                                    updated[index] = {
                                      ...updated[index],
                                      enabled: checked,
                                    };
                                    setBoardSubjectPairs(updated);
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Evaluation Policy Footer Bar */}
                  <div className="px-5 sm:px-6 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-[13.5px]">
                      {isBoardDirty ? (
                        <>
                          <span className="size-2 rounded-full bg-primary shrink-0" />
                          <span className="font-medium text-foreground">
                            Unsaved changes in marking rules
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2
                            className="size-4 text-[var(--success)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="text-text-secondary">
                            Marking rules saved
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
                      {isBoardDirty && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleDiscardBoardSettings}
                          disabled={savingBoardSettings}
                          className="h-11 sm:h-10 w-full sm:w-auto justify-center px-4 rounded-lg border-border-strong bg-card gap-1.5"
                        >
                          <RotateCcw className="size-4" />
                          Discard
                        </Button>
                      )}
                      <Button
                        type="button"
                        onClick={() => void handleSaveBoardSettings()}
                        disabled={!isBoardDirty || savingBoardSettings}
                        className="h-11 sm:h-10 w-full sm:w-auto justify-center px-5 rounded-lg gap-1.5 font-semibold"
                      >
                        <Save className="size-4" />
                        {savingBoardSettings
                          ? "Saving..."
                          : "Save marking rules"}
                      </Button>
                    </div>
                  </div>
                </section>
              </TabsContent>

              {/* TAB 3: EXAM RATES & DUTIES */}
              <TabsContent value="exam_rates">
                <ExamRemunerationTab
                  examDutyRate={examDutyRate}
                  onExamDutyRateChange={setExamDutyRate}
                  guestInvigilators={guestInvigilators}
                  onAddGuestInvigilator={handleAddGuestInvigilator}
                  onRemoveGuestInvigilator={handleRemoveGuestInvigilator}
                  onUpdateGuestDuties={handleUpdateGuestDuties}
                  isDutyDirty={isDutyDirty}
                  savingDutyRate={savingDutyRate}
                  onSaveDutyRate={() => void handleSaveExamDutyRate()}
                  onDiscardDuty={handleDiscardDuty}
                  classes={classes}
                  classRates={classRates}
                  classRecheckRates={classRecheckRates}
                  onClassRateChange={(classId, value) =>
                    setClassRates((prev) => ({ ...prev, [classId]: value }))
                  }
                  onClassRecheckRateChange={(classId, value) =>
                    setClassRecheckRates((prev) => ({
                      ...prev,
                      [classId]: value,
                    }))
                  }
                  onApplyBatchMainRate={handleApplyBatchMainRate}
                  onApplyBatchRecheckRate={handleApplyBatchRecheckRate}
                  isClassRatesDirty={isClassRatesDirty}
                  savingClassRates={savingClassRates}
                  onSaveClassRates={() => void handleSaveClassRates()}
                  onDiscardClassRates={handleDiscardClassRates}
                  includeOralInBill={includeOralInBill}
                  onToggleOralInBill={(checked) =>
                    void handleToggleOralInBill(checked)
                  }
                  oralSubjectNames={oralSubjectNames}
                  allUniqueSubjectNames={allUniqueSubjectNames}
                  onToggleOralSubject={(subjectName) =>
                    void handleToggleOralSubject(subjectName)
                  }
                  onAutoDetectOralSubjects={() =>
                    void handleAutoDetectOralSubjects()
                  }
                  onClearOralSubjects={() => void handleClearOralSubjects()}
                />
              </TabsContent>

              {/* TAB 4: GOOGLE SHEETS ATTENDANCE IMPORT */}
              <TabsContent value="integrations">
                <AttendanceImportSettingsTab />
              </TabsContent>

              {/* TAB 5: APPEARANCE (SUPER ADMIN ONLY) */}
              {role === "super_admin" && (
                <TabsContent value="appearance">
                  <AppearanceSettingsTab
                    schoolName={schoolInfo.name}
                    academicYear={schoolInfo.current_academic_year}
                  />
                </TabsContent>
              )}

              {/* TAB 6: ACCESS & SECURITY */}
              <TabsContent value="security">
                <AccessSecurityTab role={role} />
              </TabsContent>
            </div>
          </Tabs>
        </>
      )}

      <ConfirmDialog
        open={reloadConfirmOpen}
        onOpenChange={setReloadConfirmOpen}
        title="Discard unsaved changes and reload?"
        description="You have unsaved edits in your settings. Reloading from the server will discard those pending changes."
        confirmLabel="Discard and reload"
        variant="destructive"
        onConfirm={() => {
          setReloadConfirmOpen(false);
          void loadSettingsData();
          setHomepageReloadSignal((n) => n + 1);
        }}
      />
    </div>
  );
}

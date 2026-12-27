import type { PostgrestError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import {
    CLASS_COLUMNS,
    EXAM_COLUMNS,
    EXAM_SUBJECT_CONFIG_COLUMNS,
    EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS,
    GRADING_RULE_COLUMNS,
    SCHOOL_INFO_COLUMNS,
    SECTION_COLUMNS,
    SUBJECT_COLUMNS,
} from "@/lib/supabase/select-columns";
import type { Class, Section, Subject, Exam, GradingRule, SchoolInfo, ExamSubjectConfig } from "@/lib/database.types";
import { ALL_DEFAULT_GRADING } from "@/lib/constants/exam-defaults";

const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

interface CacheStore {
    classes: { data: Class[]; timestamp: number } | null;
    sections: { data: Section[]; timestamp: number } | null;
    subjects: { data: Subject[]; timestamp: number } | null;
    exams: { data: Exam[]; timestamp: number } | null;
    schoolInfo: { data: SchoolInfo | null; timestamp: number } | null;
    accountantName: { data: string | null; timestamp: number } | null;
    gradingRules: { data: GradingRule[]; timestamp: number } | null;
    examConfigs: { data: ExamSubjectConfig[]; timestamp: number } | null;
}

const memoryCache: CacheStore = {
    classes: null,
    sections: null,
    subjects: null,
    exams: null,
    schoolInfo: null,
    accountantName: null,
    gradingRules: null,
    examConfigs: null,
};

const inFlight: Partial<Record<keyof CacheStore, Promise<unknown>>> = {};

function isFresh<T>(item: { data: T; timestamp: number } | null): boolean {
    return !!item && (Date.now() - item.timestamp) < CACHE_TTL;
}

function dedupeFetch<K extends keyof CacheStore>(
    key: K,
    fetcher: () => Promise<NonNullable<CacheStore[K]>["data"]>
): Promise<NonNullable<CacheStore[K]>["data"]> {
    getBroadcastChannel();
    const existing = inFlight[key];
    if (existing) {
        return existing as Promise<NonNullable<CacheStore[K]>["data"]>;
    }

    const promise = fetcher().finally(() => {
        delete inFlight[key];
    });
    inFlight[key] = promise;
    return promise;
}

export async function getCachedClasses(): Promise<Class[]> {
    if (isFresh(memoryCache.classes)) {
        return memoryCache.classes!.data;
    }
    return dedupeFetch("classes", async () => {
        const supabase = createClient();
        const { data, error } = await supabase.from("classes").select(CLASS_COLUMNS).order("numeric_value");
        if (error || !data) {
            console.warn("[MasterCache] classes fetch failed:", error?.message);
            return memoryCache.classes?.data ?? [];
        }
        memoryCache.classes = { data, timestamp: Date.now() };
        return data;
    });
}

export async function getCachedSections(classId?: string): Promise<Section[]> {
    if (!isFresh(memoryCache.sections)) {
        await dedupeFetch("sections", async () => {
            const supabase = createClient();
            const { data, error } = await supabase.from("sections").select(SECTION_COLUMNS).order("name");
            if (!error && data) {
                memoryCache.sections = { data, timestamp: Date.now() };
                return data;
            }
            console.warn("[MasterCache] sections fetch failed:", error?.message);
            return memoryCache.sections?.data ?? [];
        });
    }
    const allSections = memoryCache.sections?.data ?? [];
    if (classId) {
        return allSections.filter((s) => s.class_id === classId);
    }
    return allSections;
}

export async function getCachedSubjects(classId?: string): Promise<Subject[]> {
    if (!isFresh(memoryCache.subjects)) {
        await dedupeFetch("subjects", async () => {
            const supabase = createClient();
            const { data, error } = await fetchAllPages<Subject>((from, to) =>
                supabase
                    .from("subjects")
                    .select(SUBJECT_COLUMNS)
                    .order("name")
                    .order("id", { ascending: true })
                    .range(from, to) as unknown as PromiseLike<{
                        data: Subject[] | null;
                        error: PostgrestError | null;
                    }>
            );
            if (!error && data) {
                memoryCache.subjects = { data, timestamp: Date.now() };
                return data;
            }
            console.warn("[MasterCache] subjects fetch failed:", error?.message);
            return memoryCache.subjects?.data ?? [];
        });
    }
    const allSubjects = memoryCache.subjects?.data ?? [];
    if (classId) {
        return allSubjects.filter((s) => s.class_id === classId);
    }
    return allSubjects;
}

export async function getCachedExams(): Promise<Exam[]> {
    if (isFresh(memoryCache.exams)) {
        return memoryCache.exams!.data;
    }
    return dedupeFetch("exams", async () => {
        const supabase = createClient();
        const { data, error } = await supabase.from("exams").select(EXAM_COLUMNS).order("term").order("exam_type");
        if (error || !data) {
            console.warn("[MasterCache] exams fetch failed:", error?.message);
            return memoryCache.exams?.data ?? [];
        }
        memoryCache.exams = { data, timestamp: Date.now() };
        return data;
    });
}

export async function getCachedAccountantName(): Promise<string | null> {
    if (isFresh(memoryCache.accountantName)) {
        return memoryCache.accountantName!.data;
    }
    return dedupeFetch("accountantName", async () => {
        const supabase = createClient();
        try {
            const [staffRes, profileRes, teacherRes] = await Promise.all([
                supabase
                    .from("staffs")
                    .select("name, designation")
                    .ilike("designation", "%account%")
                    .order("created_at", { ascending: true })
                    .limit(1)
                    .maybeSingle(),
                supabase
                    .from("profiles")
                    .select("full_name")
                    .eq("role", "accountant")
                    .order("updated_at", { ascending: false })
                    .limit(1)
                    .maybeSingle(),
                supabase
                    .from("teachers")
                    .select("name, designation")
                    .ilike("designation", "%account%")
                    .order("created_at", { ascending: true })
                    .limit(1)
                    .maybeSingle(),
            ]);

            const resolved =
                staffRes.data?.name?.trim() ||
                profileRes.data?.full_name?.trim() ||
                teacherRes.data?.name?.trim() ||
                null;

            memoryCache.accountantName = { data: resolved, timestamp: Date.now() };
            return resolved;
        } catch (err) {
            console.warn("[MasterCache] accountant name lookup failed:", err);
            return memoryCache.accountantName?.data ?? null;
        }
    });
}

export async function getCachedSchoolInfo(): Promise<SchoolInfo | null> {
    if (isFresh(memoryCache.schoolInfo)) {
        return memoryCache.schoolInfo!.data;
    }
    return dedupeFetch("schoolInfo", async () => {
        const supabase = createClient();
        const { data, error } = await supabase.from("school_info").select(SCHOOL_INFO_COLUMNS).limit(1).maybeSingle();
        if (!error) {
            memoryCache.schoolInfo = { data: data ?? null, timestamp: Date.now() };
            return data ?? null;
        }
        // Fallback query if new columns (eiin, school_code, website, government_text) are not migrated yet
        const { data: legacyData, error: legacyError } = await supabase
            .from("school_info")
            .select("id,name,address,phone,email,logo_url,principal_name,established_year,current_academic_year,last_promotion_year,detailed_marks,gender_split_class_id,paper_checking_rate,exam_duty_rate,guest_invigilators,include_oral_in_bill,oral_subject_names,board_evaluation_mode,board_evaluation_classes,board_evaluation_exam_scope,board_evaluation_exam_ids,board_subject_pairs")
            .limit(1)
            .maybeSingle();
        if (!legacyError) {
            const normalized = (legacyData as unknown as SchoolInfo) ?? null;
            memoryCache.schoolInfo = { data: normalized, timestamp: Date.now() };
            return normalized;
        }
        console.warn("[MasterCache] school_info fetch failed:", error?.message || legacyError?.message);
        return memoryCache.schoolInfo?.data ?? null;
    });
}

export async function getCachedGradingRules(): Promise<GradingRule[]> {
    if (isFresh(memoryCache.gradingRules)) {
        return memoryCache.gradingRules!.data;
    }
    return dedupeFetch("gradingRules", async () => {
        const supabase = createClient();
        const { data, error } = await supabase.from("grading_rules").select(GRADING_RULE_COLUMNS).order("min_marks", { ascending: false });
        if (error || !data) {
            console.warn("[MasterCache] grading_rules fetch failed:", error?.message);
            return memoryCache.gradingRules?.data ?? (ALL_DEFAULT_GRADING as unknown as GradingRule[]);
        }
        const rawRules = data as GradingRule[];
        const ruleMap = new Map<string, GradingRule>();
        rawRules.forEach((rule) => {
            const key = `${rule.marks_category}_${rule.grade}`;
            if (!ruleMap.has(key)) ruleMap.set(key, rule);
        });
        const dedupedRules = Array.from(ruleMap.values());
        const result = dedupedRules.length > 0 ? dedupedRules : (ALL_DEFAULT_GRADING as unknown as GradingRule[]);
        memoryCache.gradingRules = { data: result, timestamp: Date.now() };
        return result;
    });
}

export async function getCachedExamConfigs(): Promise<ExamSubjectConfig[]> {
    if (isFresh(memoryCache.examConfigs)) {
        return memoryCache.examConfigs!.data;
    }
    return dedupeFetch("examConfigs", async () => {
        const supabase = createClient();
        const { data, error } = await fetchAllPages<ExamSubjectConfig>((from, to) =>
            supabase
                .from("exam_subject_config")
                .select(EXAM_SUBJECT_CONFIG_COLUMNS)
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                data: ExamSubjectConfig[] | null;
                error: PostgrestError | null;
            }>
        );
        if (!error && data) {
            memoryCache.examConfigs = { data, timestamp: Date.now() };
            return data;
        }
        // Fallback query if new breakdown columns (pass_marks, theory/mcq/practical) are not migrated yet
        const { data: legacyData, error: legacyError } = await fetchAllPages<ExamSubjectConfig>((from, to) =>
            supabase
                .from("exam_subject_config")
                .select(EXAM_SUBJECT_CONFIG_LEGACY_COLUMNS)
                .order("id", { ascending: true })
                .range(from, to) as unknown as PromiseLike<{
                data: ExamSubjectConfig[] | null;
                error: PostgrestError | null;
            }>
        );
        if (!legacyError && legacyData) {
            memoryCache.examConfigs = { data: legacyData, timestamp: Date.now() };
            return legacyData;
        }
        console.warn("[MasterCache] exam_subject_config fetch failed:", error?.message || legacyError?.message);
        return memoryCache.examConfigs?.data ?? [];
    });
}

const MASTER_CACHE_CHANNEL = "sm_erp_master_cache";
type CacheInvalidationListener = (key?: keyof CacheStore) => void;
const listeners = new Set<CacheInvalidationListener>();
let broadcastChannel: BroadcastChannel | null = null;

function clearLocalCacheKey(key?: keyof CacheStore) {
    if (key) {
        memoryCache[key] = null;
        delete inFlight[key];
    } else {
        (Object.keys(memoryCache) as Array<keyof CacheStore>).forEach((k) => {
            memoryCache[k] = null;
            delete inFlight[k];
        });
    }
    listeners.forEach((listener) => {
        try {
            listener(key);
        } catch (err) {
            console.warn("[MasterCache] listener error:", err);
        }
    });
}

function getBroadcastChannel(): BroadcastChannel | null {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
        return null;
    }
    if (!broadcastChannel) {
        try {
            broadcastChannel = new BroadcastChannel(MASTER_CACHE_CHANNEL);
            broadcastChannel.onmessage = (event: MessageEvent<{ key?: keyof CacheStore }>) => {
                clearLocalCacheKey(event.data?.key);
            };
        } catch {
            broadcastChannel = null;
        }
    }
    return broadcastChannel;
}

export function subscribeMasterCacheInvalidation(listener: CacheInvalidationListener): () => void {
    getBroadcastChannel();
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function invalidateMasterCache(key?: keyof CacheStore) {
    clearLocalCacheKey(key);
    const channel = getBroadcastChannel();
    if (channel) {
        try {
            channel.postMessage({ key });
        } catch (err) {
            console.warn("[MasterCache] broadcast postMessage failed:", err);
        }
    }
}

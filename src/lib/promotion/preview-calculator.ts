export interface PromotionTransitionRow {
    from_class: string;
    from_section: string;
    to_class: string;
    to_section?: string;
    to_section_boys?: string;
    to_section_girls?: string;
    gender_split: boolean;
    total_students: number;
    boys_count?: number;
    girls_count?: number;
    unset_count?: number;
    held_back_count?: number;
}

export interface PromotionExamineeStudent {
    id: string;
    name: string;
    roll: string;
    student_id: string | null;
    section_name: string;
}

export interface PromotionStudentLocation {
    from_class: string;
    from_section: string;
    gender: string | null;
}

export interface PromotionPreviewPayload {
    current_academic_year: string;
    next_academic_year: string;
    already_promoted: boolean;
    transitions: PromotionTransitionRow[];
    examinee_to_archive: PromotionExamineeStudent[];
    total_promote: number;
    total_new_examinee: number;
    total_archive: number;
    student_locations?: Record<string, PromotionStudentLocation>;
}

export interface AdjustedPromotionSummary {
    transitions: PromotionTransitionRow[];
    examineeToArchive: PromotionExamineeStudent[];
    promoted: number;
    newExaminee: number;
    toArchive: number;
    heldBack: number;
    totalStudents: number;
}

/**
 * Computes mutually-exclusive promotion summary counts and per-transition
 * counts after subtracting any students marked as Hold Back.
 */
export function computeAdjustedPromotionPreview(
    preview: PromotionPreviewPayload,
    holdbackIds: ReadonlySet<string>
): AdjustedPromotionSummary {
    const rawTransitions = preview.transitions || [];
    const rawExaminees = preview.examinee_to_archive || [];
    const locations = preview.student_locations || {};

    // Count held-back students per (from_class, from_section) bucket
    const holdbackByBucket = new Map<
        string,
        { total: number; boys: number; girls: number; unset: number }
    >();
    const examineeIdSet = new Set(rawExaminees.map((s) => s.id));
    let heldExamineeCount = 0;

    for (const id of holdbackIds) {
        if (examineeIdSet.has(id)) {
            heldExamineeCount += 1;
            continue;
        }
        const loc = locations[id];
        if (!loc) continue;
        const key = `${loc.from_class}::${loc.from_section}`;
        const bucket = holdbackByBucket.get(key) ?? { total: 0, boys: 0, girls: 0, unset: 0 };
        bucket.total += 1;
        if (loc.gender === "Male") bucket.boys += 1;
        else if (loc.gender === "Female") bucket.girls += 1;
        else bucket.unset += 1;
        holdbackByBucket.set(key, bucket);
    }

    let promoted = 0;
    let newExaminee = 0;
    let heldTransitionCount = 0;

    const transitions: PromotionTransitionRow[] = rawTransitions.map((t) => {
        const key = `${t.from_class}::${t.from_section}`;
        const held = holdbackByBucket.get(key);
        const heldCount = held ? Math.min(Number(t.total_students || 0), held.total) : 0;
        heldTransitionCount += heldCount;

        const adjustedTotal = Math.max(0, Number(t.total_students || 0) - heldCount);
        const isToExaminee = /examinee/i.test(t.to_class);
        if (isToExaminee) {
            newExaminee += adjustedTotal;
        } else {
            promoted += adjustedTotal;
        }

        if (!t.gender_split) {
            return {
                ...t,
                total_students: adjustedTotal,
                held_back_count: heldCount,
            };
        }

        return {
            ...t,
            total_students: adjustedTotal,
            boys_count: Math.max(0, Number(t.boys_count || 0) - (held?.boys ?? 0)),
            girls_count: Math.max(0, Number(t.girls_count || 0) - (held?.girls ?? 0)),
            unset_count: Math.max(0, Number(t.unset_count || 0) - (held?.unset ?? 0)),
            held_back_count: heldCount,
        };
    });

    // Fallback when student_locations is omitted (e.g., cached/legacy response):
    // still subtract unmatched holdbacks cleanly from promoted/newExaminee totals.
    const hasLocationMap = Object.keys(locations).length > 0;
    const unmatchedHoldbacks = hasLocationMap
        ? 0
        : Math.max(0, holdbackIds.size - heldExamineeCount);
    if (unmatchedHoldbacks > 0) {
        const deductPromoted = Math.min(promoted, unmatchedHoldbacks);
        promoted -= deductPromoted;
        const remaining = unmatchedHoldbacks - deductPromoted;
        newExaminee = Math.max(0, newExaminee - remaining);
        heldTransitionCount += unmatchedHoldbacks;
    }

    const examineeToArchive = rawExaminees.filter((s) => !holdbackIds.has(s.id));
    const toArchive = examineeToArchive.length;
    const heldBack = heldTransitionCount + heldExamineeCount;
    const totalStudents = promoted + newExaminee + toArchive + heldBack;

    return {
        transitions,
        examineeToArchive,
        promoted,
        newExaminee,
        toArchive,
        heldBack,
        totalStudents,
    };
}

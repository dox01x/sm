import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { resolveEffectiveExamComponents, roundToTwoDecimals } from "@/lib/academic-calculator";
import { formatZodError, marksBatchSchema } from "@/lib/schemas/api";

const STUDENT_VERIFY_BATCH_SIZE = 200;

interface SubjectRecord {
    class_id: string;
    full_marks: number;
    theory_marks: number;
    mcq_marks: number;
    practical_marks: number;
    has_theory: boolean;
    has_mcq: boolean;
    has_practical: boolean;
}

/**
 * POST /api/marks/batch
 *
 * Server-side validated batch upsert of student marks.
 * 1. Authenticates request using requireRole guard
 * 2. Validates request payload with Zod (`marksBatchSchema`)
 * 3. Fetches subject config + exam overrides to determine real max marks
 * 4. Verifies student ownership & class_teacher_assignments (fail-closed)
 * 5. Validates every entry against component flags & max values
 * 6. Performs a deduplicated single Supabase upsert with composite onConflict key
 */
export async function POST(req: NextRequest) {
    try {
        const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher"]);
        if (auth instanceof NextResponse) return auth;
        const { supabase, user, role } = auth;

        let rawBody: unknown;
        try {
            rawBody = await req.json();
        } catch {
            return NextResponse.json(
                { error: "Invalid JSON request body" },
                { status: 400 }
            );
        }

        const parsed = marksBatchSchema.safeParse(rawBody);
        if (!parsed.success) {
            return NextResponse.json(
                { error: formatZodError(parsed.error) },
                { status: 400 }
            );
        }

        const { subject_id, exam_id, academic_year, entries } = parsed.data;

        // Deduplicate entries by student_id (keep last entry)
        const entriesMap = new Map(entries.map((entry) => [entry.student_id, { ...entry }]));
        const uniqueEntries = Array.from(entriesMap.values());

        // ── 2 & 3. Fetch subject, exam type, exam-specific overrides, and school simple/detailed mode ──
        const [subjectRes, examConfigRes, examRes, schoolInfoRes] = await Promise.all([
            supabase
                .from("subjects")
                .select("class_id,full_marks,theory_marks,mcq_marks,practical_marks,has_theory,has_mcq,has_practical")
                .eq("id", subject_id)
                .maybeSingle(),
            (async () => {
                const fullRes = await supabase
                    .from("exam_subject_config")
                    .select("full_marks,pass_marks,has_theory,has_mcq,has_practical,theory_marks,mcq_marks,practical_marks,weight_percent")
                    .eq("exam_id", exam_id)
                    .eq("subject_id", subject_id)
                    .maybeSingle();
                if (!fullRes.error) return fullRes;
                return supabase
                    .from("exam_subject_config")
                    .select("full_marks,weight_percent")
                    .eq("exam_id", exam_id)
                    .eq("subject_id", subject_id)
                    .maybeSingle();
            })(),
            supabase
                .from("exams")
                .select("exam_type")
                .eq("id", exam_id)
                .maybeSingle(),
            supabase
                .from("school_info")
                .select("detailed_marks")
                .limit(1)
                .maybeSingle(),
        ]);

        const rawSubject = subjectRes.data;
        const subjectErr = subjectRes.error;
        const examConfig = examConfigRes.data;
        const isMctExam = (examRes.data as { exam_type?: string } | null)?.exam_type === "mct";
        const detailedMarksEnabled = Boolean(
            (schoolInfoRes.data as { detailed_marks?: boolean } | null)?.detailed_marks
        );

        if (subjectErr) {
            return NextResponse.json(
                { error: sanitizeApiError(subjectErr, "Failed to load subject configuration") },
                { status: 500 }
            );
        }
        if (!rawSubject) {
            return NextResponse.json(
                { error: "Subject not found" },
                { status: 404 }
            );
        }

        const subject = rawSubject as unknown as SubjectRecord;

        // ── 3b. Verify student existence, subject class match, and class_teacher scope ──
        const studentIds = uniqueEntries.map((e) => e.student_id);
        const studentMap = new Map<string, { class_id: string; section_id: string }>();

        for (let i = 0; i < studentIds.length; i += STUDENT_VERIFY_BATCH_SIZE) {
            const batchIds = studentIds.slice(i, i + STUDENT_VERIFY_BATCH_SIZE);
            const { data: studentRows, error: studentErr } = await supabase
                .from("students")
                .select("id, class_id, section_id")
                .in("id", batchIds);

            if (studentErr) {
                return NextResponse.json(
                    { error: sanitizeApiError(studentErr, "Failed to verify student records") },
                    { status: 500 }
                );
            }

            for (const s of studentRows || []) {
                studentMap.set(s.id, { class_id: s.class_id, section_id: s.section_id });
            }
        }

        for (const e of uniqueEntries) {
            const stu = studentMap.get(e.student_id);
            if (!stu) {
                return NextResponse.json(
                    { error: `Student not found: ${e.student_id}` },
                    { status: 400 }
                );
            }
        }

        if (role === "class_teacher") {
            const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
            if (assignErr) {
                return NextResponse.json(
                    { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
                    { status: 500 }
                );
            }
            if (assigned.length === 0) {
                return NextResponse.json(
                    { error: "Forbidden: No class assignments found for your account" },
                    { status: 403 }
                );
            }

            const assignedClassIds = new Set(assigned.map((a) => a.class_id));
            const assignedSectionKeys = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));

            if (!assignedClassIds.has(subject.class_id)) {
                return NextResponse.json(
                    { error: "Forbidden: You are not assigned to this subject's class" },
                    { status: 403 }
                );
            }

            for (const e of uniqueEntries) {
                const stu = studentMap.get(e.student_id)!;
                if (!assignedSectionKeys.has(`${stu.class_id}:${stu.section_id}`)) {
                    return NextResponse.json(
                        { error: "Forbidden: You can only submit marks for your assigned class and section" },
                        { status: 403 }
                    );
                }
            }
        }

        for (const e of uniqueEntries) {
            const stu = studentMap.get(e.student_id)!;
            if (stu.class_id !== subject.class_id) {
                return NextResponse.json(
                    { error: "One or more students do not belong to the subject's class" },
                    { status: 400 }
                );
            }
        }
        const examConfigRow = examConfig as {
            full_marks?: number;
            pass_marks?: number | null;
            has_theory?: boolean | null;
            has_mcq?: boolean | null;
            has_practical?: boolean | null;
            theory_marks?: number | null;
            mcq_marks?: number | null;
            practical_marks?: number | null;
            weight_percent?: number;
        } | null;

        const effectiveFullMarks = roundToTwoDecimals(
            examConfigRow?.full_marks && Number(examConfigRow.full_marks) > 0
                ? Number(examConfigRow.full_marks)
                : Number(subject.full_marks || 0)
        );

        // Guard against misconfigured subjects with zero full_marks
        if (!effectiveFullMarks || effectiveFullMarks <= 0) {
            return NextResponse.json(
                { error: "Subject has invalid full_marks (0 or negative). Please configure marks in Examinations > Subjects & marks." },
                { status: 400 }
            );
        }

        const effectiveComponents = resolveEffectiveExamComponents({
            subject,
            examConfig: examConfigRow
                ? {
                      full_marks: effectiveFullMarks,
                      weight_percent: Number(examConfigRow.weight_percent ?? 100),
                      pass_marks: examConfigRow.pass_marks,
                      has_theory: examConfigRow.has_theory,
                      has_mcq: examConfigRow.has_mcq,
                      has_practical: examConfigRow.has_practical,
                      theory_marks: examConfigRow.theory_marks,
                      mcq_marks: examConfigRow.mcq_marks,
                      practical_marks: examConfigRow.practical_marks,
                  }
                : null,
            effectiveFullMarks,
        });

        const effectiveHasTheory = effectiveComponents.hasTheory;
        const effectiveHasMcq = effectiveComponents.hasMcq;
        const effectiveHasPractical = effectiveComponents.hasPractical;
        const scaledMaxTheory = effectiveComponents.theoryMarks;
        const maxMcq = effectiveComponents.mcqMarks;
        const maxPractical = effectiveComponents.practicalMarks;

        // ── 4. Validate every entry ──
        const validationErrors: string[] = [];
        const validatedUpsertRows: {
            student_id: string;
            subject_id: string;
            exam_id: string;
            academic_year: string;
            theory: number | null;
            mcq: number | null;
            practical: number | null;
            total: number;
        }[] = [];

        for (let i = 0; i < uniqueEntries.length; i++) {
            const e = uniqueEntries[i];
            const isSimpleModeAllowed = isMctExam || !detailedMarksEnabled;

            if (e.theory === null && e.mcq === null && e.practical === null && e.total == null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): at least one mark value is required`
                );
                continue;
            }

            // If simple-mode submission passed total as theory for a subject without theory
            if (isSimpleModeAllowed && !effectiveHasTheory && e.theory !== null) {
                if (e.mcq === null && e.practical === null && e.total == null) {
                    e.total = e.theory;
                    e.theory = null;
                }
            }

            // In simple mode (MCT exams or school_info.detailed_marks === false),
            // a single entered score is accepted up to effectiveFullMarks even when the
            // subject defines multiple component caps (theory/MCQ/practical).
            const isSingleTheoryEntry = isSimpleModeAllowed && e.mcq === null && e.practical === null;
            const isSingleMcqEntry = isSimpleModeAllowed && !effectiveHasTheory && e.theory === null && e.practical === null;
            const isSinglePracticalEntry = isSimpleModeAllowed && !effectiveHasTheory && !effectiveHasMcq && e.theory === null && e.mcq === null;
            const entryMaxTheory = isSingleTheoryEntry ? effectiveFullMarks : scaledMaxTheory;
            const entryMaxMcq = isSingleMcqEntry ? effectiveFullMarks : maxMcq;
            const entryMaxPractical = isSinglePracticalEntry ? effectiveFullMarks : maxPractical;

            // Validate theory component flags and boundaries
            if (!effectiveHasTheory && e.theory !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): theory marks provided for a subject that has no theory component`
                );
            } else if (e.theory !== null && (e.theory < 0 || e.theory > entryMaxTheory + 0.005)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): theory ${e.theory} out of range [0, ${entryMaxTheory}]`
                );
            }

            // Validate MCQ component flags and boundaries
            if (!effectiveHasMcq && e.mcq !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): MCQ marks provided for a subject that has no MCQ component`
                );
            } else if (e.mcq !== null && (e.mcq < 0 || e.mcq > entryMaxMcq + 0.005)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): mcq ${e.mcq} out of range [0, ${entryMaxMcq}]`
                );
            }

            // Validate practical component flags and boundaries
            if (!effectiveHasPractical && e.practical !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): practical marks provided for a subject that has no practical component`
                );
            } else if (e.practical !== null && (e.practical < 0 || e.practical > entryMaxPractical + 0.005)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): practical ${e.practical} out of range [0, ${entryMaxPractical}]`
                );
            }

            // Calculate & verify total sum consistency
            const computedTotal = roundToTwoDecimals((e.theory ?? 0) + (e.mcq ?? 0) + (e.practical ?? 0));
            const totalToUse =
                e.theory !== null || e.mcq !== null || e.practical !== null
                    ? computedTotal
                    : roundToTwoDecimals(Number(e.total ?? 0));

            if (isNaN(totalToUse) || totalToUse < 0 || totalToUse > effectiveFullMarks + 0.005) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): total ${totalToUse} out of range [0, ${effectiveFullMarks}]`
                );
            }

            validatedUpsertRows.push({
                student_id: e.student_id,
                subject_id,
                exam_id,
                academic_year,
                theory: effectiveHasTheory ? (e.theory !== null ? roundToTwoDecimals(e.theory) : null) : null,
                mcq: effectiveHasMcq ? (e.mcq !== null ? roundToTwoDecimals(e.mcq) : null) : null,
                practical: effectiveHasPractical ? (e.practical !== null ? roundToTwoDecimals(e.practical) : null) : null,
                total: totalToUse,
            });
        }

        if (validationErrors.length > 0) {
            return NextResponse.json(
                { error: "Validation failed", details: validationErrors },
                { status: 400 }
            );
        }

        // ── 5. Build upsert rows & execute ──
        const { error: upsertErr } = await supabase
            .from("marks")
            .upsert(validatedUpsertRows, {
                onConflict: "student_id,subject_id,exam_id,academic_year",
            });

        if (upsertErr) {
            return NextResponse.json(
                { error: sanitizeApiError(upsertErr, "Failed to save marks") },
                { status: 500 }
            );
        }

        return NextResponse.json({
            success: true,
            count: validatedUpsertRows.length,
            savedStudentIds: validatedUpsertRows.map((r) => r.student_id),
        });
    } catch (err: unknown) {
        return NextResponse.json(
            { error: sanitizeApiError(err, "Internal server error") },
            { status: 500 }
        );
    }
}

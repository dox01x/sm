import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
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
            supabase
                .from("exam_subject_config")
                .select("full_marks")
                .eq("exam_id", exam_id)
                .eq("subject_id", subject_id)
                .maybeSingle(),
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
        const effectiveFullMarks =
            (examConfig as { full_marks?: number } | null)?.full_marks ?? subject.full_marks;

        // Guard against misconfigured subjects with zero full_marks
        if (!subject.full_marks || subject.full_marks <= 0) {
            return NextResponse.json(
                { error: "Subject has invalid full_marks (0 or negative). Please fix the subject configuration." },
                { status: 400 }
            );
        }

        const scaleFactor = effectiveFullMarks / subject.full_marks;
        const scaledMaxTheory = subject.has_theory
            ? Math.round((subject.theory_marks || 0) * scaleFactor)
            : 0;
        const maxMcq = subject.has_mcq ? Math.round((subject.mcq_marks || 0) * scaleFactor) : 0;
        const maxPractical = subject.has_practical
            ? Math.round((subject.practical_marks || 0) * scaleFactor)
            : 0;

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
            if (isSimpleModeAllowed && !subject.has_theory && e.theory !== null) {
                if (e.mcq === null && e.practical === null && e.total == null) {
                    e.total = e.theory;
                    e.theory = null;
                }
            }

            // In simple mode (MCT exams or school_info.detailed_marks === false),
            // a single entered score is accepted up to effectiveFullMarks even when the
            // subject defines multiple component caps (theory/MCQ/practical).
            const isSingleTheoryEntry = isSimpleModeAllowed && e.mcq === null && e.practical === null;
            const isSingleMcqEntry = isSimpleModeAllowed && !subject.has_theory && e.theory === null && e.practical === null;
            const isSinglePracticalEntry = isSimpleModeAllowed && !subject.has_theory && !subject.has_mcq && e.theory === null && e.mcq === null;
            const entryMaxTheory = isSingleTheoryEntry ? effectiveFullMarks : scaledMaxTheory;
            const entryMaxMcq = isSingleMcqEntry ? effectiveFullMarks : maxMcq;
            const entryMaxPractical = isSinglePracticalEntry ? effectiveFullMarks : maxPractical;

            // Validate theory component flags and boundaries
            if (!subject.has_theory && e.theory !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): theory marks provided for a subject that has no theory component`
                );
            } else if (e.theory !== null && (e.theory < 0 || e.theory > entryMaxTheory)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): theory ${e.theory} out of range [0, ${entryMaxTheory}]`
                );
            }

            // Validate MCQ component flags and boundaries
            if (!subject.has_mcq && e.mcq !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): MCQ marks provided for a subject that has no MCQ component`
                );
            } else if (e.mcq !== null && (e.mcq < 0 || e.mcq > entryMaxMcq)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): mcq ${e.mcq} out of range [0, ${entryMaxMcq}]`
                );
            }

            // Validate practical component flags and boundaries
            if (!subject.has_practical && e.practical !== null) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): practical marks provided for a subject that has no practical component`
                );
            } else if (e.practical !== null && (e.practical < 0 || e.practical > entryMaxPractical)) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): practical ${e.practical} out of range [0, ${entryMaxPractical}]`
                );
            }

            // Calculate & verify total sum consistency
            const computedTotal = (e.theory ?? 0) + (e.mcq ?? 0) + (e.practical ?? 0);
            const totalToUse =
                e.theory !== null || e.mcq !== null || e.practical !== null
                    ? computedTotal
                    : Number(e.total ?? 0);

            if (isNaN(totalToUse) || totalToUse < 0 || totalToUse > effectiveFullMarks) {
                validationErrors.push(
                    `Entry ${i} (${e.student_id}): total ${totalToUse} out of range [0, ${effectiveFullMarks}]`
                );
            }

            validatedUpsertRows.push({
                student_id: e.student_id,
                subject_id,
                exam_id,
                academic_year,
                theory: subject.has_theory ? e.theory : null,
                mcq: subject.has_mcq ? e.mcq : null,
                practical: subject.has_practical ? e.practical : null,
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

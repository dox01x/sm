import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, getAssignedSubjects, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { MARK_COLUMNS } from "@/lib/supabase/select-columns";
import { resolveEffectiveExamSubjectMarks } from "@/lib/academic-calculator";
import { formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const STUDENT_ID_CHUNK_SIZE = 200;

interface ExamSubjectConfigEntry {
  subject_id: string;
  full_marks: number;
  pass_marks: number | null;
  weight_percent: number;
}

function applyExamSubjectConfigToMarks(
  rows: Record<string, unknown>[],
  configMap: Map<string, ExamSubjectConfigEntry>,
  examType: string
): Record<string, unknown>[] {
  return rows.map((row) => {
    const rawSubjects = row.subjects as
      | { id?: string; name?: string; full_marks?: number | null; pass_marks?: number | null }
      | Array<{ id?: string; name?: string; full_marks?: number | null; pass_marks?: number | null }>
      | null
      | undefined;
    const subjectObj = Array.isArray(rawSubjects) ? rawSubjects[0] : rawSubjects;
    const subjectId =
      (typeof row.subject_id === "string" && row.subject_id) || subjectObj?.id || "";
    const cfg = subjectId ? configMap.get(subjectId) ?? null : null;

    const baseFull = Number(subjectObj?.full_marks ?? 0);
    const basePass = Number(subjectObj?.pass_marks ?? 0);
    const hasConfiguredFull = (cfg !== null && cfg.full_marks > 0) || baseFull > 0;
    const resolved = hasConfiguredFull
      ? resolveEffectiveExamSubjectMarks({
          subject: {
            full_marks: baseFull,
            pass_marks: basePass,
          },
          exam: { exam_type: examType },
          examConfig: cfg,
          applyWeight: false,
        })
      : null;

    const effectiveFull =
      cfg && cfg.full_marks > 0
        ? cfg.full_marks
        : resolved && resolved.fullMarks > 0
          ? resolved.fullMarks
          : baseFull;
    const effectivePass =
      cfg && cfg.pass_marks != null && cfg.pass_marks > 0
        ? cfg.pass_marks
        : resolved && resolved.passMarks > 0
          ? resolved.passMarks
          : basePass;
    const weightPercent = cfg ? cfg.weight_percent : 100;

    const updatedSubject = subjectObj
      ? {
          ...subjectObj,
          full_marks: effectiveFull > 0 ? effectiveFull : subjectObj.full_marks,
          pass_marks: effectivePass > 0 ? effectivePass : subjectObj.pass_marks,
          weight_percent: weightPercent,
        }
      : subjectObj;

    return {
      ...row,
      subjects: Array.isArray(rawSubjects)
        ? updatedSubject
          ? [updatedSubject]
          : []
        : updatedSubject ?? null,
      effective_full_marks: effectiveFull > 0 ? effectiveFull : null,
      effective_pass_marks: effectivePass > 0 ? effectivePass : null,
      weight_percent: weightPercent,
    };
  });
}

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id");
    const classId = searchParams.get("class_id");
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    if (!examId) {
      return NextResponse.json({ error: "Exam ID is required" }, { status: 400 });
    }
    if (!isUuid(examId)) {
      return NextResponse.json({ error: "Invalid exam_id" }, { status: 400 });
    }
    if (classId && !isUuid(classId)) {
      return NextResponse.json({ error: "Invalid class_id" }, { status: 400 });
    }

    let classTeacherPairs: Set<string> | null = null;
    let allowedClassIdList: string[] | null = null;
    let subjectTeacherAssignments: Array<{ class_id: string; subject_id: string; section_id: string | null }> | null = null;

    if (role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
      if (assignErr) {
        return NextResponse.json(
          { error: sanitizeApiError(assignErr, "Failed to verify class teacher scope") },
          { status: 500 }
        );
      }
      const allowedClasses = new Set(assigned.map((a) => a.class_id));
      if (allowedClasses.size === 0 || (classId && !allowedClasses.has(classId))) {
        return NextResponse.json({ error: "Forbidden: Class is not assigned to you" }, { status: 403 });
      }
      classTeacherPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
      allowedClassIdList = Array.from(allowedClasses);
    } else if (role === "subject_teacher") {
      const { data: assignedSubs, error: subErr } = await getAssignedSubjects(supabase, user.id);
      if (subErr) {
        return NextResponse.json(
          { error: sanitizeApiError(subErr, "Failed to verify subject teacher scope") },
          { status: 500 }
        );
      }
      const allowedClasses = new Set(assignedSubs.map((a) => a.class_id));
      if (allowedClasses.size === 0 || (classId && !allowedClasses.has(classId))) {
        return NextResponse.json({ error: "Forbidden: Class is not assigned to you" }, { status: 403 });
      }
      subjectTeacherAssignments = assignedSubs;
      allowedClassIdList = Array.from(allowedClasses);
    }

    const usePagination = pageParam !== null || limitParam !== null;
    let page = 1;
    let limit = 50;
    if (usePagination) {
      const parsedPage = paginationQuerySchema.safeParse({
        page: pageParam ?? undefined,
        limit: limitParam ?? undefined,
      });
      if (!parsedPage.success) {
        return NextResponse.json({ error: formatZodError(parsedPage.error) }, { status: 400 });
      }
      page = parsedPage.data.page ?? 1;
      limit = parsedPage.data.limit ?? 50;
    }

    // Load exam metadata & per-exam subject overrides so returned marks carry effective full/pass marks
    const [examMetaRes, examConfigRes] = await Promise.all([
      supabase
        .from("exams")
        .select("id, exam_type")
        .eq("id", examId)
        .maybeSingle(),
      (async () => {
        const primary = await supabase
          .from("exam_subject_config")
          .select("subject_id, full_marks, pass_marks, weight_percent")
          .eq("exam_id", examId);
        if (!primary.error) return primary;
        return supabase
          .from("exam_subject_config")
          .select("subject_id, full_marks, weight_percent")
          .eq("exam_id", examId);
      })(),
    ]);

    const examType =
      (examMetaRes.data as { exam_type?: string | null } | null)?.exam_type || "standalone";
    const configMap = new Map<string, ExamSubjectConfigEntry>();
    for (const cfg of (examConfigRes.data || []) as Array<{
      subject_id: string;
      full_marks?: number | null;
      pass_marks?: number | null;
      weight_percent?: number | null;
    }>) {
      if (!cfg.subject_id) continue;
      configMap.set(cfg.subject_id, {
        subject_id: cfg.subject_id,
        full_marks: Number(cfg.full_marks || 0),
        pass_marks: cfg.pass_marks != null ? Number(cfg.pass_marks) : null,
        weight_percent: Number(cfg.weight_percent ?? 100),
      });
    }

    const resultSelect = `${MARK_COLUMNS}, students(id, name, roll, class_id, section_id), subjects(id, name, full_marks, pass_marks)`;

    const filterRowsByTeacherScope = (rows: Record<string, unknown>[]): Record<string, unknown>[] => {
      if (!classTeacherPairs && !subjectTeacherAssignments) return rows;
      return rows.filter((row) => {
        const rawStu = row.students as
          | { class_id?: string | null; section_id?: string | null }
          | Array<{ class_id?: string | null; section_id?: string | null }>
          | null
          | undefined;
        const stu = Array.isArray(rawStu) ? rawStu[0] : rawStu;
        if (!stu?.class_id) return false;
        if (classTeacherPairs) {
          return Boolean(stu.section_id && classTeacherPairs.has(`${stu.class_id}:${stu.section_id}`));
        }
        if (subjectTeacherAssignments) {
          const subId = typeof row.subject_id === "string" ? row.subject_id : "";
          return subjectTeacherAssignments.some(
            (a) =>
              a.class_id === stu.class_id &&
              a.subject_id === subId &&
              (a.section_id === null || a.section_id === stu.section_id)
          );
        }
        return true;
      });
    };

    const targetClassIds = classId ? [classId] : allowedClassIdList;

    if (targetClassIds && targetClassIds.length > 0) {
      const { data: studentRows, error: studentsErr } = await fetchAllPages<{
        id: string;
        class_id: string;
        section_id: string | null;
      }>(
        (from, to) =>
          supabase
            .from("students")
            .select("id, class_id, section_id")
            .in("class_id", targetClassIds)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string; class_id: string; section_id: string | null }[] | null;
            error: PostgrestError | null;
          }>
      );

      if (studentsErr) {
        return NextResponse.json(
          { error: sanitizeApiError(studentsErr, "Failed to load results") },
          { status: 500 }
        );
      }

      const scopedStudents = (studentRows || []).filter((s) => {
        if (classTeacherPairs) {
          return Boolean(s.section_id && classTeacherPairs.has(`${s.class_id}:${s.section_id}`));
        }
        if (subjectTeacherAssignments) {
          return subjectTeacherAssignments.some(
            (a) =>
              a.class_id === s.class_id &&
              (a.section_id === null || a.section_id === s.section_id)
          );
        }
        return true;
      });

      const studentIds = scopedStudents.map((s) => s.id);
      if (studentIds.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }

      const allowedSubjectIds = subjectTeacherAssignments
        ? Array.from(new Set(subjectTeacherAssignments.map((a) => a.subject_id)))
        : null;

      const marksRows: Record<string, unknown>[] = [];
      for (let i = 0; i < studentIds.length; i += STUDENT_ID_CHUNK_SIZE) {
        const idChunk = studentIds.slice(i, i + STUDENT_ID_CHUNK_SIZE);
        const { data: chunkData, error: chunkErr } = await fetchAllPages<Record<string, unknown>>(
          (from, to) => {
            let q = supabase
              .from("marks")
              .select(resultSelect)
              .eq("exam_id", examId)
              .in("student_id", idChunk)
              .order("id", { ascending: true })
              .range(from, to);
            if (allowedSubjectIds) {
              q = q.in("subject_id", allowedSubjectIds);
            }
            return q as unknown as PromiseLike<{
              data: Record<string, unknown>[] | null;
              error: PostgrestError | null;
            }>;
          }
        );
        if (chunkErr) {
          return NextResponse.json(
            { error: sanitizeApiError(chunkErr, "Failed to load results") },
            { status: 500 }
          );
        }
        if (chunkData) marksRows.push(...chunkData);
      }

      const enrichedMarks = applyExamSubjectConfigToMarks(
        filterRowsByTeacherScope(marksRows),
        configMap,
        examType
      );

      if (usePagination) {
        const total = enrichedMarks.length;
        const from = (page - 1) * limit;
        return NextResponse.json({
          data: enrichedMarks.slice(from, from + limit),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      }

      return NextResponse.json({ data: enrichedMarks });
    }

    if (usePagination) {
      const from = (page - 1) * limit;
      const to = from + limit - 1;
      const { data, error, count } = await supabase
        .from("marks")
        .select(resultSelect, { count: "exact" })
        .eq("exam_id", examId)
        .order("id", { ascending: true })
        .range(from, to);

      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load results") },
          { status: 500 }
        );
      }

      const enriched = applyExamSubjectConfigToMarks(
        (data || []) as unknown as Record<string, unknown>[],
        configMap,
        examType
      );
      const total = count ?? enriched.length;
      return NextResponse.json({
        data: enriched,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) =>
      supabase
        .from("marks")
        .select(resultSelect)
        .eq("exam_id", examId)
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: PostgrestError | null;
      }>
    );

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load results") },
        { status: 500 }
      );
    }

    const enriched = applyExamSubjectConfigToMarks(data || [], configMap, examType);
    return NextResponse.json({ data: enriched });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}

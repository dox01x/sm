import { NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { getAssignedClasses, getAssignedSubjects, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { MARK_COLUMNS } from "@/lib/supabase/select-columns";
import { formatZodError, paginationQuerySchema } from "@/lib/schemas/api";
import { isAcademicYear, isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await requireRole(["super_admin", "admin", "exam_controller", "class_teacher", "subject_teacher"]);
    if (auth instanceof NextResponse) return auth;
    const { supabase, user, role } = auth;

    const { searchParams } = new URL(request.url);
    const examId = searchParams.get("exam_id");
    const subjectId = searchParams.get("subject_id");
    const academicYear = searchParams.get("academic_year");
    const studentId = searchParams.get("student_id");
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");

    if (examId && !isUuid(examId)) {
      return NextResponse.json({ error: "Invalid exam_id" }, { status: 400 });
    }
    if (subjectId && !isUuid(subjectId)) {
      return NextResponse.json({ error: "Invalid subject_id" }, { status: 400 });
    }
    if (studentId && !isUuid(studentId)) {
      return NextResponse.json({ error: "Invalid student_id" }, { status: 400 });
    }
    if (academicYear && !isAcademicYear(academicYear)) {
      return NextResponse.json({ error: "Invalid academic_year" }, { status: 400 });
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

    let scopedStudentIds: string[] | null = null;
    let scopedSubjectIds: string[] | null = null;
    let subjectTeacherPairs: Array<{ class_id: string; subject_id: string; section_id: string | null }> | null = null;
    if (role === "subject_teacher") {
      const { data: assignedSubs, error: subAssignErr } = await getAssignedSubjects(supabase, user.id);
      if (subAssignErr) {
        return NextResponse.json(
          { error: sanitizeApiError(subAssignErr, "Failed to verify subject teacher permissions") },
          { status: 500 }
        );
      }
      if (assignedSubs.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }
      const allowedSubSet = new Set(assignedSubs.map((s) => s.subject_id));
      if (subjectId && !allowedSubSet.has(subjectId)) {
        return NextResponse.json({ error: "Forbidden: Subject is not assigned to you" }, { status: 403 });
      }
      scopedSubjectIds = Array.from(allowedSubSet);
      subjectTeacherPairs = assignedSubs;

      const relevantAssignments = subjectId
        ? assignedSubs.filter((a) => a.subject_id === subjectId)
        : assignedSubs;

      if (studentId) {
        const { data: stuRow, error: stuErr } = await supabase
          .from("students")
          .select("id, class_id, section_id")
          .eq("id", studentId)
          .maybeSingle();
        if (stuErr) {
          return NextResponse.json(
            { error: sanitizeApiError(stuErr, "Failed to verify student scope") },
            { status: 500 }
          );
        }
        const matchesScope =
          stuRow &&
          relevantAssignments.some(
            (a) =>
              a.class_id === stuRow.class_id &&
              (a.section_id === null || a.section_id === stuRow.section_id)
          );
        if (!matchesScope) {
          return NextResponse.json(
            { error: "Forbidden: Student is not in your assigned class/section" },
            { status: 403 }
          );
        }
      } else {
        const classIds = Array.from(new Set(relevantAssignments.map((a) => a.class_id)));
        const { data: stuRows, error: stuErr } = await fetchAllPages<{
          id: string;
          class_id: string;
          section_id: string | null;
        }>((from, to) =>
          supabase
            .from("students")
            .select("id, class_id, section_id")
            .in("class_id", classIds)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string; class_id: string; section_id: string | null }[] | null;
            error: PostgrestError | null;
          }>
        );
        if (stuErr) {
          return NextResponse.json(
            { error: sanitizeApiError(stuErr, "Failed to load scoped students") },
            { status: 500 }
          );
        }
        scopedStudentIds = (stuRows || [])
          .filter((s) =>
            relevantAssignments.some(
              (a) =>
                a.class_id === s.class_id &&
                (a.section_id === null || a.section_id === s.section_id)
            )
          )
          .map((s) => s.id);
        if (scopedStudentIds.length === 0) {
          return NextResponse.json(
            usePagination
              ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
              : { data: [] }
          );
        }
      }
    } else if (role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
      if (assignErr) {
        return NextResponse.json(
          { error: sanitizeApiError(assignErr, "Failed to verify class teacher permissions") },
          { status: 500 }
        );
      }

      if (assigned.length === 0) {
        return NextResponse.json(
          usePagination
            ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
            : { data: [] }
        );
      }

      const assignedOr = assigned
        .map((a) => `and(class_id.eq.${a.class_id},section_id.eq.${a.section_id})`)
        .join(",");

      if (studentId) {
        const { data: stuRow, error: stuErr } = await supabase
          .from("students")
          .select("id, class_id, section_id")
          .eq("id", studentId)
          .maybeSingle();

        if (stuErr) {
          return NextResponse.json(
            { error: sanitizeApiError(stuErr, "Failed to verify student scope") },
            { status: 500 }
          );
        }
        const assignedSet = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
        if (!stuRow || !assignedSet.has(`${stuRow.class_id}:${stuRow.section_id}`)) {
          return NextResponse.json({ error: "Forbidden: Student is not in your assigned class" }, { status: 403 });
        }
      } else {
        const { data: stuRows, error: stuErr } = await fetchAllPages<{ id: string }>((from, to) =>
          supabase
            .from("students")
            .select("id")
            .or(assignedOr)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: { id: string }[] | null;
            error: PostgrestError | null;
          }>
        );

        if (stuErr) {
          return NextResponse.json(
            { error: sanitizeApiError(stuErr, "Failed to load scoped students") },
            { status: 500 }
          );
        }

        scopedStudentIds = (stuRows || []).map((s) => s.id);
        if (scopedStudentIds.length === 0) {
          return NextResponse.json(
            usePagination
              ? { data: [], pagination: { page, limit, total: 0, totalPages: 1 } }
              : { data: [] }
          );
        }
      }
    }

    const markSelect = `${MARK_COLUMNS}, students(id, name, roll, class_id, section_id)`;

    const filterBySubjectTeacherScope = (rows: Record<string, unknown>[]): Record<string, unknown>[] => {
      if (!subjectTeacherPairs) return rows;
      return rows.filter((row) => {
        const subId = typeof row.subject_id === "string" ? row.subject_id : "";
        const rawStu = row.students as
          | { class_id?: string | null; section_id?: string | null }
          | Array<{ class_id?: string | null; section_id?: string | null }>
          | null
          | undefined;
        const stu = Array.isArray(rawStu) ? rawStu[0] : rawStu;
        if (!subId || !stu?.class_id) return false;
        return subjectTeacherPairs!.some(
          (a) =>
            a.subject_id === subId &&
            a.class_id === stu.class_id &&
            (a.section_id === null || a.section_id === stu.section_id)
        );
      });
    };

    const STUDENT_CHUNK_SIZE = 200;

    if (usePagination) {
      if (scopedStudentIds && scopedStudentIds.length > STUDENT_CHUNK_SIZE) {
        const allScopedRows: Record<string, unknown>[] = [];
        for (let i = 0; i < scopedStudentIds.length; i += STUDENT_CHUNK_SIZE) {
          const chunk = scopedStudentIds.slice(i, i + STUDENT_CHUNK_SIZE);
          const { data: chunkRows, error: chunkErr } = await fetchAllPages<Record<string, unknown>>((from, to) => {
            let query = supabase
              .from("marks")
              .select(markSelect)
              .in("student_id", chunk)
              .order("id", { ascending: true })
              .range(from, to);

            if (examId) query = query.eq("exam_id", examId);
            if (subjectId) query = query.eq("subject_id", subjectId);
            if (scopedSubjectIds) query = query.in("subject_id", scopedSubjectIds);
            if (academicYear) query = query.eq("academic_year", academicYear);
            if (studentId) query = query.eq("student_id", studentId);

            return query as unknown as PromiseLike<{
              data: Record<string, unknown>[] | null;
              error: PostgrestError | null;
            }>;
          });
          if (chunkErr) {
            return NextResponse.json(
              { error: sanitizeApiError(chunkErr, "Failed to load marks") },
              { status: 500 }
            );
          }
          if (chunkRows) allScopedRows.push(...chunkRows);
        }

        const filteredScopedRows = filterBySubjectTeacherScope(allScopedRows);
        filteredScopedRows.sort((a, b) => String(a.id ?? "").localeCompare(String(b.id ?? "")));
        const total = filteredScopedRows.length;
        const start = (page - 1) * limit;
        return NextResponse.json({
          data: filteredScopedRows.slice(start, start + limit),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      }

      const from = (page - 1) * limit;
      const to = from + limit - 1;

      let query = supabase
        .from("marks")
        .select(markSelect, { count: "exact" })
        .order("id", { ascending: true })
        .range(from, to);

      if (examId) query = query.eq("exam_id", examId);
      if (subjectId) query = query.eq("subject_id", subjectId);
      if (scopedSubjectIds) query = query.in("subject_id", scopedSubjectIds);
      if (academicYear) query = query.eq("academic_year", academicYear);
      if (studentId) query = query.eq("student_id", studentId);
      if (scopedStudentIds) query = query.in("student_id", scopedStudentIds);

      const { data, error, count } = await query;
      if (error) {
        return NextResponse.json(
          { error: sanitizeApiError(error, "Failed to load marks") },
          { status: 500 }
        );
      }

      const filteredPageRows = filterBySubjectTeacherScope(
        (data || []) as unknown as Record<string, unknown>[]
      );
      const total = subjectTeacherPairs ? filteredPageRows.length : (count ?? filteredPageRows.length);
      return NextResponse.json({
        data: filteredPageRows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }

    if (scopedStudentIds && scopedStudentIds.length > STUDENT_CHUNK_SIZE) {
      const allScopedRows: Record<string, unknown>[] = [];
      for (let i = 0; i < scopedStudentIds.length; i += STUDENT_CHUNK_SIZE) {
        const chunk = scopedStudentIds.slice(i, i + STUDENT_CHUNK_SIZE);
        const { data: chunkRows, error: chunkErr } = await fetchAllPages<Record<string, unknown>>((from, to) => {
          let query = supabase
            .from("marks")
            .select(markSelect)
            .in("student_id", chunk)
            .order("id", { ascending: true })
            .range(from, to);

          if (examId) query = query.eq("exam_id", examId);
          if (subjectId) query = query.eq("subject_id", subjectId);
          if (scopedSubjectIds) query = query.in("subject_id", scopedSubjectIds);
          if (academicYear) query = query.eq("academic_year", academicYear);
          if (studentId) query = query.eq("student_id", studentId);

          return query as unknown as PromiseLike<{
            data: Record<string, unknown>[] | null;
            error: PostgrestError | null;
          }>;
        });
        if (chunkErr) {
          return NextResponse.json(
            { error: sanitizeApiError(chunkErr, "Failed to load marks") },
            { status: 500 }
          );
        }
        if (chunkRows) allScopedRows.push(...chunkRows);
      }
      return NextResponse.json({ data: filterBySubjectTeacherScope(allScopedRows) });
    }

    const { data, error } = await fetchAllPages<Record<string, unknown>>((from, to) => {
      let query = supabase
        .from("marks")
        .select(markSelect)
        .order("id", { ascending: true })
        .range(from, to);

      if (examId) query = query.eq("exam_id", examId);
      if (subjectId) query = query.eq("subject_id", subjectId);
      if (scopedSubjectIds) query = query.in("subject_id", scopedSubjectIds);
      if (academicYear) query = query.eq("academic_year", academicYear);
      if (studentId) query = query.eq("student_id", studentId);
      if (scopedStudentIds) query = query.in("student_id", scopedStudentIds);

      return query as unknown as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: PostgrestError | null;
      }>;
    });

    if (error) {
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to load marks") },
        { status: 500 }
      );
    }
    return NextResponse.json({
      data: filterBySubjectTeacherScope((data || []) as Record<string, unknown>[]),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Internal Server Error") },
      { status: 500 }
    );
  }
}

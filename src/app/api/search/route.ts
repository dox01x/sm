import { NextRequest, NextResponse } from "next/server";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { canAccessRoute, type UserRole } from "@/lib/rbac";
import { APP_ROLES } from "@/lib/schemas/api";
import type { GlobalSearchHit } from "@/lib/global-search-types";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import { cleanSearchQuery, buildLikePattern } from "@/lib/search-utils";
import { sortByEnglishName } from "@/lib/utils";
import { compareStudentRoll } from "@/lib/class-normalization";

export const dynamic = "force-dynamic";

interface StudentSearchRow {
    id: string;
    name: string;
    roll: string | null;
    student_id: string | null;
    phone: string | null;
    classes: { name: string } | null;
    sections: { name: string } | null;
}

interface TeacherSearchRow {
    id: string;
    name: string;
    email: string | null;
    subject_specialty: string | null;
}

interface StaffSearchRow {
    id: string;
    name: string;
    email: string | null;
    designation: string | null;
}

interface NamedRow {
    id: string;
    name: string;
}

interface ExamRow {
    id: string;
    name: string;
    exam_type: string | null;
}

interface NoticeRow {
    id: string;
    title: string;
}

// Query sanitization lives in @/lib/search-utils

export async function GET(request: NextRequest) {
    try {
        const rawQ = request.nextUrl.searchParams.get("q")?.trim() ?? "";
        if (rawQ.length < 1) {
            return NextResponse.json({ results: [] as GlobalSearchHit[] });
        }
        if (rawQ.length > 200) {
            return NextResponse.json({ error: "Query too long" }, { status: 400 });
        }

        const auth = await requireRole([...APP_ROLES]);
        if (auth instanceof NextResponse) return auth;
        const { supabase, user } = auth;
        const role = auth.role as UserRole;

        const rateLimit = await checkDistributedRateLimit({
            key: `search:user:${user.id}`,
            maxAttempts: 60,
            windowSeconds: 60,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many search requests. Please wait a moment." },
                { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter || 60) } }
            );
        }

        const cleaned = cleanSearchQuery(rawQ);
        if (!cleaned) {
            return NextResponse.json({ results: [] as GlobalSearchHit[] });
        }

        const pat = buildLikePattern(cleaned);
        const limit = 10;

        const canStudents =
            canAccessRoute(role, "/students") ||
            role === "accountant" ||
            role === "exam_controller";
        const canTeachers = canAccessRoute(role, "/teachers") || canAccessRoute(role, "/administration/teachers-rooms");
        const canStaff = canAccessRoute(role, "/administration/staff");
        const canClasses = canAccessRoute(role, "/classes");
        const canSubjects = canAccessRoute(role, "/subjects");
        const canExams = canAccessRoute(role, "/exams");
        const canNotices = canAccessRoute(role, "/administration/notice");

        let studentOrScope: string | null = null;
        let hasStudentScope = canStudents;
        if (canStudents && role === "class_teacher") {
            const { data: assigned, error: assignErr } = await getAssignedClasses(supabase, user.id);
            if (assignErr || assigned.length === 0) {
                if (assignErr) console.error("[Search] getAssignedClasses failed:", assignErr);
                hasStudentScope = false;
            } else {
                studentOrScope = assigned
                    .map((a) => `and(class_id.eq.${a.class_id},section_id.eq.${a.section_id})`)
                    .join(",");
            }
        }

        const emptyResult = { data: [] as unknown[], error: null };

        const canSearchStudentPhone =
            role === "super_admin" || role === "admin" || role === "class_teacher";

        const [studentsRes, teachersRes, staffsRes, classesRes, subjectsRes, examsRes, noticesRes] =
            await Promise.all([
                hasStudentScope
                    ? (() => {
                          const searchCols = canSearchStudentPhone
                              ? `name.ilike.${pat},roll.ilike.${pat},student_id.ilike.${pat},phone.ilike.${pat}`
                              : `name.ilike.${pat},roll.ilike.${pat},student_id.ilike.${pat}`;
                          let q = supabase
                              .from("students")
                              .select("id, name, roll, student_id, classes(name), sections(name)")
                              .or(searchCols)
                              .limit(limit);
                          if (studentOrScope) q = q.or(studentOrScope);
                          return q;
                      })()
                    : Promise.resolve(emptyResult),
                canTeachers
                    ? supabase
                          .from("teachers")
                          .select("id, name, email, subject_specialty")
                          .or(`name.ilike.${pat},email.ilike.${pat}`)
                          .order("name")
                          .limit(6)
                    : Promise.resolve(emptyResult),
                canStaff
                    ? supabase
                          .from("staffs")
                          .select("id, name, email, designation")
                          .or(`name.ilike.${pat},email.ilike.${pat}`)
                          .limit(6)
                    : Promise.resolve(emptyResult),
                canClasses
                    ? supabase.from("classes").select("id, name").ilike("name", pat).limit(6)
                    : Promise.resolve(emptyResult),
                canSubjects
                    ? supabase.from("subjects").select("id, name").ilike("name", pat).limit(6)
                    : Promise.resolve(emptyResult),
                canExams
                    ? supabase.from("exams").select("id, name, exam_type").ilike("name", pat).limit(6)
                    : Promise.resolve(emptyResult),
                canNotices
                    ? (() => {
                          let q = supabase.from("notices").select("id, title").ilike("title", pat).limit(6);
                          if (role !== "super_admin" && role !== "admin") {
                              q = q.eq("is_published", true);
                          }
                          return q;
                      })()
                    : Promise.resolve(emptyResult),
            ]);

        for (const res of [studentsRes, teachersRes, staffsRes, classesRes, subjectsRes, examsRes, noticesRes]) {
            if (res.error) {
                console.error("[Search] Sub-query error:", res.error);
            }
        }

    const byId = new Map<string, GlobalSearchHit>();

    const add = (item: GlobalSearchHit) => {
        const key = `${item.type}:${item.id}`;
        if (!byId.has(key)) byId.set(key, item);
    };

    const cleanedLower = cleaned.toLowerCase();
    const studentRows = ((studentsRes.data || []) as unknown as StudentSearchRow[]).sort((a, b) => {
        const aExact =
            (a.roll || "").toLowerCase() === cleanedLower ||
            (a.student_id || "").toLowerCase() === cleanedLower;
        const bExact =
            (b.roll || "").toLowerCase() === cleanedLower ||
            (b.student_id || "").toLowerCase() === cleanedLower;
        if (aExact !== bExact) return aExact ? -1 : 1;
        return compareStudentRoll(a.roll, b.roll) || a.name.localeCompare(b.name);
    });
    const resolveStudentHref = (studentId: string): string | null => {
        const encoded = encodeURIComponent(studentId);
        if (canAccessRoute(role, "/students")) {
            return `/students?studentId=${encoded}`;
        }
        if (role === "accountant") {
            return `/finance/tuition/collect?studentId=${encoded}`;
        }
        if (role === "exam_controller") {
            return `/admit-cards?studentId=${encoded}`;
        }
        return null;
    };

    for (const s of studentRows) {
        const href = resolveStudentHref(s.id);
        if (!href) continue;
        add({
            type: "student",
            id: s.id,
            title: s.name,
            subtitle:
                [
                    s.classes?.name || null,
                    s.sections?.name || null,
                    s.roll && `Roll ${s.roll}`,
                    s.student_id || null,
                ]
                    .filter(Boolean)
                    .join(" · ") || null,
            href,
        });
    }

    const teacherRows = sortByEnglishName(
        (teachersRes.data || []) as unknown as TeacherSearchRow[]
    );
    for (const t of teacherRows) {
        add({
            type: "teacher",
            id: t.id,
            title: t.name,
            subtitle: t.subject_specialty || t.email || null,
            href: "/teachers",
        });
    }

    const staffRows = (staffsRes.data || []) as unknown as StaffSearchRow[];
    for (const s of staffRows) {
        add({
            type: "staff",
            id: s.id,
            title: s.name,
            subtitle: s.designation || s.email || "Staff",
            href: "/administration/staff",
        });
    }

    const classRows = (classesRes.data || []) as unknown as NamedRow[];
    for (const c of classRows) {
        add({
            type: "class",
            id: c.id,
            title: c.name,
            subtitle: "Class",
            href: "/classes",
        });
    }

    const subjectRows = (subjectsRes.data || []) as unknown as NamedRow[];
    for (const s of subjectRows) {
        add({
            type: "subject",
            id: s.id,
            title: s.name,
            subtitle: "Subject",
            href: "/subjects",
        });
    }

    const examRows = (examsRes.data || []) as unknown as ExamRow[];
    for (const e of examRows) {
        add({
            type: "exam",
            id: e.id,
            title: e.name,
            subtitle: e.exam_type || "Exam",
            href: "/exams",
        });
    }

    const noticeRows = (noticesRes.data || []) as unknown as NoticeRow[];
    for (const n of noticeRows) {
        add({
            type: "notice",
            id: n.id,
            title: n.title,
            subtitle: "Notice",
            href: "/administration/notice",
        });
    }

        const results = [...byId.values()].slice(0, 24);

        return NextResponse.json({ results });
    } catch (err: unknown) {
        return NextResponse.json(
            { error: sanitizeApiError(err, "Search failed") },
            { status: 500 }
        );
    }
}

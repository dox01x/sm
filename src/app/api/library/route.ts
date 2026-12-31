import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAssignedClasses, requireRole, sanitizeApiError } from "@/lib/api-auth";
import { getDhakaDateString } from "@/lib/date-utils";
import { compareStudentRoll } from "@/lib/class-normalization";
import { sortByEnglishName } from "@/lib/utils";

export const dynamic = "force-dynamic";

const bookSchema = z.object({
  entity: z.literal("book"),
  title: z.string().trim().min(1).max(200),
  author: z.string().trim().max(150).optional().default(""),
  isbn: z.string().trim().max(40).optional().default(""),
  category: z.string().trim().max(80).optional().default("General"),
  shelf_code: z.string().trim().max(40).optional().default(""),
  total_copies: z.number().int().min(1).max(1000).default(1),
});

const issueSchema = z.object({
  entity: z.literal("issue"),
  book_id: z.string().uuid(),
  borrower_type: z.enum(["student", "teacher", "staff"]).default("student"),
  student_id: z.string().uuid().optional().nullable(),
  teacher_id: z.string().uuid().optional().nullable(),
  borrower_name: z.string().trim().min(1).max(150),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().trim().max(300).optional().default(""),
});

const returnSchema = z.object({
  issue_id: z.string().uuid(),
  status: z.enum(["returned", "lost"]).default("returned"),
  fine_amount: z.number().min(0).default(0),
  notes: z.string().trim().max(300).optional(),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET() {
  try {
    const auth = await requireRole(["super_admin", "admin", "class_teacher"]);
    if (auth instanceof NextResponse) return auth;

    const db = auth.supabase as unknown as DynamicDb;

    let assignedPairs: Set<string> | null = null;
    let assignedClassIds: string[] | null = null;
    if (auth.role === "class_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedClasses(
        auth.supabase,
        auth.user.id
      );
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify class assignments") },
          { status: 500 }
        );
      }
      assignedClassIds = Array.from(new Set(assigned.map((a) => a.class_id)));
      assignedPairs = new Set(assigned.map((a) => `${a.class_id}:${a.section_id}`));
    }

    let studentsQuery = db
      .from("students")
      .select("id, name, roll, class_id, section_id, classes(name)")
      .or("status.is.null,status.eq.active")
      .order("name")
      .limit(1000);
    if (assignedClassIds) {
      if (assignedClassIds.length === 0) {
        const booksOnly = await db.from("library_books").select("*").order("title");
        if (booksOnly.error) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(booksOnly.error, "Failed to load library data") },
            { status: 500 }
          );
        }
        return NextResponse.json({
          success: true,
          books: booksOnly.data ?? [],
          issues: [],
          students: [],
          teachers: [],
        });
      }
      studentsQuery = studentsQuery.in("class_id", assignedClassIds);
    }

    const [booksRes, studentsRes, teachersRes] = await Promise.all([
      db.from("library_books").select("*").order("title"),
      studentsQuery,
      auth.role === "class_teacher"
        ? Promise.resolve({ data: [], error: null })
        : db.from("teachers").select("id, name").order("name"),
    ]);

    const firstMetaErr = booksRes.error || studentsRes.error || teachersRes.error;
    if (firstMetaErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstMetaErr, "Failed to load library data") },
        { status: 500 }
      );
    }

    const scopedStudents = assignedPairs
      ? ((studentsRes.data ?? []) as Array<{ id: string; class_id?: string | null; section_id?: string | null; roll?: string | null }>).filter(
          (s) => Boolean(s.class_id && s.section_id && assignedPairs!.has(`${s.class_id}:${s.section_id}`))
        )
      : (studentsRes.data ?? []);

    let issuesData: unknown[] = [];
    if (auth.role === "class_teacher") {
      const allowedStudentIds = scopedStudents.map((s: { id: string }) => s.id);
      if (allowedStudentIds.length > 0) {
        const issuesRes = await db
          .from("library_issues")
          .select("*, library_books(title, author, shelf_code)")
          .eq("borrower_type", "student")
          .in("student_id", allowedStudentIds)
          .order("created_at", { ascending: false })
          .limit(300);
        if (issuesRes.error) {
          return NextResponse.json(
            { success: false, error: sanitizeApiError(issuesRes.error, "Failed to load library data") },
            { status: 500 }
          );
        }
        issuesData = issuesRes.data ?? [];
      }
    } else {
      const issuesRes = await db
        .from("library_issues")
        .select("*, library_books(title, author, shelf_code)")
        .order("created_at", { ascending: false })
        .limit(300);
      if (issuesRes.error) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(issuesRes.error, "Failed to load library data") },
          { status: 500 }
        );
      }
      issuesData = issuesRes.data ?? [];
    }

    const sortedStudents = [...scopedStudents].sort((a, b) =>
      compareStudentRoll((a as { roll?: string | null }).roll, (b as { roll?: string | null }).roll)
    );
    const sortedTeachers = sortByEnglishName(
      (teachersRes.data ?? []) as Array<{ id: string; name: string }>
    );

    return NextResponse.json({
      success: true,
      books: booksRes.data ?? [],
      issues: issuesData,
      students: sortedStudents,
      teachers: sortedTeachers,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load library data") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const raw = await request.json().catch(() => null);
    const db = auth.supabase as unknown as DynamicDb;

    if (raw?.entity === "book") {
      const parsed = bookSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid book payload" },
          { status: 400 }
        );
      }
      const { entity: _e, ...fields } = parsed.data;
      void _e;
      const { data, error } = await db
        .from("library_books")
        .insert({ ...fields, available_copies: fields.total_copies })
        .select("*")
        .single();
      if (error) {
        return NextResponse.json({ success: false, error: sanitizeApiError(error, "Failed to add book") }, { status: 500 });
      }
      return NextResponse.json({ success: true, book: data }, { status: 201 });
    }

    if (raw?.entity === "issue") {
      const parsed = issueSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message || "Invalid issue payload" },
          { status: 400 }
        );
      }
      const d = parsed.data;
      const { data: book } = await db
        .from("library_books")
        .select("id, available_copies")
        .eq("id", d.book_id)
        .maybeSingle();

      if (!book) {
        return NextResponse.json({ success: false, error: "Book not found" }, { status: 404 });
      }
      if (Number(book.available_copies) <= 0) {
        return NextResponse.json({ success: false, error: "No available copies left for this book" }, { status: 409 });
      }

      const { data: issue, error } = await db
        .from("library_issues")
        .insert({
          book_id: d.book_id,
          borrower_type: d.borrower_type,
          student_id: d.borrower_type === "student" ? d.student_id || null : null,
          teacher_id: d.borrower_type === "teacher" ? d.teacher_id || null : null,
          borrower_name: d.borrower_name,
          issue_date: getDhakaDateString(),
          due_date: d.due_date,
          status: "issued",
          notes: d.notes,
        })
        .select("*")
        .single();

      if (error) {
        return NextResponse.json({ success: false, error: sanitizeApiError(error, "Failed to issue book") }, { status: 500 });
      }

      await db
        .from("library_books")
        .update({ available_copies: Math.max(0, Number(book.available_copies) - 1) })
        .eq("id", d.book_id);

      return NextResponse.json({ success: true, issue }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: "Unsupported entity" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Library operation failed") },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const parsed = returnSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Invalid return payload" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    const { data: existing } = await db
      .from("library_issues")
      .select("id, book_id, status")
      .eq("id", parsed.data.issue_id)
      .maybeSingle();

    if (!existing || existing.status !== "issued") {
      return NextResponse.json({ success: false, error: "Active book issue not found" }, { status: 404 });
    }

    const { error } = await db
      .from("library_issues")
      .update({
        status: parsed.data.status,
        return_date: getDhakaDateString(),
        fine_amount: parsed.data.fine_amount,
        notes: parsed.data.notes ?? undefined,
      })
      .eq("id", existing.id);

    if (error) {
      return NextResponse.json({ success: false, error: sanitizeApiError(error, "Failed to update issue") }, { status: 500 });
    }

    if (parsed.data.status === "returned") {
      const { data: book } = await db
        .from("library_books")
        .select("available_copies, total_copies")
        .eq("id", existing.book_id)
        .maybeSingle();
      if (book) {
        await db
          .from("library_books")
          .update({
            available_copies: Math.min(Number(book.total_copies), Number(book.available_copies) + 1),
          })
          .eq("id", existing.book_id);
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to process book return") },
      { status: 500 }
    );
  }
}

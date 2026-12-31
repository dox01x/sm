import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getAssignedClasses,
  getAssignedSubjects,
  requireRole,
  sanitizeApiError,
} from "@/lib/api-auth";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

const createMaterialSchema = z.object({
  material_type: z.enum(["homework", "syllabus", "lesson_plan"]),
  class_id: z.string().uuid(),
  section_id: z.string().uuid().optional().nullable(),
  subject_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(2).max(4000),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  academic_year: z.string().trim().max(16).optional().default(""),
  attachment_url: z
    .string()
    .trim()
    .max(500)
    .optional()
    .default("")
    .refine(
      (val) => !val || /^https?:\/\//i.test(val),
      "Attachment URL must start with http:// or https://"
    ),
  is_published: z.boolean().default(true),
});

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "class_teacher",
      "subject_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type")?.trim() || "";
    const classId = searchParams.get("class_id")?.trim() || "";
    const db = auth.supabase as unknown as DynamicDb;

    let allowedClassIds: string[] | null = null;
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
      allowedClassIds = Array.from(new Set(assigned.map((a) => a.class_id)));
      if (allowedClassIds.length === 0) {
        return NextResponse.json({ success: true, materials: [], classes: [], sections: [], subjects: [] });
      }
      if (classId && isUuid(classId) && !allowedClassIds.includes(classId)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    } else if (auth.role === "subject_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedSubjects(
        auth.supabase,
        auth.user.id
      );
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify subject assignments") },
          { status: 500 }
        );
      }
      allowedClassIds = Array.from(new Set(assigned.map((a) => a.class_id)));
      if (allowedClassIds.length === 0) {
        return NextResponse.json({ success: true, materials: [], classes: [], sections: [], subjects: [] });
      }
      if (classId && isUuid(classId) && !allowedClassIds.includes(classId)) {
        return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
      }
    }

    let query = db
      .from("academic_materials")
      .select("*, classes(id, name), sections(id, name), subjects(id, name)")
      .order("created_at", { ascending: false })
      .limit(300);

    if (allowedClassIds) {
      query = query.in("class_id", allowedClassIds);
    }
    if (type && ["homework", "syllabus", "lesson_plan"].includes(type)) {
      query = query.eq("material_type", type);
    }
    if (classId && isUuid(classId)) {
      query = query.eq("class_id", classId);
    }

    let classesQ = db.from("classes").select("id, name").order("numeric_value");
    let sectionsQ = db.from("sections").select("id, name, class_id").order("name");
    let subjectsQ = db.from("subjects").select("id, name, class_id").order("name");
    if (allowedClassIds) {
      classesQ = classesQ.in("id", allowedClassIds);
      sectionsQ = sectionsQ.in("class_id", allowedClassIds);
      subjectsQ = subjectsQ.in("class_id", allowedClassIds);
    }

    const [materialsRes, classesRes, sectionsRes, subjectsRes] = await Promise.all([
      query,
      classesQ,
      sectionsQ,
      subjectsQ,
    ]);

    const firstErr =
      materialsRes.error || classesRes.error || sectionsRes.error || subjectsRes.error;
    if (firstErr) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(firstErr, "Failed to load study materials") },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      materials: materialsRes.data ?? [],
      classes: classesRes.data ?? [],
      sections: sectionsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load study materials") },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "class_teacher",
      "subject_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const parsed = createMaterialSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message || "Invalid material payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const db = auth.supabase as unknown as DynamicDb;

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
      if (!d.section_id) {
        return NextResponse.json(
          { success: false, error: "Section is required when publishing materials as a class teacher" },
          { status: 400 }
        );
      }
      const allowed = assigned.some(
        (a) => a.class_id === d.class_id && a.section_id === d.section_id
      );
      if (!allowed) {
        return NextResponse.json(
          { success: false, error: "Forbidden — you can only publish materials for your assigned class/section" },
          { status: 403 }
        );
      }
    } else if (auth.role === "subject_teacher") {
      const { data: assigned, error: assignErr } = await getAssignedSubjects(
        auth.supabase,
        auth.user.id
      );
      if (assignErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(assignErr, "Failed to verify subject assignments") },
          { status: 500 }
        );
      }
      if (!d.subject_id) {
        return NextResponse.json(
          { success: false, error: "Subject is required when publishing materials as a subject teacher" },
          { status: 400 }
        );
      }
      const allowed = assigned.some(
        (a) =>
          a.class_id === d.class_id &&
          a.subject_id === d.subject_id &&
          (a.section_id === null || a.section_id === d.section_id)
      );
      if (!allowed) {
        return NextResponse.json(
          { success: false, error: "Forbidden — you can only publish materials for your assigned class, section, and subject" },
          { status: 403 }
        );
      }
    }
    const { data: profile } = await db
      .from("profiles")
      .select("full_name")
      .eq("id", auth.user.id)
      .maybeSingle();

    const { data, error } = await db
      .from("academic_materials")
      .insert({
        material_type: d.material_type,
        class_id: d.class_id,
        section_id: d.section_id || null,
        subject_id: d.subject_id || null,
        title: d.title,
        description: d.description,
        due_date: d.due_date || null,
        academic_year: d.academic_year || String(new Date().getFullYear()),
        attachment_url: d.attachment_url,
        is_published: d.is_published,
        created_by: auth.synthetic ? null : auth.user.id,
        created_by_name: profile?.full_name || "Teacher",
      })
      .select("*, classes(id, name), sections(id, name), subjects(id, name)")
      .single();

    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to publish material") },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, material: data }, { status: 201 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to publish material") },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireRole([
      "super_admin",
      "admin",
      "class_teacher",
      "subject_teacher",
    ]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim() || "";
    if (!isUuid(id)) {
      return NextResponse.json({ success: false, error: "Valid ID required" }, { status: 400 });
    }

    const db = auth.supabase as unknown as DynamicDb;
    if (auth.role === "class_teacher" || auth.role === "subject_teacher") {
      const { data: existing, error: fetchErr } = await db
        .from("academic_materials")
        .select("id, created_by")
        .eq("id", id)
        .maybeSingle();
      if (fetchErr) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(fetchErr, "Failed to verify material ownership") },
          { status: 500 }
        );
      }
      if (!existing) {
        return NextResponse.json({ success: false, error: "Material not found" }, { status: 404 });
      }
      if (existing.created_by !== auth.user.id) {
        return NextResponse.json(
          { success: false, error: "Forbidden — you can only delete materials that you published" },
          { status: 403 }
        );
      }
    }

    let deleteQuery = db.from("academic_materials").delete().eq("id", id);
    if (auth.role === "class_teacher" || auth.role === "subject_teacher") {
      deleteQuery = deleteQuery.eq("created_by", auth.user.id);
    }
    const { error } = await deleteQuery;
    if (error) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Failed to delete material") },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to delete material") },
      { status: 500 }
    );
  }
}

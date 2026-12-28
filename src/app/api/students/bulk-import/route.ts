import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { checkDistributedRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function normalizeGenderForDb(raw: string): "Male" | "Female" | "" {
  const lowered = raw.trim().toLowerCase();
  if (lowered === "male" || lowered === "m" || lowered === "boy") return "Male";
  if (lowered === "female" || lowered === "f" || lowered === "girl") return "Female";
  return "";
}

const importRowSchema = z.object({
  name: z.string().trim().min(1).max(120),
  class_name: z.string().trim().min(1).max(80),
  section_name: z.string().trim().max(40).optional().default("A"),
  roll: z.string().trim().min(1).max(20),
  gender: z
    .string()
    .trim()
    .optional()
    .default("Male")
    .transform((v) => normalizeGenderForDb(v)),
  father_name: z.string().trim().max(120).optional().default(""),
  mother_name: z.string().trim().max(120).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  academic_year: z.string().trim().min(4).max(16),
  fees_start_month: z.number().int().min(1).max(12).default(1),
});

const bulkSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(500),
});

export async function POST(req: Request) {
  const auth = await requireRole(["super_admin", "admin"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `students_bulk_import:${auth.user.id}`,
    maxAttempts: 10,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many bulk import requests. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  const parsed = bulkSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid CSV import rows" }, { status: 400 });
  }

  const db = auth.supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const [classesRes, sectionsRes] = await Promise.all([
    db.from("classes").select("id, name"),
    db.from("sections").select("id, name, class_id"),
  ]);

  if (classesRes.error || sectionsRes.error) {
    return NextResponse.json(
      { error: sanitizeApiError(classesRes.error || sectionsRes.error, "Failed to load classes and sections") },
      { status: 500 }
    );
  }

  const classMap = new Map<string, string>();
  for (const c of (classesRes.data ?? []) as Array<{ id: string; name: string }>) {
    classMap.set(c.name.trim().toLowerCase(), c.id);
  }
  const sectionMap = new Map<string, string>();
  for (const s of (sectionsRes.data ?? []) as Array<{ id: string; name: string; class_id: string }>) {
    sectionMap.set(`${s.class_id}:${s.name.trim().toLowerCase()}`, s.id);
  }

  const inserted: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < parsed.data.rows.length; i++) {
    const r = parsed.data.rows[i];
    const classId = classMap.get(r.class_name.toLowerCase());
    if (!classId) {
      errors.push(`Row ${i + 1}: Class "${r.class_name}" not found.`);
      continue;
    }
    const sectionId =
      sectionMap.get(`${classId}:${r.section_name.toLowerCase()}`) ||
      Array.from(sectionMap.entries()).find(([k]) => k.startsWith(`${classId}:`))?.[1] ||
      null;

    if (!sectionId) {
      errors.push(`Row ${i + 1}: No section configured for class "${r.class_name}".`);
      continue;
    }

    const { data, error } = await db
      .from("students")
      .insert({
        name: r.name,
        class_id: classId,
        section_id: sectionId,
        roll: r.roll,
        gender: r.gender,
        father_name: r.father_name || null,
        mother_name: r.mother_name || null,
        phone: r.phone || null,
        academic_year: r.academic_year,
        fees_start_month: r.fees_start_month,
        status: "active",
        enrolled_in_academic: true,
      })
      .select("id")
      .single();

    if (error) {
      const safeMsg =
        error.code === "23505"
          ? "Duplicate roll number or student ID in this class and section."
          : sanitizeApiError(error, "Could not import student row.");
      errors.push(`Row ${i + 1} (${r.name}): ${safeMsg}`);
    } else if (data?.id) {
      inserted.push(data.id);
    }
  }

  try {
    await auth.supabase.rpc("write_activity_log" as never, {
      p_action: "BULK_IMPORT",
      p_module: "students",
      p_target_table: "students",
      p_target_id: "bulk",
      p_summary: `Bulk imported ${inserted.length} student(s) (${errors.length} failed).`,
      p_metadata: {
        imported_count: inserted.length,
        failed_count: errors.length,
        total_rows: parsed.data.rows.length,
      },
    } as never);
  } catch {
    // Best-effort audit logging
  }

  return NextResponse.json({
    success: true,
    imported_count: inserted.length,
    failed_count: errors.length,
    errors: errors.slice(0, 25),
  });
}

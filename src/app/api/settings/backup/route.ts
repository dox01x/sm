import { NextRequest, NextResponse } from "next/server";
import type { PostgrestError } from "@supabase/supabase-js";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { getDhakaDateString } from "@/lib/date-utils";
import { csvEscape } from "@/lib/csv";

export const dynamic = "force-dynamic";

interface BackupTableDef {
  key: string;
  label: string;
  group: "Academic" | "Examination" | "Finance" | "Administration" | "Campus";
}

const EXPORTABLE_TABLES: readonly BackupTableDef[] = [
  { key: "school_info", label: "Institution Profile", group: "Administration" },
  { key: "classes", label: "Classes", group: "Academic" },
  { key: "sections", label: "Sections", group: "Academic" },
  { key: "subjects", label: "Subjects", group: "Academic" },
  { key: "students", label: "Students", group: "Academic" },
  { key: "teachers", label: "Teachers", group: "Academic" },
  { key: "staffs", label: "Office Staff", group: "Administration" },
  { key: "admission_applications", label: "Online Admissions", group: "Academic" },
  { key: "attendance_records", label: "Student Attendance", group: "Academic" },
  { key: "staff_attendance_records", label: "Staff Attendance", group: "Administration" },
  { key: "class_routines", label: "Class Routines", group: "Academic" },
  { key: "exams", label: "Examinations", group: "Examination" },
  { key: "exam_subject_config", label: "Exam Subject Config", group: "Examination" },
  { key: "marks", label: "Student Marks", group: "Examination" },
  { key: "results", label: "Exam Results", group: "Examination" },
  { key: "fee_structure", label: "Fee Structures", group: "Finance" },
  { key: "student_fee_discounts", label: "Fee Discounts & Waivers", group: "Finance" },
  { key: "tuition_payments", label: "Tuition Payments & Receipts", group: "Finance" },
  { key: "expense_entries", label: "Expenses", group: "Finance" },
  { key: "notices", label: "Notices", group: "Administration" },
  { key: "leave_requests", label: "Leave Requests", group: "Administration" },
  { key: "hostel_rooms", label: "Hostel Rooms", group: "Campus" },
  { key: "hostel_allocations", label: "Hostel Allocations", group: "Campus" },
  { key: "hifz_progress_logs", label: "Hifz & Nazera Logs", group: "Campus" },
  { key: "transport_vehicles", label: "Transport Vehicles", group: "Campus" },
  { key: "transport_routes", label: "Transport Routes", group: "Campus" },
  { key: "transport_assignments", label: "Transport Assignments", group: "Campus" },
  { key: "academic_materials", label: "Homework & Syllabus", group: "Campus" },
  { key: "library_books", label: "Library Books", group: "Campus" },
  { key: "library_issues", label: "Library Circulation", group: "Campus" },
  { key: "inventory_items", label: "Inventory Stock", group: "Campus" },
  { key: "student_discipline_health_logs", label: "Discipline & Health Logs", group: "Campus" },
] as const;

const ALLOWED_TABLE_KEYS = new Set(EXPORTABLE_TABLES.map((t) => t.key));

interface DynamicDb {
  from: (table: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") {
    return csvEscape(JSON.stringify(val));
  }
  return csvEscape(val as string | number | boolean);
}

async function fetchTableDeterministically(
  db: DynamicDb,
  tableKey: string
): Promise<{ data: Record<string, unknown>[] | null; error: PostgrestError | null }> {
  const ordered = await fetchAllPages<Record<string, unknown>>((from, to) =>
    db.from(tableKey).select("*").order("id", { ascending: true }).range(from, to) as PromiseLike<{
      data: Record<string, unknown>[] | null;
      error: PostgrestError | null;
    }>
  );
  if (!ordered.error) return ordered;
  if (ordered.error.code === "42703" || String(ordered.error.message || "").includes("id")) {
    return fetchAllPages<Record<string, unknown>>((from, to) =>
      db.from(tableKey).select("*").range(from, to) as PromiseLike<{
        data: Record<string, unknown>[] | null;
        error: PostgrestError | null;
      }>
    );
  }
  return ordered;
}

function rowsToCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";
  const headerSet = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(r)) headerSet.add(k);
  }
  const headers = Array.from(headerSet);
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(",")),
  ];
  return lines.join("\n");
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin"]);
    if (auth instanceof NextResponse) return auth;

    let db: DynamicDb;
    try {
      db = createAdminClient() as unknown as DynamicDb;
    } catch {
      db = auth.supabase as unknown as DynamicDb;
    }

    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "summary").trim().toLowerCase();

    if (format === "summary") {
      const counts = await Promise.all(
        EXPORTABLE_TABLES.map(async (t) => {
          try {
            const { count, error } = await db
              .from(t.key)
              .select("*", { count: "exact", head: true });
            if (error) {
              return { ...t, count: 0, available: false };
            }
            return { ...t, count: count ?? 0, available: true };
          } catch {
            return { ...t, count: 0, available: false };
          }
        })
      );
      return NextResponse.json({ success: true, tables: counts });
    }

    const todayIso = getDhakaDateString();

    if (format === "csv") {
      const tableKey = (searchParams.get("table") || "").trim();
      if (!ALLOWED_TABLE_KEYS.has(tableKey)) {
        return NextResponse.json({ success: false, error: "Invalid table requested" }, { status: 400 });
      }
      const { data, error } = await fetchTableDeterministically(db, tableKey);
      if (error) {
        return NextResponse.json(
          { success: false, error: sanitizeApiError(error, `Failed to export ${tableKey}`) },
          { status: 500 }
        );
      }

      const csv = rowsToCsv(data ?? []);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="bmm-${tableKey}-${todayIso}.csv"`,
        },
      });
    }

    if (format === "json") {
      const rawTables = (searchParams.get("tables") || "").trim();
      const selectedKeys = rawTables
        ? rawTables
            .split(",")
            .map((s) => s.trim())
            .filter((k) => ALLOWED_TABLE_KEYS.has(k))
        : EXPORTABLE_TABLES.map((t) => t.key);

      if (selectedKeys.length === 0) {
        return NextResponse.json({ success: false, error: "No valid tables selected" }, { status: 400 });
      }

      const tablesData: Record<string, Record<string, unknown>[]> = {};
      const rowCounts: Record<string, number> = {};

      for (const key of selectedKeys) {
        try {
          const { data, error } = await fetchTableDeterministically(db, key);
          if (!error && data) {
            tablesData[key] = data;
            rowCounts[key] = data.length;
          }
        } catch {
          // Skip unmigrated optional tables cleanly
        }
      }

      try {
        await auth.supabase.rpc(
          "write_activity_log" as never,
          {
            p_action: "EXPORT",
            p_module: "settings",
            p_target_table: "backup",
            p_target_id: todayIso,
            p_summary: `Exported institutional JSON backup (${Object.keys(tablesData).length} tables).`,
            p_metadata: { rowCounts },
          } as never
        );
      } catch {
        // Best-effort audit log
      }

      const payload = {
        institution: "Basurhat Model Madrasah",
        exported_at: new Date().toISOString(),
        exported_by: auth.user.email || auth.user.id,
        table_counts: rowCounts,
        data: tablesData,
      };

      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="basurhat-madrasah-backup-${todayIso}.json"`,
        },
      });
    }

    return NextResponse.json({ success: false, error: "Unsupported backup format" }, { status: 400 });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Backup export failed") },
      { status: 500 }
    );
  }
}

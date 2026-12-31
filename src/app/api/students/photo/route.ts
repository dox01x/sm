import { NextRequest, NextResponse } from "next/server";
import {
  getAssignedClasses,
  getAssignedSubjects,
  requireRole,
  sanitizeApiError,
} from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  PORTAL_SESSION_COOKIE,
  isPortalSessionVersionValid,
  verifyPortalSessionPayload,
} from "@/lib/portal-session";
import { escapeLikePattern } from "@/lib/utils";

export const dynamic = "force-dynamic";

const STUDENT_PHOTO_PATH_RE = /^students\/([A-Za-z0-9_-]+)\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function contentTypeForPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

/**
 * Serves private minor student photos from the `student-photos` bucket strictly
 * to authorized staff (scoped for class_teacher/subject_teacher) or the student's
 * own verified guardian portal session.
 */
export async function GET(request: NextRequest) {
  try {
    const rawPath = (request.nextUrl.searchParams.get("path") || "").trim();
    const match = STUDENT_PHOTO_PATH_RE.exec(rawPath);
    if (!match || rawPath.includes("..")) {
      return NextResponse.json({ error: "Invalid photo path" }, { status: 400 });
    }
    const folderKey = match[1];
    const adminDb = createAdminClient();

    // 1. Check authenticated staff session first
    const staffAuth = await requireRole([
      "super_admin",
      "admin",
      "exam_controller",
      "accountant",
      "class_teacher",
      "subject_teacher",
    ]);

    if (!(staffAuth instanceof NextResponse)) {
      if (staffAuth.role === "class_teacher" || staffAuth.role === "subject_teacher") {
        // Resolve the student owning this photo path (by folder UUID or photo_url match)
        const targetStudentQuery = UUID_RE.test(folderKey)
          ? adminDb
              .from("students")
              .select("id, class_id, section_id")
              .eq("id", folderKey)
              .maybeSingle()
          : adminDb
              .from("students")
              .select("id, class_id, section_id")
              .ilike("photo_url", `%${escapeLikePattern(rawPath)}%`)
              .limit(1)
              .maybeSingle();

        const { data: studentRow } = await targetStudentQuery;
        if (!studentRow) {
          return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        if (staffAuth.role === "class_teacher") {
          const { data: assigned, error: assignErr } = await getAssignedClasses(
            staffAuth.supabase,
            staffAuth.user.id
          );
          if (
            assignErr ||
            !assigned.some(
              (a) => a.class_id === studentRow.class_id && a.section_id === studentRow.section_id
            )
          ) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
        } else {
          const { data: assigned, error: assignErr } = await getAssignedSubjects(
            staffAuth.supabase,
            staffAuth.user.id
          );
          if (
            assignErr ||
            !assigned.some(
              (a) =>
                a.class_id === studentRow.class_id &&
                (a.section_id === null || a.section_id === studentRow.section_id)
            )
          ) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
          }
        }
      }
    } else {
      // 2. Fallback: verified student/guardian portal session accessing own photo only
      const portalCookie = request.cookies.get(PORTAL_SESSION_COOKIE)?.value;
      const portalSession = verifyPortalSessionPayload(portalCookie);
      if (
        !portalSession ||
        !(await isPortalSessionVersionValid(adminDb, portalSession))
      ) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const { data: ownStudent } = await adminDb
        .from("students")
        .select("id, photo_url")
        .eq("id", portalSession.studentId)
        .maybeSingle();

      const ownsFolder = folderKey === portalSession.studentId;
      const ownsUrl = Boolean(
        ownStudent?.photo_url &&
          (ownStudent.photo_url.includes(rawPath) ||
            ownStudent.photo_url.includes(encodeURIComponent(rawPath)))
      );
      if (!ownsFolder && !ownsUrl) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const { data: fileBlob, error: downloadErr } = await adminDb.storage
      .from("student-photos")
      .download(rawPath);

    if (downloadErr || !fileBlob) {
      return NextResponse.json({ error: "Photo not found" }, { status: 404 });
    }

    const buffer = await fileBlob.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentTypeForPath(rawPath),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: sanitizeApiError(err, "Failed to load student photo") },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Generates a short-lived signed URL for an admission attachment stored in
 * the private `attachments` bucket. Restricted to super_admin and admin.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await requireRole(["super_admin", "admin"]);
    if (auth instanceof NextResponse) return auth;

    const { searchParams } = new URL(request.url);
    const rawPath = (searchParams.get("path") || "").trim();

    if (
      !rawPath ||
      !/^admissions\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(rawPath) ||
      rawPath.includes("..")
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid attachment path" },
        { status: 400 }
      );
    }

    const adminDb = createAdminClient();
    const { data, error } = await adminDb.storage
      .from("attachments")
      .createSignedUrl(rawPath, 300);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { success: false, error: sanitizeApiError(error, "Attachment not found") },
        { status: 404 }
      );
    }

    if (searchParams.get("redirect") === "1") {
      return NextResponse.redirect(data.signedUrl);
    }

    return NextResponse.json({ success: true, url: data.signedUrl });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: sanitizeApiError(err, "Failed to load attachment") },
      { status: 500 }
    );
  }
}

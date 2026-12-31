import { NextResponse } from "next/server";
import type { PostgrestError, User } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole, sanitizeApiError } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/supabase/fetch-all";
import { checkDistributedRateLimit } from "@/lib/rate-limit";
import {
  createUserSchema,
  deleteUserSchema,
  formatZodError,
  updateUserSchema,
} from "@/lib/schemas/api";

interface UserProfileRow {
  id: string;
  role: string;
  full_name: string | null;
  updated_at: string;
}

interface ClassTeacherAssignmentRow {
  user_id: string;
  class_id: string;
  section_id: string;
  classes?: { name: string } | null;
  sections?: { name: string } | null;
}

interface SubjectTeacherAssignmentRow {
  user_id: string;
  class_id: string;
  subject_id: string;
  section_id?: string | null;
  classes?: { name: string } | null;
  subjects?: { name: string } | null;
}

/** Helper: initialize Supabase admin client with a clear 503 if server credentials are missing */
function getAdminClient():
  | { admin: ReturnType<typeof createAdminClient> }
  | { response: NextResponse } {
  try {
    return { admin: createAdminClient() };
  } catch (err) {
    console.error("[Users API] Admin client initialization failed:", err);
    return {
      response: NextResponse.json(
        { error: "User management is unavailable: server admin credentials are not configured." },
        { status: 503 }
      ),
    };
  }
}

/**
 * GET /api/users — list all users with profiles
 */
export async function GET() {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;
  const { admin } = adminResult;

  // Paginate auth users so >1,000 accounts are never silently truncated
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const {
      data: { users: pageUsers },
      error: authError,
    } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (authError) {
      return NextResponse.json(
        { error: sanitizeApiError(authError, "Failed to load users") },
        { status: 500 }
      );
    }
    const batch = pageUsers || [];
    users.push(...batch);
    if (batch.length < 1000) break;
  }

  // Get all profiles with pagination helper
  const { data: rawProfiles, error: profileErr } = await fetchAllPages<UserProfileRow>((from, to) =>
    admin
      .from("profiles")
      .select("id, role, full_name, updated_at")
      .order("id", { ascending: true })
      .range(from, to) as unknown as PromiseLike<{
      data: UserProfileRow[] | null;
      error: PostgrestError | null;
    }>
  );
  if (profileErr) {
    return NextResponse.json(
      { error: sanitizeApiError(profileErr, "Failed to load user profiles") },
      { status: 500 }
    );
  }
  const profiles = rawProfiles || [];
  const profileMap = new Map<string, UserProfileRow>(profiles.map((p) => [p.id, p]));

  // Get class teacher assignments with pagination helper
  const assignmentMap = new Map<string, ClassTeacherAssignmentRow[]>();
  try {
    const { data: rawAssignments, error: assignErr } = await fetchAllPages<ClassTeacherAssignmentRow>(
      (from, to) =>
        admin
          .from("class_teacher_assignments")
          .select("user_id, class_id, section_id, classes ( name ), sections ( name )")
          .order("user_id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: ClassTeacherAssignmentRow[] | null;
          error: PostgrestError | null;
        }>
    );
    if (assignErr) {
      console.error("[Users GET] assignments load error:", assignErr);
    }
    const assignments = rawAssignments || [];
    assignments.forEach((a) => {
      const uid = a.user_id;
      if (!assignmentMap.has(uid)) assignmentMap.set(uid, []);
      assignmentMap.get(uid)!.push(a);
    });
  } catch {
    // Table may not exist yet
  }

  // Get subject teacher assignments
  const subjectAssignmentMap = new Map<string, SubjectTeacherAssignmentRow[]>();
  try {
    const adminDyn = admin as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data: rawSubAssignments } = await adminDyn
      .from("subject_teacher_assignments")
      .select("user_id, class_id, subject_id, section_id, classes ( name ), subjects ( name )")
      .limit(1000);
    for (const a of (rawSubAssignments || []) as SubjectTeacherAssignmentRow[]) {
      if (!subjectAssignmentMap.has(a.user_id)) subjectAssignmentMap.set(a.user_id, []);
      subjectAssignmentMap.get(a.user_id)!.push(a);
    }
  } catch {
    // Table may not exist yet before migration
  }

  const result = users.map((u) => {
    const profile = profileMap.get(u.id);
    return {
      id: u.id,
      email: u.email,
      role: profile?.role || "unassigned",
      full_name: profile?.full_name || "",
      created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at,
      assignments: (assignmentMap.get(u.id) || []).map((a) => ({
        class_id: a.class_id,
        section_id: a.section_id,
        class_name: a.classes?.name || "",
        section_name: a.sections?.name || "",
      })),
      subject_assignments: (subjectAssignmentMap.get(u.id) || []).map((a) => ({
        class_id: a.class_id,
        subject_id: a.subject_id,
        section_id: a.section_id ?? null,
        class_name: a.classes?.name || "",
        subject_name: a.subjects?.name || "",
      })),
    };
  });

  return NextResponse.json(result);
}

/**
 * POST /api/users — create a new user
 * Body: { email, password, role, full_name, assignments?: [{class_id, section_id}] }
 */
export async function POST(request: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `users_write:user:${auth.user.id}`,
    maxAttempts: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many user management requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = createUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { email, password, role, full_name, assignments, subject_assignments } = parsed.data;
  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;
  const { admin } = adminResult;

  // Create auth user
  const { data: newUser, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });

  if (createError || !newUser.user) {
    const rawMsg = createError?.message || "";
    const status = rawMsg.toLowerCase().includes("already") ? 409 : 400;
    const safeMsg = status === 409 ? "A user with this email already exists" : sanitizeApiError(createError, "Failed to create user");
    return NextResponse.json({ error: safeMsg }, { status });
  }

  // Update profile role (roll back auth.users row on failure to prevent orphan accounts)
  const { error: profileError } = await admin.from("profiles").upsert({
    id: newUser.user.id,
    role,
    full_name,
  });

  if (profileError) {
    try {
      await admin.auth.admin.deleteUser(newUser.user.id);
    } catch (cleanupErr) {
      console.error("[Users POST] Failed to rollback orphan auth user:", cleanupErr);
    }
    return NextResponse.json(
      { error: sanitizeApiError(profileError, "Failed to create user profile") },
      { status: 500 }
    );
  }

  // If class_teacher, create assignments (roll back auth.users row on failure)
  if (role === "class_teacher" && assignments && assignments.length > 0) {
    const assignmentRows = assignments.map((a) => ({
      user_id: newUser.user.id,
      class_id: a.class_id,
      section_id: a.section_id,
    }));

    const { error: assignError } = await admin
      .from("class_teacher_assignments")
      .insert(assignmentRows);

    if (assignError) {
      try {
        await admin.auth.admin.deleteUser(newUser.user.id);
      } catch (cleanupErr) {
        console.error("[Users POST] Failed to rollback orphan auth user after assignment error:", cleanupErr);
      }
      return NextResponse.json(
        { error: sanitizeApiError(assignError, "Failed to assign classes to user") },
        { status: 500 }
      );
    }
  }

  // If subject_teacher, create subject assignments
  if (role === "subject_teacher" && subject_assignments && subject_assignments.length > 0) {
    const adminDyn = admin as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const subRows = subject_assignments.map((sa) => ({
      user_id: newUser.user.id,
      class_id: sa.class_id,
      subject_id: sa.subject_id,
      section_id: sa.section_id ?? null,
    }));
    const { error: subAssignError } = await adminDyn
      .from("subject_teacher_assignments")
      .insert(subRows);
    if (subAssignError) {
      console.error("[Users POST] subject_teacher_assignments insert failed:", subAssignError);
    }
  }

  try {
    await (admin as unknown as { from: (t: string) => { insert: (row: unknown) => Promise<unknown> } })
      .from("security_audit_logs")
      .insert({
        actor_id: auth.user.id,
        actor_role: "super_admin",
        action: "CREATE_USER",
        target_table: "profiles",
        target_id: newUser.user.id,
        metadata: { email, role, full_name },
      });
  } catch (auditErr) {
    console.warn("[Users POST] security audit log warning:", auditErr);
  }

  return NextResponse.json(
    {
      id: newUser.user.id,
      email: newUser.user.email,
      role,
      full_name,
    },
    { status: 201 }
  );
}

/**
 * PATCH /api/users — update user role or name
 * Body: { user_id, role?, full_name?, assignments?: [{class_id, section_id}] }
 */
export async function PATCH(request: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `users_write:user:${auth.user.id}`,
    maxAttempts: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many user management requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = updateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { user_id, role, full_name, assignments, subject_assignments } = parsed.data;

  // Prevent modifying own role (blocks super_admin self-demotion)
  if (user_id === auth.user.id && role && role !== "super_admin") {
    return NextResponse.json({ error: "Cannot change your own role" }, { status: 400 });
  }

  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;
  const { admin } = adminResult;

  // Snapshot previous role so we can protect the last super_admin and revoke active sessions
  let previousRole: string | null = null;
  if (role !== undefined || assignments !== undefined) {
    const { data: prevProfile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user_id)
      .maybeSingle();
    previousRole = prevProfile?.role ?? null;

    if (role !== undefined && previousRole === "super_admin" && role !== "super_admin") {
      const { count: superAdminCount } = await admin
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "super_admin");
      if ((superAdminCount ?? 0) <= 1) {
        return NextResponse.json(
          { error: "Cannot demote the last remaining Super Admin account" },
          { status: 400 }
        );
      }
    }
  }

  // Validate class teacher assignment eligibility BEFORE mutating profile or deleting existing assignments
  const effectiveRole = role ?? previousRole;
  if (assignments && assignments.length > 0 && effectiveRole !== "class_teacher") {
    return NextResponse.json(
      { error: "Class teacher assignments can only be saved for class_teacher accounts" },
      { status: 400 }
    );
  }

  // Update profile
  const updates: { role?: string; full_name?: string } = {};
  if (role !== undefined) updates.role = role;
  if (full_name !== undefined) updates.full_name = full_name;

  if (Object.keys(updates).length > 0) {
    const { data: updatedProfile, error } = await admin
      .from("profiles")
      .update(updates)
      .eq("id", user_id)
      .select("id")
      .maybeSingle();
    if (error) {
      const status = error.code === "22023" ? 400 : 500;
      return NextResponse.json(
        { error: sanitizeApiError(error, "Failed to update user profile") },
        { status }
      );
    }
    if (!updatedProfile) {
      return NextResponse.json({ error: "User profile not found" }, { status: 404 });
    }
  }

  // Revoke active refresh/access sessions if the user's role changed
  if (role !== undefined && previousRole && previousRole !== role) {
    try {
      const { error: revokeErr } = await (admin as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ error: { message?: string } | null }>;
      }).rpc("revoke_user_sessions", { p_user_id: user_id });
      if (revokeErr) {
        console.warn("[Users PATCH] revoke_user_sessions warning:", revokeErr.message);
      }
    } catch (signOutErr) {
      console.warn("[Users PATCH] session revocation warning:", signOutErr);
    }
  }

  // Clear assignments if role changed away from class_teacher, or replace when provided
  if (assignments !== undefined || (role !== undefined && role !== "class_teacher")) {
    const { error: delAssignErr } = await admin
      .from("class_teacher_assignments")
      .delete()
      .eq("user_id", user_id);
    if (delAssignErr) {
      return NextResponse.json(
        { error: sanitizeApiError(delAssignErr, "Failed to update class teacher assignments") },
        { status: 500 }
      );
    }

    if (assignments && assignments.length > 0 && effectiveRole === "class_teacher") {
      // Deduplicate class/section pairs before insert to avoid unique-constraint failures
      const uniqueMap = new Map<string, { user_id: string; class_id: string; section_id: string }>();
      for (const a of assignments) {
        uniqueMap.set(`${a.class_id}:${a.section_id}`, {
          user_id,
          class_id: a.class_id,
          section_id: a.section_id,
        });
      }
      const assignmentRows = Array.from(uniqueMap.values());

      const { error: assignError } = await admin
        .from("class_teacher_assignments")
        .insert(assignmentRows);

      if (assignError) {
        return NextResponse.json(
          { error: sanitizeApiError(assignError, "Failed to save class teacher assignments") },
          { status: 500 }
        );
      }
    }
  }

  // Sync subject_teacher_assignments when provided or when role changed away from subject_teacher
  if (subject_assignments !== undefined || (role !== undefined && role !== "subject_teacher")) {
    try {
      const adminDyn = admin as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
      await adminDyn.from("subject_teacher_assignments").delete().eq("user_id", user_id);
      if (subject_assignments && subject_assignments.length > 0 && effectiveRole === "subject_teacher") {
        const uniqueSubMap = new Map<string, { user_id: string; class_id: string; subject_id: string; section_id: string | null }>();
        for (const sa of subject_assignments) {
          uniqueSubMap.set(`${sa.class_id}:${sa.subject_id}:${sa.section_id ?? "all"}`, {
            user_id,
            class_id: sa.class_id,
            subject_id: sa.subject_id,
            section_id: sa.section_id ?? null,
          });
        }
        await adminDyn
          .from("subject_teacher_assignments")
          .insert(Array.from(uniqueSubMap.values()));
      }
    } catch (subErr) {
      console.error("[Users PATCH] subject_teacher_assignments sync failed:", subErr);
    }
  }

  try {
    await (admin as unknown as { from: (t: string) => { insert: (row: unknown) => Promise<unknown> } })
      .from("security_audit_logs")
      .insert({
        actor_id: auth.user.id,
        actor_role: "super_admin",
        action: "UPDATE_USER",
        target_table: "profiles",
        target_id: user_id,
        metadata: { previous_role: previousRole, new_role: role ?? null, full_name: full_name ?? null },
      });
  } catch (auditErr) {
    console.warn("[Users PATCH] security audit log warning:", auditErr);
  }

  return NextResponse.json({ success: true });
}

/**
 * DELETE /api/users — delete a user
 * Body: { user_id }
 */
export async function DELETE(request: Request) {
  const auth = await requireRole(["super_admin"]);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkDistributedRateLimit({
    key: `users_write:user:${auth.user.id}`,
    maxAttempts: 30,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many user management requests. Please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter || 60) } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = deleteUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
  }

  const { user_id } = parsed.data;

  // Prevent self-deletion
  if (user_id === auth.user.id) {
    return NextResponse.json({ error: "Cannot delete your own account" }, { status: 400 });
  }

  const adminResult = getAdminClient();
  if ("response" in adminResult) return adminResult.response;
  const { admin } = adminResult;

  // Prevent deleting the last remaining super_admin account
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", user_id)
    .maybeSingle();

  if (targetProfile?.role === "super_admin") {
    const { count: superAdminCount } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "super_admin");
    if ((superAdminCount ?? 0) <= 1) {
      return NextResponse.json(
        { error: "Cannot delete the last remaining Super Admin account" },
        { status: 400 }
      );
    }
  }

  // Delete auth user (cascade will handle profiles and assignments)
  const { error } = await admin.auth.admin.deleteUser(user_id);
  if (error) {
    return NextResponse.json(
      { error: sanitizeApiError(error, "Failed to delete user") },
      { status: 500 }
    );
  }

  try {
    await (admin as unknown as { from: (t: string) => { insert: (row: unknown) => Promise<unknown> } })
      .from("security_audit_logs")
      .insert({
        actor_id: auth.user.id,
        actor_role: "super_admin",
        action: "DELETE_USER",
        target_table: "profiles",
        target_id: user_id,
      });
  } catch (auditErr) {
    console.warn("[Users DELETE] security audit log warning:", auditErr);
  }

  return NextResponse.json({ success: true });
}

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/lib/database.types";
import { sanitizeLogoUrl, sanitizeNextPath } from "../../src/lib/utils";
import { safeAssetUrlSchema } from "../../src/lib/schemas/api";
import { csvEscape } from "../../src/lib/csv";
import { inspectAdmissionFileMagicBytes } from "../../src/lib/admission";
import { verifyTurnstileToken } from "../../src/lib/turnstile";
import { isPortalSessionVersionValid } from "../../src/lib/portal-session";

function readFileText(rel: string): string {
  return fs.readFileSync(path.join(process.cwd(), rel), "utf8");
}

async function runTests() {
  console.log("\n==============================================================================");
  console.log("🛡️ DEEP SECURITY AUDIT (2026-12) REGRESSION SUITE");
  console.log("==============================================================================\n");

  // 1. Open redirect & control-character smuggling defense
  {
    assert.equal(sanitizeNextPath("/dashboard"), "/dashboard");
    assert.equal(sanitizeNextPath("/students?page=2&tab=active"), "/students?page=2&tab=active");
    assert.equal(sanitizeNextPath("/\t/evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("/\n/evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("/\r/evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("/\\evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("//evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("https://evil.com"), "/dashboard");
    assert.equal(sanitizeNextPath("javascript:alert(1)"), "/dashboard");
    console.log("  ✔ [PASS] sanitizeNextPath blocks control-char, backslash, and external redirects");
  }

  // 2. Logo & asset URL sanitization across utils and Zod schemas
  {
    assert.equal(sanitizeLogoUrl("/logo.png"), "/logo.png");
    assert.equal(sanitizeLogoUrl("https://cdn.example.org/logo.png"), "https://cdn.example.org/logo.png");
    assert.equal(sanitizeLogoUrl("/\\evil.com"), null);
    assert.equal(sanitizeLogoUrl("/\t/evil.com"), null);
    assert.equal(sanitizeLogoUrl("//evil.com"), null);
    assert.equal(sanitizeLogoUrl("javascript:alert(1)"), null);
    assert.equal(sanitizeLogoUrl("data:image/svg+xml,<svg/>"), null);

    assert.equal(safeAssetUrlSchema.safeParse("/logo.png").success, true);
    assert.equal(safeAssetUrlSchema.safeParse("https://cdn.example.org/a.png").success, true);
    assert.equal(safeAssetUrlSchema.safeParse("/\\evil.com").success, false);
    assert.equal(safeAssetUrlSchema.safeParse("/\t/evil.com").success, false);
    assert.equal(safeAssetUrlSchema.safeParse("javascript:alert(1)").success, false);
    console.log("  ✔ [PASS] sanitizeLogoUrl & safeAssetUrlSchema block scheme, backslash & control-char bypasses");
  }

  // 3. CSV formula injection neutralization
  {
    assert.equal(csvEscape("\n=1+1"), '"\'\n=1+1"');
    assert.equal(csvEscape(" =SUM(A1)"), "' =SUM(A1)");
    assert.equal(csvEscape("\t+cmd"), "'\t+cmd");
    assert.equal(csvEscape("-2+3"), "'-2+3");
    assert.equal(csvEscape("@SUM(A1)"), "'@SUM(A1)");
    assert.equal(csvEscape(-42), "-42");
    assert.equal(csvEscape(1500.5), "1500.5");
    assert.equal(csvEscape("Basurhat Model Madrasah"), "Basurhat Model Madrasah");
    console.log("  ✔ [PASS] csvEscape neutralizes newline & whitespace-prefixed formulas");
  }

  // 4. Admission upload magic-byte inspection
  {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const htmlBytes = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    const svgBytes = new TextEncoder().encode("<svg onload=alert(1)></svg>");

    assert.deepEqual(inspectAdmissionFileMagicBytes(jpegBytes, "photo"), { mime: "image/jpeg", ext: "jpg" });
    assert.deepEqual(inspectAdmissionFileMagicBytes(pngBytes, "photo"), { mime: "image/png", ext: "png" });
    assert.deepEqual(inspectAdmissionFileMagicBytes(webpBytes, "photo"), { mime: "image/webp", ext: "webp" });
    assert.equal(inspectAdmissionFileMagicBytes(pdfBytes, "photo"), null);
    assert.deepEqual(inspectAdmissionFileMagicBytes(pdfBytes, "document"), { mime: "application/pdf", ext: "pdf" });
    assert.equal(inspectAdmissionFileMagicBytes(htmlBytes, "document"), null);
    assert.equal(inspectAdmissionFileMagicBytes(svgBytes, "photo"), null);
    console.log("  ✔ [PASS] inspectAdmissionFileMagicBytes validates magic headers and rejects HTML/SVG polyglots");
  }

  // 5. Turnstile strict expectedAction enforcement
  {
    const prevSecret = process.env.TURNSTILE_SECRET;
    const origFetch = globalThis.fetch;
    process.env.TURNSTILE_SECRET = "test-secret";

    try {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: true, action: "" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })) as typeof globalThis.fetch;

      const emptyActionRes = await verifyTurnstileToken({
        token: "valid-token",
        expectedAction: "staff_login",
      });
      assert.equal(emptyActionRes.ok, false, "Empty action in Turnstile response must be rejected");

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })) as typeof globalThis.fetch;

      const missingActionRes = await verifyTurnstileToken({
        token: "valid-token",
        expectedAction: "staff_login",
      });
      assert.equal(missingActionRes.ok, false, "Missing action in Turnstile response must be rejected");

      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ success: true, action: "staff_login" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })) as typeof globalThis.fetch;

      const matchedActionRes = await verifyTurnstileToken({
        token: "valid-token",
        expectedAction: "staff_login",
      });
      assert.equal(matchedActionRes.ok, true, "Matching action must verify");
    } finally {
      globalThis.fetch = origFetch;
      if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET;
      else process.env.TURNSTILE_SECRET = prevSecret;
    }
    console.log("  ✔ [PASS] verifyTurnstileToken rejects missing or empty action claims");
  }

  // 6. Portal session fail-closed when student row is missing or null version mismatches
  {
    const makeMockDb = (resp: {
      data: { portal_token_version?: number | null } | null;
      error: { code?: string; message?: string } | null;
    }) =>
      ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => resp,
            }),
          }),
        }),
      }) as unknown as SupabaseClient<Database>;

    assert.equal(
      await isPortalSessionVersionValid(
        makeMockDb({ data: null, error: null }),
        { studentId: "missing-student", tokenVersion: 1 }
      ),
      false,
      "Missing student row must fail closed"
    );
    assert.equal(
      await isPortalSessionVersionValid(
        makeMockDb({ data: { portal_token_version: null }, error: null }),
        { studentId: "stu-1", tokenVersion: 1 }
      ),
      true,
      "Null portal_token_version defaults to version 1"
    );
    assert.equal(
      await isPortalSessionVersionValid(
        makeMockDb({ data: { portal_token_version: null }, error: null }),
        { studentId: "stu-1", tokenVersion: 2 }
      ),
      false,
      "Null portal_token_version must reject tokenVersion != 1"
    );
    console.log("  ✔ [PASS] isPortalSessionVersionValid fails closed on missing students & version mismatches");
  }

  // 7. Static source security invariants
  {
    const homePage = readFileText("src/app/page.tsx");
    assert.ok(homePage.includes("\\u003c"), "src/app/page.tsx must escape < in JSON-LD script");

    const previewModal = readFileText("src/components/print/print-preview-modal.tsx");
    assert.ok(
      previewModal.includes('sandbox=""') && !previewModal.includes('sandbox="allow-same-origin"'),
      "PrintPreviewModal iframe must use opaque sandbox=\"\""
    );

    for (const rel of [
      "src/app/api/finance/payment/create/route.ts",
      "src/app/api/finance/payment/refund/route.ts",
      "src/app/api/finance/tuition/collect/route.ts",
    ]) {
      const src = readFileText(rel);
      assert.ok(
        src.includes("Idempotency conflict"),
        `${rel} must fail closed on lock.isDuplicate mismatch/error`
      );
    }

    const loginGuard = readFileText("src/app/api/auth/login-guard/route.ts");
    const turnstileIdx = loginGuard.indexOf("verifyTurnstileToken(");
    const emailLimitIdx = loginGuard.indexOf("staff_auth_guard:${action}:email:");
    assert.ok(
      turnstileIdx > 0 && emailLimitIdx > turnstileIdx,
      "login-guard must verify Turnstile before incrementing per-email rate limit"
    );

    const usersApi = readFileText("src/app/api/users/route.ts");
    assert.ok(
      usersApi.includes("revoke_user_sessions") && !usersApi.includes("authAdmin.signOut("),
      "api/users must revoke sessions via revoke_user_sessions RPC"
    );

    const supaConfig = readFileText("supabase/config.toml");
    assert.ok(
      supaConfig.includes("enable_signup = false"),
      "supabase/config.toml must disable public self-signup"
    );

    const mig = readFileText("supabase/migrations/20261217000000_deep_security_audit_hardening.sql");
    for (const token of [
      "uq_payment_refunds_pending_order",
      "revoke_user_sessions",
      "REVOKE ALL ON FUNCTION public.verify_document_by_serial(TEXT) FROM PUBLIC, anon, authenticated",
      "tr_students_protect_sensitive_columns",
      "VALUES (NEW.id, 'pending'",
    ]) {
      assert.ok(mig.includes(token), `Hardening migration missing required control: ${token}`);
    }

    // 2026-12-30 Full-site security review invariants
    const migDec30 = readFileText("supabase/migrations/20261230000003_security_review_hardening.sql");
    for (const token of [
      "COALESCE(status, 'active') = 'active'",
      'DROP POLICY IF EXISTS "sms_logs_select" ON public.sms_logs',
      "COALESCE(e.is_published, FALSE) = FALSE",
      "trg_guard_issued_certificate_immutability",
      "SET public = FALSE",
      "BEFORE INSERT OR UPDATE OR DELETE ON public.income_entries",
      "DROP POLICY IF EXISTS payment_orders_staff_all ON public.payment_orders",
    ]) {
      assert.ok(migDec30.includes(token), `20261230 hardening migration missing required control: ${token}`);
    }

    const marksBatch = readFileText("src/app/api/marks/batch/route.ts");
    assert.ok(
      marksBatch.includes('!["super_admin", "admin", "exam_controller"].includes(role)'),
      "marks/batch must block subject_teacher and non-admin roles from published override"
    );

    const staffLoginForm = readFileText("src/components/auth/staff-login-form.tsx");
    assert.ok(
      staffLoginForm.includes('fetch("/api/auth/login"') &&
        !staffLoginForm.includes("captchaToken: turnstileToken"),
      "staff-login-form must authenticate via server-side /api/auth/login without double-spending Turnstile tokens"
    );

    const resultsPageSrc = readFileText("src/app/(dashboard)/results/page.tsx");
    assert.ok(
      resultsPageSrc.includes('srcDoc={reportPrintHtml}') &&
        resultsPageSrc.includes('sandbox=""') &&
        !resultsPageSrc.includes("dangerouslySetInnerHTML"),
      "results/page.tsx marksheet preview must render inside an opaque sandboxed iframe"
    );

    // 2026-12-30 Full-site vulnerability scan remediation invariants
    const migVuln = readFileText("supabase/migrations/20261230000004_vulnerability_scan_remediation.sql");
    for (const token of [
      'CREATE POLICY "student_photos_staff_select" ON storage.objects',
      "CREATE POLICY library_issues_select ON public.library_issues",
      "CREATE POLICY academic_materials_update ON public.academic_materials",
      "trg_guard_daily_cash_closings_integrity",
      "tr_lock_salary_payments",
      "tr_lock_staff_salary_payments",
      "AT TIME ZONE 'Asia/Dhaka'",
      "BEFORE UPDATE OF role, status OR DELETE ON public.profiles",
      "trg_guard_student_fee_discounts_update",
      "tr_no_delete_wallet_transfers",
      "BEFORE INSERT OR UPDATE OR DELETE ON public.result_rule_settings",
    ]) {
      assert.ok(migVuln.includes(token), `20261230 vulnerability remediation migration missing control: ${token}`);
    }

    const libraryRoute = readFileText("src/app/api/library/route.ts");
    assert.ok(
      libraryRoute.includes("getAssignedClasses(") && libraryRoute.includes('.eq("borrower_type", "student")'),
      "api/library GET must scope class_teacher to assigned students only"
    );

    for (const rel of [
      "src/app/api/finance/expense/route.ts",
      "src/app/api/finance/income/route.ts",
    ]) {
      const src = readFileText(rel);
      const delIdx = src.indexOf("export async function DELETE");
      const delBlock = src.slice(delIdx);
      assert.ok(
        delBlock.includes("requireRole(['super_admin', 'admin'])") &&
          delBlock.includes(".select('id')") &&
          delBlock.includes("!deletedRow"),
        `${rel} DELETE must restrict to super_admin/admin and verify deletedRow before audit logging`
      );
    }

    const integrationsRoute = readFileText("src/app/api/settings/integrations/route.ts");
    assert.ok(
      integrationsRoute.includes("SECRET_MAP_RE"),
      "api/settings/integrations must mask plural secret maps such as device_tokens"
    );

    const rbacSrc = readFileText("src/lib/rbac.ts");
    assert.ok(
      rbacSrc.includes('path: "/results/publish"'),
      "src/lib/rbac.ts must enforce explicit RBAC entry for /results/publish"
    );

    const portalPageSrc = readFileText("src/app/portal/page.tsx");
    assert.ok(
      portalPageSrc.includes("isPortalSessionVersionValid("),
      "src/app/portal/page.tsx must verify portal_token_version server-side"
    );

    const internalAuthSrc = readFileText("src/lib/supabase/internal-auth-header.ts");
    assert.ok(
      internalAuthSrc.indexOf('process.env.NODE_ENV === "production"') <
        internalAuthSrc.indexOf("process.env.SUPABASE_SERVICE_ROLE_KEY"),
      "internal-auth-header must not reuse SUPABASE_SERVICE_ROLE_KEY in production"
    );

    console.log("  ✔ [PASS] All static security audit invariants verified");
  }

  console.log("\n✔ ALL DEEP SECURITY AUDIT (2026-12) TESTS PASSED!\n");
}

export const ready = runTests();

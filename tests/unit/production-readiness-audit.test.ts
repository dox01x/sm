import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ALL_ROLES, canAccessRoute } from "../../src/lib/rbac";
import { INSTITUTION_DEFAULTS } from "../../src/config/terminology";
import { getDashboardPrimaryAction } from "../../src/components/dashboard/dashboard-header";
import { QuickActionsWidget } from "../../src/components/dashboard/quick-actions-widget";

console.log("\n==============================================================================");
console.log("🧪 PRODUCTION READINESS AUDIT REGRESSION TEST SUITE (M5)");
console.log("==============================================================================\n");

const rootDir = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

function collectFiles(dirPath: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

// 1. Dev bypass RBAC parity & dead /exam-configuration route removal
{
  const apiAuth = readSrc("src/lib/api-auth.ts");
  assert.ok(
    /if\s*\(\s*!role\s*&&\s*auth\.synthetic\s*&&\s*isDevAuthDisabled\(\)\s*\)\s*\{\s*role\s*=\s*"super_admin";\s*\}/s.test(
      apiAuth
    ),
    "src/lib/api-auth.ts must assign 'super_admin' (not 'admin') when synthetic dev auth bypass is active"
  );
  assert.ok(
    !/if\s*\([^)]*auth\.synthetic[^)]*\)\s*\{[^}]*role\s*=\s*"admin"/s.test(apiAuth),
    "src/lib/api-auth.ts must not fall back to 'admin' for synthetic dev bypass"
  );

  for (const relPath of [
    "src/proxy.ts",
    "src/lib/supabase/user-context.ts",
    "src/lib/supabase/public-staff-session.ts",
    "src/app/(dashboard)/layout.tsx",
  ]) {
    const content = readSrc(relPath);
    assert.ok(
      content.includes("isDevAuthDisabled("),
      `${relPath} must use isDevAuthDisabled() from @/lib/api-auth`
    );
    assert.ok(
      !content.includes("AUTH_DISABLED"),
      `${relPath} must not parse process.env.AUTH_DISABLED inline`
    );
  }
  const homePageSrc = readSrc("src/app/page.tsx");
  assert.ok(
    homePageSrc.includes("getPublicStaffSignedIn(") && !homePageSrc.includes("AUTH_DISABLED"),
    "src/app/page.tsx must delegate staff session detection to getPublicStaffSignedIn()"
  );

  const rbacSrc = readSrc("src/lib/rbac.ts");
  const proxySrc = readSrc("src/proxy.ts");
  assert.ok(
    !rbacSrc.includes('"/exam-configuration"') && !rbacSrc.includes("'/exam-configuration'"),
    "src/lib/rbac.ts must not retain dead '/exam-configuration' entry"
  );
  assert.ok(
    !proxySrc.includes('"/exam-configuration"') && !proxySrc.includes("'/exam-configuration'"),
    "src/proxy.ts must not retain dead '/exam-configuration' entry"
  );

  assert.equal(
    canAccessRoute("accountant", "/exam-configuration"),
    false,
    "Unlisted '/exam-configuration' must fail closed for accountant"
  );
  assert.equal(
    canAccessRoute("class_teacher", "/exam-configuration"),
    false,
    "Unlisted '/exam-configuration' must fail closed for class_teacher"
  );
  assert.equal(
    canAccessRoute("super_admin", "/exam-configuration"),
    true,
    "super_admin retains access across routes"
  );

  console.log("  ✔ [PASS] Dev bypass RBAC parity & dead route removal verified");
}

// 2. Zero dummy placeholders / generic school strings in src/
{
  assert.equal(INSTITUTION_DEFAULTS.name, "Basurhat Model Madrasah");

  const forbiddenLiterals = [
    "Your School Name",
    "School Address, City, Country",
    "+8801XXXXXXXXX",
    "01XXXXXXXXX",
    "1XXX-XXXXXX",
    "your-institution-website.com",
    "admin@school.local",
    "admin@school.internal",
    "School Name *",
    'name: "School Name"',
    "name: 'School Name'",
  ];

  const srcFiles = collectFiles(path.join(rootDir, "src"));
  assert.ok(srcFiles.length > 0, "src/ must contain source files");

  const violations: string[] = [];
  for (const absPath of srcFiles) {
    // Strip JSDoc comments (e.g. phone format docs in teacher-notify.ts) while scanning all runtime code & JSX
    const content = fs
      .readFileSync(absPath, "utf8")
      .replace(/\/\*\*[\s\S]*?\*\//g, "");
    const relPath = path.relative(rootDir, absPath);
    for (const literal of forbiddenLiterals) {
      if (content.includes(literal)) {
        violations.push(`${relPath}: contains forbidden literal ${JSON.stringify(literal)}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Dummy placeholders / generic school strings found in src/:\n${violations.join("\n")}`
  );

  console.log(`  ✔ [PASS] Zero dummy placeholders across ${srcFiles.length} src/ files verified`);
}

// 3. Deduplication & Popup/Export Fixes
{
  const quickActions = readSrc("src/components/dashboard/quick-actions-widget.tsx");
  const actionObjectMatches = quickActions.match(/\{[^{}]*href:\s*["']\/results["'][^{}]*\}/gs) ?? [];
  const examControllerResultsLinks = actionObjectMatches.filter((block) =>
    block.includes('"exam_controller"') || block.includes("'exam_controller'")
  );
  assert.equal(
    examControllerResultsLinks.length,
    1,
    "QuickActionsWidget must assign exactly one /results link to exam_controller"
  );

  const dashboardView = readSrc("src/components/dashboard/dashboard-view.tsx");
  const exportSliceStart = dashboardView.indexOf("const handleExport");
  const exportSliceEnd = dashboardView.indexOf("if (loading && !data)");
  const exportSection =
    exportSliceStart !== -1 && exportSliceEnd !== -1
      ? dashboardView.slice(exportSliceStart, exportSliceEnd)
      : dashboardView;
  assert.ok(
    !dashboardView.includes("window.open("),
    "dashboard-view.tsx must not use window.open() for CSV export"
  );
  assert.ok(
    exportSection.includes("URL.createObjectURL") && exportSection.includes("anchor.download"),
    "dashboard-view.tsx handleExport must use fetch + Blob + <a download>"
  );

  const marksPage = readSrc("src/app/(dashboard)/marks/page.tsx");
  const pageHeaderStart = marksPage.indexOf("<PageHeader");
  const pageHeaderEnd = marksPage.indexOf("/>", pageHeaderStart);
  assert.ok(pageHeaderStart !== -1 && pageHeaderEnd !== -1, "marks/page.tsx must render <PageHeader");
  const marksPageHeaderSlice = marksPage.slice(pageHeaderStart, pageHeaderEnd);
  assert.ok(
    !marksPageHeaderSlice.includes("(Saving") &&
      !marksPageHeaderSlice.includes("(Unsaved") &&
      !marksPageHeaderSlice.includes("(Saved)") &&
      !marksPageHeaderSlice.includes("saveStatus"),
    "marks/page.tsx must not duplicate save-status spans inside PageHeader actions"
  );

  const financeDashboard = readSrc("src/components/finance/finance-dashboard-view.tsx");
  const financeHeaderStart = financeDashboard.indexOf("<PageHeader");
  const financeHeaderEnd = financeDashboard.indexOf("/>", financeHeaderStart);
  assert.ok(financeHeaderStart !== -1 && financeHeaderEnd !== -1, "finance-dashboard-view.tsx must render <PageHeader");
  const financeHeaderSlice = financeDashboard.slice(financeHeaderStart, financeHeaderEnd);
  assert.ok(
    !financeHeaderSlice.includes("/finance/daily-closing"),
    "finance-dashboard-view.tsx must not duplicate /finance/daily-closing inside PageHeader actions"
  );

  const portalDues = readSrc("src/app/portal/_components/portal-dues-tab.tsx");
  const printReceiptMatches = portalDues.match(/Print Receipt/g) ?? [];
  assert.equal(
    printReceiptMatches.length,
    1,
    "portal-dues-tab.tsx must consolidate row receipt printing into a single Print Receipt control"
  );
  assert.ok(
    !/<Button[^>]*>\s*(?:<[^>]+>\s*)*Dual Copy/s.test(portalDues),
    "portal-dues-tab.tsx must not render a duplicate side-by-side Dual Copy button"
  );

  console.log("  ✔ [PASS] Deduplication & popup-safe CSV export contracts verified");
}

// 4. Public Branding, Notices, Verify, A11y & Checkbox Parity
{
  const publicBranding = readSrc("src/lib/supabase/public-branding.ts");
  assert.ok(
    publicBranding.includes("sanitizeInstitutionalPhone(data.phone)") &&
      /phone:\s*sanitizedPhone\s*\|\|\s*null/.test(publicBranding),
    "public-branding.ts must sanitize phone via sanitizeInstitutionalPhone"
  );

  const publicNotices = readSrc("src/lib/supabase/public-notices.ts");
  assert.ok(
    publicNotices.includes('.eq("is_published", true)') &&
      publicNotices.includes('.in("audience", ["all", "parents", "students"])') &&
      !publicNotices.includes("BENGALI_SCRIPT_REGEX"),
    "public-notices.ts must fetch published public notices without discarding Bengali notices"
  );
  const globalsCss = readSrc("src/styles/globals.css");
  assert.ok(
    fs.existsSync(path.join(rootDir, "public", "fonts", "SolaimanLipi.woff")) &&
      globalsCss.includes('font-family: "SolaimanLipi"'),
    "Self-hosted SolaimanLipi.woff and @font-face declaration must exist for Bengali notices"
  );

  const verifyPage = readSrc("src/app/verify/page.tsx");
  const verifyClient = readSrc("src/components/landing/verify-page-client.tsx");
  assert.ok(
    verifyPage.includes("getPublicSchoolBranding") &&
      verifyClient.includes("inlineResult.document_type") &&
      verifyClient.includes("inlineResult.issued_at"),
    "verify page must load live public branding and render document_type and issued_at on inline lookup result"
  );

  const routinePage = readSrc("src/app/(dashboard)/administration/routine/page.tsx");
  assert.ok(
    !/<td\b[^>]*\bonClick\s*=/s.test(routinePage),
    "administration/routine/page.tsx must not use <td onClick>"
  );
  const routineEmptyBtnMatch = routinePage.match(/<button\b[\s\S]{0,400}?className="empty-cell-btn"/);
  assert.ok(
    Boolean(routineEmptyBtnMatch && routineEmptyBtnMatch[0].includes('type="button"')),
    "administration/routine/page.tsx must use native <button type='button'> for empty-cell-btn"
  );

  const examSchedulePage = readSrc("src/app/(dashboard)/administration/exam-schedule/_components/ExamScheduleWorkspace.tsx");
  assert.ok(
    !/<td\b[^>]*\bonClick\s*=/s.test(examSchedulePage),
    "administration/exam-schedule/_components/ExamScheduleWorkspace.tsx must not use <td onClick>"
  );
  const examEmptyBtnMatch = examSchedulePage.match(/<button\b[\s\S]{0,400}?className="empty-cell-btn"/);
  assert.ok(
    Boolean(examEmptyBtnMatch && examEmptyBtnMatch[0].includes('type="button"')),
    "administration/exam-schedule/_components/ExamScheduleWorkspace.tsx must use native <button type='button'> for empty-cell-btn"
  );

  const teachersPage = readSrc("src/app/(dashboard)/teachers/page.tsx");
  assert.ok(
    !/<TableCell[^>]*\bonClick\s*=/s.test(teachersPage),
    "teachers/page.tsx must not use <TableCell onClick>"
  );

  const staffPage = readSrc("src/app/(dashboard)/administration/staff/page.tsx");
  assert.ok(
    !/<TableCell[^>]*\bonClick\s*=/s.test(staffPage),
    "administration/staff/page.tsx must not use <TableCell onClick>"
  );

  const studentsView = readSrc("src/app/(dashboard)/students/_components/students-view.tsx");
  assert.ok(
    !/<TableRow[^>]*\bonClick\s*=/s.test(studentsView),
    "students-view.tsx must not use <TableRow onClick>"
  );

  const publishPage = readSrc("src/app/(dashboard)/results/publish/page.tsx");
  assert.ok(
    !/<input[^>]*type=["']checkbox["']/i.test(publishPage) && publishPage.includes("<Checkbox"),
    "results/publish/page.tsx must use <Checkbox> instead of raw <input type='checkbox'>"
  );

  const overduePage = readSrc("src/app/(dashboard)/finance/tuition/overdue/page.tsx");
  assert.ok(
    !/<input[^>]*type=["']checkbox["']/i.test(overduePage),
    "finance/tuition/overdue/page.tsx must not use raw <input type='checkbox'>"
  );

  const dueRemindersTab = readSrc("src/app/(dashboard)/administration/messages/_components/DueRemindersTab.tsx");
  assert.ok(
    !/<input[^>]*type=["']checkbox["']/i.test(dueRemindersTab) && dueRemindersTab.includes("<Checkbox"),
    "administration/messages/_components/DueRemindersTab.tsx must use <Checkbox> instead of raw <input type='checkbox'>"
  );

  const vercelTabs = readSrc("src/components/ui/vercel-tabs.tsx");
  for (const label of ["Scroll tabs left", "Scroll tabs right"]) {
    const labelIdx = vercelTabs.indexOf(`aria-label="${label}"`);
    assert.ok(labelIdx !== -1, `vercel-tabs.tsx must define ${label} button`);
    const btnStart = vercelTabs.lastIndexOf("<button", labelIdx);
    const btnEnd = vercelTabs.indexOf("</button>", labelIdx);
    assert.ok(btnStart !== -1 && btnEnd !== -1, `vercel-tabs.tsx ${label} must be a <button>`);
    const btnBlock = vercelTabs.slice(btnStart, btnEnd);
    assert.ok(
      !btnBlock.includes("absolute"),
      `vercel-tabs.tsx ${label} button must not use 'absolute' positioning over tabs`
    );
    assert.ok(
      btnBlock.includes("shrink-0"),
      `vercel-tabs.tsx ${label} button should sit cleanly inline via shrink-0`
    );
  }

  console.log("  ✔ [PASS] Public branding, notices, verify, a11y, checkbox & vercel-tabs parity verified");
}

// 5. Gate 2 Regression Contracts (DashboardHeader/QuickActions overlap, Settings checkboxes, Full-Marks/Weight fallbacks, Payroll retry)
{
  // 5a. DashboardHeader & QuickActionsWidget Zero Role Route Overlap
  const quickActionsSrc = readSrc("src/components/dashboard/quick-actions-widget.tsx");
  const dashboardHeaderSrc = readSrc("src/components/dashboard/dashboard-header.tsx");
  assert.ok(
    quickActionsSrc.includes("getDashboardPrimaryAction") &&
      quickActionsSrc.includes("getDashboardPrimaryAction(role)") &&
      quickActionsSrc.includes("normalizeHrefBase("),
    "quick-actions-widget.tsx must filter actions against getDashboardPrimaryAction(role)"
  );
  assert.ok(
    dashboardHeaderSrc.includes("getDashboardPrimaryAction(role)"),
    "dashboard-header.tsx must derive primaryAction from getDashboardPrimaryAction(role)"
  );

  const collectElementHrefs = (node: unknown, out: string[] = []): string[] => {
    if (!node || typeof node !== "object") return out;
    if (Array.isArray(node)) {
      for (const item of node) collectElementHrefs(item, out);
      return out;
    }
    const el = node as { props?: { href?: unknown; children?: unknown } };
    if (typeof el.props?.href === "string") {
      out.push(el.props.href);
    }
    if (el.props?.children !== undefined) {
      collectElementHrefs(el.props.children, out);
    }
    return out;
  };

  const normalizeHrefBase = (href: string): string => {
    const idx = href.indexOf("?");
    return idx === -1 ? href : href.slice(0, idx);
  };

  for (const role of ALL_ROLES) {
    const primary = getDashboardPrimaryAction(role);
    const renderedHrefs = collectElementHrefs(QuickActionsWidget({ role }));
    if (primary) {
      const primaryBase = normalizeHrefBase(primary.href);
      for (const href of renderedHrefs) {
        const overlapsExact = href === primary.href;
        const overlapsBase = !primary.href.includes("?") && normalizeHrefBase(href) === primaryBase;
        assert.ok(
          !overlapsExact && !overlapsBase,
          `Role '${role}' must not duplicate header primary CTA '${primary.href}' in QuickActionsWidget (found '${href}')`
        );
      }
    }
  }

  const examControllerWithExamsHeader = collectElementHrefs(
    QuickActionsWidget({ role: "exam_controller", excludeHref: "/exams" })
  );
  assert.ok(
    !examControllerWithExamsHeader.some((href) => normalizeHrefBase(href) === "/exams"),
    "QuickActionsWidget must exclude '/exams' for exam_controller when '/exams' is the header primary action"
  );

  console.log("  ✔ [PASS] DashboardHeader & QuickActionsWidget zero role route overlap verified");

  // 5b. Zero Raw Checkboxes in settings/page.tsx
  const settingsPage = readSrc("src/app/(dashboard)/settings/page.tsx");
  assert.ok(
    !/<input[^>]*type=["']checkbox["']/i.test(settingsPage) && settingsPage.includes("<Checkbox"),
    "settings/page.tsx must use <Checkbox> instead of raw <input type='checkbox'>"
  );

  console.log("  ✔ [PASS] settings/page.tsx zero raw <input type='checkbox'> verified");

  // 5c. Zero silent || 100 or ?? 100 full-marks fallbacks (+ SubjectConfigTab weight || 100 & pass-marks || 33 / ?? 33)
  const noSilentFullMarks100Targets = [
    "src/app/(dashboard)/results/page.tsx",
    "src/app/(dashboard)/results/[resultId]/page.tsx",
    "src/app/(dashboard)/marks/page.tsx",
    "src/app/(dashboard)/promotion/page.tsx",
    "src/app/api/portal/data/route.ts",
    "src/app/portal/_components/portal-results-tab.tsx",
    "src/app/(dashboard)/exams/_components/SubjectConfigTab.tsx",
    "src/lib/portal/print-templates.ts",
  ];
  const fullMarks100Violations: string[] = [];
  for (const relPath of noSilentFullMarks100Targets) {
    const content = readSrc(relPath);
    for (const match of content.matchAll(/(?:\|\||\?\?)\s*100\b/g)) {
      const idx = match.index ?? 0;
      const preceding = content.slice(Math.max(0, idx - 80), idx);
      // Intentional identity multiplier: weight_percent ?? 100 (preserves explicit 0)
      if (/weight_percent\s*$/.test(preceding) && match[0].startsWith("??")) {
        continue;
      }
      const lineNum = content.slice(0, idx).split(/\r?\n/).length;
      const lineText = content.split(/\r?\n/)[lineNum - 1]?.trim() ?? "";
      fullMarks100Violations.push(`${relPath}:${lineNum}: ${lineText}`);
    }
  }
  assert.deepEqual(
    fullMarks100Violations,
    [],
    `Silent || 100 or ?? 100 full-marks fallbacks found:\n${fullMarks100Violations.join("\n")}`
  );

  const subjectConfigTab = readSrc("src/app/(dashboard)/exams/_components/SubjectConfigTab.tsx");
  assert.ok(
    !/weight_percent[^;\n]*\|\|\s*100\b/.test(subjectConfigTab) &&
      !/(?:\|\||\?\?)\s*100\b/.test(subjectConfigTab),
    "SubjectConfigTab.tsx must not use silent || 100 fallback for full_marks or weight_percent"
  );

  for (const relPath of [
    "src/app/(dashboard)/results/[resultId]/page.tsx",
    "src/app/(dashboard)/promotion/page.tsx",
  ]) {
    const content = readSrc(relPath);
    assert.ok(
      !/(?:\|\||\?\?)\s*33\b/.test(content),
      `${relPath} must not contain silent || 33 or ?? 33 pass-marks fallbacks`
    );
  }

  console.log("  ✔ [PASS] Zero silent full-marks/pass-marks fallbacks & SubjectConfigTab weight fallback verified");

  // 5d. In-place retry in payroll-payment-workspace.tsx (no window.location.reload())
  const payrollWorkspace = readSrc("src/components/finance/payroll-payment-workspace.tsx");
  assert.ok(
    !payrollWorkspace.includes("window.location.reload(") && !payrollWorkspace.includes("location.reload("),
    "payroll-payment-workspace.tsx must not use window.location.reload()"
  );
  assert.ok(
    payrollWorkspace.includes("fetchInitialData") && payrollWorkspace.includes("Retry"),
    "payroll-payment-workspace.tsx must support in-place Retry via fetchInitialData"
  );

  console.log("  ✔ [PASS] payroll-payment-workspace.tsx in-place retry verified");
}

console.log("\n🎉 Production Readiness Audit Regression Suite (M5) passed!\n");

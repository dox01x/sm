import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NAV_GROUPS, isActive } from "../../src/config/navigation";
import { NAV_GROUP_LABELS, ROUTE_TERMINOLOGY } from "../../src/config/terminology";
import {
  CANONICAL_PERMISSION_MATRIX,
  DYNAMIC_PERMISSION_MODULES,
} from "../../src/lib/rbac/permissions-map";
import { canAccessRoute } from "../../src/lib/rbac";

console.log("\n==============================================================================");
console.log("SIDEBAR NAVIGATION, ROUTE GUARDS & DEAD-CODE REGRESSION TESTS");
console.log("==============================================================================\n");

const rootDir = process.cwd();
function readRel(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Certificates belongs to Administration (not Examination) across nav, terminology, and RBAC metadata
{
  const examGroup = NAV_GROUPS.find((g) => g.id === "examination");
  const adminGroup = NAV_GROUPS.find((g) => g.id === "administration");
  assert.ok(examGroup, "Examination nav group must exist");
  assert.ok(adminGroup, "Administration nav group must exist");

  assert.equal(
    examGroup.items.some((i) => i.href === "/certificates"),
    false,
    "/certificates must not be inside the Examination nav group"
  );
  assert.equal(
    examGroup.items.some((i) => i.href === "/administration/exam-schedule"),
    false,
    "/administration/exam-schedule must not be duplicated in sidebar now that Schedule lives inside /exams"
  );
  const examsNavItem = examGroup.items.find((i) => i.href === "/exams");
  assert.ok(
    examsNavItem?.activePrefixes?.includes("/administration/exam-schedule"),
    "/exams sidebar item must include /administration/exam-schedule in activePrefixes"
  );
  assert.equal(
    adminGroup.items.some((i) => i.href === "/certificates"),
    true,
    "/certificates must be inside the Administration nav group"
  );

  assert.equal(
    ROUTE_TERMINOLOGY["/certificates"].category,
    NAV_GROUP_LABELS.administration,
    "ROUTE_TERMINOLOGY['/certificates'].category must be Administration"
  );

  const dynCert = DYNAMIC_PERMISSION_MODULES.find((m) => m.moduleKey === "certificates");
  assert.equal(dynCert?.category, "Administration", "DYNAMIC_PERMISSION_MODULES certificates category must be Administration");

  const matCert = CANONICAL_PERMISSION_MATRIX.find((m) => m.moduleKey === "certificates");
  assert.equal(matCert?.category, "Administration", "CANONICAL_PERMISSION_MATRIX certificates category must be Administration");

  console.log("  [PASS] Certificates categorized under Administration consistently");
}

// 2. Every sidebar nav item has a unique href and matching ROUTE_TERMINOLOGY entry
{
  const seen = new Set<string>();
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      assert.equal(seen.has(item.href), false, `Duplicate sidebar href: ${item.href}`);
      seen.add(item.href);
      assert.ok(
        ROUTE_TERMINOLOGY[item.href],
        `Sidebar href ${item.href} must exist in ROUTE_TERMINOLOGY`
      );
    }
  }
  console.log(`  [PASS] All ${seen.size} sidebar routes are unique and registered in ROUTE_TERMINOLOGY`);
}

// 3. Active matching works on detail routes (/results/[id]) without colliding with sibling nav items
{
  assert.equal(isActive("/results", "/results"), true);
  assert.equal(isActive("/results", "/results/abc-123"), true);
  assert.equal(isActive("/results", "/results/publish"), false);
  assert.equal(isActive("/results/publish", "/results/publish"), true);
  assert.equal(isActive("/certificates", "/certificates"), true);
  assert.equal(isActive("/finance", "/finance", true), true);
  assert.equal(isActive("/finance", "/finance/ledger", true), false);
  console.log("  [PASS] Sidebar active-state matching verified for index, detail, and sibling routes");
}

// 4. Proxy and server layout route guards cover /certificates, /courses, and /administration/* children
{
  const proxySrc = readRel("src/proxy.ts");
  assert.ok(proxySrc.includes('"/certificates"'), "src/proxy.ts must protect /certificates");
  assert.ok(proxySrc.includes('"/courses"'), "src/proxy.ts must protect /courses");

  const requiredLayouts = [
    "src/app/(dashboard)/certificates/layout.tsx",
    "src/app/(dashboard)/courses/layout.tsx",
    "src/app/(dashboard)/administration/calendar/layout.tsx",
    "src/app/(dashboard)/administration/messages/layout.tsx",
  ];
  for (const rel of requiredLayouts) {
    assert.equal(fs.existsSync(path.join(rootDir, rel)), true, `Missing server layout guard: ${rel}`);
  }

  const adminLayoutSrc = readRel("src/app/(dashboard)/administration/layout.tsx");
  assert.ok(
    adminLayoutSrc.includes('"class_teacher"') && adminLayoutSrc.includes('"accountant"'),
    "administration/layout.tsx must allow class_teacher and accountant through to authorized child routes (calendar/messages)"
  );

  // Verify RBAC expectations remain intact
  assert.equal(canAccessRoute("class_teacher", "/administration/calendar"), true);
  assert.equal(canAccessRoute("class_teacher", "/administration/messages"), true);
  assert.equal(canAccessRoute("accountant", "/administration/calendar"), true);
  assert.equal(canAccessRoute("accountant", "/certificates"), false);
  assert.equal(canAccessRoute("exam_controller", "/certificates"), true);
  assert.equal(canAccessRoute("exam_controller", "/courses"), false);
  console.log("  [PASS] Proxy and server layout route guards verified");
}

// 5. Sidebar primitives stay clean of dead code and disallowed click/accent patterns
{
  const uiSidebar = readRel("src/components/ui/sidebar.tsx");
  const layoutSidebar = readRel("src/components/layout/sidebar.tsx");

  assert.equal(uiSidebar.includes("useResizableWidth"), false, "Dead resize hook must stay removed");
  assert.equal(uiSidebar.includes("SidebarFooter"), false, "Unused SidebarFooter must stay removed");
  assert.equal(uiSidebar.includes("onClickCapture"), false, "No click handler on <div> wrappers");
  assert.equal(/<div[^>]*onClick/.test(uiSidebar), false, "No <div onClick> in ui/sidebar.tsx");
  assert.equal(/<div[^>]*onClick/.test(layoutSidebar), false, "No <div onClick> in layout/sidebar.tsx");
  assert.equal(uiSidebar.includes("w-[2.5px]"), false, "No one-sided vertical bar inside rounded ActivePill");
  console.log("  [PASS] Sidebar primitives verified free of dead code and slop patterns");
}

console.log("\nALL SIDEBAR NAVIGATION & ROUTE GUARD TESTS PASSED!\n");

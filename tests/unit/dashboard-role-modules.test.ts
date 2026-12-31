import assert from "node:assert/strict";
import { ALL_ROLES, canAccessRoute, type UserRole } from "../../src/lib/rbac";
import {
  calculateDateRangeBounds,
  getFinanceMetrics,
} from "../../src/lib/dashboard/dashboard-service";
import {
  getActivityViewAllHref,
  getAuthorizedModuleSectionsForRole,
  getAuthorizedModulesForRole,
  getQuickActionsForRole,
} from "../../src/components/dashboard/role-modules";

function stripQuery(href: string): string {
  const idx = href.indexOf("?");
  return idx >= 0 ? href.slice(0, idx) : href;
}

export const ready = (async () => {
  console.log("Running Dashboard Role Modules RBAC Tests...");

  for (const role of ALL_ROLES) {
    const sections = getAuthorizedModuleSectionsForRole(role);
    const modules = getAuthorizedModulesForRole(role);
    const quickActions = getQuickActionsForRole(role);
    const viewAllHref = getActivityViewAllHref(role);

    assert.ok(sections.length > 0, `${role} should have at least one module section`);
    for (const sec of sections) {
      assert.ok(sec.items.length > 0, `${role} section ${sec.id} must not be empty`);
    }
    assert.ok(modules.length > 0, `${role} should have at least one module`);
    assert.ok(quickActions.length > 0, `${role} should have at least one quick action`);

    // Every rendered module and quick action must pass strict RBAC route protection
    for (const mod of modules) {
      assert.equal(
        canAccessRoute(role, stripQuery(mod.href)),
        true,
        `Unauthorized module ${mod.id} (${mod.href}) leaked to ${role}`
      );
    }

    for (const qa of quickActions) {
      assert.equal(
        canAccessRoute(role, stripQuery(qa.href)),
        true,
        `Unauthorized quick action ${qa.id} (${qa.href}) leaked to ${role}`
      );
    }

    if (viewAllHref) {
      assert.equal(
        canAccessRoute(role, stripQuery(viewAllHref)),
        true,
        `Unauthorized viewAllHref ${viewAllHref} leaked to ${role}`
      );
    }
  }

  // Spot-check sensitive role boundaries
  const restrictedRoles: UserRole[] = [
    "accountant",
    "class_teacher",
    "subject_teacher",
    "exam_controller",
  ];
  for (const role of restrictedRoles) {
    const hrefs = new Set(getAuthorizedModulesForRole(role).map((m) => stripQuery(m.href)));
    assert.equal(hrefs.has("/settings/users"), false, `${role} must never see /settings/users`);
    assert.equal(hrefs.has("/settings/backup"), false, `${role} must never see /settings/backup`);
  }

  const teacherHrefs = new Set(
    getAuthorizedModulesForRole("class_teacher").map((m) => stripQuery(m.href))
  );
  assert.equal(teacherHrefs.has("/finance/tuition/collect"), false, "class_teacher must not see fee collection");
  assert.equal(teacherHrefs.has("/attendance"), true, "class_teacher must see attendance");

  const cashierHrefs = new Set(
    getAuthorizedModulesForRole("accountant").map((m) => stripQuery(m.href))
  );
  assert.equal(cashierHrefs.has("/finance/tuition/collect"), true, "accountant must see Collect Fee");
  assert.equal(cashierHrefs.has("/students"), false, "accountant must not see student directory");

  // Role-accurate leave/approval tile labels
  const teacherLeavesTile = getAuthorizedModulesForRole("class_teacher").find(
    (m) => m.href === "/administration/leaves"
  );
  assert.equal(teacherLeavesTile?.label, "Leaves", "class_teacher should see 'Leaves' label");
  const adminApprovalsTile = getAuthorizedModulesForRole("admin").find(
    (m) => m.href === "/administration/leaves"
  );
  assert.equal(adminApprovalsTile?.label, "Approvals", "admin should see 'Approvals' label");

  // Finance metrics must fail-closed (return null) for subject_teacher, class_teacher, and exam_controller
  const bounds = calculateDateRangeBounds("30d");
  for (const deniedRole of ["subject_teacher", "class_teacher", "exam_controller"] as const) {
    const res = await getFinanceMetrics(
      {} as never,
      bounds,
      { range: "30d" },
      { role: deniedRole, userId: "test-user" }
    );
    assert.equal(res, null, `getFinanceMetrics must return null for ${deniedRole}`);
  }

  console.log("✔ Dashboard Role Modules RBAC Tests passed");
})();

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

console.log("\n==============================================================================");
console.log("SITE-WIDE HEADING & CARD SURFACE HIERARCHY TESTS");
console.log("==============================================================================\n");

const rootDir = process.cwd();

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkTsxFiles(full));
    } else if (entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), "utf8");
}

// 1. Single <h1> per rendered view (no navbar <h1>, no duplicate <h1> alongside PageHeader)
{
  const portalHeader = readRel("src/app/portal/_components/portal-header.tsx");
  assert.equal(/<h1\b/.test(portalHeader), false, "portal-header.tsx navbar must not render an <h1>");

  const portalSummary = readRel("src/app/portal/_components/portal-summary-strip.tsx");
  assert.ok(/<h1\b/.test(portalSummary), "portal-summary-strip.tsx must own the /portal <h1>");
  assert.equal(/<h2\b/.test(portalSummary), false, "portal-summary-strip.tsx alert banners above <h1> must not use <h2>");

  const payrollWorkspace = readRel("src/components/finance/payroll-payment-workspace.tsx");
  assert.equal(/<h1\b/.test(payrollWorkspace), false, "payroll-payment-workspace.tsx must not render a duplicate <h1> inside /finance/payroll");

  const collectPage = readRel("src/app/(dashboard)/finance/tuition/collect/page.tsx");
  const collectPageHeaderIdx = collectPage.indexOf("<PageHeader");
  assert.ok(collectPageHeaderIdx !== -1, "tuition/collect/page.tsx must include <PageHeader>");
  assert.equal(
    /<h1\b/.test(collectPage.slice(collectPageHeaderIdx)),
    false,
    "tuition/collect/page.tsx must not render another <h1> inside the PageHeader branch"
  );

  const resultDetailPage = readRel("src/app/(dashboard)/results/[resultId]/page.tsx");
  assert.ok(
    resultDetailPage.includes('<h1 className="gw-display text-[26px] text-foreground">Result Card Not Found</h1>'),
    "results/[resultId]/page.tsx not-found branch must render an <h1>"
  );

  const studentDetailPage = readRel("src/app/(dashboard)/students/[studentId]/page.tsx");
  assert.ok(
    studentDetailPage.includes('<h1 className="gw-display text-[26px] text-foreground">Access restricted</h1>') &&
      studentDetailPage.includes('<h1 className="gw-display text-[26px] text-foreground">Student not found</h1>'),
    "students/[studentId]/page.tsx early-return branches must render <h1>"
  );

  console.log("  [PASS] Single <h1> and early-return landmark checks passed");
}

// 2. No skipped heading levels (h1 -> h3/h4 without h2) across pages, portal tabs & finance dashboard
{
  const pageFiles = walkTsxFiles(path.join(rootDir, "src", "app")).filter((f) =>
    f.endsWith(`${path.sep}page.tsx`)
  );
  const portalTabFiles = walkTsxFiles(path.join(rootDir, "src", "app", "portal", "_components")).filter(
    (f) => f.endsWith("-tab.tsx")
  );
  const targets = [
    ...pageFiles,
    ...portalTabFiles,
    path.join(rootDir, "src", "components", "finance", "finance-dashboard-view.tsx"),
    path.join(rootDir, "src", "app", "(dashboard)", "attendance", "_components", "attendance-client.tsx"),
  ];

  for (const absPath of targets) {
    const rel = path.relative(rootDir, absPath);
    const content = fs.readFileSync(absPath, "utf8");
    const hasH2 = /<h2\b/.test(content);
    const hasH3 = /<h3\b/.test(content);
    const hasH4 = /<h4\b/.test(content);
    assert.equal(
      !hasH2 && (hasH3 || hasH4),
      false,
      `${rel} must not skip <h2> by jumping straight to <h3> or <h4>`
    );
  }

  const profileSheet = readRel("src/components/students/student-profile-sheet.tsx");
  const h2Index = profileSheet.indexOf("<h2");
  const h3Index = profileSheet.indexOf("<h3");
  assert.ok(h2Index !== -1 && h3Index !== -1 && h2Index < h3Index, "student-profile-sheet.tsx must place <h2> before <h3>");
  assert.equal(/<h4\b/.test(profileSheet), false, "student-profile-sheet.tsx must not skip <h3> to <h4>");

  console.log("  [PASS] Zero skipped heading levels across all pages, portal tabs, finance & profile sheet");
}

// 3. Single Card Surface Rule: no outer <Card ...> overriding rounded-2xl with rounded-xl
{
  const allTsx = [
    ...walkTsxFiles(path.join(rootDir, "src", "app")),
    ...walkTsxFiles(path.join(rootDir, "src", "components")),
  ];

  for (const absPath of allTsx) {
    const rel = path.relative(rootDir, absPath);
    const content = fs.readFileSync(absPath, "utf8");
    const cardTags = content.match(/<Card\b[\s\S]*?>/g) ?? [];
    for (const tag of cardTags) {
      assert.equal(
        /\brounded-xl\b/.test(tag),
        false,
        `${rel} must not override canonical Card rounded-2xl with rounded-xl: ${tag}`
      );
    }
  }

  console.log("  [PASS] All <Card> shells preserve canonical rounded-2xl surface geometry");
}

console.log("\nALL SITE HIERARCHY TESTS PASSED!\n");

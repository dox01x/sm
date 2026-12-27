import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  EMPTY_HOMEPAGE_CONTENT,
  formatOfficeDaysFromWorkingDays,
  interpolateHomepageCopy,
  normalizeHomepageContent,
} from "../../src/config/homepage-content";
import { homepageContentUpdateSchema } from "../../src/lib/schemas/api";

const rootDir = process.cwd();
const readSrc = (rel: string) =>
  fs.readFileSync(path.join(rootDir, rel), "utf8");

console.log("\nRunning Database-Driven Homepage & About-Section Unit Tests...");

// 1. Normalization, interpolation & office-days derivation
{
  assert.deepEqual(normalizeHomepageContent(null), EMPTY_HOMEPAGE_CONTENT);
  assert.deepEqual(normalizeHomepageContent([]), EMPTY_HOMEPAGE_CONTENT);

  const normalized = normalizeHomepageContent({
    about_heading: "  Our Mission  ",
    about_paragraphs: ["Serving {location} since {established_year}.", "   "],
    principles: [
      { title: "Integrity", text: "Honesty every day." },
      { title: "  ", text: "   " },
    ],
    branches_heading: "  Our Campuses ",
    branches: ["Main Campus", "  "],
  });
  assert.equal(normalized.about_heading, "Our Mission");
  assert.deepEqual(normalized.about_paragraphs, [
    "Serving {location} since {established_year}.",
  ]);
  assert.equal(normalized.principles.length, 1);
  assert.equal(normalized.branches_heading, "Our Campuses");
  assert.deepEqual(normalized.branches, ["Main Campus"]);

  assert.equal(
    interpolateHomepageCopy(
      "{institution_name} serving {location} since {established_year} ({academic_year})",
      {
        institutionName: "Demo Academy",
        location: "Noakhali",
        establishedYear: "2012",
        academicYear: "2026",
      }
    ),
    "Demo Academy serving Noakhali since 2012 (2026)"
  );

  // Must NEVER leak raw `{...}` placeholders when DB fields are empty
  const emptyVarsOut = interpolateHomepageCopy(
    "Serving {location} since {established_year}, teaching Quran and general subjects.",
    { location: "", establishedYear: "" }
  );
  assert.ok(
    !emptyVarsOut.includes("{") && !emptyVarsOut.includes("}"),
    `Empty DB fields must not leak template tokens: got "${emptyVarsOut}"`
  );
  assert.equal(
    emptyVarsOut,
    "Serving students, teaching Quran and general subjects."
  );

  assert.equal(
    formatOfficeDaysFromWorkingDays([
      "Saturday",
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
    ]),
    "Saturday to Thursday (Closed Friday)"
  );
  assert.equal(
    formatOfficeDaysFromWorkingDays([
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
    ]),
    "Monday to Friday (Closed Saturday, Sunday)"
  );
  assert.equal(
    formatOfficeDaysFromWorkingDays(["Wednesday", "Saturday", "Monday"]),
    "Saturday, Monday, Wednesday"
  );
  assert.equal(formatOfficeDaysFromWorkingDays([]), "");
  console.log("  ✔ [PASS] About normalization, interpolation & office-days derivation verified");
}

// 2. Zod API schema validation (focused on About section only)
{
  const valid = homepageContentUpdateSchema.safeParse({
    about_heading: "About us",
    about_paragraphs: ["Paragraph one."],
    principles: [{ title: "Care", text: "Daily support." }],
    branches_heading: "Branches",
    branches: ["Campus A"],
  });
  assert.equal(valid.success, true, "Valid About payload must pass schema");
  console.log("  ✔ [PASS] homepageContentUpdateSchema validation verified");
}

// 3. Static audit: existing DB tables + About section never hardcoded
{
  const gateway = readSrc("src/components/landing/institutional-gateway.tsx");
  const chrome = readSrc("src/components/landing/gateway-chrome.tsx");
  const homePage = readSrc("src/app/page.tsx");
  const rootLayout = readSrc("src/app/layout.tsx");
  const admissionPage = readSrc("src/app/admission/page.tsx");
  const publicAdmission = readSrc("src/components/landing/public-admission-page.tsx");

  for (const banned of [
    "const PRINCIPLES",
    "const BRANCHES",
    "const GRADE_SCALE",
    "const WEEK_DAYS",
    "INSTITUTION_DEFAULTS",
    "Basurhat Model",
    "TC-2026-000042",
    "Saturday to Thursday (Closed Friday)",
  ]) {
    assert.ok(
      !gateway.includes(banned),
      `institutional-gateway.tsx must not hardcode "${banned}"`
    );
  }

  assert.ok(
    !chrome.includes('"2012"'),
    'gateway-chrome.tsx must not hardcode "2012"'
  );

  assert.ok(
    !homePage.includes("INSTITUTION_DEFAULTS") &&
      homePage.includes("generateMetadata") &&
      homePage.includes("getPublicHomepageReferenceData"),
    "src/app/page.tsx must use generateMetadata and load live grading/working days from DB"
  );

  assert.ok(
    !rootLayout.includes("Basurhat Model Madrasah") &&
      rootLayout.includes("generateMetadata"),
    "src/app/layout.tsx must load metadata dynamically from DB"
  );

  assert.ok(
    !admissionPage.includes("Basurhat Model Madrasah") &&
      admissionPage.includes("generateMetadata"),
    "src/app/admission/page.tsx must load metadata dynamically from DB"
  );

  assert.ok(
    !publicAdmission.includes("INSTITUTION_DEFAULTS") &&
      !publicAdmission.includes("Saturday to Thursday (Closed Friday)"),
    "public-admission-page.tsx must derive school details and office days from DB"
  );

  const homepageApi = readSrc("src/app/api/settings/homepage/route.ts");
  assert.ok(
    (homepageApi.match(/requireRole\(\["super_admin",\s*"admin"\]\)/g)?.length ?? 0) >= 2,
    "Both GET and PUT /api/settings/homepage must require admin/super_admin role"
  );

  // 4. Regression guards: shared session helper, mobile drawer, scroll spy, modal width, cache & revalidation
  assert.ok(
    homePage.includes("getPublicStaffSignedIn") &&
      homePage.includes("currentYear") &&
      !homePage.includes("createServerSupabaseClient"),
    "src/app/page.tsx must reuse getPublicStaffSignedIn() in parallel and pass server currentYear"
  );

  assert.ok(
    gateway.includes("handleMobileHashClick") &&
      gateway.includes("h-[69px]") &&
      gateway.includes("menuButtonRef") &&
      gateway.includes("sm:max-w-xl") &&
      gateway.includes("MAX_SERIAL_LENGTH") &&
      !gateway.includes("scroll-smooth"),
    "institutional-gateway.tsx must prevent mobile drawer jump, unlock hash scroll, use sm:max-w-xl dialog, and bound serial length"
  );

  const publicShell = readSrc("src/components/layout/public-shell.tsx");
  assert.ok(
    publicShell.includes("h-[69px]") && publicShell.includes("menuButtonRef"),
    "public-shell.tsx must prevent mobile drawer layout jump and restore trigger focus"
  );

  const publicNotices = readSrc("src/lib/supabase/public-notices.ts");
  assert.ok(
    publicNotices.includes("inFlightNotices"),
    "public-notices.ts must deduplicate concurrent in-flight fetches"
  );

  const noticeApi = readSrc("src/app/api/administration/notice/route.ts");
  assert.ok(
    noticeApi.includes('revalidatePath("/")') &&
      noticeApi.includes('revalidatePath("/notices")'),
    "Notice mutations must revalidate / and /notices alongside in-memory cache invalidation"
  );

  const publicHomepage = readSrc("src/lib/supabase/public-homepage.ts");
  assert.ok(
    publicHomepage.includes("CANONICAL_WEEK_ORDER") &&
      publicHomepage.includes("cacheable"),
    "public-homepage.ts must sort/dedupe working days and avoid caching partial query errors"
  );

  console.log("  ✔ [PASS] Zero hardcoded institutional/About/grading/schedule data & homepage regressions verified");
}

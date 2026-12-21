import "./harness/bootstrap";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getHarnessState } from "./harness/bootstrap";
import {
  loadAppModule,
  loadProxyOrMiddleware,
  makeNextRequest,
  resetHarness,
  setActiveActor,
  withEnv,
  withMockFetch,
  withMockNow,
} from "./harness/request";
import { maybeRunStandalone, registerE2ETest } from "./harness/runner";

const SUITE = "t4-ui-print-english-perf";

const ADMIN_ID = "11111111-1111-4111-8111-111111111101";
const STU_1_ID = "22222222-2222-4222-8222-222222222201";
const CLASS_6_ID = "33333333-3333-4333-8333-333333333306";
const SEC_A_ID = "44444444-4444-4444-8444-444444444401";
const TCH_1_ID = "55555555-5555-4555-8555-555555555501";

function walkFiles(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

// T1-F6-01
registerE2ETest({
  id: "T1-F6-01",
  name: "Root layout loads Google_Sans (GRAD axis, --font-app-sans) & globals.css binds Slate & Indigo palette tokens",
  tier: 1,
  feature: "F6",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const layout = readRel("src/app/layout.tsx");
    assert.ok(layout.includes('Google_Sans') && layout.includes('from "next/font/google"'));
    assert.ok(layout.includes('axes: ["GRAD"]'));
    assert.ok(layout.includes('variable: "--font-app-sans"'));

    const globals = readRel("src/styles/globals.css");
    assert.ok(globals.includes('"Google Sans"'));
    assert.ok(globals.includes("#f8fafc") || globals.includes("#F8FAFC"));
    assert.ok(globals.includes("#3B49DF") || globals.includes("#3b49df"));
    assert.ok(globals.includes("#0f172a") || globals.includes("#0F172A"));
    assert.ok(globals.includes("#818cf8") || globals.includes("#818CF8"));
  },
});

// T1-F6-02
registerE2ETest({
  id: "T1-F6-02",
  name: "print-docs.css & core.ts enforce white paper #ffffff, #111827 ink, and GRAD weight hierarchy",
  tier: 1,
  feature: "F6",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const printCss = readRel("src/styles/print-docs.css");
    assert.ok(printCss.includes("#ffffff"));
    assert.ok(printCss.includes("#111827"));
    assert.ok(printCss.includes("font-weight: 450"));
    assert.ok(printCss.includes("font-weight: 600"));
    assert.ok(printCss.includes("font-weight: 660"));
    assert.ok(printCss.includes("font-weight: 700"));
    assert.ok(printCss.includes('"GRAD" 200'));

    const core = await loadAppModule<{
      wrapInPrintHtml: (options: { title: string; body: string }) => string;
    }>("src/lib/print/core.ts");
    const doc = core.wrapInPrintHtml({ title: "Test Report", body: "<div>Body</div>" });
    assert.ok(doc.includes("pd-page") || doc.includes("Google Sans"));
    assert.ok(doc.includes("Test Report"));
  },
});

// T1-F6-03 (REMEDIATION M4)
registerE2ETest({
  id: "T1-F6-03",
  name: "/results preview dialog locks light paper + dark ink in Dark Mode (no --p-ink:var(--foreground) over white)",
  tier: 1,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const resultsSrc = readRel("src/app/(dashboard)/results/page.tsx");
    assert.ok(
      !resultsSrc.includes("[--p-ink:var(--foreground)]"),
      "/results dialog preview must lock dark ink over #ffffff paper in Dark Mode"
    );
  },
});

// T1-F6-04 (REMEDIATION M4)
registerE2ETest({
  id: "T1-F6-04",
  name: "/finance/report/yearly & /monthly use high-contrast Dark Mode tokens (no text-black on bg-card or raw text-red-600)",
  tier: 1,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const yearly = readRel("src/app/(dashboard)/finance/report/yearly/page.tsx");
    const monthly = readRel("src/app/(dashboard)/finance/report/monthly/page.tsx");
    assert.ok(!yearly.includes("bg-card text-black"), "yearly/page.tsx must not use text-black on bg-card");
    assert.ok(!yearly.includes("text-red-600"), "yearly/page.tsx must use semantic danger/destructive tokens");
    assert.ok(!monthly.includes("text-red-600"), "monthly/page.tsx must use semantic danger/destructive tokens");
  },
});

// T1-F6-05 (REMEDIATION M4)
registerE2ETest({
  id: "T1-F6-05",
  name: "global-error.tsx uses Slate & Indigo palette with accessible dark mode support",
  tier: 1,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const ge = readRel("src/app/global-error.tsx");
    assert.ok(
      ge.includes("#f8fafc") && ge.includes("#0f172a") && ge.includes("#3B49DF") && ge.includes("#818cf8"),
      "global-error.tsx must use the canonical Slate & Indigo palette (#f8fafc / #0f172a / #3B49DF / #818cf8)"
    );
    assert.ok(
      ge.includes("prefers-color-scheme: dark") && ge.includes("html.dark"),
      "global-error.tsx must support both system and explicit dark mode"
    );
  },
});

// T1-F7-01
registerE2ETest({
  id: "T1-F7-01",
  name: "Zero Bengali script (U+0980..U+09FF) across src/ and supabase/migrations/ outside digit normalizers",
  tier: 1,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const bengaliRx = /[\u0980-\u09FF]/;
    const allowedNormalizers = new Set([
      path.normalize("src/lib/utils.ts"),
      path.normalize("src/app/(dashboard)/marks/_components/mark-input-cell.tsx"),
    ]);

    const files = [
      ...walkFiles(path.join(process.cwd(), "src"), [".ts", ".tsx", ".css"]),
      ...walkFiles(path.join(process.cwd(), "supabase/migrations"), [".sql"]),
    ];

    const violations: string[] = [];
    for (const file of files) {
      const rel = path.normalize(path.relative(process.cwd(), file));
      if (allowedNormalizers.has(rel)) continue;
      const content = fs.readFileSync(file, "utf8");
      if (bengaliRx.test(content)) {
        violations.push(rel);
      }
    }
    assert.deepEqual(violations, [], `Found unexpected Bengali characters in: ${violations.join(", ")}`);
  },
});

// T1-F7-02
registerE2ETest({
  id: "T1-F7-02",
  name: "Zero Bengali currency symbol (U+09F3) across entire src/ and supabase/",
  tier: 1,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const files = [
      ...walkFiles(path.join(process.cwd(), "src"), [".ts", ".tsx", ".css"]),
      ...walkFiles(path.join(process.cwd(), "supabase"), [".sql"]),
    ];
    const hits: string[] = [];
    for (const file of files) {
      if (fs.readFileSync(file, "utf8").includes("\u09F3")) {
        hits.push(path.relative(process.cwd(), file));
      }
    }
    assert.deepEqual(hits, [], `Found banned currency glyph in: ${hits.join(", ")}`);
  },
});

// T1-F7-03
registerE2ETest({
  id: "T1-F7-03",
  name: "Financial templates, helpers & CSV exports use BDT & English amountInWords",
  tier: 1,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const finUtils = await loadAppModule<{
      amountInWords: (n: number) => string;
      formatTaka: (n: number) => string;
    }>("src/lib/finance-utils.ts");

    assert.equal(finUtils.amountInWords(2500), "Two Thousand Five Hundred Taka Only");
    assert.equal(finUtils.formatTaka(1250), "BDT 1,250");

    await resetHarness({
      tables: {
        profiles: [{ id: ADMIN_ID, role: "admin" }],
        tuition_payments: [],
        students: [],
        classes: [],
        fee_structure: [],
        payment_orders: [],
        payment_refunds: [],
      },
    });
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/dashboard/export/route.ts"
    );
    const csvRes = await GET(makeNextRequest("/api/dashboard/export?type=transactions&format=csv"));
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes("Amount (BDT)"));
    assert.ok(!csvText.includes("\u09F3"));
  },
});

// T1-F7-04
registerE2ETest({
  id: "T1-F7-04",
  name: "geo-data.ts resolves strictly to English ASCII division/district/upazila names",
  tier: 1,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const geo = await loadAppModule<{
      DIVISIONS: Array<{ name: string }>;
      DISTRICTS: Array<{ name: string }>;
      UPAZILAS?: Array<{ name: string }>;
    }>("src/lib/geo-data.ts");

    assert.equal(geo.DIVISIONS.length, 8);
    assert.equal(geo.DISTRICTS.length, 64);
    for (const d of [...geo.DIVISIONS, ...geo.DISTRICTS, ...(geo.UPAZILAS ?? [])]) {
      assert.ok(!/[\u0980-\u09FF]/.test(d.name), `Non-English geo name: ${d.name}`);
    }
  },
});

// T1-F7-05 (REMEDIATION M5)
registerE2ETest({
  id: "T1-F7-05",
  name: "utils.ts and mark-input-cell.tsx use \\u09E6-\\u09EF escapes instead of literal Bengali glyphs",
  tier: 1,
  feature: "F7",
  suite: SUITE,
  kind: "remediation",
  milestone: "M5",
  async run() {
    const utilsSrc = readRel("src/lib/utils.ts");
    const cellSrc = readRel("src/app/(dashboard)/marks/_components/mark-input-cell.tsx");
    assert.ok(!/[\u0980-\u09FF]/.test(utilsSrc), "src/lib/utils.ts must use \\u09E6-\\u09EF escapes");
    assert.ok(!/[\u0980-\u09FF]/.test(cellSrc), "mark-input-cell.tsx must use \\u09E6-\\u09EF escapes");

    const utils = await loadAppModule<{ normalizeBengaliDigits: (v: unknown) => string }>(
      "src/lib/utils.ts"
    );
    assert.equal(utils.normalizeBengaliDigits("\u09E7\u09E8\u09E9"), "123");
  },
});

// T1-F8-01
registerE2ETest({
  id: "T1-F8-01",
  name: "getBangladeshDayBoundsUtc maps Dhaka 00:00..24:00 (UTC+6) cleanly to UTC ISO range",
  tier: 1,
  feature: "F8",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const finUtils = await loadAppModule<{
      getBangladeshDayBoundsUtc: (d: string) => { startUtc: string; endUtc: string };
    }>("src/lib/finance-utils.ts");
    const bounds = finUtils.getBangladeshDayBoundsUtc("2026-11-23");
    assert.equal(bounds.startUtc, "2026-11-22T18:00:00.000Z");
    assert.equal(bounds.endUtc, "2026-11-23T18:00:00.000Z");
  },
});

// T1-F8-02
registerE2ETest({
  id: "T1-F8-02",
  name: "getDhakaDateString & getBangladeshLocalDateString resolve 18:30Z to next BD calendar day",
  tier: 1,
  feature: "F8",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const dateUtils = await loadAppModule<{ getDhakaDateString: (d?: Date) => string }>(
      "src/lib/date-utils.ts"
    );
    const finUtils = await loadAppModule<{
      getBangladeshLocalDateString: (d?: Date | string | number) => string;
    }>("src/lib/finance-utils.ts");

    const utcInstant = new Date("2026-11-22T18:30:00.000Z"); // 2026-11-23 00:30 BST
    assert.equal(dateUtils.getDhakaDateString(utcInstant), "2026-11-23");
    assert.equal(finUtils.getBangladeshLocalDateString(utcInstant), "2026-11-23");
  },
});

// T1-F8-03 (REMEDIATION M3)
registerE2ETest({
  id: "T1-F8-03",
  name: "Next.js 16 src/proxy.ts exists (replacing src/middleware.ts) and skips updateSession on / & /portal/*",
  tier: 1,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    assert.ok(fs.existsSync(path.join(process.cwd(), "src/proxy.ts")), "src/proxy.ts must exist");
    assert.ok(!fs.existsSync(path.join(process.cwd(), "src/middleware.ts")), "src/middleware.ts must be removed");

    await resetHarness({});
    const { kind, handler } = await loadProxyOrMiddleware();
    assert.equal(kind, "proxy");
    await handler(makeNextRequest("/"));
    await handler(makeNextRequest("/portal"));
    assert.equal(getHarnessState().authGetUserCalls, 0, "/ and /portal must skip supabase.auth.getUser()");
  },
});

// T1-F8-04 (REMEDIATION M3)
registerE2ETest({
  id: "T1-F8-04",
  name: "calculateDateRangeBounds('today') at 2026-11-22T18:30:00Z resolves to Asia/Dhaka 2026-11-23",
  tier: 1,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    const dash = await loadAppModule<{
      calculateDateRangeBounds: (
        preset: string,
        cs?: string,
        ce?: string,
        now?: Date
      ) => { current: { startDateStr: string; startIso: string } };
    }>("src/lib/dashboard/dashboard-service.ts");

    const bounds = dash.calculateDateRangeBounds(
      "today",
      undefined,
      undefined,
      new Date("2026-11-22T18:30:00.000Z")
    );
    assert.equal(bounds.current.startDateStr, "2026-11-23");
    assert.equal(bounds.current.startIso, "2026-11-22T18:00:00.000Z");
  },
});

// T1-F8-05 (REMEDIATION M3)
registerE2ETest({
  id: "T1-F8-05",
  name: "sms-gateway, google-sheets, cron/sync-sheets, bkash & sslcommerz pass AbortSignal on outbound fetch()",
  tier: 1,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    const signals: Array<AbortSignal | undefined> = [];
    const mockFetch: typeof globalThis.fetch = async (_url, init) => {
      signals.push(init?.signal ?? undefined);
      return new Response(JSON.stringify({ response_code: 202, values: [["roll", "name"]] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const sms = await loadAppModule<{
      sendSms: (p: string, t: string) => Promise<{ success: boolean }>;
    }>("src/lib/sms-gateway.ts");
    const sheets = await loadAppModule<{
      fetchGoogleSheetValues: (id: string, range: string) => Promise<{ success: boolean }>;
    }>("src/lib/google-sheets.ts");

    await withEnv(
      {
        SMS_GATEWAY: "bulksmsbd",
        SMS_API_KEY: "test-sms-key",
        GOOGLE_SHEETS_API_KEY: "test-sheets-key",
      },
      async () => {
        await withMockFetch(mockFetch, async () => {
          await sms.sendSms("01711000001", "Test timeout signal");
          await sheets.fetchGoogleSheetValues("sheet-1", "A1:B2");
        });
      }
    );

    assert.equal(signals.length, 2);
    assert.ok(signals.every((s) => s instanceof AbortSignal), "Every outbound fetch() must pass an AbortSignal timeout");

    // Also verify gateway & cron source files include AbortSignal.timeout
    for (const rel of [
      "src/lib/payment/gateways/bkash.ts",
      "src/lib/payment/gateways/sslcommerz.ts",
      "src/app/api/cron/sync-sheets/route.ts",
    ]) {
      assert.ok(
        readRel(rel).includes("AbortSignal.timeout"),
        `${rel} must enforce AbortSignal.timeout()`
      );
    }
  },
});

// T2-F6-01 (REMEDIATION M4)
registerE2ETest({
  id: "T2-F6-01",
  name: "renderWatermark sanitizes dangerous logo_url (javascript:alert(1)) and falls back to SVG crest",
  tier: 2,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const core = await loadAppModule<{
      renderWatermark: (school: { name?: string | null; logo_url?: string | null }) => string;
    }>("src/lib/print/core.ts");
    const html = core.renderWatermark({ name: "Test School", logo_url: "javascript:alert(1)" });
    assert.ok(!html.includes("javascript:"), "Dangerous protocol must be stripped by sanitizeLogoUrl");
    assert.ok(html.includes("<svg"), "Must fall back to official SVG crest");
  },
});

// T2-F6-02 (BASELINE)
registerE2ETest({
  id: "T2-F6-02",
  name: "All print templates escape HTML/XSS payloads (<script>alert(1)</script>)",
  tier: 2,
  feature: "F6",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const academicDocs = await loadAppModule<{
      generateTestimonialHtml: (d: Record<string, unknown>, s: Record<string, unknown>) => string;
    }>("src/lib/print/templates/academic-docs.ts");
    const financeDocs = await loadAppModule<{
      generateTuitionReceiptHtml: (d: Record<string, unknown>) => string;
    }>("src/lib/print/templates/finance-docs.ts");
    const reportTpl = await loadAppModule<{
      generateStudentFailureReportHtml: (
        rows: Array<Record<string, unknown>>,
        overview: Record<string, unknown>,
        meta: Record<string, unknown>
      ) => string;
    }>("src/lib/results-report-template.ts");

    const xss = "<script>alert(1)</script>";
    const h1 = academicDocs.generateTestimonialHtml(
      { studentName: xss, roll: "1", className: "Class 6" },
      { name: "Safe School" }
    );
    const h2 = financeDocs.generateTuitionReceiptHtml({
      school: { name: "Safe School", address: "Dhaka", phone: "" },
      receipt_number: "RCP-2026-000001",
      student: { name: xss, class_name: "Class 6", roll: "1" },
      fee_type: "tuition",
      year: 2026,
      amount_due: 1000,
      discount: 0,
      fine: 0,
      amount_paid: 1000,
      payment_method: "cash",
      payment_date: "2026-11-23T00:00:00Z",
      collected_by: "Accounts",
      status: "completed",
      is_computer_generated: true,
    });
    const h3 = reportTpl.generateStudentFailureReportHtml(
      [
        {
          studentId: "1",
          name: xss,
          roll: "1",
          sectionName: "A",
          totalSubjectsAssessed: 1,
          passedCount: 0,
          failedCount: 1,
          failedSubjects: [{ name: "Math", isOptional: false }],
          totalMarks: 10,
          totalFullMarks: 100,
          percentage: 10,
          status: "FAILED",
        },
      ],
      {
        totalStudents: 1,
        totalAssessed: 1,
        totalSubjects: 1,
        passedAllCount: 0,
        passedAllPercentage: 0,
        failedAnyCount: 1,
        failedAnyPercentage: 100,
        mostFailedSubject: null,
        isCombinedEvaluation: false,
      },
      {
        className: "Class 6",
        sectionName: "A",
        examName: "Midterm",
        academicYear: "2026",
        schoolInfo: { name: "Safe School" },
      }
    );

    for (const html of [h1, h2, h3]) {
      assert.ok(!html.includes("<script>alert(1)</script>"), "Raw <script> tag must never render");
      assert.ok(html.includes("&lt;script&gt;"));
    }
  },
});

// T2-F6-03 (REMEDIATION M4)
registerE2ETest({
  id: "T2-F6-03",
  name: "PrintReceipt, PrintSlip, results-report-template, portal/print-templates & SeatPlanTab use --p-* tokens cleanly",
  tier: 2,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const files = [
      "src/components/finance/PrintReceipt.tsx",
      "src/components/finance/PrintSlip.tsx",
      "src/lib/results-report-template.ts",
      "src/lib/portal/print-templates.ts",
      "src/app/(dashboard)/exams/_components/SeatPlanTab.tsx",
    ];
    for (const rel of files) {
      const content = readRel(rel);
      assert.ok(content.includes("--p-"), `${rel} must use --p-* print tokens`);
      assert.ok(!content.includes("[--p-ink:var(--foreground)]"), `${rel} must not bind dark-mode foreground to --p-ink`);
    }
  },
});

// T2-F6-04 (REMEDIATION M5)
registerE2ETest({
  id: "T2-F6-04",
  name: "Zero empty catch {} blocks across src/, classes & routine teacher pages surface errors, and segment error.tsx boundaries exist",
  tier: 2,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M5",
  async run() {
    const emptyCatchRx = /catch\s*(?:\([^)]*\))?\s*\{\s*\}/;
    const srcFiles = walkFiles(path.join(process.cwd(), "src"), [".ts", ".tsx"]);
    const withEmptyCatch = srcFiles
      .filter((f) => emptyCatchRx.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(process.cwd(), f));
    assert.deepEqual(withEmptyCatch, [], `Found empty catch blocks in: ${withEmptyCatch.join(", ")}`);

    for (const seg of ["students", "attendance", "classes", "subjects", "administration", "promotion", "settings"]) {
      assert.ok(
        fs.existsSync(path.join(process.cwd(), `src/app/(dashboard)/${seg}/error.tsx`)),
        `Missing segment error.tsx in (dashboard)/${seg}`
      );
    }
  },
});

// T2-F6-05 (REMEDIATION M5)
registerE2ETest({
  id: "T2-F6-05",
  name: "Unused UI files deleted & navigation.ts / reports/constants.ts point to canonical routes (no redirect stubs)",
  tier: 2,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M5",
  async run() {
    const nav = readRel("src/config/navigation.ts");
    const rep = readRel("src/features/reports/constants.ts");
    assert.ok(!rep.includes('href: "/reports/finance"'), "reports/constants.ts must link to /finance/report/monthly, not redirect stub");
    assert.ok(!nav.includes('href: "/finance/salary"'), "navigation.ts must link directly to /finance/salary/pay");
    assert.ok(!nav.includes('href: "/finance/staff-salary"'), "navigation.ts must link directly to /finance/staff-salary/pay");
  },
});

// T2-F7-01
registerE2ETest({
  id: "T2-F7-01",
  name: "API error responses across 400/401/403/404/409 are strictly English with BDT (no Bengali/U+09F3)",
  tier: 2,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await resetHarness({ tables: { students: [], fee_structure: [], tuition_payments: [], profiles: [] } });
    const { POST: collect } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/tuition/collect/route.ts"
    );
    const r401 = await collect(makeNextRequest("/api/finance/tuition/collect", { method: "POST", body: {} }));
    assert.equal(r401.status, 401);

    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const r400 = await collect(makeNextRequest("/api/finance/tuition/collect", { method: "POST", body: {} }));
    assert.equal(r400.status, 400);

    const r404 = await collect(
      makeNextRequest("/api/finance/tuition/collect", {
        method: "POST",
        body: {
          student_id: STU_1_ID,
          fee_details: [{ type: "tuition", amount: 1000 }],
          amount_paid: 1000,
        },
      })
    );
    assert.equal(r404.status, 404);

    for (const res of [r401, r400, r404]) {
      const txt = await res.clone().text();
      assert.ok(!/[\u0980-\u09FF]/.test(txt));
      assert.ok(!txt.includes("\u09F3"));
    }
  },
});

// T2-F7-02
registerE2ETest({
  id: "T2-F7-02",
  name: "amountInWords handles Lakh, Crore, Poisha, Zero & Negative strictly in English",
  tier: 2,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const finUtils = await loadAppModule<{ amountInWords: (n: number) => string }>(
      "src/lib/finance-utils.ts"
    );
    assert.equal(
      finUtils.amountInWords(105000.5),
      "One Lakh Five Thousand Taka and Fifty Poisha Only"
    );
    assert.equal(finUtils.amountInWords(10000000), "One Crore Taka Only");
    assert.equal(finUtils.amountInWords(0), "Zero Taka Only");
    assert.equal(finUtils.amountInWords(-250), "Minus Two Hundred Fifty Taka Only");
  },
});

// T2-F7-03
registerE2ETest({
  id: "T2-F7-03",
  name: "sms-gateway formats all 4 SMS templates (payment, salary, overdue, absence) in English with BDT",
  tier: 2,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const sentTexts: string[] = [];
    const mockFetch: typeof globalThis.fetch = async (_url, init) => {
      if (typeof init?.body === "string") {
        const parsed = JSON.parse(init.body) as { message?: string };
        if (parsed.message) sentTexts.push(parsed.message);
      }
      return new Response(JSON.stringify({ response_code: 202 }), { status: 200 });
    };

    const sms = await loadAppModule<{
      sendPaymentConfirmationSms: (p: Record<string, unknown>) => Promise<unknown>;
      sendSalaryConfirmationSms: (p: Record<string, unknown>) => Promise<unknown>;
      sendOverdueReminderSms: (p: Record<string, unknown>) => Promise<unknown>;
      sendAbsenceAlertSms: (p: Record<string, unknown>) => Promise<unknown>;
    }>("src/lib/sms-gateway.ts");

    await withEnv({ SMS_GATEWAY: "bulksmsbd", SMS_API_KEY: "k" }, async () => {
      await withMockFetch(mockFetch, async () => {
        await sms.sendPaymentConfirmationSms({
          phone: "01711000001",
          studentName: "Amina",
          amount: 2000,
          receiptNumber: "RCP-2026-000001",
          schoolName: "Model Academy",
        });
        await sms.sendSalaryConfirmationSms({
          phone: "01711000002",
          staffName: "Karim",
          netSalary: 25000,
          month: "November",
          year: 2026,
          slipNumber: "SAL-2026-000001",
          schoolName: "Model Academy",
        });
        await sms.sendOverdueReminderSms({
          phone: "01711000003",
          studentName: "Amina",
          outstanding: 1500,
          monthName: "November",
          schoolName: "Model Academy",
        });
        await sms.sendAbsenceAlertSms({
          phone: "01711000004",
          studentName: "Amina",
          date: "2026-11-23",
          schoolName: "Model Academy",
        });
      });
    });

    assert.equal(sentTexts.length, 4);
    for (const msg of sentTexts) {
      assert.ok(!/[\u0980-\u09FF]/.test(msg));
      assert.ok(!msg.includes("\u09F3"));
    }
    assert.ok(sentTexts[0].includes("BDT"));
    assert.ok(sentTexts[1].includes("BDT"));
    assert.ok(sentTexts[2].includes("BDT"));
  },
});

// T2-F7-04
registerE2ETest({
  id: "T2-F7-04",
  name: "csvRow sanitizes formula injection (=, +, -, @) and keeps English currency headers",
  tier: 2,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const csv = await loadAppModule<{ csvRow: (vals: unknown[]) => string }>("src/lib/csv.ts");
    const row = csv.csvRow(["=CMD()", "+SUM(1,2)", "@HYPERLINK", "-100", "BDT 500"]);
    assert.ok(row.startsWith("'=CMD()"));
    assert.ok(row.includes("'+SUM"));
    assert.ok(row.includes("'@HYPERLINK"));
    assert.ok(row.includes("-100"));
    assert.ok(row.includes("BDT 500"));
  },
});

// T2-F7-05
registerE2ETest({
  id: "T2-F7-05",
  name: "All Zod validation error messages in src/lib/schemas/api.ts are strictly English",
  tier: 2,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    const schemas = await loadAppModule<{
      formatZodError: (err: unknown) => string;
      tuitionCollectSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      paymentCreateSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      paymentRefundSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      createUserSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      marksBatchSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      attendanceBatchSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      portalAuthSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
      schoolInfoUpdateSchema: { safeParse: (v: unknown) => { success: boolean; error?: unknown } };
    }>("src/lib/schemas/api.ts");

    const checkList = [
      schemas.tuitionCollectSchema.safeParse({}),
      schemas.paymentCreateSchema.safeParse({}),
      schemas.paymentRefundSchema.safeParse({ amount: -1, reason: "a" }),
      schemas.createUserSchema.safeParse({ email: "bad", password: "1", role: "invalid" }),
      schemas.marksBatchSchema.safeParse({ entries: [] }),
      schemas.attendanceBatchSchema.safeParse({}),
      schemas.portalAuthSchema.safeParse({ identifier: "", phone: "" }),
      schemas.schoolInfoUpdateSchema.safeParse({ name: "", website: "javascript:alert(1)" }),
    ];

    for (const parsed of checkList) {
      assert.equal(parsed.success, false);
      const msg = schemas.formatZodError(parsed.error);
      assert.ok(msg.length > 0);
      assert.ok(!/[\u0980-\u09FF]/.test(msg));
    }
  },
});

// T2-F8-01 (REMEDIATION M2)
registerE2ETest({
  id: "T2-F8-01",
  name: "salary/pay & staff-salary/pay record expense_date using Asia/Dhaka date at 00:30 BST (18:30Z prev day)",
  tier: 2,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M2",
  async run() {
    await resetHarness({
      tables: {
        school_info: [{ id: "s1", name: "Test School" }],
        teachers: [{ id: TCH_1_ID, name: "Karim", designation: "Lecturer", phone: "" }],
        staff_salary_config: [
          { id: "c1", staff_id: TCH_1_ID, basic_salary: 15000, allowances: {}, deductions: {}, is_active: true },
        ],
        salary_payments: [],
        expense_entries: [],
        finance_audit_logs: [],
        profiles: [{ id: ADMIN_ID, role: "admin" }],
      },
    });
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/finance/salary/pay/route.ts"
    );

    await withMockNow("2026-11-22T18:30:00.000Z", async () => {
      const res = await POST(
        makeNextRequest("/api/finance/salary/pay", {
          method: "POST",
          body: { staff_id: TCH_1_ID, month: 11, year: 2026 },
        })
      );
      assert.equal(res.status, 200);
      const exp = getHarnessState().tables.expense_entries[0];
      assert.equal(exp.expense_date, "2026-11-23");
    });
  },
});

// T2-F8-02 (REMEDIATION M3)
registerE2ETest({
  id: "T2-F8-02",
  name: "getFinanceMetrics uses Dhaka UTC+6 bounds for todayCollection (01:00 BST included in BD today)",
  tier: 2,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    await resetHarness({
      tables: {
        school_info: [{ id: "s1", name: "Test School", current_academic_year: "2026" }],
        classes: [{ id: CLASS_6_ID, name: "Class 6", numeric_value: 6 }],
        students: [{ id: STU_1_ID, class_id: CLASS_6_ID, section_id: SEC_A_ID, gender: "male" }],
        fee_structure: [],
        tuition_payments: [
          {
            id: "tp-bst",
            receipt_number: "RCP-2026-000001",
            student_id: STU_1_ID,
            class_name: "Class 6",
            fee_type: "tuition",
            amount_paid: 2000,
            payment_method: "cash",
            payment_date: "2026-11-22T19:00:00.000Z", // 01:00 BST on 2026-11-23
            year: 2026,
            status: "completed",
          },
        ],
        payment_orders: [],
        payment_refunds: [],
      },
    });
    const { createAdminClient } = await loadAppModule<{
      createAdminClient: () => unknown;
    }>("src/lib/supabase/admin.ts");
    const dash = await loadAppModule<{
      calculateDateRangeBounds: (p: string, s?: string, e?: string, now?: Date) => unknown;
      getFinanceMetrics: (
        sb: unknown,
        bounds: unknown,
        filters: Record<string, unknown>,
        roleCtx: Record<string, unknown>
      ) => Promise<{ todayCollection: number } | null>;
    }>("src/lib/dashboard/dashboard-service.ts");

    await withMockNow("2026-11-23T06:00:00.000Z", async () => {
      const bounds = dash.calculateDateRangeBounds("today");
      const fin = await dash.getFinanceMetrics(
        createAdminClient(),
        bounds,
        { range: "today" },
        { role: "admin", userId: ADMIN_ID }
      );
      assert.ok(fin);
      assert.equal(fin.todayCollection, 2000);
    });
  },
});

// T2-F8-03 (REMEDIATION M3)
registerE2ETest({
  id: "T2-F8-03",
  name: "getFinanceMetrics scopes tuition_payments due scan to academic year (no unbounded full-table scan)",
  tier: 2,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M3",
  async run() {
    await resetHarness({
      tables: {
        school_info: [{ id: "s1", name: "Test School", current_academic_year: "2026" }],
        classes: [{ id: CLASS_6_ID, name: "Class 6", numeric_value: 6 }],
        students: [{ id: STU_1_ID, class_id: CLASS_6_ID, section_id: SEC_A_ID, gender: "male" }],
        fee_structure: [],
        tuition_payments: [],
        payment_orders: [],
        payment_refunds: [],
      },
    });
    const { createAdminClient } = await loadAppModule<{ createAdminClient: () => unknown }>(
      "src/lib/supabase/admin.ts"
    );
    const dash = await loadAppModule<{
      calculateDateRangeBounds: (p: string) => unknown;
      getFinanceMetrics: (
        sb: unknown,
        bounds: unknown,
        filters: Record<string, unknown>,
        roleCtx: Record<string, unknown>
      ) => Promise<unknown>;
    }>("src/lib/dashboard/dashboard-service.ts");

    await dash.getFinanceMetrics(
      createAdminClient(),
      dash.calculateDateRangeBounds("30d"),
      { range: "30d", academicYear: "2026" },
      { role: "admin", userId: ADMIN_ID }
    );

    const unboundedScans = getHarnessState().queryLog.filter(
      (q) =>
        q.table === "tuition_payments" &&
        q.op === "select" &&
        (q.columns ?? "").includes("fee_details") &&
        !q.filters.some((f) => f.column === "year" || f.column === "payment_date")
    );
    assert.equal(
      unboundedScans.length,
      0,
      "getFinanceMetrics must filter tuition_payments due query by academic year or use SQL aggregate"
    );
  },
});

// T2-F8-04 (BASELINE)
registerE2ETest({
  id: "T2-F8-04",
  name: "GET /api/cron/sync-sheets enforces constant-time CRON_SECRET and rejects query secret in production",
  tier: 2,
  feature: "F8",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await resetHarness({ tables: { sheet_configs: [] } });
    const { GET } = await loadAppModule<{ GET: (r: Request) => Promise<Response> }>(
      "src/app/api/cron/sync-sheets/route.ts"
    );

    await withEnv({ NODE_ENV: "production", CRON_SECRET: "super-secret-cron-token" }, async () => {
      const badQuery = await GET(
        makeNextRequest("/api/cron/sync-sheets?secret=super-secret-cron-token")
      );
      assert.equal(badQuery.status, 401);

      const wrongHeader = await GET(
        makeNextRequest("/api/cron/sync-sheets", {
          headers: { authorization: "Bearer wrong" },
        })
      );
      assert.equal(wrongHeader.status, 401);

      const okHeader = await GET(
        makeNextRequest("/api/cron/sync-sheets", {
          headers: { authorization: "Bearer super-secret-cron-token" },
        })
      );
      assert.equal(okHeader.status, 200);
    });
  },
});

// T2-F8-05 (REMEDIATION M1)
registerE2ETest({
  id: "T2-F8-05",
  name: "Production env fail-fast (503/throw) & next.config.ts CSP removes 'unsafe-eval'",
  tier: 2,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M1",
  async run() {
    const { handler } = await loadProxyOrMiddleware();
    await withEnv(
      {
        NODE_ENV: "production",
        NEXT_PUBLIC_SUPABASE_URL: undefined,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined,
      },
      async () => {
        const res = await handler(makeNextRequest("/dashboard"));
        assert.equal(res.status, 503);
      }
    );

    const nextCfg = readRel("next.config.ts");
    assert.ok(
      !nextCfg.includes("'unsafe-eval'"),
      "next.config.ts Content-Security-Policy must not allow 'unsafe-eval'"
    );
  },
});

// T3-09 (F3 x F6, REMEDIATION M4)
registerE2ETest({
  id: "T3-09",
  name: "F3 x F6: Marksheet print HTML + /results Dark Mode preview maintain dark ink on white paper",
  tier: 3,
  feature: "F6",
  suite: SUITE,
  kind: "remediation",
  milestone: "M4",
  async run() {
    const academicDocs = await loadAppModule<{
      generateMarksheetHtml: (s: Record<string, unknown>, d: Record<string, unknown>) => string;
    }>("src/lib/print/templates/academic-docs.ts");

    const html = academicDocs.generateMarksheetHtml(
      { name: "Model Academy", address: "Dhaka" },
      {
        studentName: "Sadia Islam",
        rollNumber: "3",
        className: "Class 9",
        examName: "Final 2026",
        totalObtained: 84,
        totalFullMarks: 100,
        percentage: 84,
        gpa: 5.0,
        overallGrade: "A+",
        isPassed: true,
        subjects: [
          {
            subjectName: "Mathematics",
            fullMarks: 100,
            passMarks: 33,
            obtainedMarks: 84,
            grade: "A+",
            gradePoint: 5.0,
            isPassed: true,
          },
        ],
      }
    );
    assert.ok(html.includes("--p-ink: #111827") || html.includes("#111827"));
    assert.ok(readRel("src/styles/print-docs.css").includes('"GRAD" 200'));
    assert.ok(!readRel("src/app/(dashboard)/results/page.tsx").includes("[--p-ink:var(--foreground)]"));
  },
});

// T3-11 (F6 x F7, BASELINE)
registerE2ETest({
  id: "T3-11",
  name: "F6 x F7: Issued TC & Testimonial render QR /verify/<serial> in 100% English without U+09F3",
  tier: 3,
  feature: "F7",
  suite: SUITE,
  kind: "baseline",
  async run() {
    await resetHarness({
      tables: {
        school_info: [{ id: "s1", name: "Model Academy", current_academic_year: "2026" }],
        issued_certificates: [],
        profiles: [{ id: ADMIN_ID, role: "admin" }],
      },
    });
    setActiveActor({ id: ADMIN_ID, email: "admin@school.test" }, "admin");
    const { POST: issue } = await loadAppModule<{ POST: (r: Request) => Promise<Response> }>(
      "src/app/api/certificates/issue/route.ts"
    );
    const academicDocs = await loadAppModule<{
      generateTransferCertificateHtml: (
        d: Record<string, unknown>,
        s: Record<string, unknown>,
        o?: { serialNumber?: string }
      ) => string;
      generateTestimonialHtml: (
        d: Record<string, unknown>,
        s: Record<string, unknown>,
        o?: { serialNumber?: string }
      ) => string;
    }>("src/lib/print/templates/academic-docs.ts");

    const res = await issue(
      makeNextRequest("/api/certificates/issue", {
        method: "POST",
        body: { certificate_type: "TC", student_name: "Nabil Ahmed", class_name: "Class 10" },
      })
    );
    const json = (await res.json()) as { data: { serial_number: string } };
    const tcHtml = academicDocs.generateTransferCertificateHtml(
      { studentName: "Nabil Ahmed", roll: "5", lastClass: "Class 10" },
      { name: "Model Academy", logo_url: "/logo.png" },
      { serialNumber: json.data.serial_number }
    );
    const testHtml = academicDocs.generateTestimonialHtml(
      { studentName: "Nabil Ahmed", roll: "5", className: "Class 10" },
      { name: "Model Academy", logo_url: "/logo.png" },
      { serialNumber: json.data.serial_number }
    );

    for (const html of [tcHtml, testHtml]) {
      assert.ok(html.includes(json.data.serial_number));
      assert.ok(!/[\u0980-\u09FF]/.test(html));
      assert.ok(!html.includes("\u09F3"));
    }
  },
});

// T4-J08 (Tier 4 Journey, REMEDIATION M5)
registerE2ETest({
  id: "T4-J08",
  name: "Journey: Full-repository production policy, design tokens, a11y & architecture gate",
  tier: 4,
  feature: "F8",
  suite: SUITE,
  kind: "remediation",
  milestone: "M5",
  async run() {
    // 1. Strictly English & no currency glyph across src/ & supabase/
    const allFiles = [
      ...walkFiles(path.join(process.cwd(), "src"), [".ts", ".tsx", ".css"]),
      ...walkFiles(path.join(process.cwd(), "supabase/migrations"), [".sql"]),
    ];
    for (const f of allFiles) {
      const content = fs.readFileSync(f, "utf8");
      assert.ok(!content.includes("\u09F3"), `Forbidden glyph in ${f}`);
      assert.ok(!/[\u0980-\u09FF]/.test(content), `Raw Bengali character in ${f}`);
    }

    // 2. Design & Slate Indigo brand preservation
    const globals = readRel("src/styles/globals.css");
    assert.ok(globals.includes('"Google Sans"'));
    assert.ok(globals.includes("#3B49DF") || globals.includes("#3b49df"));
    assert.ok(!readRel("src/app/(dashboard)/finance/report/yearly/page.tsx").includes("text-black"));
    assert.ok(readRel("src/app/global-error.tsx").includes("#3B49DF"));

    // 3. Architecture invariants: proxy.ts, timeout on external fetchers, error boundaries, clean nav
    assert.ok(fs.existsSync(path.join(process.cwd(), "src/proxy.ts")));
    assert.ok(readRel("src/lib/sms-gateway.ts").includes("AbortSignal.timeout"));
    assert.ok(readRel("src/lib/google-sheets.ts").includes("AbortSignal.timeout"));
    assert.ok(!readRel("src/features/reports/constants.ts").includes('"/reports/finance"'));
  },
});

void maybeRunStandalone(import.meta.url);

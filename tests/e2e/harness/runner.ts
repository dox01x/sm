import path from "node:path";
import { fileURLToPath } from "node:url";

export type TestTier = 1 | 2 | 3 | 4;
export type FeatureCode = "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7" | "F8";
export type TestKind = "baseline" | "remediation";
export type MilestoneCode = "M1" | "M2" | "M3" | "M4" | "M5";

export interface E2ETestCase {
  id: string;
  name: string;
  tier: TestTier;
  feature: FeatureCode;
  suite: string;
  kind: TestKind;
  milestone?: MilestoneCode;
  run: () => Promise<void> | void;
}

export interface RunnerOptions {
  tier?: TestTier;
  suite?: string;
  baselineOnly?: boolean;
  strictRemediation?: boolean;
}

export interface TestOutcome {
  test: E2ETestCase;
  status: "pass" | "fail" | "pending";
  durationMs: number;
  errorMessage?: string;
}

interface GlobalRunnerState {
  __e2eTestRegistry?: E2ETestCase[];
  __e2eCliRunnerActive?: boolean;
}

const g = globalThis as unknown as GlobalRunnerState;

function getRegistry(): E2ETestCase[] {
  if (!g.__e2eTestRegistry) {
    g.__e2eTestRegistry = [];
  }
  return g.__e2eTestRegistry;
}

export function setCliRunnerActive(active: boolean): void {
  g.__e2eCliRunnerActive = active;
}

export function registerE2ETest(testCase: E2ETestCase): void {
  const reg = getRegistry();
  if (reg.some((t) => t.id === testCase.id)) {
    throw new Error(`Duplicate E2E test ID registered: ${testCase.id}`);
  }
  reg.push(testCase);
}

export function parseCliArgs(argv: string[]): RunnerOptions {
  const options: RunnerOptions = {};
  for (const arg of argv) {
    if (arg.startsWith("--tier=")) {
      const n = Number.parseInt(arg.slice("--tier=".length), 10);
      if (n === 1 || n === 2 || n === 3 || n === 4) {
        options.tier = n;
      } else {
        throw new Error(`Invalid --tier value: ${arg}`);
      }
    } else if (arg.startsWith("--suite=")) {
      options.suite = arg.slice("--suite=".length).trim();
    } else if (arg === "--baseline-only") {
      options.baselineOnly = true;
    } else if (arg === "--strict-remediation") {
      options.strictRemediation = true;
    }
  }
  return options;
}

export async function executeE2ERunner(options: RunnerOptions = {}): Promise<number> {
  const all = getRegistry();
  const filtered = all.filter((tc) => {
    if (options.tier !== undefined && tc.tier !== options.tier) return false;
    if (options.suite && !tc.suite.toLowerCase().includes(options.suite.toLowerCase())) {
      return false;
    }
    if (options.baselineOnly && tc.kind !== "baseline") return false;
    return true;
  });

  console.log("\n================================================================================");
  console.log("  E2E OPAQUE-BOX TEST SUITE (Tiers 1-4 | Features F1-F8)");
  console.log("================================================================================");
  console.log(
    `Selected tests: ${filtered.length} / ${all.length}` +
      (options.tier ? ` | Tier=${options.tier}` : "") +
      (options.suite ? ` | Suite~=${options.suite}` : "") +
      (options.baselineOnly ? " | Baseline-Only" : "") +
      (options.strictRemediation ? " | Strict-Remediation" : "")
  );

  const outcomes: TestOutcome[] = [];
  const startAll = Date.now();

  for (const tc of filtered) {
    const start = Date.now();
    try {
      await tc.run();
      const durationMs = Date.now() - start;
      outcomes.push({ test: tc, status: "pass", durationMs });
      const tag = tc.kind === "baseline" ? "BASE" : tc.milestone ?? "REM";
      console.log(`  [PASS] [${tag}] ${tc.id} — ${tc.name} (${durationMs}ms)`);
    } catch (err: unknown) {
      const durationMs = Date.now() - start;
      const msg = err instanceof Error ? err.message : String(err);
      if (tc.kind === "remediation") {
        const milestone = tc.milestone ?? "M?";
        outcomes.push({ test: tc, status: "pending", durationMs, errorMessage: msg });
        console.log(`  [PENDING ${milestone}] ${tc.id} — ${tc.name} (${durationMs}ms)`);
        console.log(`      -> ${msg.split("\n")[0]}`);
      } else {
        outcomes.push({ test: tc, status: "fail", durationMs, errorMessage: msg });
        console.error(`  [FAIL] [BASE] ${tc.id} — ${tc.name} (${durationMs}ms)`);
        console.error(`      -> ${msg}`);
      }
    }
  }

  const totalMs = Date.now() - startAll;

  const baselineOutcomes = outcomes.filter((o) => o.test.kind === "baseline");
  const remediationOutcomes = outcomes.filter((o) => o.test.kind === "remediation");
  const baselinePassed = baselineOutcomes.filter((o) => o.status === "pass").length;
  const baselineFailed = baselineOutcomes.filter((o) => o.status === "fail").length;
  const remPassed = remediationOutcomes.filter((o) => o.status === "pass").length;
  const remPending = remediationOutcomes.filter((o) => o.status === "pending").length;

  console.log("\n--------------------------------------------------------------------------------");
  console.log("  TIER SUMMARY");
  console.log("--------------------------------------------------------------------------------");
  for (const tier of [1, 2, 3, 4] as const) {
    const tOut = outcomes.filter((o) => o.test.tier === tier);
    if (tOut.length === 0) continue;
    const p = tOut.filter((o) => o.status === "pass").length;
    const f = tOut.filter((o) => o.status === "fail").length;
    const pend = tOut.filter((o) => o.status === "pending").length;
    console.log(`  Tier ${tier}: total=${tOut.length} | pass=${p} | fail=${f} | pending=${pend}`);
  }

  if (remediationOutcomes.length > 0) {
    console.log("\n  REMEDIATION MILESTONE SUMMARY");
    for (const ms of ["M1", "M2", "M3", "M4", "M5"] as const) {
      const mOut = remediationOutcomes.filter((o) => o.test.milestone === ms);
      if (mOut.length === 0) continue;
      const p = mOut.filter((o) => o.status === "pass").length;
      const pend = mOut.filter((o) => o.status === "pending").length;
      console.log(`  ${ms}: total=${mOut.length} | pass=${p} | pending=${pend}`);
    }
  }

  console.log("\n================================================================================");
  console.log(
    `  BASELINE: ${baselinePassed}/${baselineOutcomes.length} passed, ${baselineFailed} failed`
  );
  console.log(
    `  REMEDIATION: ${remPassed}/${remediationOutcomes.length} passed, ${remPending} pending`
  );
  console.log(`  TOTAL DURATION: ${(totalMs / 1000).toFixed(2)}s`);
  console.log("================================================================================\n");

  if (baselineFailed > 0) {
    return 1;
  }
  if (options.strictRemediation && remPending > 0) {
    return 1;
  }
  return 0;
}

export async function maybeRunStandalone(importMetaUrl: string): Promise<void> {
  if (g.__e2eCliRunnerActive) return;

  const entryFile = process.argv[1] ? path.resolve(process.argv[1]) : "";
  const currentFile = path.resolve(fileURLToPath(importMetaUrl));
  if (entryFile.toLowerCase() !== currentFile.toLowerCase()) {
    return;
  }

  const options = parseCliArgs(process.argv.slice(2));
  const exitCode = await executeE2ERunner(options);
  process.exit(exitCode);
}

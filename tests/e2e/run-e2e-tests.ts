import "./harness/bootstrap";
import { executeE2ERunner, parseCliArgs, setCliRunnerActive } from "./harness/runner";

async function main(): Promise<void> {
  setCliRunnerActive(true);
  const options = parseCliArgs(process.argv.slice(2));

  await import("./t1-public-portal-verify.test");
  await import("./t2-rbac-idor-security.test");
  await import("./t2-academic-workflows.test");
  await import("./t3-finance-atomicity.test");
  await import("./t4-ui-print-english-perf.test");

  const exitCode = await executeE2ERunner(options);
  process.exit(exitCode);
}

main().catch((err: unknown) => {
  console.error("E2E test runner fatal error:", err);
  process.exit(1);
});

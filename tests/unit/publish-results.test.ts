import { validatePublishPayload } from "../../src/features/results/validation";
import { isActive } from "../../src/config/navigation";

export async function runPublishResultTests(): Promise<boolean> {
  console.log("▶ Running Unit Tests: Exam Result Publication & Validation...");

  // Test 1: Payload validation - Missing Exam ID
  const invalidPayload = { exam_id: "", is_published: true };
  const res1 = validatePublishPayload(invalidPayload);
  if (res1.valid || res1.errors.length === 0) {
    throw new Error("Validation should fail when exam_id is empty");
  }

  // Test 2: Payload validation - Valid Payload
  const validPayload = { exam_id: "exam-101", is_published: true };
  const res2 = validatePublishPayload(validPayload);
  if (!res2.valid || res2.errors.length !== 0) {
    throw new Error("Validation should pass with valid exam_id");
  }

  // Test 3: Unpublish Payload validation
  const validUnpublish = { exam_id: "exam-102", is_published: false };
  const res3 = validatePublishPayload(validUnpublish);
  if (!res3.valid) {
    throw new Error("Validation should pass for unpublish request");
  }

  // Test 4: Navigation Active Collision Prevention
  // When viewing /results/publish:
  // - "Publish Results" (/results/publish) MUST be true
  // - "Results & Marksheet" (/results) MUST be false
  const isPublishActiveOnPublishPage = isActive("/results/publish", "/results/publish");
  const isResultsActiveOnPublishPage = isActive("/results", "/results/publish", true);
  if (!isPublishActiveOnPublishPage) {
    throw new Error("isActive should be true for /results/publish when on /results/publish");
  }
  if (isResultsActiveOnPublishPage) {
    throw new Error("isActive MUST be false for /results when on /results/publish");
  }

  // When viewing /results:
  // - "Results & Marksheet" (/results) MUST be true
  // - "Publish Results" (/results/publish) MUST be false
  const isResultsActiveOnResultsPage = isActive("/results", "/results", true);
  const isPublishActiveOnResultsPage = isActive("/results/publish", "/results");
  if (!isResultsActiveOnResultsPage) {
    throw new Error("isActive should be true for /results when on /results");
  }
  if (isPublishActiveOnResultsPage) {
    throw new Error("isActive MUST be false for /results/publish when on /results");
  }

  console.log("✔ All Exam Result Publication & Navigation Active State unit tests passed successfully!");
  return true;
}

runPublishResultTests();

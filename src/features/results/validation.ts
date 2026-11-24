import type { PublishResultPayload } from "./types";

export function validatePublishPayload(payload: PublishResultPayload): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!payload.exam_id || typeof payload.exam_id !== "string" || !payload.exam_id.trim()) {
    errors.push("Exam ID is required.");
  }
  if (typeof payload.is_published !== "boolean") {
    errors.push("Publication status boolean is required.");
  }
  return { valid: errors.length === 0, errors };
}

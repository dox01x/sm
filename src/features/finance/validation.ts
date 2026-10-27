import { z } from "zod";
import type { FeeCollectionPayload } from "./types";

export const feeCollectionSchema = z.object({
  student_id: z.string().min(1, "Student selection is required."),
  month: z.coerce.number().int().min(1, "Month is required.").max(12),
  year: z.coerce.number().int().min(2000, "Year is required.").max(2100),
  amount_paid: z.coerce
    .number()
    .positive("Amount paid must be greater than 0.")
    .multipleOf(0.01, "Amount has more than 2 decimal places."),
});

/** Zod-backed validation. Returns a flat { field: message } error map (legacy shape). */
export function validateFeeCollection(payload: FeeCollectionPayload): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const result = feeCollectionSchema.safeParse(payload);
  if (result.success) {
    return { valid: true, errors: {} };
  }
  const flat = z.flattenError(result.error);
  const errors: Record<string, string> = {};
  for (const [key, messages] of Object.entries(flat.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0 && typeof messages[0] === "string") {
      errors[key] = messages[0];
    }
  }
  return { valid: false, errors };
}

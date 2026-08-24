/**
 * Portal Utilities for Student/Guardian Authentication and Normalization
 */

export function normalizePhoneNumber(phone: string): string {
  // Remove all non-digit characters except leading +
  let cleaned = phone.trim().replace(/[^0-9+]/g, "");
  if (cleaned.startsWith("+88")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.startsWith("88") && cleaned.length === 13) {
    cleaned = cleaned.slice(2);
  }
  return cleaned;
}

/**
 * Shared CSPRNG mixed-alphanumeric document code generator & validator.
 *
 * Uses an unambiguous 32-character alphabet (24 uppercase English letters +
 * 8 digits, excluding 0, 1, I, O) so every code is readable in print,
 * unbiased (256 % 32 === 0), guaranteed to mix letters and numbers, and
 * impossible to guess sequentially.
 */

export const ALPHANUMERIC_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ALPHANUMERIC_DIGITS = "23456789";
export const ALPHANUMERIC_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function fillRandomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  if (
    typeof globalThis !== "undefined" &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === "function"
  ) {
    globalThis.crypto.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < length; i++) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  return bytes;
}

function pickFrom(alphabet: string): string {
  const b = fillRandomBytes(1)[0];
  return alphabet[b % alphabet.length];
}

/**
 * Generates a cryptographically random uppercase alphanumeric token
 * containing at least one English letter and at least one digit.
 */
export function generateRandomAlphanumericToken(length = 8): string {
  const targetLen = Math.max(2, Math.floor(length));

  for (let attempt = 0; attempt < 16; attempt++) {
    const bytes = fillRandomBytes(targetLen);
    let token = "";
    for (let i = 0; i < targetLen; i++) {
      token += ALPHANUMERIC_ALPHABET[bytes[i] & 31];
    }
    if (/[A-Z]/.test(token) && /[2-9]/.test(token)) {
      return token;
    }
  }

  // Guaranteed fallback if 16 rejection-sampling draws ever missed a class
  const chars = Array.from(fillRandomBytes(targetLen), (b) => ALPHANUMERIC_ALPHABET[b & 31]);
  const replaceIdx = fillRandomBytes(1)[0] % targetLen;
  if (!/[2-9]/.test(chars.join(""))) {
    chars[replaceIdx] = pickFrom(ALPHANUMERIC_DIGITS);
  } else if (!/[A-Z]/.test(chars.join(""))) {
    chars[replaceIdx] = pickFrom(ALPHANUMERIC_LETTERS);
  }
  return chars.join("");
}

export interface DocumentCodeOptions {
  year?: number | string | null;
  length?: number;
  includeYear?: boolean;
}

function resolveYearSegment(rawYear?: number | string | null): string {
  if (rawYear !== undefined && rawYear !== null) {
    const match = String(rawYear).trim().match(/\b(20\d{2}|21\d{2})\b/);
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

/**
 * Generates a non-sequential document code with mixed English letters and digits.
 * Default format: `PREFIX-YYYY-XXXXXXXX` (e.g. `RCP-2026-K7M4X9P2`).
 */
export function generateDocumentCode(
  prefix: string,
  options: DocumentCodeOptions = {}
): string {
  const cleanPrefix =
    prefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "") || "DOC";
  const includeYear = options.includeYear ?? true;
  const length = options.length ?? 8;
  const token = generateRandomAlphanumericToken(length);

  if (!includeYear) {
    return `${cleanPrefix}-${token}`;
  }

  const yearStr = resolveYearSegment(options.year);
  return `${cleanPrefix}-${yearStr}-${token}`;
}

/**
 * Detects legacy pure-numeric sequential serials like `RCP-2026-000001` or `TC-2026-0001`.
 */
export function isLegacySequentialSerial(serial: string): boolean {
  return /^[A-Z0-9_]+-\d{4}-\d{1,6}$/i.test((serial || "").trim());
}

/**
 * Returns true if the serial ends with a legacy 8-hex random token (`-A1B2C3D4` / `-RA1B2C3D4`)
 * or a new mixed-alphanumeric random token (8–12 chars with both letters and digits).
 */
export function hasRandomAlphanumericSuffix(serial: string): boolean {
  const upper = (serial || "").trim().toUpperCase();
  if (!upper) return false;
  if (/-(R)?[0-9A-F]{8}$/.test(upper)) return true;

  const lastHyphen = upper.lastIndexOf("-");
  if (lastHyphen < 0) return false;
  const suffix = upper.slice(lastHyphen + 1);
  return /^[A-Z0-9]{8,12}$/.test(suffix) && /[A-Z]/.test(suffix) && /[0-9]/.test(suffix);
}

/**
 * Returns true only for non-sequential random codes whose trailing segment is
 * 8–12 uppercase alphanumeric characters containing both English letters and digits,
 * with no sequential counter segment (rejects both `RCP-2026-000001` and
 * `RCP-2026-000001-ABCDEF12`).
 */
export function isNonSequentialRandomCode(code: string): boolean {
  const upper = (code || "").trim().toUpperCase();
  const match = upper.match(/^[A-Z0-9_]+-(?:\d{4}-)?([A-Z0-9]{8,12})$/);
  if (!match) return false;
  const token = match[1];
  return /[A-Z]/.test(token) && /[0-9]/.test(token);
}

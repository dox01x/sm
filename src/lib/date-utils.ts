/**
 * Shared Asia/Dhaka timezone-pinned date utilities.
 * Ensures consistent institutional date calculations across SSR, Edge/Cloudflare
 * workers, and browser clients regardless of server or user local timezone.
 */

export const DHAKA_TIMEZONE = "Asia/Dhaka";

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getDhakaParts(date: Date): { year: string; month: string; day: string } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: DHAKA_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(date);
  let year = "";
  let month = "";
  let day = "";

  for (const part of parts) {
    if (part.type === "year") year = part.value;
    else if (part.type === "month") month = part.value;
    else if (part.type === "day") day = part.value;
  }

  return { year, month, day };
}

/**
 * Returns a YYYY-MM-DD date string in Asia/Dhaka timezone.
 */
export function getDhakaDateString(date: Date = new Date()): string {
  const { year, month, day } = getDhakaParts(date);
  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date, ISO timestamp, or YYYY-MM-DD string in Asia/Dhaka timezone.
 * Returns "-" if the input cannot be parsed into a valid date.
 */
export function formatDhakaDate(
  input: Date | string | number | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
  },
  locale: string = "en-GB",
): string {
  if (input === null || input === undefined || input === "") return "-";

  let parsed: Date;
  if (input instanceof Date) {
    parsed = input;
  } else if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    // Anchor date-only strings at midday UTC+6 to avoid day boundary shifts
    parsed = new Date(`${input}T12:00:00+06:00`);
  } else {
    parsed = new Date(input);
  }

  if (Number.isNaN(parsed.getTime())) return "-";

  return new Intl.DateTimeFormat(locale, {
    timeZone: DHAKA_TIMEZONE,
    ...options,
  }).format(parsed);
}

/**
 * Returns the day-of-week index (0 = Sunday ... 6 = Saturday) in Asia/Dhaka timezone.
 */
export function getDhakaDayIndex(date: Date = new Date()): number {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: DHAKA_TIMEZONE,
    weekday: "short",
  }).format(date);

  return WEEKDAY_TO_INDEX[weekday] ?? date.getUTCDay();
}

/**
 * Returns the 4-digit year string in Asia/Dhaka timezone (e.g. "2026").
 */
export function getDhakaYear(date: Date = new Date()): string {
  return getDhakaParts(date).year;
}

/**
 * Returns numeric { year, month (1-12), day (1-31) } in Asia/Dhaka timezone.
 */
export function getDhakaYearMonth(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const { year, month, day } = getDhakaParts(date);
  return {
    year: Number.parseInt(year, 10),
    month: Number.parseInt(month, 10),
    day: Number.parseInt(day, 10),
  };
}

/**
 * Formats a 24-hour "HH:MM" time string into 12-hour "H:MM AM/PM".
 */
export function formatTime12(timeStr: string): string {
  try {
    const [h, m] = timeStr.split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return timeStr;
    const ampm = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
  } catch {
    return timeStr;
  }
}

/**
 * Reusable Google Sheets API Client
 *
 * Directly queries Google Sheets v4 API without requiring internal HTTP loopbacks.
 * Requires GOOGLE_SHEETS_API_KEY in environment variables.
 */

import { getValidatedEnv } from "@/lib/env";

export interface GoogleSheetsResult {
  success: boolean;
  data?: string[][];
  error?: string;
  status?: number;
}

export async function fetchGoogleSheetValues(
  sheetId: string,
  range: string
): Promise<GoogleSheetsResult> {
  const cleanSheetId = (sheetId || "").trim();
  const cleanRange = (range || "").trim();

  if (!cleanSheetId || !cleanRange) {
    return {
      success: false,
      error: "sheetId and range are required",
      status: 400,
    };
  }

  const apiKey = getValidatedEnv().GOOGLE_SHEETS_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error:
        "GOOGLE_SHEETS_API_KEY is not configured. Please set GOOGLE_SHEETS_API_KEY in .env.local to enable Google Sheets integration.",
      status: 500,
    };
  }

  try {
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      cleanSheetId
    )}/values/${encodeURIComponent(cleanRange)}?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`[Google Sheets] Upstream error (${res.status}):`, errText.slice(0, 500));

      const statusMessages: Record<number, string> = {
        400: "Invalid Google Sheet ID or cell range.",
        403: "Access denied to Google Sheet. Ensure the sheet is shared as 'Anyone with the link can view'.",
        404: "Google Sheet or tab range was not found. Check the Sheet ID and range name.",
        429: "Google Sheets rate limit reached. Please wait a moment and try again.",
      };

      return {
        success: false,
        error: statusMessages[res.status] || `Google Sheets service returned an error (${res.status}).`,
        status: res.status >= 400 && res.status < 500 ? res.status : 502,
      };
    }

    const json = await res.json();
    return {
      success: true,
      data: (json.values as string[][]) || [],
      status: 200,
    };
  } catch (err: unknown) {
    console.error("[Google Sheets] Request failed:", err);
    return {
      success: false,
      error: "Failed to connect to Google Sheets service. Please try again.",
      status: 502,
    };
  }
}

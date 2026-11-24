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
      let parsedError = errText;
      try {
        const json = JSON.parse(errText);
        parsedError = json.error?.message || errText;
      } catch {
        // use errText as-is
      }

      return {
        success: false,
        error: `Google Sheets API Error (${res.status}): ${parsedError}`,
        status: res.status,
      };
    }

    const json = await res.json();
    return {
      success: true,
      data: (json.values as string[][]) || [],
      status: 200,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to connect to Google Sheets API";
    return {
      success: false,
      error: msg,
      status: 500,
    };
  }
}

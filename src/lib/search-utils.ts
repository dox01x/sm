/**
 * Sanitizes a global search query for safe PostgREST `.ilike` / `.or` filtering
 * while preserving dots (e.g., "Md. Rahim"), dotted IDs, and square brackets (e.g., "[E2E-TEST]").
 */
export function cleanSearchQuery(q: string): string {
    return q.replace(/[,()"':;{}|\\*%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function buildLikePattern(cleaned: string): string {
    const escaped = cleaned.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_").replace(/\*/g, "");
    return `%${escaped}%`;
}

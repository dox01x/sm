/**
 * Sanitizes a global search query for safe PostgREST `.ilike` / `.or` filtering
 * while preserving dots (e.g., "Md. Rahim") and dotted IDs.
 */
export function cleanSearchQuery(q: string): string {
    return q.replace(/[,()"':;[\]{}|\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}

export function buildLikePattern(cleaned: string): string {
    const escaped = cleaned.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_").replace(/\*/g, "");
    return `%${escaped}%`;
}

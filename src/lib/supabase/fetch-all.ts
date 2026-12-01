import type { PostgrestError } from "@supabase/supabase-js";

export const SUPABASE_PAGE_SIZE = 1000;

export interface PageResult<T> {
  data: T[] | null;
  error: PostgrestError | null;
}

export type PageLoader<T> = (from: number, to: number) => PromiseLike<PageResult<T>>;

export async function fetchAllPages<T>(
  loadPage: PageLoader<T>,
  maxPages = 50
): Promise<PageResult<T>> {
  const rows: T[] = [];

  for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
    const from = pageIdx * SUPABASE_PAGE_SIZE;
    const { data, error } = await loadPage(from, from + SUPABASE_PAGE_SIZE - 1);

    if (error) return { data: null, error };

    const page = data || [];
    rows.push(...page);

    if (page.length < SUPABASE_PAGE_SIZE) break;

    if (pageIdx === maxPages - 1) {
      console.warn(`[fetchAllPages] Reached maxPages cap (${maxPages} pages / ${rows.length} rows); stopping pagination.`);
    }
  }

  return { data: rows, error: null };
}

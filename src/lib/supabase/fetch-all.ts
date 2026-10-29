/**
 * The database API returns at most 1,000 rows per request (Supabase `max_rows`) and
 * says nothing when it stops there. `fetchAll` reads a query page by page, so long
 * lists (tasks, history, logs) are never cut short without anyone noticing.
 *
 * `page(from, to)` must build a FRESH query each time (with a stable `.order(...)`)
 * and end with `.range(from, to)`.
 */
export const PAGE_ROWS = 1000;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  maxRows = 50_000,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < maxRows; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE_ROWS) break;
  }
  return rows;
}

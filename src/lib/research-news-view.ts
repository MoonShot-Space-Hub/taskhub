/**
 * Zod-free News helpers, so the News page doesn't download the validation library.
 * research-news.ts re-exports everything here unchanged.
 */

/** How many stories the page shows (owner, 2026-12-15: "only show top 8 or 10 most relevant"). */
export const NEWS_TOP = 10;

/** What the News page shows for one story. */
export type NewsItem = {
  id: string;
  title: string;
  department: string;
  source: string;
  url: string;
  publishedAt: string;
  summary: string | null;
  relevance: number;
};

/** The most relevant stories first (newest first on a tie), at most `NEWS_TOP`. */
export function topNews<T extends Pick<NewsItem, "relevance" | "publishedAt">>(
  items: T[],
  limit = NEWS_TOP,
): T[] {
  return [...items]
    .sort(
      (a, b) =>
        b.relevance - a.relevance ||
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    )
    .slice(0, limit);
}

/** Department chips: the departments that have news, most stories first. */
export function newsDepartments(items: Pick<NewsItem, "department">[]): string[] {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.department, (counts.get(i.department) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([d]) => d);
}

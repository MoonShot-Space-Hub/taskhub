import { z } from "zod";

/**
 * Knowledge → News: headlines pushed in by the MV Research Lab connector
 * (`mv-research-connector`, its `research_news` payload). Only what the News page
 * shows is kept, and only for 24 hours (migration 9300). Every text from the
 * connector is untrusted: it is only ever shown as plain text.
 */

/** How long a story stays (owner, 2026-12-15: "only 24 hours will stay"). */
export const NEWS_KEEP_HOURS = 24;

/** How many stories the page shows (owner, 2026-12-15: "only show top 8 or 10 most relevant"). */
export const NEWS_TOP = 10;

/**
 * Research department (the connector's `department`) → the MV Connect teams (slugs)
 * that see it. Super Admin sees every story; a story whose department is not listed
 * here is seen by the Super Admin only.
 */
export const NEWS_DEPARTMENT_TEAMS: Record<string, string[]> = {
  // Management also gets AI news, for the business side (owner, 2026-12-16).
  "AI & Automation": ["ai-automation", "management"],
  "Technology & Development": ["ai-automation"],
  "Social Media & Marketing": ["social-media", "ads", "pages", "content"],
  "Video Editing & Creative": ["av-team", "studio", "content"],
  // Management sees trading news too (owner, 2026-12-16: "Vishal sir can't see the
  // updates, enable trading updates to him" → the whole Management team).
  "Stock Market Research & Trading Education": ["trading-sales", "management"],
  "Sales & Lead Generation": ["sales"],
  "Student Support": ["support"],
  "Business Growth & Competitor Research": ["management"],
};

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim().slice(0, max) || null);

export const researchNewsSchema = z.object({
  external_id: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{8,80}$/),
  title: text(500).min(1),
  department: text(120).min(1),
  source: text(200).min(1),
  source_url: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https?:\/\/\S+$/i),
  published_at: z.iso.datetime({ offset: true }).nullish(),
  summary: optionalText(600),
  /** 0-100 relevance from the connector (shown: the top `NEWS_TOP` only). */
  priority_score: z.coerce.number().int().min(0).max(100).catch(0).default(0),
});

export type ResearchNewsInput = z.input<typeof researchNewsSchema>;

/**
 * One `research_news` row from a checked payload. `teamIdBySlug` turns the
 * department's team slugs into ids. A publish time in the future (feeds that give
 * local time without a zone) is capped at now.
 */
export function researchNewsRow(
  raw: Record<string, unknown>,
  teamIdBySlug: ReadonlyMap<string, string>,
  now = new Date(),
) {
  const p = researchNewsSchema.parse(raw);
  const published = p.published_at ? new Date(p.published_at) : null;
  const teamIds = (NEWS_DEPARTMENT_TEAMS[p.department] ?? [])
    .map((slug) => teamIdBySlug.get(slug))
    .filter((id): id is string => Boolean(id));
  return {
    external_id: p.external_id,
    title: p.title,
    department: p.department,
    team_ids: [...new Set(teamIds)],
    source: p.source,
    source_url: p.source_url,
    published_at: published
      ? new Date(Math.min(published.getTime(), now.getTime())).toISOString()
      : null,
    summary: p.summary === p.title ? null : p.summary,
    relevance: p.priority_score,
    updated_at: now.toISOString(),
  };
}

export type ResearchNewsRow = ReturnType<typeof researchNewsRow>;

/** True when a story is too old to keep (older than `NEWS_KEEP_HOURS`). */
export function isStaleNews(publishedAt: string | null, now = new Date()): boolean {
  if (!publishedAt) return false;
  return now.getTime() - new Date(publishedAt).getTime() > NEWS_KEEP_HOURS * 3_600_000;
}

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

/** One person, as the daily Updates summary needs them. */
export type DigestPerson = {
  id: string;
  superAdmin: boolean;
  /** Teams they belong to or lead (same as `can_read_research_news`). */
  teamIds: string[];
};
export type DigestStory = {
  title: string;
  teamIds: string[];
  relevance: number;
  publishedAt: string;
};

/**
 * The daily "N new updates for you" alert (owner, 2026-12-16: one summary a day, not a
 * ring per headline). Each person counts only the stories they can read — the same rule
 * as the database (`can_read_research_news`): Super Admin all, everyone else stories for
 * a team they are in or lead. `top` is their most relevant headline. People with
 * nothing new get nothing.
 */
export function newsDigests(
  people: DigestPerson[],
  stories: DigestStory[],
): { to: string; count: number; top: string }[] {
  const out: { to: string; count: number; top: string }[] = [];
  for (const person of people) {
    const mine = person.superAdmin
      ? stories
      : stories.filter((s) => s.teamIds.some((t) => person.teamIds.includes(t)));
    if (mine.length === 0) continue;
    const [best] = topNews(mine, 1);
    out.push({ to: person.id, count: mine.length, top: best!.title });
  }
  return out;
}

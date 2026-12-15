import { z } from "zod";

/**
 * Knowledge → News: stories pushed in by the MV Research Lab connector
 * (`mv-research-connector`, its `research_news` payload). Only the fields the News
 * page shows are kept as columns; the whole payload is stored too (`payload`).
 * Every text from the connector is untrusted: it is only ever shown as plain text.
 */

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
  category: optionalText(120),
  source: text(200).min(1),
  source_url: z
    .string()
    .trim()
    .max(2000)
    .regex(/^https?:\/\/\S+$/i),
  published_at: z.iso.datetime({ offset: true }).nullish(),
  summary: optionalText(4000),
  key_takeaways: z
    .array(z.string())
    .nullish()
    .transform((v) =>
      (v ?? [])
        .map((s) => s.trim().slice(0, 500))
        .filter(Boolean)
        .slice(0, 10),
    ),
  why_it_matters: optionalText(2000),
  priority_score: z.number().int().min(0).max(100).nullish(),
  ai_generated: z.boolean().nullish(),
  content_notice: optionalText(500),
});

export type ResearchNewsInput = z.input<typeof researchNewsSchema>;

/** One `research_news` row from a checked payload (`raw` = what the connector sent). */
export function researchNewsRow(raw: Record<string, unknown>, now = new Date()) {
  const p = researchNewsSchema.parse(raw);
  return {
    external_id: p.external_id,
    title: p.title,
    department: p.department,
    category: p.category,
    source: p.source,
    source_url: p.source_url,
    published_at: p.published_at ?? null,
    summary: p.summary,
    key_takeaways: p.key_takeaways,
    why_it_matters: p.why_it_matters,
    priority_score: p.priority_score ?? 0,
    ai_generated: p.ai_generated ?? false,
    content_notice: p.content_notice,
    payload: raw,
    updated_at: now.toISOString(),
  };
}

export type ResearchNewsRow = ReturnType<typeof researchNewsRow>;

/** What the News page shows for one story. */
export type NewsItem = {
  id: string;
  title: string;
  department: string;
  category: string | null;
  source: string;
  url: string;
  publishedAt: string;
  summary: string | null;
  takeaways: string[];
  whyItMatters: string | null;
  aiGenerated: boolean;
  notice: string | null;
};

/** Department chips: the departments that have news, most stories first. */
export function newsDepartments(items: Pick<NewsItem, "department">[]): string[] {
  const counts = new Map<string, number>();
  for (const i of items) counts.set(i.department, (counts.get(i.department) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([d]) => d);
}
